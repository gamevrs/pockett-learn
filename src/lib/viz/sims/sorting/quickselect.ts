import { numbersInput } from "../../input.ts";
import { createRng } from "../../rng.ts";
import { defineSim, type VizFrame, type VizQuestion } from "../../types.ts";

/**
 * Quickselect on bars: find the k-th smallest value without sorting everything. Each round partitions the current
 * range around a pivot (Lomuto, last value, or a seeded random pick swapped there). The pivot lands at its sorted
 * index q; if q is the target the search stops, otherwise only the side holding the target is kept.
 */

type State = { values: number[] };

const CODE = [
  "lo = 0, hi = n - 1, t = k - 1",
  "loop:",
  "  if random pivot: swap a[random lo..hi] and a[hi]",
  "  p = a[hi], q = lo",
  "  for j = lo to hi - 1:",
  "    if a[j] < p: swap a[q] and a[j], then q = q + 1",
  "  swap a[q] and a[hi]: p is now at its sorted index q",
  "  if q == t: return a[q]",
  "  if t < q: hi = q - 1",
  "  else: lo = q + 1",
];

const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);
const list = (a: (number | string)[]) => a.join(", ");
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const ordinal = (k: number) => {
  const s = k % 100 >= 11 && k % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][k % 10] ?? "th");
  return `${k}${s}`;
};

/** The plain algorithm, no frames: the answer, counters, and the first round (array after it, pivot index q). */
export function selectTrace(input: number[], k: number, randomPivot = false, seed = 1) {
  const a = input.slice();
  const rng = createRng(seed);
  const t = k - 1;
  let lo = 0;
  let hi = a.length - 1;
  let comparisons = 0;
  let swaps = 0;
  let partitions = 0;
  let first: { after: number[]; q: number } | null = null;
  const swap = (x: number, y: number) => {
    if (x === y) return;
    [a[x], a[y]] = [a[y], a[x]];
    swaps++;
  };
  for (;;) {
    partitions++;
    if (randomPivot) swap(rng.int(lo, hi), hi);
    const p = a[hi];
    let q = lo;
    for (let j = lo; j < hi; j++) {
      comparisons++;
      if (a[j] < p) swap(q++, j);
    }
    swap(q, hi);
    if (!first) first = { after: a.slice(), q };
    if (q === t) return { value: a[q], comparisons, swaps, partitions, first };
    if (t < q) hi = q - 1;
    else lo = q + 1;
  }
}

function selectFrames(input: number[], k: number, randomPivot: boolean, seed: number) {
  const n = input.length;
  const a = input.slice();
  const rng = createRng(seed);
  const t = k - 1;
  const frames: VizFrame[] = [];
  let lo = 0;
  let hi = n - 1;
  let comparisons = 0;
  let swaps = 0;
  let partitions = 0;
  const out = () => [...range(0, lo), ...range(hi + 1, n)];
  const push = (f: Omit<VizFrame, "array">) => frames.push({ array: a.slice(), ...f });
  const swap = (x: number, y: number) => {
    [a[x], a[y]] = [a[y], a[x]];
    swaps++;
  };
  push({ bars: true, line: 1, pointers: { t }, vars: { k, lo, hi, pivot: "–" }, note: `Find the ${ordinal(k)} smallest of ${plural(n, "value")}: whatever ends at index ${t} once the array is sorted.` });
  for (;;) {
    partitions++;
    const vars = (pivot: number | string) => ({ k, lo, hi, pivot });
    push({ range: [lo, hi], done: out(), pointers: { t }, line: 2, vars: vars("–"), note: lo === hi ? `Only index ${lo} is left, so it must hold the answer.` : `Round ${partitions}: partition ${lo}..${hi}. Index ${t} is inside it, so the answer is too.` });
    if (randomPivot) {
      const r = rng.int(lo, hi);
      if (r !== hi) {
        swap(r, hi);
        push({ range: [lo, hi], done: out(), roles: { swap: [r, hi] }, line: 3, vars: vars("–"), note: `Random pick: index ${r} (${a[hi]}). Swap it to the end of the range to be the pivot.` });
      }
    }
    const p = a[hi];
    let q = lo;
    push({ range: [lo, hi], done: out(), roles: { pivot: [hi] }, pointers: { q }, line: 4, vars: vars(p), note: `Pivot ${p}. Smaller values gather on the left; q marks where the next one goes.` });
    for (let j = lo; j < hi; j++) {
      comparisons++;
      const small = a[j] < p;
      push({
        range: [lo, hi],
        done: out(),
        roles: { compare: [j], pivot: [hi] },
        pointers: { q, j },
        line: 6,
        vars: vars(p),
        note: !small ? `${a[j]} ≥ ${p}: it stays on the right side.` : q === j ? `${a[j]} < ${p}: it belongs on the left and is already at q, so q just moves on.` : `${a[j]} < ${p}: swap it to index ${q} on the left.`,
      });
      if (small) {
        if (q !== j) {
          const [x, y] = [a[q], a[j]];
          swap(q, j);
          push({ range: [lo, hi], done: out(), roles: { swap: [q, j], pivot: [hi] }, pointers: { q, j }, line: 6, vars: vars(p), note: `Swapped ${y} and ${x}; q moves to ${q + 1}.` });
        }
        q++;
      }
    }
    if (q !== hi) {
      swap(q, hi);
      push({ range: [lo, hi], done: out(), roles: { swap: [q, hi] }, pointers: { q, t }, line: 7, vars: vars(p), note: `The pivot swaps into index ${q}: ${q - lo === 1 ? "1 smaller value sits" : `${q - lo} smaller values sit`} left of it, so ${p} is at its sorted index.` });
    } else push({ range: [lo, hi], done: out(), roles: { pivot: [q] }, pointers: { q, t }, line: 7, vars: vars(p), note: `Every other value in the range is smaller than ${p}, so the pivot stays at index ${q}, its sorted index.` });
    if (q === t) {
      push({ range: [lo, hi], done: out(), roles: { found: [q] }, pointers: { t }, line: 8, vars: vars(p), note: `q = ${q} is the target index, so ${p} is the answer.` });
      break;
    }
    if (t < q) {
      hi = q - 1;
      push({ range: [lo, hi], done: out(), pointers: { t }, line: 9, vars: vars(p), note: `The target ${t} is left of ${q}: drop the pivot and everything right of it, and keep ${lo}..${hi}.` });
    } else {
      lo = q + 1;
      push({ range: [lo, hi], done: out(), pointers: { t }, line: 10, vars: vars(p), note: `The target ${t} is right of ${q}: drop the pivot and everything left of it, and keep ${lo}..${hi}.` });
    }
  }
  push({ roles: { found: [t] }, done: range(0, n).filter((i) => i !== t), pointers: { t }, vars: { k, lo, hi, pivot: a[t] }, note: `The ${ordinal(k)} smallest is ${a[t]}, found after ${plural(partitions, "partition")} and ${plural(comparisons, "comparison")}, without sorting the rest.` });
  return { frames, value: a[t], comparisons, swaps, partitions };
}

export default defineSim<State, number[]>({
  slug: "quickselect",
  title: "Quickselect",
  category: "sorting",
  summary: "Find the k-th smallest value by partitioning like quick sort, but following only one side.",
  intro:
    "Quickselect looks for the value that would sit at index k - 1 (the `t` arrow) if the array were sorted. Each round partitions the **shaded range** around a pivot (dark), as in quick sort with Lomuto partitioning, so the pivot lands at its sorted index q.\n\nIf q is the target, that pivot is the answer (green). If not, only the side that holds the target is kept; the rest greys out and is never looked at again. On average that is about 2n comparisons in total, far fewer than sorting.",
  kind: "algorithm",
  keywords: ["kth smallest", "selection", "median", "hoare's find", "order statistic"],
  complexity: [
    { label: "Average case", value: "O(n)", note: "Each round keeps about half the range on average." },
    { label: "Worst case", value: "O(n²)", note: "A fixed pivot on sorted input keeps all but one value each round." },
    { label: "Extra space", value: "O(1)", note: "A loop, not recursion: only one side is kept." },
  ],
  input: numbersInput({
    minLen: 1,
    maxLen: 16,
    min: 1,
    max: 99,
    randomLen: [6, 11],
    default: "41, 17, 63, 8, 29, 52, 35, 12, 70",
    presets: [
      { label: "Random-looking", text: "41, 17, 63, 8, 29, 52, 35, 12, 70" },
      { label: "Sorted (worst for a fixed pivot)", text: "5, 10, 15, 20, 25, 30, 35, 40" },
      { label: "With duplicates", text: "6, 3, 9, 3, 6, 1, 6" },
      { label: "One value", text: "24" },
    ],
  }),
  init: (values) => ({ values }),
  view: (s) => ({ array: s.values.slice(), bars: true, note: `${plural(s.values.length, "value")}. Choose k and press Select to find the k-th smallest.` }),
  snapshot: (s) => s.values,
  ops: [
    {
      id: "select",
      label: "Select",
      params: [
        { id: "k", label: "k (1 = smallest)", kind: "number", min: 1, max: 16, default: (s) => Math.ceil(s.values.length / 2) },
        { id: "randomPivot", label: "Random pivot", kind: "toggle", default: false },
        { id: "seed", label: "Random seed", kind: "number", min: 1, max: 999, default: 1 },
      ],
      run(state, p) {
        const k = p.k as number;
        const n = state.values.length;
        if (k > n) return { frames: [], state, error: `k must be between 1 and ${n}: there ${n === 1 ? "is 1 value" : `are ${n} values`}.` };
        const { frames, value, comparisons, partitions } = selectFrames(state.values, k, p.randomPivot === true, p.seed as number);
        return { frames, state, result: `${ordinal(k)} smallest = ${value} (${plural(partitions, "partition")}, ${plural(comparisons, "comparison")})` };
      },
    },
  ],
  code: { select: CODE },
  practice: [
    {
      id: "next-side",
      label: "Which side comes next",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 5 : difficulty === 2 ? 7 : 9;
        const array = rng.distinct(n, 1, 50);
        const k = rng.int(1, n);
        const q = selectTrace(array, k).first!.q;
        const options = ["Keep the left part", "Keep the right part", "Stop: the pivot is the answer"];
        const answer = k - 1 < q ? 0 : k - 1 > q ? 1 : 2;
        return {
          kind: "choice",
          prompt: `Quickselect looks for the ${ordinal(k)} smallest of [${list(array)}]. The first partition uses the last value, ${array[n - 1]}, as the pivot. What happens next?`,
          options,
          answer,
          explanation: `${plural(q, "value")} ${q === 1 ? "is" : "are"} smaller than ${array[n - 1]}, so the pivot lands at index ${q}. The target index is k - 1 = ${k - 1}, so ${answer === 2 ? "the pivot is the answer" : answer === 0 ? "the answer is in the left part" : "the answer is in the right part"}.`,
          frame: { array, bars: true, roles: { pivot: [n - 1] }, note: `The pivot is ${array[n - 1]}.` },
          data: { array, k },
        };
      },
    },
    {
      id: "partitions",
      label: "Number of partitions",
      generate(rng, difficulty) {
        const n = difficulty === 1 ? 4 : difficulty === 2 ? 6 : 8;
        const array = rng.distinct(n, 1, 40);
        const k = rng.int(1, n);
        const { partitions, value } = selectTrace(array, k);
        return {
          kind: "number",
          prompt: `Quickselect (Lomuto, pivot = last value of the range) looks for the ${ordinal(k)} smallest of [${list(array)}]. How many partitions does it run, the last one included?`,
          answer: partitions,
          explanation: `Each partition puts its pivot at its sorted index and keeps only the side holding index ${k - 1}. The search ends when a pivot lands on index ${k - 1} (here ${value}), after ${plural(partitions, "partition")}.`,
          frame: { array, bars: true, note: "The array before the search." },
          data: { array, k },
        };
      },
    },
    {
      id: "after-first",
      label: "Array after the first partition",
      generate(rng, difficulty) {
        const n = difficulty === 1 ? 5 : difficulty === 2 ? 6 : 8;
        const array = rng.distinct(n, 1, 40);
        const k = rng.int(1, n);
        const { after, q } = selectTrace(array, k).first!;
        return {
          kind: "text",
          prompt: `Quickselect (Lomuto, pivot = last value) looks for the ${ordinal(k)} smallest of [${list(array)}]. Type the array after the first partition.`,
          answer: [list(after), after.join(" ")],
          explanation: `Values smaller than ${array[n - 1]} are swapped, in order of discovery, to the front, and the pivot then swaps into index ${q}: [${list(after)}]. k does not change the first partition, only what happens after it.`,
          frame: { array, bars: true, note: "The array before the search." },
          data: { array, k },
        };
      },
    },
  ],
});
