import { numbersInput } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizQuestion } from "../../types.ts";

/**
 * Counting sort on small whole-number keys. Count each key, turn the counts into prefix sums (next[v] = how many
 * values are smaller than v, so where the first v goes), then place the values left to right, each at next[key],
 * bumping next[key] as it goes. That keeps equal keys in input order (stable), shown with tags 3a, 3b.
 */

type State = { values: number[] };

const CODE = [
  "count[v] = 0 for every key v from 0 to max",
  "for x in a: count[x] = count[x] + 1",
  "next[0] = 0",
  "for v = 1 to max: next[v] = next[v - 1] + count[v - 1]",
  "for x in a, from left to right:",
  "  out[next[x]] = x",
  "  next[x] = next[x] + 1",
  "copy out back into a",
];

const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);
const list = (a: (number | string)[]) => a.join(", ");
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Copies of a repeated value get letters in input order (5a, 5b); values that appear once keep their plain number. */
function tagValues(values: number[]): string[] {
  const total = new Map<number, number>();
  for (const v of values) total.set(v, (total.get(v) ?? 0) + 1);
  const seen = new Map<number, number>();
  return values.map((v) => {
    if ((total.get(v) ?? 0) < 2) return String(v);
    const k = seen.get(v) ?? 0;
    seen.set(v, k + 1);
    return `${v}${String.fromCharCode(97 + k)}`;
  });
}

/** The plain algorithm, no frames: counts, first positions (prefix sums), the output index of each input value. */
export function countingTrace(input: number[]) {
  const max = input.length ? Math.max(...input) : 0;
  const count = Array.from({ length: max + 1 }, () => 0);
  for (const x of input) count[x]++;
  const start = count.map(() => 0);
  for (let v = 1; v <= max; v++) start[v] = start[v - 1] + count[v - 1];
  const next = start.slice();
  const out: number[] = Array.from({ length: input.length }, () => 0);
  const placedAt = input.map((x) => {
    const pos = next[x]++;
    out[pos] = x;
    return pos;
  });
  return { max, count, start, out, placedAt };
}

function sortFrames(input: number[]) {
  const n = input.length;
  const frames: VizFrame[] = [];
  if (n === 0) {
    frames.push({ array: [], note: "Nothing to sort: the list is empty." });
    return { frames, max: 0 };
  }
  const tags = tagValues(input);
  const dup = new Set(input).size < n;
  const max = Math.max(...input);
  const count = Array.from({ length: max + 1 }, () => 0);
  const next: (number | null)[] = count.map(() => null);
  const out: (string | null)[] = Array.from({ length: n }, () => null);
  const outValues: number[] = Array.from({ length: n }, () => 0);
  const lbl = (i: number) => (dup ? tags[i] : String(input[i]));
  // grid rows: tags (when values repeat), key, count, next, out
  const top = dup ? 1 : 0;
  const R = { key: top, count: top + 1, next: top + 2, out: top + 3 };
  const grid = () => [
    ...(dup ? [["tags", ...tags]] : []),
    ["key", ...count.map((_, v) => String(v))],
    ["count", ...count.map(String)],
    ["next", ...next.map((x) => (x === null ? "" : String(x)))],
    ["out", ...out.map((x) => x ?? "")],
  ];
  const push = (f: Omit<VizFrame, "grid">, cells: { r: number; c: number }[] = []) =>
    frames.push({ array: input.slice(), grid: grid(), ...(cells.length ? { cells: cells.map((x) => ({ r: x.r, c: x.c + 1, tone: "active" as const })) } : {}), ...f });

  push({ bars: true, line: 1, vars: { max }, note: `Keys run from 0 to ${max}, so make ${plural(max + 1, "counter")}, all 0. No value is ever compared with another.` });
  input.forEach((x, i) => {
    count[x]++;
    push({ roles: { compare: [i] }, pointers: { i }, line: 2, vars: { max }, note: `${lbl(i)}: count[${x}] goes up to ${count[x]}.` }, [{ r: R.count, c: x }]);
  });
  for (let v = 0; v <= max; v++) {
    next[v] = v === 0 ? 0 : (next[v - 1] as number) + count[v - 1];
    const s = next[v] as number;
    const tail = count[v] ? `, so the first ${v} goes to index ${s}.` : ` (there are no ${v}s; the next key still needs the total).`;
    push(
      { line: v === 0 ? 3 : 4, vars: { max }, note: v === 0 ? `next[0] = 0: nothing is smaller than 0${count[0] ? ", so the first 0 goes to index 0" : ""}.` : `next[${v}] = ${next[v - 1]} + ${count[v - 1]} = ${s}: ${plural(s, "value")} ${s === 1 ? "is" : "are"} smaller than ${v}${tail}` },
      v === 0 ? [{ r: R.next, c: 0 }] : [{ r: R.next, c: v }, { r: R.next, c: v - 1 }, { r: R.count, c: v - 1 }],
    );
  }
  input.forEach((x, i) => {
    const pos = next[x] as number;
    out[pos] = lbl(i);
    outValues[pos] = x;
    next[x] = pos + 1;
    const more = input.slice(i + 1).includes(x);
    push(
      { roles: { compare: [i] }, pointers: { i }, line: 6, vars: { max }, note: `${lbl(i)} goes to out[${pos}], and next[${x}] moves on to ${pos + 1}${more ? `, so the next ${x} lands after it: equal keys keep their order` : ""}.` },
      [{ r: R.out, c: pos }, { r: R.next, c: x }],
    );
  });
  frames.push({ array: outValues.slice(), grid: grid(), roles: { swap: range(0, n) }, line: 8, vars: { max }, note: "Copy out back into the array." });
  frames.push({ array: outValues.slice(), grid: grid(), roles: { sorted: range(0, n) }, vars: { max }, note: `Sorted: ${plural(n, "value")} counted and placed with no comparisons, in O(n + k) for ${plural(max + 1, "key")}.` });
  return { frames, max };
}

/** Random small keys with at least one repeat, so stability questions have something to ask. */
function keysWithRepeat(rng: Rng, n: number, maxKey: number): number[] {
  for (let tries = 0; tries < 30; tries++) {
    const a = Array.from({ length: n }, () => rng.int(0, maxKey));
    if (new Set(a).size < n) return a;
  }
  return [2, 0, 2, 1, ...Array.from({ length: Math.max(0, n - 4) }, (_, i) => i % (maxKey + 1))];
}

export default defineSim<State, number[]>({
  slug: "counting-sort",
  title: "Counting sort",
  category: "sorting",
  summary: "Sort small whole numbers by counting each key, then placing values with prefix sums.",
  intro:
    "Counting sort never compares two values. It counts how often each key appears (the **count** row), then adds the counts up from the left: **next** holds, for each key, how many values are smaller, which is exactly where the first copy of that key belongs.\n\nThe last pass walks the input from left to right and drops each value into **out** at next[key], then moves next[key] on by one. Equal keys therefore come out in the order they went in: the tags (3a, 3b) stay in order, so counting sort is **stable**, which is what lets radix sort build on it.",
  kind: "algorithm",
  keywords: ["counting", "prefix sum", "histogram", "non-comparison sort", "stable", "bucket"],
  complexity: [
    { label: "Time", value: "O(n + k)", note: "n values, k possible keys (here max + 1)." },
    { label: "Extra space", value: "O(n + k)", note: "The counts and the out row." },
    { label: "Comparisons", value: "none", note: "So the n log n lower bound for comparison sorts does not apply." },
    { label: "Stable", value: "Yes", note: "Placing left to right keeps equal keys in input order." },
  ],
  input: numbersInput({
    label: "Keys (0 to 9)",
    minLen: 0,
    maxLen: 12,
    min: 0,
    max: 9,
    randomLen: [6, 10],
    default: "3, 1, 4, 1, 5, 2, 3, 0",
    presets: [
      { label: "Repeated keys", text: "3, 1, 4, 1, 5, 2, 3, 0" },
      { label: "All the same key", text: "4, 4, 4, 4, 4" },
      { label: "Gaps in the keys", text: "9, 0, 7, 0, 9, 2" },
      { label: "Already sorted", text: "0, 1, 2, 3, 4, 5" },
      { label: "One value", text: "6" },
      { label: "Empty", text: "" },
    ],
  }),
  init: (values) => ({ values }),
  view: (s) =>
    s.values.length === 0
      ? { array: [], note: "The list is empty, so there is nothing to sort." }
      : {
          array: s.values.slice(),
          bars: true,
          ...(new Set(s.values).size < s.values.length ? { grid: [["tags", ...tagValues(s.values)]] } : {}),
          note: `${plural(s.values.length, "value")} with keys up to ${Math.max(...s.values)}. Press Sort to count them.`,
        },
  snapshot: (s) => s.values,
  ops: [
    {
      id: "sort",
      label: "Sort",
      run(state) {
        const { frames, max } = sortFrames(state.values);
        const n = state.values.length;
        return { frames, state: { values: [...state.values].sort((x, y) => x - y) }, result: n ? `keys 0..${max}: ${plural(n, "value")} placed, 0 comparisons` : "nothing to sort" };
      },
    },
  ],
  code: { sort: CODE },
  practice: [
    {
      id: "counts",
      label: "The count row",
      generate(rng, difficulty) {
        const n = difficulty === 1 ? 5 : difficulty === 2 ? 7 : 10;
        const array = keysWithRepeat(rng, n, difficulty === 1 ? 3 : difficulty === 2 ? 5 : 9);
        const { count, max } = countingTrace(array);
        return {
          kind: "text",
          prompt: `Counting sort runs on [${list(array)}]. Type the count row, count[0] to count[${max}].`,
          answer: [list(count), count.join(" ")],
          explanation: `count[v] is how many times v appears. Keys that never appear still get a 0: [${list(count)}]. The counts add up to ${n}, the number of values.`,
          data: { array },
        };
      },
    },
    {
      id: "starts",
      label: "Where each key starts",
      generate(rng, difficulty) {
        const n = difficulty === 1 ? 5 : difficulty === 2 ? 7 : 10;
        const array = keysWithRepeat(rng, n, difficulty === 1 ? 3 : difficulty === 2 ? 5 : 9);
        const { count, start, max } = countingTrace(array);
        return {
          kind: "text",
          prompt: `Counting sort on [${list(array)}] has counts [${list(count)}] for keys 0 to ${max}. Type next[0] to next[${max}] after the prefix sums: the index where the first copy of each key goes.`,
          answer: [list(start), start.join(" ")],
          explanation: `next[0] = 0, and each next[v] = next[v - 1] + count[v - 1]: the number of values smaller than v. That gives [${list(start)}].`,
          data: { array },
        };
      },
    },
    {
      id: "landing",
      label: "Where a repeated key lands",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 5 : difficulty === 2 ? 7 : 9;
        const array = keysWithRepeat(rng, n, difficulty === 1 ? 3 : 6);
        const tags = tagValues(array);
        const { placedAt, start } = countingTrace(array);
        const repeated = array.map((_, i) => i).filter((i) => tags[i] !== String(array[i]));
        const pickFrom = difficulty === 1 ? repeated : repeated.filter((i) => !tags[i].endsWith("a"));
        const i = rng.pick(pickFrom.length ? pickFrom : repeated);
        const x = array[i];
        const before = array.slice(0, i).filter((v) => v === x).length;
        return {
          kind: "number",
          prompt: `Counting sort runs on [${list(tags)}] (letters tell equal keys apart). At which index of the output does ${tags[i]} land?`,
          answer: placedAt[i],
          explanation: `${plural(start[x], "value")} ${start[x] === 1 ? "is" : "are"} smaller than ${x}, so the first ${x} goes to index ${start[x]}. ${before === 0 ? `${tags[i]} is the first ${x}` : `${plural(before, `earlier ${x}`)} ${before === 1 ? "comes" : "come"} before ${tags[i]} in the input, and placing left to right keeps that order`}, so it lands at ${placedAt[i]}.`,
          data: { array, i },
        };
      },
    },
  ],
});
