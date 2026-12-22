import type { TreeNode } from "../../../../learn/widgets/iv/model.ts";
import { numbersInput } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizQuestion } from "../../types.ts";

/**
 * AVL tree: a BST that keeps every node's balance (left height minus right height) within -1..+1. After an insert
 * or delete it walks back up the changed path and fixes the lowest node that is off by 2 with one of four rotation
 * cases: LL (one right rotation), RR (one left rotation), LR (left at the child, then right) and RL (the mirror).
 * When the child is level (balance 0, which only happens on delete) the single rotation is used.
 *
 * Delete with two children copies in the in-order successor and removes the successor's node instead, then
 * rebalances from the successor's old parent all the way to the root (a delete can need several rotations).
 *
 * Ops work on a private deep copy of the tree, so frames can be drawn from it step by step and the state passed in
 * is never touched. Heights are recomputed from the shape for every frame, so the badges can never lie.
 */

// ── the state ──

export interface AvlNode {
  id: string;
  key: number;
  left: AvlNode | null;
  right: AvlNode | null;
}

export interface AvlState {
  root: AvlNode | null;
  /** The next node id to hand out ("n" + nextId). */
  nextId: number;
}

/** Most keys the tree takes: an AVL tree of 31 keys is at most 6 levels, which still fits a phone. */
const MAX_KEYS = 31;

type Case = "LL" | "LR" | "RR" | "RL";

const size = (n: AvlNode | null): number => (n ? 1 + size(n.left) + size(n.right) : 0);
const height = (n: AvlNode | null): number => (n ? 1 + Math.max(height(n.left), height(n.right)) : 0);
const balance = (n: AvlNode): number => height(n.left) - height(n.right);
const signed = (b: number) => (b > 0 ? `+${b}` : String(b));
const clone = (n: AvlNode | null): AvlNode | null => (n ? { ...n, left: clone(n.left), right: clone(n.right) } : null);

function inorderKeys(n: AvlNode | null, out: number[] = []): number[] {
  if (n) {
    inorderKeys(n.left, out);
    out.push(n.key);
    inorderKeys(n.right, out);
  }
  return out;
}

function preorderKeys(n: AvlNode | null, out: number[] = []): number[] {
  if (n) {
    out.push(n.key);
    preorderKeys(n.left, out);
    preorderKeys(n.right, out);
  }
  return out;
}

const allNodes = (n: AvlNode | null): AvlNode[] => (n ? [n, ...allNodes(n.left), ...allNodes(n.right)] : []);

// ── frames ──

type Marks = { done?: string[]; compare?: string[]; found?: string[]; removed?: string[]; swap?: string[]; pivot?: string[]; sorted?: string[] };

function treeNodes(root: AvlNode | null): TreeNode[] {
  const out: TreeNode[] = [];
  const walk = (n: AvlNode | null, parent?: string, side?: "L" | "R") => {
    if (!n) return;
    out.push({ id: n.id, label: String(n.key), ...(parent ? { parent, side } : {}) });
    walk(n.left, n.id, "L");
    walk(n.right, n.id, "R");
  };
  walk(root);
  return out;
}

/** "h3 +1": the node's height and balance factor. */
function badges(root: AvlNode | null): Record<string, string> {
  const out: Record<string, string> = {};
  for (const n of allNodes(root)) out[n.id] = `h${height(n)} ${signed(balance(n))}`;
  return out;
}

function treeFrame(root: AvlNode | null, note: string, marks: Marks = {}, line?: number, showBadges = true): VizFrame {
  const { done, ...roles } = marks;
  const ids = new Set(allNodes(root).map((n) => n.id));
  const keep = (list?: string[]) => list?.filter((id) => ids.has(id));
  const cleanRoles = Object.fromEntries(Object.entries(roles).map(([k, v]) => [k, keep(v)]));
  return {
    tree: { nodes: treeNodes(root), done: keep(done), roles: cleanRoles, ...(showBadges ? { badges: badges(root) } : {}) },
    note,
    ...(line !== undefined ? { line } : {}),
  };
}

/** Collects frames; a no-op recorder is used when only the resulting tree matters (init, practice). */
type Rec = { frames: VizFrame[] | null; root: AvlNode | null };
const emit = (w: Rec, note: string, marks: Marks = {}, line?: number) => {
  if (w.frames) w.frames.push(treeFrame(w.root, note, marks, line));
};

/** Put `neu` where `old` hangs (under `parent`, or as the root). */
function setChild(w: Rec, parent: AvlNode | null, old: AvlNode, neu: AvlNode | null) {
  if (!parent) w.root = neu;
  else if (parent.left === old) parent.left = neu;
  else parent.right = neu;
}

function rotateRight(z: AvlNode): AvlNode {
  const y = z.left!;
  z.left = y.right;
  y.right = z;
  return y;
}

function rotateLeft(z: AvlNode): AvlNode {
  const y = z.right!;
  z.right = y.left;
  y.left = z;
  return y;
}

/** Line numbers of the rebalancing part of a listing. */
type FixLines = { bal: number; left2: number; lr: number; rotR: number; right2: number; rl: number; rotL: number };

/** One single rotation at z, over three frames: which way, what moves, the result. Returns the subtree's new root. */
function animateRotation(w: Rec, parent: AvlNode | null, z: AvlNode, dir: "right" | "left", line: number, step: string): AvlNode {
  const y = (dir === "right" ? z.left : z.right)!;
  const inner = dir === "right" ? y.right : y.left;
  const zSide = dir === "right" ? "right" : "left";
  const innerSide = dir === "right" ? "left" : "right";
  emit(
    w,
    `${step ? `${step}, a ${dir}` : dir === "right" ? "Right" : "Left"} rotation at ${z.key}: ${y.key} moves up and ${z.key} becomes its ${zSide} child.${inner ? ` ${y.key}'s ${dir === "right" ? "right" : "left"} subtree (${inner.key}) moves across to be ${z.key}'s ${innerSide}.` : ""}`,
    { pivot: [z.id], compare: [y.id] },
    line,
  );
  const top = dir === "right" ? rotateRight(z) : rotateLeft(z);
  setChild(w, parent, z, top);
  emit(w, `${top.key} is now the root of this subtree, with ${z.key} as its ${zSide} child. The in-order of the keys has not changed.`, { swap: [top.id, z.id, ...(inner ? [inner.id] : [])] }, line);
  return top;
}

/**
 * Walk back up `path` (root first) from its last node, fixing every node whose balance is off by 2. Rotations found
 * are pushed to `cases`. On insert one rotation is enough; on delete the walk always continues to the root.
 */
function rebalance(w: Rec, path: AvlNode[], L: FixLines, cases: string[], what: "insert" | "delete") {
  for (let i = path.length - 1; i >= 0; i--) {
    let z = path[i];
    const parent = i > 0 ? path[i - 1] : null;
    const hl = height(z.left);
    const hr = height(z.right);
    const b = hl - hr;
    if (Math.abs(b) <= 1) {
      emit(w, `Back at ${z.key}: left height ${hl}, right height ${hr}, balance ${signed(b)}. Within ±1, so ${z.key} is fine${i > 0 ? "; go up" : ""}.`, { compare: [z.id] }, L.bal);
      continue;
    }
    const leftHeavy = b > 0;
    const y = (leftHeavy ? z.left : z.right)!;
    const yb = balance(y);
    const c: Case = leftHeavy ? (yb < 0 ? "LR" : "LL") : yb > 0 ? "RL" : "RR";
    cases.push(`${c} at ${z.key}`);
    emit(w, `Back at ${z.key}: left height ${hl}, right height ${hr}, balance ${signed(b)}. Off by 2, so ${z.key} must be rotated.`, { pivot: [z.id] }, L.bal);
    const caseLine = leftHeavy ? L.left2 : L.right2;
    const heavy = leftHeavy ? "left" : "right";
    if (c === "LL" || c === "RR") {
      emit(
        w,
        `${c} case: ${z.key} is ${heavy}-heavy and its ${heavy} child ${y.key} ${yb === 0 ? "is level" : `leans ${heavy} too`}, so one ${leftHeavy ? "right" : "left"} rotation at ${z.key} fixes it.`,
        { pivot: [z.id], compare: [y.id] },
        caseLine,
      );
      z = animateRotation(w, parent, z, leftHeavy ? "right" : "left", leftHeavy ? L.rotR : L.rotL, "");
    } else {
      const x = (leftHeavy ? y.right : y.left)!;
      emit(
        w,
        `${c} case: ${z.key} is ${heavy}-heavy but its ${heavy} child ${y.key} leans the other way, a bend through ${x.key}. That takes two rotations: first at ${y.key}, then at ${z.key}.`,
        { pivot: [z.id], compare: [y.id, x.id] },
        caseLine,
      );
      animateRotation(w, z, y, leftHeavy ? "left" : "right", leftHeavy ? L.lr : L.rl, "Step 1 of 2");
      emit(w, `The bend is now a straight line (${leftHeavy ? "an LL" : "an RR"} shape) through ${x.key}, so one more rotation at ${z.key} finishes it.`, { pivot: [z.id], compare: [x.id] }, leftHeavy ? L.lr : L.rl);
      z = animateRotation(w, parent, z, leftHeavy ? "right" : "left", leftHeavy ? L.rotR : L.rotL, "Step 2 of 2");
    }
    emit(w, `Balanced again: ${z.key} has balance ${signed(balance(z))} and its subtree is ${height(z)} level${height(z) === 1 ? "" : "s"} tall.${what === "insert" ? " After an insert the subtree is back to its old height, so nothing above changes." : i > 0 ? " A delete can shorten a subtree, so keep checking upwards." : " It is the root, so every balance has been checked."}`, { swap: [z.id] }, leftHeavy ? L.rotR : L.rotL);
    if (what === "insert") return;
  }
}

/** Frames walking down from the root towards `key`. */
function descend(w: Rec, key: number, lines: { left: number; right: number }) {
  const path: AvlNode[] = [];
  let n = w.root;
  while (n) {
    if (n.key === key) return { path, hit: n };
    const left = key < n.key;
    emit(w, left ? `${key} < ${n.key}, so ${key} belongs in ${n.key}'s left subtree.` : `${key} > ${n.key}, so ${key} belongs in ${n.key}'s right subtree.`, { done: path.map((p) => p.id), compare: [n.id] }, left ? lines.left : lines.right);
    path.push(n);
    n = left ? n.left : n.right;
  }
  return { path, hit: null as AvlNode | null };
}

const INSERT_FIX: FixLines = { bal: 4, left2: 5, lr: 6, rotR: 7, right2: 8, rl: 9, rotL: 10 };
const DELETE_FIX: FixLines = { bal: 7, left2: 8, lr: 8, rotR: 8, right2: 9, rl: 9, rotL: 9 };

/** Insert `x`; frames are recorded when `record` is set. */
function insertAvl(s: AvlState, x: number, record: boolean) {
  const w: Rec = { frames: record ? [] : null, root: clone(s.root) };
  const { path, hit } = descend(w, x, { left: 1, right: 1 });
  if (hit) {
    emit(w, `${x} is already in the tree. Each key is kept once, so nothing changes.`, { done: path.map((p) => p.id), found: [hit.id] }, 1);
    return { frames: w.frames ?? [], state: s, result: "already there", cases: [] as string[] };
  }
  const id = `n${s.nextId}`;
  const leaf: AvlNode = { id, key: x, left: null, right: null };
  const parent = path[path.length - 1];
  if (!parent) w.root = leaf;
  else if (x < parent.key) parent.left = leaf;
  else parent.right = leaf;
  emit(w, parent ? `Attach ${x} as ${parent.key}'s ${x < parent.key ? "left" : "right"} child, a leaf of height 1. Now check the balance of every node above it.` : `The tree was empty, so ${x} becomes the root.`, { done: path.map((p) => p.id), swap: [id] }, 2);
  const cases: string[] = [];
  rebalance(w, path, INSERT_FIX, cases, "insert");
  const state = { root: w.root, nextId: s.nextId + 1 };
  if (parent) emit(w, cases.length ? `Inserted ${x} with one fix (${cases[0]}). An insert never needs more than one (single or double) rotation.` : `Inserted ${x}. Every balance is within ±1, so no rotation was needed.`, { found: [id] });
  return { frames: w.frames ?? [], state, result: cases.length ? `inserted (${cases.join(", ")})` : "inserted", cases };
}

function deleteAvl(s: AvlState, x: number, record: boolean) {
  const w: Rec = { frames: record ? [] : null, root: clone(s.root) };
  const { path, hit } = descend(w, x, { left: 1, right: 1 });
  if (!hit) {
    emit(w, `${x} is not in the tree, so there is nothing to delete.`, { done: path.map((p) => p.id) }, 1);
    return { frames: w.frames ?? [], state: s, result: "not found", cases: [] as string[] };
  }
  emit(w, `Found ${x}.`, { done: path.map((p) => p.id), removed: [hit.id] }, 1);
  let target = hit;
  let fixPath = path;
  let how = "";
  if (hit.left && hit.right) {
    const walk: AvlNode[] = [];
    for (let n: AvlNode | null = hit.right; n; n = n.left) walk.push(n);
    const succ = walk[walk.length - 1];
    emit(w, `${x} has two children. Its replacement is its successor, the smallest key in its right subtree: step right to ${hit.right.key}, then left as far as possible, to ${succ.key}.`, { removed: [hit.id], pivot: [succ.id], compare: walk.slice(0, -1).map((n) => n.id) }, 3);
    hit.key = succ.key;
    emit(w, `Copy ${succ.key} into ${x}'s node. The old ${succ.key} has no left child, so removing it is the easy case.`, { swap: [hit.id], removed: [succ.id] }, 4);
    fixPath = [...path, hit, ...walk.slice(0, -1)];
    target = succ;
    how = `replaced by ${succ.key}`;
  }
  const child = target.left ?? target.right;
  const parent = fixPath[fixPath.length - 1] ?? null;
  if (target === hit) emit(w, child ? `${x} has one child, ${child.key}, which takes its place.` : `${x} is a leaf, so it is simply removed.`, { removed: [target.id], ...(child ? { pivot: [child.id] } : {}) }, 5);
  setChild(w, parent, target, child);
  const moved = child ? `${child.key} moved up.` : `Removed ${target === hit ? x : `the old ${target.key}`}.`;
  // with no node left above, there is no balance to check
  const next = parent ? "Now walk back up and check each balance: the path just got one shorter." : child ? "It is the new root, so no balance above it needs checking." : "The tree is now empty.";
  emit(w, `${moved} ${next}`, child ? { swap: [child.id] } : {}, 5);
  const cases: string[] = [];
  rebalance(w, fixPath, DELETE_FIX, cases, "delete");
  const n = size(w.root);
  emit(w, `Deleted ${x}${cases.length ? ` with ${cases.length} rotation fix${cases.length === 1 ? "" : "es"} (${cases.join(", ")})` : " without any rotation"}. ${n} key${n === 1 ? "" : "s"} left, ${height(w.root)} level${height(w.root) === 1 ? "" : "s"}.`);
  const parts = [how, cases.length ? cases.join(", ") : ""].filter(Boolean);
  return { frames: w.frames ?? [], state: { root: w.root, nextId: s.nextId }, result: `deleted${parts.length ? ` (${parts.join("; ")})` : ""}`, cases };
}

export function buildAvl(keys: number[]): AvlState {
  return keys.reduce((s, k) => insertAvl(s, k, false).state, { root: null, nextId: 1 } as AvlState);
}

const CODE = {
  insert: [
    "walk down as in a BST; stop if x is already there",
    "attach x as a new leaf (height 1)",
    "for each node p on the path, bottom up:",
    "  bal = height(p.left) - height(p.right)",
    "  if bal == 2:",
    "    if bal(p.left) < 0: rotateLeft(p.left)  (LR)",
    "    rotateRight(p)  (LL, or LR's second step)",
    "  if bal == -2:",
    "    if bal(p.right) > 0: rotateRight(p.right)  (RL)",
    "    rotateLeft(p)  (RR, or RL's second step)",
  ],
  delete: [
    "walk down as in a BST to the node z holding x",
    "if z has two children:",
    "  s = leftmost node of z.right",
    "  copy s.key into z; remove s instead",
    "replace the removed node by its child, if any",
    "for each node p on the path, bottom up:",
    "  bal = height(p.left) - height(p.right)",
    "  if bal == 2: LL or LR, as in insert",
    "  if bal == -2: RR or RL, as in insert",
  ],
  find: ["node = root", "while node is not empty:", "  if x == node.key: found it", "  if x < node.key: node = node.left", "  else: node = node.right", "not found: x is not in the tree"],
};

const view = (s: AvlState, showBadges = true): VizFrame => {
  const n = size(s.root);
  return treeFrame(s.root, n ? `${n} key${n === 1 ? "" : "s"}, ${height(s.root)} level${height(s.root) === 1 ? "" : "s"}. Each badge shows a node's height and its balance (left height minus right).` : "The tree is empty. Insert a key to start.", {}, undefined, showBadges);
};

// ── practice helpers ──

/** The insert's rotations (empty when none) without frames. */
const rotationsFor = (s: AvlState, x: number) => insertAvl(s, x, false).cases;

/** The lowest node that would be off by 2 right after a plain BST insert of x (before any fix), or null. */
function lowestUnbalanced(s: AvlState, x: number): AvlNode | null {
  const copy = clone(s.root);
  const path: AvlNode[] = [];
  let n = copy;
  while (n) {
    path.push(n);
    n = x < n.key ? n.left : n.right;
  }
  const parent = path[path.length - 1];
  if (!parent) return null;
  const leaf = { id: "new", key: x, left: null, right: null };
  if (x < parent.key) parent.left = leaf;
  else parent.right = leaf;
  for (let i = path.length - 1; i >= 0; i--) if (Math.abs(balance(path[i])) === 2) return path[i];
  return null;
}

const CASE_OPTIONS = ["No rotation needed", "LL: one right rotation", "RR: one left rotation", "LR: left, then right rotation", "RL: right, then left rotation"];

/** A random AVL tree of n keys and a new key x; `wantRotation` retries until inserting x needs a fix. */
function treeAndKey(rng: Rng, n: number, wantRotation: boolean, wantDouble = false) {
  let last: { keys: number[]; x: number } | null = null;
  for (let tries = 0; tries < 60; tries++) {
    const keys = rng.distinct(n, 1, 60);
    const s = buildAvl(keys);
    const free = Array.from({ length: 62 }, (_, i) => i).filter((k) => !keys.includes(k));
    const x = rng.pick(free);
    last = { keys, x };
    const cases = rotationsFor(s, x);
    if (!wantRotation) return last;
    if (cases.length && (!wantDouble || /^(LR|RL)/.test(cases[0]))) return last;
  }
  return wantRotation ? { keys: [30, 20, 40, 10], x: 5 } : last!;
}

export default defineSim<AvlState, number[]>({
  slug: "avl",
  title: "AVL tree",
  category: "trees",
  summary: "A self-balancing BST: watch heights, balance factors and LL, LR, RR and RL rotations.",
  intro:
    "An AVL tree is a BST that keeps every node's **balance** (left height minus right height) at -1, 0 or +1, so the height stays near log n. Each badge shows a node's height and balance, like `h3 +1`.\n\nAfter an insert or delete the tree walks back up the changed path. The lowest node off by 2 is drawn dark (the **pivot**) and fixed with a rotation: LL and RR need one, LR and RL (a bend) need two. A delete with two children copies in the successor first, then may need rotations all the way up.",
  kind: "structure",
  keywords: ["avl", "balanced tree", "rotation", "balance factor", "self-balancing", "height"],
  complexity: [
    { label: "Find, insert, delete", value: "O(log n)", note: "The height is always below 1.45 log2(n + 2)." },
    { label: "Rotations per insert", value: "at most 1", note: "One single or double rotation restores the old height." },
    { label: "Rotations per delete", value: "O(log n)", note: "Each fix can shorten the subtree, so it can repeat up the path." },
    { label: "Space", value: "O(n)", note: "Plus a height (or balance) per node." },
  ],
  input: numbersInput({
    label: "Keys to insert",
    minLen: 0,
    maxLen: 15,
    min: 0,
    max: 99,
    distinct: true,
    randomLen: [5, 10],
    default: "40, 20, 60, 10, 30, 50, 70, 25",
    presets: [
      { label: "Balanced", text: "40, 20, 60, 10, 30, 50, 70, 25" },
      { label: "Sorted inserts (RR rotations)", text: "10, 20, 30, 40, 50, 60, 70" },
      { label: "Reverse sorted (LL rotations)", text: "70, 60, 50, 40, 30, 20, 10" },
      { label: "Zig-zag (LR and RL)", text: "50, 20, 30, 80, 60" },
      { label: "One key", text: "42" },
      { label: "Empty tree", text: "" },
    ],
  }),
  init: (keys) => buildAvl(keys),
  view: (s) => view(s),
  // pre-order keys identify a BST's shape exactly
  snapshot: (s) => preorderKeys(s.root),
  ops: [
    {
      id: "insert",
      label: "Insert",
      params: [{ id: "x", label: "Key", kind: "number", min: 0, max: 99, default: 35 }],
      run(s, p) {
        const x = p.x as number;
        if (size(s.root) >= MAX_KEYS && !inorderKeys(s.root).includes(x)) return { frames: [], state: s, error: `The tree is full (${MAX_KEYS} keys). Delete one first.` };
        const out = insertAvl(s, x, true);
        return { frames: out.frames, state: out.state, result: out.result };
      },
    },
    {
      id: "find",
      label: "Find",
      params: [{ id: "x", label: "Key", kind: "number", min: 0, max: 99, default: 30 }],
      enabled: (s) => s.root !== null,
      run(s, p) {
        const x = p.x as number;
        const w: Rec = { frames: [], root: s.root };
        const { path, hit } = descend(w, x, { left: 4, right: 5 });
        if (hit) emit(w, `${x} == ${hit.key}: found it after ${path.length + 1} comparison${path.length ? "s" : ""}. Balance keeps this path short.`, { done: path.map((n) => n.id), found: [hit.id] }, 3);
        else emit(w, `The next spot is empty, so ${x} is not in the tree. ${path.length} of ${size(s.root)} keys were checked.`, { done: path.map((n) => n.id) }, 6);
        return { frames: w.frames!, state: s, result: hit ? "found" : "not found" };
      },
    },
    {
      id: "delete",
      label: "Delete",
      params: [{ id: "x", label: "Key", kind: "number", min: 0, max: 99, default: (s) => s.root?.key ?? 40 }],
      enabled: (s) => s.root !== null,
      run(s, p) {
        const out = deleteAvl(s, p.x as number, true);
        return { frames: out.frames, state: out.state, result: out.result };
      },
    },
  ],
  code: CODE,
  practice: [
    {
      id: "rotation-case",
      label: "Which rotation case",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 4 : difficulty === 2 ? 6 : 9;
        const { keys, x } = treeAndKey(rng, n, rng.chance(0.85), difficulty === 3 && rng.chance(0.5));
        const s = buildAvl(keys);
        const cases = rotationsFor(s, x);
        const c = cases.length ? cases[0].slice(0, 2) : "";
        const answer = c ? ["", "LL", "RR", "LR", "RL"].indexOf(c) : 0;
        const z = lowestUnbalanced(s, x);
        let explanation = `After inserting ${x}, every node on its path still has balance -1, 0 or +1, so no rotation is needed.`;
        if (z) {
          const first = x < z.key ? "left" : "right";
          const child = (x < z.key ? z.left : z.right)!;
          const second = x < child.key ? "left" : "right";
          explanation = `After a plain insert of ${x}, the lowest node off by 2 is ${z.key}. ${x} went ${first} of ${z.key}, then ${second} of ${child.key}: the ${c} case, so ${CASE_OPTIONS[answer].split(": ")[1]}.`;
        }
        return {
          kind: "choice",
          prompt: `You insert **${x}** into this AVL tree. Which fix does it need?`,
          options: CASE_OPTIONS,
          answer,
          explanation,
          frame: view(s, difficulty === 1),
          data: { keys, x },
        };
      },
    },
    {
      id: "unbalanced-node",
      label: "Lowest unbalanced node",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 4 : difficulty === 2 ? 7 : 10;
        const { keys, x } = treeAndKey(rng, n, true);
        const s = buildAvl(keys);
        const z = lowestUnbalanced(s, x)!;
        // right after the plain insert, the side x went into is two levels taller than the other
        const b = x < z.key ? 2 : -2;
        return {
          kind: "pick",
          prompt: `You insert **${x}** into this AVL tree. Before any rotation, which is the lowest node whose balance is off by 2? Tap it.`,
          answer: z.id,
          explanation: `Walk up from where ${x} lands and recompute each height. ${z.key} is the first node where the two sides differ by 2 (balance ${signed(b)}), so the rotation happens there.`,
          frame: view(s, difficulty === 1),
          data: { keys, x },
        };
      },
    },
    {
      id: "preorder-after",
      label: "Tree after inserts",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 3 : difficulty === 2 ? 5 : 7;
        let keys = rng.distinct(n, 1, 60);
        for (let tries = 0; tries < 30; tries++) {
          let s: AvlState = { root: null, nextId: 1 };
          let rotations = 0;
          for (const k of keys) {
            const out = insertAvl(s, k, false);
            rotations += out.cases.length;
            s = out.state;
          }
          if (rotations >= (difficulty === 1 ? 1 : 2)) break;
          keys = rng.distinct(n, 1, 60);
        }
        const s = buildAvl(keys);
        const pre = preorderKeys(s.root).join(" ");
        return {
          kind: "text",
          prompt: `Insert **${keys.join(", ")}** in that order into an empty AVL tree. Type the final tree's **pre-order** (root, left subtree, right subtree), keys separated by spaces.`,
          answer: [pre],
          explanation: `Insert each key as in a BST, then fix the lowest node off by 2 with LL, RR, LR or RL. The final tree has root ${s.root!.key} and pre-order ${pre}.`,
          data: { keys },
        };
      },
    },
  ],
});
