import type { TreeNode } from "../../../../learn/widgets/iv/model.ts";
import { numbersInput } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizQuestion } from "../../types.ts";

/**
 * Binary heap stored in an array (index 0 is the root, the children of i are 2i + 1 and 2i + 2, the parent of i is
 * (i - 1) // 2), shown as the array and as the tree it encodes, with the same colours on both.
 *
 * "x beats y" means x must sit above y: smaller in a min-heap, larger in a max-heap. Ties never swap, and when two
 * children tie the left one is chosen, so every run (and every practice answer) is deterministic.
 *
 * Insert sifts up, remove-root moves the last item to the root and sifts down, and build-heap runs sift-down on every
 * parent from the last one back to the root (Floyd's bottom-up method, O(n)). Switching min/max rebuilds the current
 * array bottom-up in the other order.
 */

export type Order = "min" | "max";

export interface HeapState {
  order: Order;
  a: number[];
  /** The list the heap was last built from (the Build op's default). */
  source: number[];
}

/** 31 items is five full levels, the most that fits a phone. */
const MAX_ITEMS = 31;
/** Build takes up to 15 numbers, like the input. */
const MAX_BUILD = 15;

const beats = (order: Order, x: number, y: number) => (order === "min" ? x < y : x > y);
const word = (order: Order) => (order === "min" ? "smaller" : "larger");
const cmp = (order: Order) => (order === "min" ? "<" : ">");
const parentOf = (i: number) => (i - 1) >> 1;

// ── plain algorithm (no frames): init, practice and the ops' final states agree with it ──

/** Sift a[i] down in place; returns the number of swaps. */
function siftDownPlain(a: number[], i: number, order: Order): number {
  let swaps = 0;
  for (;;) {
    const l = 2 * i + 1;
    const r = l + 1;
    if (l >= a.length) return swaps;
    const c = r < a.length && beats(order, a[r], a[l]) ? r : l;
    if (!beats(order, a[c], a[i])) return swaps;
    [a[i], a[c]] = [a[c], a[i]];
    swaps++;
    i = c;
  }
}

export function heapify(list: number[], order: Order): { a: number[]; swaps: number } {
  const a = list.slice();
  let swaps = 0;
  for (let i = (a.length >> 1) - 1; i >= 0; i--) swaps += siftDownPlain(a, i, order);
  return { a, swaps };
}

// ── frames ──

type Marks = { found?: number[]; removed?: number[]; swap?: number[]; compare?: number[]; pivot?: number[]; sorted?: number[] };

function treeNodes(a: number[]): TreeNode[] {
  return a.map((v, i) => ({ id: `h${i}`, label: String(v), ...(i > 0 ? { parent: `h${parentOf(i)}`, side: i % 2 === 1 ? ("L" as const) : ("R" as const) } : {}) }));
}

/** The array and the tree with the same marks; tree badges show each node's array index. */
function heapFrame(a: number[], order: Order, note: string, marks: Marks = {}, line?: number, vars: Record<string, string | number> = {}): VizFrame {
  const roles = Object.fromEntries(Object.entries(marks).map(([k, v]) => [k, v.filter((i) => i >= 0 && i < a.length)]));
  const treeRoles = Object.fromEntries(Object.entries(roles).map(([k, v]) => [k, v.map((i) => `h${i}`)]));
  return {
    array: a.slice(),
    roles,
    tree: { nodes: treeNodes(a), roles: treeRoles, badges: Object.fromEntries(a.map((_, i) => [`h${i}`, `[${i}]`])) },
    vars: { heap: `${order}-heap`, size: a.length, ...vars },
    note,
    ...(line !== undefined ? { line } : {}),
  };
}

/** Sift-down frames on `a` (changed in place). Lines: the "choose child", "while i has a child", "stop" and "swap" lines of the listing. */
function siftDownFrames(a: number[], start: number, order: Order, frames: VizFrame[], L: { child: number; loop: number; stop: number; swap: number }, vars: () => Record<string, string | number> = () => ({})): number {
  let i = start;
  let swaps = 0;
  for (;;) {
    const l = 2 * i + 1;
    const r = l + 1;
    if (l >= a.length) {
      if (i !== start) frames.push(heapFrame(a, order, `${a[i]} reached a leaf (index ${i}), so it can't go lower.`, { sorted: [i] }, L.loop, vars()));
      return swaps;
    }
    const c = r < a.length && beats(order, a[r], a[l]) ? r : l;
    if (r < a.length) {
      const tie = a[l] === a[r];
      frames.push(heapFrame(a, order, `${a[i]} at index ${i} has children ${a[l]} and ${a[r]}. ${tie ? `They tie, so take the left one.` : `${a[c]} is ${word(order)}, so only it could move up.`}`, { pivot: [i], compare: [c] }, L.child, vars()));
    } else frames.push(heapFrame(a, order, `${a[i]} at index ${i} has one child, ${a[l]}.`, { pivot: [i], compare: [l] }, L.child, vars()));
    if (!beats(order, a[c], a[i])) {
      frames.push(heapFrame(a, order, a[c] === a[i] ? `${a[c]} equals ${a[i]}: no need to swap, so ${a[i]} stays at index ${i}.` : `${a[c]} ${cmp(order) === "<" ? ">" : "<"} ${a[i]}: the parent already beats its children, so ${a[i]} stays at index ${i}.`, { sorted: [i], compare: [c] }, L.stop, vars()));
      return swaps;
    }
    [a[i], a[c]] = [a[c], a[i]];
    swaps++;
    frames.push(heapFrame(a, order, `${a[i]} ${cmp(order)} ${a[c]}, out of order: swap. ${a[i]} moves up to index ${i}, ${a[c]} moves down to index ${c}.`, { swap: [i, c] }, L.swap, vars()));
    i = c;
  }
}

/** Build-heap frames from `list`. */
function buildFrames(list: number[], order: Order) {
  const a = list.slice();
  const frames: VizFrame[] = [];
  const n = a.length;
  const lastParent = (n >> 1) - 1;
  if (n <= 1) {
    frames.push(heapFrame(a, order, n ? `One item is already a ${order}-heap: there is no parent to fix.` : "The list is empty, so the heap is empty.", {}, 8));
    return { frames, a, swaps: 0 };
  }
  frames.push(heapFrame(a, order, `Start from the list as given. Indexes ${lastParent + 1} to ${n - 1} are leaves, already heaps of one, so start at the last parent, index ${lastParent}.`, { sorted: Array.from({ length: n - lastParent - 1 }, (_, k) => lastParent + 1 + k) }, 1));
  let swaps = 0;
  for (let i = lastParent; i >= 0; i--) {
    frames.push(heapFrame(a, order, `Sift down ${a[i]} at index ${i}. Both subtrees below it are already heaps, so this makes index ${i}'s whole subtree a heap.`, { pivot: [i] }, 2, { i }));
    swaps += siftDownFrames(a, i, order, frames, { child: 5, loop: 4, stop: 6, swap: 7 }, () => ({ i }));
  }
  frames.push(heapFrame(a, order, `Built a ${order}-heap with ${swaps} swap${swaps === 1 ? "" : "s"}. Bottom-up is O(n): most items sit near the bottom and can only move a little.`, { found: [0] }));
  return { frames, a, swaps };
}

function parseList(text: string): { ok: true; list: number[] } | { ok: false; error: string } {
  const tokens = text.split(/[\s,;]+/).filter(Boolean);
  if (tokens.length > MAX_BUILD) return { ok: false, error: `Build takes at most ${MAX_BUILD} numbers (you have ${tokens.length}).` };
  const list: number[] = [];
  for (const t of tokens) {
    if (!/^\d+$/.test(t) || Number(t) > 99) return { ok: false, error: `“${t}” is not a whole number from 0 to 99.` };
    list.push(Number(t));
  }
  return { ok: true, list };
}

const CODE = {
  insert: ["a.append(x); i = last index", "while i > 0:", "  p = (i - 1) // 2   (the parent)", "  if a[i] does not beat a[p]: stop", "  swap a[i] and a[p]; i = p"],
  remove: [
    "top = a[0]",
    "a[0] = the last item; drop the last slot",
    "i = 0",
    "while i has a child:",
    "  c = the child that beats the other (left on a tie)",
    "  if a[c] does not beat a[i]: stop",
    "  swap a[i] and a[c]; i = c",
    "return top",
  ],
  build: [
    "a = the list, in the order given",
    "for i from n // 2 - 1 down to 0:   (every parent)",
    "  sift a[i] down:",
    "    while i has a child:",
    "      c = the child that beats the other",
    "      if a[c] does not beat a[i]: stop",
    "      swap a[i] and a[c]; i = c",
    "leaves need no work: each is a heap of one",
  ],
};

const view = (s: HeapState): VizFrame =>
  heapFrame(s.a, s.order, s.a.length ? `A ${s.order}-heap of ${s.a.length}: every parent is ${s.order === "min" ? "at most" : "at least"} its children, so the ${s.order === "min" ? "smallest" : "largest"} item, ${s.a[0]}, is at the root.` : "The heap is empty. Insert a number or build from a list.");

const ORDER_OPTIONS = [
  { value: "min", label: "Min-heap" },
  { value: "max", label: "Max-heap" },
];

// ── practice helpers ──

function siftUpPlain(a: number[], order: Order): number {
  let i = a.length - 1;
  let swaps = 0;
  while (i > 0 && beats(order, a[i], a[parentOf(i)])) {
    [a[i], a[parentOf(i)]] = [a[parentOf(i)], a[i]];
    i = parentOf(i);
    swaps++;
  }
  return swaps;
}

const pickOrder = (rng: Rng, difficulty: number): Order => (difficulty < 3 ? "min" : rng.pick(["min", "max"] as const));

export default defineSim<HeapState, number[]>({
  slug: "heap",
  title: "Binary heap",
  category: "trees",
  summary: "A min- or max-heap in an array: insert with sift-up, remove the root with sift-down, build bottom-up.",
  intro:
    "A heap is a complete binary tree stored row by row in an array: the children of index i are 2i + 1 and 2i + 2, and its parent is (i - 1) // 2. Each badge is a node's array index. Every parent **beats** its children (smaller in a min-heap, larger in a max-heap), so the root is the minimum (or maximum).\n\nInsert adds at the end and **sifts up**; removing the root moves the last item to the top and **sifts down**. Build-heap sifts down every parent from the last one back to the root, which costs only O(n).",
  kind: "structure",
  keywords: ["heap", "priority queue", "min-heap", "max-heap", "heapify", "sift up", "sift down", "build heap"],
  complexity: [
    { label: "Peek the root", value: "O(1)" },
    { label: "Insert, remove root", value: "O(log n)", note: "One swap per level at most." },
    { label: "Build-heap (bottom-up)", value: "O(n)", note: "Inserting one by one would be O(n log n)." },
    { label: "Space", value: "O(n)", note: "Just the array: no pointers." },
  ],
  input: numbersInput({
    label: "Numbers to build from",
    minLen: 0,
    maxLen: MAX_BUILD,
    min: 0,
    max: 99,
    randomLen: [5, 10],
    default: "35, 12, 48, 7, 22, 9, 40, 15",
    presets: [
      { label: "Mixed", text: "35, 12, 48, 7, 22, 9, 40, 15" },
      { label: "Sorted (already a min-heap)", text: "1, 2, 3, 4, 5, 6, 7" },
      { label: "Reverse sorted (most swaps)", text: "70, 60, 50, 40, 30, 20, 10" },
      { label: "Duplicates", text: "5, 3, 5, 3, 5, 3" },
      { label: "One item", text: "42" },
      { label: "Empty", text: "" },
    ],
  }),
  init: (list) => ({ order: "min", a: heapify(list, "min").a, source: list.slice() }),
  view,
  snapshot: (s) => ({ order: s.order, a: s.a }),
  ops: [
    {
      id: "insert",
      label: "Insert",
      params: [{ id: "x", label: "Number", kind: "number", min: 0, max: 99, default: 4 }],
      run(s, p) {
        const x = p.x as number;
        if (s.a.length >= MAX_ITEMS) return { frames: [], state: s, error: `The heap is full (${MAX_ITEMS} items). Remove one first.` };
        const a = [...s.a, x];
        const frames: VizFrame[] = [];
        let i = a.length - 1;
        frames.push(heapFrame(a, s.order, i ? `Put ${x} in the next free slot, index ${i}, so the tree stays complete. Then let it rise while it beats its parent.` : `The heap was empty, so ${x} becomes the root.`, { swap: [i] }, 1));
        let swaps = 0;
        while (i > 0) {
          const pIdx = parentOf(i);
          frames.push(heapFrame(a, s.order, `${a[i]}'s parent is index (${i} - 1) // 2 = ${pIdx}, holding ${a[pIdx]}.`, { pivot: [i], compare: [pIdx] }, 3));
          if (!beats(s.order, a[i], a[pIdx])) {
            frames.push(heapFrame(a, s.order, a[i] === a[pIdx] ? `${a[i]} equals its parent: no swap needed, so it stays at index ${i}.` : `${a[i]} ${cmp(s.order) === "<" ? ">" : "<"} ${a[pIdx]}: the parent beats it, so ${a[i]} stays at index ${i}.`, { sorted: [i], compare: [pIdx] }, 4));
            break;
          }
          [a[i], a[pIdx]] = [a[pIdx], a[i]];
          swaps++;
          frames.push(heapFrame(a, s.order, `${a[pIdx]} ${cmp(s.order)} ${a[i]}, out of order: swap. ${a[pIdx]} moves up to index ${pIdx}.`, { swap: [pIdx, i] }, 5));
          i = pIdx;
        }
        frames.push(heapFrame(a, s.order, i === 0 && a.length > 1 ? `${x} reached the root: it is the new ${s.order === "min" ? "minimum" : "maximum"}. ${swaps} swap${swaps === 1 ? "" : "s"}.` : `Inserted ${x} with ${swaps} swap${swaps === 1 ? "" : "s"}. Every parent beats its children again.`, { found: [i] }));
        return { frames, state: { ...s, a }, result: `inserted (${swaps} swap${swaps === 1 ? "" : "s"})` };
      },
    },
    {
      id: "remove",
      label: "Remove root",
      enabled: (s) => s.a.length > 0,
      run(s) {
        const frames: VizFrame[] = [];
        const top = s.a[0];
        frames.push(heapFrame(s.a, s.order, `The root, ${top}, is the ${s.order === "min" ? "minimum" : "maximum"}: take it out.`, { removed: [0] }, 1));
        if (s.a.length === 1) {
          frames.push(heapFrame([], s.order, `${top} was the only item, so the heap is now empty.`, {}, 2));
          return { frames, state: { ...s, a: [] }, result: `removed ${top}` };
        }
        const a = s.a.slice(0, -1);
        const last = s.a[s.a.length - 1];
        a[0] = last;
        frames.push(heapFrame(a, s.order, `Move the last item, ${last}, into the root, so the tree stays complete. It probably doesn't belong at the top.`, { swap: [0] }, 2));
        const swaps = siftDownFrames(a, 0, s.order, frames, { child: 5, loop: 4, stop: 6, swap: 7 });
        frames.push(heapFrame(a, s.order, `Removed ${top} with ${swaps} swap${swaps === 1 ? "" : "s"}. The new root, ${a[0]}, is the next ${s.order === "min" ? "smallest" : "largest"}.`, { found: [0] }, 8));
        return { frames, state: { ...s, a }, result: `removed ${top} (${swaps} swap${swaps === 1 ? "" : "s"})` };
      },
    },
    {
      id: "build",
      label: "Build heap",
      params: [
        { id: "list", label: "Numbers", kind: "text", maxLength: 60, default: (s) => s.source.join(", ") },
        { id: "order", label: "Kind", kind: "choice", options: ORDER_OPTIONS, default: (s) => s.order },
      ],
      run(s, p) {
        const parsed = parseList(String(p.list));
        if (!parsed.ok) return { frames: [], state: s, error: parsed.error };
        const order = p.order as Order;
        const out = buildFrames(parsed.list, order);
        return { frames: out.frames, state: { order, a: out.a, source: parsed.list }, result: `built a ${order}-heap (${out.swaps} swap${out.swaps === 1 ? "" : "s"})` };
      },
    },
    {
      id: "flip",
      label: "Switch min/max",
      code: "build",
      run(s) {
        const order: Order = s.order === "min" ? "max" : "min";
        const out = buildFrames(s.a, order);
        return { frames: out.frames, state: { order, a: out.a, source: s.a.slice() }, result: `now a ${order}-heap (${out.swaps} swap${out.swaps === 1 ? "" : "s"})` };
      },
    },
  ],
  code: CODE,
  practice: [
    {
      id: "after-insert",
      label: "Array after insert",
      generate(rng, difficulty): VizQuestion {
        const order = pickOrder(rng, difficulty);
        const n = difficulty === 1 ? 5 : difficulty === 2 ? 8 : 11;
        const want = difficulty === 1 ? 1 : 2;
        let list = Array.from({ length: n }, () => rng.int(1, 60));
        let x = rng.int(0, 70);
        for (let tries = 0; tries < 40; tries++) {
          const a = heapify(list, order).a;
          if (siftUpPlain([...a, x], order) >= want) break;
          list = Array.from({ length: n }, () => rng.int(1, 60));
          x = rng.int(0, 70);
        }
        const a = heapify(list, order).a;
        const after = [...a, x];
        const swaps = siftUpPlain(after, order);
        return {
          kind: "text",
          prompt: `Insert **${x}** into this ${order}-heap. Type the array afterwards, numbers separated by spaces.`,
          answer: [after.join(" ")],
          explanation: `${x} goes in the next free slot, index ${a.length}, then swaps with its parent while it is ${word(order)}: ${swaps} swap${swaps === 1 ? "" : "s"}. Result: ${after.join(" ")}.`,
          frame: heapFrame(a, order, `A ${order}-heap of ${a.length}.`),
          data: { list, order, x },
        };
      },
    },
    {
      id: "after-remove",
      label: "Array after removing the root",
      generate(rng, difficulty): VizQuestion {
        const order = pickOrder(rng, difficulty);
        const n = difficulty === 1 ? 5 : difficulty === 2 ? 8 : 11;
        const list = Array.from({ length: n }, () => rng.int(1, 60));
        const a = heapify(list, order).a;
        const after = a.slice(0, -1);
        after[0] = a[a.length - 1];
        const swaps = siftDownPlain(after, 0, order);
        return {
          kind: "text",
          prompt: `Remove the root of this ${order}-heap. When two children tie, swap with the left one. Type the array afterwards, numbers separated by spaces.`,
          answer: [after.join(" ")],
          explanation: `Take out ${a[0]}, move the last item ${a[a.length - 1]} to the root, then swap it with its ${word(order)} child while that child beats it: ${swaps} swap${swaps === 1 ? "" : "s"}. Result: ${after.join(" ")}.`,
          frame: heapFrame(a, order, `A ${order}-heap of ${a.length}.`),
          data: { list, order },
        };
      },
    },
    {
      id: "build-swaps",
      label: "Swaps in build-heap",
      generate(rng, difficulty): VizQuestion {
        const order = pickOrder(rng, difficulty);
        const n = difficulty === 1 ? 5 : difficulty === 2 ? 7 : 10;
        let list = rng.distinct(n, 1, 60);
        for (let tries = 0; tries < 20 && heapify(list, order).swaps < 2; tries++) list = rng.distinct(n, 1, 60);
        const { a, swaps } = heapify(list, order);
        return {
          kind: "number",
          prompt: `Bottom-up build-heap turns this list into a **${order}-heap**, sifting down each parent from index ${(n >> 1) - 1} back to 0. How many swaps does it make?`,
          answer: swaps,
          explanation: `Sift down index ${(n >> 1) - 1}, then each earlier index, swapping with the ${word(order)} child while it beats the parent. That takes ${swaps} swap${swaps === 1 ? "" : "s"} and gives ${a.join(" ")}.`,
          frame: heapFrame(list, order, `The list, before building.`),
          data: { list, order },
        };
      },
    },
  ],
});
