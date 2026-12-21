import type { TreeNode } from "../../../../learn/widgets/iv/model.ts";
import { numbersInput } from "../../input.ts";
import { defineSim, type VizFrame, type VizQuestion } from "../../types.ts";

/**
 * Heap sort on bars, with the heap drawn as a tree. Index i's children are 2i + 1 and 2i + 2. First the array is made
 * a max-heap bottom-up (sift down every parent from the last one to the root); then the root, the largest value,
 * swaps with the last heap value, the heap shrinks by one, and the new root sifts down. The tree shows only the heap
 * part; the bars past it are final.
 */

type State = { values: number[] };

const CODE = [
  "for i = floor(n / 2) - 1 down to 0: siftDown(i, n)",
  "for end = n - 1 down to 1:",
  "  swap a[0] and a[end]: the largest goes last",
  "  siftDown(0, end)",
  "siftDown(i, size):",
  "  while i has a child inside size:",
  "    c = the larger child (the left one on a tie)",
  "    if a[c] <= a[i]: stop",
  "    swap a[i] and a[c], then i = c",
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

/** The plain algorithm, no frames: the array after build-heap and after each extraction, and the counters. */
export function heapTrace(input: number[]) {
  const a = input.slice();
  const n = a.length;
  let comparisons = 0;
  let swaps = 0;
  const sift = (start: number, size: number) => {
    let i = start;
    for (;;) {
      const l = 2 * i + 1;
      if (l >= size) return;
      let c = l;
      if (l + 1 < size) {
        comparisons++;
        if (a[l + 1] > a[l]) c = l + 1;
      }
      comparisons++;
      if (a[c] <= a[i]) return;
      [a[i], a[c]] = [a[c], a[i]];
      swaps++;
      i = c;
    }
  };
  for (let i = Math.floor(n / 2) - 1; i >= 0; i--) sift(i, n);
  const afterBuild = a.slice();
  const buildSwaps = swaps;
  const afterExtract: number[][] = [];
  for (let end = n - 1; end >= 1; end--) {
    [a[0], a[end]] = [a[end], a[0]];
    swaps++;
    sift(0, end);
    afterExtract.push(a.slice());
  }
  return { sorted: a, afterBuild, buildSwaps, afterExtract, comparisons, swaps };
}

function sortFrames(input: number[]) {
  const n = input.length;
  const a = input.slice();
  const tags = tagValues(input);
  const dup = new Set(input).size < n;
  const frames: VizFrame[] = [];
  let comparisons = 0;
  let swaps = 0;
  let size = n;
  const label = (k: number) => (dup ? tags[k] : String(a[k]));
  const nodes = (): TreeNode[] => range(0, size).map((k) => (k === 0 ? { id: "h0", label: label(0) } : { id: `h${k}`, label: label(k), parent: `h${(k - 1) >> 1}`, side: k % 2 === 1 ? "L" : "R" }));
  type Marks = { compare?: number[]; swap?: number[]; pivot?: number[]; found?: number[] };
  const push = (f: Omit<VizFrame, "array" | "tree" | "roles">, marks: Marks = {}) => {
    const roles: Record<string, number[]> = { ...marks, sorted: range(size, n) };
    const treeRoles: Record<string, string[]> = {};
    for (const [role, idx] of Object.entries(marks)) treeRoles[role] = (idx ?? []).filter((k) => k < size).map((k) => `h${k}`);
    frames.push({ array: a.slice(), ...(dup ? { grid: [["tags", ...tags]] } : {}), roles, tree: { nodes: nodes(), roles: treeRoles }, ...f });
  };
  const swap = (x: number, y: number) => {
    [a[x], a[y]] = [a[y], a[x]];
    [tags[x], tags[y]] = [tags[y], tags[x]];
    swaps++;
  };
  if (n === 0) {
    frames.push({ array: [], note: "Nothing to sort: the list is empty." });
    return { frames, comparisons, swaps };
  }
  const vars = () => ({ heap: size, swaps });
  push({ bars: true, line: 1, vars: vars(), note: `Start: read the ${plural(n, "value")} as a tree, where index i has children 2i + 1 and 2i + 2. First make it a max-heap.` });
  if (n === 1) {
    frames.push({ array: a.slice(), roles: { sorted: [0] }, tree: { nodes: [] }, vars: { heap: 0, swaps }, note: "One value is already sorted." });
    return { frames, comparisons, swaps };
  }

  const sift = (start: number) => {
    let i = start;
    for (;;) {
      const l = 2 * i + 1;
      if (l >= size) {
        push({ line: 6, vars: vars(), note: `${label(i)} is now a leaf, so it has nothing left to compare with.` }, { pivot: [i] });
        return;
      }
      let c = l;
      const r = l + 1;
      if (r < size) {
        comparisons++;
        const right = a[r] > a[l];
        push({ line: 7, vars: vars(), note: right ? `Children ${a[l]} and ${a[r]}: ${a[r]} on the right is larger.` : `Children ${a[l]} and ${a[r]}: ${a[l]} on the left is larger${a[l] === a[r] ? " (a tie takes the left)" : ""}.` }, { compare: [l, r], pivot: [i] });
        if (right) c = r;
      }
      comparisons++;
      const bigger = a[c] > a[i];
      const only = r < size ? "" : `Only one child, ${a[c]}. `;
      push({ line: 8, vars: vars(), note: bigger ? `${only}${a[c]} > ${a[i]}: the child is larger, so they swap.` : `${only}${a[c]} ≤ ${a[i]}: the heap rule holds here, stop.` }, { compare: [c, i] });
      if (!bigger) return;
      const [up, down] = [a[c], a[i]];
      swap(i, c);
      push({ line: 9, vars: vars(), note: `${down} moves down to index ${c} and ${up} moves up to ${i}. Keep checking below.` }, { swap: [i, c] });
      i = c;
    }
  };

  for (let i = Math.floor(n / 2) - 1; i >= 0; i--) {
    push({ line: 1, vars: vars(), note: `Sift down ${a[i]} at index ${i}: every parent must be at least as large as its children. Its subtrees are already heaps.` }, { pivot: [i] });
    sift(i);
  }
  push({ line: 2, vars: vars(), note: `Max-heap built: every parent is ≥ its children, so the largest value, ${a[0]}, is at the root.` }, { found: [0] });
  for (let end = n - 1; end >= 1; end--) {
    const [max, last] = [a[0], a[end]];
    swap(0, end);
    push({ line: 3, vars: vars(), note: `Swap the root ${max} with the last heap value ${last}: ${max} is final at index ${end}.` }, { swap: [0, end] });
    size = end;
    push({ line: 4, vars: vars(), note: size === 1 ? `The heap shrinks to one value, ${a[0]}, the smallest.` : `The heap shrinks to ${size}. Sift ${a[0]} down from the root to repair it.` }, { pivot: [0] });
    if (size > 1) sift(0);
  }
  size = 0;
  frames.push({ array: a.slice(), ...(dup ? { grid: [["tags", ...tags]] } : {}), roles: { sorted: range(0, n) }, tree: { nodes: [] }, vars: vars(), note: `Sorted with ${plural(comparisons, "comparison")} and ${plural(swaps, "swap")}.` });
  return { frames, comparisons, swaps };
}

export default defineSim<State, number[]>({
  slug: "heap-sort",
  title: "Heap sort",
  category: "sorting",
  summary: "Turn the array into a max-heap, then keep moving the root (the largest) to the end.",
  intro:
    "The tree is the same array read level by level: index i's children are at 2i + 1 and 2i + 2. In a **max-heap** every parent is at least as large as its children, so the largest value is the root.\n\nPhase one builds the heap bottom-up, sifting each parent down. Phase two swaps the root to the end of the heap, where it is **final** (green bars, gone from the tree), and sifts the new root down. Outlined items are **compared**, filled ones just **swapped**. Long swaps can pass equal values, so heap sort is **not stable**.",
  kind: "algorithm",
  keywords: ["heapsort", "binary heap", "max-heap", "sift down", "heapify", "build heap"],
  complexity: [
    { label: "Build the heap", value: "O(n)", note: "Most nodes are near the bottom and sift only a little." },
    { label: "Time", value: "O(n log n)", note: "Best, average and worst case: n extractions, each a sift of height log n." },
    { label: "Extra space", value: "O(1)", note: "The heap lives inside the array." },
    { label: "Stable", value: "No", note: "Swaps with the root can pass equal values." },
  ],
  input: numbersInput({
    minLen: 0,
    maxLen: 15,
    min: 1,
    max: 99,
    randomLen: [6, 10],
    default: "24, 61, 15, 47, 88, 32, 70, 9",
    presets: [
      { label: "Random-looking", text: "24, 61, 15, 47, 88, 32, 70, 9" },
      { label: "Already sorted", text: "5, 12, 19, 27, 36, 44, 53" },
      { label: "Reversed (already a heap)", text: "90, 75, 62, 50, 41, 33, 20" },
      { label: "With duplicates", text: "6, 9, 6, 3, 9, 1" },
      { label: "One value", text: "14" },
      { label: "Empty", text: "" },
    ],
  }),
  init: (values) => ({ values }),
  view: (s) => {
    const n = s.values.length;
    if (n === 0) return { array: [], note: "The list is empty, so there is nothing to sort." };
    const dup = new Set(s.values).size < n;
    const tags = tagValues(s.values);
    const nodes: TreeNode[] = range(0, n).map((k) => {
      const label = dup ? tags[k] : String(s.values[k]);
      return k === 0 ? { id: "h0", label } : { id: `h${k}`, label, parent: `h${(k - 1) >> 1}`, side: k % 2 === 1 ? "L" : "R" };
    });
    return { array: s.values.slice(), bars: true, ...(dup ? { grid: [["tags", ...tags]] } : {}), tree: { nodes }, note: `${plural(n, "value")}, also drawn as a tree. Press Sort to build the heap and empty it.` };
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
      id: "after-build",
      label: "Array after building the heap",
      generate(rng, difficulty) {
        const n = difficulty === 1 ? 5 : difficulty === 2 ? 7 : 9;
        const array = rng.distinct(n, 1, 60);
        const { afterBuild } = heapTrace(array);
        return {
          kind: "text",
          prompt: `Build a max-heap from [${list(array)}] bottom-up (sift down index ${Math.floor(n / 2) - 1}, then each index before it, down to 0). Type the array afterwards.`,
          answer: [list(afterBuild), afterBuild.join(" ")],
          explanation: `Each sift swaps a parent with its larger child until the parent is at least as large as both. Working from the last parent back to the root gives [${list(afterBuild)}], with the largest value, ${afterBuild[0]}, at index 0.`,
          frame: { array, bars: true, note: "The array before building the heap." },
          data: { array },
        };
      },
    },
    {
      id: "build-swaps",
      label: "Swaps to build the heap",
      generate(rng, difficulty) {
        const n = difficulty === 1 ? 4 : difficulty === 2 ? 6 : 8;
        const array = rng.distinct(n, 1, 40);
        const { buildSwaps } = heapTrace(array);
        return {
          kind: "number",
          prompt: `How many swaps does building a max-heap from [${list(array)}] bottom-up take?`,
          answer: buildSwaps,
          explanation: `Sift down each parent, from index ${Math.floor(n / 2) - 1} back to 0, counting a swap each time a parent is smaller than its larger child. Total: ${buildSwaps}. No node can sift further than its height, which is why building costs only O(n).`,
          data: { array },
        };
      },
    },
    {
      id: "after-extract",
      label: "Array after m extractions",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 5 : difficulty === 2 ? 6 : 7;
        const array = rng.distinct(n, 1, 50);
        const m = difficulty;
        const t = heapTrace(array);
        const after = t.afterExtract[m - 1];
        return {
          kind: "text",
          prompt: `Heap sort runs on [${list(array)}]. The max-heap it builds is [${list(t.afterBuild)}]. Type the array after ${m === 1 ? "the first extraction" : `${m} extractions`} (root swapped to the end, then the new root sifted down).`,
          answer: [list(after), after.join(" ")],
          explanation: `Each extraction swaps the root, the largest value in the heap, with the last heap slot, shrinks the heap by one and sifts the new root down. After ${plural(m, "extraction")} the ${m} largest values are final at the end: [${list(after)}].`,
          frame: { array: t.afterBuild, bars: true, note: "The max-heap before extracting." },
          data: { array, m },
        };
      },
    },
  ],
});
