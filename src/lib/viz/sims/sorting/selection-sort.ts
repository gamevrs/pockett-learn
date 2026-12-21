import { numbersInput } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizQuestion } from "../../types.ts";

/**
 * Selection sort on bars. Each pass scans the unsorted part for its smallest value and swaps it to the front of that
 * part. The long-distance swap can carry a value past an equal one, so the sort is not stable; the tags row (5a, 5b)
 * under the bars shows it happening.
 */

type State = { values: number[] };

const CODE = [
  "for i = 0 to n - 2:",
  "  min = i",
  "  for j = i + 1 to n - 1:",
  "    if a[j] < a[min]: min = j",
  "  if min != i: swap a[i] and a[min]",
];

const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);
const list = (a: (number | string)[]) => a.join(", ");
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : word.endsWith("s") ? "es" : "s"}`;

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

/** The plain algorithm on tagged items, no frames: the array after each pass, and the counters. */
export function selectionTrace(input: number[]) {
  const a = input.slice();
  const tags = tagValues(input);
  const afterPass: number[][] = [];
  let comparisons = 0;
  let swaps = 0;
  for (let i = 0; i < a.length - 1; i++) {
    let min = i;
    for (let j = i + 1; j < a.length; j++) {
      comparisons++;
      if (a[j] < a[min]) min = j;
    }
    if (min !== i) {
      [a[i], a[min]] = [a[min], a[i]];
      [tags[i], tags[min]] = [tags[min], tags[i]];
      swaps++;
    }
    afterPass.push(a.slice());
  }
  return { sorted: a, tags, afterPass, comparisons, swaps };
}

function sortFrames(input: number[]) {
  const n = input.length;
  const a = input.slice();
  const tags = tagValues(input);
  const dup = new Set(input).size < n;
  const frames: VizFrame[] = [];
  let comparisons = 0;
  let swaps = 0;
  const push = (f: Omit<VizFrame, "array">) => frames.push({ array: a.slice(), ...(dup ? { grid: [["tags", ...tags]] } : {}), ...f });
  if (n === 0) {
    frames.push({ array: [], note: "Nothing to sort: the list is empty." });
    return { frames, comparisons, swaps };
  }
  push({ bars: true, line: 1, vars: { i: "–", min: "–", swaps }, note: `Start: ${plural(n, "value")}. Each pass finds the smallest value left and puts it at the front of the unsorted part.` });
  if (n === 1) {
    push({ roles: { sorted: [0] }, note: "One value is already sorted." });
    return { frames, comparisons, swaps };
  }
  for (let i = 0; i < n - 1; i++) {
    let min = i;
    push({ roles: { pivot: [i], sorted: range(0, i) }, pointers: { i }, line: 2, vars: { i, min, swaps }, note: `Pass ${i + 1}: start with ${a[i]} at index ${i} as the smallest seen so far.` });
    for (let j = i + 1; j < n; j++) {
      comparisons++;
      const smaller = a[j] < a[min];
      push({
        roles: { compare: [j], pivot: [min], sorted: range(0, i) },
        pointers: { i, j },
        line: 4,
        vars: { i, min, swaps },
        note: smaller ? `${a[j]} < ${a[min]}: ${a[j]} is the new smallest, at index ${j}.` : `${a[j]} ≥ ${a[min]}: ${a[min]} stays the smallest.`,
      });
      if (smaller) min = j;
    }
    if (min === i) {
      push({ roles: { sorted: range(0, i + 1) }, pointers: { i }, line: 5, vars: { i, min, swaps }, note: `${a[i]} is already the smallest left, so no swap is needed. Index ${i} is final.` });
      continue;
    }
    // does the swap carry a[i] past an equal value? then the order of equal values changes
    const jumped = range(i + 1, min).find((k) => a[k] === a[i]);
    const [x, y] = [a[i], a[min]];
    [a[i], a[min]] = [y, x];
    [tags[i], tags[min]] = [tags[min], tags[i]];
    swaps++;
    push({
      roles: { swap: [i, min], sorted: range(0, i) },
      pointers: { i },
      line: 5,
      vars: { i, min, swaps },
      note:
        jumped !== undefined
          ? `Swap ${y} into index ${i}. ${tags[min]} jumps past the equal ${tags[jumped]}, so equal values change order: selection sort is not stable.`
          : `Swap ${y} into index ${i}: it is the smallest of what was left, so index ${i} is final.`,
    });
  }
  push({ roles: { sorted: range(0, n) }, vars: { i: "–", min: "–", swaps }, note: `Sorted with ${plural(comparisons, "comparison")} and ${plural(swaps, "swap")}. The last value is in place once the rest are.` });
  return { frames, comparisons, swaps };
}

function unsorted(rng: Rng, n: number, hi: number): number[] {
  for (let tries = 0; tries < 20; tries++) {
    const a = rng.distinct(n, 1, hi);
    if (a.some((v, i) => i > 0 && a[i - 1] > v)) return a;
  }
  return range(0, n).map((i) => n - i);
}

export default defineSim<State, number[]>({
  slug: "selection-sort",
  title: "Selection sort",
  category: "sorting",
  summary: "Find the smallest value left, swap it to the front, and repeat on the rest.",
  intro:
    "Each pass scans the unsorted part from left to right, keeping the smallest value seen so far (the dark **current minimum**). At the end of the scan that value swaps into the first unsorted slot, which is then **final** (green).\n\nIt always makes the same number of comparisons, whatever the order, but at most n - 1 swaps. When values repeat, watch the tags row (5a, 5b): a long swap can carry a value past an equal one, so selection sort is **not stable**.",
  kind: "algorithm",
  keywords: ["minimum", "select", "unstable", "few swaps"],
  complexity: [
    { label: "Comparisons", value: "n(n - 1)/2", note: "The same on every input: each pass scans the whole unsorted part." },
    { label: "Time", value: "O(n²)", note: "Best, average and worst case alike." },
    { label: "Swaps", value: "at most n - 1", note: "One per pass, skipped when the minimum is already in place." },
    { label: "Extra space", value: "O(1)", note: "Sorts in place." },
    { label: "Stable", value: "No", note: "A swap can jump a value over an equal one." },
  ],
  input: numbersInput({
    minLen: 0,
    maxLen: 16,
    min: 1,
    max: 99,
    randomLen: [6, 10],
    default: "29, 64, 13, 41, 7, 52, 22",
    presets: [
      { label: "Random-looking", text: "29, 64, 13, 41, 7, 52, 22" },
      { label: "Equal values swap order", text: "5, 8, 5, 2, 9" },
      { label: "Reversed", text: "48, 40, 33, 25, 17, 10, 4" },
      { label: "Already sorted (still n²/2 comparisons)", text: "2, 9, 15, 27, 38, 46" },
      { label: "One value", text: "11" },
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
          note: `${plural(s.values.length, "value")}, not sorted yet. Press Sort to watch each pass pick the smallest.`,
        },
  snapshot: (s) => s.values,
  ops: [
    {
      id: "sort",
      label: "Sort",
      run(state) {
        const { frames, comparisons, swaps } = sortFrames(state.values);
        return { frames, state: { values: [...state.values].sort((x, y) => x - y) }, result: `${plural(comparisons, "comparison")}, ${plural(swaps, "swap")}` };
      },
    },
  ],
  code: { sort: CODE },
  practice: [
    {
      id: "after-pass",
      label: "Array after pass k",
      generate(rng, difficulty) {
        const n = difficulty === 1 ? 5 : difficulty === 2 ? 6 : 7;
        const array = unsorted(rng, n, 30);
        const k = difficulty === 1 ? 1 : rng.int(2, 3);
        const after = selectionTrace(array).afterPass[k - 1];
        return {
          kind: "text",
          prompt: `Selection sort runs on [${list(array)}]. Type the array after pass ${k}.`,
          answer: [list(after), after.join(" ")],
          explanation: `Pass ${k} finds the smallest value in indexes ${k - 1} to ${n - 1} and swaps it into index ${k - 1}. After ${plural(k, "pass")} the ${k} smallest values are at the front: [${list(after)}].`,
          frame: { array, bars: true, note: "The array before sorting." },
          data: { array, k },
        };
      },
    },
    {
      id: "swaps",
      label: "Number of swaps",
      generate(rng, difficulty) {
        const n = difficulty === 1 ? 4 : difficulty === 2 ? 5 : 7;
        const array = unsorted(rng, n, 20);
        const { swaps } = selectionTrace(array);
        return {
          kind: "number",
          prompt: `How many swaps does selection sort make on [${list(array)}]? A pass whose minimum is already in place makes no swap.`,
          answer: swaps,
          explanation: `There are ${n - 1} passes, one possible swap each. Count the passes where the smallest value left is not already at the front of the unsorted part: ${swaps}.`,
          data: { array },
        };
      },
    },
    {
      id: "stability",
      label: "Order of equal values",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 3 : difficulty === 2 ? 5 : 6;
        // look for an input where the order of equal values really changes; fall back to a known one
        let array = [5, 5, 2];
        for (let tries = 0; tries < 40; tries++) {
          const cand = Array.from({ length: n }, () => rng.int(1, difficulty === 1 ? 4 : 6));
          if (new Set(cand).size === n) continue;
          const t = selectionTrace(cand).tags;
          const stable = cand.map((v, i) => ({ v, tag: tagValues(cand)[i] })).sort((x, y) => x.v - y.v).map((x) => x.tag);
          if (t.join() !== stable.join()) {
            array = cand;
            break;
          }
        }
        const tagged = tagValues(array);
        const finalTags = selectionTrace(array).tags;
        return {
          kind: "text",
          prompt: `Selection sort runs on [${list(tagged)}]. The letters only tell equal values apart. Type the final order, letters included.`,
          answer: [list(finalTags), finalTags.join(" ")],
          explanation: `Follow the swaps: each pass swaps the first smallest value it finds into the front, and the value it swaps out can land past an equal one. Result: [${list(finalTags)}]. A stable sort would keep the letters in order.`,
          data: { array },
        };
      },
    },
  ],
});
