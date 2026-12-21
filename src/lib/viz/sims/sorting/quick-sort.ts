import { numbersInput } from "../../input.ts";
import { createRng } from "../../rng.ts";
import { defineSim, type Rng, type VizFrame, type VizQuestion } from "../../types.ts";

/**
 * Quick sort on bars, with Lomuto or Hoare partitioning. Lomuto takes the last value as the pivot and gathers smaller
 * values on the left, then drops the pivot between the two sides (final). Hoare takes the first value, walks i right
 * and j left, swaps pairs that are on the wrong sides, and splits where they cross. A random pivot (seeded, so a run
 * can be replayed) is swapped into the pivot slot first. Swapping a value with itself is skipped and not counted.
 */

type State = { values: number[] };
type Scheme = "lomuto" | "hoare";

const CODE: Record<Scheme, string[]> = {
  lomuto: [
    "quicksort(lo, hi):",
    "  if lo >= hi: return",
    "  if random pivot: swap a[random lo..hi] and a[hi]",
    "  p = a[hi], i = lo",
    "  for j = lo to hi - 1:",
    "    if a[j] < p: swap a[i] and a[j], then i = i + 1",
    "  swap a[i] and a[hi]: the pivot is now final",
    "  quicksort(lo, i - 1), then quicksort(i + 1, hi)",
  ],
  hoare: [
    "quicksort(lo, hi):",
    "  if lo >= hi: return",
    "  if random pivot: swap a[random lo..hi] and a[lo]",
    "  p = a[lo], i = lo - 1, j = hi + 1",
    "  repeat: i = i + 1 until a[i] >= p",
    "  repeat: j = j - 1 until a[j] <= p",
    "  if i < j: swap a[i] and a[j], go back to line 5",
    "  quicksort(lo, j), then quicksort(j + 1, hi)",
  ],
};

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

/**
 * The plain algorithm, no frames. Returns the counters, plus facts about the first partition (the array after it,
 * where the split is, and its swaps) for the practice questions.
 */
export function quickTrace(input: number[], scheme: Scheme, randomPivot = false, seed = 1) {
  const a = input.slice();
  const rng = createRng(seed);
  let comparisons = 0;
  let swaps = 0;
  let partitions = 0;
  let first = null as { after: number[]; split: number; swaps: number } | null;
  const swap = (x: number, y: number) => {
    if (x === y) return;
    [a[x], a[y]] = [a[y], a[x]];
    swaps++;
  };
  const rec = (lo: number, hi: number) => {
    if (lo >= hi) return;
    partitions++;
    const before = swaps;
    if (scheme === "lomuto") {
      if (randomPivot) swap(rng.int(lo, hi), hi);
      const p = a[hi];
      let i = lo;
      for (let j = lo; j < hi; j++) {
        comparisons++;
        if (a[j] < p) {
          swap(i, j);
          i++;
        }
      }
      swap(i, hi);
      if (!first) first = { after: a.slice(), split: i, swaps: swaps - before };
      rec(lo, i - 1);
      rec(i + 1, hi);
    } else {
      if (randomPivot) swap(rng.int(lo, hi), lo);
      const p = a[lo];
      let i = lo - 1;
      let j = hi + 1;
      for (;;) {
        do {
          i++;
          comparisons++;
        } while (a[i] < p);
        do {
          j--;
          comparisons++;
        } while (a[j] > p);
        if (i >= j) break;
        swap(i, j);
      }
      if (!first) first = { after: a.slice(), split: j, swaps: swaps - before };
      rec(lo, j);
      rec(j + 1, hi);
    }
  };
  rec(0, a.length - 1);
  return { sorted: a, comparisons, swaps, partitions, first };
}

function sortFrames(input: number[], scheme: Scheme, randomPivot: boolean, seed: number) {
  const n = input.length;
  const a = input.slice();
  const tags = tagValues(input);
  const dup = new Set(input).size < n;
  const rng: Rng = createRng(seed);
  const frames: VizFrame[] = [];
  const calls: string[] = [];
  const final = new Set<number>();
  let comparisons = 0;
  let swaps = 0;
  const sortedNow = () => [...final].sort((x, y) => x - y);
  const push = (f: Omit<VizFrame, "array" | "stacks">) =>
    frames.push({ array: a.slice(), ...(dup ? { grid: [["tags", ...tags]] } : {}), stacks: [{ label: "Calls", kind: "stack", items: calls.slice() }], ...f });
  const swap = (x: number, y: number) => {
    [a[x], a[y]] = [a[y], a[x]];
    [tags[x], tags[y]] = [tags[y], tags[x]];
    swaps++;
  };
  if (n === 0) {
    frames.push({ array: [], note: "Nothing to sort: the list is empty." });
    return { frames, comparisons, swaps };
  }
  const end = scheme === "lomuto" ? "end" : "front";
  const how = randomPivot ? `a random value, swapped to the ${end} of the range, is the pivot` : `the ${scheme === "lomuto" ? "last" : "first"} value of each range is the pivot`;
  push({ bars: true, line: 1, vars: { depth: 0, pivot: "–", swaps }, note: `Start: ${plural(n, "value")}. ${scheme === "lomuto" ? "Lomuto" : "Hoare"} partitioning: ${how}. Then each side is sorted.` });

  const lomuto = (lo: number, hi: number, depth: number) => {
    if (randomPivot) {
      const r = rng.int(lo, hi);
      if (r !== hi) {
        swap(r, hi);
        push({ range: [lo, hi], roles: { swap: [r, hi], sorted: sortedNow() }, line: 3, vars: { depth, pivot: "–", swaps }, note: `Random pick: index ${r} (${a[hi]}). Swap it to the end of the range so it becomes the pivot.` });
      } else push({ range: [lo, hi], roles: { pivot: [hi], sorted: sortedNow() }, line: 3, vars: { depth, pivot: "–", swaps }, note: `Random pick: index ${r}, which is already at the end of the range.` });
    }
    const p = a[hi];
    let i = lo;
    push({ range: [lo, hi], roles: { pivot: [hi], sorted: sortedNow() }, pointers: { i }, line: 4, vars: { depth, pivot: p, swaps }, note: `Pivot ${p}. Values smaller than ${p} gather on the left; i marks where the next one goes.` });
    for (let j = lo; j < hi; j++) {
      comparisons++;
      const small = a[j] < p;
      push({
        range: [lo, hi],
        roles: { compare: [j], pivot: [hi], sorted: sortedNow() },
        pointers: { i, j },
        line: 6,
        vars: { depth, pivot: p, swaps },
        note: !small ? `${a[j]} ≥ ${p}: it stays on the right side.` : i === j ? `${a[j]} < ${p}: it belongs on the left and is already at i, so i just moves on.` : `${a[j]} < ${p}: it belongs on the left, so swap it to index ${i}.`,
      });
      if (small) {
        if (i !== j) {
          const [x, y] = [a[i], a[j]];
          swap(i, j);
          push({ range: [lo, hi], roles: { swap: [i, j], pivot: [hi], sorted: sortedNow() }, pointers: { i, j }, line: 6, vars: { depth, pivot: p, swaps }, note: `Swapped ${y} and ${x}; i moves to ${i + 1}.` });
        }
        i++;
      }
    }
    if (i !== hi) {
      swap(i, hi);
      final.add(i);
      push({ range: [lo, hi], roles: { swap: [i, hi], sorted: sortedNow() }, pointers: { i }, line: 7, vars: { depth, pivot: p, swaps }, note: `Swap the pivot into index ${i}: everything left of it is smaller, everything right is at least ${p}, so ${p} is final.` });
    } else {
      final.add(i);
      push({ range: [lo, hi], roles: { sorted: sortedNow() }, pointers: { i }, line: 7, vars: { depth, pivot: p, swaps }, note: `Every other value is smaller than ${p}, so the pivot stays at index ${hi}, its final place.` });
    }
    return { left: [lo, i - 1], right: [i + 1, hi] };
  };

  const hoare = (lo: number, hi: number, depth: number) => {
    if (randomPivot) {
      const r = rng.int(lo, hi);
      if (r !== lo) {
        swap(r, lo);
        push({ range: [lo, hi], roles: { swap: [r, lo], sorted: sortedNow() }, line: 3, vars: { depth, pivot: "–", swaps }, note: `Random pick: index ${r} (${a[lo]}). Swap it to the front of the range so it becomes the pivot.` });
      } else push({ range: [lo, hi], roles: { pivot: [lo], sorted: sortedNow() }, line: 3, vars: { depth, pivot: "–", swaps }, note: `Random pick: index ${r}, which is already at the front of the range.` });
    }
    const p = a[lo];
    let i = lo - 1;
    let j = hi + 1;
    push({ range: [lo, hi], roles: { pivot: [lo], sorted: sortedNow() }, line: 4, vars: { depth, pivot: p, swaps }, note: `Pivot value ${p}. i walks right to a value ≥ ${p}, j walks left to a value ≤ ${p}; such pairs are on the wrong sides.` });
    for (;;) {
      do {
        i++;
        comparisons++;
        push({ range: [lo, hi], roles: { compare: [i], sorted: sortedNow() }, pointers: { i }, line: 5, vars: { depth, pivot: p, swaps }, note: a[i] < p ? `${a[i]} < ${p}: i keeps going.` : `${a[i]} ≥ ${p}: i stops at index ${i}.` });
      } while (a[i] < p);
      do {
        j--;
        comparisons++;
        push({ range: [lo, hi], roles: { compare: [j], sorted: sortedNow() }, pointers: { i, j }, line: 6, vars: { depth, pivot: p, swaps }, note: a[j] > p ? `${a[j]} > ${p}: j keeps going.` : `${a[j]} ≤ ${p}: j stops at index ${j}.` });
      } while (a[j] > p);
      if (i >= j) {
        push({ range: [lo, hi], roles: { sorted: sortedNow() }, pointers: { i, j }, line: 7, vars: { depth, pivot: p, swaps }, note: `i has reached j, so the split is after index ${j}: ${lo}..${j} hold values ≤ ${p}, ${j + 1}..${hi} values ≥ ${p}.` });
        break;
      }
      const [x, y] = [a[i], a[j]];
      swap(i, j);
      push({ range: [lo, hi], roles: { swap: [i, j], sorted: sortedNow() }, pointers: { i, j }, line: 7, vars: { depth, pivot: p, swaps }, note: `Both stopped: ${x} belongs on the right and ${y} on the left, so swap them and keep walking.` });
    }
    return { left: [lo, j], right: [j + 1, hi] };
  };

  const rec = (lo: number, hi: number, depth: number) => {
    if (lo > hi) return; // an empty side: nothing to do
    calls.push(lo === hi ? `quicksort ${lo}` : `quicksort ${lo}..${hi}`);
    if (lo === hi) {
      final.add(lo);
      push({ range: [lo, hi], roles: { sorted: sortedNow() }, line: 2, vars: { depth, pivot: "–", swaps }, note: `Depth ${depth}: index ${lo} alone. One value is in its final place.` });
      calls.pop();
      return;
    }
    push({ range: [lo, hi], roles: { sorted: sortedNow() }, line: 1, vars: { depth, pivot: "–", swaps }, note: `Depth ${depth}: partition ${lo}..${hi}.` });
    const { left, right } = scheme === "lomuto" ? lomuto(lo, hi, depth) : hoare(lo, hi, depth);
    rec(left[0], left[1], depth + 1);
    rec(right[0], right[1], depth + 1);
    calls.pop();
  };
  rec(0, n - 1, 0);
  push({ roles: { sorted: range(0, n) }, vars: { depth: "–", pivot: "–", swaps }, note: `Sorted with ${plural(comparisons, "comparison")} and ${plural(swaps, "swap")}.` });
  return { frames, comparisons, swaps };
}

export default defineSim<State, number[]>({
  slug: "quick-sort",
  title: "Quick sort",
  category: "sorting",
  summary: "Partition around a pivot so smaller values go left and larger go right, then sort each side.",
  intro:
    "Each call works on the **shaded range**. It picks a pivot (dark) and partitions the range so smaller values end up on its left and larger on its right, then sorts the two sides with their own calls (the **Calls** stack).\n\n**Lomuto** keeps the pivot at the end, sweeps j across the range, and swaps each smaller value to i; the pivot then drops in at i, final. **Hoare** walks i and j towards each other, swapping pairs that sit on the wrong sides, and splits where they cross. Sorted or reversed input with a fixed pivot is the worst case; a **random pivot** (seeded, so you can replay it) avoids it. Quick sort is **not stable**.",
  kind: "algorithm",
  keywords: ["partition", "pivot", "lomuto", "hoare", "divide and conquer", "randomized"],
  complexity: [
    { label: "Average case", value: "O(n log n)" },
    { label: "Worst case", value: "O(n²)", note: "A fixed pivot on sorted input: every split is as lopsided as possible." },
    { label: "Comparisons (Lomuto)", value: "size - 1 per partition" },
    { label: "Extra space", value: "O(log n) average", note: "The call stack; O(n) in the worst case." },
    { label: "Stable", value: "No", note: "Long swaps can pass equal values." },
  ],
  input: numbersInput({
    minLen: 0,
    maxLen: 16,
    min: 1,
    max: 99,
    randomLen: [6, 10],
    default: "35, 12, 61, 7, 48, 23, 54, 30",
    presets: [
      { label: "Random-looking", text: "35, 12, 61, 7, 48, 23, 54, 30" },
      { label: "Already sorted (worst for a fixed pivot)", text: "4, 11, 19, 26, 33, 42, 50" },
      { label: "Reversed", text: "60, 51, 43, 35, 27, 18, 9" },
      { label: "Many duplicates", text: "4, 7, 4, 2, 7, 4, 2, 7" },
      { label: "One value", text: "13" },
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
          note: `${plural(s.values.length, "value")}, not sorted yet. Pick a partition scheme and press Sort.`,
        },
  snapshot: (s) => s.values,
  ops: [
    {
      id: "sort",
      label: "Sort",
      params: [
        {
          id: "scheme",
          label: "Partition",
          kind: "choice",
          options: [
            { value: "lomuto", label: "Lomuto (last value)" },
            { value: "hoare", label: "Hoare (first value)" },
          ],
          default: "lomuto",
        },
        { id: "randomPivot", label: "Random pivot", kind: "toggle", default: false },
        { id: "seed", label: "Random seed", kind: "number", min: 1, max: 999, default: 1 },
      ],
      code: (p) => (p.scheme === "hoare" ? "hoare" : "lomuto"),
      run(state, p) {
        const { frames, comparisons, swaps } = sortFrames(state.values, p.scheme as Scheme, p.randomPivot === true, p.seed as number);
        return { frames, state: { values: [...state.values].sort((x, y) => x - y) }, result: `${plural(comparisons, "comparison")}, ${plural(swaps, "swap")}` };
      },
    },
  ],
  code: CODE,
  practice: [
    {
      id: "first-partition",
      label: "Array after the first partition",
      generate(rng, difficulty) {
        const n = difficulty === 1 ? 5 : difficulty === 2 ? 7 : 6;
        const scheme: Scheme = difficulty === 3 ? "hoare" : "lomuto";
        const array = rng.distinct(n, 1, 40);
        const { first } = quickTrace(array, scheme);
        const after = first!.after;
        return {
          kind: "text",
          prompt:
            scheme === "lomuto"
              ? `Quick sort with Lomuto partitioning (pivot = last value) runs on [${list(array)}]. Type the array after the first partition, pivot swap included.`
              : `Quick sort with Hoare partitioning (pivot = first value) runs on [${list(array)}]. Type the array after the first partition.`,
          answer: [list(after), after.join(" ")],
          explanation:
            scheme === "lomuto"
              ? `The pivot is ${array[n - 1]}. Sweeping left to right, each smaller value is swapped to the next slot on the left, then the pivot swaps into the slot after them (index ${first!.split}): [${list(after)}].`
              : `The pivot is ${array[0]}. i stops at values ≥ ${array[0]}, j at values ≤ ${array[0]}, and each such pair swaps until they cross, splitting after index ${first!.split}: [${list(after)}].`,
          frame: { array, bars: true, note: "The array before sorting." },
          data: { array, scheme },
        };
      },
    },
    {
      id: "pivot-index",
      label: "Where the pivot lands",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 5 : difficulty === 2 ? 7 : 9;
        const array = difficulty === 3 ? Array.from({ length: n }, () => rng.int(1, 12)) : rng.distinct(n, 1, 50);
        const p = array[n - 1];
        const at = quickTrace(array, "lomuto").first!.split;
        return {
          kind: "pick",
          prompt: `Lomuto partitioning (pivot = last value, ${p}) runs on [${list(array)}]. Tap the index where the pivot ends up.`,
          answer: at,
          explanation: `The pivot lands right after every value strictly smaller than it. ${plural(at, "value")} ${at === 1 ? "is" : "are"} smaller than ${p}, so it goes to index ${at}, which is also its place in the sorted array.`,
          frame: { array, bars: true, roles: { pivot: [n - 1] }, note: `The pivot is ${p}.` },
          data: { array },
        };
      },
    },
    {
      id: "partition-swaps",
      label: "Swaps in the first partition",
      generate(rng, difficulty) {
        const n = difficulty === 1 ? 5 : difficulty === 2 ? 6 : 8;
        const array = rng.distinct(n, 1, 40);
        const { first } = quickTrace(array, "lomuto");
        return {
          kind: "number",
          prompt: `Lomuto partitioning (pivot = last value) runs once on [${list(array)}]. How many swaps does it make, the final pivot swap included? A swap of a value with itself does not count.`,
          answer: first!.swaps,
          explanation: `Each value smaller than the pivot is swapped to i, except while i and j point at the same slot (nothing moves). Then the pivot swaps to i unless it is already there. Total: ${first!.swaps}.`,
          data: { array },
        };
      },
    },
  ],
});
