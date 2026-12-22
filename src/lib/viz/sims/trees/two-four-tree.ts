import type { TreeNode } from "../../../../learn/widgets/iv/model.ts";
import { numbersInput } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizQuestion } from "../../types.ts";

/**
 * 2-4 tree (a B-tree of order 4): every node holds 1 to 3 sorted keys and, unless it is a leaf, one more child than
 * keys; all leaves are on the same level. A node's label lists its keys, like "10 | 20".
 *
 * Insert goes into a leaf. A node that reaches 4 keys overflows and splits: its third key moves up into the parent,
 * the first two stay in the node, and the fourth goes to a new node on the right. The parent may overflow in turn;
 * a root split adds a level on top.
 *
 * Delete of a key in an internal node first swaps in the successor (the smallest key to its right, always in a
 * leaf), so a key is only ever removed from a leaf. A node left with no keys underflows: if the left sibling, or
 * else the right sibling, has a key to spare, a transfer moves the parent's key between them down and the
 * sibling's nearest key up; otherwise a fusion merges the node with its left sibling (or else the right one)
 * and the parent key between them, and the parent may underflow in turn. An empty root drops away.
 */

export interface TfNode {
  id: string;
  keys: number[];
  /** Empty for a leaf, otherwise keys.length + 1 children. */
  kids: TfNode[];
}

export interface TfState {
  root: TfNode | null;
  nextId: number;
}

/** Most keys: wider trees no longer fit a phone (3-key labels are wide). */
const MAX_KEYS = 20;

const clone = (n: TfNode | null): TfNode | null => (n ? { id: n.id, keys: n.keys.slice(), kids: n.kids.map((k) => clone(k)!) } : null);
const isLeaf = (n: TfNode) => n.kids.length === 0;
const allNodes = (n: TfNode | null): TfNode[] => (n ? [n, ...n.kids.flatMap(allNodes)] : []);
const countKeys = (n: TfNode | null) => allNodes(n).reduce((a, m) => a + m.keys.length, 0);
const levels = (n: TfNode | null): number => (n ? 1 + (n.kids.length ? levels(n.kids[0]) : 0) : 0);
const label = (n: TfNode) => (n.keys.length ? n.keys.join(" | ") : "∅");
const allKeys = (n: TfNode | null): number[] => (n ? (isLeaf(n) ? n.keys.slice() : n.kids.flatMap((k, i) => [...allKeys(k), ...(i < n.keys.length ? [n.keys[i]] : [])])) : []);
/** Number of keys smaller than x: the child to follow. */
const childIndex = (n: TfNode, x: number) => n.keys.filter((k) => k < x).length;

// ── frames ──

type Marks = { done?: string[]; compare?: string[]; found?: string[]; removed?: string[]; swap?: string[]; pivot?: string[]; sorted?: string[] };

function treeNodes(root: TfNode | null): TreeNode[] {
  const out: TreeNode[] = [];
  const walk = (n: TfNode, parent?: string) => {
    out.push({ id: n.id, label: label(n), ...(parent ? { parent } : {}) });
    for (const k of n.kids) walk(k, n.id);
  };
  if (root) walk(root);
  return out;
}

type Rec = { frames: VizFrame[] | null; root: TfNode | null };

function frameOf(root: TfNode | null, note: string, marks: Marks = {}, line?: number): VizFrame {
  const ids = new Set(allNodes(root).map((n) => n.id));
  const { done, ...roles } = marks;
  const keep = (l?: string[]) => l?.filter((id) => ids.has(id));
  return { tree: { nodes: treeNodes(root), done: keep(done), roles: Object.fromEntries(Object.entries(roles).map(([k, v]) => [k, keep(v)])) }, note, ...(line !== undefined ? { line } : {}) };
}

const emit = (w: Rec, note: string, marks: Marks = {}, line?: number) => {
  if (w.frames) w.frames.push(frameOf(w.root, note, marks, line));
};

const ordinal = (i: number) => ["first", "second", "third", "fourth"][i];

/** Why x goes down child i of n, in words. */
function whichChild(n: TfNode, x: number, i: number): string {
  if (i === 0) return `${x} < ${n.keys[0]}, so go down the ${n.keys.length === 1 ? "left" : "first"} child.`;
  if (i === n.keys.length) return `${x} > ${n.keys[n.keys.length - 1]}, so go down the ${n.keys.length === 1 ? "right" : "last"} child.`;
  return `${x} is between ${n.keys[i - 1]} and ${n.keys[i]}, so go down the ${ordinal(i)} child.`;
}

/** Walk down from the root towards x. Returns the path (node and the child index taken) and the node holding x. */
function descend(w: Rec, x: number, line: number) {
  const path: { node: TfNode; i: number }[] = [];
  let n = w.root;
  while (n) {
    if (n.keys.includes(x)) return { path, hit: n };
    const i = childIndex(n, x);
    if (isLeaf(n)) {
      path.push({ node: n, i });
      return { path, hit: null as TfNode | null };
    }
    emit(w, whichChild(n, x, i), { done: path.map((p) => p.node.id), compare: [n.id] }, line);
    path.push({ node: n, i });
    n = n.kids[i];
  }
  return { path, hit: null as TfNode | null };
}

function insertTf(s: TfState, x: number, record: boolean) {
  const w: Rec = { frames: record ? [] : null, root: clone(s.root) };
  let nextId = s.nextId;
  const newId = () => `n${nextId++}`;
  if (!w.root) {
    w.root = { id: newId(), keys: [x], kids: [] };
    emit(w, `The tree was empty, so ${x} becomes a root holding one key.`, { swap: [w.root.id] }, 3);
    return { frames: w.frames ?? [], state: { root: w.root, nextId }, result: "inserted (0 splits)", splits: 0 };
  }
  const { path, hit } = descend(w, x, 1);
  if (hit) {
    emit(w, `${x} is already in the tree (in ${label(hit)}), so nothing changes.`, { done: path.map((p) => p.node.id), found: [hit.id] }, 2);
    return { frames: w.frames ?? [], state: s, result: "already there", splits: 0 };
  }
  const leaf = path[path.length - 1].node;
  leaf.keys = [...leaf.keys, x].sort((a, b) => a - b);
  emit(w, leaf.keys.length < 4 ? `${x} fits into this leaf in sorted order: ${label(leaf)}. ${leaf.keys.length} keys is fine.` : `Put ${x} into the leaf in sorted order. Now it holds 4 keys, one too many.`, { done: path.slice(0, -1).map((p) => p.node.id), swap: [leaf.id] }, 3);
  let splits = 0;
  let level = path.length - 1;
  let node = leaf;
  while (node.keys.length === 4) {
    const [a, b, c, d] = node.keys;
    const parentEntry = level > 0 ? path[level - 1] : null;
    emit(w, `Overflow: ${label(node)} has 4 keys. Split it: the third key, ${c}, moves up; ${a} | ${b} stay here and ${d} goes to a new node on the right.`, { pivot: [node.id] }, 4);
    const right: TfNode = { id: newId(), keys: [d], kids: node.kids.slice(3) };
    node.keys = [a, b];
    node.kids = node.kids.slice(0, 3);
    splits++;
    if (!parentEntry) {
      const root: TfNode = { id: newId(), keys: [c], kids: [node, right] };
      w.root = root;
      emit(w, `${c} moves up into a new root. The tree grows one level taller at the top, so all leaves stay level.`, { swap: [root.id, node.id, right.id] }, 6);
      break;
    }
    const parent = parentEntry.node;
    const at = parentEntry.i;
    parent.keys.splice(at, 0, c);
    parent.kids.splice(at + 1, 0, right);
    emit(w, `${c} moves up into the parent, now ${label(parent)}, between its two halves ${a} | ${b} and ${d}.`, { swap: [parent.id, node.id, right.id] }, 6);
    node = parent;
    level--;
  }
  const n = countKeys(w.root);
  emit(w, `Inserted ${x} with ${splits} split${splits === 1 ? "" : "s"}. ${n} keys on ${levels(w.root)} level${levels(w.root) === 1 ? "" : "s"}, every leaf at the same depth.`, {}, splits ? 7 : 3);
  return { frames: w.frames ?? [], state: { root: w.root, nextId }, result: `inserted (${splits} split${splits === 1 ? "" : "s"})`, splits };
}

function deleteTf(s: TfState, x: number, record: boolean) {
  const w: Rec = { frames: record ? [] : null, root: clone(s.root) };
  const { path, hit } = descend(w, x, 1);
  if (!hit) {
    emit(w, `${x} is not in the tree, so there is nothing to delete.`, { done: path.map((p) => p.node.id) }, 1);
    return { frames: w.frames ?? [], state: s, result: "not found", fixes: [] as string[] };
  }
  emit(w, `Found ${x} in ${label(hit)}.`, { done: path.map((p) => p.node.id), removed: [hit.id] }, 1);
  // the path down to the leaf that loses a key: each entry is a node and the child index taken from it
  const chain = path.slice();
  let leaf = hit;
  let succ: number | null = null;
  if (!isLeaf(hit)) {
    const ki = hit.keys.indexOf(x);
    chain.push({ node: hit, i: ki + 1 });
    let n = hit.kids[ki + 1];
    const walk: TfNode[] = [];
    while (!isLeaf(n)) {
      walk.push(n);
      chain.push({ node: n, i: 0 });
      n = n.kids[0];
    }
    leaf = n;
    succ = n.keys[0];
    emit(w, `${x} is in an internal node, so swap in its successor: step into the child right of ${x}, then keep going left to a leaf. The successor is ${succ}.`, { removed: [hit.id], compare: walk.map((m) => m.id), pivot: [leaf.id] }, 2);
    hit.keys[ki] = succ;
    leaf.keys = leaf.keys.slice(1);
    emit(w, leaf.keys.length ? `${succ} replaces ${x} in the internal node and leaves its leaf, which still holds ${label(leaf)}: no underflow.` : `${succ} replaces ${x} in the internal node and leaves its leaf, which is now empty: an underflow.`, { swap: [hit.id], ...(leaf.keys.length ? {} : { removed: [leaf.id] }) }, 3);
  } else {
    leaf.keys = leaf.keys.filter((k) => k !== x);
    emit(w, leaf.keys.length ? `Remove ${x} from the leaf. It still holds ${label(leaf)}, so there is no underflow.` : `Remove ${x} from the leaf. It is now empty: an underflow.`, leaf.keys.length ? { swap: [leaf.id] } : { removed: [leaf.id] }, 4);
  }
  const fixes: string[] = [];
  let node = leaf;
  let level = chain.length; // node hangs below chain[level - 1]
  while (node.keys.length === 0) {
    if (level === 0) {
      w.root = node.kids[0] ?? null;
      emit(w, w.root ? `The root has no keys left, so its only child, ${label(w.root)}, becomes the root. The tree is one level shorter.` : `The last key is gone: the tree is empty.`, w.root ? { swap: [w.root.id] } : {}, 10);
      break;
    }
    const { node: parent, i } = chain[level - 1];
    const left = i > 0 ? parent.kids[i - 1] : null;
    const right = i < parent.kids.length - 1 ? parent.kids[i + 1] : null;
    if (left && left.keys.length >= 2) {
      fixes.push("transfer");
      const sep = parent.keys[i - 1];
      const up = left.keys[left.keys.length - 1];
      emit(w, `Underflow. The left sibling ${label(left)} can spare a key, so transfer: ${sep} comes down from the parent and ${up} goes up to take its place.`, { pivot: [node.id], compare: [left.id, parent.id] }, 6);
      node.keys = [sep];
      parent.keys[i - 1] = up;
      left.keys = left.keys.slice(0, -1);
      if (!isLeaf(left)) {
        node.kids = [left.kids[left.kids.length - 1], ...node.kids];
        left.kids = left.kids.slice(0, -1);
      }
      emit(w, `Transfer done: every node has 1 to 3 keys again${isLeaf(left) ? "" : ", and the sibling's last child moved across with it"}.`, { swap: [node.id, left.id, parent.id] }, 7);
      break;
    }
    if (right && right.keys.length >= 2) {
      fixes.push("transfer");
      const sep = parent.keys[i];
      const up = right.keys[0];
      emit(w, `Underflow. ${left ? `The left sibling has only one key, but the right sibling` : "The right sibling"} ${label(right)} can spare one, so transfer: ${sep} comes down from the parent and ${up} goes up.`, { pivot: [node.id], compare: [right.id, parent.id] }, 6);
      node.keys = [sep];
      parent.keys[i] = up;
      right.keys = right.keys.slice(1);
      if (!isLeaf(right)) {
        node.kids = [...node.kids, right.kids[0]];
        right.kids = right.kids.slice(1);
      }
      emit(w, `Transfer done: every node has 1 to 3 keys again${isLeaf(right) ? "" : ", and the sibling's first child moved across with it"}.`, { swap: [node.id, right.id, parent.id] }, 7);
      break;
    }
    fixes.push("fusion");
    if (left) {
      const sep = parent.keys[i - 1];
      emit(w, `Underflow, and no sibling next to it can spare a key. Fuse with the left sibling ${label(left)}: ${sep} comes down from the parent to join them.`, { pivot: [node.id], compare: [left.id, parent.id] }, 8);
      left.keys = [...left.keys, sep];
      left.kids = [...left.kids, ...node.kids];
      parent.keys.splice(i - 1, 1);
      parent.kids.splice(i, 1);
      emit(w, `Fused into ${label(left)}. The parent lost a key${parent.keys.length ? ` and still holds ${label(parent)}` : ", so now it is empty"}.`, { swap: [left.id], ...(parent.keys.length ? { compare: [parent.id] } : { removed: [parent.id] }) }, 9);
    } else {
      const r = right!;
      const sep = parent.keys[i];
      emit(w, `Underflow, and the right sibling ${label(r)} has only one key. Fuse with it: ${sep} comes down from the parent to join them.`, { pivot: [node.id], compare: [r.id, parent.id] }, 8);
      node.keys = [sep, ...r.keys];
      node.kids = [...node.kids, ...r.kids];
      parent.keys.splice(i, 1);
      parent.kids.splice(i + 1, 1);
      emit(w, `Fused into ${label(node)}. The parent lost a key${parent.keys.length ? ` and still holds ${label(parent)}` : ", so now it is empty"}.`, { swap: [node.id], ...(parent.keys.length ? { compare: [parent.id] } : { removed: [parent.id] }) }, 9);
    }
    node = parent;
    level--;
  }
  const n = countKeys(w.root);
  emit(w, `Deleted ${x}${fixes.length ? ` (${fixes.join(", then ")})` : ""}. ${n} key${n === 1 ? "" : "s"} left${n ? `, on ${levels(w.root)} level${levels(w.root) === 1 ? "" : "s"}` : ""}.`);
  const parts = [...(succ !== null ? [`successor ${succ}`] : []), ...(fixes.length ? [fixes.join(", ")] : ["no underflow"])];
  return { frames: w.frames ?? [], state: { root: w.root, nextId: s.nextId }, result: `deleted (${parts.join("; ")})`, fixes };
}

export function buildTf(keys: number[]): TfState {
  return keys.reduce((s, k) => insertTf(s, k, false).state, { root: null, nextId: 1 } as TfState);
}

const CODE = {
  insert: [
    "walk down to a leaf, choosing the child by the keys",
    "if x is already there: stop",
    "put x into the leaf, keeping its keys sorted",
    "while the node has 4 keys (overflow):",
    "  split: keys 1-2 stay, key 4 goes to a new right node",
    "  move key 3 up into the parent (or a new root)",
    "  node = the parent",
  ],
  delete: [
    "walk down to the node holding x",
    "if it is internal: swap in x's successor",
    "  (the smallest key right of x, always in a leaf)",
    "remove the key from the leaf",
    "while a node has 0 keys (underflow):",
    "  if the left, or else right, sibling has 2+ keys:",
    "    transfer: parent key down, sibling key up",
    "  else: fuse with the left (or right) sibling,",
    "    pulling down the parent key between them",
    "  node = the parent; an empty root drops away",
  ],
  find: ["node = root", "while node is not empty:", "  if x is one of node's keys: found", "  i = number of node's keys smaller than x", "  node = child i of node", "not found"],
};

const view = (s: TfState): VizFrame => {
  const n = countKeys(s.root);
  const m = allNodes(s.root).length;
  return frameOf(s.root, n ? `${n} key${n === 1 ? "" : "s"} in ${m} node${m === 1 ? "" : "s"}, ${levels(s.root)} level${levels(s.root) === 1 ? "" : "s"}. Every node holds 1 to 3 keys and every leaf is at the same depth.` : "The tree is empty. Insert a key to start.");
};

// ── practice helpers ──

const keysOn = (rng: Rng, n: number) => rng.distinct(n, 1, 60);
const freeKeys = (keys: number[]) => Array.from({ length: 62 }, (_, i) => i).filter((k) => !keys.includes(k));

const FIX_OPTIONS = ["No underflow: the leaf keeps a key", "Transfer from a sibling", "Fusion with a sibling"];
const fixIndex = (s: TfState, k: number) => {
  const f = deleteTf(s, k, false).fixes[0];
  return f === "transfer" ? 1 : f === "fusion" ? 2 : 0;
};

export default defineSim<TfState, number[]>({
  slug: "two-four-tree",
  title: "2-4 tree",
  category: "trees",
  summary: "A B-tree with 1 to 3 keys per node: splits on insert, transfers and fusions on delete.",
  intro:
    "Each node of a 2-4 tree holds 1 to 3 sorted keys (shown like `10 | 20`) and has one more child than keys, and every leaf sits at the same depth. That keeps the height at about log n, with no rotations.\n\nInsert puts the key in a leaf; a node with 4 keys **splits** and pushes its third key up, which can cascade to a new root. Delete always takes a key out of a leaf (an internal key swaps with its successor first). An empty node borrows through its parent with a **transfer** if a neighbour has a key to spare, or else merges with it in a **fusion**.",
  kind: "structure",
  keywords: ["2-4 tree", "2-3-4 tree", "b-tree", "split", "promote", "overflow", "underflow", "transfer", "fusion", "merge", "multiway"],
  complexity: [
    { label: "Find, insert, delete", value: "O(log n)", note: "The height is between log4 and log2 of n." },
    { label: "Splits per insert", value: "O(log n)", note: "At most one per level; usually none." },
    { label: "Fusions per delete", value: "O(log n)", note: "A transfer always ends the repair." },
    { label: "Space", value: "O(n)" },
  ],
  input: numbersInput({
    label: "Keys to insert",
    minLen: 0,
    maxLen: 12,
    min: 0,
    max: 99,
    distinct: true,
    randomLen: [5, 10],
    default: "10, 20, 30, 40, 50, 60, 70, 80",
    presets: [
      { label: "Sorted inserts (many splits)", text: "10, 20, 30, 40, 50, 60, 70, 80" },
      { label: "Mixed", text: "45, 12, 78, 33, 5, 61, 27, 90, 50" },
      { label: "Reverse sorted", text: "80, 70, 60, 50, 40, 30, 20, 10" },
      { label: "One node (3 keys)", text: "20, 40, 60" },
      { label: "Empty tree", text: "" },
    ],
  }),
  init: (keys) => buildTf(keys),
  view,
  // leaves as key lists, internal nodes as [keys, children]
  snapshot: (s) => {
    const shape = (n: TfNode): unknown => (isLeaf(n) ? n.keys : [n.keys, n.kids.map(shape)]);
    return s.root ? shape(s.root) : null;
  },
  ops: [
    {
      id: "insert",
      label: "Insert",
      params: [{ id: "x", label: "Key", kind: "number", min: 0, max: 99, default: 35 }],
      run(s, p) {
        const x = p.x as number;
        if (countKeys(s.root) >= MAX_KEYS && !allKeys(s.root).includes(x)) return { frames: [], state: s, error: `The tree is full (${MAX_KEYS} keys). Delete one first.` };
        const out = insertTf(s, x, true);
        return { frames: out.frames, state: out.state, result: out.result };
      },
    },
    {
      id: "find",
      label: "Find",
      params: [{ id: "x", label: "Key", kind: "number", min: 0, max: 99, default: (s) => allKeys(s.root)[0] ?? 10 }],
      enabled: (s) => s.root !== null,
      run(s, p) {
        const x = p.x as number;
        const w: Rec = { frames: [], root: s.root };
        const { path, hit } = descend(w, x, 5);
        if (hit) emit(w, `${x} is one of the keys of ${label(hit)}: found, after visiting ${path.length + 1} node${path.length ? "s" : ""}.`, { done: path.map((q) => q.node.id), found: [hit.id] }, 3);
        else {
          const last = path[path.length - 1].node;
          emit(w, `${label(last)} is a leaf without ${x}, so ${x} is not in the tree.`, { done: path.slice(0, -1).map((q) => q.node.id), compare: [last.id] }, 6);
        }
        return { frames: w.frames!, state: s, result: hit ? "found" : "not found" };
      },
    },
    {
      id: "delete",
      label: "Delete",
      params: [{ id: "x", label: "Key", kind: "number", min: 0, max: 99, default: (s) => s.root?.keys[0] ?? 40 }],
      enabled: (s) => s.root !== null,
      run(s, p) {
        const out = deleteTf(s, p.x as number, true);
        return { frames: out.frames, state: out.state, result: out.result };
      },
    },
  ],
  code: CODE,
  practice: [
    {
      id: "insert-leaf",
      label: "Which leaf takes the key",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 5 : difficulty === 2 ? 9 : 13;
        const keys = keysOn(rng, n);
        const s = buildTf(keys);
        const x = rng.pick(freeKeys(keys));
        let node = s.root!;
        const steps: string[] = [];
        while (!isLeaf(node)) {
          steps.push(label(node));
          node = node.kids[childIndex(node, x)];
        }
        return {
          kind: "pick",
          prompt: `You insert **${x}**. Which leaf does it go into first, before any split? Tap it.`,
          answer: node.id,
          explanation: steps.length ? `At each node (${steps.join(", then ")}), count the keys smaller than ${x} to pick the child. That leads to the leaf ${label(node)}.` : `The root is the only node, so ${x} goes into it.`,
          frame: view(s),
          data: { keys, x },
        };
      },
    },
    {
      id: "split-count",
      label: "How many splits",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 4 : difficulty === 2 ? 8 : 12;
        const want = difficulty === 3 ? 2 : 1;
        let keys = keysOn(rng, n);
        let x = rng.pick(freeKeys(keys));
        for (let tries = 0; tries < 80; tries++) {
          if (insertTf(buildTf(keys), x, false).splits >= want || (difficulty === 2 && rng.chance(0.25))) break;
          keys = keysOn(rng, n);
          x = rng.pick(freeKeys(keys));
        }
        const s = buildTf(keys);
        const splits = insertTf(s, x, false).splits;
        return {
          kind: "number",
          prompt: `You insert **${x}** into this 2-4 tree. How many splits happen?`,
          answer: splits,
          explanation: splits
            ? `${x} lands in a leaf that already holds 3 keys, so it overflows, splits and pushes its third key up. Each parent that already had 3 keys splits the same way: ${splits} split${splits === 1 ? "" : "s"} in all.`
            : `${x} lands in a leaf with fewer than 3 keys, so it just fits: no split.`,
          frame: view(s),
          data: { keys, x },
        };
      },
    },
    {
      id: "delete-fix",
      label: "Transfer or fusion",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 6 : difficulty === 2 ? 9 : 12;
        const keys = keysOn(rng, n);
        const s = buildTf(keys);
        const nodes = allNodes(s.root);
        const leafKeys = nodes.filter(isLeaf).flatMap((m) => m.keys);
        const innerKeys = nodes.filter((m) => !isLeaf(m)).flatMap((m) => m.keys);
        // aim for a mix of outcomes; hard questions use internal keys (the successor moves first)
        const pool = difficulty === 3 && innerKeys.length ? innerKeys : leafKeys;
        const want = rng.int(0, 2);
        const matching = pool.filter((k) => fixIndex(s, k) === want);
        const x = matching.length ? rng.pick(matching) : rng.pick(pool);
        const answer = fixIndex(s, x);
        const succ = innerKeys.includes(x) ? deleteTf(s, x, false).result.match(/successor (\d+)/)?.[1] : undefined;
        const lead = succ ? `${x} is in an internal node, so its successor ${succ} takes its place and leaves its leaf. ` : "";
        const why = [
          "the leaf still holds a key, so nothing else changes.",
          "the empty node has a sibling next to it with 2 or more keys, so it borrows through the parent: a transfer.",
          "no sibling next to it has a key to spare, so it merges with one and the parent key between them: a fusion.",
        ][answer];
        return {
          kind: "choice",
          prompt: `You delete **${x}** from this 2-4 tree.${succ ? " A key in an internal node is replaced by its successor (the next larger key)." : ""} What is the first repair needed?`,
          options: FIX_OPTIONS,
          answer,
          explanation: `${lead}After a key leaves its leaf, ${why}`,
          frame: view(s),
          data: { keys, x },
        };
      },
    },
  ],
});
