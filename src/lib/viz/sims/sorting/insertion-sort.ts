import { numbersInput } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizQuestion } from "../../types.ts";

/**
 * Insertion sort on bars. The left part is kept in order; each step lifts the next value out as the key (its slot
 * becomes an empty gap), shifts larger values one place right so the gap moves left, then drops the key into the gap.
 * When values repeat, a tags row (5a, 5b) under the bars shows that equal values keep their input order.
 */

type State = { values: number[] };

const CODE = [
  "for i = 1 to n - 1:",
  "  key = a[i]",
  "  j = i - 1",
  "  while j >= 0 and a[j] > key:",
  "    a[j + 1] = a[j]",
  "    j = j - 1",
  "  a[j + 1] = key",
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

/** The plain algorithm, no frames: the array after each outer step i (index 0 is after i = 1), and the counters. */
export function insertionTrace(input: number[]) {
  const a = input.slice();
  const afterStep: number[][] = [];
  let comparisons = 0;
  let shifts = 0;
  for (let i = 1; i < a.length; i++) {
    const key = a[i];
    let j = i - 1;
    while (j >= 0) {
      comparisons++;
      if (!(a[j] > key)) break;
      a[j + 1] = a[j];
      shifts++;
      j--;
    }
    a[j + 1] = key;
    afterStep.push(a.slice());
  }
  return { sorted: a, afterStep, comparisons, shifts };
}

function sortFrames(input: number[]) {
  const n = input.length;
  const a: (number | null)[] = input.slice();
  const tags: (string | null)[] = tagValues(input);
  const dup = new Set(input).size < n;
  const frames: VizFrame[] = [];
  let comparisons = 0;
  let shifts = 0;
  const push = (f: Omit<VizFrame, "array">) => frames.push({ array: a.slice(), ...(dup ? { grid: [["tags", ...tags.map((x) => x ?? "")]] } : {}), ...f });
  if (n === 0) {
    frames.push({ array: [], note: "Nothing to sort: the list is empty." });
    return { frames, comparisons, shifts };
  }
  push({ bars: true, line: 1, vars: { i: "–", key: "–", shifts }, note: `Start: ${plural(n, "value")}. The sorted part on the left grows by one value per step.` });
  if (n === 1) {
    push({ roles: { sorted: [0] }, note: "One value is already sorted." });
    return { frames, comparisons, shifts };
  }
  for (let i = 1; i < n; i++) {
    const key = a[i] as number;
    const keyTag = tags[i] as string;
    const shown = dup ? keyTag : String(key);
    a[i] = null;
    tags[i] = null;
    let j = i - 1;
    push({ range: [0, i], pointers: { i }, line: 2, vars: { i, key: shown, shifts }, note: `Take out ${shown} as the key, leaving a gap. The values left of it are in order; find where ${key} fits.` });
    let shiftedHere = 0;
    for (;;) {
      if (j < 0) break;
      const v = a[j] as number;
      comparisons++;
      const bigger = v > key;
      push({
        range: [0, i],
        roles: { compare: [j] },
        pointers: { j },
        line: 4,
        vars: { i, key: shown, shifts },
        note: bigger ? `${v} > ${key}: ${v} must move right to make room.` : `${v} ≤ ${key}: stop, ${key} goes just right of ${v}${v === key ? " (an equal value never jumps ahead, so the sort stays stable)" : ""}.`,
      });
      if (!bigger) break;
      a[j + 1] = v;
      tags[j + 1] = tags[j];
      a[j] = null;
      tags[j] = null;
      shifts++;
      shiftedHere++;
      push({ range: [0, i], roles: { swap: [j + 1] }, pointers: { j }, line: 5, vars: { i, key: shown, shifts }, note: `Shift ${v} one place right; the gap moves to index ${j}.` });
      j--;
    }
    a[j + 1] = key;
    tags[j + 1] = keyTag;
    push({
      range: [0, i],
      roles: { swap: [j + 1] },
      line: 7,
      vars: { i, key: shown, shifts },
      note:
        shiftedHere === 0
          ? `${key} goes back where it was: indexes 0 to ${i} are in order.`
          : j + 1 === 0
            ? `Reached the front: ${key} is the smallest so far, so it drops in at index 0.`
            : `Drop ${key} into the gap at index ${j + 1}. Indexes 0 to ${i} are now in order.`,
    });
  }
  push({ roles: { sorted: range(0, n) }, vars: { i: "–", key: "–", shifts }, note: `Sorted with ${plural(comparisons, "comparison")} and ${plural(shifts, "shift")}.` });
  return { frames, comparisons, shifts };
}

const inversions = (a: number[]) => {
  let k = 0;
  for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) if (a[i] > a[j]) k++;
  return k;
};

function unsorted(rng: Rng, n: number, hi: number): number[] {
  for (let tries = 0; tries < 20; tries++) {
    const a = rng.distinct(n, 1, hi);
    if (inversions(a) > 0) return a;
  }
  return range(0, n).map((i) => n - i);
}

export default defineSim<State, number[]>({
  slug: "insertion-sort",
  title: "Insertion sort",
  category: "sorting",
  summary: "Grow a sorted part on the left by sliding each new value back to where it belongs.",
  intro:
    "The shaded part on the left is already in order. Each step takes the next value out as the **key**, which leaves a gap, then moves larger values one place right until the gap sits where the key belongs.\n\nOutlined bars are being **compared** with the key, filled bars were just **written**, and green means the whole array is **sorted**. When values repeat, the tags row (5a, 5b) shows equal values keeping their order.",
  kind: "algorithm",
  keywords: ["insert", "shift", "online sort", "adaptive"],
  complexity: [
    { label: "Best case", value: "O(n)", note: "Already sorted: one comparison per value, no shifts." },
    { label: "Average case", value: "O(n²)" },
    { label: "Worst case", value: "O(n²)", note: "Reverse order: every value shifts all the way to the front." },
    { label: "Shifts", value: "= inversions", note: "Each shift fixes one pair that was out of order." },
    { label: "Extra space", value: "O(1)", note: "Sorts in place." },
    { label: "Stable", value: "Yes", note: "The key stops at the first value that is not larger." },
  ],
  input: numbersInput({
    minLen: 0,
    maxLen: 16,
    min: 1,
    max: 99,
    randomLen: [6, 10],
    default: "31, 12, 45, 8, 27, 19, 3",
    presets: [
      { label: "Random-looking", text: "31, 12, 45, 8, 27, 19, 3" },
      { label: "Nearly sorted", text: "4, 9, 13, 11, 20, 26, 24, 30" },
      { label: "Reversed (worst case)", text: "44, 37, 29, 22, 15, 8, 2" },
      { label: "Already sorted (best case)", text: "5, 10, 16, 23, 35, 41" },
      { label: "With duplicates", text: "6, 2, 6, 4, 2, 8" },
      { label: "One value", text: "17" },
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
          note: `${plural(s.values.length, "value")}, not sorted yet. Press Sort to insert them one by one.`,
        },
  snapshot: (s) => s.values,
  ops: [
    {
      id: "sort",
      label: "Sort",
      run(state) {
        const { frames, comparisons, shifts } = sortFrames(state.values);
        return { frames, state: { values: [...state.values].sort((x, y) => x - y) }, result: `${plural(comparisons, "comparison")}, ${plural(shifts, "shift")}` };
      },
    },
  ],
  code: { sort: CODE },
  practice: [
    {
      id: "after-step",
      label: "Array after step i",
      generate(rng, difficulty) {
        const n = difficulty === 1 ? 5 : difficulty === 2 ? 6 : 7;
        const array = unsorted(rng, n, 30);
        const i = difficulty === 1 ? rng.int(1, 2) : rng.int(2, n - 2);
        const after = insertionTrace(array).afterStep[i - 1];
        return {
          kind: "text",
          prompt: `Insertion sort runs on [${list(array)}]. Type the array after the step with i = ${i} (the value at index ${i} has been inserted).`,
          answer: [list(after), after.join(" ")],
          explanation: `After step i, the first ${i + 1} values are the original first ${i + 1}, in order, and the rest are untouched: [${list(after)}].`,
          frame: { array, bars: true, note: "The array before sorting." },
          data: { array, i },
        };
      },
    },
    {
      id: "shifts",
      label: "Number of shifts",
      generate(rng, difficulty) {
        const n = difficulty === 1 ? 4 : difficulty === 2 ? 6 : 7;
        const array = difficulty === 3 ? Array.from({ length: n }, () => rng.int(1, 9)) : rng.distinct(n, 1, 20);
        const { shifts } = insertionTrace(array);
        return {
          kind: "number",
          prompt: `How many times does insertion sort shift a value one place right while sorting [${list(array)}]?`,
          answer: shifts,
          explanation: `A value shifts right exactly once for every smaller value that comes after it, since the key passes it. That is the number of inversions: ${shifts}. Equal values never pass each other.`,
          data: { array },
        };
      },
    },
    {
      id: "comparisons",
      label: "Number of comparisons",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 4 : difficulty === 2 ? 5 : 6;
        const array = difficulty === 1 ? rng.distinct(n, 1, 20).sort((x, y) => x - y) : rng.distinct(n, 1, 20);
        if (difficulty === 1) {
          const i = rng.int(0, n - 2);
          [array[i], array[i + 1]] = [array[i + 1], array[i]];
        }
        const { comparisons, shifts } = insertionTrace(array);
        return {
          kind: "number",
          prompt: `How many comparisons \`a[j] > key\` does insertion sort make on [${list(array)}]? A check is skipped when j runs off the front.`,
          answer: comparisons,
          explanation: `Every shift costs one comparison (${shifts}), and each step that stops at a value ≤ key costs one more. Steps that reach the front stop without a comparison. Total: ${comparisons}.`,
          data: { array },
        };
      },
    },
  ],
});
