import type { TreeNode } from "../../../../learn/widgets/iv/model.ts";
import { numbersInput } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizQuestion } from "../../types.ts";

/**
 * Splay tree (bottom-up): a BST that moves every node it touches to the root with rotations, two levels at a time.
 * With x, its parent p and grandparent g:
 *  - zig: p is the root, one rotation at p;
 *  - zig-zig: x and p are both left children (or both right), rotate at g first, then at p;
 *  - zig-zag: one is a left child and the other a right child, rotate at p, then at g.
 *
 * find splays the node holding the key or, when the key is missing, the last node reached. insert splays the new
 * leaf (or the existing key). delete splays x to the root, removes it, then splays the largest key of the left part
 * to the left part's root (it then has no right child) and hangs the right part there. While the two parts are
 * apart the frames draw them side by side as two trees.
 */

export interface SplayNode {
  id: string;
  key: number;
  left: SplayNode | null;
  right: SplayNode | null;
}

export interface SplayState {
  root: SplayNode | null;
  nextId: number;
}

const MAX_KEYS = 31;

const size = (n: SplayNode | null): number => (n ? 1 + size(n.left) + size(n.right) : 0);
const height = (n: SplayNode | null): number => (n ? 1 + Math.max(height(n.left), height(n.right)) : 0);
const clone = (n: SplayNode | null): SplayNode | null => (n ? { ...n, left: clone(n.left), right: clone(n.right) } : null);
const allNodes = (n: SplayNode | null): SplayNode[] => (n ? [n, ...allNodes(n.left), ...allNodes(n.right)] : []);

function preorderKeys(n: SplayNode | null, out: number[] = []): number[] {
  if (n) {
    out.push(n.key);
    preorderKeys(n.left, out);
    preorderKeys(n.right, out);
  }
  return out;
}

function inorderKeys(n: SplayNode | null, out: number[] = []): number[] {
  if (n) {
    inorderKeys(n.left, out);
    out.push(n.key);
    inorderKeys(n.right, out);
  }
  return out;
}

// ── frames ──

type Marks = { done?: string[]; compare?: string[]; found?: string[]; removed?: string[]; swap?: string[]; pivot?: string[]; sorted?: string[] };

function treeNodes(roots: (SplayNode | null)[]): TreeNode[] {
  const out: TreeNode[] = [];
  const walk = (n: SplayNode | null, parent?: string, side?: "L" | "R") => {
    if (!n) return;
    out.push({ id: n.id, label: String(n.key), ...(parent ? { parent, side } : {}) });
    walk(n.left, n.id, "L");
    walk(n.right, n.id, "R");
  };
  for (const r of roots) walk(r);
  return out;
}

/** Work in progress: the tree, and during a delete the detached right part drawn beside it. */
type Rec = { frames: VizFrame[] | null; root: SplayNode | null; aside: SplayNode | null };

function frameOf(roots: (SplayNode | null)[], note: string, marks: Marks = {}, line?: number): VizFrame {
  const { done, ...roles } = marks;
  return { tree: { nodes: treeNodes(roots), done, roles }, note, ...(line !== undefined ? { line } : {}) };
}

const emit = (w: Rec, note: string, marks: Marks = {}, line?: number) => {
  if (w.frames) w.frames.push(frameOf([w.root, w.aside], note, marks, line));
};

/** Rotate x up over its parent p; returns x. */
function rotateUp(x: SplayNode, p: SplayNode): SplayNode {
  if (p.left === x) {
    p.left = x.right;
    x.right = p;
  } else {
    p.right = x.left;
    x.left = p;
  }
  return x;
}

function attach(w: Rec, parent: SplayNode | undefined, old: SplayNode, neu: SplayNode) {
  if (!parent) w.root = neu;
  else if (parent.left === old) parent.left = neu;
  else parent.right = neu;
}

/** Line numbers of a listing's splay block: the loop, zig, "same side" test, zig-zig and zig-zag. */
type SplayLines = { loop: number; zig: number; same: number; zigzig: number; zigzag: number };

/** Splay the last node of `path` (root first) to the top of w.root's tree. Returns the step names. */
function splay(w: Rec, path: SplayNode[], L: SplayLines): string[] {
  const steps: string[] = [];
  const p0 = path.slice();
  const x = p0[p0.length - 1];
  if (p0.length === 1) {
    emit(w, `${x.key} is already at the root, so there is nothing to splay.`, { found: [x.id] }, L.loop);
    return steps;
  }
  emit(w, `Splay ${x.key}: rotate it up two levels at a time until it is the root. It is ${p0.length - 1} level${p0.length === 2 ? "" : "s"} down now.`, { pivot: [x.id] }, L.loop);
  while (p0.length > 1) {
    const p = p0[p0.length - 2];
    const g = p0[p0.length - 3];
    const gg = p0[p0.length - 4];
    const xSide = p.left === x ? "left" : "right";
    if (!g) {
      steps.push("zig");
      emit(w, `zig: ${x.key}'s parent ${p.key} is the root, so one rotation at ${p.key} lifts ${x.key} to the top.`, { pivot: [x.id], compare: [p.id] }, L.zig);
      attach(w, undefined, p, rotateUp(x, p));
      emit(w, `${x.key} is the root and ${p.key} is now its ${xSide === "left" ? "right" : "left"} child.`, { swap: [x.id, p.id] }, L.zig);
      p0.splice(p0.length - 2, 2, x);
      continue;
    }
    const pSide = g.left === p ? "left" : "right";
    if (xSide === pSide) {
      steps.push("zig-zig");
      emit(w, `zig-zig: ${x.key} is a ${xSide} child and so is its parent ${p.key}, so rotate at the grandparent ${g.key} first, then at ${p.key}.`, { pivot: [x.id], compare: [p.id, g.id] }, L.same);
      attach(w, gg, g, rotateUp(p, g));
      emit(w, `First rotation, at ${g.key}: ${p.key} moves up and ${g.key} goes down beside ${x.key}.`, { pivot: [x.id], swap: [p.id, g.id] }, L.zigzig);
      attach(w, gg, p, rotateUp(x, p));
      emit(w, `Second rotation, at ${p.key}: ${x.key} moves up. ${x.key} has climbed two levels.`, { swap: [x.id, p.id] }, L.zigzig);
    } else {
      steps.push("zig-zag");
      emit(w, `zig-zag: ${x.key} is a ${xSide} child but its parent ${p.key} is a ${pSide} child, so rotate at ${p.key} first, then at ${g.key}.`, { pivot: [x.id], compare: [p.id, g.id] }, L.same);
      attach(w, g, p, rotateUp(x, p));
      emit(w, `First rotation, at ${p.key}: ${x.key} moves up between ${g.key} and ${p.key}.`, { swap: [x.id, p.id] }, L.zigzag);
      attach(w, gg, g, rotateUp(x, g));
      emit(w, `Second rotation, at ${g.key}: ${x.key} moves up with ${Math.min(p.key, g.key)} on its left and ${Math.max(p.key, g.key)} on its right.`, { swap: [x.id, g.id] }, L.zigzag);
    }
    p0.splice(p0.length - 3, 3, x);
  }
  return steps;
}

/** Frames walking down from w.root towards `key`; returns the nodes passed and the hit. */
function descend(w: Rec, key: number, line: number) {
  const path: SplayNode[] = [];
  let n = w.root;
  while (n) {
    if (n.key === key) return { path, hit: n };
    const left = key < n.key;
    emit(w, left ? `${key} < ${n.key}, so go left.` : `${key} > ${n.key}, so go right.`, { done: path.map((p) => p.id), compare: [n.id] }, line);
    path.push(n);
    n = left ? n.left : n.right;
  }
  return { path, hit: null as SplayNode | null };
}

const stepsText = (steps: string[]) => (steps.length ? steps.join(", ") : "no steps");

const FIND_LINES: SplayLines = { loop: 3, zig: 4, same: 5, zigzig: 6, zigzag: 7 };
const INSERT_LINES: SplayLines = { loop: 3, zig: 4, same: 5, zigzig: 6, zigzag: 7 };
const DELETE_LINES: SplayLines = { loop: 2, zig: 2, same: 2, zigzig: 2, zigzag: 2 };
const JOIN_LINES: SplayLines = { loop: 6, zig: 6, same: 6, zigzig: 6, zigzag: 6 };

function findSplay(s: SplayState, x: number, record: boolean) {
  const w: Rec = { frames: record ? [] : null, root: clone(s.root), aside: null };
  const { path, hit } = descend(w, x, 1);
  const target = hit ?? path[path.length - 1];
  emit(w, hit ? `Found ${x}. Now splay it to the root, so the next access to it (or a key near it) is fast.` : `${x} is not in the tree. The search ended at ${target.key}, so splay ${target.key} instead.`, { done: path.map((p) => p.id), [hit ? "found" : "pivot"]: [target.id] }, 2);
  const steps = splay(w, hit ? [...path, hit] : path, FIND_LINES);
  emit(w, hit ? `${x} is at the root after ${steps.length} step${steps.length === 1 ? "" : "s"}${steps.length ? ` (${steps.join(", ")})` : ""}.` : `Not found. ${target.key}, the last node reached, is now the root.`, { [hit ? "found" : "sorted"]: [target.id] }, 8);
  const state = { root: w.root, nextId: s.nextId };
  return { frames: w.frames ?? [], state, result: hit ? `found (${stepsText(steps)})` : `not found, splayed ${target.key} (${stepsText(steps)})` };
}

function insertSplay(s: SplayState, x: number, record: boolean) {
  const w: Rec = { frames: record ? [] : null, root: clone(s.root), aside: null };
  const { path, hit } = descend(w, x, 1);
  if (hit) {
    emit(w, `${x} is already in the tree, so nothing is added, but it was accessed, so it is splayed.`, { done: path.map((p) => p.id), found: [hit.id] }, 1);
    const steps = splay(w, [...path, hit], INSERT_LINES);
    return { frames: w.frames ?? [], state: { root: w.root, nextId: s.nextId }, result: `already there (${stepsText(steps)})` };
  }
  const leaf: SplayNode = { id: `n${s.nextId}`, key: x, left: null, right: null };
  const parent = path[path.length - 1];
  if (!parent) {
    w.root = leaf;
    emit(w, `The tree was empty, so ${x} becomes the root.`, { swap: [leaf.id] }, 2);
    return { frames: w.frames ?? [], state: { root: w.root, nextId: s.nextId + 1 }, result: "inserted (no steps)" };
  }
  if (x < parent.key) parent.left = leaf;
  else parent.right = leaf;
  emit(w, `Attach ${x} as ${parent.key}'s ${x < parent.key ? "left" : "right"} child, as in a plain BST.`, { done: path.map((p) => p.id), swap: [leaf.id] }, 2);
  const steps = splay(w, [...path, leaf], INSERT_LINES);
  emit(w, `Inserted ${x}, and it is now the root (${stepsText(steps)}).`, { found: [leaf.id] });
  return { frames: w.frames ?? [], state: { root: w.root, nextId: s.nextId + 1 }, result: `inserted (${stepsText(steps)})` };
}

function deleteSplay(s: SplayState, x: number, record: boolean) {
  const w: Rec = { frames: record ? [] : null, root: clone(s.root), aside: null };
  const { path, hit } = descend(w, x, 1);
  const target = hit ?? path[path.length - 1];
  emit(w, hit ? `Found ${x}. Splay it to the root first, so removing it only splits the tree in two.` : `${x} is not in the tree. Splay ${target.key}, the last node reached, and stop.`, { done: path.map((p) => p.id), [hit ? "removed" : "pivot"]: [target.id] }, 1);
  const steps = splay(w, hit ? [...path, hit] : path, DELETE_LINES);
  if (!hit) {
    emit(w, `Nothing to delete: ${target.key} is now the root.`, { sorted: [target.id] }, 3);
    return { frames: w.frames ?? [], state: { root: w.root, nextId: s.nextId }, result: `not found, splayed ${target.key} (${stepsText(steps)})` };
  }
  const root = w.root!;
  emit(w, `${x} is the root. Remove it: its left part holds the smaller keys, its right part the larger ones.`, { removed: [root.id] }, 4);
  const left = root.left;
  const right = root.right;
  if (!left) {
    w.root = right;
    emit(w, right ? `There is no left part, so the right part, rooted at ${right.key}, is the whole tree.` : `${x} was the only key: the tree is now empty.`, right ? { swap: [right.id] } : {}, 5);
    return { frames: w.frames ?? [], state: { root: w.root, nextId: s.nextId }, result: `deleted (${stepsText(steps)}; no left part)` };
  }
  w.root = left;
  w.aside = right;
  const walk: SplayNode[] = [];
  for (let n: SplayNode | null = left; n; n = n.right) walk.push(n);
  const max = walk[walk.length - 1];
  emit(w, `Two parts now. The largest key on the left, ${max.key} (go right as far as possible), is smaller than everything on the right, so it can join them.`, { compare: walk.slice(0, -1).map((n) => n.id), pivot: [max.id] }, 6);
  const join = splay(w, walk, JOIN_LINES);
  const top = w.root!;
  emit(w, `${top.key} tops the left part and has no right child, because nothing on the left is larger.`, { pivot: [top.id] }, 7);
  top.right = right;
  w.aside = null;
  emit(w, right ? `Hang the right part (from ${right.key}) as ${top.key}'s right child. Deleted ${x}.` : `There is no right part. Deleted ${x}; ${top.key} is the root.`, { swap: [top.id, ...(right ? [right.id] : [])] }, 7);
  return { frames: w.frames ?? [], state: { root: w.root, nextId: s.nextId }, result: `deleted (${stepsText(steps)}; join ${stepsText(join)})` };
}

export function buildSplay(keys: number[]): SplayState {
  return keys.reduce((s, k) => insertSplay(s, k, false).state, { root: null, nextId: 1 } as SplayState);
}

const SPLAY_BLOCK = [
  "while x is not the root:",
  "  if x's parent is the root: rotate at the parent (zig)",
  "  else if x and its parent are both left or both right:",
  "    rotate at the grandparent, then the parent (zig-zig)",
  "  else: rotate at the parent, then the grandparent (zig-zag)",
];

const CODE = {
  find: ["walk down as in a BST; remember the last node seen", "x = the node with the key, or the last node seen", ...SPLAY_BLOCK, "found if the root's key is the key"],
  insert: ["walk down as in a BST; stop at x if it is there", "otherwise attach x as a new leaf", ...SPLAY_BLOCK],
  delete: [
    "walk down as in a BST to x (or the last node seen)",
    "splay that node to the root (zig, zig-zig, zig-zag)",
    "if the root's key is not x: stop, x is missing",
    "remove the root: L = its left part, R = its right",
    "if L is empty: R is the whole tree",
    "else: splay the largest key in L to the top of L",
    "  it has no right child now: hang R there",
  ],
};

const view = (s: SplayState): VizFrame => {
  const n = size(s.root);
  return frameOf([s.root], n ? `${n} key${n === 1 ? "" : "s"}, ${height(s.root)} level${height(s.root) === 1 ? "" : "s"}. The root, ${s.root!.key}, is the key used most recently.` : "The tree is empty. Insert a key to start.");
};

// ── practice helpers: trees from plain BST inserts (any BST shape is a valid splay tree) ──

function bstFrom(keys: number[]): SplayState {
  let nextId = 1;
  const ins = (n: SplayNode | null, k: number): SplayNode => {
    if (!n) return { id: `n${nextId++}`, key: k, left: null, right: null };
    return k < n.key ? { ...n, left: ins(n.left, k) } : { ...n, right: ins(n.right, k) };
  };
  let root: SplayNode | null = null;
  for (const k of keys) root = ins(root, k);
  return { root, nextId };
}

function pathTo(root: SplayNode | null, x: number): SplayNode[] {
  const out: SplayNode[] = [];
  for (let n = root; n; n = x < n.key ? n.left : n.right) {
    out.push(n);
    if (n.key === x) break;
  }
  return out;
}

/** A random BST and a key in it at a depth from `lo` to `hi` (root depth 0). */
function treeWithDepth(rng: Rng, n: number, lo: number, hi: number) {
  for (let tries = 0; tries < 60; tries++) {
    const keys = rng.distinct(n, 1, 60);
    const s = bstFrom(keys);
    const ok = allNodes(s.root).filter((m) => {
      const d = pathTo(s.root, m.key).length - 1;
      return d >= lo && d <= hi;
    });
    if (ok.length) return { keys, x: rng.pick(ok).key };
  }
  return { keys: [40, 20, 60, 10, 30, 25], x: 25 };
}

const STEP_OPTIONS = ["zig", "zig-zig", "zig-zag"];

export default defineSim<SplayState, number[]>({
  slug: "splay-tree",
  title: "Splay tree",
  category: "trees",
  summary: "A BST that rotates each accessed key to the root with zig, zig-zig and zig-zag steps.",
  intro:
    "A splay tree is a BST with no balance rule. Instead, every find, insert and delete **splays** the node it touched up to the root, so keys used often stay near the top. A long path gets roughly halved each time it is splayed, which makes any sequence of m operations O(m log n) in total.\n\nEach step lifts the node two levels: **zig** when its parent is the root, **zig-zig** when node and parent lean the same way (rotate the grandparent first), and **zig-zag** when they bend (rotate the parent first). The dark node is the one being splayed.",
  kind: "structure",
  keywords: ["splay", "self-adjusting", "zig", "zig-zig", "zig-zag", "amortized", "rotation"],
  complexity: [
    { label: "Find, insert, delete", value: "O(log n) amortized", note: "Over any sequence of operations." },
    { label: "One operation", value: "O(n) worst case", note: "A single access can walk a long path, but it then shortens it." },
    { label: "Recent keys", value: "near the root", note: "Accessing the same key again is O(1)." },
    { label: "Space", value: "O(n)", note: "No balance or height field per node." },
  ],
  input: numbersInput({
    label: "Keys to insert",
    minLen: 0,
    maxLen: 15,
    min: 0,
    max: 99,
    distinct: true,
    randomLen: [5, 10],
    default: "50, 30, 70, 20, 40, 60, 80, 35",
    presets: [
      { label: "Mixed", text: "50, 30, 70, 20, 40, 60, 80, 35" },
      { label: "Sorted inserts (a long path)", text: "10, 20, 30, 40, 50, 60, 70" },
      { label: "Reverse sorted", text: "70, 60, 50, 40, 30, 20, 10" },
      { label: "One key", text: "42" },
      { label: "Empty tree", text: "" },
    ],
  }),
  init: (keys) => buildSplay(keys),
  view,
  snapshot: (s) => preorderKeys(s.root),
  ops: [
    {
      id: "find",
      label: "Find",
      params: [{ id: "x", label: "Key", kind: "number", min: 0, max: 99, default: (s) => inorderKeys(s.root)[0] ?? 10 }],
      enabled: (s) => s.root !== null,
      run: (s, p) => findSplay(s, p.x as number, true),
    },
    {
      id: "insert",
      label: "Insert",
      params: [{ id: "x", label: "Key", kind: "number", min: 0, max: 99, default: 45 }],
      run(s, p) {
        const x = p.x as number;
        if (size(s.root) >= MAX_KEYS && !inorderKeys(s.root).includes(x)) return { frames: [], state: s, error: `The tree is full (${MAX_KEYS} keys). Delete one first.` };
        return insertSplay(s, x, true);
      },
    },
    {
      id: "delete",
      label: "Delete",
      params: [{ id: "x", label: "Key", kind: "number", min: 0, max: 99, default: (s) => s.root?.key ?? 50 }],
      enabled: (s) => s.root !== null,
      run: (s, p) => deleteSplay(s, p.x as number, true),
    },
  ],
  code: CODE,
  practice: [
    {
      id: "first-step",
      label: "Which splay step comes first",
      generate(rng, difficulty): VizQuestion {
        const [lo, hi] = difficulty === 1 ? [1, 2] : difficulty === 2 ? [2, 3] : [2, 5];
        const { keys, x } = treeWithDepth(rng, difficulty === 1 ? 6 : difficulty === 2 ? 8 : 11, lo, hi);
        const s = bstFrom(keys);
        const path = pathTo(s.root, x);
        const node = path[path.length - 1];
        const p = path[path.length - 2];
        const g = path[path.length - 3];
        let answer = 0;
        let why = `${x}'s parent ${p.key} is the root, so a single rotation (zig) brings ${x} up.`;
        if (g) {
          const xs = p.left === node ? "left" : "right";
          const ps = g.left === p ? "left" : "right";
          answer = xs === ps ? 1 : 2;
          why = xs === ps ? `${x} is a ${xs} child and its parent ${p.key} is a ${ps} child too: same direction, so zig-zig (rotate at ${g.key} first).` : `${x} is a ${xs} child but its parent ${p.key} is a ${ps} child: a bend, so zig-zag (rotate at ${p.key} first).`;
        }
        return {
          kind: "choice",
          prompt: `You find **${x}** in this splay tree. Which step does splaying start with?`,
          options: STEP_OPTIONS,
          answer,
          explanation: `Splaying works from ${x} upwards. ${why}`,
          frame: view(s),
          data: { keys, x },
        };
      },
    },
    {
      id: "missing-root",
      label: "Root after a failed find",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 5 : difficulty === 2 ? 8 : 11;
        let keys = rng.distinct(n, 1, 60);
        let x = 0;
        for (let tries = 0; tries < 40; tries++) {
          const s = bstFrom(keys);
          const missing = Array.from({ length: 62 }, (_, i) => i).filter((k) => !keys.includes(k) && pathTo(s.root, k).length >= (difficulty === 1 ? 2 : 3));
          if (missing.length) {
            x = rng.pick(missing);
            break;
          }
          keys = rng.distinct(n, 1, 60);
        }
        const s = bstFrom(keys);
        const path = pathTo(s.root, x);
        const last = path[path.length - 1];
        return {
          kind: "pick",
          prompt: `You call find(**${x}**) on this splay tree, and ${x} is not there. Which node ends up at the root? Tap it.`,
          answer: last.id,
          explanation: `The search compares ${x} with ${path.map((m) => m.key).join(", ")} and then falls off at ${last.key}. A failed find splays the last node it reached, so ${last.key} becomes the root.`,
          frame: view(s),
          data: { keys, x },
        };
      },
    },
    {
      id: "preorder-after",
      label: "Tree after splaying",
      generate(rng, difficulty): VizQuestion {
        const [lo, hi] = difficulty === 1 ? [1, 2] : difficulty === 2 ? [2, 3] : [3, 4];
        const { keys, x } = treeWithDepth(rng, difficulty === 1 ? 5 : difficulty === 2 ? 7 : 9, lo, hi);
        const s = bstFrom(keys);
        const out = findSplay(s, x, false);
        const pre = preorderKeys(out.state.root).join(" ");
        return {
          kind: "text",
          prompt: `You find **${x}** in this splay tree. Type the tree's **pre-order** after ${x} has been splayed to the root, keys separated by spaces.`,
          answer: [pre],
          explanation: `Splaying ${x} takes ${out.result.match(/\((.*)\)/)![1]}. ${x} ends at the root, so the pre-order starts with it: ${pre}.`,
          frame: view(s),
          data: { keys, x },
        };
      },
    },
  ],
});
