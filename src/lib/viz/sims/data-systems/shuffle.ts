import { tagsFor, type Lane, type LaneItem, type TraceLanes } from "../../../../learn/widgets/iv/model.ts";
import { keyHash, keyHashText, recordsInput } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizQuestion, type VizRecord } from "../../types.ts";

/**
 * A shuffle: adding up a value per key when the records start out spread over map partitions. Every record goes to
 * reduce partition hash(key) % reducers, optionally after a map-side combine (one partial sum per key and partition).
 */

/** The input is cut into this many map partitions, in order, like the splits of a file. */
const MAPS = 3;
/** Products whose hashes leave different remainders by 2, 3 and 4, so no number of reducers sends them all to one place. */
const KEYS = ["tea", "jam", "nut", "fig", "kale"];

interface Part {
  id: string;
  label: string;
  records: VizRecord[];
}

export interface ShuffleState {
  parts: Part[];
}

// ── the algorithm, without frames ──

/** Cuts the records into MAPS runs whose sizes differ by at most one. */
function split(records: VizRecord[]): Part[] {
  const out: Part[] = [];
  let from = 0;
  for (let m = 0; m < MAPS; m++) {
    const size = Math.floor(records.length / MAPS) + (m < records.length % MAPS ? 1 : 0);
    out.push({ id: `m${m}`, label: `Map ${m}`, records: records.slice(from, from + size) });
    from += size;
  }
  return out;
}

/** One record per key: the first record of each key stays and takes the sum. */
function addUp(records: VizRecord[]): VizRecord[] {
  const sums = new Map<string, VizRecord>();
  for (const r of records) {
    const had = sums.get(r.key);
    sums.set(r.key, had ? { ...had, value: had.value + r.value } : r);
  }
  return [...sums.values()];
}

const target = (key: string, reducers: number) => keyHash(key) % reducers;
const keysOf = (parts: { records: VizRecord[] }[]) => [...new Set(parts.flatMap((p) => p.records.map((r) => r.key)))];
const countOf = (parts: { records: VizRecord[] }[]) => parts.reduce((n, p) => n + p.records.length, 0);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

// ── frames ──

const BEFORE = "Before the shuffle";
const AFTER = "After the shuffle";

function picture(maps: Part[], reduces: Part[] | null, tags: Record<string, number | undefined>): TraceLanes {
  const lane = (p: Part, group: string): Lane => ({
    id: p.id,
    label: p.label,
    group,
    items: p.records.map((r): LaneItem => ({ id: r.id, label: `${r.key}:${r.value}`, tag: tags[r.key] })),
  });
  return {
    lanes: [...maps.map((p) => lane(p, BEFORE)), ...(reduces ?? []).map((p) => lane(p, AFTER))],
    groups: reduces ? [BEFORE, AFTER] : [BEFORE],
    columns: Boolean(reduces),
  };
}

const emptyReduces = (n: number): Part[] => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, label: `Reduce ${i}`, records: [] }));

function view(s: ShuffleState): VizFrame {
  const n = countOf(s.parts);
  return {
    lanes: picture(s.parts, null, tagsFor(keysOf(s.parts))),
    note: `${plural(n, "record")} in ${MAPS} map partitions. To add up each key, all of its records must end up in the same place.`,
  };
}

function runShuffle(s: ShuffleState, reducers: number, combine: boolean) {
  const tags = tagsFor(keysOf(s.parts));
  const read = countOf(s.parts);
  // lines of the listing in use (the combine line is only there when it is on)
  const L = combine ? { combine: 2, hash: 4, send: 5, reduce: 7 } : { combine: 0, hash: 3, send: 4, reduce: 6 };
  let maps = s.parts;
  let reduces = emptyReduces(reducers);
  const frames: VizFrame[] = [];
  const show = (note: string, marks: Partial<TraceLanes> = {}, extra: Partial<VizFrame> = {}) => frames.push({ lanes: { ...picture(maps, reduces, tags), ...marks }, note, ...extra });

  show(`${plural(read, "record")} to add up by key, with ${plural(reducers, "reduce partition")} waiting. A key's records are still spread out.`, {}, { vars: { read, crossed: 0 }, line: 1 });

  if (combine) {
    for (const [m, part] of maps.entries()) {
      if (!part.records.length) continue;
      const merged = addUp(part.records);
      const repeated = keysOf([part]).filter((k) => part.records.filter((r) => r.key === k).length > 1);
      if (!repeated.length) {
        show(`${part.label} holds no key twice, so there is nothing to combine here.`, { active: [part.id] }, { line: L.combine });
        continue;
      }
      show(`${part.label} holds ${list(repeated.map((k) => `**${k}**`))} more than once. Those can be added up before anything is sent.`, { active: [part.id], roles: { compare: part.records.filter((r) => repeated.includes(r.key)).map((r) => r.id) } }, { line: L.combine });
      maps = maps.map((p, i) => (i === m ? { ...p, records: merged } : p));
      show(`${part.label} went from ${plural(part.records.length, "record")} to ${merged.length}: one partial sum per key.`, { active: [part.id], roles: { swap: merged.filter((r) => repeated.includes(r.key)).map((r) => r.id) } }, { line: L.combine });
    }
  }

  // where each key goes: the same answer in every map partition
  const badges: Record<string, string> = {};
  for (const key of keysOf(maps)) {
    const ids = maps.flatMap((p) => p.records.filter((r) => r.key === key).map((r) => r.id));
    const to = target(key, reducers);
    for (const id of ids) badges[id] = `to ${to}`;
    show(`hash(${key}) = ${keyHashText(key)} = ${keyHash(key)}, and ${keyHash(key)} % ${reducers} = ${to}. Every **${key}** goes to Reduce ${to}.`, { roles: { compare: ids }, active: [`p${to}`], badges: { ...badges } }, { line: L.hash });
  }

  let crossed = 0;
  for (const [m, part] of maps.entries()) {
    if (!part.records.length) continue;
    crossed += part.records.length;
    maps = maps.map((p, i) => (i === m ? { ...p, records: [] } : p));
    reduces = reduces.map((p, i) => ({ ...p, records: [...p.records, ...part.records.filter((r) => target(r.key, reducers) === i)] }));
    const left = Object.fromEntries(Object.entries(badges).filter(([id]) => maps.some((p) => p.records.some((r) => r.id === id))));
    show(`${part.label} sends its ${plural(part.records.length, "record")}, each to the partition its key hashes to. ${crossed} crossed so far.`, { roles: { swap: part.records.map((r) => r.id) }, badges: left }, { vars: { read, crossed }, line: L.send });
  }

  const settled: string[] = [];
  for (const [i, part] of reduces.entries()) {
    const sums = addUp(part.records);
    if (!sums.length) {
      show(`Reduce ${i} got nothing: no key hashes to ${i}. Its task still runs, on no data.`, { active: [part.id], roles: { sorted: settled.slice() } }, { line: L.reduce });
      continue;
    }
    reduces = reduces.map((p, k) => (k === i ? { ...p, records: sums } : p));
    show(`Reduce ${i} has every record of ${list(sums.map((r) => `**${r.key}**`))}, so it can finish on its own: ${list(sums.map((r) => `${r.key} ${r.value}`))}.`, { active: [part.id], roles: { found: sums.map((r) => r.id), sorted: settled.slice() } }, { line: L.reduce });
    settled.push(...sums.map((r) => r.id));
  }

  const saved = read - crossed;
  const end = combine ? (saved ? `Combining first kept ${plural(saved, "record")} off the network.` : "Combining saved nothing: no map partition held a key twice.") : `All ${read} had to move.`;
  show(`Done: ${plural(settled.length, "total")}, one per key. ${crossed} of ${plural(read, "record")} crossed. ${end}`, { roles: { sorted: settled } });
  return { frames, crossed, read };
}

// ── practice ──

const recordsOf = (rng: Rng, n: number, keys: string[]): VizRecord[] => Array.from({ length: n }, (_, i) => ({ id: `r${i + 1}`, key: rng.pick(keys), value: rng.int(1, 9) }));
const dataOf = (parts: Part[]) => parts.map((p) => p.records.map((r) => `${r.key}:${r.value}`));

export default defineSim<ShuffleState, VizRecord[]>({
  slug: "shuffle",
  title: "Shuffle",
  category: "data-systems",
  summary: "Add up values per key across partitions, and count the records that have to cross the network.",
  intro:
    "A market has a sales log like `tea:2` (two teas sold), cut into three **map partitions** that different machines read. To total each product, all of its records have to meet in one place. Moving them there is the **shuffle**.\n\nThe rule is `hash(key) % partitions`. Each machine works it out alone, and because the same key always gives the same number, every `tea` lands in the same **reduce partition** without anyone coordinating. The colour and the name on a block show its key.\n\nTurn on **Combine first** and each map partition adds up its own repeats before sending, so fewer records cross. The hash here adds up letter positions (a = 1) so you can check it by hand. Real engines use stronger ones, such as murmur hashes.",
  kind: "algorithm",
  keywords: ["spark", "mapreduce", "partition", "hash", "combiner", "group by", "reduceByKey", "wide transformation", "word count"],
  complexity: [
    { label: "Records moved", value: "n", note: "Without combining, every record crosses once." },
    { label: "With combining", value: "at most k × m", note: "k keys and m map partitions: one partial sum per key and partition." },
    { label: "Work", value: "O(n)", note: "Each record is hashed once and added once or twice. The network is the slow part." },
  ],
  input: recordsInput({
    label: "Records (product:amount)",
    minLen: 1,
    maxLen: 12,
    maxKeys: 5,
    maxKeyLen: 4,
    randomLen: [8, 12],
    randomKeys: KEYS,
    default: "tea:2, jam:1, tea:3, nut:4, jam:2, jam:5, kale:1, tea:1, nut:2",
    presets: [
      { label: "Many repeats", text: "tea:1, tea:2, tea:1, tea:4, jam:2, jam:1, jam:3, jam:1, nut:5, nut:1, nut:2, nut:1" },
      { label: "No repeats inside a partition", text: "tea:2, jam:1, nut:4, tea:3, jam:2, nut:1, tea:1, jam:5, nut:2" },
      { label: "One hot key", text: "tea:1, tea:2, tea:3, tea:1, jam:2, tea:4, tea:1, tea:2, nut:1, tea:5" },
      { label: "One record", text: "tea:2" },
    ],
  }),
  init: (records) => ({ parts: split(records) }),
  view,
  ops: [
    {
      id: "shuffle",
      label: "Shuffle",
      params: [
        {
          id: "reducers",
          label: "Reduce partitions",
          kind: "choice",
          options: [2, 3, 4].map((n) => ({ value: String(n), label: String(n) })),
          default: "3",
        },
        { id: "combine", label: "Combine first", kind: "toggle", default: false },
      ],
      code: (p) => (p.combine ? "combined" : "plain"),
      run(s, p) {
        const { frames, crossed, read } = runShuffle(s, Number(p.reducers), p.combine as boolean);
        return { frames, state: s, result: `${crossed} of ${read} crossed` };
      },
    },
  ],
  code: {
    plain: ["for each map partition:", "  for each record (key, value):", "    p = hash(key) % reducers", "    send the record to partition p", "for each reduce partition:", "  add up the values of each key"],
    combined: ["for each map partition:", "  add up the values of each key", "  for each partial sum (key, value):", "    p = hash(key) % reducers", "    send the partial sum to partition p", "for each reduce partition:", "  add up the partial sums of each key"],
  },
  practice: [
    {
      id: "target",
      label: "Where a key lands",
      generate(rng, d): VizQuestion {
        const reducers = d === 1 ? 2 : d === 2 ? 3 : 4;
        const parts = split(recordsOf(rng, 6 + d, KEYS));
        const key = rng.pick(keysOf(parts));
        const h = keyHash(key);
        const given = d === 3 ? `The hash adds up letter positions (a = 1, z = 26).` : `hash(${key}) = ${h}.`;
        const lanes = picture(parts, emptyReduces(reducers), tagsFor(keysOf(parts)));
        return {
          kind: "pick",
          prompt: `Records go to partition \`hash(key) % ${reducers}\`. ${given} Which reduce partition gets **${key}**? Tap it.`,
          answer: `p${h % reducers}`,
          explanation: `${d === 3 ? `${keyHashText(key)} = ${h}, and ` : ""}${h} % ${reducers} = ${h % reducers}: the remainder after dividing by the number of partitions. Every ${key} record gets the same answer, whichever map partition it starts in.`,
          frame: { lanes, note: `${reducers} reduce partitions are waiting.` },
          data: { key, reducers },
        };
      },
    },
    {
      id: "crossing",
      label: "How many records cross",
      generate(rng, d): VizQuestion {
        const combine = d === 1 ? rng.chance(0.5) : true;
        const parts = split(recordsOf(rng, d === 3 ? 12 : 9, KEYS.slice(0, d === 1 ? 2 : d + 1)));
        const n = countOf(parts);
        const after = parts.map((p) => addUp(p.records).length);
        const crossed = combine ? after.reduce((a, b) => a + b, 0) : n;
        return {
          kind: "number",
          prompt: `The job adds up values per key ${combine ? "and **combines first**: each map partition adds up its own repeats before sending" : "**without** combining first"}. How many records cross in the shuffle?`,
          answer: crossed,
          explanation: combine ? `After combining, a map partition sends one record per different key it holds: ${after.join(" + ")} = ${crossed}, instead of ${n}.` : `Without combining, every record is sent as it is, so all ${n} cross.`,
          frame: { lanes: picture(parts, null, tagsFor(keysOf(parts))), note: `${n} records before the shuffle.` },
          data: { parts: dataOf(parts), combine },
        };
      },
    },
    {
      id: "fullest",
      label: "The fullest partition",
      generate(rng, d): VizQuestion {
        const reducers = d === 1 ? 2 : 3;
        // retry until one partition is strictly the fullest
        for (let k = 0; ; k++) {
          const records = k < 60 ? recordsOf(rng, 7 + d, KEYS) : ["tea", "tea", "tea", "tea", "nut"].map((key, i) => ({ id: `r${i + 1}`, key, value: 1 }));
          const parts = split(records);
          const counts = Array.from({ length: reducers }, (_, i) => records.filter((r) => target(r.key, reducers) === i).length);
          const most = Math.max(...counts);
          if (counts.filter((c) => c === most).length > 1) continue;
          const at = counts.indexOf(most);
          const hashes = keysOf(parts).map((key) => (d === 3 ? key : `${key} ${keyHash(key)}`));
          return {
            kind: "pick",
            prompt: `${d === 3 ? "The hash adds up letter positions (a = 1)." : `The hashes are: ${hashes.join(", ")}.`} No combining, and records go to \`hash(key) % ${reducers}\`. Which reduce partition gets the **most** records? Tap it.`,
            answer: `p${at}`,
            explanation: `Take each key's hash % ${reducers}, then count records: ${counts.map((c, i) => `Reduce ${i} gets ${c}`).join(", ")}. The hash spreads keys, not records, so a common key makes one partition heavy.`,
            frame: { lanes: picture(parts, emptyReduces(reducers), tagsFor(keysOf(parts))), note: `${plural(records.length, "record")} before the shuffle.` },
            data: { parts: dataOf(parts), reducers },
          };
        }
      },
    },
  ],
});
