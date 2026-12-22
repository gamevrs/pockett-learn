import type { TreeNode } from "../../../../learn/widgets/iv/model.ts";
import { numbersInput } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizOption, type VizQuestion } from "../../types.ts";

/**
 * A segment tree over a short array, in sum, min or max mode. Node k covers [l, r]; its children cover [l, mid] and
 * [mid + 1, r]. Range add is lazy: a node that lies inside the range takes the change at once and keeps a pending tag
 * (the badge's "+d") for its children, which is pushed down only when an op has to look inside that node.
 *
 * Invariant: a node's value is correct for its range once every tag above it has been pushed. The true array is kept
 * beside the tree (values), so the picture can show both.
 */

export type Mode = "sum" | "min" | "max";
export interface State {
  values: number[];
  mode: Mode;
  /** Node values and pending tags by heap index (node 1 is the root). */
  val: number[];
  tag: number[];
}

const LIMIT = 999;

const CODE = {
  build: [
    "build(node, l, r):",
    "  if l == r: node.value = a[l]; stop",
    "  mid = (l + r) / 2, rounded down",
    "  build(node.left, l, mid); build(node.right, mid + 1, r)",
    "  node.value = combine(left.value, right.value)",
  ],
  query: [
    "query(node, ql, qr):",
    "  if node's range is outside [ql, qr]: return nothing",
    "  if node's range is inside [ql, qr]: return node.value",
    "  push node's pending tag down to its children",
    "  return combine(query(left), query(right))",
  ],
  update: [
    "update(node, i, v):",
    "  if node is a leaf: node.value = v; stop",
    "  push node's pending tag down to its children",
    "  update the child whose range holds i",
    "  node.value = combine(left.value, right.value)",
  ],
  add: [
    "add(node, ql, qr, d):",
    "  if node's range is outside [ql, qr]: stop",
    "  if node's range is inside [ql, qr]:",
    "    node.value += d (times its size in sum mode)",
    "    node.tag += d (unless it is a leaf); stop",
    "  push node's pending tag down to its children",
    "  add(left, ...); add(right, ...)",
    "  node.value = combine(left.value, right.value)",
  ],
};

export const combine = (mode: Mode, a: number, b: number) => (mode === "sum" ? a + b : mode === "min" ? Math.min(a, b) : Math.max(a, b));
const mid = (l: number, r: number) => Math.floor((l + r) / 2);

/** Every node as [k, l, r], pre-order. */
export function nodeRanges(n: number): [number, number, number][] {
  const out: [number, number, number][] = [];
  const walk = (k: number, l: number, r: number) => {
    out.push([k, l, r]);
    if (l === r) return;
    walk(2 * k, l, mid(l, r));
    walk(2 * k + 1, mid(l, r) + 1, r);
  };
  if (n) walk(1, 0, n - 1);
  return out;
}

export function buildTree(values: number[], mode: Mode): State {
  const n = values.length;
  const val = new Array(4 * n).fill(0);
  const tag = new Array(4 * n).fill(0);
  const go = (k: number, l: number, r: number) => {
    if (l === r) {
      val[k] = values[l];
      return;
    }
    go(2 * k, l, mid(l, r));
    go(2 * k + 1, mid(l, r) + 1, r);
    val[k] = combine(mode, val[2 * k], val[2 * k + 1]);
  };
  if (n) go(1, 0, n - 1);
  return { values: values.slice(), mode, val, tag };
}

/** The nodes a query or range add stops at: inside the range, with a parent that is not. Pre-order. */
export function canonical(n: number, ql: number, qr: number): [number, number, number][] {
  const out: [number, number, number][] = [];
  const go = (k: number, l: number, r: number) => {
    if (qr < l || r < ql) return;
    if (ql <= l && r <= qr) {
      out.push([k, l, r]);
      return;
    }
    go(2 * k, l, mid(l, r));
    go(2 * k + 1, mid(l, r) + 1, r);
  };
  if (n) go(1, 0, n - 1);
  return out;
}

// ── drawing ──

const rangeText = (l: number, r: number) => (l === r ? `${l}` : `${l}-${r}`);
const signed = (d: number) => (d > 0 ? `+${d}` : `${d}`);

interface Work {
  n: number;
  mode: Mode;
  val: number[];
  tag: number[];
  values: number[];
}

function treeNodes(w: Work, unbuilt?: Set<number>): TreeNode[] {
  return nodeRanges(w.n).map(([k]) => ({
    id: `n${k}`,
    label: unbuilt?.has(k) ? "·" : String(w.val[k]),
    ...(k > 1 ? { parent: `n${k >> 1}`, side: k % 2 === 0 ? ("L" as const) : ("R" as const) } : {}),
  }));
}

function badges(w: Work): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, l, r] of nodeRanges(w.n)) {
    const t = w.tag[k] ? ` ${signed(w.tag[k])}` : "";
    const full = `${rangeText(l, r)}${t}`;
    out[`n${k}`] = full.length <= 8 ? full : signed(w.tag[k]).slice(0, 8);
  }
  return out;
}

interface Marks {
  found?: number[];
  compare?: number[];
  swap?: number[];
  pivot?: number[];
  done?: number[];
}

function frame(w: Work, note: string, marks: Marks, extra: Partial<VizFrame> = {}, unbuilt?: Set<number>): VizFrame {
  const ids = (ks?: number[]) => (ks ?? []).map((k) => `n${k}`);
  return {
    tree: {
      nodes: treeNodes(w, unbuilt),
      done: ids(marks.done),
      roles: { found: ids(marks.found), swap: ids(marks.swap), compare: ids(marks.compare), pivot: ids(marks.pivot) },
      badges: badges(w),
    },
    array: w.values.slice(),
    note,
    ...extra,
  };
}

const work = (s: State): Work => ({ n: s.values.length, mode: s.mode, val: s.val.slice(), tag: s.tag.slice(), values: s.values.slice() });
const finish = (w: Work): State => ({ values: w.values.slice(), mode: w.mode, val: w.val.slice(), tag: w.tag.slice() });
const modeWord = (m: Mode) => (m === "sum" ? "sum" : m === "min" ? "minimum" : "maximum");
const fmt = (x: number) => (x === Infinity ? "∞" : x === -Infinity ? "-∞" : String(x));
const identity = (m: Mode) => (m === "sum" ? 0 : m === "min" ? Infinity : -Infinity);

/** Push node k's tag to its children (k covers [l, r], not a leaf). Returns the child indexes touched. */
function push(w: Work, k: number, l: number, r: number): number[] {
  const t = w.tag[k];
  if (!t || l === r) return [];
  const m = mid(l, r);
  const kids: [number, number, number][] = [
    [2 * k, l, m],
    [2 * k + 1, m + 1, r],
  ];
  for (const [c, cl, cr] of kids) {
    w.val[c] += w.mode === "sum" ? t * (cr - cl + 1) : t;
    if (cl !== cr) w.tag[c] += t;
  }
  w.tag[k] = 0;
  return [2 * k, 2 * k + 1];
}

function pushFrame(frames: VizFrame[], w: Work, k: number, l: number, r: number, line: number, marks: Marks, extra: Partial<VizFrame> = {}) {
  const t = w.tag[k];
  const kids = push(w, k, l, r);
  if (!kids.length) return;
  frames.push(frame(w, `Before looking inside ${rangeText(l, r)}, push its pending ${signed(t)} down: both children take it${w.mode === "sum" ? " once per element" : ""}.`, { ...marks, swap: kids, compare: [k] }, { line, ...extra }));
}

// ── ops ──

function buildFrames(values: number[], mode: Mode): { frames: VizFrame[]; state: State } {
  const n = values.length;
  const w: Work = { n, mode, val: new Array(4 * n).fill(0), tag: new Array(4 * n).fill(0), values: values.slice() };
  const unbuilt = new Set(nodeRanges(n).map(([k]) => k));
  const frames: VizFrame[] = [frame(w, `Build bottom-up in ${modeWord(mode)} mode: leaves copy the array, and each parent combines its two children.`, {}, { line: 1 }, unbuilt)];
  const built: number[] = [];
  const go = (k: number, l: number, r: number) => {
    if (l === r) {
      w.val[k] = values[l];
      unbuilt.delete(k);
      frames.push(frame(w, `Leaf ${l} copies a[${l}] = ${values[l]}.`, { swap: [k], done: built.slice() }, { line: 2, roles: { swap: [l] } }, unbuilt));
      built.push(k);
      return;
    }
    go(2 * k, l, mid(l, r));
    go(2 * k + 1, mid(l, r) + 1, r);
    w.val[k] = combine(mode, w.val[2 * k], w.val[2 * k + 1]);
    unbuilt.delete(k);
    const how = mode === "sum" ? `${w.val[2 * k]} + ${w.val[2 * k + 1]}` : `${mode}(${w.val[2 * k]}, ${w.val[2 * k + 1]})`;
    frames.push(frame(w, `Node ${rangeText(l, r)} = ${how} = ${w.val[k]}.`, { swap: [k], compare: [2 * k, 2 * k + 1], done: built.filter((b) => b !== 2 * k && b !== 2 * k + 1) }, { line: 5, range: [l, r] }, unbuilt));
    built.push(k);
  };
  go(1, 0, n - 1);
  frames.push(frame(w, `Built: ${2 * n - 1} nodes, and the root holds the ${modeWord(mode)} of the whole array, ${w.val[1]}.`, {}));
  return { frames, state: finish(w) };
}

function queryFrames(s: State, ql: number, qr: number): { frames: VizFrame[]; state: State; answer: number } {
  const w = work(s);
  const frames: VizFrame[] = [];
  const taken: number[] = [];
  const skipped: number[] = [];
  let acc = identity(w.mode);
  const vars = () => ({ range: `[${ql}, ${qr}]`, [w.mode]: fmt(acc) });
  frames.push(frame(w, `Find the ${modeWord(w.mode)} of a[${ql}..${qr}] from the root down, using whole nodes wherever they fit.`, {}, { line: 1, range: [ql, qr], vars: vars() }));
  const go = (k: number, l: number, r: number) => {
    if (qr < l || r < ql) {
      skipped.push(k);
      frames.push(frame(w, `${rangeText(l, r)} is outside [${ql}, ${qr}]: skip it.`, { found: taken.slice(), done: skipped.slice() }, { line: 2, range: [ql, qr], vars: vars() }));
      return;
    }
    if (ql <= l && r <= qr) {
      const before = acc;
      acc = combine(w.mode, acc, w.val[k]);
      taken.push(k);
      frames.push(
        frame(w, `${rangeText(l, r)} lies inside the query: use its ${w.val[k]} whole${w.mode === "sum" ? ` (${fmt(before)} + ${w.val[k]} = ${acc})` : `, so far ${fmt(acc)}`}. No need to go deeper.`, { found: taken.slice(), done: skipped.slice() }, { line: 3, range: [ql, qr], vars: vars() }),
      );
      return;
    }
    frames.push(frame(w, `${rangeText(l, r)} is only partly inside [${ql}, ${qr}]: look at both children.`, { compare: [k], found: taken.slice(), done: skipped.slice() }, { line: w.tag[k] ? 4 : 5, range: [ql, qr], vars: vars() }));
    pushFrame(frames, w, k, l, r, 4, { found: taken.slice(), done: skipped.slice() }, { range: [ql, qr] });
    go(2 * k, l, mid(l, r));
    go(2 * k + 1, mid(l, r) + 1, r);
  };
  go(1, 0, w.n - 1);
  frames.push(frame(w, `The ${modeWord(w.mode)} of [${ql}, ${qr}] is ${acc}, from ${taken.length} node${taken.length === 1 ? "" : "s"}${taken.length < qr - ql + 1 ? ` instead of ${qr - ql + 1} elements` : ""}.`, { found: taken.slice() }, { range: [ql, qr], vars: vars() }));
  return { frames, state: finish(w), answer: acc };
}

function updateFrames(s: State, i: number, v: number): { frames: VizFrame[]; state: State } {
  const w = work(s);
  const frames: VizFrame[] = [];
  const path: number[] = [];
  const pushed: string[] = []; // off-path children that took a pushed tag
  let touched = 1;
  frames.push(frame(w, `Set a[${i}] = ${v}: walk down to leaf ${i}, then fix every node on the way back up.`, {}, { line: 1, roles: { compare: [i] } }));
  const go = (k: number, l: number, r: number) => {
    if (l === r) {
      w.val[k] = v;
      w.values[i] = v;
      frames.push(frame(w, `Leaf ${i} is now ${v}.`, { swap: [k], done: path.slice() }, { line: 2, roles: { swap: [i] } }));
      return;
    }
    if (w.tag[k]) pushed.push(i <= mid(l, r) ? rangeText(mid(l, r) + 1, r) : rangeText(l, mid(l, r)));
    pushFrame(frames, w, k, l, r, 3, { done: path.slice() });
    frames.push(frame(w, `${i} is in ${rangeText(l, r)}, so it is in the ${i <= mid(l, r) ? "left" : "right"} half: go ${i <= mid(l, r) ? "left" : "right"}.`, { compare: [k], done: path.slice() }, { line: 4, roles: { compare: [i] } }));
    path.push(k);
    touched++;
    if (i <= mid(l, r)) go(2 * k, l, mid(l, r));
    else go(2 * k + 1, mid(l, r) + 1, r);
    path.pop();
    const before = w.val[k];
    w.val[k] = combine(w.mode, w.val[2 * k], w.val[2 * k + 1]);
    frames.push(frame(w, `Recompute ${rangeText(l, r)} from its children: ${before === w.val[k] ? `still ${w.val[k]}` : `${before} becomes ${w.val[k]}`}.`, { swap: [k], compare: [2 * k, 2 * k + 1], done: path.slice() }, { line: 5 }));
  };
  go(1, 0, w.n - 1);
  frames.push(frame(w, `Done: ${touched === 1 ? "the one node" : `the ${touched} nodes`} on the path from leaf ${i} to the root ${touched === 1 ? "was" : "were"} updated.${pushed.length ? ` Off the path, only node${pushed.length === 1 ? "" : "s"} ${pushed.join(", ")} changed, by taking a tag pushed down.` : " No other node changed."}`, {}, { roles: { swap: [i] } }));
  return { frames, state: finish(w) };
}

function addFrames(s: State, ql: number, qr: number, d: number): { frames: VizFrame[]; state: State; waiting: number } {
  const w = work(s);
  const frames: VizFrame[] = [];
  const done: number[] = [];
  let visited = 0;
  const each = w.mode === "sum" ? " for each of its elements" : "";
  frames.push(frame(w, `Add ${d} to a[${ql}..${qr}]. Nodes inside the range take it now and leave a tag for their children.`, {}, { line: 1, range: [ql, qr] }));
  const go = (k: number, l: number, r: number) => {
    visited++;
    if (qr < l || r < ql) {
      done.push(k);
      frames.push(frame(w, `${rangeText(l, r)} is outside the range: nothing changes there.`, { done: done.slice() }, { line: 2, range: [ql, qr] }));
      return;
    }
    if (ql <= l && r <= qr) {
      const before = w.val[k];
      w.val[k] += w.mode === "sum" ? d * (r - l + 1) : d;
      if (l !== r) w.tag[k] += d;
      done.push(k);
      frames.push(
        frame(
          w,
          l === r ? `Leaf ${l} is inside: ${before} becomes ${w.val[k]}. A leaf has no children, so no tag.` : `${rangeText(l, r)} is inside: ${before} becomes ${w.val[k]} (${signed(d)}${each}). Its children wait: the tag remembers ${signed(d)} for them.`,
          { swap: [k], done: done.filter((x) => x !== k) },
          { line: l === r ? 4 : 5, range: [ql, qr] },
        ),
      );
      return;
    }
    frames.push(frame(w, `${rangeText(l, r)} is only partly inside: work on both children, then recompute it.`, { compare: [k], done: done.slice() }, { line: w.tag[k] ? 6 : 7, range: [ql, qr] }));
    pushFrame(frames, w, k, l, r, 6, { done: done.slice() }, { range: [ql, qr] });
    go(2 * k, l, mid(l, r));
    go(2 * k + 1, mid(l, r) + 1, r);
    const before = w.val[k];
    w.val[k] = combine(w.mode, w.val[2 * k], w.val[2 * k + 1]);
    frames.push(frame(w, `Recompute ${rangeText(l, r)}: ${before === w.val[k] ? `still ${w.val[k]}` : `${before} becomes ${w.val[k]}`}.`, { swap: [k], compare: [2 * k, 2 * k + 1], done: done.slice() }, { line: 8, range: [ql, qr] }));
  };
  go(1, 0, w.n - 1);
  for (let x = ql; x <= qr; x++) w.values[x] += d;
  const waiting = w.tag.filter((x) => x !== 0).length;
  const places = qr - ql + 1;
  const total = nodeRanges(w.n).length;
  frames.push(
    frame(w, `The array changed in ${places} place${places === 1 ? "" : "s"}, visiting ${visited} of the tree's ${total} node${total === 1 ? "" : "s"}. ${waiting ? `${waiting} tag${waiting === 1 ? " waits" : "s wait"} in the tree to be pushed later` : "No tags are waiting"}.`, {}, { range: [ql, qr], roles: { swap: Array.from({ length: places }, (_, x) => ql + x) } }),
  );
  return { frames, state: finish(w), waiting };
}

// ── params ──

const indexOptions = (s: State): VizOption[] => s.values.map((_, i) => ({ value: String(i), label: String(i) }));
const MODES: VizOption[] = [
  { value: "sum", label: "Sum" },
  { value: "min", label: "Min" },
  { value: "max", label: "Max" },
];

const view = (s: State): VizFrame =>
  frame(work(s), `${s.values.length} values in ${modeWord(s.mode)} mode. Each node holds the ${modeWord(s.mode)} of the range written under it${s.tag.some(Boolean) ? "; +d means a change still waiting for its children" : ""}.`, {});

// ── practice helpers ──

function practiceTree(rng: Rng, n: number, mode: Mode) {
  const values = Array.from({ length: n }, () => rng.int(1, 9));
  return { values, state: buildTree(values, mode) };
}
function practiceRange(rng: Rng, n: number, minLen: number): [number, number] {
  for (let k = 0; k < 20; k++) {
    const l = rng.int(0, n - 1);
    const r = rng.int(l, n - 1);
    if (r - l + 1 >= minLen && !(l === 0 && r === n - 1)) return [l, r];
  }
  return [1, Math.min(n - 1, minLen)];
}

export default defineSim<State, number[]>({
  slug: "segment-tree",
  title: "Segment tree",
  category: "ranges",
  summary: "Range sum, min or max in O(log n), with point updates and lazy range adds.",
  intro:
    "Each node holds the sum (or min, or max) of the range written under it, so the root covers the whole array and the leaves are single elements. A query takes **whole nodes** that fit inside the range (filled green) and skips nodes outside it, so it touches O(log n) nodes.\n\n**Range add** is lazy: a node inside the range changes at once and keeps a pending **+d** (shown after its range) for its children, pushed down only when a later op needs to look inside. Use Build to switch between sum, min and max.",
  kind: "structure",
  keywords: ["segment tree", "range query", "range sum", "range minimum", "lazy propagation", "rmq"],
  complexity: [
    { label: "Build", value: "O(n)", note: "2n - 1 nodes, each combined once." },
    { label: "Query, update, range add", value: "O(log n)", note: "At most about 4 nodes per level are visited." },
    { label: "Space", value: "O(n)", note: "Stored here in an array of 4n slots, node k's children at 2k and 2k + 1." },
  ],
  input: numbersInput({
    label: "Array",
    minLen: 1,
    maxLen: 8,
    min: 0,
    max: 99,
    randomLen: [5, 8],
    default: "5, 8, 6, 3, 2, 7, 2, 6",
    presets: [
      { label: "Eight values", text: "5, 8, 6, 3, 2, 7, 2, 6" },
      { label: "Six (not a power of 2)", text: "4, 1, 7, 3, 9, 2" },
      { label: "Sorted", text: "1, 2, 3, 4, 5, 6, 7, 8" },
      { label: "All equal", text: "5, 5, 5, 5, 5" },
      { label: "One value", text: "42" },
    ],
  }),
  init: (values) => buildTree(values, "sum"),
  view,
  snapshot: (s) => ({ mode: s.mode, values: s.values }),
  ops: [
    {
      id: "query",
      label: "Query",
      params: [
        { id: "l", label: "From", kind: "choice", options: indexOptions, default: (s) => String(Math.min(1, s.values.length - 1)) },
        { id: "r", label: "To", kind: "choice", options: indexOptions, default: (s) => String(Math.max(0, s.values.length - 2)) },
      ],
      run(s, p) {
        const [l, r] = [Number(p.l), Number(p.r)];
        if (l > r) return { frames: [], state: s, error: "Pick From ≤ To." };
        const out = queryFrames(s, l, r);
        return { frames: out.frames, state: out.state, result: `${s.mode} [${l}, ${r}] = ${out.answer}` };
      },
    },
    {
      id: "update",
      label: "Set value",
      params: [
        { id: "i", label: "Index", kind: "choice", options: indexOptions, default: "0" },
        { id: "v", label: "Value", kind: "number", min: 0, max: 99, default: 10 },
      ],
      run(s, p) {
        const [i, v] = [Number(p.i), p.v as number];
        const out = updateFrames(s, i, v);
        return { frames: out.frames, state: out.state, result: `a[${i}] = ${v}` };
      },
    },
    {
      id: "add",
      label: "Range add",
      params: [
        { id: "l", label: "From", kind: "choice", options: indexOptions, default: "0" },
        { id: "r", label: "To", kind: "choice", options: indexOptions, default: (s) => String(Math.min(s.values.length - 1, 4)) },
        { id: "d", label: "Add", kind: "number", min: -9, max: 9, default: 2 },
      ],
      run(s, p) {
        const [l, r, d] = [Number(p.l), Number(p.r), p.d as number];
        if (l > r) return { frames: [], state: s, error: "Pick From ≤ To." };
        if (d === 0) return { frames: [], state: s, error: "Adding 0 changes nothing: pick another amount." };
        if (s.values.slice(l, r + 1).some((x) => Math.abs(x + d) > LIMIT)) return { frames: [], state: s, error: `Keep values between -${LIMIT} and ${LIMIT}.` };
        const out = addFrames(s, l, r, d);
        return { frames: out.frames, state: out.state, result: `${signed(d)} on [${l}, ${r}], ${out.waiting} tag${out.waiting === 1 ? "" : "s"} left` };
      },
    },
    {
      id: "build",
      label: "Build",
      params: [{ id: "mode", label: "Mode", kind: "choice", options: MODES, default: (s) => s.mode }],
      run(s, p) {
        const out = buildFrames(s.values, p.mode as Mode);
        return { frames: out.frames, state: out.state, result: `built (${p.mode})` };
      },
    },
  ],
  code: CODE,
  practice: [
    {
      id: "query-nodes",
      label: "Nodes a query uses",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 8 : difficulty === 2 ? 6 : rng.pick([7, 8]);
        const { values, state } = practiceTree(rng, n, "sum");
        const [l, r] = practiceRange(rng, n, difficulty === 1 ? 2 : 3);
        const nodes = canonical(n, l, r);
        return {
          kind: "number",
          prompt: `A query for [${l}, ${r}] on this tree: how many nodes does it use whole (inside the range, with a parent that isn't)?`,
          answer: nodes.length,
          explanation: `Split [${l}, ${r}] into the largest node ranges that fit: ${nodes.map(([, a, b]) => rangeText(a, b)).join(", ")}. That is ${nodes.length} node${nodes.length === 1 ? "" : "s"}.`,
          frame: { ...view(state), note: `Query [${l}, ${r}].` },
          data: { values, l, r },
        };
      },
    },
    {
      id: "update-path",
      label: "Nodes a point update fixes",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 4 : difficulty === 2 ? 6 : 8;
        const { values, state } = practiceTree(rng, n, "sum");
        const i = rng.int(0, n - 1);
        const path = nodeRanges(n)
          .filter(([, l, r]) => l <= i && i <= r)
          .sort((a, b) => a[2] - a[1] - (b[2] - b[1]))
          .map(([, l, r]) => rangeText(l, r));
        let options = rng.shuffle(path);
        if (options.every((x, k) => x === path[k])) options = [...options.slice(1), options[0]];
        return {
          kind: "order",
          prompt: `You set a[${i}]. Put the nodes whose value changes in the order they are fixed, from the leaf up. Nodes are named by their range.`,
          options,
          answer: path,
          explanation: `Only nodes whose range holds ${i} can change: one per level. The leaf changes first, then each parent is recomputed from its children: ${path.join(" → ")}.`,
          frame: { ...view(state), note: `Set a[${i}].` },
          data: { values, i },
        };
      },
    },
    {
      id: "lazy-tags",
      label: "Tags left by a range add",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 4 : difficulty === 2 ? 6 : 8;
        const { values, state } = practiceTree(rng, n, "sum");
        const [l, r] = practiceRange(rng, n, 2);
        const d = rng.pick([1, 2, 3, -1, -2]);
        const nodes = canonical(n, l, r);
        const tags = nodes.filter(([, a, b]) => a !== b);
        return {
          kind: "number",
          prompt: `On this fresh tree (no tags yet), you add ${d} to [${l}, ${r}]. How many nodes are left holding a pending tag?`,
          answer: tags.length,
          explanation: `The add stops at the nodes that fit inside the range: ${nodes.map(([, a, b]) => rangeText(a, b)).join(", ")}. Each takes ${signed(d)} at once; ${tags.length ? `the ${tags.length} that ${tags.length === 1 ? "is not a leaf keeps" : "are not leaves keep"} a tag for ${tags.length === 1 ? "its" : "their"} children` : "they are all leaves, which never need a tag"}.`,
          frame: { ...view(state), note: `Add ${d} to [${l}, ${r}].` },
          data: { values, l, r },
        };
      },
    },
    {
      id: "query-value",
      label: "Query result",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 5 : 8;
        const mode = difficulty === 1 ? "sum" : rng.pick(["sum", "min", "max"] as Mode[]);
        const { values, state } = practiceTree(rng, n, mode);
        const [l, r] = practiceRange(rng, n, 2);
        const nodes = canonical(n, l, r);
        let answer = identity(mode);
        for (const [k] of nodes) answer = combine(mode, answer, state.val[k]);
        return {
          kind: "number",
          prompt: `In ${mode} mode, what does a query for [${l}, ${r}] return? Use the node values, not the leaves one by one.`,
          answer,
          explanation:
            nodes.length === 1
              ? `[${l}, ${r}] is exactly one node's range, so the query returns that node's value: ${answer}.`
              : `The query takes ${nodes.map(([k, a, b]) => `${rangeText(a, b)} (${state.val[k]})`).join(", ")} and combines them with ${mode}: ${answer}.`,
          frame: { ...view(state), note: `${mode} of [${l}, ${r}]?` },
          data: { values, l, r, mode },
        };
      },
    },
  ],
});
