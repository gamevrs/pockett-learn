import { tagsFor, type Lane, type LaneItem, type TraceLanes } from "../../../../learn/widgets/iv/model.ts";
import { keyHash, keyHashText, recordsInput } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizQuestion, type VizRecord } from "../../types.ts";
import { listed, plural } from "./_spark.ts";

/**
 * An inner join of a big table (sales) with a small one (prices), done in the two ways Spark uses most: copy the small
 * table to every executor (broadcast hash join), or send the rows of both tables to the partition their key hashes to
 * and merge them there (sort-merge join). The number to compare is how many rows have to move.
 */

/** The price list, in file order. "Rows in the price list" takes the first n. Hashes spread over 2, 3 and 4 partitions. */
const PRICES: [key: string, price: number][] = [
  ["tea", 3],
  ["jam", 5],
  ["nut", 4],
  ["soy", 2],
  ["fig", 6],
  ["bun", 1],
];

/** One row in the picture. Its id lives as long as the row does; a joined row keeps the id of its sale. */
interface Row {
  id: string;
  key: string;
  label: string;
}

export interface SparkJoinState {
  sales: VizRecord[];
}

// ── the algorithm, without frames ──

const priceOf = (key: string, n: number) => PRICES.slice(0, n).find(([k]) => k === key)?.[1];
const target = (key: string, parts: number) => keyHash(key) % parts;

/** The big table, cut into one run of rows per executor; sizes differ by at most one. */
function split(sales: VizRecord[], n: number): VizRecord[][] {
  const out: VizRecord[][] = [];
  let from = 0;
  for (let e = 0; e < n; e++) {
    const size = Math.floor(sales.length / n) + (e < sales.length % n ? 1 : 0);
    out.push(sales.slice(from, from + size));
    from += size;
  }
  return out;
}

const saleRow = (r: VizRecord): Row => ({ id: r.id, key: r.key, label: `${r.key}:${r.value}` });
const priceRow = ([key, price]: [string, number], suffix = ""): Row => ({ id: `s-${key}${suffix}`, key, label: `${key} $${price}` });
const joinedRow = (r: VizRecord, n: number): Row => ({ id: r.id, key: r.key, label: `$${r.value * (priceOf(r.key, n) ?? 0)} ${r.key}` });

const movedByBroadcast = (small: number, executors: number) => small * executors;
const movedBySortMerge = (big: number, small: number) => big + small;

// ── frames ──

type Tags = Record<string, number | undefined>;
const allTags = (): Tags => tagsFor(PRICES.map(([k]) => k));
const block = (tags: Tags) => (r: Row): LaneItem => ({ id: r.id, label: r.label, tag: tags[r.key] });

function view(s: SparkJoinState): VizFrame {
  const tags = allTags();
  return {
    lanes: { lanes: split(s.sales, 3).map((rows, e): Lane => ({ id: `e${e}`, label: `Exec ${e}`, sub: "sales", items: rows.map((r) => block(tags)(saleRow(r))) })) },
    note: `${plural(s.sales.length, "sale")} on three executors. Each one needs the price of its product, and the prices are in another table.`,
  };
}

function broadcast(s: SparkJoinState, executors: number, small: number) {
  const tags = allTags();
  const toItem = block(tags);
  const prices = PRICES.slice(0, small);
  const parts = split(s.sales, executors);
  let rows: Row[][] = parts.map((p) => p.map(saleRow));
  let copies: LaneItem[][] = parts.map(() => []);
  const frames: VizFrame[] = [];
  const lanes = (): Lane[] => [
    { id: "driver", label: "Driver", sub: "prices", items: prices.map((p) => toItem(priceRow(p))) },
    ...parts.flatMap((_, e): Lane[] => [
      { id: `e${e}`, label: `Exec ${e}`, sub: "sales", items: rows[e].map(toItem) },
      { id: `c${e}`, label: `Exec ${e}`, sub: "copy", items: copies[e] },
    ]),
  ];
  const show = (note: string, marks: Partial<TraceLanes> = {}, extra: Partial<VizFrame> = {}) => frames.push({ lanes: { lanes: lanes(), ...marks }, note, ...extra });
  const moved = movedByBroadcast(small, executors);

  show(`The price list is small, so the driver collects all ${plural(small, "row")} of it. The ${plural(s.sales.length, "sale")} will not move at all.`, { active: ["driver"] }, { vars: { "copies sent": 0, "sales moved": 0 }, line: 1 });
  copies = parts.map((_, e) => prices.map((p) => ({ ...toItem(priceRow(p, `-${e}`)), from: priceRow(p).id })));
  show(`Every executor gets its own full copy: ${small} × ${executors} = ${plural(moved, "row")} sent. The copy must fit in the memory of each one.`, { roles: { swap: copies.flat().map((c) => c.id) } }, { vars: { "copies sent": moved, "sales moved": 0 }, line: 2 });

  const out: string[] = [];
  for (const [e, part] of parts.entries()) {
    if (!part.length) {
      show(`Exec ${e} has no sales, so its copy of the price list was sent for nothing.`, { active: [`e${e}`], roles: { sorted: out.slice() } }, { line: 3 });
      continue;
    }
    const hit = part.filter((r) => priceOf(r.key, small) !== undefined);
    const miss = part.filter((r) => priceOf(r.key, small) === undefined);
    const used = [...new Set(hit.map((r) => r.key))];
    show(
      `Exec ${e} looks up each sale in its own copy. ${miss.length ? `There is no price for ${listed([...new Set(miss.map((r) => `**${r.key}**`))])}, so an inner join drops ${plural(miss.length, "row")}.` : "Nobody has to ask another machine."}`,
      { active: [`c${e}`], roles: { compare: [...hit.map((r) => r.id), ...used.map((k) => `s-${k}-${e}`)], removed: miss.map((r) => r.id), sorted: out.slice() } },
      { line: 4 },
    );
    rows = rows.map((old, i) => (i === e ? hit.map((r) => joinedRow(r, small)) : old));
    show(`Exec ${e} is done: ${hit.length ? `${plural(hit.length, "joined row")}, amount × price.` : "none of its sales had a price."}`, { roles: { found: hit.map((r) => r.id), sorted: out.slice() } }, { line: 5 });
    out.push(...hit.map((r) => r.id));
  }
  const other = movedBySortMerge(s.sales.length, small);
  show(
    `Done: ${plural(out.length, "joined row")}, and ${plural(moved, "row")} moved. A sort-merge join would move ${s.sales.length} + ${small} = ${other}, so ${moved < other ? "copying the small table was the cheaper way." : moved === other ? "both ways cost the same here." : "here the copies cost more than a shuffle."}`,
    { roles: { sorted: out } },
  );
  return { frames, moved, joined: out.length };
}

const BEFORE = "Before the shuffle";
const AFTER = "After the shuffle";

function sortMerge(s: SparkJoinState, executors: number, small: number) {
  const tags = allTags();
  const toItem = block(tags);
  const prices = PRICES.slice(0, small);
  const parts = split(s.sales, executors);
  const frames: VizFrame[] = [];
  const moved = movedBySortMerge(s.sales.length, small);

  // part 1: both tables go through the shuffle
  let maps: { id: string; label: string; sub: string; rows: Row[] }[] = [
    ...parts.map((p, e) => ({ id: `e${e}`, label: `Exec ${e}`, sub: "sales", rows: p.map(saleRow) })),
    { id: "small", label: "Prices", sub: "one file", rows: prices.map((p) => priceRow(p)) },
  ];
  let joins: Row[][] = parts.map(() => []);
  const shuffling = (marks: Partial<TraceLanes>): TraceLanes => ({
    groups: [BEFORE, AFTER],
    columns: true,
    lanes: [
      ...maps.map((m): Lane => ({ id: m.id, label: m.label, sub: m.sub, group: BEFORE, items: m.rows.map(toItem) })),
      ...joins.map((rows, j): Lane => ({ id: `j${j}`, label: `Join ${j}`, group: AFTER, items: rows.map(toItem) })),
    ],
    ...marks,
  });
  const show1 = (note: string, marks: Partial<TraceLanes> = {}, extra: Partial<VizFrame> = {}) => frames.push({ lanes: shuffling(marks), note, ...extra });

  show1(`Two tables, spread out. A sale and its price must meet, so **both** tables are sent to ${plural(executors, "join partition")}.`, {}, { vars: { "rows moved": 0 }, line: 1 });
  const badges: Record<string, string> = {};
  for (const key of [...new Set([...s.sales.map((r) => r.key), ...prices.map(([k]) => k)])]) {
    const ids = maps.flatMap((m) => m.rows.filter((r) => r.key === key).map((r) => r.id));
    const to = target(key, executors);
    for (const id of ids) badges[id] = `to ${to}`;
    show1(`hash(${key}) = ${keyHashText(key)} = ${keyHash(key)}, and ${keyHash(key)} % ${executors} = ${to}. Sales and prices use the same rule, so all **${key}** rows meet in Join ${to}.`, { roles: { compare: ids }, active: [`j${to}`], badges: { ...badges } }, { line: 2 });
  }
  let sent = 0;
  for (const m of maps.slice()) {
    if (!m.rows.length) continue;
    sent += m.rows.length;
    maps = maps.map((x) => (x.id === m.id ? { ...x, rows: [] } : x));
    joins = joins.map((rows, j) => [...rows, ...m.rows.filter((r) => target(r.key, executors) === j)]);
    const left = Object.fromEntries(Object.entries(badges).filter(([id]) => maps.some((x) => x.rows.some((r) => r.id === id))));
    show1(`${m.id === "small" ? "The price list goes" : `The sales of ${m.label} go`} through the shuffle: ${plural(m.rows.length, "row")}, ${sent} so far.`, { roles: { swap: m.rows.map((r) => r.id) }, badges: left }, { vars: { "rows moved": sent }, line: 3 });
  }

  // part 2: every join partition sorts both sides, then walks them together
  const isPrice = (r: Row) => r.id.startsWith("s-");
  const byKey = (a: Row, b: Row) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
  let left = joins.map((rows) => rows.filter((r) => !isPrice(r)).sort(byKey));
  const right = joins.map((rows) => rows.filter(isPrice).sort(byKey));
  const merging = (marks: Partial<TraceLanes>): TraceLanes => ({
    groups: joins.map((_, j) => `Join ${j}`),
    columns: false,
    lanes: joins.flatMap((_, j): Lane[] => [
      { id: `left${j}`, label: "Sales", group: `Join ${j}`, items: left[j].map(toItem) },
      { id: `right${j}`, label: "Prices", group: `Join ${j}`, items: right[j].map(toItem) },
    ]),
    ...marks,
  });
  const show2 = (note: string, marks: Partial<TraceLanes> = {}, extra: Partial<VizFrame> = {}) => frames.push({ lanes: merging(marks), note, ...extra });
  show2(`Each join partition **sorts** its two sides by key. Now equal keys come up at the same moment on both sides.`, {}, { line: 5 });

  const done: string[] = [];
  const spent: string[] = [];
  for (let j = 0; j < executors; j++) {
    const keys = [...new Set([...left[j], ...right[j]].map((r) => r.key))].sort();
    if (!keys.length) {
      show2(`Join ${j} got no rows: no key hashes to ${j}. Its task has nothing to do.`, { active: [`left${j}`, `right${j}`], roles: { sorted: done.slice() }, done: spent.slice() }, { line: 6 });
      continue;
    }
    for (const key of keys) {
      const sales = left[j].filter((r) => r.key === key);
      const price = right[j].find((r) => r.key === key);
      if (sales.length && price) {
        const byId = new Map(s.sales.filter((r) => r.key === key).map((r) => [r.id, joinedRow(r, small)]));
        left = left.map((rows, i) => (i === j ? rows.map((r) => byId.get(r.id) ?? r) : rows));
        show2(`Join ${j}: both sides are at **${key}**, so ${sales.length === 1 ? "the sale joins" : `${sales.length} sales join`} its price. Then both sides move on.`, { roles: { found: sales.map((r) => r.id), pivot: [price.id], sorted: done.slice() }, done: spent.slice() }, { line: 7 });
        done.push(...sales.map((r) => r.id));
        spent.push(price.id);
      } else if (price) {
        show2(`Join ${j}: **${key}** has a price but no sales here. An inner join skips it.`, { roles: { compare: [price.id], sorted: done.slice() }, done: spent.slice() }, { line: 8 });
        spent.push(price.id);
      } else {
        show2(`Join ${j}: no price for **${key}**, so an inner join drops ${plural(sales.length, "sale")}. They were moved for nothing.`, { roles: { removed: sales.map((r) => r.id), sorted: done.slice() }, done: spent.slice() }, { line: 8 });
        left = left.map((rows, i) => (i === j ? rows.filter((r) => r.key !== key) : rows));
      }
    }
  }
  const other = movedByBroadcast(small, executors);
  show2(
    `Done: ${plural(done.length, "joined row")}, and ${plural(moved, "row")} moved. A broadcast would send ${small} × ${executors} = ${plural(other, "copy", "copies")}, so ${other < moved ? "copying the small table was the cheaper way." : other === moved ? "both ways cost the same here." : "here the shuffle was the cheaper way."}`,
    { roles: { sorted: done }, done: spent },
  );
  return { frames, moved, joined: done.length };
}

// ── practice ──

const KEYS = PRICES.map(([k]) => k);
const salesOf = (rng: Rng, n: number, keys: string[]): VizRecord[] => Array.from({ length: n }, (_, i) => ({ id: `r${i + 1}`, key: rng.pick(keys), value: rng.int(1, 9) }));

/** The two tables before anything moves, for the questions. */
function questionFrame(sales: VizRecord[], executors: number, small: number, targets: boolean): TraceLanes {
  const toItem = block(allTags());
  const lanes: Lane[] = [
    ...split(sales, executors).map((rows, e): Lane => ({ id: `e${e}`, label: `Exec ${e}`, sub: "sales", items: rows.map((r) => toItem(saleRow(r))) })),
    { id: "small", label: "Prices", sub: "one file", items: PRICES.slice(0, small).map((p) => toItem(priceRow(p))) },
  ];
  if (!targets) return { lanes };
  return {
    groups: [BEFORE, AFTER],
    columns: true,
    lanes: [...lanes.map((l) => ({ ...l, group: BEFORE })), ...Array.from({ length: executors }, (_, j): Lane => ({ id: `j${j}`, label: `Join ${j}`, group: AFTER, items: [] }))],
  };
}

const params = [
  { id: "executors", label: "Executors", kind: "choice" as const, options: [2, 3, 4].map((n) => ({ value: String(n), label: String(n) })), default: "3" },
  { id: "small", label: "Rows in the price list", kind: "choice" as const, options: [2, 3, 4, 5, 6].map((n) => ({ value: String(n), label: String(n) })), default: "4" },
];

export default defineSim<SparkJoinState, VizRecord[]>({
  slug: "spark-join",
  title: "Spark joins",
  category: "data-systems",
  summary: "Join a big table with a small one by broadcast or by sort-merge, and compare how many rows move.",
  intro:
    "A stall has a big table of sales (`tea:2` is two teas) and a small price list (`tea $3`). To work out what each sale brought in, a sale and its price have to be on the same machine. Spark can arrange that in two ways.\n\nA **broadcast join** copies the whole price list to every executor and leaves the sales where they are. A **sort-merge join** sends the rows of both tables to the partition their key hashes to, sorts them there and walks the two sides together.\n\nCompare the rows moved. The sort-merge count is every row that goes through the shuffle, even if it happens to land on the machine it started on. The hash adds up letter positions (a = 1) so you can check it; Spark uses a murmur hash.",
  kind: "algorithm",
  keywords: ["broadcast", "sort-merge join", "hash join", "shuffle", "inner join", "map side join", "autoBroadcastJoinThreshold"],
  complexity: [
    { label: "Broadcast: rows moved", value: "s × e", note: "s small rows, e executors. The big table stays put." },
    { label: "Sort-merge: rows moved", value: "b + s", note: "Every row of both tables goes through the shuffle." },
    { label: "Broadcast: memory", value: "s per executor", note: "If the small table is not small, executors run out of memory." },
  ],
  input: recordsInput({
    label: "Sales (product:amount)",
    minLen: 1,
    maxLen: 12,
    maxKeys: 6,
    maxKeyLen: 4,
    randomLen: [6, 12],
    randomKeys: ["tea", "tea", "jam", "nut", "soy", "fig", "bun"],
    default: "tea:2, jam:1, nut:4, tea:3, soy:1, jam:2, tea:1, nut:2, soy:5, tea:4",
    presets: [
      { label: "Twelve sales, few products", text: "tea:2, jam:1, tea:3, jam:4, tea:1, tea:5, jam:2, tea:1, jam:1, tea:2, jam:3, tea:6" },
      { label: "Only three sales", text: "tea:2, jam:1, nut:4" },
      { label: "Products without a price", text: "tea:2, fig:1, bun:3, jam:2, fig:4, tea:1, bun:2, nut:1" },
      { label: "One hot product", text: "tea:1, tea:2, tea:3, tea:1, jam:2, tea:4, tea:1, tea:2, tea:5" },
    ],
  }),
  init: (sales) => ({ sales }),
  view,
  ops: [
    {
      id: "broadcast",
      label: "Broadcast join",
      params,
      run(s, p) {
        const { frames, moved, joined } = broadcast(s, Number(p.executors), Number(p.small));
        return { frames, state: s, result: `${moved} moved, ${joined} joined` };
      },
    },
    {
      id: "sort-merge",
      label: "Sort-merge join",
      params,
      run(s, p) {
        const { frames, moved, joined } = sortMerge(s, Number(p.executors), Number(p.small));
        return { frames, state: s, result: `${moved} moved, ${joined} joined` };
      },
    },
  ],
  code: {
    broadcast: ["driver collects the small table", "send a full copy to every executor", "for each executor, for each of its big rows:", "  look the key up in the copy", "  if it is there: output the joined row"],
    "sort-merge": ["for each row of both tables:", "  p = hash(key) % partitions", "  send the row to partition p", "for each partition:", "  sort both sides by key", "  walk both sides from the smallest key:", "    keys equal: output the joined rows", "    keys differ: skip the smaller key"],
  },
  practice: [
    {
      id: "moved",
      label: "How many rows move",
      generate(rng, d): VizQuestion {
        const executors = rng.int(2, d === 1 ? 3 : 4);
        const small = rng.int(2, d === 1 ? 3 : 6);
        const sales = salesOf(rng, rng.int(5, d === 1 ? 6 : 6 + 2 * d), KEYS.slice(0, small));
        const how = rng.pick(["broadcast", "sort-merge"]);
        const answer = how === "broadcast" ? movedByBroadcast(small, executors) : movedBySortMerge(sales.length, small);
        return {
          kind: "number",
          prompt: how === "broadcast" ? `Spark uses a **broadcast join**: every one of the ${executors} executors gets a copy of the price list. How many rows are sent in total?` : `Spark uses a **sort-merge join**. How many rows go through the shuffle in total?`,
          answer,
          explanation: how === "broadcast" ? `The price list has ${small} rows and goes to ${executors} executors: ${small} × ${executors} = ${answer}. The ${sales.length} sales stay where they are.` : `Both tables are sent to the partition of their key: ${sales.length} sales + ${small} prices = ${answer}.`,
          frame: { lanes: questionFrame(sales, executors, small, false), note: `${plural(sales.length, "sale")} on ${executors} executors, and a price list of ${small} rows.` },
          data: { how, executors, small, big: sales.length },
        };
      },
    },
    {
      id: "meet",
      label: "Where a sale meets its price",
      generate(rng, d): VizQuestion {
        const executors = d === 1 ? 2 : d === 2 ? 3 : 4;
        const small = 3 + d;
        const sales = salesOf(rng, 6 + d, KEYS.slice(0, small));
        const key = rng.pick([...new Set(sales.map((r) => r.key))]);
        const h = keyHash(key);
        return {
          kind: "pick",
          prompt: `In a sort-merge join both tables go to partition \`hash(key) % ${executors}\`. ${d === 3 ? "The hash adds up letter positions (a = 1, z = 26)." : `hash(${key}) = ${h}.`} In which join partition do the **${key}** sales meet their price? Tap it.`,
          answer: `j${h % executors}`,
          explanation: `${d === 3 ? `${keyHashText(key)} = ${h}, and ` : ""}${h} % ${executors} = ${h % executors}. The price row of ${key} follows the same rule, so it lands in Join ${h % executors} too.`,
          frame: { lanes: questionFrame(sales, executors, small, true), note: `${plural(executors, "join partition")} waiting.` },
          data: { key, executors },
        };
      },
    },
    {
      id: "cheaper",
      label: "Which join moves less",
      generate(rng, d): VizQuestion {
        // plain sizes, no picture: real tables are far bigger than a screen. Retry until the two differ clearly.
        // The winner is drawn first, or one button would be right nine times out of ten.
        const want = rng.int(0, 1);
        for (let k = 0; ; k++) {
          const executors = k < 200 ? rng.pick(d === 1 ? [2, 4, 10] : d === 2 ? [5, 10, 20] : [20, 40, 80]) : 10;
          const small = k < 200 ? rng.int(1, 9) * (d === 1 ? 100 : 1000) : 1000;
          const big = k < 200 ? rng.int(1, 9) * (d === 1 ? 1000 : 10000) : 90000;
          const copies = movedByBroadcast(small, executors);
          const shuffled = movedBySortMerge(big, small);
          if (Math.max(copies, shuffled) < 1.5 * Math.min(copies, shuffled)) continue;
          if (k < 200 && (copies < shuffled ? 0 : 1) !== want) continue;
          return {
            kind: "choice",
            prompt: `A table of ${big.toLocaleString("en-US")} rows joins one of ${small.toLocaleString("en-US")} rows on ${executors} executors. Which way moves fewer rows?`,
            options: ["Broadcast the smaller table", "Shuffle both (sort-merge)"],
            answer: copies < shuffled ? 0 : 1,
            explanation: `Broadcast sends ${small.toLocaleString("en-US")} × ${executors} = ${copies.toLocaleString("en-US")} rows. Sort-merge shuffles ${big.toLocaleString("en-US")} + ${small.toLocaleString("en-US")} = ${shuffled.toLocaleString("en-US")}. Every executor you add makes the broadcast dearer.`,
            data: { big, small, executors },
          };
        }
      },
    },
  ],
});
