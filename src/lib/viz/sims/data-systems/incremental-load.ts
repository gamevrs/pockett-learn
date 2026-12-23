import type { TableRow, TraceTables } from "../../../../learn/widgets/iv/model.ts";
import { recordsInput } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizQuestion, type VizRecord } from "../../types.ts";

/**
 * Copying a table that keeps changing, one day at a time, with four ways of loading: full, append, merge and overwrite
 * partition. Any load can be run again, or die halfway, so the learner sees which ones survive a retry.
 */

type Strategy = "full" | "append" | "merge" | "partition";
const STRATEGIES: { value: Strategy; label: string }[] = [
  { value: "full", label: "Full load" },
  { value: "append", label: "Append" },
  { value: "merge", label: "Merge" },
  { value: "partition", label: "Overwrite partition" },
];

/** One thing that happens at the source: a new order, a new amount for an old one, or a delete (amount 0). */
interface Change {
  key: string;
  amount: number;
}
interface Row {
  /** Stable for as long as the row lives, so the tables animate. */
  id: string;
  key: string;
  /** The day the order was placed. It never changes, so it can be the partition. */
  day: number;
  amount: number;
  /** Source only: the day of the last change. */
  changed: number;
}
export interface LoadState {
  days: Change[][];
  day: number;
  source: Row[];
  target: Row[];
  next: number;
}

/** Tables hold at most 12 rows on screen. */
const MAX_TARGET = 12;
const MAX_DAYS = 3;

// ── the algorithm, without frames ──

/** Cuts the changes into up to three days whose sizes differ by at most one. */
function split(changes: Change[]): Change[][] {
  const n = Math.min(MAX_DAYS, changes.length);
  const out: Change[][] = [];
  let from = 0;
  for (let d = 0; d < n; d++) {
    const size = Math.floor(changes.length / n) + (d < changes.length % n ? 1 : 0);
    out.push(changes.slice(from, from + size));
    from += size;
  }
  return out;
}

function change(source: Row[], c: Change, day: number): Row[] {
  if (c.amount === 0) return source.filter((r) => r.key !== c.key);
  if (source.some((r) => r.key === c.key)) return source.map((r) => (r.key === c.key ? { ...r, amount: c.amount, changed: day } : r));
  return [...source, { id: `s-${c.key}-${day}`, key: c.key, day, amount: c.amount, changed: day }];
}

function start(days: Change[][]): LoadState {
  return { days, day: 1, source: days[0].reduce((s, c) => change(s, c, 1), [] as Row[]), target: [], next: 1 };
}

/** The source rows a load reads. A full load reads all; append and merge what changed that day; overwrite that day's orders. */
function reads(s: LoadState, strategy: Strategy, day: number): Row[] {
  if (strategy === "full") return s.source;
  return s.source.filter((r) => (strategy === "partition" ? r.day : r.changed) === day);
}

/** What a load leaves behind, starting from the rows it keeps. */
function write(target: Row[], row: Row, strategy: Strategy, id: string): Row[] {
  if (strategy === "merge" && target.some((t) => t.key === row.key)) return target.map((t) => (t.key === row.key ? { ...t, day: row.day, amount: row.amount } : t));
  return [...target, { ...row, id }];
}
const kept = (target: Row[], strategy: Strategy, day: number) => (strategy === "full" ? [] : strategy === "partition" ? target.filter((t) => t.day !== day) : target);

function load(s: LoadState, strategy: Strategy, day: number): LoadState {
  let { next } = s;
  const target = reads(s, strategy, day).reduce((t, r) => write(t, r, strategy, `t${next++}`), kept(s.target, strategy, day));
  return { ...s, target, next };
}
const nextDay = (s: LoadState): LoadState => ({ ...s, day: s.day + 1, source: s.days[s.day].reduce((src, c) => change(src, c, s.day + 1), s.source) });

const total = (rows: Row[]) => rows.reduce((n, r) => n + r.amount, 0);
const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** What is wrong with each target row: a deleted order, an old version, or a second copy of the right one. */
function faults(s: LoadState): Record<string, "deleted" | "old" | "repeat"> {
  const out: Record<string, "deleted" | "old" | "repeat"> = {};
  const right = new Set<string>();
  for (const t of s.target) {
    const src = s.source.find((r) => r.key === t.key);
    if (!src) out[t.id] = "deleted";
    else if (src.amount !== t.amount || src.day !== t.day) out[t.id] = "old";
    else if (right.has(t.key)) out[t.id] = "repeat";
    else right.add(t.key);
  }
  return out;
}
const notCopied = (s: LoadState) => s.source.filter((r) => !s.target.some((t) => t.key === r.key));

// ── frames ──

const rowOf = (r: Row): TableRow => ({ id: r.id, cells: [r.key, r.day, r.amount] });

function picture(s: LoadState, marks: Partial<TraceTables> = {}): TraceTables {
  return {
    tables: [
      { id: "src", title: "orders", sub: `source, day ${s.day}`, columns: ["id", "day", "amount", "changed"], rows: s.source.map((r) => ({ id: r.id, cells: [r.key, r.day, r.amount, r.changed] })) },
      { id: "tgt", title: "orders_copy", sub: "target", columns: ["id", "day", "amount"], rows: s.target.map(rowOf) },
    ],
    ...marks,
  };
}
const totals = (s: LoadState) => ({ "source total": total(s.source), "target total": total(s.target) });

/** The closing sentence of a load: does the copy agree with the source? */
function verdict(s: LoadState): string {
  const bad = faults(s);
  const of = (kind: string) => [...new Set(s.target.filter((t) => bad[t.id] === kind).map((t) => `**${t.key}**`))];
  const [repeat, old, deleted] = [of("repeat"), of("old"), of("deleted")];
  const missing = notCopied(s).map((r) => `**${r.key}**`);
  const parts: string[] = [];
  if (repeat.length) parts.push(`${list(repeat)} ${repeat.length > 1 ? "are" : "is"} counted more than once`);
  if (old.length) parts.push(`${list(old)} still ${old.length > 1 ? "have" : "has"} an old version`);
  if (deleted.length) parts.push(`${list(deleted)} ${deleted.length > 1 ? "were" : "was"} deleted at the source`);
  if (missing.length) parts.push(`${list(missing)} ${missing.length > 1 ? "are" : "is"} not copied`);
  return parts.length ? `The copy is wrong: ${parts.slice(0, 2).join("; ")}.` : "The copy matches the source.";
}

function verdictMarks(s: LoadState): Partial<TraceTables> {
  const bad = faults(s);
  const badges: Record<string, string> = { ...bad };
  for (const r of notCopied(s)) badges[r.id] = "not copied";
  return { roles: { removed: Object.keys(bad), sorted: s.target.filter((t) => !bad[t.id]).map((t) => t.id) }, badges };
}

function view(s: LoadState): VizFrame {
  const more = s.day < s.days.length ? ` ${plural(s.days.length - s.day, "more day")} to come.` : "";
  return { tables: picture(s), vars: totals(s), note: `Day ${s.day}. The source holds ${plural(s.source.length, "order")}, the target ${s.target.length || "none"}.${more}` };
}

const LINES: Record<Strategy, { clear?: number; read: number; write: number; update?: number }> = {
  full: { clear: 1, read: 3, write: 2 },
  append: { read: 3, write: 1 },
  merge: { read: 3, write: 7, update: 5 },
  partition: { clear: 2, read: 5, write: 3 },
};

function runLoad(s: LoadState, strategy: Strategy, day: number, crash: boolean) {
  const L = LINES[strategy];
  const rows = reads(s, strategy, day);
  const ids = rows.map((r) => r.id);
  const what = strategy === "full" ? "every order" : strategy === "partition" ? `every order placed on day ${day}` : `every order that changed on day ${day}`;
  let now = s;
  const frames: VizFrame[] = [];
  const show = (note: string, marks: Partial<TraceTables>, line?: number) => frames.push({ tables: picture(now, marks), vars: totals(now), note, ...(line ? { line } : {}) });

  show(`The load reads ${what}: ${rows.length ? plural(rows.length, "row") : "there is none"}.`, { roles: { compare: ids } }, L.read);

  if (L.clear) {
    const gone = s.target.filter((t) => !kept(s.target, strategy, day).includes(t)).map((t) => t.id);
    if (gone.length) {
      show(strategy === "full" ? "First it empties the target." : `First it clears day ${day} in the target. Other days stay.`, { struck: gone, roles: { compare: ids, removed: gone } }, L.clear);
      now = { ...now, target: kept(s.target, strategy, day) };
    }
  }

  const stop = crash ? Math.floor(rows.length / 2) : rows.length;
  for (const r of rows.slice(0, stop)) {
    const before = now.target.filter((t) => t.key === r.key);
    const id = `t${now.next}`;
    now = { ...now, target: write(now.target, r, strategy, id), next: now.next + 1 };
    if (strategy === "merge" && before.length) {
      const same = before.every((t) => t.amount === r.amount && t.day === r.day);
      const note = same ? `**${r.key}** is already there with ${r.amount}. Setting it again changes nothing.` : `**${r.key}** is already there, so its amount is set to ${r.amount}.`;
      show(note, { roles: { compare: [r.id], swap: before.map((t) => t.id) } }, L.update);
    } else {
      const again = strategy === "append" && before.length > 0;
      show(again ? `**${r.key}** is added, although the target has it already. Append never looks.` : `**${r.key}** is not in the target ${strategy === "merge" ? "yet" : "now"}, so it is added.`, { roles: { compare: [r.id], swap: [id] } }, L.write);
    }
  }

  if (crash && rows.length) {
    show(`The job dies after ${stop} of ${plural(rows.length, "row")}, and nothing cleans up. ${verdict(now)} Run the same load again.`, verdictMarks(now));
    return { frames, state: now, result: `died after ${stop} of ${rows.length}` };
  }
  show(verdict(now), verdictMarks(now));
  return { frames, state: now, result: `${plural(rows.length, "row")} read` };
}

function runDay(s: LoadState) {
  const day = s.day + 1;
  const frames: VizFrame[] = [];
  let now: LoadState = { ...s, day };
  for (const c of s.days[s.day]) {
    const old = now.source.find((r) => r.key === c.key);
    if (c.amount === 0 && old) {
      frames.push({ tables: picture(now, { struck: [old.id], roles: { removed: [old.id] } }), vars: totals(now), line: 3, note: `Day ${day}: **${c.key}** is deleted. Nothing in the table will say that it ever existed.` });
      now = { ...now, source: change(now.source, c, day) };
      continue;
    }
    now = { ...now, source: change(now.source, c, day) };
    const row = now.source.find((r) => r.key === c.key);
    if (!row) frames.push({ tables: picture(now), vars: totals(now), line: 3, note: `Day ${day}: a delete for **${c.key}**, which is not there. Nothing happens.` });
    else if (old) frames.push({ tables: picture(now, { cells: [{ row: row.id, col: "amount", role: "swap" }, { row: row.id, col: "changed", role: "swap" }] }), vars: totals(now), line: 2, note: `Day ${day}: **${c.key}** goes from ${old.amount} to ${c.amount}. It was placed on day ${old.day}, and that does not change.` });
    else frames.push({ tables: picture(now, { roles: { swap: [row.id] } }), vars: totals(now), line: 1, note: `Day ${day}: a new order, **${c.key}**, for ${c.amount}.` });
  }
  return { frames, state: now, result: `now day ${day}` };
}

// ── practice ──

const label = (strategy: Strategy) => STRATEGIES.find((x) => x.value === strategy)!.label;
const textOf = (days: Change[][]) => days.map((d) => d.map((c) => `${c.key}:${c.amount}`));

/** Two days at a shop: new orders, then more orders, changes and maybe a delete. */
function story(rng: Rng, first: number, news: number, changes: number, deletes: number): Change[][] {
  const amounts = rng.distinct(first + news + changes, 5, 40);
  const keys = Array.from({ length: first + news }, (_, i) => `A${i + 1}`);
  const day1 = keys.slice(0, first).map((key, i) => ({ key, amount: amounts[i] }));
  const touched = rng.shuffle(keys.slice(0, first)).slice(0, changes + deletes);
  const day2 = [
    ...touched.slice(0, changes).map((key, i) => ({ key, amount: amounts[first + news + i] })),
    ...touched.slice(changes).map((key) => ({ key, amount: 0 })),
    ...keys.slice(first).map((key, i) => ({ key, amount: amounts[first + i] })),
  ];
  return [day1, rng.shuffle(day2)];
}
/** Day 1 loaded once, then day 2 loaded `runs` times, always the same way. */
function twoDays(days: Change[][], strategy: Strategy, runs: number): LoadState {
  let s = nextDay(load(start(days), strategy, 1));
  for (let i = 0; i < runs; i++) s = load(s, strategy, 2);
  return s;
}
const content = (s: LoadState) => s.target.map((t) => `${t.key}/${t.day}/${t.amount}`).sort().join(" ");

const RULE: Record<Strategy, string> = {
  full: "A full load empties the target and copies everything, so running it again gives the same rows.",
  append: "Append adds whatever it reads and never looks at what is there, so every run adds rows.",
  merge: "Merge looks each id up: it updates the row if there is one and adds it if not. It never sees that an order was deleted.",
  partition: "Overwriting a partition replaces the orders placed that day and leaves other days alone, even if one of their orders changed.",
};

export default defineSim<LoadState, VizRecord[]>({
  slug: "incremental-load",
  title: "Loading a table, day by day",
  category: "data-systems",
  summary: "Copy a changing table with a full load, append, merge or partition overwrite, then run it again.",
  intro:
    "A shop's `orders` table keeps changing: new orders arrive, amounts are corrected, orders are deleted. Every day a job copies it into `orders_copy`. Jobs fail and get **run again**, so a good load leaves the same rows however often it runs.\n\nPick a way to load, press **Load**, then press it again. **Next day** moves the source on. **Crash halfway** stops the job after half its rows. A database undoes a single failed statement, but jobs that load in batches or write files can really stop like this.\n\n`day` is when an order was placed and never changes, so it can be the **partition** (the slice of the table that is replaced together). `changed` is the day of its last change. In the input, an amount of 0 deletes the order.",
  kind: "structure",
  lang: "sql",
  keywords: ["etl", "elt", "idempotent", "upsert", "backfill", "insert overwrite", "partition", "watermark", "pipeline", "retry", "duplicates"],
  complexity: [
    { label: "Full load", value: "all rows", note: "Always right, and slower every month." },
    { label: "Append", value: "new rows", note: "Cheapest, but a second run counts them twice." },
    { label: "Merge", value: "changed rows", note: "Safe to repeat. Needs a key to look rows up by. Misses deletes." },
    { label: "Overwrite partition", value: "one day's rows", note: "Safe to repeat. Needs a day that never changes." },
  ],
  input: recordsInput({
    label: "What happens at the source (order:amount)",
    minLen: 1,
    maxLen: 12,
    min: 0,
    max: 99,
    maxKeys: 6,
    maxKeyLen: 4,
    randomLen: [6, 9],
    randomKeys: ["A1", "A2", "A3", "A4", "A5"],
    default: "A1:20, A2:15, A3:30, A2:18, A4:25, A5:10, A3:0, A6:40",
    presets: [
      { label: "Only new orders", text: "A1:20, A2:15, A3:30, A4:25, A5:10, A6:40" },
      { label: "An old order changes", text: "A1:20, A2:15, A1:35, A3:30" },
      { label: "An order is deleted", text: "A1:20, A2:15, A1:0, A3:30" },
      { label: "One order, one day", text: "A1:20" },
    ],
  }),
  init: (records) => start(split(records.map((r) => ({ key: r.key, amount: r.value })))),
  view,
  snapshot: (s) => ({ day: s.day, target: s.target.map((t) => `${t.key}:${t.amount}`).sort() }),
  ops: [
    {
      id: "load",
      label: "Load",
      params: [
        { id: "how", label: "How", kind: "choice", options: STRATEGIES, default: "append" },
        { id: "day", label: "For day", kind: "choice", options: (s) => Array.from({ length: s.day }, (_, i) => ({ value: String(i + 1), label: String(i + 1) })), default: (s) => String(s.day) },
        { id: "crash", label: "Crash halfway", kind: "toggle", default: false },
      ],
      code: (p) => String(p.how),
      run(s, p) {
        const how = p.how as Strategy;
        const day = Number(p.day);
        if (load(s, how, day).target.length > MAX_TARGET) return { frames: [], state: s, error: `The target would grow past ${MAX_TARGET} rows. That is what repeated appends do. Load it another way, or reset.` };
        return runLoad(s, how, day, p.crash as boolean);
      },
    },
    { id: "next-day", label: "Next day", enabled: (s) => s.day < s.days.length, run: runDay },
  ],
  code: {
    full: ["DELETE FROM orders_copy;", "INSERT INTO orders_copy", "SELECT id, day, amount FROM orders;"],
    append: ["INSERT INTO orders_copy", "SELECT id, day, amount FROM orders", "WHERE changed = :day;"],
    merge: ["MERGE INTO orders_copy t", "USING (SELECT * FROM orders", "       WHERE changed = :day) s", "ON t.id = s.id", "WHEN MATCHED THEN UPDATE", "  SET day = s.day, amount = s.amount", "WHEN NOT MATCHED THEN INSERT", "  VALUES (s.id, s.day, s.amount);"],
    partition: ["DELETE FROM orders_copy", "WHERE day = :day;", "INSERT INTO orders_copy", "SELECT id, day, amount FROM orders", "WHERE day = :day;"],
    "next-day": ["INSERT INTO orders ...", "UPDATE orders SET amount = ...", "DELETE FROM orders ..."],
  },
  practice: [
    {
      id: "after-retry",
      label: "The target after a retry",
      generate(rng, d): VizQuestion {
        const strategy = rng.pick(["full", "append", "merge", "partition"] as Strategy[]);
        const days = d === 1 ? [story(rng, 3, 0, 0, 0)[0]] : story(rng, d === 2 ? 2 : 3, 1, 1, d === 3 ? 1 : 0);
        const loaded = load(start(days), strategy, 1);
        const before = d === 1 ? start(days) : nextDay(loaded);
        const after = load(load(before, strategy, d === 1 ? 1 : 2), strategy, d === 1 ? 1 : 2);
        const ask = d === 3 ? "total" : "rows";
        const answer = ask === "rows" ? after.target.length : total(after.target);
        const n = d === 1 ? 1 : 2;
        return {
          kind: "number",
          prompt: `The job for day ${n} uses **${label(strategy)}**. It finishes, but its "done" message is lost, so the scheduler runs it again. ${ask === "rows" ? "How many rows does the target hold after both runs?" : "What do the amounts in the target add up to after both runs?"}`,
          answer,
          explanation: `${RULE[strategy]} After two runs the target holds ${list(after.target.map((t) => `${t.key} (${t.amount})`))}: ${ask === "rows" ? plural(answer, "row") : `${after.target.map((t) => t.amount).join(" + ")} = ${answer}`}.`,
          frame: { tables: picture(before), note: `Before the job for day ${n} runs.` },
          data: { days: textOf(days), strategy, ask },
        };
      },
    },
    {
      id: "which-load",
      label: "Which load was it?",
      generate(rng, d): VizQuestion {
        const all = STRATEGIES.map((x) => x.value);
        for (let k = 0; ; k++) {
          const days = k < 80 ? story(rng, d === 1 ? 2 : 3, 1, 1, d === 3 ? 1 : rng.int(0, 1)) : [[{ key: "A1", amount: 20 }, { key: "A2", amount: 15 }], [{ key: "A1", amount: 25 }, { key: "A3", amount: 30 }]];
          const runs = d === 1 ? 1 : 2;
          const answer = k < 80 ? rng.int(0, 3) : 1;
          const out = all.map((x) => content(twoDays(days, x, runs)));
          if (out.filter((x) => x === out[answer]).length > 1) continue;
          const s = twoDays(days, all[answer], runs);
          return {
            kind: "choice",
            prompt: `Day 1 was loaded once and day 2 ${runs === 1 ? "once" : "twice"}, always the same way. Look at the target. Which way was it?`,
            options: STRATEGIES.map((x) => x.label),
            answer,
            explanation: `${RULE[all[answer]]} ${verdict(s)} No other way leaves exactly these rows.`,
            frame: { tables: picture(s), note: `After the ${runs === 1 ? "load" : "loads"} of day 2.` },
            data: { days: textOf(days), runs, options: all },
          };
        }
      },
    },
    {
      id: "wrong-row",
      label: "Spot the wrong row",
      generate(rng, d): VizQuestion {
        for (let k = 0; ; k++) {
          const strategy = k < 80 ? rng.pick(d === 1 ? (["append", "partition"] as Strategy[]) : (["append", "merge", "partition"] as Strategy[])) : "partition";
          const deletes = strategy === "merge" || (d === 3 && rng.chance(0.5)) ? 1 : 0;
          const days = k < 80 ? story(rng, d === 1 ? 2 : 3, d === 3 ? 2 : 1, deletes ? (strategy === "merge" ? 1 : 0) : 1, deletes) : [[{ key: "A1", amount: 20 }, { key: "A2", amount: 15 }], [{ key: "A1", amount: 25 }, { key: "A3", amount: 30 }]];
          const s = twoDays(days, strategy, 1);
          const bad = Object.entries(faults(s));
          if (bad.length !== 1 || bad[0][1] === "repeat") continue;
          const row = s.target.find((t) => t.id === bad[0][0])!;
          const why = bad[0][1] === "deleted" ? `**${row.key}** was deleted at the source on day 2, and a load only reads rows that are still there.` : `**${row.key}** is ${s.source.find((r) => r.key === row.key)!.amount} at the source now, but this row still says ${row.amount}.`;
          return {
            kind: "pick",
            prompt: `Day 1 and day 2 were each loaded once with **${label(strategy)}**. One row of the **target** disagrees with the source. Tap it.`,
            answer: row.id,
            explanation: `${why} ${RULE[strategy]}`,
            frame: { tables: picture(s), note: "After the load of day 2." },
            data: { days: textOf(days), strategy },
          };
        }
      },
    },
  ],
});
