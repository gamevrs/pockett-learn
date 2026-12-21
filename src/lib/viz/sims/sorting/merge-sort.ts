import { numbersInput } from "../../input.ts";
import { defineSim, type VizFrame, type VizQuestion } from "../../types.ts";

/**
 * Top-down merge sort on bars. Each call splits its range in half (the shaded window), sorts both halves, then merges
 * them into a temporary row by repeatedly taking the smaller front value, and copies the row back. The call stack and
 * the recursion depth sit beside the bars. Ties take the left value first, so equal values keep their order (stable).
 */

type State = { values: number[] };

const CODE = [
  "sort(lo, hi):",
  "  if lo >= hi: return (one value is sorted)",
  "  mid = (lo + hi) / 2, rounded down",
  "  sort(lo, mid), then sort(mid + 1, hi)",
  "  i = lo, j = mid + 1, temp = empty",
  "  while i <= mid and j <= hi:",
  "    move the smaller of a[i], a[j] to temp (a[i] on a tie)",
  "  move whatever is left in either half to temp",
  "  copy temp back into a[lo..hi]",
];

const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);
const list = (a: (number | string)[]) => a.join(", ");
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
/** A range for notes: "3..5", or "index 4" when it is one cell. */
const span = (lo: number, hi: number) => (lo === hi ? `index ${lo}` : `${lo}..${hi}`);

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

/** Comparisons needed to merge two sorted lists: one per value moved while both still have values. */
export function mergeCount(left: number[], right: number[]): number {
  let i = 0;
  let j = 0;
  let c = 0;
  while (i < left.length && j < right.length) {
    c++;
    if (left[i] <= right[j]) i++;
    else j++;
  }
  return c;
}

/** The plain algorithm, no frames: the array after each merge, the counters and the deepest call. */
export function mergeTrace(input: number[]) {
  const a = input.slice();
  const afterMerge: number[][] = [];
  let comparisons = 0;
  let maxDepth = 0;
  const rec = (lo: number, hi: number, depth: number) => {
    maxDepth = Math.max(maxDepth, depth);
    if (lo >= hi) return;
    const mid = Math.floor((lo + hi) / 2);
    rec(lo, mid, depth + 1);
    rec(mid + 1, hi, depth + 1);
    const left = a.slice(lo, mid + 1);
    const right = a.slice(mid + 1, hi + 1);
    comparisons += mergeCount(left, right);
    const merged: number[] = [];
    let i = 0;
    let j = 0;
    while (i < left.length && j < right.length) merged.push(left[i] <= right[j] ? left[i++] : right[j++]);
    merged.push(...left.slice(i), ...right.slice(j));
    merged.forEach((v, k) => (a[lo + k] = v));
    afterMerge.push(a.slice());
  };
  if (a.length) rec(0, a.length - 1, 0);
  return { sorted: a, afterMerge, comparisons, merges: afterMerge.length, maxDepth };
}

function sortFrames(input: number[]) {
  const n = input.length;
  const a = input.slice();
  const tags = tagValues(input);
  const dup = new Set(input).size < n;
  const frames: VizFrame[] = [];
  const calls: string[] = [];
  let comparisons = 0;
  let merges = 0;
  let maxDepth = 0;
  const lbl = (v: number, tag: string) => (dup ? tag : String(v));
  /** The grid: the tags row (when values repeat) and the temp row while a merge is running. */
  const push = (f: Omit<VizFrame, "array" | "grid" | "cells" | "stacks">, temp?: { items: string[]; size: number; fresh: number[] }) => {
    const grid: string[][] = [];
    if (dup) grid.push(["tags", ...tags]);
    if (temp) grid.push(["temp", ...temp.items, ...Array.from({ length: temp.size - temp.items.length }, () => "")]);
    const cells = temp ? temp.fresh.map((k) => ({ r: grid.length - 1, c: k + 1, tone: "active" as const })) : undefined;
    frames.push({ array: a.slice(), grid, ...(cells?.length ? { cells } : {}), stacks: [{ label: "Calls", kind: "stack", items: calls.map((c) => `sort ${c}`) }], ...f });
  };
  if (n === 0) {
    frames.push({ array: [], note: "Nothing to sort: the list is empty." });
    return { frames, comparisons, merges, maxDepth };
  }
  push({ bars: true, line: 1, vars: { depth: 0, lo: 0, hi: n - 1 }, note: `Start: sort indexes 0 to ${n - 1}. Each call halves its range until one value is left, then merges on the way back.` });

  const merge = (lo: number, mid: number, hi: number, depth: number) => {
    merges++;
    const size = hi - lo + 1;
    const temp: number[] = [];
    const tempTags: string[] = [];
    const items = () => temp.map((v, k) => lbl(v, tempTags[k]));
    const taken: number[] = [];
    let i = lo;
    let j = mid + 1;
    push(
      { range: [lo, hi], pointers: { i, j }, line: 5, vars: { depth, lo, hi }, note: `Depth ${depth}: merge ${span(lo, mid)} with ${span(mid + 1, hi)}. Both halves are sorted, so the next smallest value is at the front of one of them.` },
      { items: [], size, fresh: [] },
    );
    while (i <= mid && j <= hi) {
      comparisons++;
      const left = a[i] <= a[j];
      const pick = left ? i : j;
      const [x, y] = [lbl(a[i], tags[i]), lbl(a[j], tags[j])];
      temp.push(a[pick]);
      tempTags.push(tags[pick]);
      taken.push(pick);
      push(
        {
          range: [lo, hi],
          roles: { compare: [i, j] },
          done: taken.slice(),
          pointers: { i, j },
          line: 7,
          vars: { depth, lo, hi },
          note: left
            ? `${x} ≤ ${y}: move ${x} from the left half to temp${a[i] === a[j] ? ". On a tie the left one goes first, so equal values keep their order" : ""}.`
            : `${y} < ${x}: move ${y} from the right half to temp.`,
        },
        { items: items(), size, fresh: [temp.length - 1] },
      );
      if (left) i++;
      else j++;
    }
    const rest = i <= mid ? range(i, mid + 1) : range(j, hi + 1);
    if (rest.length) {
      const start = temp.length;
      for (const k of rest) {
        temp.push(a[k]);
        tempTags.push(tags[k]);
        taken.push(k);
      }
      push(
        { range: [lo, hi], done: taken.slice(), line: 8, vars: { depth, lo, hi }, note: `The ${i <= mid ? "left" : "right"} half still has ${list(rest.map((k) => lbl(a[k], tags[k])))}. Nothing smaller is left, so ${rest.length === 1 ? "it moves" : "they move"} to temp in order.` },
        { items: items(), size, fresh: range(start, temp.length) },
      );
    }
    temp.forEach((v, k) => {
      a[lo + k] = v;
      tags[lo + k] = tempTags[k];
    });
    push({ range: [lo, hi], roles: { swap: range(lo, hi + 1) }, line: 9, vars: { depth, lo, hi }, note: `Copy temp back: indexes ${lo} to ${hi} now hold ${list(temp)}, in order.` }, { items: items(), size, fresh: [] });
  };

  const rec = (lo: number, hi: number, depth: number) => {
    maxDepth = Math.max(maxDepth, depth);
    calls.push(lo === hi ? `${lo}` : `${lo}..${hi}`);
    if (lo >= hi) {
      push({ range: [lo, hi], line: 2, vars: { depth, lo, hi }, note: `Depth ${depth}: index ${lo} alone (${lbl(a[lo], tags[lo])}) is already sorted, so this call returns.` });
      calls.pop();
      return;
    }
    const mid = Math.floor((lo + hi) / 2);
    push({ range: [lo, hi], line: 3, vars: { depth, lo, hi }, note: `Depth ${depth}: split ${lo}..${hi} at ${mid} into ${span(lo, mid)} and ${span(mid + 1, hi)}, and sort each half first.` });
    rec(lo, mid, depth + 1);
    rec(mid + 1, hi, depth + 1);
    merge(lo, mid, hi, depth);
    calls.pop();
  };
  rec(0, n - 1, 0);
  push({ roles: { sorted: range(0, n) }, vars: { depth: "–", lo: "–", hi: "–" }, note: `Sorted with ${plural(merges, "merge")} and ${plural(comparisons, "comparison")}; the deepest call was at depth ${maxDepth}.` });
  return { frames, comparisons, merges, maxDepth };
}

export default defineSim<State, number[]>({
  slug: "merge-sort",
  title: "Merge sort",
  category: "sorting",
  summary: "Split the list in half until single values remain, then merge sorted halves back together.",
  intro:
    "Each call works on the **shaded range**. It splits the range in half, sorts each half with its own call (the **Calls** stack shows who is waiting, and `depth` how far down it is), then merges the two sorted halves.\n\nA merge compares the front values of the two halves (outlined) and moves the smaller one to the **temp** row; greyed bars have already moved. When one half runs out, the rest of the other follows, and temp is copied back over the range. Ties take the left value first, so the tags (5a, 5b) never change order: merge sort is **stable**.",
  kind: "algorithm",
  keywords: ["divide and conquer", "merge", "recursion", "stable", "n log n"],
  complexity: [
    { label: "Time", value: "O(n log n)", note: "Best, average and worst case: about log₂ n levels, each merging n values." },
    { label: "Comparisons", value: "at most n log₂ n", note: "A merge of m values makes at most m - 1." },
    { label: "Recursion depth", value: "⌈log₂ n⌉" },
    { label: "Extra space", value: "O(n)", note: "The temp row." },
    { label: "Stable", value: "Yes", note: "Ties take the left half first." },
  ],
  input: numbersInput({
    minLen: 0,
    maxLen: 16,
    min: 1,
    max: 99,
    randomLen: [6, 10],
    default: "38, 27, 43, 3, 9, 82, 10",
    presets: [
      { label: "Random-looking", text: "38, 27, 43, 3, 9, 82, 10" },
      { label: "Eight values (a full tree)", text: "52, 17, 66, 8, 31, 90, 24, 45" },
      { label: "Reversed", text: "70, 60, 50, 40, 30, 20" },
      { label: "Already sorted", text: "6, 13, 21, 34, 55, 89" },
      { label: "With duplicates", text: "5, 3, 5, 1, 3, 8" },
      { label: "One value", text: "9" },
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
          note: `${plural(s.values.length, "value")}, not sorted yet. Press Sort to split and merge.`,
        },
  snapshot: (s) => s.values,
  ops: [
    {
      id: "sort",
      label: "Sort",
      run(state) {
        const { frames, comparisons, merges, maxDepth } = sortFrames(state.values);
        return { frames, state: { values: [...state.values].sort((x, y) => x - y) }, result: `${plural(merges, "merge")}, ${plural(comparisons, "comparison")}, depth ${maxDepth}` };
      },
    },
  ],
  code: { sort: CODE },
  practice: [
    {
      id: "merge-compares",
      label: "Comparisons in one merge",
      generate(rng, difficulty) {
        const len = difficulty + 1;
        const values = rng.distinct(2 * len, 1, 40);
        const left = values.slice(0, len).sort((x, y) => x - y);
        const right = values.slice(len).sort((x, y) => x - y);
        const c = mergeCount(left, right);
        return {
          kind: "number",
          prompt: `How many comparisons does one merge make to combine the sorted halves [${list(left)}] and [${list(right)}]?`,
          answer: c,
          explanation: `Each comparison moves one value to temp, and comparing stops as soon as one half is empty; whatever is left in the other half moves without a comparison. Here ${2 * len - c} ${2 * len - c === 1 ? "value is" : "values are"} left over, so ${2 * len} - ${2 * len - c} = ${c}.`,
          data: { left, right },
        };
      },
    },
    {
      id: "after-merges",
      label: "Array after m merges",
      generate(rng, difficulty) {
        const n = difficulty === 1 ? 4 : difficulty === 2 ? 6 : 8;
        const array = rng.distinct(n, 1, 50);
        const m = difficulty === 1 ? rng.int(1, 2) : difficulty === 2 ? rng.int(2, 3) : rng.int(3, 5);
        const after = mergeTrace(array).afterMerge[m - 1];
        return {
          kind: "text",
          prompt: `Top-down merge sort (left half first, mid rounded down) runs on [${list(array)}]. Type the array after the first ${plural(m, "merge")}.`,
          answer: [list(after), after.join(" ")],
          explanation: `The calls go depth first: the leftmost pieces are merged before anything on the right is touched. After ${plural(m, "merge")} the array is [${list(after)}].`,
          frame: { array, bars: true, note: "The array before sorting." },
          data: { array, m },
        };
      },
    },
    {
      id: "depth",
      label: "Recursion depth",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? rng.int(3, 8) : difficulty === 2 ? rng.int(9, 32) : rng.int(33, 200);
        const { maxDepth } = mergeTrace(range(0, n));
        return {
          kind: "number",
          prompt: `Merge sort runs on ${n} values. The first call is at depth 0. At what depth is the deepest call (the one that sorts a single value)?`,
          answer: maxDepth,
          explanation: `Each level halves the range, with the bigger half at most ⌈size/2⌉, until one value is left. That takes ⌈log₂ ${n}⌉ = ${maxDepth} levels, because 2^${maxDepth - 1} < ${n} ≤ 2^${maxDepth}.`,
          data: { n },
        };
      },
    },
  ],
});
