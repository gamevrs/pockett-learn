import type { ConceptLesson } from "../../learn/types.ts";

/** Fenced Python block for lesson prose. */
const py = (code: string) => "~~~python\n" + code.trim() + "\n~~~";

// ── shared trace data ──
const WAYS_CODE = ["def ways(n):", "    if n <= 1:", "        return 1", "    return ways(n - 1) + ways(n - 2)"];
const WAYS_TREE = [
  { id: "w4", label: "4" },
  { id: "w3", label: "3", parent: "w4" },
  { id: "w2b", label: "2", parent: "w4" },
  { id: "w2a", label: "2", parent: "w3" },
  { id: "w1b", label: "1", parent: "w3" },
  { id: "w1a", label: "1", parent: "w2a" },
  { id: "w0a", label: "0", parent: "w2a" },
  { id: "w1c", label: "1", parent: "w2b" },
  { id: "w0b", label: "0", parent: "w2b" },
];

const HULL_CODE = [
  "pts.sort()                     # by x, then y",
  "lower = []",
  "for p in pts:",
  "    while len(lower) >= 2 and cross(lower[-2], lower[-1], p) <= 0:",
  "        lower.pop()             # not a left turn",
  "    lower.append(p)",
  "upper = the same loop over reversed(pts)",
  "hull = lower[:-1] + upper[:-1]",
];
// Points in maths coordinates (y up), drawn with y flipped so up on screen is up.
const HULL_PTS: Record<string, [number, number]> = { A: [10, 40], B: [25, 10], C: [40, 55], D: [50, 30], E: [70, 15], F: [85, 45], G: [60, 80], H: [25, 75] };
const HULL_NODES = Object.entries(HULL_PTS).map(([id, [x, y]]) => ({ id, x, y: 100 - y }));
/** The edges of a chain of point ids, A-B, B-C, ... */
const chain = (ids: string[]) => ids.slice(1).map((id, i) => [ids[i], id] as [string, string]);

// Polygon A..E (corners) and test points P, Q, R, mapped (x, y) -> (10 + 11x, 95 - 12y).
const at = (x: number, y: number) => ({ x: 10 + 11 * x, y: 95 - 12 * y });
const POLY_NODES = [
  { id: "A", ...at(1, 1) },
  { id: "B", ...at(7, 1) },
  { id: "C", ...at(7, 6) },
  { id: "D", ...at(4, 3) },
  { id: "E", ...at(1, 6) },
];
const POLY_EDGES = chain(["A", "B", "C", "D", "E", "A"]);
const TEST_NODES = [
  { id: "P", ...at(4, 5) },
  { id: "Q", ...at(8, 3) },
  { id: "R", ...at(5, 2) },
];
const SHOE_CODE = [
  "total = 0",
  "for i in range(n):",
  "    x1, y1 = pts[i]",
  "    x2, y2 = pts[(i + 1) % n]   # wraps round",
  "    total += x1 * y2 - x2 * y1",
  "area = abs(total) / 2",
];

/** Lessons 1 to 3 of "Recursion, geometry and hard problems": recursion trees, convex hulls, polygons. */
export const ivHardLessonsA: ConceptLesson[] = [
  // ─────────────────────────────── 1. Recursion trees and the master theorem ───────────────────────────────
  {
    id: "fnd-iv-hard-1-recursion-trees",
    title: "Recursion trees and the master theorem",
    summary: "Draw the calls, add up the work level by level, and read divide-and-conquer costs off one comparison.",
    level: "Advanced",
    minutes: 14,
    xp: 80,
    steps: [
      {
        kind: "explain",
        title: "Draw the calls",
        body: "A **recursion tree** draws every call as a node, with the calls it makes as its children. Two questions about it answer most \"what does this recursion cost?\" questions:\n\n1. **How many nodes?** Each call does some work of its own, so the total is the sum over all nodes.\n2. **How much work per level?** Add up each row of the tree; then add up the rows.\n\nA function that calls itself twice on `n - 1` and `n - 2` has a tree that roughly doubles per level, so it makes about **1.6ⁿ** calls: exponential. Most of those calls repeat work, and **memoisation** (remember each answer) works out each distinct argument only once; every repeat is a quick look-up.\n\n**How to spot it:** *\"what's the time complexity of this recursive function?\"*, a divide-and-conquer design (split, solve the parts, combine), or a recursion that seems to recompute the same thing.",
      },
      {
        kind: "question",
        title: "Walk the tree",
        body: "`ways(n)` counts the ways to climb n stairs taking 1 or 2 at a time. This is the whole tree of calls for `ways(4)`; each node shows its n. Step through the calls and tap what each question asks for.",
        widget: {
          type: "iv-trace",
          props: {
            title: "The calls of ways(4)",
            frames: [
              { tree: { nodes: WAYS_TREE, roles: { compare: ["w4"] } }, code: WAYS_CODE, line: 1, stacks: [{ label: "call stack", items: [4] }], vars: { calls: 9 }, note: "Every call with n ≥ 2 makes two more. That gives 9 calls for n = 4.", pick: { prompt: "Which call returns a value **first**? Tap it.", answer: "w1a" } },
              { tree: { roles: { found: ["w1a"], pivot: ["w4", "w3", "w2a"] }, badges: { w1a: "=1" } }, line: 3, stacks: [{ label: "call stack", items: [4, 3, 2, 1] }], note: "Calls go down the left side first: 4, then 3, then 2, then 1, which is a base case and returns 1." },
              { tree: { roles: { sorted: ["w1a", "w0a", "w2a"], pivot: ["w4", "w3"] }, badges: { w1a: "=1", w0a: "=1", w2a: "=2" } }, line: 4, stacks: [{ label: "call stack", items: [4, 3] }], note: "ways(0) returns 1 too, so ways(2) returns 1 + 1 = 2." },
              { tree: { roles: { sorted: ["w1a", "w0a", "w2a", "w1b", "w3"], compare: ["w2b"] }, badges: { w2a: "=2", w1b: "=1", w3: "=3" } }, line: 4, stacks: [{ label: "call stack", items: [4, 2] }], note: "ways(3) = 2 + 1 = 3. Now ways(4) makes its second call, ways(2).", pick: { prompt: "Which finished call already worked out this same answer? Tap it.", answer: "w2a" } },
              { tree: { roles: { sorted: ["w1a", "w0a", "w2a", "w1b", "w3"], removed: ["w2b", "w1c", "w0b"] }, badges: { w2a: "=2", w3: "=3", w2b: "=2" } }, line: 4, stacks: [{ label: "call stack", items: [4, 2] }], note: "The second ways(2) redoes everything: 3 calls for an answer we already had." },
              { tree: { roles: { pivot: ["w4"] }, badges: { w3: "=3", w2b: "=2" } }, line: 4, stacks: [{ label: "call stack", items: [4] }], note: "Only ways(4) is left on the stack.", pick: { prompt: "Which call returned just before ways(4) does?", answer: "w2b" } },
              { tree: { roles: { found: ["w4"], sorted: ["w3", "w2b", "w2a", "w1b", "w1a", "w0a", "w1c", "w0b"] }, badges: { w4: "=5", w3: "=3", w2b: "=2" } }, line: 4, stacks: [{ label: "call stack", items: [] }], vars: { calls: 9, memo: 5 }, note: "ways(4) = 3 + 2 = **5** after 9 calls. With memoisation each of the 5 values of n is worked out once: 7 calls, 2 of them look-ups. That's O(n)." },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer all three picks.", hint: "Calls run depth first: a call finishes only after both of its children have." },
        explanation: "The tree has a node for every call, and the repeated subtrees are wasted work. For ways(30) the tree has over 2.6 million nodes; with a memo, only 31 values are ever worked out.",
      },
      {
        kind: "explain",
        title: "The master theorem",
        body: "Divide and conquer splits a size-n problem into **a** parts of size **n / b**, solves each recursively, and does **f(n) = nᵈ** work to split and combine:\n\n`T(n) = a · T(n / b) + nᵈ`\n\nIn its recursion tree, level i has aⁱ nodes of size n / bⁱ, so the level costs aⁱ · (n / bⁱ)ᵈ = nᵈ · (a / bᵈ)ⁱ. The levels form a geometric series, and one comparison decides which end wins:\n\n| Compare a with bᵈ | Which levels dominate | T(n) |\n| --- | --- | --- |\n| a < bᵈ | the root (work shrinks going down) | Θ(nᵈ) |\n| a = bᵈ | every level costs the same, log n levels | Θ(nᵈ log n) |\n| a > bᵈ | the leaves (there are n^(log_b a) of them) | Θ(n^(log_b a)) |\n\nExamples: merge sort is `2T(n/2) + n`: 2 = 2¹, so **n log n**. Binary search is `T(n/2) + 1`: 1 = 2⁰, so **log n**. Three half-size multiplications plus linear work, `3T(n/2) + n`: 3 > 2, so n^(log₂ 3) ≈ **n^1.58**.\n\n**Pitfalls:**\n\n- It only covers **dividing** n. `T(n) = T(n - 1) + n` subtracts: draw the tree (n levels of up to n work) and get Θ(n²). `T(n) = 2T(n - 1) + 1` doubles per level: Θ(2ⁿ).\n- Uneven splits like `T(n/3) + T(2n/3) + n` need the tree too: each full level costs n and there are O(log n) levels, so Θ(n log n).\n- Count **all** the work in a call, including slicing (`a[1:]` copies, which is O(n)).",
      },
      {
        kind: "question",
        title: "Pick the case",
        body: "An algorithm makes **4 calls on half the size**, plus linear work to combine: `T(n) = 4T(n/2) + n`. What is T(n)?",
        question: {
          type: "choice",
          options: ["Θ(n log n)", "Θ(n²)", "Θ(n)", "Θ(n² log n)"],
          answer: 1,
          feedback: {
            0: "That's the balanced case, a = bᵈ. Here a = 4 is bigger than 2¹ = 2.",
            2: "The root's work is linear, but the levels grow going down, so the leaves win.",
            3: "The log factor only appears when a = bᵈ.",
          },
          hint: "Compare a = 4 with bᵈ = 2¹. If a is bigger, the leaves dominate: n^(log_b a).",
        },
        explanation: "4 > 2¹, so the leaves dominate: n^(log₂ 4) = **n²**. Each level does twice the work of the one above it, and the bottom level, with n² leaves, outweighs all the others put together.",
      },
      {
        kind: "question",
        title: "Count the leaves",
        body: "For `T(n) = 4T(n/2) + n` with T(1) as the base case, start at n = 16. Find how many leaf calls (calls with n = 1) the recursion tree has.",
        question: { type: "number", answer: 256, hint: "Halving 16 takes 4 levels to reach 1, and each level has 4 times as many calls as the one above." },
        explanation: "16 → 8 → 4 → 2 → 1 is 4 halvings, so there are 4⁴ = **256** leaves, which is 16². That's n^(log_b a) leaves, the term that wins in the leaf-heavy case.",
      },
      {
        kind: "question",
        title: "Explore recursion trees",
        body: "The simulator draws the call tree for a few classic recursions. `fib(n)` has exactly the same call tree as `ways(n)`; only its base case returns n instead of 1. Run it, then switch memoisation on and compare how many nodes are left. The master theorem button lets you try your own a, b and d.",
        widget: {
          type: "viz-lab",
          props: {
            sim: "recursion-tree",
            allow: ["fib", "merge-sort", "master"],
            task: "Run **Fibonacci** with n = 4 (the same 9 calls as ways(4)), then again with **Memo** on, and compare the number of calls.",
          },
        },
        question: { type: "widget", goal: { ran: "fib" }, prompt: "Run Fibonacci once.", hint: "Press **Fibonacci**, then step through the calls." },
        explanation: "Without a memo the tree repeats whole subtrees; with one, every repeat becomes a leaf that answers straight from the cache.",
      },
      {
        kind: "question",
        title: "Memoise it",
        body: "Fill in the blanks so `ways` remembers its answers and runs in O(n).",
        question: {
          type: "blanks",
          code: "from functools import cache\n\n___\ndef ways(n):\n    if n <= 1:\n        return ___\n    return ways(n - 1) + ___",
          language: "python",
          answers: [["@cache"], ["1"], ["ways(n - 2)"]],
          options: ["@cache", "@staticmethod", "1", "0", "ways(n - 2)", "ways(n // 2)"],
          hint: "One line above the function stores its results. The base case is one way to climb 0 or 1 stairs.",
        },
        explanation: "`@cache` stores each `ways(n)` the first time it is computed. The base case returns **1**, and the step adds the 1-stair and 2-stair options, `ways(n - 1) + ways(n - 2)`.",
      },
      {
        kind: "code",
        title: "Which levels win?",
        body: "Write `master(a, b, d)` for `T(n) = a · T(n / b) + nᵈ` (a ≥ 1, b ≥ 2, d ≥ 0, all whole numbers). Return `\"root\"` when the top level dominates, `\"even\"` when every level costs the same, and `\"leaves\"` when the bottom level dominates.\n\nCompare whole numbers: `a` against `b ** d`. Comparing `math.log(a, b)` with `d` can be off by a rounding error.",
        language: "python",
        starter: `def master(a, b, d):
    # compare a with b ** d
    return None
`,
        solution: `def master(a, b, d):
    top = b ** d
    if a < top:
        return "root"
    if a == top:
        return "even"
    return "leaves"
`,
        tests: [
          { id: "t1", description: "merge sort and binary search", assertionCode: `_r = master(2, 2, 1)\nassert _r == "even", f"2T(n/2) + n: 2 == 2**1, expected 'even', got {_r!r}"\n_r = master(1, 2, 0)\nassert _r == "even", f"T(n/2) + 1: 1 == 2**0, expected 'even', got {_r!r}"` },
          { id: "t2", description: "the leaves win", assertionCode: `_r = master(3, 2, 1)\nassert _r == "leaves", f"3T(n/2) + n: 3 > 2, expected 'leaves', got {_r!r}"\n_r = master(7, 2, 2)\nassert _r == "leaves", f"7T(n/2) + n^2: 7 > 4, expected 'leaves', got {_r!r}"` },
          { id: "t3", description: "the root wins", assertionCode: `_r = master(2, 2, 2)\nassert _r == "root", f"2T(n/2) + n^2: 2 < 4, expected 'root', got {_r!r}"\n_r = master(1, 3, 1)\nassert _r == "root", f"T(n/3) + n: 1 < 3, expected 'root', got {_r!r}"` },
          { id: "t4", description: "exact ties with big numbers", assertionCode: `_r = master(125, 5, 3)\nassert _r == "even", f"125 == 5**3 exactly, expected 'even', got {_r!r}"\n_r = master(243, 3, 5)\nassert _r == "even", f"243 == 3**5 exactly, expected 'even', got {_r!r}"` },
        ],
        hints: ["Compute `b ** d` once and compare it with `a` using `<` and `==`."],
      },
      {
        kind: "code",
        title: "Add up the levels",
        body: "Write `tree_work(a, b, n)` for `T(n) = a · T(n / b) + n` with `T(1) = 1`, where n is a power of b. Return T(n) by summing the recursion tree **level by level** with a loop: level i has aⁱ calls, each doing n / bⁱ work, down to the level where the size is 1.\n\n" +
          py(`
tree_work(2, 2, 8)    # 8 + 2*4 + 4*2 + 8*1 = 32
`),
        language: "python",
        starter: `def tree_work(a, b, n):
    total = 0
    calls, size = 1, n
    # add calls * size for this level, then go one level down
    return total
`,
        solution: `def tree_work(a, b, n):
    total = 0
    calls, size = 1, n
    while size >= 1:
        total += calls * size
        calls *= a
        size //= b
    return total
`,
        tests: [
          { id: "t1", description: "the example", assertionCode: `_r = tree_work(2, 2, 8)\nassert _r == 32, f"8 + 8 + 8 + 8 = 32, got {_r}"` },
          { id: "t2", description: "one call per level", assertionCode: `_r = tree_work(1, 2, 16)\nassert _r == 31, f"16 + 8 + 4 + 2 + 1 = 31, got {_r}"\n_r = tree_work(3, 3, 1)\nassert _r == 1, f"n = 1 is just the base case, got {_r}"` },
          { id: "t3", description: "leaf-heavy trees", assertionCode: `_r = tree_work(4, 2, 16)\nassert _r == 496, f"expected 496, got {_r}"\n_r = tree_work(7, 2, 64)\nassert _r == 164683, f"expected 164683, got {_r}"` },
          { id: "t4", description: "a deep tree", assertionCode: `_r = tree_work(3, 2, 1024)\nassert _r == 175099, f"expected 175099, got {_r}"` },
        ],
        hints: ["Loop while `size >= 1`: add `calls * size`, then `calls *= a` and `size //= b`."],
      },
      {
        kind: "recap",
        points: [
          "A **recursion tree** has a node per call; total cost = the sum over nodes, or over levels.",
          "Two calls on n − 1 and n − 2 make ~1.6ⁿ calls; **memoisation** works out each distinct argument once.",
          "**Master theorem** for `aT(n/b) + nᵈ`: compare a with bᵈ. Less: Θ(nᵈ). Equal: Θ(nᵈ log n). More: Θ(n^(log_b a)).",
          "It only handles division. For `T(n − 1)` or uneven splits, draw the tree and sum the levels.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 2. Convex hulls ───────────────────────────────
  {
    id: "fnd-iv-hard-2-convex-hull",
    title: "Convex hulls with the monotone chain",
    summary: "Cross products tell left from right turns; sort once, keep only left turns, and wrap the points in O(n log n).",
    level: "Advanced",
    minutes: 15,
    xp: 80,
    steps: [
      {
        kind: "explain",
        title: "Left or right: the cross product",
        body: "Geometry problems in interviews run on one tool: the **cross product** of three points.\n\n" +
          py(`
def cross(o, a, b):
    return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
`) +
          "\n\nWalk from o to a, then look at b:\n\n- **positive**: b is to the **left**, a counter-clockwise turn;\n- **negative**: b is to the **right**, a clockwise turn;\n- **zero**: the three points are on one line.\n\nIt also gives twice the area of the triangle o, a, b. With whole-number coordinates it is **exact**: no angles, no square roots, no rounding.\n\n(This assumes y grows upwards, as in maths. On a screen where y grows downwards, left and right swap.)",
      },
      {
        kind: "explain",
        title: "Wrapping the points",
        body: "The **convex hull** is the smallest convex shape holding every point: stretch a rubber band round them and let go. Its corners are some of the points.\n\n**Andrew's monotone chain** builds it in two passes:\n\n1. Sort the points by x, then by y.\n2. **Lower chain:** go left to right. Before adding a point, pop the last point while the last two and the new one **don't** make a left turn (`cross <= 0`).\n3. **Upper chain:** the same thing right to left.\n4. Join them, dropping each chain's last point (it is the other chain's first).\n\nEach point is pushed once and popped at most once, so after the O(n log n) sort it is O(n).\n\n**How to spot it:** *\"the fence around all the trees\"*, *\"the outermost points\"*, *\"the smallest convex region\"*, *\"the farthest pair of points\"* (it lies on the hull), or a problem that only cares about extreme points.\n\n**Pitfalls:**\n\n- `<= 0` removes points in the middle of a straight edge; `< 0` keeps them. Read what the problem wants.\n- Remove **duplicate** points first, and handle 0, 1 or 2 points (all on a line).\n- Don't use angles or `atan2`: rounding breaks ties. Stay with integer cross products.",
      },
      {
        kind: "question",
        title: "Build the lower chain",
        body: "Eight points, already sorted: A B H C D G E F (B and H share x = 25, so the lower y comes first). Step through the lower chain and tap what each question asks for.",
        widget: {
          type: "iv-trace",
          props: {
            title: "Monotone chain: the lower half",
            frames: [
              { graph: { nodes: HULL_NODES, edges: [] }, code: HULL_CODE, line: 1, stacks: [{ label: "lower", items: [] }], note: "Sorted by x, then y: A B H C D G E F. The lower chain is the bottom edge of the hull, walked left to right." },
              { graph: { edges: chain(["A", "B", "H"]), roles: { swap: ["H"] } }, line: 6, stacks: [{ label: "lower", items: ["A", "B", "H"] }], note: "A and B go in. A → B → H turns left, so H goes in too." },
              { graph: { roles: { compare: ["C"], pivot: ["B", "H"] } }, line: 4, note: "Next is C. Check the turn B → H → C.", pick: { prompt: "Which point gets popped?", answer: "H" } },
              { graph: { edges: chain(["A", "B", "C"]), roles: { removed: ["H"], swap: ["C"] } }, line: 6, stacks: [{ label: "lower", items: ["A", "B", "C"] }], note: "B → H → C turns right, so H can't be on the lower chain. Then A → B → C turns left: C goes in." },
              { graph: { edges: chain(["A", "B", "D", "G"]), roles: { swap: ["D", "G"] } }, line: 6, stacks: [{ label: "lower", items: ["A", "B", "D", "G"] }], note: "D pops C (B → C → D turns right), then goes in. B → D → G turns left, so G goes in." },
              { graph: { edges: chain(["A", "B", "D"]), roles: { removed: ["G"], compare: ["E"] } }, line: 5, stacks: [{ label: "lower", items: ["A", "B", "D"] }], note: "E arrives. D → G → E turns right, so G is popped.", pick: { prompt: "Which point is popped next?", answer: "D" } },
              { graph: { edges: chain(["A", "B", "E", "F"]), roles: { removed: ["D"], swap: ["E", "F"] } }, line: 6, stacks: [{ label: "lower", items: ["A", "B", "E", "F"] }], note: "B → D → E turns right too, so D goes. A → B → E turns left: E stays, then F joins. Lower chain: A B E F." },
              { graph: { edges: chain(["A", "B", "E", "F"]), roles: { pivot: ["F"] } }, line: 7, note: "The upper chain runs the same loop backwards.", pick: { prompt: "Which point does the upper chain start from?", answer: "F" } },
              { graph: { edges: chain(["A", "B", "E", "F", "G", "H", "A"]), roles: { sorted: ["A", "B", "E", "F", "G", "H"], removed: ["C", "D"] } }, line: 8, stacks: [{ label: "hull", items: ["A", "B", "E", "F", "G", "H"] }], note: "Upper chain: F G H A. Joined: A B E F G H, counter-clockwise. C and D are inside." },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer all three picks.", hint: "A point is popped when the turn from the point before it, through it, to the new point is a right turn (or straight)." },
        explanation: "Popping is safe: a point that makes a right turn sits above the line from its neighbour to the new point, so it can't be on the lower edge. One new point can pop several, as E did.",
      },
      {
        kind: "question",
        title: "Wrap your own points",
        body: "Run the hull on the same eight points, then add a ninth far outside (type `, 95 95` at the end of the list) and run it again. Try the Graham scan toggle too: it sorts by angle instead of by x.",
        widget: {
          type: "viz-lab",
          props: {
            sim: "convex-hull",
            input: "10 40, 25 10, 40 55, 50 30, 70 15, 85 45, 60 80, 25 75",
            allow: ["hull"],
            task: "Build the hull and watch which points get popped.",
          },
        },
        question: { type: "widget", goal: { ran: "hull" }, prompt: "Build the hull once.", hint: "Press the hull button, then step through the lower and upper chains." },
        explanation: "Both methods give the same hull. The monotone chain avoids angles altogether, which is why it's the usual interview choice.",
      },
      {
        kind: "question",
        title: "Compute a cross product",
        body: "Using `cross(o, a, b) = (a.x − o.x)(b.y − o.y) − (a.y − o.y)(b.x − o.x)`, find `cross(O, A, B)` for O = (1, 1), A = (4, 2), B = (2, 5).",
        question: { type: "number", answer: 11, hint: "First get the two arrows: A − O = (3, 1) and B − O = (1, 4)." },
        explanation: "(3)(4) − (1)(1) = 12 − 1 = **11**. It's positive, so O → A → B turns left, and the triangle has area 11 / 2 = 5.5.",
      },
      {
        kind: "question",
        title: "Straight edges",
        body: "Fence posts stand at (0, 0), (2, 0), (4, 0), (4, 4) and (0, 4). The monotone chain uses `cross(...) <= 0` to pop. Is the post at (2, 0) in the hull it returns?",
        question: {
          type: "choice",
          options: [
            "Yes, every point on the boundary is kept",
            "No: the turn (0,0) → (2,0) → (4,0) is straight, so it is popped",
            "Yes, because it comes before (4, 0) in sorted order",
            "No, because it is inside the square",
          ],
          answer: 1,
          feedback: {
            0: "Only with `< 0`. With `<= 0`, a cross product of 0 also pops.",
            2: "Sorted order decides when it is pushed, not whether it survives.",
            3: "It's on the boundary, not inside. It's dropped for being on a straight line.",
          },
          hint: "Work out the cross product of the three bottom posts.",
        },
        explanation: "The three bottom posts are on one line, so the cross product is 0 and `<= 0` pops (2, 0). The hull is the 4 corners. If the problem wants every post that touches the fence, use `< 0` and take care with all-collinear inputs.",
      },
      {
        kind: "question",
        title: "Fill in the chain",
        body: "Complete the lower chain of the monotone chain algorithm.",
        question: {
          type: "blanks",
          code: "pts = sorted(set(points))\nlower = []\nfor p in pts:\n    while len(lower) >= ___ and cross(lower[-2], lower[-1], p) ___ 0:\n        lower.___()\n    lower.append(p)",
          language: "python",
          answers: [["2"], ["<="], ["pop"]],
          options: ["1", "2", "<=", ">=", "pop", "clear"],
          hint: "A turn needs three points: two from the chain and the new one. Remove points that don't make a left turn.",
        },
        explanation: "A turn needs **2** points already on the chain. While the turn is not a left turn (`<=` 0), **pop** the last point. Then push the new one.",
      },
      {
        kind: "code",
        title: "Which way does it turn?",
        body: "Write `turn(a, b, c)` for three points given as `(x, y)` tuples with y growing upwards. Return `\"left\"`, `\"right\"` or `\"straight\"` for the turn you make walking a → b → c.",
        language: "python",
        starter: `def turn(a, b, c):
    # the cross product of (b - a) and (c - a)
    return None
`,
        solution: `def turn(a, b, c):
    v = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    if v > 0:
        return "left"
    if v < 0:
        return "right"
    return "straight"
`,
        tests: [
          { id: "t1", description: "a left turn", assertionCode: `_r = turn((0, 0), (4, 0), (4, 3))\nassert _r == "left", f"east then north is a left turn, got {_r!r}"` },
          { id: "t2", description: "a right turn", assertionCode: `_r = turn((0, 0), (4, 0), (4, -3))\nassert _r == "right", f"east then south is a right turn, got {_r!r}"\n_r = turn((1, 1), (2, 5), (4, 2))\nassert _r == "right", f"expected 'right', got {_r!r}"` },
          { id: "t3", description: "straight lines, both ways", assertionCode: `_r = turn((0, 0), (2, 2), (5, 5))\nassert _r == "straight", f"all on y = x, got {_r!r}"\n_r = turn((0, 0), (2, 2), (-1, -1))\nassert _r == "straight", f"turning right round onto the same line still counts as straight, got {_r!r}"` },
          { id: "t4", description: "big coordinates stay exact", assertionCode: `_r = turn((0, 0), (10**9, 1), (2 * 10**9, 3))\nassert _r == "left", f"expected 'left', got {_r!r}"` },
        ],
        hints: ["`v = (b.x − a.x)(c.y − a.y) − (b.y − a.y)(c.x − a.x)`; its sign is the answer."],
      },
      {
        kind: "code",
        title: "Fence the orchard",
        body: "Write `convex_hull(points)` for a list of `(x, y)` tuples. Return the hull's corners **counter-clockwise**, starting from the smallest point in sorted order (lowest x, then lowest y). Drop points in the middle of straight edges and ignore duplicates. With fewer than 3 distinct points, return them sorted.\n\n" +
          py(`
convex_hull([(0, 0), (4, 0), (2, 1), (4, 4), (0, 4)])
# [(0, 0), (4, 0), (4, 4), (0, 4)]
`),
        language: "python",
        starter: `def cross(o, a, b):
    return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])

def convex_hull(points):
    pts = sorted(set(points))
    # build the lower chain, then the upper chain, and join them
    return pts
`,
        solution: `def cross(o, a, b):
    return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])

def convex_hull(points):
    pts = sorted(set(points))
    if len(pts) <= 2:
        return pts
    lower = []
    for p in pts:
        while len(lower) >= 2 and cross(lower[-2], lower[-1], p) <= 0:
            lower.pop()
        lower.append(p)
    upper = []
    for p in reversed(pts):
        while len(upper) >= 2 and cross(upper[-2], upper[-1], p) <= 0:
            upper.pop()
        upper.append(p)
    return lower[:-1] + upper[:-1]
`,
        tests: [
          { id: "t1", description: "a square with a tree inside", assertionCode: `_r = convex_hull([(0, 0), (4, 0), (2, 1), (4, 4), (0, 4)])\nassert _r == [(0, 0), (4, 0), (4, 4), (0, 4)], f"expected the 4 corners counter-clockwise, got {_r}"` },
          { id: "t2", description: "the trace's eight points", assertionCode: `_p = [(10, 40), (25, 10), (40, 55), (50, 30), (70, 15), (85, 45), (60, 80), (25, 75)]\n_r = convex_hull(_p)\n_want = [(10, 40), (25, 10), (70, 15), (85, 45), (60, 80), (25, 75)]\nassert _r == _want, f"expected A B E F G H = {_want}, got {_r}"` },
          { id: "t3", description: "straight edges and duplicates", assertionCode: `_r = convex_hull([(0, 0), (2, 0), (4, 0), (4, 4), (4, 4), (0, 4), (0, 2)])\nassert _r == [(0, 0), (4, 0), (4, 4), (0, 4)], f"(2, 0) and (0, 2) sit on straight edges and (4, 4) is repeated: expected 4 corners, got {_r}"` },
          { id: "t4", description: "tiny and flat inputs", assertionCode: `_r = convex_hull([(3, 3), (3, 3)])\nassert _r == [(3, 3)], f"one distinct point: expected [(3, 3)], got {_r}"\n_r = convex_hull([(0, 0), (1, 1), (2, 2), (3, 3)])\nassert _r == [(0, 0), (3, 3)], f"points on a line give just its two ends, got {_r}"` },
          { id: "t5", description: "a full 21 × 21 grid", assertionCode: `_r = convex_hull([(x, y) for x in range(21) for y in range(21)])\nassert _r == [(0, 0), (20, 0), (20, 20), (0, 20)], f"expected the 4 corners of the grid, got {_r}"` },
        ],
        hints: ["Run the lower-chain loop over `pts`, and the same loop over `reversed(pts)` for the upper chain.", "Return `lower[:-1] + upper[:-1]`; the last point of each chain is the first of the other. Keep the early return for 2 or fewer points."],
      },
      {
        kind: "recap",
        points: [
          "`cross(o, a, b)` > 0 is a left turn, < 0 right, 0 straight. It's exact on whole numbers.",
          "**Monotone chain**: sort by (x, y), build lower and upper chains keeping only left turns: O(n log n).",
          "`<= 0` drops points on straight edges, `< 0` keeps them; dedupe and handle ≤ 2 points.",
          "Spot it by *fence around*, *outermost points*, *farthest pair*: the answer lives on the hull.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 3. Polygons ───────────────────────────────
  {
    id: "fnd-iv-hard-3-polygons",
    title: "Polygons: area, perimeter and point-in-polygon",
    summary: "The shoelace formula, telling dents from corners, and counting ray crossings without tripping on vertices.",
    level: "Advanced",
    minutes: 15,
    xp: 80,
    steps: [
      {
        kind: "explain",
        title: "Area from the corners",
        body: "A polygon is a list of corners in order, `(x0, y0), (x1, y1), ...`, with an edge from the last back to the first.\n\nThe **shoelace formula** gives its area from the corners alone. For each edge from (x1, y1) to (x2, y2), add `x1·y2 − x2·y1`; the area is half the absolute value of the total:\n\n" +
          py(`
def area(pts):
    n = len(pts)
    total = 0
    for i in range(n):
        x1, y1 = pts[i]
        x2, y2 = pts[(i + 1) % n]      # the last edge wraps to the start
        total += x1 * y2 - x2 * y1
    return abs(total) / 2
`) +
          "\n\nThe **sign** of the total tells the direction: positive means the corners go **counter-clockwise**, negative clockwise. It works for any polygon whose edges don't cross, dents included.\n\nThe **perimeter** is the sum of the edge lengths, `math.dist(p, q)` for each edge. **Pick's theorem** links them for whole-number corners: area = inside points + boundary points / 2 − 1.",
      },
      {
        kind: "explain",
        title: "Inside or outside?",
        body: "**Ray casting:** from the point, look along a ray to the right and count how many edges it crosses. **Odd** means inside, **even** means outside. Each crossing flips you between inside and outside.\n\nThe trap is a ray that passes exactly through a corner, or runs along an edge. The fix is a **half-open rule**: an edge counts only if one end is strictly above the point's y and the other is not:\n\n" +
          py(`
if (y1 > py) != (y2 > py):
    x_cross = x1 + (py - y1) * (x2 - x1) / (y2 - y1)
    if px < x_cross:
        inside = not inside
`) +
          "\n\nA corner the ray just touches then counts 0 or 2 times (no change), and a corner it passes through counts once.\n\n**How to spot it:** *\"is the point in the zone\"*, *\"area of the plot\"*, *\"is this shape convex\"*, *\"clockwise or counter-clockwise\"*.\n\n**Pitfalls:**\n\n- Forgetting the wrap-around edge from the last corner to the first.\n- Points **on** an edge: decide what the problem wants and test that first, with a cross product of 0 plus a bounding-box check.\n- A polygon is **convex** when every corner turns the same way: all cross products have one sign. A corner turning the other way is a **dent** (a reflex corner).",
      },
      {
        kind: "question",
        title: "Area, dents and rays",
        body: "Corners A(1, 1), B(7, 1), C(7, 6), D(4, 3), E(1, 6), counter-clockwise. The cells hold the shoelace term of each edge: AB, BC, CD, DE, EA. Step through and tap what each question asks for.",
        widget: {
          type: "iv-trace",
          props: {
            title: "Shoelace, turns and ray casting",
            frames: [
              { graph: { nodes: POLY_NODES, edges: POLY_EDGES }, array: ["?", "?", "?", "?", "?"], code: SHOE_CODE, line: 1, note: "Five corners, with a notch at the top. One shoelace term per edge.", pick: { prompt: "Before computing: which edge's term is the **largest**? Tap its cell.", answer: 1, on: "array" } },
              { graph: { activeEdges: [["A", "B"]] }, array: [-6, "?", "?", "?", "?"], highlight: [0], line: 5, note: "AB: 1·1 − 7·1 = −6. A term can be negative; only the total matters." },
              { graph: { activeEdges: [["B", "C"]] }, array: [-6, 35, "?", "?", "?"], highlight: [1], line: 5, note: "BC: 7·6 − 7·1 = 35. The edge far from the origin, going up, adds the most." },
              { graph: { activeEdges: [["E", "A"]] }, array: [-6, 35, -3, 21, -5], highlight: [2, 3, 4], line: 5, vars: { total: 42 }, note: "CD: −3, DE: 21, EA (the wrap-around edge): −5. The total is 42." },
              { graph: { roles: { sorted: ["A", "B", "C", "D", "E"] } }, line: 6, vars: { total: 42, area: 21 }, note: "The total is positive, so the corners run counter-clockwise. Area = 42 / 2 = **21**." },
              { graph: { roles: { compare: ["A", "B", "C", "D", "E"] } }, line: 6, note: "Walking A → B → C → D → E, check the turn at each corner with a cross product.", pick: { prompt: "Which corner turns the other way (a dent)?", answer: "D", on: "graph" } },
              { graph: { nodes: [...POLY_NODES, ...TEST_NODES], roles: { removed: ["D"], pivot: ["P", "Q", "R"] } }, note: "At D the turn is clockwise (cross −18), so the polygon is not convex. Now three test points.", pick: { prompt: "Which test point is inside the polygon?", answer: "R", on: "graph" } },
              { graph: { roles: { found: ["R"], removed: ["P", "Q"] }, activeEdges: [["B", "C"]] }, note: "A ray right from R crosses only BC: 1, odd, inside. From P it crosses BC and CD: 2, even. From Q: 0." },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer all three picks.", hint: "For the term, x1·y2 is biggest when x is large and the edge ends high. For inside, count edges crossed by a ray to the right." },
        explanation: "The shoelace terms are signed areas of triangles from the origin; the negative ones cancel the parts outside the polygon. The dent at D is why P, in the notch, is outside even though it sits between C and E.",
      },
      {
        kind: "question",
        title: "Your own polygon",
        body: "Run the polygon simulator on the notched shape. Its area should be 21 × 10² = 2,100. Then cast a ray from a point in the notch.",
        widget: {
          type: "viz-lab",
          props: {
            sim: "polygon",
            input: "10 10, 70 10, 70 60, 40 30, 10 60",
            allow: ["area", "perimeter", "convex", "inside"],
            task: "This is the notched polygon scaled by 10. Compute its area, then test Q = (40, 50), the point in the notch, with **Is Q inside?**",
          },
        },
        question: { type: "widget", goal: { ran: "inside" }, prompt: "Run the inside test once.", hint: "Set Q x to 40 and Q y to 50, then press **Is Q inside?**" },
        explanation: "Scaling every coordinate by 10 scales the area by 100. The ray from (40, 50) crosses two edges, one side of the notch and then the outer right side, so the point is outside, just like P in the trace.",
      },
      {
        kind: "question",
        title: "Area of a triangle",
        body: "A triangle has corners (0, 0), (5, 1) and (2, 4). Find its area with the shoelace formula.",
        question: { type: "number", answer: 9, hint: "The terms are 0·1 − 5·0, then 5·4 − 2·1, then 2·0 − 0·4. Add them and halve." },
        explanation: "0 + 18 + 0 = 18, so the area is 18 / 2 = **9**. The total is positive, so the corners are counter-clockwise.",
      },
      {
        kind: "question",
        title: "Through a corner",
        body: "A ray from the point (2, 3) goes right and passes exactly through corner D(4, 3) of the notched polygon, where edges CD and DE meet. With the half-open rule `(y1 > py) != (y2 > py)`, how many times do those two edges count?",
        question: {
          type: "choice",
          options: [
            "Once in total: the corner is shared",
            "Twice: both edges count, which cancels out",
            "Zero times: corners are always skipped",
            "It depends on which edge is checked first",
          ],
          answer: 1,
          feedback: {
            0: "Counting a touched corner once would flip inside to outside wrongly.",
            2: "Each edge is checked on its own; neither is skipped here.",
            3: "The rule looks at each edge on its own, so the order can't matter.",
          },
          hint: "Check each edge on its own: for CD, is one end strictly above y = 3 and the other not? Then do DE.",
        },
        explanation: "C (y = 6) is above and D (y = 3) is not, so CD counts; E (y = 6) is above and D is not, so DE counts too: **twice**, which cancels out. The ray then crosses BC once more: 3 crossings, odd, so (2, 3) is inside, as it should be.",
      },
      {
        kind: "question",
        title: "Fill in the shoelace",
        body: "Complete the shoelace area function.",
        question: {
          type: "blanks",
          code: "def area(pts):\n    n = len(pts)\n    total = 0\n    for i in range(n):\n        x1, y1 = pts[i]\n        x2, y2 = pts[___]\n        total += ___\n    return ___",
          language: "python",
          answers: [["(i + 1) % n"], ["x1 * y2 - x2 * y1"], ["abs(total) / 2"]],
          options: ["(i + 1) % n", "i + 1", "x1 * y2 - x2 * y1", "x1 * x2 - y1 * y2", "abs(total) / 2", "total / 2"],
          hint: "The next corner wraps round to the first. Each term is a cross of the two corners, and the sign of the total depends on the direction.",
        },
        explanation: "`(i + 1) % n` wraps the last edge back to the start (plain `i + 1` runs off the end). Each term is `x1 * y2 - x2 * y1`, and `abs(total) / 2` makes the area positive whichever way the corners run.",
      },
      {
        kind: "code",
        title: "Size of the plot",
        body: "Write `plot_size(corners)` for a list of `(x, y)` corners in order (either direction, no crossing edges). Return a tuple `(area, perimeter)`, both as floats.\n\n" +
          py(`
plot_size([(0, 0), (4, 0), (4, 3)])   # (6.0, 12.0)
`),
        language: "python",
        starter: `import math

def plot_size(corners):
    n = len(corners)
    # shoelace for the area, math.dist for each edge's length
    return (0.0, 0.0)
`,
        solution: `import math

def plot_size(corners):
    n = len(corners)
    total = 0
    perimeter = 0.0
    for i in range(n):
        x1, y1 = corners[i]
        x2, y2 = corners[(i + 1) % n]
        total += x1 * y2 - x2 * y1
        perimeter += math.dist((x1, y1), (x2, y2))
    return (abs(total) / 2, perimeter)
`,
        tests: [
          { id: "t1", description: "a 3-4-5 triangle", assertionCode: `_a, _p = plot_size([(0, 0), (4, 0), (4, 3)])\nassert abs(_a - 6) < 1e-9 and abs(_p - 12) < 1e-9, f"expected (6.0, 12.0), got {(_a, _p)}"` },
          { id: "t2", description: "clockwise corners give the same area", assertionCode: `_a, _p = plot_size([(0, 0), (0, 3), (4, 3), (4, 0)])\nassert abs(_a - 12) < 1e-9, f"the area must not be negative for clockwise corners: expected 12, got {_a}"\nassert abs(_p - 14) < 1e-9, f"expected perimeter 14, got {_p}"` },
          { id: "t3", description: "the notched plot", assertionCode: `_a, _p = plot_size([(1, 1), (7, 1), (7, 6), (4, 3), (1, 6)])\nassert abs(_a - 21) < 1e-9, f"expected area 21, got {_a}"\nassert abs(_p - (6 + 5 + 2 * 18 ** 0.5 + 5)) < 1e-9, f"expected perimeter {6 + 5 + 2 * 18 ** 0.5 + 5:.4f}, got {_p:.4f}"` },
          { id: "t4", description: "a 250-step staircase", assertionCode: `_c = [(0, 0)]\nfor _i in range(250):\n    _c += [(_i + 1, _i), (_i + 1, _i + 1)]\n_c += [(0, 250)]\n_a, _p = plot_size(_c)\nassert abs(_a - 31375) < 1e-6, f"expected area 31375, got {_a}"` },
        ],
        hints: ["One loop over the edges: the next corner is `corners[(i + 1) % n]`.", "Add `x1 * y2 - x2 * y1` to the shoelace total and `math.dist` to the perimeter; return `abs(total) / 2`."],
      },
      {
        kind: "code",
        title: "In the zone?",
        body: "Write `locate(p, poly)` for a point `p = (x, y)` and a polygon given as a list of whole-number corners. Return `\"boundary\"` if p lies on an edge (corners included), otherwise `\"inside\"` or `\"outside\"`.\n\nCheck the boundary first: p is on edge a–b when `cross(a, b, p) == 0` and p is within the edge's bounding box. Then use ray casting with the half-open rule.",
        language: "python",
        starter: `def cross(o, a, b):
    return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])

def locate(p, poly):
    # 1. on any edge? -> "boundary"
    # 2. count ray crossings to the right (half-open rule)
    return "unknown"
`,
        solution: `def cross(o, a, b):
    return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])

def locate(p, poly):
    x, y = p
    n = len(poly)
    inside = False
    for i in range(n):
        x1, y1 = poly[i]
        x2, y2 = poly[(i + 1) % n]
        if cross((x1, y1), (x2, y2), p) == 0 and min(x1, x2) <= x <= max(x1, x2) and min(y1, y2) <= y <= max(y1, y2):
            return "boundary"
        if (y1 > y) != (y2 > y):
            x_cross = x1 + (y - y1) * (x2 - x1) / (y2 - y1)
            if x < x_cross:
                inside = not inside
    return "inside" if inside else "outside"
`,
        tests: [
          { id: "t1", description: "the trace's three points", assertionCode: `_poly = [(1, 1), (7, 1), (7, 6), (4, 3), (1, 6)]\nfor _p, _want in [((5, 2), "inside"), ((4, 5), "outside"), ((8, 3), "outside")]:\n    _r = locate(_p, _poly)\n    assert _r == _want, f"{_p}: expected {_want!r}, got {_r!r}"` },
          { id: "t2", description: "on edges and corners", assertionCode: `_poly = [(1, 1), (7, 1), (7, 6), (4, 3), (1, 6)]\nfor _p in [(4, 3), (7, 4), (1, 3), (3, 1)]:\n    _r = locate(_p, _poly)\n    assert _r == "boundary", f"{_p} lies on the outline: expected 'boundary', got {_r!r}"` },
          { id: "t3", description: "rays through the dent's corner", assertionCode: `_poly = [(1, 1), (7, 1), (7, 6), (4, 3), (1, 6)]\nfor _p, _want in [((2, 3), "inside"), ((0, 3), "outside"), ((6, 2), "inside"), ((4, 4), "outside")]:\n    _r = locate(_p, _poly)\n    assert _r == _want, f"{_p}: expected {_want!r}, got {_r!r}"` },
          { id: "t4", description: "a clockwise square", assertionCode: `_sq = [(0, 0), (0, 10), (10, 10), (10, 0)]\nfor _p, _want in [((5, 5), "inside"), ((10, 5), "boundary"), ((11, 5), "outside"), ((0, 0), "boundary")]:\n    _r = locate(_p, _sq)\n    assert _r == _want, f"{_p}: expected {_want!r}, got {_r!r}"` },
        ],
        hints: ["Inside the edge loop, test the boundary condition first and return straight away.", "Count an edge only when `(y1 > y) != (y2 > y)` and `x` is left of where the edge crosses that height; flip `inside` each time."],
      },
      {
        kind: "recap",
        points: [
          "**Shoelace**: area = |Σ (x1·y2 − x2·y1)| / 2 over the edges, wrapping round; the sign gives the direction.",
          "Perimeter: sum of `math.dist` over the edges. Convex means every corner turns the same way.",
          "**Ray casting**: odd crossings inside, even outside, with the half-open rule `(y1 > py) != (y2 > py)`.",
          "Test the **boundary** first (cross product 0 and inside the edge's box) if the problem cares about it.",
        ],
      },
    ],
  },
];
