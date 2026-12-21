import { numbersInput } from "../../input.ts";
import { defineSim, type VizFrame, type VizQuestion } from "../../types.ts";

/**
 * Bubble sort on bars. Each pass walks left to right comparing neighbours and swapping any pair that is out of order,
 * so the largest unsorted value bubbles to the end. With early exit on, a pass without swaps stops the sort.
 */

type State = { values: number[] };

const CODE = [
  "for pass = 1 to n - 1:",
  "  swapped = false",
  "  for j = 0 to n - 1 - pass:",
  "    if a[j] > a[j + 1]:",
  "      swap a[j] and a[j + 1]",
  "      swapped = true",
  "  if early exit and not swapped:",
  "    stop: the array is sorted",
];

const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);

/** The plain algorithm, no frames: the array after each pass, the swap count and the passes made. */
export function bubbleTrace(input: number[], earlyExit: boolean) {
  const a = input.slice();
  const afterPass: number[][] = [];
  let swaps = 0;
  for (let pass = 1; pass < a.length; pass++) {
    let swapped = false;
    for (let j = 0; j < a.length - pass; j++) {
      if (a[j] > a[j + 1]) {
        [a[j], a[j + 1]] = [a[j + 1], a[j]];
        swaps++;
        swapped = true;
      }
    }
    afterPass.push(a.slice());
    if (earlyExit && !swapped) break;
  }
  return { sorted: a, afterPass, swaps, passes: afterPass.length };
}

function sortFrames(input: number[], earlyExit: boolean): { frames: VizFrame[]; swaps: number; passes: number } {
  const a = input.slice();
  const n = a.length;
  const frames: VizFrame[] = [];
  let swaps = 0;
  let passes = 0;
  // indexes at the end that are already in their final place
  const settled = (count: number) => range(n - count, n);
  const vars = (pass: number, swapped: boolean) => ({ pass, swaps, swapped });
  frames.push({ array: a.slice(), bars: true, line: 1, note: `Start: ${n} values. Each pass carries the largest unsorted value to the end.`, vars: vars(0, false) });
  if (n < 2) {
    frames.push({ array: a.slice(), roles: { sorted: range(0, n) }, note: "One value is already sorted." });
    return { frames, swaps, passes };
  }
  for (let pass = 1; pass < n; pass++) {
    passes = pass;
    let swapped = false;
    frames.push({ array: a.slice(), roles: { sorted: settled(pass - 1) }, line: 2, vars: vars(pass, false), note: `Pass ${pass}: compare neighbours from the left, up to index ${n - pass}.` });
    for (let j = 0; j < n - pass; j++) {
      const [x, y] = [a[j], a[j + 1]];
      const out = x > y;
      frames.push({
        array: a.slice(),
        roles: { compare: [j, j + 1], sorted: settled(pass - 1) },
        pointers: { j },
        line: 4,
        vars: vars(pass, swapped),
        note: out ? `${x} > ${y}: they are out of order, so swap them.` : `${x} ≤ ${y}: already in order, leave them.`,
      });
      if (out) {
        [a[j], a[j + 1]] = [a[j + 1], a[j]];
        swaps++;
        swapped = true;
        frames.push({ array: a.slice(), roles: { swap: [j, j + 1], sorted: settled(pass - 1) }, pointers: { j }, line: 5, vars: vars(pass, swapped), note: `Swapped: ${y} moves left, ${x} moves right.` });
      }
    }
    frames.push({
      array: a.slice(),
      roles: { sorted: settled(pass) },
      line: 7,
      vars: vars(pass, swapped),
      note: `End of pass ${pass}: ${a[n - pass]} is in its final place.${swapped ? "" : " This pass made no swaps."}`,
    });
    if (earlyExit && !swapped) {
      frames.push({ array: a.slice(), roles: { sorted: range(0, n) }, line: 8, vars: vars(pass, swapped), note: `No swaps in pass ${pass}, so every neighbour pair is in order: stop early.` });
      return { frames, swaps, passes };
    }
  }
  frames.push({ array: a.slice(), roles: { sorted: range(0, n) }, vars: vars(passes, false), note: `Sorted after ${passes} passes and ${swaps} swaps.` });
  return { frames, swaps, passes };
}

const list = (a: number[]) => a.join(", ");

export default defineSim<State, number[]>({
  slug: "bubble-sort",
  title: "Bubble sort",
  category: "sorting",
  summary: "Swap neighbours that are out of order until a pass changes nothing.",
  intro:
    "Each bar is one value; taller means larger. A pass compares each pair of neighbours from left to right and swaps the pair if the left one is bigger, so the largest value still unsorted ends up at the end.\n\nOutlined bars are being **compared**, filled bars were just **swapped**, and green bars are **sorted**. Turn on early exit to stop as soon as a pass makes no swaps.",
  kind: "algorithm",
  keywords: ["sinking sort", "exchange sort", "swap"],
  complexity: [
    { label: "Best case", value: "O(n)", note: "Already sorted, with early exit: one pass, no swaps." },
    { label: "Average case", value: "O(n²)" },
    { label: "Worst case", value: "O(n²)", note: "Reverse order: every comparison swaps." },
    { label: "Extra space", value: "O(1)", note: "Sorts in place." },
    { label: "Stable", value: "Yes", note: "Equal values never swap." },
  ],
  input: numbersInput({
    minLen: 2,
    maxLen: 16,
    min: 1,
    max: 99,
    randomLen: [6, 10],
    default: "29, 10, 14, 37, 13, 5, 41",
    presets: [
      { label: "Random-looking", text: "29, 10, 14, 37, 13, 5, 41" },
      { label: "Nearly sorted", text: "3, 7, 9, 12, 10, 15, 18, 21" },
      { label: "Reversed (worst case)", text: "40, 35, 30, 25, 20, 15, 10, 5" },
      { label: "Already sorted (best case)", text: "4, 8, 15, 16, 23, 42" },
      { label: "With duplicates", text: "5, 2, 5, 1, 2, 5" },
    ],
  }),
  init: (values) => ({ values }),
  view: (s) => ({ array: s.values.slice(), bars: true, note: `${s.values.length} values, not sorted yet. Press Sort to watch the passes.` }),
  snapshot: (s) => s.values,
  ops: [
    {
      id: "sort",
      label: "Sort",
      params: [{ id: "earlyExit", label: "Early exit", kind: "toggle", default: true }],
      run(state, p) {
        const { frames, swaps, passes } = sortFrames(state.values, p.earlyExit === true);
        return { frames, state: { values: [...state.values].sort((x, y) => x - y) }, result: `${passes} passes, ${swaps} swaps` };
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
        const array = rng.distinct(n, 1, 30);
        const k = difficulty === 1 ? 1 : rng.int(1, 2);
        const after = bubbleTrace(array, false).afterPass[k - 1];
        return {
          kind: "text",
          prompt: `Bubble sort runs on [${list(array)}]. Type the array after pass ${k}.`,
          answer: [list(after), after.join(" ")],
          explanation: `Each pass carries the largest value still unsorted to the end. After pass ${k} the last ${k} ${k === 1 ? "value is" : "values are"} in place: [${list(after)}].`,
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
        const array = rng.distinct(n, 1, 20);
        const { swaps } = bubbleTrace(array, true);
        return {
          kind: "number",
          prompt: `How many swaps does bubble sort make to sort [${list(array)}]?`,
          answer: swaps,
          explanation: `A swap fixes exactly one pair that is out of order (an inversion), so bubble sort makes as many swaps as the array has inversions: ${swaps}.`,
          data: { array },
        };
      },
    },
    {
      id: "passes",
      label: "Passes with early exit",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 5 : 7;
        // nearly sorted inputs make the early exit matter
        const sorted = rng.distinct(n, 1, 40).sort((x, y) => x - y);
        const array = sorted.slice();
        const moves = difficulty === 3 ? 2 : 1;
        for (let m = 0; m < moves; m++) {
          const i = rng.int(0, n - 2);
          [array[i], array[i + 1]] = [array[i + 1], array[i]];
        }
        const { passes } = bubbleTrace(array, true);
        const options = [...new Set([passes, passes + 1, Math.max(1, passes - 1), n - 1, 1])].sort((x, y) => x - y).map(String);
        return {
          kind: "choice",
          prompt: `With early exit on, how many passes does bubble sort make on [${list(array)}]? The last pass is the one that finds nothing to swap.`,
          options,
          answer: options.indexOf(String(passes)),
          explanation: `Count the passes until one makes no swaps, and include that quiet pass: ${passes}. Without early exit it would always make ${n - 1}.`,
          data: { array },
        };
      },
    },
  ],
});
