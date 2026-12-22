import type { ConceptLesson } from "../../learn/types.ts";
import type { TreeNode } from "../../learn/widgets/iv/model.ts";
import { TREE_HELP, TREE_SETUP } from "./iv-trees-a.ts";

/** Fenced Python block for lesson prose. */
const py = (code: string) => "~~~python\n" + code.trim() + "\n~~~";
/** Fenced plain-text block (diagrams, tables). */
const txt = (code: string) => "~~~text\n" + code.replace(/^\n+|\s+$/g, "") + "\n~~~";
/** Paragraphs joined with blank lines. */
const P = (...paras: string[]) => paras.join("\n\n");

/** A binary-tree node whose id is its label. */
const b = (id: string, parent?: string, side?: "L" | "R"): TreeNode => (parent ? { id, label: id, parent, side } : { id, label: id });
/** An n-ary tree node (2-4 trees): no side, so the layout spreads the children. */
const m = (id: string, label: string, parent?: string): TreeNode => (parent ? { id, label, parent } : { id, label });

// ── AVL ──
const AVL_SETUP = `class Node:
    def __init__(self, key):
        self.key = key
        self.left = None
        self.right = None
        self.height = 1

def h(node):
    return node.height if node else 0

def update(node):
    node.height = 1 + max(h(node.left), h(node.right))

def bf(node):
    return h(node.left) - h(node.right)

def rotate_right(y):
    x = y.left
    y.left = x.right
    x.right = y
    update(y)
    update(x)
    return x

def rotate_left(x):
    y = x.right
    x.right = y.left
    y.left = x
    update(x)
    update(y)
    return y

def inorder(node):
    return inorder(node.left) + [node.key] + inorder(node.right) if node else []

def preorder(node):
    return [node.key] + preorder(node.left) + preorder(node.right) if node else []

def avl_problem(node):
    if node is None:
        return None
    for child in (node.left, node.right):
        p = avl_problem(child)
        if p:
            return p
    want = 1 + max(h(node.left), h(node.right))
    if node.height != want:
        return f"node {node.key} stores height {node.height} but its real height is {want} (call update)"
    if abs(bf(node)) > 1:
        return f"node {node.key} has balance factor {bf(node)}"
    return None
`;

const AVL0 = [b("20"), b("10", "20", "L"), b("30", "20", "R"), b("25", "30", "L")];
const AVL1 = [...AVL0, b("27", "25", "R")];
const AVL2 = [b("20"), b("10", "20", "L"), b("30", "20", "R"), b("27", "30", "L"), b("25", "27", "L")];
const AVL3 = [b("20"), b("10", "20", "L"), b("27", "20", "R"), b("25", "27", "L"), b("30", "27", "R")];
const REBAL_CODE = [
  "def rebalance(n):",
  "    update(n)",
  "    if bf(n) > 1:                  # left-heavy",
  "        if bf(n.left) < 0:         # left child leans right",
  "            n.left = rotate_left(n.left)",
  "        return rotate_right(n)",
  "    if bf(n) < -1:                 # right-heavy",
  "        if bf(n.right) > 0:",
  "            n.right = rotate_right(n.right)",
  "        return rotate_left(n)",
  "    return n",
];

// ── 2-4 trees ──
const T24_0 = [m("r", "20 45 70"), m("a", "5 10", "r"), m("b", "30 40", "r"), m("c", "50 60", "r"), m("d", "80 90 95", "r")];
const T24_1 = [m("r", "20 45 70"), m("a", "5 10", "r"), m("b", "30 40", "r"), m("c", "50 60", "r"), m("d", "80 90 95 99", "r")];
const T24_2 = [m("r", "20 45 70 95"), m("a", "5 10", "r"), m("b", "30 40", "r"), m("c", "50 60", "r"), m("d", "80 90", "r"), m("e", "99", "r")];
const T24_3 = [
  m("R", "70"),
  m("r", "20 45", "R"),
  m("s", "95", "R"),
  m("a", "5 10", "r"),
  m("b", "30 40", "r"),
  m("c", "50 60", "r"),
  m("d", "80 90", "s"),
  m("e", "99", "s"),
];
const SPLIT_CODE = [
  "insert key into its leaf (keys stay sorted)",
  "while node has 4 keys:",
  "    up = node.keys[2]",
  "    left, right = node.keys[:2], node.keys[3:]",
  "    if node is the root: make a new root [up]",
  "    else: put up into the parent, between left and right",
  "    node = node.parent",
];

const B24_SETUP = `from bisect import bisect_left

class BNode:
    def __init__(self, keys, children=None):
        self.keys = keys
        self.children = children or []

def levels(root):
    out, level = [], [root] if root else []
    while level:
        out.append([n.keys for n in level])
        level = [c for n in level for c in n.children]
    return out

def problem24(root):
    leaf_depths = set()
    def walk(n, lo, hi, depth):
        if not 1 <= len(n.keys) <= 3:
            return f"node {n.keys} holds {len(n.keys)} keys (a 2-4 node holds 1 to 3)"
        if n.keys != sorted(n.keys) or any(not (lo < k < hi) for k in n.keys):
            return f"node {n.keys} is out of order"
        if not n.children:
            leaf_depths.add(depth)
            return None
        if len(n.children) != len(n.keys) + 1:
            return f"node {n.keys} has {len(n.children)} children; it needs {len(n.keys) + 1}"
        bounds = [lo] + n.keys + [hi]
        for i, c in enumerate(n.children):
            p = walk(c, bounds[i], bounds[i + 1], depth + 1)
            if p:
                return p
        return None
    p = walk(root, float("-inf"), float("inf"), 0)
    if p:
        return p
    if len(leaf_depths) > 1:
        return f"leaves sit at different depths {sorted(leaf_depths)}"
    return None

def all_keys(n):
    if not n.children:
        return list(n.keys)
    out = []
    for i, c in enumerate(n.children):
        out += all_keys(c)
        if i < len(n.keys):
            out.append(n.keys[i])
    return out
`;

// ── Splay ──
const SPLAY0 = [b("50"), b("30", "50", "L"), b("60", "50", "R"), b("20", "30", "L"), b("40", "30", "R"), b("10", "20", "L")];
const SPLAY1 = [b("30"), b("20", "30", "L"), b("50", "30", "R"), b("10", "20", "L"), b("40", "50", "L"), b("60", "50", "R")];
const SPLAY2 = [b("20"), b("10", "20", "L"), b("30", "20", "R"), b("50", "30", "R"), b("40", "50", "L"), b("60", "50", "R")];
const SPLAY3 = [b("20"), b("10", "20", "L"), b("40", "20", "R"), b("30", "40", "L"), b("50", "40", "R"), b("60", "50", "R")];
const SPLAY4 = [b("40"), b("20", "40", "L"), b("50", "40", "R"), b("10", "20", "L"), b("30", "20", "R"), b("60", "50", "R")];
const SPLAY_CODE = [
  "def splay(x):",
  "    while x.parent is not None:",
  "        p, g = x.parent, x.parent.parent",
  "        if g is None:                       # zig",
  "            rotate_up(x)",
  "        elif (g.left is p) == (p.left is x):  # zig-zig",
  "            rotate_up(p)",
  "            rotate_up(x)",
  "        else:                               # zig-zag",
  "            rotate_up(x)",
  "            rotate_up(x)",
];
const SPLAY_SETUP = `class Node:
    def __init__(self, key, parent=None):
        self.key = key
        self.left = None
        self.right = None
        self.parent = parent

def rotate_up(x):
    p = x.parent
    g = p.parent
    if p.left is x:
        p.left = x.right
        if x.right:
            x.right.parent = p
        x.right = p
    else:
        p.right = x.left
        if x.left:
            x.left.parent = p
        x.left = p
    p.parent = x
    x.parent = g
    if g is not None:
        if g.left is p:
            g.left = x
        else:
            g.right = x

def build(keys):
    root = None
    for k in keys:
        if root is None:
            root = Node(k)
            continue
        node = root
        while True:
            side = "left" if k < node.key else "right"
            child = getattr(node, side)
            if child is None:
                setattr(node, side, Node(k, node))
                break
            node = child
    return root

def find_last(root, key):
    node, last = root, None
    while node:
        last = node
        if key == node.key:
            break
        node = node.left if key < node.key else node.right
    return last

def preorder(node):
    return [node.key] + preorder(node.left) + preorder(node.right) if node else []

def links_problem(node, lo=float("-inf"), hi=float("inf")):
    if node is None:
        return None
    if not lo < node.key < hi:
        return f"{node.key} is on the wrong side of an ancestor"
    for child in (node.left, node.right):
        if child is not None and child.parent is not node:
            return f"{child.key}.parent should be {node.key}"
    return links_problem(node.left, lo, node.key) or links_problem(node.right, node.key, hi)
`;

/** Lessons 1 to 3 of "Balanced search trees". */
export const ivBalancedLessonsA: ConceptLesson[] = [
  // ─────────────────────────────── 1. AVL ───────────────────────────────
  {
    id: "fnd-iv-balanced-1-avl",
    title: "AVL trees and rotations",
    summary: "Balance factors, the four rotation cases, and why an AVL tree never gets taller than about 1.44 log n.",
    minutes: 15,
    xp: 80,
    level: "Intermediate",
    steps: [
      {
        kind: "explain",
        title: "A search tree that fixes itself",
        body: P(
          "A plain binary search tree is only fast while it is bushy. Insert keys in sorted order and it turns into a path: every lookup walks all n nodes. A **self-balancing** tree does a little repair work after each change so the height stays O(log n).",
          "An **AVL tree** is the oldest one. Every node stores its height (a leaf has height 1, an empty child 0), and the rule is: at every node, the heights of the left and right subtrees differ by at most 1. The difference `height(left) - height(right)` is the node's **balance factor**, so it must be -1, 0 or +1.",
          "After a normal BST insert, walk back up the path, updating heights. The first node whose balance factor reaches **+2 or -2** gets a **rotation**, a local re-link that keeps the in-order sequence but moves one child up:",
          txt(`
case          shape at the bad node     fix
left-left     leans left, child left    rotate right at the node
right-right   leans right, child right  rotate left at the node
left-right    leans left, child right   rotate left at the child, then right
right-left    leans right, child left   rotate right at the child, then left
`),
          "A rotation touches three pointers and two heights, so it is O(1). An insert needs at most one single or double rotation; a delete may need one per level, still O(log n). The worst AVL tree of height h has about φ^h nodes (φ ≈ 1.618), which is where the **1.44 log₂ n** height bound comes from.",
          "**How to spot it:** you are asked why a sorted map (Java `TreeMap`, C++ `std::map`) is O(log n), to *rotate* a tree, to keep a BST *balanced* under inserts, or to *check if a tree is height-balanced*. Interviews rarely make you code a whole AVL tree, but rotations and the balance check come up often.",
          "**Pitfalls:** update the lower node's height before the upper one after a rotation (the old parent is now the child); a zig-zag shape needs the **double** rotation, a single one just mirrors the bend; and use one height convention throughout (empty = 0 here).",
        ),
      },
      {
        kind: "question",
        title: "Insert 27",
        body: "Badges show balance factors. Step through the insert and answer the picks.",
        widget: {
          type: "iv-trace",
          props: {
            title: "One insert, one double rotation",
            frames: [
              { tree: { nodes: AVL0, badges: { "20": "bf -1", "10": "bf 0", "30": "bf +1", "25": "bf 0" } }, code: REBAL_CODE, note: "Every balance factor is -1, 0 or +1, so this is a valid AVL tree. Insert 27 the BST way first.", pick: { prompt: "27 hangs under which node?", answer: "25" } },
              { tree: { nodes: AVL1, done: ["20", "30"], roles: { swap: ["27"] }, badges: { "27": "bf 0", "25": "bf -1" } }, line: 2, note: "27 is 25's right child. Now walk back up the path, calling `rebalance` on each node.", pick: { prompt: "Walking up from 27, which node is the first one out of balance?", answer: "30" } },
              { tree: { roles: { compare: ["30"] }, badges: { "25": "bf -1", "30": "bf +2", "20": "bf -2" } }, line: 3, note: "30 has a left subtree of height 2 and nothing on the right: bf +2. (20 is off too, but the lowest bad node is fixed first.)" },
              { tree: { roles: { compare: ["30"], pivot: ["25"] }, badges: { "25": "bf -1", "30": "bf +2" } }, line: 4, note: "Its left child 25 leans the other way (bf -1). This is the **left-right** case: a single right rotation would only move the bend." },
              { tree: { nodes: AVL2, roles: { swap: ["27", "25"], compare: ["30"] }, badges: { "27": "bf +1", "25": "bf 0", "30": "bf +2" } }, line: 5, note: "Rotate left at 25: 27 moves up and 25 becomes its left child. Now 30, 27, 25 lean the same way.", pick: { prompt: "After the next rotation, which node is on top of this subtree?", answer: "27" } },
              { tree: { nodes: AVL3, roles: { swap: ["27"] }, badges: { "20": "bf -1", "27": "bf 0", "25": "bf 0", "30": "bf 0", "10": "bf 0" } }, line: 6, note: "Rotate right at 30: 27 is the subtree's root, with 25 and 30 below. The subtree is height 2 again, so 20 is back to bf -1." },
              { tree: { roles: { sorted: ["20", "10", "27", "25", "30"] } }, line: 11, note: "Fixed with one double rotation. An insert never needs more: the repaired subtree has the height it had before." },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer the three picks.", hint: "Balance factor = left height minus right height. Fix the lowest node where it reaches +2 or -2." },
        explanation: "The new key goes in like a BST insert, then heights are updated bottom-up. At 30 the tree leaned left while 30's left child leaned right, so the fix was a **left rotation at the child, then a right rotation at 30**. In-order stayed 10, 20, 25, 27, 30 throughout.",
      },
      {
        kind: "question",
        title: "Rotate it yourself",
        body: "The lab below starts from the keys 40, 20, 60, 10, 30. Insert a key that unbalances it and step through the fix.",
        widget: {
          type: "viz-lab",
          props: {
            sim: "avl",
            input: "40, 20, 60, 10",
            ops: [{ op: "insert", params: { x: 30 } }],
            allow: ["insert", "delete"],
            task: "Insert **5**: which case is it? Then insert **70, 80, 90** in turn and name each rotation before you step through it.",
          },
        },
        question: { type: "widget", goal: { ran: "insert" }, prompt: "Insert at least one key and step through the rebalancing.", hint: "5 goes below 10. Check 20 and then 40: which one reaches +2, and which way does its left child lean?" },
        explanation: "Inserting 5 makes 40 left-heavy with a left-leaning child: the **left-left** case, one right rotation at 40, and 20 becomes the root. The sorted run 70, 80, 90 gives right-right cases: left rotations keep the height at O(log n) where a plain BST would grow a path.",
      },
      {
        kind: "question",
        title: "Which rotation?",
        body: "Into an empty AVL tree you insert 50, then 40, then 45. What fixes the tree?",
        question: {
          type: "choice",
          options: ["A single right rotation at 50", "A single left rotation at 40", "Left at 40, then right at 50", "Nothing: the tree is still balanced"],
          answer: 2,
          feedback: {
            0: "45 is on the inner side of 40, so a single right rotation at 50 leaves a bend the other way: 40 on top, 50 below, 45 under 50.",
            1: "That straightens the bend, but 50 is still left-heavy afterwards; one more rotation is needed.",
            3: "50 has a left subtree of height 2 and no right subtree: bf +2.",
          },
          hint: "50 leans left, and its left child 40 leans right. That zig-zag shape is one of the double-rotation cases.",
        },
        explanation: "The shape 50 → 40 → 45 is **left-right**. Rotate left at 40 (45 moves up), giving the straight line 50 → 45 → 40, then rotate right at 50. 45 ends up as the root with 40 and 50 as children.",
      },
      {
        kind: "question",
        title: "The skinniest AVL tree",
        body: "A single node has height 1. What is the fewest number of keys an AVL tree of **height 5** can hold? Work it out.",
        question: { type: "number", answer: 12, unit: "keys", hint: "The sparsest tree of height h is a root, a sparsest tree of height h − 1 on one side and of height h − 2 on the other. Start from 1 key (height 1) and 2 keys (height 2)." },
        explanation: "N(h) = N(h − 1) + N(h − 2) + 1: N(1) = 1, N(2) = 2, N(3) = 4, N(4) = 7, **N(5) = 12**. That grows like the Fibonacci numbers, about 1.618^h, so a tree with n keys has height at most about 1.44 log₂ n.",
      },
      {
        kind: "question",
        title: "Fill in a right rotation",
        body: "Complete `rotate_right(y)`: y's left child x moves up, and x's old right subtree moves across to y.",
        question: {
          type: "blanks",
          language: "python",
          code: `def rotate_right(y):
    x = y.___
    y.left = x.___
    x.right = ___
    update(y)
    update(x)
    return x`,
          answers: [["left"], ["right"], ["y"]],
          options: ["left", "right", "x", "y", "None"],
          hint: "x is y's left child. The keys in x's right subtree are bigger than x and smaller than y, so they can sit on y's left.",
        },
        explanation: "x comes up from `y.left`; its right subtree (keys between x and y) becomes y's new left; then y hangs to the right of x. `update(y)` runs before `update(x)` because y is now the child, and x's height depends on it.",
      },
      {
        kind: "code",
        title: "Is it height-balanced?",
        body: P(
          "Write `balanced_height(root)`: the tree's height (empty = 0, one node = 1) if **every** node's subtrees differ in height by at most 1, otherwise `-1`. Do it in one O(n) pass: each call returns its subtree's height, or -1 as soon as anything below is off.",
          TREE_HELP,
        ),
        language: "python",
        setup: TREE_SETUP,
        starter: `def balanced_height(root):
    # return the height, or -1 if any node is unbalanced
    pass
`,
        solution: `def balanced_height(root):
    if root is None:
        return 0
    left = balanced_height(root.left)
    if left == -1:
        return -1
    right = balanced_height(root.right)
    if right == -1 or abs(left - right) > 1:
        return -1
    return 1 + max(left, right)
`,
        tests: [
          { id: "t1", description: "small balanced trees", assertionCode: `_r = balanced_height(build([2, 1, 3]))
assert _r == 2, f"[2, 1, 3] is balanced with height 2, got {_r}"
_r = balanced_height(build([1, 2, 3, 4, 5, 6, 7, 8]))
assert _r == 4, f"[1..8] in level order is balanced with height 4, got {_r}"` },
          { id: "t2", description: "empty tree and a path", assertionCode: `_r = balanced_height(None)
assert _r == 0, f"an empty tree has height 0, got {_r}"
_r = balanced_height(build([1, None, 2, None, 3]))
assert _r == -1, f"1 -> 2 -> 3 down the right is not balanced, got {_r}"` },
          { id: "t3", description: "the root looks fine, a child does not", assertionCode: `_r = balanced_height(build([1, 2, 3, 4, None, 5, 6, 7]))
assert _r == -1, f"node 2 has a left subtree of height 2 and no right one, so expected -1, got {_r}"` },
        ],
        hints: ["Return 0 for `None`. Get the left height; if it is -1, pass -1 straight up.", "If either side is -1 or `abs(left - right) > 1` return -1, otherwise `1 + max(left, right)`."],
      },
      {
        kind: "code",
        title: "AVL insert",
        body: P(
          "Write `insert(node, key)` for an AVL tree: insert like a BST (ignore a key that is already there), then rebalance on the way back up, and return the new root of the subtree.",
          "Loaded for you: `Node(key)` with `.left`, `.right` and `.height` (a new node has height 1), `h(node)` (0 for `None`), `update(node)`, `bf(node)` (left height minus right height), `rotate_left(x)` and `rotate_right(y)` (each returns the subtree's new root), plus `inorder`, `preorder` and `avl_problem(root)` for the tests.",
          py(`
root = None
for k in [20, 10, 30, 25, 27]:
    root = insert(root, k)
preorder(root)   # [20, 10, 27, 25, 30]
`),
        ),
        language: "python",
        setup: AVL_SETUP,
        starter: `def insert(node, key):
    # 1. BST insert (return node unchanged if key is already there)
    # 2. update(node), then fix bf(node) == 2 or -2 with rotations
    pass
`,
        solution: `def insert(node, key):
    if node is None:
        return Node(key)
    if key < node.key:
        node.left = insert(node.left, key)
    elif key > node.key:
        node.right = insert(node.right, key)
    else:
        return node
    update(node)
    if bf(node) > 1:
        if bf(node.left) < 0:
            node.left = rotate_left(node.left)
        return rotate_right(node)
    if bf(node) < -1:
        if bf(node.right) > 0:
            node.right = rotate_right(node.right)
        return rotate_left(node)
    return node
`,
        tests: [
          { id: "t1", description: "a right-right case", assertionCode: `root = None
for k in [10, 20, 30]:
    root = insert(root, k)
assert root is not None and preorder(root) == [20, 10, 30], f"10, 20, 30 should rotate to 20 on top, got {None if root is None else preorder(root)}"` },
          { id: "t2", description: "the left-right case from the trace, and a duplicate", assertionCode: `root = None
for k in [20, 10, 30, 25, 27, 27]:
    root = insert(root, k)
_r = None if root is None else preorder(root)
assert _r == [20, 10, 27, 25, 30], f"expected pre-order [20, 10, 27, 25, 30], got {_r}"` },
          { id: "t3", description: "1 to 1023 in sorted order", assertionCode: `root = None
for k in range(1, 1024):
    root = insert(root, k)
assert root is not None, "insert returned None"
_p = avl_problem(root)
assert _p is None, f"not a valid AVL tree: {_p}"
assert inorder(root) == list(range(1, 1024)), "in-order should list 1 to 1023"
assert root.height == 10, f"1023 sorted keys should give a perfect tree of height 10, got {root.height}"` },
          { id: "t4", description: "600 shuffled keys", assertionCode: `import random
_rng = random.Random(5)
_keys = _rng.sample(range(10000), 600)
root = None
for k in _keys:
    root = insert(root, k)
assert root is not None, "insert returned None"
_p = avl_problem(root)
assert _p is None, f"not a valid AVL tree: {_p}"
assert inorder(root) == sorted(_keys), "in-order should be the keys in sorted order"
assert root.height <= 13, f"600 keys fit in height 13 at most (1.44 log2 n), got {root.height}"` },
        ],
        hints: [
          "After the recursive call, `update(node)`. Then if `bf(node) > 1` the left side is too tall: if `bf(node.left) < 0`, first `node.left = rotate_left(node.left)`; then `return rotate_right(node)`.",
          "The right side mirrors it: `bf(node) < -1`, check `bf(node.right) > 0`, and finish with `rotate_left(node)`.",
        ],
      },
      {
        kind: "recap",
        points: [
          "AVL rule: at every node, left and right heights differ by at most 1 (**balance factor** -1, 0 or +1).",
          "Insert like a BST, update heights on the way up, and rotate at the **lowest** node that reaches ±2.",
          "Straight shapes (left-left, right-right) take one rotation; zig-zags (left-right, right-left) take two.",
          "Rotations are O(1) and keep in-order; height stays under about 1.44 log₂ n, so every operation is O(log n).",
        ],
      },
    ],
  },

  // ─────────────────────────────── 2. 2-4 trees and B-trees ───────────────────────────────
  {
    id: "fnd-iv-balanced-2-b-tree",
    title: "2-4 trees and B-trees",
    summary: "Nodes with several keys, splits that grow the tree at the top, and why every database index is a B-tree.",
    minutes: 15,
    xp: 80,
    level: "Intermediate",
    steps: [
      {
        kind: "explain",
        title: "Fat nodes, all leaves level",
        body: P(
          "A **2-4 tree** (also called a 2-3-4 tree) is a search tree whose nodes hold **1, 2 or 3 sorted keys** and have one more child than keys: 2, 3 or 4. The keys split the children's ranges, like signposts: in a node `20 45 70`, the second child holds keys between 20 and 45. And the rule that keeps it balanced: **every leaf is at the same depth**.",
          "**Insert** always goes into a leaf. If the leaf now has 4 keys it **overflows**: split it in two and push one key up into the parent. In this lesson the third key goes up (`a b c d` becomes `a b`, `c` up, `d`); some books push the second, and both work. If the parent overflows too, split again. When the root splits, a new root appears on top: the tree grows **at the top**, which is why all leaves stay level.",
          "**Delete** is the reverse. A leaf that drops to 0 keys borrows from a sibling with a spare key (a **transfer**: the key rotates through the parent) or, if neither sibling can spare one, merges with a sibling and pulls a key down from the parent (a **fusion**), which may cascade up.",
          "A **B-tree** is the same idea with big nodes: up to m − 1 keys and m children, often hundreds. Databases and file systems use them because a node is sized to one **disk page** (4 to 16 KB). Disk and SSD reads cost the same for 1 byte or a page, so the cost of a lookup is the number of levels, and with 500 children per node, 3 or 4 levels cover billions of rows. A red-black tree with the same rows would need about 30 page reads. Most databases use the **B+ tree** variant: rows live only in the leaves and the leaves are chained, so a range scan walks sideways.",
          "**How to spot it:** *database index*, *disk pages*, *why not a binary tree on disk*, *range queries over a huge table*, *file system directory*. Red-black trees are 2-4 trees in disguise (a black node plus its red children is one 2-4 node), so this picture also explains their rules.",
          "**Pitfalls:** splits can travel all the way to the root; in a B-tree with big nodes every other node must stay about half full, and only the root may drop to a single key; and keep children and keys in step (a node with k keys has exactly k + 1 children).",
        ),
      },
      {
        kind: "question",
        title: "Insert 99",
        body: "Step through an insert that splits a leaf and then the root. Tap the leaf, then the key that moves up each time.",
        widget: {
          type: "iv-trace",
          props: {
            title: "Overflow, split, promote",
            lang: "text",
            frames: [
              { tree: { nodes: T24_0, active: ["r"] }, code: SPLIT_CODE, note: "Every leaf is at depth 1. Insert 99: compare it with the root's keys 20, 45, 70.", pick: { prompt: "Which leaf does 99 belong in?", answer: "d" } },
              { tree: { nodes: T24_1, done: ["r"], roles: { removed: ["d"] } }, array: [80, 90, 95, 99], line: 1, note: "99 > 70, so it goes into the last leaf, which now holds 4 keys: one too many.", pick: { prompt: "Which key moves up into the parent?", answer: 2, on: "array" } },
              { tree: { nodes: T24_2, roles: { swap: ["d", "e"], removed: ["r"] } }, array: [20, 45, 70, 95], line: 6, note: "95 goes up; 80 90 and 99 become two leaves. But the root now has 4 keys and overflows too.", pick: { prompt: "Which key moves up this time?", answer: 2, on: "array" } },
              { tree: { nodes: T24_3, roles: { swap: ["R"] } }, array: [70], line: 5, note: "70 becomes a brand-new root with 20 45 and 95 below it. The tree grew one level, at the top." },
              { tree: { roles: { sorted: ["a", "b", "c", "d", "e"] } }, note: "All five leaves are still at the same depth, now 2. That is the whole balancing rule, and splits keep it for free." },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer the three picks.", hint: "Keys guide you down like a BST. When a node has 4 keys, the third one (index 2) goes up." },
        explanation: "Insertion went into a leaf, which overflowed and split, pushing 95 up. The root overflowed in turn and split around 70, creating a new root. Because new levels only ever appear at the top, every leaf stays at the same depth.",
      },
      {
        kind: "question",
        title: "Grow and shrink a 2-4 tree",
        body: "Insert keys until a split cascades to the root, then delete a key from a one-key leaf to see a transfer or a fusion.",
        widget: {
          type: "viz-lab",
          props: {
            sim: "two-four-tree",
            input: "20, 45, 70, 5, 10, 30, 40, 50, 60, 80, 90, 95",
            allow: ["insert", "delete"],
            task: "Insert **99** and watch the split travel up. Then delete keys from a small leaf and say whether its sibling can lend a key.",
          },
        },
        question: { type: "widget", goal: { ran: "delete" }, prompt: "Run at least one delete and step through it.", hint: "A leaf with one key that loses it must borrow from a sibling with 2 or 3 keys, or merge with a sibling and take a key from the parent." },
        explanation: "Inserts split overflowing nodes and push a key up. Deletes do the opposite: a **transfer** rotates a key from a rich sibling through the parent, and a **fusion** merges two small nodes with the parent key between them, which can shrink the tree at the root.",
      },
      {
        kind: "question",
        title: "Why databases pick B-trees",
        body: "A database index could be a red-black tree or a B-tree with hundreds of keys per node. Why is the B-tree the usual choice?",
        question: {
          type: "choice",
          options: [
            "Its lookups compare fewer keys in total",
            "A node fills a disk page, so lookups read few pages",
            "It never has to split or merge nodes",
            "It keeps keys in insertion order for fast scans",
          ],
          answer: 1,
          feedback: {
            0: "It compares about as many keys (searching inside a node still costs log of its size). The saving is in page reads.",
            2: "B-trees split on insert and merge on delete all the time; that is how they stay balanced.",
            3: "Keys are kept sorted, not in insertion order. Range scans are fast because B+ tree leaves are sorted and chained.",
          },
          hint: "Think about what dominates the cost when the tree lives on disk: comparing keys in memory, or fetching nodes.",
        },
        explanation: "Reading one page from disk costs about the same as reading one byte, and it dwarfs comparing keys in memory. A node that fills a page with hundreds of keys makes the tree only 3 or 4 levels deep, so a lookup costs 3 or 4 page reads instead of about 30.",
      },
      {
        kind: "question",
        title: "How many levels?",
        body: "A B+ tree index: every inner node has **1,000** children and every leaf holds **1,000** rows. Counting the root and the leaves, how many levels of nodes do you need for **1 billion** rows?",
        question: { type: "number", answer: 3, unit: "levels", hint: "1 billion rows need a million leaves. How many levels of 1,000-way branching reach a million nodes?" },
        explanation: "1,000,000,000 / 1,000 = 1,000,000 leaves. The root has 1,000 children and those have 1,000,000, so root, one inner level and the leaves make **3** levels: 3 page reads per lookup, and the root usually sits in memory.",
      },
      {
        kind: "question",
        title: "Split a full node",
        body: "Complete the split of an overflowing node: `keys` has 4 entries, and the third one moves up.",
        question: {
          type: "blanks",
          language: "python",
          code: `def split(keys, children):
    mid = ___ // 2
    up = keys[mid]
    left = BNode(keys[:mid], children[:mid + 1])
    right = BNode(keys[___:], children[mid + 1:])
    return up, left, right`,
          answers: [["len(keys)"], ["mid + 1", "mid+1"]],
          options: ["len(keys)", "len(children)", "mid", "mid + 1", "mid - 1"],
          hint: "With 4 keys the middle index is 2. The promoted key belongs to neither half, so the right half starts just after it.",
        },
        explanation: "`len(keys) // 2` is 2 for a 4-key node, so `keys[2]` goes up. The left half keeps `keys[:2]` and its 3 children; the right half takes `keys[3:]` with the remaining children. Every key and child lands in exactly one place.",
      },
      {
        kind: "code",
        title: "Search a B-tree",
        body: P(
          "Write `find(node, key)` for a B-tree made of `BNode(keys, children)` nodes (`children` is empty in a leaf). Return a pair `(found, visited)`: whether the key is there, and how many nodes the search looked at.",
          "Inside a node use `bisect_left(node.keys, key)` (already imported) to find the first key that is ≥ `key`: either it is the key, or it tells you which child to go down.",
          py(`
root = BNode([20, 45], [BNode([5, 10]), BNode([30]), BNode([50, 60, 70])])
find(root, 60)   # (True, 2)
find(root, 25)   # (False, 2)
`),
        ),
        language: "python",
        setup: B24_SETUP,
        starter: `def find(node, key):
    visited = 0
    # loop: count the node, bisect, check for a hit, else go down
    pass
`,
        solution: `def find(node, key):
    visited = 0
    while node is not None:
        visited += 1
        i = bisect_left(node.keys, key)
        if i < len(node.keys) and node.keys[i] == key:
            return True, visited
        if not node.children:
            return False, visited
        node = node.children[i]
    return False, visited
`,
        tests: [
          { id: "t1", description: "hits in the root and in a leaf", assertionCode: `root = BNode([20, 45], [BNode([5, 10]), BNode([30]), BNode([50, 60, 70])])
_r = find(root, 45)
assert _r == (True, 1), f"45 is in the root: expected (True, 1), got {_r}"
_r = find(root, 60)
assert _r == (True, 2), f"60 is in the last leaf: expected (True, 2), got {_r}"` },
          { id: "t2", description: "misses", assertionCode: `root = BNode([20, 45], [BNode([5, 10]), BNode([30]), BNode([50, 60, 70])])
for k in (1, 25, 99):
    _r = find(root, k)
    assert _r == (False, 2), f"{k} is not there; the search ends in a leaf: expected (False, 2), got {_r}"` },
          { id: "t3", description: "a three-level tree with wide nodes", assertionCode: `leaves = [BNode([i * 10 + j for j in range(1, 10)]) for i in range(100)]
inner = [BNode([i * 100 + k * 10 for k in range(1, 10)], leaves[i * 10:(i + 1) * 10]) for i in range(10)]
root = BNode([100 * i for i in range(1, 10)], inner)
_r = find(root, 777)
assert _r == (True, 3), f"777 is in a leaf on level 3: expected (True, 3), got {_r}"
_r = find(root, 500)
assert _r == (True, 1), f"500 is a root key: expected (True, 1), got {_r}"
_r = find(root, 1000)
assert _r == (False, 3), f"1000 is not there: expected (False, 3), got {_r}"` },
        ],
        hints: ["`i = bisect_left(node.keys, key)`; if `i < len(node.keys)` and `node.keys[i] == key` you found it.", "Otherwise stop in a leaf (`not node.children`), or continue with `node = node.children[i]`."],
      },
      {
        kind: "code",
        title: "Insert into a 2-4 tree",
        body: P(
          "Write `insert(root, key)` for a 2-4 tree and return the root (it changes when the root splits). Keys are distinct. An empty tree is `None`.",
          "A clean way: a recursive helper that inserts below a node and returns `None`, or `(up_key, right_node)` when that node split. The caller puts `up_key` into its own keys and `right_node` into its children, then checks itself for overflow. A node with 4 keys keeps `keys[:2]`, sends `keys[2]` up, and gives `keys[3:]` (and the last two children) to a new right node.",
          "Loaded for you: `BNode(keys, children=None)`, `bisect_left`, and for the tests `levels(root)` (keys level by level), `problem24(root)` and `all_keys(root)`.",
          py(`
root = None
for k in range(1, 11):
    root = insert(root, k)
levels(root)   # [[[3, 6, 9]], [[1, 2], [4, 5], [7, 8], [10]]]
`),
        ),
        language: "python",
        setup: B24_SETUP,
        starter: `def insert(root, key):
    # insert into a leaf, split nodes with 4 keys, and grow a new root if needed
    pass
`,
        solution: `def _insert(node, key):
    i = bisect_left(node.keys, key)
    if not node.children:
        node.keys.insert(i, key)
    else:
        split = _insert(node.children[i], key)
        if split:
            up, right = split
            node.keys.insert(i, up)
            node.children.insert(i + 1, right)
    if len(node.keys) < 4:
        return None
    up = node.keys[2]
    right = BNode(node.keys[3:], node.children[3:])
    node.keys = node.keys[:2]
    node.children = node.children[:3]
    return up, right

def insert(root, key):
    if root is None:
        return BNode([key])
    split = _insert(root, key)
    if split:
        up, right = split
        return BNode([up], [root, right])
    return root
`,
        tests: [
          { id: "t1", description: "1 to 10 in order", assertionCode: `root = None
for k in range(1, 11):
    root = insert(root, k)
_r = levels(root)
assert _r == [[[3, 6, 9]], [[1, 2], [4, 5], [7, 8], [10]]], f"expected [[[3, 6, 9]], [[1, 2], [4, 5], [7, 8], [10]]], got {_r}"` },
          { id: "t2", description: "the trace: 99 splits a leaf and then the root", assertionCode: `root = None
for k in [20, 45, 70, 5, 10, 30, 40, 50, 60, 80, 90, 95, 99]:
    root = insert(root, k)
_r = levels(root)
_want = [[[70]], [[20, 45], [95]], [[5, 10], [30, 40], [50, 60], [80, 90], [99]]]
assert _r == _want, f"expected {_want}, got {_r}"` },
          { id: "t3", description: "2,000 shuffled keys", assertionCode: `import random
_keys = random.Random(3).sample(range(100000), 2000)
root = None
for k in _keys:
    root = insert(root, k)
assert root is not None, "insert returned None"
_p = problem24(root)
assert _p is None, f"not a valid 2-4 tree: {_p}"
assert all_keys(root) == sorted(_keys), "the tree should hold exactly the inserted keys, in order"
assert len(levels(root)) <= 11, f"2,000 keys need at most 11 levels, got {len(levels(root))}"` },
        ],
        hints: [
          "In the helper: `i = bisect_left(node.keys, key)`. In a leaf insert the key at `i`; otherwise recurse into `node.children[i]` and, if it split, insert `up` at keys index `i` and `right` at children index `i + 1`.",
          "In `insert`, if the root split, return `BNode([up], [root, right])`: the only place the tree gets taller.",
        ],
      },
      {
        kind: "recap",
        points: [
          "2-4 tree: 1 to 3 sorted keys per node, one more child than keys, and **every leaf at the same depth**.",
          "Insert into a leaf; a 4-key node **splits** and pushes a key up. Root splits are the only way the tree grows.",
          "Delete borrows from a sibling (**transfer**) or merges with one (**fusion**), possibly up to the root.",
          "B-trees are the same with page-sized nodes: a few levels cover billions of rows, so lookups cost a few disk reads.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 3. Splay trees ───────────────────────────────
  {
    id: "fnd-iv-balanced-3-splay-tree",
    title: "Splay trees and amortised cost",
    summary: "Move every accessed key to the root with zig, zig-zig and zig-zag, and why that costs O(log n) on average over any sequence.",
    minutes: 15,
    xp: 90,
    level: "Advanced",
    steps: [
      {
        kind: "explain",
        title: "Pull what you touch to the top",
        body: P(
          "A **splay tree** is a binary search tree with no balance information at all. Instead, after every find, insert or delete it **splays** the node it touched: a series of rotations that brings that node to the root. Recently used keys gather near the top, which makes it a natural fit for caches and for access patterns where a few keys are hot.",
          "Splaying moves x up two levels at a time, looking at its parent p and grandparent g:",
          txt(`
zig       p is the root              rotate x over p
zig-zig   x and p are both left      rotate p over g first,
          (or both right) children   then x over p
zig-zag   one left, one right        rotate x over p, then
                                     x over g (like AVL's double)
`),
          "The zig-zig order matters. Rotating x up twice instead would also reach the root, but would leave a long path long. Rotating the grandparent first roughly **halves the depth** of every node on the path, and that is what pays for the next accesses.",
          "One operation can cost O(n): insert 1, 2, 3, … in order and the tree becomes a path. But the bill is settled over time: any sequence of m operations on a tree of n keys costs **O(m log n)** in total, so each one costs O(log n) **amortised**. The proof gives the tree a potential (the sum of log subtree sizes); a slow access that walks a long path also flattens it, releasing the potential that paid for it.",
          "**How to spot it:** *amortised O(log n)*, *recently accessed items should be fast*, *self-adjusting*, a sequence of operations where some keys repeat a lot, or a question asking for the difference between worst-case and amortised bounds.",
          "**Pitfalls:** a **failed** find still splays the last node it visited, otherwise repeated misses on a long path stay slow; reads change the tree, so concurrent readers need locks; and one operation can be slow, so avoid splay trees where every single request has a deadline.",
        ),
      },
      {
        kind: "question",
        title: "Splay 20, then 40",
        body: "Step through two accesses. The outlined node is being splayed.",
        widget: {
          type: "iv-trace",
          props: {
            title: "Zig-zig, zig-zag, zig",
            frames: [
              { tree: { nodes: SPLAY0, done: ["50", "30"], roles: { compare: ["20"] } }, code: SPLAY_CODE, note: "Find 20: the path is 50, 30, 20. 20 is a left child of 30, and 30 a left child of 50.", pick: { prompt: "Zig-zig rotates the grandparent's edge first. Which node rotates up first?", answer: "30" } },
              { tree: { nodes: SPLAY1, roles: { swap: ["30"], compare: ["20"] } }, line: 7, note: "30 rotated over 50. Now rotate 20 over 30." },
              { tree: { nodes: SPLAY2, roles: { found: ["20"] } }, line: 8, note: "20 is the root. 10 and 20 moved up; 40 went down one level, to depth 3." },
              { tree: { done: ["20", "30", "50"], roles: { compare: ["40"] } }, line: 3, note: "Find 40: the path is 20, 30, 50, 40. 40 is a left child, its parent 50 a right child.", pick: { prompt: "This is a zig-zag. Which node becomes 40's left child?", answer: "30" } },
              { tree: { nodes: SPLAY3, roles: { swap: ["40"] } }, line: 10, note: "Two rotations of 40: it takes 30's place under 20, with 30 and 50 as its children." },
              { tree: { roles: { compare: ["40"] } }, line: 4, note: "40's parent 20 is the root, so one zig is left.", pick: { prompt: "After the zig, which node is 30's parent?", answer: "20" } },
              { tree: { nodes: SPLAY4, roles: { found: ["40"] } }, line: 5, note: "40 is the root. Both accesses ended with the key on top, so finding it again costs one comparison." },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer the three picks.", hint: "Same-side child and parent: zig-zig, rotate the parent first. Opposite sides: zig-zag, rotate x twice. Parent is the root: one zig." },
        explanation: "20 was a left child of a left child (**zig-zig**): 30 rotated over 50, then 20 over 30. 40 was a left child of a right child (**zig-zag**): it rotated over 50 and then over 30. One **zig** over the root finished it.",
      },
      {
        kind: "question",
        title: "Splay in the lab",
        body: "The lab holds the trace's starting tree (inserts splay too, so the keys go in as 10, 20, 40, 60, 30, 50 to build that shape). Find keys and watch which case each step uses.",
        widget: {
          type: "viz-lab",
          props: {
            sim: "splay-tree",
            input: "10, 20, 40, 60, 30, 50",
            allow: ["find", "insert", "delete"],
            task: "Find **10**: how many steps, and of which kind? Then find **35**, which is not there, and see which node gets splayed.",
          },
        },
        question: { type: "widget", goal: { ran: "find" }, prompt: "Run at least one find and step through the splay.", hint: "Before each step, look at the node, its parent and its grandparent: same side or opposite sides?" },
        explanation: "Finding 10 (depth 3) takes a zig-zig and a zig. A miss on 35 ends at 40, the last node on its path, and splays that: a miss pays for itself the same way a hit does.",
      },
      {
        kind: "question",
        title: "Name the step",
        body: "x is the **right** child of p, and p is the **left** child of g. What does the splay do next?",
        question: {
          type: "choice",
          options: ["Zig: rotate x over p and stop", "Zig-zig: rotate p over g, then x over p", "Rotate p over g, then rotate g away", "Zig-zag: rotate x over p, then over g"],
          answer: 3,
          feedback: {
            0: "Zig only applies when p is the root; here g is above p.",
            1: "Zig-zig is for a child and parent on the same side. Here they are on opposite sides.",
            2: "Splaying always moves x up; it never rotates g on its own.",
          },
          hint: "Compare the sides: x hangs right, p hangs left.",
        },
        explanation: "Opposite sides make a **zig-zag**: rotate x over p, which straightens the bend and puts x right under g, then rotate x over g. x ends up with p and g as its two children.",
      },
      {
        kind: "question",
        title: "The bad case",
        body: "You insert 1, 2, 3, 4, 5, 6, 7 in that order into an empty splay tree (each insert splays the new key to the root). Then you call `find(1)`. How many nodes does that find look at before it starts splaying?",
        question: { type: "number", answer: 7, unit: "nodes", hint: "Each new key is bigger than the root, so it goes in as the root's right child and one zig lifts it over the root. What shape does that leave?" },
        explanation: "Every insert is a zig, so the old root slides down to the left: the tree is the path 7, 6, 5, 4, 3, 2, 1 and `find(1)` looks at all **7**. That one find is O(n), but the 7 inserts were O(1) each, and the zig-zigs that bring 1 up roughly halve the path, so the total stays O(m log n).",
      },
      {
        kind: "question",
        title: "The zig-zig order",
        body: "Fill in the two rotations of the zig-zig case. `rotate_up(v)` rotates v over its parent.",
        question: {
          type: "blanks",
          language: "python",
          code: `while x.parent is not None:
    p, g = x.parent, x.parent.parent
    if g is None:
        rotate_up(x)
    elif (g.left is p) == (p.left is x):
        rotate_up(___)
        rotate_up(___)
    else:
        rotate_up(x)
        rotate_up(x)`,
          answers: [["p"], ["x"]],
          options: ["x", "p", "g"],
          hint: "In a zig-zig the grandparent's edge is rotated first, and that edge joins p to g.",
        },
        explanation: "Zig-zig rotates **p** over g first, then **x** over p. Rotating x twice would also bring it to the root, but the path it came up on stays long; the parent-first order is what gives the O(log n) amortised bound.",
      },
      {
        kind: "code",
        title: "Write splay",
        body: P(
          "Write `splay(x)`: rotate node `x` up until it is the root, using zig, zig-zig and zig-zag, and return it.",
          "Loaded for you: `Node(key, parent=None)` with `.left`, `.right`, `.parent`; `rotate_up(v)` (rotates v over its parent and fixes every pointer, including the grandparent's child link); `build(keys)` (plain BST inserts); `find_last(root, key)` (the node with that key, or the last node visited); `preorder(root)` and `links_problem(root)` for the tests.",
          py(`
root = build([50, 30, 60, 20, 40, 10])
root = splay(find_last(root, 20))
preorder(root)   # [20, 10, 30, 50, 40, 60]
`),
        ),
        language: "python",
        setup: SPLAY_SETUP,
        starter: `def splay(x):
    # while x has a parent: zig, zig-zig or zig-zag
    pass
`,
        solution: `def splay(x):
    while x.parent is not None:
        p = x.parent
        g = p.parent
        if g is None:
            rotate_up(x)
        elif (g.left is p) == (p.left is x):
            rotate_up(p)
            rotate_up(x)
        else:
            rotate_up(x)
            rotate_up(x)
    return x
`,
        tests: [
          { id: "t1", description: "the trace: splay 20, then 40", assertionCode: `root = build([50, 30, 60, 20, 40, 10])
root = splay(find_last(root, 20))
_r = None if root is None else preorder(root)
assert _r == [20, 10, 30, 50, 40, 60], f"after splaying 20 expected [20, 10, 30, 50, 40, 60], got {_r}"
root = splay(find_last(root, 40))
_r = None if root is None else preorder(root)
assert _r == [40, 20, 10, 30, 50, 60], f"after splaying 40 expected [40, 20, 10, 30, 50, 60], got {_r}"
assert root.parent is None, "the returned root must have no parent"` },
          { id: "t2", description: "zig-zig halves a path (rotating x twice would not)", assertionCode: `root = build([1, 2, 3, 4, 5, 6, 7])
root = splay(find_last(root, 7))
_r = None if root is None else preorder(root)
assert _r == [7, 2, 1, 4, 3, 6, 5], f"splaying 7 at the end of the path 1..7 should give [7, 2, 1, 4, 3, 6, 5], got {_r}"` },
          { id: "t3", description: "a miss splays the last node visited", assertionCode: `root = build([50, 30, 60, 20, 40, 10])
root = splay(find_last(root, 35))
_r = None if root is None else preorder(root)
assert _r == [40, 30, 20, 10, 50, 60], f"35 is missing, so 40 (the last node on the path) comes up: expected [40, 30, 20, 10, 50, 60], got {_r}"` },
          { id: "t4", description: "200 random keys and 300 accesses", assertionCode: `import random
_rng = random.Random(11)
_keys = _rng.sample(range(1000), 200)
root = build(_keys)
for _ in range(300):
    q = _rng.randrange(1000)
    root = splay(find_last(root, q))
    assert root is not None and root.parent is None, "splay must return the new root"
    _p = links_problem(root)
    assert _p is None, f"after splaying near {q}: {_p}"
    if q in _keys:
        assert root.key == q, f"{q} is in the tree, so it should be the root, got {root.key}"
assert sorted(preorder(root)) == sorted(_keys), "the tree lost or gained keys"` },
        ],
        hints: [
          "Loop `while x.parent is not None`. If the grandparent is `None`, one `rotate_up(x)` (zig).",
          "Same side means `(g.left is p) == (p.left is x)`: `rotate_up(p)` then `rotate_up(x)`. Otherwise `rotate_up(x)` twice.",
        ],
      },
      {
        kind: "recap",
        points: [
          "A **splay tree** keeps no balance data: every access rotates the touched node to the root.",
          "**Zig** when the parent is the root, **zig-zig** (parent first) for same-side, **zig-zag** for opposite sides.",
          "One operation can be O(n), but any m operations cost O(m log n): **O(log n) amortised**.",
          "A failed search splays the last node it visited; hot keys stay near the top.",
        ],
      },
    ],
  },
];
