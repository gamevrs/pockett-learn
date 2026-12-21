import { numbersInput } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizQuestion } from "../../types.ts";

/**
 * Cocktail shaker sort on bars: bubble sort that sweeps right, then left, then right again. Each sweep remembers where
 * its last swap happened; everything past that point is already final, so the window [lo, hi] shrinks to it.
 * When values repeat, a tags row (5a, 5b) under the bars shows that equal values keep their input order.
 */

type State = { values: number[] };

const CODE = [
  "lo = 0, hi = n - 1",
  "while lo < hi:",
  "  last = lo",
  "  for j = lo to hi - 1:",
  "    if a[j] > a[j + 1]: swap them, last = j",
  "  hi = last",
  "  last = hi",
  "  for j = hi down to lo + 1:",
  "    if a[j - 1] > a[j]: swap them, last = j",
  "  lo = last",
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

/** The plain algorithm, no frames: the array after each sweep, the window after each sweep, and the counters. */
export function cocktailTrace(input: number[]) {
  const a = input.slice();
  let lo = 0;
  let hi = a.length - 1;
  const afterSweep: number[][] = [];
  const windows: { lo: number; hi: number }[] = [];
  let swaps = 0;
  let comparisons = 0;
  while (lo < hi) {
    let last = lo;
    for (let j = lo; j < hi; j++) {
      comparisons++;
      if (a[j] > a[j + 1]) {
        [a[j], a[j + 1]] = [a[j + 1], a[j]];
        swaps++;
        last = j;
      }
    }
    hi = last;
    afterSweep.push(a.slice());
    windows.push({ lo, hi });
    if (lo >= hi) break;
    last = hi;
    for (let j = hi; j > lo; j--) {
      comparisons++;
      if (a[j - 1] > a[j]) {
        [a[j - 1], a[j]] = [a[j], a[j - 1]];
        swaps++;
        last = j;
      }
    }
    lo = last;
    afterSweep.push(a.slice());
    windows.push({ lo, hi });
  }
  return { sorted: a, afterSweep, windows, swaps, comparisons, sweeps: afterSweep.length };
}

function sortFrames(input: number[]) {
  const n = input.length;
  const a = input.slice();
  const tags = tagValues(input);
  const dup = new Set(input).size < n;
  const frames: VizFrame[] = [];
  let swaps = 0;
  let comparisons = 0;
  let sweeps = 0;
  let lo = 0;
  let hi = n - 1;
  const settled = () => [...range(0, lo), ...range(hi + 1, n)];
  const push = (f: Omit<VizFrame, "array">) => frames.push({ array: a.slice(), ...(dup ? { grid: [["tags", ...tags]] } : {}), ...f });
  const vars = (last: number | string) => ({ lo, hi, last, swaps });
  if (n === 0) {
    frames.push({ array: [], note: "Nothing to sort: the list is empty." });
    return { frames, swaps, comparisons, sweeps };
  }
  push({ bars: true, line: 1, vars: vars("–"), note: `Start: ${plural(n, "value")}. Sweeps alternate right and left, and each one shrinks the window to its last swap.` });
  if (n === 1) {
    push({ roles: { sorted: [0] }, line: 2, note: "One value is already sorted: lo and hi start on the same index." });
    return { frames, swaps, comparisons, sweeps };
  }
  while (lo < hi) {
    // forward sweep
    sweeps++;
    let last = lo;
    let swept = 0;
    push({ roles: { sorted: settled() }, pointers: { lo, hi }, line: 3, vars: vars(last), note: `Sweep ${sweeps} goes right from index ${lo} to ${hi}, carrying the largest value in the window to the right end.` });
    for (let j = lo; j < hi; j++) {
      const [x, y] = [a[j], a[j + 1]];
      const out = x > y;
      comparisons++;
      push({ roles: { compare: [j, j + 1], sorted: settled() }, pointers: { j }, line: 5, vars: vars(last), note: out ? `${x} > ${y}: out of order, so swap them.` : `${x} ≤ ${y}: in order, leave them${x === y ? " (equal values never swap, so their order is kept)" : ""}.` });
      if (out) {
        [a[j], a[j + 1]] = [y, x];
        [tags[j], tags[j + 1]] = [tags[j + 1], tags[j]];
        swaps++;
        swept++;
        last = j;
        push({ roles: { swap: [j, j + 1], sorted: settled() }, pointers: { j }, line: 5, vars: vars(last), note: `Swapped: ${x} moves right. The last swap so far is at index ${j}.` });
      }
    }
    hi = last;
    push({
      roles: { sorted: settled() },
      pointers: { lo, hi },
      line: 6,
      vars: vars(last),
      note: swept === 0 ? "No swaps in this sweep, so every neighbour pair is in order: sorted." : `The last swap was at index ${last}, so everything right of it is final: hi moves to ${hi}.`,
    });
    if (lo >= hi) break;
    // backward sweep
    sweeps++;
    last = hi;
    swept = 0;
    push({ roles: { sorted: settled() }, pointers: { lo, hi }, line: 7, vars: vars(last), note: `Sweep ${sweeps} goes left from index ${hi} to ${lo}, carrying the smallest value in the window to the left end.` });
    for (let j = hi; j > lo; j--) {
      const [x, y] = [a[j - 1], a[j]];
      const out = x > y;
      comparisons++;
      push({ roles: { compare: [j - 1, j], sorted: settled() }, pointers: { j }, line: 9, vars: vars(last), note: out ? `${x} > ${y}: out of order, so swap them.` : `${x} ≤ ${y}: in order, leave them${x === y ? " (equal values never swap, so their order is kept)" : ""}.` });
      if (out) {
        [a[j - 1], a[j]] = [y, x];
        [tags[j - 1], tags[j]] = [tags[j], tags[j - 1]];
        swaps++;
        swept++;
        last = j;
        push({ roles: { swap: [j - 1, j], sorted: settled() }, pointers: { j }, line: 9, vars: vars(last), note: `Swapped: ${y} moves left. The last swap so far ends at index ${j}.` });
      }
    }
    lo = last;
    push({
      roles: { sorted: settled() },
      pointers: { lo, hi },
      line: 10,
      vars: vars(last),
      note: swept === 0 ? "No swaps in this sweep, so every neighbour pair is in order: sorted." : `The last swap ended at index ${last}, so everything left of it is final: lo moves to ${lo}.`,
    });
  }
  push({ roles: { sorted: range(0, n) }, vars: vars("–"), note: `Sorted after ${plural(sweeps, "sweep")}, ${plural(comparisons, "comparison")} and ${plural(swaps, "swap")}.` });
  return { frames, swaps, comparisons, sweeps };
}

const inversions = (a: number[]) => {
  let k = 0;
  for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) if (a[i] > a[j]) k++;
  return k;
};

/** Distinct values that are not already sorted, so a question always has something to do. */
function unsorted(rng: Rng, n: number, hi: number): number[] {
  for (let tries = 0; tries < 20; tries++) {
    const a = rng.distinct(n, 1, hi);
    if (inversions(a) > 0) return a;
  }
  return range(0, n).map((i) => n - i);
}

export default defineSim<State, number[]>({
  slug: "cocktail-sort",
  title: "Cocktail shaker sort",
  category: "sorting",
  summary: "Bubble sort in both directions, with each sweep stopping where the last one made its final swap.",
  intro:
    "A sweep to the right carries the largest value in the window to its right end; a sweep to the left carries the smallest to its left end. The window between `lo` and `hi` is the part still unsorted.\n\nEach sweep remembers its **last swap**. Nothing past that point moved, so it is already in place, and the next sweep stops there instead of at the old edge.\n\nOutlined bars are being **compared**, filled bars were just **swapped**, green bars are **final**. When values repeat, the tags row (5a, 5b) shows equal values keeping their order.",
  kind: "algorithm",
  keywords: ["shaker sort", "bidirectional bubble sort", "ripple sort", "last swap"],
  complexity: [
    { label: "Best case", value: "O(n)", note: "Already sorted: one sweep with no swaps." },
    { label: "Average case", value: "O(n²)" },
    { label: "Worst case", value: "O(n²)", note: "Reverse order: every comparison swaps." },
    { label: "Extra space", value: "O(1)", note: "Sorts in place." },
    { label: "Stable", value: "Yes", note: "Only strictly larger values swap." },
  ],
  input: numbersInput({
    minLen: 0,
    maxLen: 16,
    min: 1,
    max: 99,
    randomLen: [6, 10],
    default: "6, 32, 11, 48, 3, 27, 19",
    presets: [
      { label: "Random-looking", text: "6, 32, 11, 48, 3, 27, 19" },
      { label: "Small value at the end (turtle)", text: "12, 18, 25, 31, 40, 47, 2" },
      { label: "Reversed (worst case)", text: "45, 38, 30, 22, 17, 9, 4" },
      { label: "Already sorted (best case)", text: "3, 8, 14, 20, 26, 33" },
      { label: "With duplicates", text: "7, 3, 7, 1, 3, 9" },
      { label: "One value", text: "42" },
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
          note: `${plural(s.values.length, "value")}, not sorted yet. Press Sort to watch the sweeps.`,
        },
  snapshot: (s) => s.values,
  ops: [
    {
      id: "sort",
      label: "Sort",
      run(state) {
        const { frames, swaps, comparisons, sweeps } = sortFrames(state.values);
        return { frames, state: { values: [...state.values].sort((x, y) => x - y) }, result: `${plural(sweeps, "sweep")}, ${plural(comparisons, "comparison")}, ${plural(swaps, "swap")}` };
      },
    },
  ],
  code: { sort: CODE },
  practice: [
    {
      id: "after-sweep",
      label: "Array after sweep k",
      generate(rng, difficulty) {
        const n = difficulty === 1 ? 5 : difficulty === 2 ? 6 : 7;
        const k = difficulty;
        let array = unsorted(rng, n, 30);
        for (let tries = 0; tries < 20 && cocktailTrace(array).sweeps < k; tries++) array = unsorted(rng, n, 30);
        if (cocktailTrace(array).sweeps < k) array = range(0, n).map((i) => 3 * (n - i));
        const after = cocktailTrace(array).afterSweep[k - 1];
        const which = k === 1 ? "the first sweep (to the right)" : k === 2 ? "the first two sweeps (right, then left)" : "three sweeps (right, left, right)";
        return {
          kind: "text",
          prompt: `Cocktail sort runs on [${list(array)}]. Type the array after ${which}.`,
          answer: [list(after), after.join(" ")],
          explanation: `A right sweep swaps each out-of-order neighbour pair on the way, so the largest value in the window ends on the right; a left sweep does the same for the smallest. After ${which}: [${list(after)}].`,
          frame: { array, bars: true, note: "The array before sorting." },
          data: { array, k },
        };
      },
    },
    {
      id: "swaps",
      label: "Number of swaps",
      generate(rng, difficulty) {
        const n = difficulty === 1 ? 4 : difficulty === 2 ? 6 : 7;
        const array = difficulty === 3 ? Array.from({ length: n }, () => rng.int(1, 9)) : rng.distinct(n, 1, 20);
        const { swaps } = cocktailTrace(array);
        return {
          kind: "number",
          prompt: `How many swaps does cocktail sort make to sort [${list(array)}]?`,
          answer: swaps,
          explanation: `Each swap exchanges one neighbour pair that is out of order, which removes exactly one inversion (a pair where the bigger value comes first). Equal values never swap. So the swaps equal the inversions: ${swaps}.`,
          data: { array },
        };
      },
    },
    {
      id: "new-hi",
      label: "Where hi moves",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 5 : difficulty === 2 ? 7 : 9;
        let array = unsorted(rng, n, 40);
        // prefer a case where the last swap is not at the very end, so the rule visibly saves work
        for (let tries = 0; tries < 20 && cocktailTrace(array).windows[0].hi === n - 2 && difficulty > 1; tries++) array = unsorted(rng, n, 40);
        const hi = cocktailTrace(array).windows[0].hi;
        return {
          kind: "pick",
          prompt: `Cocktail sort makes its first sweep right over [${list(array)}]. With the last-swap rule, \`hi\` moves to the left index of the last swap. Tap where \`hi\` ends up.`,
          answer: hi,
          explanation: `Nothing moved to the right of the last swap, so those values are already final. The last swap of the first sweep was between indexes ${hi} and ${hi + 1}, so \`hi\` becomes ${hi}.`,
          frame: { array, bars: true, note: "The array before the first sweep." },
          data: { array },
        };
      },
    },
    {
      id: "comparisons",
      label: "Comparisons with the last-swap rule",
      generate(rng, difficulty) {
        const n = difficulty === 1 ? 4 : difficulty === 2 ? 5 : 6;
        // nearly sorted input, where the last-swap rule matters most
        const array = rng.distinct(n, 1, 40).sort((x, y) => x - y);
        const moves = difficulty === 3 ? 2 : 1;
        for (let m = 0; m < moves; m++) {
          const i = rng.int(0, n - 2);
          [array[i], array[i + 1]] = [array[i + 1], array[i]];
        }
        const { comparisons, sweeps } = cocktailTrace(array);
        return {
          kind: "number",
          prompt: `How many comparisons does cocktail sort (with the last-swap rule) make on [${list(array)}]? Count every neighbour check, including those in the final quiet sweep.`,
          answer: comparisons,
          explanation: `Each sweep compares every neighbour pair inside the window [lo, hi], then the window shrinks to the last swap. It took ${plural(sweeps, "sweep")} and ${plural(comparisons, "comparison")}; a plain bubble sort would compare up to ${(n * (n - 1)) / 2} pairs.`,
          data: { array },
        };
      },
    },
  ],
});
