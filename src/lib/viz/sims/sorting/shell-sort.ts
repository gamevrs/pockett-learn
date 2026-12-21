import { numbersInput } from "../../input.ts";
import { defineSim, type VizFrame, type VizOption, type VizQuestion } from "../../types.ts";

/**
 * Shell sort on bars: insertion sort over values `gap` apart, for a shrinking sequence of gaps ending at 1. Big gaps
 * move far-out-of-place values a long way in one shift, so the final gap-1 pass has little left to do. The key is
 * lifted out (its slot shows as a gap), larger values shift `gap` places right, and the key drops in.
 */

type State = { values: number[] };
type Scheme = "shell" | "knuth" | "hibbard";

const CODE = [
  "for gap in the gap sequence, largest first:",
  "  for i = gap to n - 1:",
  "    key = a[i], j = i",
  "    while j >= gap and a[j - gap] > key:",
  "      a[j] = a[j - gap]",
  "      j = j - gap",
  "    a[j] = key",
];

const SCHEMES: VizOption[] = [
  { value: "shell", label: "Shell: n/2, n/4, ..., 1" },
  { value: "knuth", label: "Knuth: ..., 13, 4, 1" },
  { value: "hibbard", label: "Hibbard: ..., 15, 7, 3, 1" },
];
const SCHEME_RULE: Record<Scheme, string> = {
  shell: "halve n, then keep halving (rounding down) until 1",
  knuth: "1, 4, 13, 40, ... (times 3 plus 1), every term below n",
  hibbard: "1, 3, 7, 15, ... (2^k - 1), every term below n",
};

const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);
const list = (a: (number | string)[]) => a.join(", ");
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** The gaps for n values, largest first. Fewer than 2 values need none. */
export function gapSequence(scheme: Scheme, n: number): number[] {
  if (n < 2) return [];
  const out: number[] = [];
  if (scheme === "shell") {
    for (let g = Math.floor(n / 2); g >= 1; g = Math.floor(g / 2)) out.push(g);
    return out;
  }
  for (let g = 1; g < n; g = scheme === "knuth" ? 3 * g + 1 : 2 * g + 1) out.unshift(g);
  return out;
}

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

/** The plain algorithm, no frames: the array after each gap pass, and the counters (shifts per pass too). */
export function shellTrace(input: number[], scheme: Scheme) {
  const a = input.slice();
  const gaps = gapSequence(scheme, a.length);
  const afterPass: number[][] = [];
  const shiftsPerPass: number[] = [];
  let comparisons = 0;
  let shifts = 0;
  for (const gap of gaps) {
    let passShifts = 0;
    for (let i = gap; i < a.length; i++) {
      const key = a[i];
      let j = i;
      while (j >= gap) {
        comparisons++;
        if (!(a[j - gap] > key)) break;
        a[j] = a[j - gap];
        passShifts++;
        j -= gap;
      }
      a[j] = key;
    }
    shifts += passShifts;
    shiftsPerPass.push(passShifts);
    afterPass.push(a.slice());
  }
  return { sorted: a, gaps, afterPass, shiftsPerPass, comparisons, shifts };
}

function sortFrames(input: number[], scheme: Scheme) {
  const n = input.length;
  const a: (number | null)[] = input.slice();
  const tags: (string | null)[] = tagValues(input);
  const dup = new Set(input).size < n;
  const gaps = gapSequence(scheme, n);
  const frames: VizFrame[] = [];
  let comparisons = 0;
  let shifts = 0;
  const push = (f: Omit<VizFrame, "array">) => frames.push({ array: a.slice(), ...(dup ? { grid: [["tags", ...tags.map((x) => x ?? "")]] } : {}), ...f });
  if (n === 0) {
    frames.push({ array: [], note: "Nothing to sort: the list is empty." });
    return { frames, comparisons, shifts, gaps };
  }
  push({ bars: true, line: 1, vars: { gap: "–", key: "–", shifts }, note: n < 2 ? "One value is already sorted, so no gaps are needed." : `Start: ${plural(n, "value")}, gaps ${gaps.join(", ")}. Each gap pass insertion-sorts the values that far apart.` });
  if (n < 2) {
    push({ roles: { sorted: [0] }, note: "One value is already sorted." });
    return { frames, comparisons, shifts, gaps };
  }
  for (const gap of gaps) {
    push({
      line: 1,
      vars: { gap, key: "–", shifts },
      note: gap === 1 ? "Gap 1: a plain insertion sort. The earlier passes left the values close to their places, so few shifts remain." : `Gap ${gap}: sort each chain of values ${gap} apart (indexes 0, ${gap}, ${2 * gap}, ...; 1, ${gap + 1}, ...) on its own.`,
    });
    for (let i = gap; i < n; i++) {
      const key = a[i] as number;
      const keyTag = tags[i] as string;
      const shown = dup ? keyTag : String(key);
      a[i] = null;
      tags[i] = null;
      let j = i;
      let moved = 0;
      push({ pointers: { i }, line: 3, vars: { gap, key: shown, shifts }, note: `Take out ${shown} as the key. Compare it with the value ${gap} ${gap === 1 ? "place" : "places"} to its left.` });
      while (j >= gap) {
        const v = a[j - gap] as number;
        comparisons++;
        const bigger = v > key;
        push({
          roles: { compare: [j - gap] },
          pointers: { j },
          line: 4,
          vars: { gap, key: shown, shifts },
          note: bigger ? `${v} > ${key}: ${v} moves ${gap} ${gap === 1 ? "place" : "places"} right.` : `${v} ≤ ${key}: stop, the key belongs at index ${j}.`,
        });
        if (!bigger) break;
        a[j] = v;
        tags[j] = tags[j - gap];
        a[j - gap] = null;
        tags[j - gap] = null;
        shifts++;
        moved++;
        push({ roles: { swap: [j] }, pointers: { j }, line: 5, vars: { gap, key: shown, shifts }, note: `Shift ${v} from index ${j - gap} to ${j}; the gap moves to index ${j - gap}.` });
        j -= gap;
      }
      a[j] = key;
      tags[j] = keyTag;
      push({ roles: { swap: [j] }, line: 7, vars: { gap, key: shown, shifts }, note: moved === 0 ? `${key} stays at index ${j}.` : `Drop ${key} into index ${j}, ${plural(moved, "jump")} of ${gap} to the left.` });
    }
    push({ line: 1, vars: { gap, key: "–", shifts }, note: gap === 1 ? "The gap-1 pass is done, so the whole array is in order." : `Every chain ${gap} apart is now in order. On to a smaller gap.` });
  }
  push({ roles: { sorted: range(0, n) }, vars: { gap: "–", key: "–", shifts }, note: `Sorted with gaps ${gaps.join(", ")}: ${plural(comparisons, "comparison")} and ${plural(shifts, "shift")}.` });
  return { frames, comparisons, shifts, gaps };
}

export default defineSim<State, number[]>({
  slug: "shell-sort",
  title: "Shell sort",
  category: "sorting",
  summary: "Insertion sort on values far apart first, then closer, ending with an ordinary insertion sort.",
  intro:
    "A pass with gap g runs insertion sort on each chain of values g apart. A big gap lets a value far from home jump many places with one shift, so by the gap-1 pass (a plain insertion sort) the array is nearly in order.\n\nThe key is lifted out, leaving an empty slot; outlined bars are **compared** with it and filled bars were just **written**. Pick a gap sequence: the halving sequence is simplest, Knuth's and Hibbard's do better on big arrays. Shell sort is **not stable**: a long jump can pass an equal value.",
  kind: "algorithm",
  keywords: ["diminishing increment", "gap sequence", "knuth", "hibbard", "h-sort"],
  complexity: [
    { label: "Worst case (halving gaps)", value: "O(n²)" },
    { label: "Worst case (Hibbard gaps)", value: "O(n^1.5)" },
    { label: "Best case", value: "O(n log n)", note: "Already sorted: one comparison per value per gap." },
    { label: "Extra space", value: "O(1)", note: "Sorts in place." },
    { label: "Stable", value: "No", note: "A long jump can carry a value past an equal one." },
  ],
  input: numbersInput({
    minLen: 0,
    maxLen: 16,
    min: 1,
    max: 99,
    randomLen: [7, 12],
    default: "62, 18, 83, 9, 47, 25, 71, 3, 56, 34",
    presets: [
      { label: "Random-looking", text: "62, 18, 83, 9, 47, 25, 71, 3, 56, 34" },
      { label: "Reversed", text: "90, 80, 70, 60, 50, 40, 30, 20, 10" },
      { label: "Already sorted", text: "5, 12, 19, 26, 33, 40, 47, 54" },
      { label: "Equal values swap order", text: "4, 9, 6, 2, 7, 4, 1, 8" },
      { label: "One value", text: "50" },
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
          note: `${plural(s.values.length, "value")}, not sorted yet. Pick a gap sequence and press Sort.`,
        },
  snapshot: (s) => s.values,
  ops: [
    {
      id: "sort",
      label: "Sort",
      params: [{ id: "gaps", label: "Gap sequence", kind: "choice", options: SCHEMES, default: "shell" }],
      run(state, p) {
        const { frames, comparisons, shifts, gaps } = sortFrames(state.values, p.gaps as Scheme);
        return {
          frames,
          state: { values: [...state.values].sort((x, y) => x - y) },
          result: `gaps ${gaps.join(" ") || "none"}: ${plural(comparisons, "comparison")}, ${plural(shifts, "shift")}`,
        };
      },
    },
  ],
  code: { sort: CODE },
  practice: [
    {
      id: "after-gap-pass",
      label: "Array after a gap pass",
      generate(rng, difficulty) {
        const n = difficulty === 1 ? 6 : 8;
        const array = rng.distinct(n, 1, 40);
        const scheme: Scheme = difficulty === 3 ? rng.pick(["shell", "hibbard"] as const) : "shell";
        const t = shellTrace(array, scheme);
        const k = difficulty === 3 ? 2 : 1;
        const after = t.afterPass[k - 1];
        const gap = t.gaps[k - 1];
        return {
          kind: "text",
          prompt: `Shell sort with gaps ${t.gaps.join(", ")} runs on [${list(array)}]. Type the array after the ${k === 1 ? "first pass" : "first two passes"} (gap ${k === 1 ? gap : `${t.gaps[0]}, then gap ${gap}`}).`,
          answer: [list(after), after.join(" ")],
          explanation: `A gap-${gap} pass sorts each chain of indexes ${gap} apart on its own, leaving the chains' slots where they were${k === 2 ? `, starting from the array the gap-${t.gaps[0]} pass left` : ""}: [${list(after)}].`,
          frame: { array, bars: true, note: "The array before sorting." },
          data: { array, scheme, k },
        };
      },
    },
    {
      id: "gaps",
      label: "The gap sequence",
      generate(rng, difficulty): VizQuestion {
        const scheme: Scheme = difficulty === 1 ? "shell" : difficulty === 2 ? rng.pick(["shell", "knuth"] as const) : rng.pick(["knuth", "hibbard"] as const);
        const n = difficulty === 1 ? rng.int(8, 16) : rng.int(10, 60);
        const gaps = gapSequence(scheme, n);
        const name = scheme === "shell" ? "Shell's halving" : scheme === "knuth" ? "Knuth's" : "Hibbard's";
        return {
          kind: "text",
          prompt: `Which gaps does ${name} sequence use for n = ${n}? Type them largest first.`,
          answer: [list(gaps), gaps.join(" ")],
          explanation: `${name} sequence: ${SCHEME_RULE[scheme]}. For n = ${n} that gives ${list(gaps)}. Every sequence ends with 1, so the last pass is a full insertion sort.`,
          data: { scheme, n },
        };
      },
    },
    {
      id: "first-pass-shifts",
      label: "Shifts in the first pass",
      generate(rng, difficulty) {
        const n = difficulty === 1 ? 6 : difficulty === 2 ? 8 : 10;
        const array = rng.distinct(n, 1, 50);
        const t = shellTrace(array, "shell");
        return {
          kind: "number",
          prompt: `Shell sort (halving gaps) runs on [${list(array)}]. How many shifts does the first pass, with gap ${t.gaps[0]}, make?`,
          answer: t.shiftsPerPass[0],
          explanation: `With gap ${t.gaps[0]} each chain of indexes ${t.gaps[0]} apart is insertion-sorted, and a value shifts once for each larger value before it in its chain. Adding up the chains: ${t.shiftsPerPass[0]}.`,
          frame: { array, bars: true, note: `The array before the gap-${t.gaps[0]} pass.` },
          data: { array },
        };
      },
    },
  ],
});
