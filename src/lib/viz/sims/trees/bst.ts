import type { TreeNode } from "../../../../learn/widgets/iv/model.ts";
import { numbersInput } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizQuestion } from "../../types.ts";

/**
 * Binary search tree: a structure, so ops accumulate (insert 5, then insert 3). Keys are unique whole numbers.
 * Delete covers all three cases: a leaf is removed, a node with one child is replaced by that child, and a node
 * with two children takes its in-order successor's key, after which the successor (which has no left child) is removed.
 *
 * Every node has an id separate from its key, so for a moment during a two-child delete two nodes can show the same
 * key (the copy and the original successor) while the frames stay valid.
 */

// ── the state: an immutable tree ──

export interface BstNode {
  id: string;
  key: number;
  left: BstNode | null;
  right: BstNode | null;
}

export interface BstState {
  root: BstNode | null;
  /** The next node id to hand out ("n" + nextId). */
  nextId: number;
}

/** Most keys the tree takes (a deeper tree no longer fits a phone). */
const MAX_KEYS = 31;

const size = (n: BstNode | null): number => (n ? 1 + size(n.left) + size(n.right) : 0);
const height = (n: BstNode | null): number => (n ? 1 + Math.max(height(n.left), height(n.right)) : 0);

export function inorderKeys(n: BstNode | null, out: number[] = []): number[] {
  if (n) {
    inorderKeys(n.left, out);
    out.push(n.key);
    inorderKeys(n.right, out);
  }
  return out;
}

function preorderKeys(n: BstNode | null, out: number[] = []): number[] {
  if (n) {
    out.push(n.key);
    preorderKeys(n.left, out);
    preorderKeys(n.right, out);
  }
  return out;
}

/** Insert without frames (used by init and by practice). Returns the same tree when the key is already there. */
function insertKey(s: BstState, key: number): BstState {
  const id = `n${s.nextId}`;
  const go = (n: BstNode | null): BstNode => {
    if (!n) return { id, key, left: null, right: null };
    if (key < n.key) return { ...n, left: go(n.left) };
    if (key > n.key) return { ...n, right: go(n.right) };
    return n;
  };
  return { root: go(s.root), nextId: s.nextId + 1 };
}

export function buildBst(keys: number[]): BstState {
  return keys.reduce(insertKey, { root: null, nextId: 1 } as BstState);
}

/** A copy of the tree with the node `id` replaced by `f(node)` (null removes it). */
function replaceNode(n: BstNode | null, id: string, f: (node: BstNode) => BstNode | null): BstNode | null {
  if (!n) return null;
  if (n.id === id) return f(n);
  return { ...n, left: replaceNode(n.left, id, f), right: replaceNode(n.right, id, f) };
}

/** The tree as iv-trace tree nodes (ids are node ids, labels are keys, sides say left or right child). */
function treeNodes(root: BstNode | null): TreeNode[] {
  const out: TreeNode[] = [];
  const walk = (n: BstNode | null, parent?: string, side?: "L" | "R") => {
    if (!n) return;
    out.push({ id: n.id, label: String(n.key), ...(parent ? { parent, side } : {}) });
    walk(n.left, n.id, "L");
    walk(n.right, n.id, "R");
  };
  walk(root);
  return out;
}

/** The nodes visited looking for `key`, root first, and the node holding it (null if absent). */
function searchPath(root: BstNode | null, key: number): { path: BstNode[]; hit: BstNode | null } {
  const path: BstNode[] = [];
  let n = root;
  while (n) {
    path.push(n);
    if (key === n.key) return { path, hit: n };
    n = key < n.key ? n.left : n.right;
  }
  return { path, hit: null };
}

// ── frames ──

/** A frame of the tree. `marks` are this frame's roles; the nodes passed on the way down are greyed as `done`. */
function treeFrame(root: BstNode | null, note: string, marks: { done?: string[]; compare?: string[]; found?: string[]; removed?: string[]; swap?: string[]; pivot?: string[]; sorted?: string[] } = {}, extra: Partial<VizFrame> = {}): VizFrame {
  const { done, ...roles } = marks;
  return { tree: { nodes: treeNodes(root), done, roles }, note, ...extra };
}

/** Frames walking down from the root towards `key`, one per node compared. Lines refer to the op's listing. */
function descend(root: BstNode | null, key: number, lines: { left: number; right: number }) {
  const frames: VizFrame[] = [];
  const { path, hit } = searchPath(root, key);
  path.forEach((n, i) => {
    const done = path.slice(0, i).map((p) => p.id);
    if (n === hit) return;
    const left = key < n.key;
    frames.push(treeFrame(root, left ? `${key} < ${n.key}, so ${key} belongs in ${n.key}'s left subtree.` : `${key} > ${n.key}, so ${key} belongs in ${n.key}'s right subtree.`, { done, compare: [n.id] }, { line: left ? lines.left : lines.right }));
  });
  return { frames, path, hit, done: path.map((p) => p.id) };
}

const CODE = {
  insert: ["node = root", "while node is not empty:", "  if x == node.key: stop, x is already there", "  if x < node.key: node = node.left", "  else: node = node.right", "put x in the empty spot"],
  find: ["node = root", "while node is not empty:", "  if x == node.key: found it", "  if x < node.key: node = node.left", "  else: node = node.right", "not found: x is not in the tree"],
  delete: [
    "find the node z with key x",
    "if z has no children: remove z",
    "else if z has one child: put the child in z's place",
    "else: s = leftmost node of z's right subtree",
    "  copy s.key into z",
    "  remove s (it has no left child)",
  ],
  inorder: ["inorder(node):", "  if node is empty: return", "  inorder(node.left)", "  output node.key", "  inorder(node.right)"],
  preorder: ["preorder(node):", "  if node is empty: return", "  output node.key", "  preorder(node.left)", "  preorder(node.right)"],
  postorder: ["postorder(node):", "  if node is empty: return", "  postorder(node.left)", "  postorder(node.right)", "  output node.key"],
  levelorder: ["queue = [root]", "while queue is not empty:", "  node = take from the front", "  output node.key", "  add node's children to the back"],
};

type Order = "inorder" | "preorder" | "postorder" | "levelorder";
const ORDER_NAMES: Record<Order, string> = { inorder: "In-order", preorder: "Pre-order", postorder: "Post-order", levelorder: "Level-order" };

/** The keys a traversal outputs, without frames (also what the practice questions ask for). */
export function traversal(root: BstNode | null, order: Order): number[] {
  const out: number[] = [];
  const rec = (n: BstNode | null) => {
    if (!n) return;
    if (order === "preorder") out.push(n.key);
    rec(n.left);
    if (order === "inorder") out.push(n.key);
    rec(n.right);
    if (order === "postorder") out.push(n.key);
  };
  if (order === "levelorder") {
    const q = root ? [root] : [];
    while (q.length) {
      const n = q.shift()!;
      out.push(n.key);
      if (n.left) q.push(n.left);
      if (n.right) q.push(n.right);
    }
  } else rec(root);
  return out;
}

function traverseFrames(root: BstNode | null, order: Order): VizFrame[] {
  const frames: VizFrame[] = [];
  const out: number[] = [];
  const visited: string[] = [];
  const name = ORDER_NAMES[order];
  const snap = (note: string, line: number, current: string | null, stack: (number | string)[], label = "Call stack", kind: "stack" | "queue" = "stack"): VizFrame => ({
    tree: { nodes: treeNodes(root), roles: { ...(current ? { compare: [current] } : {}), sorted: visited.slice() } },
    array: out.slice(),
    stacks: [{ label, kind, items: stack.slice() }],
    vars: { output: out.join(" ") || "(nothing yet)" },
    line,
    note,
  });
  if (!root) return [{ ...snap("The tree is empty, so there is nothing to output.", 2, null, []), tree: { nodes: [] } }];

  if (order === "levelorder") {
    const q: BstNode[] = [root];
    frames.push(snap(`Level-order reads the tree row by row, using a queue. Start with the root, ${root.key}, in it.`, 1, null, q.map((n) => n.key), "Queue", "queue"));
    while (q.length) {
      const n = q.shift()!;
      frames.push(snap(`Take ${n.key} from the front of the queue.`, 3, n.id, q.map((m) => m.key), "Queue", "queue"));
      out.push(n.key);
      visited.push(n.id);
      frames.push(snap(`Output ${n.key}.`, 4, n.id, q.map((m) => m.key), "Queue", "queue"));
      const kids = [n.left, n.right].filter((k): k is BstNode => k !== null);
      q.push(...kids);
      if (kids.length) frames.push(snap(`Add ${kids.map((k) => k.key).join(" and ")} to the back, so the next row waits behind this one.`, 5, n.id, q.map((m) => m.key), "Queue", "queue"));
    }
    frames.push(snap(`Done: ${name} output is ${out.join(" ")}.`, 2, null, [], "Queue", "queue"));
    return frames;
  }

  // in/pre/post: the recursion, with its call stack
  const stack: number[] = [];
  const lines = { preorder: { out: 3, left: 4, right: 5 }, inorder: { left: 3, out: 4, right: 5 }, postorder: { left: 3, right: 4, out: 5 } }[order];
  const visit = (n: BstNode) => {
    out.push(n.key);
    visited.push(n.id);
    frames.push(snap(`Output ${n.key}.${order === "inorder" ? " Everything smaller came first, which is why in-order is sorted." : ""}`, lines.out, n.id, stack));
  };
  const rec = (n: BstNode) => {
    stack.push(n.key);
    const first = order === "preorder" ? "output it first" : order === "inorder" ? "do its left subtree first" : "do both subtrees first";
    frames.push(snap(`Call ${order}(${n.key}): ${first}.`, 1, n.id, stack));
    if (order === "preorder") visit(n);
    if (n.left) rec(n.left);
    if (order === "inorder") visit(n);
    if (n.right) rec(n.right);
    if (order === "postorder") visit(n);
    stack.pop();
  };
  rec(root);
  frames.push(snap(`Done: ${name} output is ${out.join(" ")}.`, 1, null, []));
  return frames;
}

// ── practice helpers ──

/** Random distinct keys whose tree has at least one node with two children (so delete questions are interesting). */
function bushyKeys(rng: Rng, n: number): number[] {
  for (let tries = 0; tries < 40; tries++) {
    const keys = rng.distinct(n, 1, 60);
    const t = buildBst(keys);
    if (height(t.root) <= 4 && hasTwoChildNode(t.root)) return keys;
  }
  return [30, 15, 45, 8, 22, 38, 52].slice(0, Math.max(3, n));
}
const hasTwoChildNode = (n: BstNode | null): boolean => !!n && ((!!n.left && !!n.right) || hasTwoChildNode(n.left) || hasTwoChildNode(n.right));
const allNodes = (n: BstNode | null): BstNode[] => (n ? [n, ...allNodes(n.left), ...allNodes(n.right)] : []);
const leftmost = (n: BstNode): BstNode => (n.left ? leftmost(n.left) : n);

const view = (s: BstState): VizFrame => {
  const keys = inorderKeys(s.root);
  return treeFrame(s.root, keys.length ? `${keys.length} keys, ${height(s.root)} levels. Smaller keys go left, larger go right.` : "The tree is empty. Insert a key to start.");
};

/** How much of the tree a failed find looked at. */
const checkedText = (checked: number, total: number) => (checked < total ? `Only ${checked} of ${total} keys were checked.` : total === 1 ? "The one key was checked." : `All ${total} keys were checked: this tree is a single path.`);

export default defineSim<BstState, number[]>({
  slug: "bst",
  title: "Binary search tree",
  category: "trees",
  summary: "Insert, find and delete keys, and walk the tree in the four traversal orders.",
  intro:
    "Every node's left subtree holds smaller keys and its right subtree larger ones, so each comparison rules out one side. That is why find and insert only walk one path from the root.\n\nThe outlined node is the one being **compared**; greyed nodes are the path so far. Deleting a node with two children copies in its **successor** (the smallest key on its right), drawn dark, and then removes the successor.",
  kind: "structure",
  keywords: ["bst", "binary tree", "traversal", "inorder", "successor"],
  complexity: [
    { label: "Find, insert, delete", value: "O(h)", note: "h is the height: one comparison per level." },
    { label: "Balanced tree", value: "O(log n)", note: "Random insert order usually stays close to this." },
    { label: "Worst case", value: "O(n)", note: "Sorted inserts build a single long path." },
    { label: "Traversal", value: "O(n)", note: "Every node is output once." },
    { label: "Space", value: "O(n)" },
  ],
  input: numbersInput({
    label: "Keys to insert",
    minLen: 0,
    maxLen: 15,
    min: 0,
    max: 99,
    distinct: true,
    randomLen: [6, 10],
    default: "50, 30, 70, 20, 40, 60, 80, 35",
    presets: [
      { label: "Balanced", text: "50, 30, 70, 20, 40, 60, 80, 35" },
      { label: "Sorted inserts (a path)", text: "10, 20, 30, 40, 50" },
      { label: "Zig-zag", text: "50, 10, 40, 20, 30" },
      { label: "Empty tree", text: "" },
    ],
  }),
  init: (keys) => buildBst(keys),
  view,
  // pre-order keys identify a BST's shape exactly
  snapshot: (s) => preorderKeys(s.root),
  ops: [
    {
      id: "insert",
      label: "Insert",
      params: [{ id: "x", label: "Key", kind: "number", min: 0, max: 99, default: 45 }],
      run(s, p) {
        const x = p.x as number;
        if (size(s.root) >= MAX_KEYS && !searchPath(s.root, x).hit) return { frames: [], state: s, error: `The tree is full (${MAX_KEYS} keys). Delete one first.` };
        const { frames, hit, done } = descend(s.root, x, { left: 4, right: 5 });
        if (hit) {
          frames.push(treeFrame(s.root, `${x} is already in the tree. A BST keeps each key once, so nothing changes.`, { done: done.slice(0, -1), found: [hit.id] }, { line: 3 }));
          return { frames, state: s, result: "already there" };
        }
        const next = insertKey(s, x);
        const added = `n${s.nextId}`;
        const parent = searchPath(s.root, x).path.at(-1);
        frames.push(treeFrame(next.root, parent ? `Empty spot: ${x} goes here as ${parent.key}'s ${x < parent.key ? "left" : "right"} child.` : `The tree was empty, so ${x} becomes the root.`, { done, swap: [added] }, { line: 6 }));
        return { frames, state: next, result: "inserted" };
      },
    },
    {
      id: "find",
      label: "Find",
      params: [{ id: "x", label: "Key", kind: "number", min: 0, max: 99, default: 35 }],
      enabled: (s) => s.root !== null,
      run(s, p) {
        const x = p.x as number;
        const { frames, hit, done } = descend(s.root, x, { left: 4, right: 5 });
        if (hit) {
          frames.push(treeFrame(s.root, `${x} == ${hit.key}: found it after ${done.length} comparison${done.length === 1 ? "" : "s"}.`, { done: done.slice(0, -1), found: [hit.id] }, { line: 3 }));
          return { frames, state: s, result: "found" };
        }
        frames.push(treeFrame(s.root, `The next spot is empty, so ${x} is not in the tree. ${checkedText(done.length, size(s.root))}`, { done }, { line: 6 }));
        return { frames, state: s, result: "not found" };
      },
    },
    {
      id: "delete",
      label: "Delete",
      params: [{ id: "x", label: "Key", kind: "number", min: 0, max: 99, default: (s) => s.root?.key ?? 50 }],
      enabled: (s) => s.root !== null,
      run(s, p) {
        const x = p.x as number;
        const { frames, hit, done } = descend(s.root, x, { left: 1, right: 1 });
        if (!hit) {
          frames.push(treeFrame(s.root, `${x} is not in the tree, so there is nothing to delete.`, { done }, { line: 1 }));
          return { frames, state: s, result: "not found" };
        }
        const above = done.slice(0, -1);
        frames.push(treeFrame(s.root, `Found ${x}.`, { done: above, removed: [hit.id] }, { line: 1 }));
        // case 1: a leaf
        if (!hit.left && !hit.right) {
          const root = replaceNode(s.root, hit.id, () => null);
          frames.push(treeFrame(s.root, `${x} has no children, so it can simply be removed.`, { done: above, removed: [hit.id] }, { line: 2 }));
          frames.push(treeFrame(root, `Removed ${x}. Nothing else moves.`, { done: above }, { line: 2 }));
          return { frames, state: { ...s, root }, result: "deleted (leaf)" };
        }
        // case 2: one child
        if (!hit.left || !hit.right) {
          const child = (hit.left ?? hit.right)!;
          const root = replaceNode(s.root, hit.id, () => child);
          const why = above.length ? `Every key under ${child.key} is on the same side of ${x}'s parent, so ${child.key} can take ${x}'s place.` : `${x} is the root, so ${child.key} becomes the new root.`;
          frames.push(treeFrame(s.root, `${x} has one child, ${child.key}. ${why}`, { done: above, removed: [hit.id], pivot: [child.id] }, { line: 3 }));
          frames.push(treeFrame(root, `${child.key} moved up into ${x}'s place, with its subtree.`, { done: above, swap: [child.id] }, { line: 3 }));
          return { frames, state: { ...s, root }, result: "deleted (one child)" };
        }
        // case 3: two children: find the successor, the leftmost node of the right subtree
        const walk: BstNode[] = [];
        for (let n: BstNode | null = hit.right; n; n = n.left) walk.push(n);
        walk.forEach((n, i) => {
          const more = n.left !== null;
          frames.push(
            treeFrame(s.root, i === 0 ? `${x} has two children. Its replacement is the smallest key larger than ${x}: step right once to ${n.key}${more ? ", then keep going left" : ""}.` : more ? `${n.key} has a left child, so keep going left.` : `${n.key} has no left child.`, { done: [...above, ...walk.slice(0, i).map((m) => m.id)], removed: [hit.id], compare: [n.id] }, { line: 4 }),
          );
        });
        const succ = walk[walk.length - 1];
        frames.push(treeFrame(s.root, `${succ.key} is the successor: the smallest key in ${x}'s right subtree, so it is larger than everything on the left and smaller than everything else on the right.`, { done: above, removed: [hit.id], pivot: [succ.id] }, { line: 4 }));
        const copied = replaceNode(s.root, hit.id, (z) => ({ ...z, key: succ.key }));
        frames.push(treeFrame(copied, `Copy ${succ.key} into the node that held ${x}. Now ${succ.key} appears twice for a moment.`, { done: above, swap: [hit.id], removed: [succ.id] }, { line: 5 }));
        const root = replaceNode(copied, succ.id, (n) => n.right);
        frames.push(treeFrame(root, succ.right ? `Remove the old ${succ.key}: its right child ${succ.right.key} moves up into its spot.` : `Remove the old ${succ.key}: it was a leaf.`, { done: above, swap: [hit.id] }, { line: 6 }));
        return { frames, state: { ...s, root }, result: `deleted (replaced by ${succ.key})` };
      },
    },
    {
      id: "traverse",
      label: "Traverse",
      params: [
        {
          id: "order",
          label: "Order",
          kind: "choice",
          options: (Object.keys(ORDER_NAMES) as Order[]).map((value) => ({ value, label: ORDER_NAMES[value] })),
          default: "inorder",
        },
      ],
      code: (p) => String(p.order),
      enabled: (s) => s.root !== null,
      run(s, p) {
        const order = p.order as Order;
        return { frames: traverseFrames(s.root, order), state: s, result: traversal(s.root, order).join(" ") };
      },
    },
  ],
  code: CODE,
  practice: [
    {
      id: "delete-replace",
      label: "Which node replaces the deleted one",
      generate(rng, difficulty): VizQuestion {
        const keys = bushyKeys(rng, difficulty === 1 ? 6 : difficulty === 2 ? 8 : 10);
        const t = buildBst(keys);
        const nodes = allNodes(t.root);
        const two = nodes.filter((n) => n.left && n.right);
        const one = nodes.filter((n) => (n.left === null) !== (n.right === null));
        const z = difficulty === 1 && one.length ? rng.pick(one) : rng.pick(two);
        const replacement = z.left && z.right ? leftmost(z.right) : (z.left ?? z.right)!;
        const why =
          z.left && z.right
            ? `${z.key} has two children, so it takes its successor: step right to ${z.right.key}, then go left as far as possible to ${replacement.key}.`
            : `${z.key} has only one child, ${replacement.key}, which moves up into its place.`;
        return {
          kind: "pick",
          prompt: `You delete **${z.key}**. A key with two children is replaced by its successor (the next larger key). Which node's key ends up in ${z.key}'s spot? Tap it.`,
          answer: replacement.id,
          explanation: why,
          frame: view(t),
          data: { keys, x: z.key },
        };
      },
    },
    {
      id: "traversal-output",
      label: "Traversal output",
      generate(rng, difficulty): VizQuestion {
        const order: Order = difficulty === 1 ? "inorder" : difficulty === 2 ? "preorder" : rng.pick(["postorder", "levelorder"] as const);
        const keys = rng.distinct(rng.int(5, 7), 1, 60);
        const t = buildBst(keys);
        const out = traversal(t.root, order).join(" ");
        const how = {
          inorder: "In-order visits left subtree, node, right subtree, which in a BST is always ascending order.",
          preorder: "Pre-order outputs a node before either subtree, so the root comes first.",
          postorder: "Post-order outputs a node after both subtrees, so the root comes last.",
          levelorder: "Level-order reads row by row from the top, left to right.",
        }[order];
        return {
          kind: "text",
          prompt: `Type the **${ORDER_NAMES[order].toLowerCase()}** output of this tree, keys separated by spaces.`,
          answer: [out],
          explanation: `${how} Here: ${out}.`,
          frame: view(t),
          data: { keys, order },
        };
      },
    },
    {
      id: "find-path",
      label: "Path to find x",
      generate(rng, difficulty): VizQuestion {
        const keys = rng.distinct(difficulty === 1 ? 6 : 9, 1, 60);
        const t = buildBst(keys);
        // a key deep enough to need a few comparisons; on hard, sometimes one that is missing
        const present = allNodes(t.root).filter((n) => searchPath(t.root, n.key).path.length >= 3);
        let x = present.length ? rng.pick(present).key : keys[keys.length - 1];
        if (difficulty === 3 && rng.chance(0.5)) {
          const missing = Array.from({ length: 61 }, (_, i) => i).filter((k) => !keys.includes(k) && searchPath(t.root, k).path.length >= 3);
          if (missing.length) x = rng.pick(missing);
        }
        const path = searchPath(t.root, x).path.map((n) => String(n.key));
        let options = rng.shuffle(path);
        if (options.every((v, i) => v === path[i])) options = [...options.slice(1), options[0]];
        const found = keys.includes(x);
        return {
          kind: "order",
          prompt: `Put the keys that find(${x}) compares ${x} with in order, first to last.`,
          options,
          answer: path,
          explanation: `Start at the root and go left when ${x} is smaller, right when it is larger: ${path.join(" → ")}${found ? `, where ${x} is found` : `, then an empty spot, so ${x} is not there`}.`,
          frame: view(t),
          data: { keys, x },
        };
      },
    },
  ],
});
