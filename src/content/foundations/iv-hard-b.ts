import type { ConceptLesson } from "../../learn/types.ts";

/** Fenced Python block for lesson prose. */
const py = (code: string) => "~~~python\n" + code.trim() + "\n~~~";

// ── shared trace data ──
const VERIFY_CODE = [
  "def check(edges, cover, k):",
  "    if len(cover) > k: return False",
  "    for u, v in edges:",
  "        if u not in cover and v not in cover:",
  "            return False",
  "    return True",
];
const NP_GRAPH = {
  nodes: [
    { id: "A", x: 10, y: 16 },
    { id: "C", x: 10, y: 84 },
    { id: "B", x: 38, y: 50 },
    { id: "D", x: 66, y: 50 },
    { id: "E", x: 92, y: 50 },
  ],
  edges: [
    ["A", "B"],
    ["D", "E"],
    ["B", "C"],
    ["B", "D"],
  ] as [string, string][],
};
const NP_EDGES = ["A-B", "D-E", "B-C", "B-D"];

const APPROX_CODE = ["cover = set()", "for u, v in edges:", "    if u not in cover and v not in cover:", "        cover.add(u); cover.add(v)", "return cover"];
const VC_GRAPH = {
  nodes: [
    { id: "A", x: 6, y: 50 },
    { id: "B", x: 32, y: 14 },
    { id: "C", x: 32, y: 86 },
    { id: "D", x: 58, y: 50 },
    { id: "E", x: 78, y: 14 },
    { id: "F", x: 94, y: 62 },
  ],
  edges: [
    ["A", "B"],
    ["A", "C"],
    ["B", "D"],
    ["C", "D"],
    ["D", "E"],
    ["E", "F"],
  ] as [string, string][],
};
const VC_EDGES = ["A-B", "A-C", "B-D", "C-D", "D-E", "E-F"];

/** Lessons 4 and 5 of "Recursion, geometry and hard problems": NP-completeness and reductions, approximation. */
export const ivHardLessonsB: ConceptLesson[] = [
  // ─────────────────────────────── 4. NP-completeness and reductions ───────────────────────────────
  {
    id: "fnd-iv-hard-4-np-completeness",
    title: "NP-completeness and reductions",
    summary: "Easy to check versus easy to find, what a reduction really proves, and how to recognise a problem with no fast answer.",
    level: "Professional",
    minutes: 15,
    xp: 90,
    steps: [
      {
        kind: "explain",
        title: "Easy to check, hard to find",
        body: "Some problems seem to need trying almost every option. Complexity theory sorts them with a few names. Think of **yes-or-no** questions (\"is there a route under 500 km?\"):\n\n- **P**: problems you can **solve** in polynomial time (n, n², n³…). Shortest paths, sorting, matching.\n- **NP**: problems where a **yes** answer comes with proof you can **check** in polynomial time. For \"is there a vertex cover of size k?\", the proof is the set itself; checking it is one pass over the edges.\n- **NP-hard**: at least as hard as every problem in NP. A fast algorithm for one would give a fast algorithm for all of them.\n- **NP-complete**: in NP **and** NP-hard: the hardest problems whose answers are still easy to check.\n\n**P vs NP** asks whether every problem that is easy to check is also easy to solve. Nobody knows; almost everyone believes not. So for an NP-complete problem, assume there's **no** polynomial algorithm for all inputs.\n\nWhat that means in an interview: if the problem is NP-hard, the intended answer is not a clever O(n²) trick. Look for a **small n** (backtracking, bitmask DP over 2ⁿ subsets), **special structure** (a tree, a bipartite graph, small numbers), or an **approximation**.",
      },
      {
        kind: "explain",
        title: "Reductions, and spotting hard problems",
        body: "A **reduction** from problem A to problem B is a fast way to turn any A question into a B question with the same answer. Then a solver for B also solves A, so **B is at least as hard as A**.\n\nThe direction is the classic trap: to show your new problem X is hard, reduce a **known hard** problem **to X**. Reducing X to a hard problem only shows X is no harder than that, which proves nothing.\n\nA small one: a set S is a **vertex cover** (every edge touches S) exactly when the other nodes form an **independent set** (no edge between any two). So \"cover of size k?\" and \"independent set of size n − k?\" are the same question, and both are NP-complete.\n\n**How to spot it.** Well-known NP-complete problems, and the easy look-alikes that are in P:\n\n| Hard (NP-complete) | Easy look-alike (in P) |\n| --- | --- |\n| 3-SAT | 2-SAT |\n| 3-colouring | 2-colouring (is it bipartite?) |\n| Hamiltonian cycle (every **node** once) | Euler circuit (every **edge** once) |\n| Longest simple path | Shortest path |\n| Max cut | Min cut |\n| Vertex cover, independent set, clique | Vertex cover on bipartite graphs or trees |\n| Subset sum, knapsack | the same with small totals: DP over the total |\n\nThat last row is a **pseudo-polynomial** algorithm: O(n · total) is fast when the numbers are small, even though the problem is NP-complete.",
      },
      {
        kind: "question",
        title: "Check a claim, then search",
        body: "The cells list the graph's edges in the order a checker reads them. Someone claims {B, C} is a vertex cover with k = 2. Step through and tap what each question asks for.",
        widget: {
          type: "iv-trace",
          props: {
            title: "Verifying a cover, and the complement",
            frames: [
              { graph: { ...NP_GRAPH, roles: { pivot: ["B", "C"] } }, array: NP_EDGES, code: VERIFY_CODE, line: 2, vars: { k: 2, claim: "B C" }, note: "The claim is {B, C}. Two nodes, so the size is fine. Now check every edge." },
              { graph: { roles: { pivot: ["B", "C"] }, activeEdges: [["A", "B"]] }, roles: { sorted: [0] }, line: 4, note: "A-B touches B: covered." },
              { graph: { roles: { pivot: ["B", "C"] } }, roles: { sorted: [0] }, line: 3, note: "The checker reads the edges in order.", pick: { prompt: "Which edge makes the check fail? Tap its cell.", answer: 1, on: "array" } },
              { graph: { roles: { pivot: ["B", "C"], removed: ["D", "E"] }, activeEdges: [["D", "E"]] }, roles: { sorted: [0], removed: [1] }, line: 5, note: "Neither D nor E is in the claim, so it fails. Checking took one pass, O(V + E): that's why vertex cover is in NP." },
              { graph: { roles: {} }, line: 1, vars: { k: 2 }, note: "Checking is easy. **Finding** a cover is the hard part. But this graph is small enough to reason about.", pick: { prompt: "Every cover of size 2 must contain one particular node. Which?", answer: "B", on: "graph" } },
              { graph: { roles: { found: ["B", "D"], sorted: ["A", "C", "E"] } }, line: 6, vars: { k: 2, cover: "B D", independent: "A C E" }, note: "{B, D} covers all 4 edges. The other three, A, C and E, have no edge between them: an independent set." },
              { graph: { roles: { found: ["B"], compare: ["D"] } }, note: "There's one other cover of size 2.", pick: { prompt: "Swap D for which node to get it?", answer: "E", on: "graph" } },
              { graph: { roles: { found: ["B", "E"], sorted: ["A", "C", "D"] } }, line: 6, vars: { k: 2, cover: "B E", independent: "A C D" }, note: "{B, E} also works, and A, C, D is an independent set. Cover of size k ⇔ independent set of size n − k." },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer all three picks.", hint: "Leaving B out means taking A, C and D to cover B's three edges, which is already too many." },
        explanation: "The check is fast, the search is what grows exponentially as graphs get bigger. And swapping between covers and independent sets is a reduction you can do in O(n): take the complement.",
      },
      {
        kind: "question",
        title: "Explore the map of reductions",
        body: "The simulator shows how well-known hard problems reduce to one another. Follow a few arrows from 3-SAT, then answer two of its practice questions.",
        widget: {
          type: "viz-lab",
          props: {
            sim: "np-reductions",
            task: "Follow the reductions out of 3-SAT, then try the practice questions.",
          },
        },
        question: { type: "widget", goal: { practiceCorrect: 2 }, prompt: "Answer two practice questions correctly.", hint: "An arrow from A to B means A reduces to B, so B is at least as hard as A." },
        explanation: "Every arrow carries hardness forwards: anything reachable from 3-SAT is NP-hard. That's how one hard problem, proved hard directly, gives thousands more.",
      },
      {
        kind: "question",
        title: "Which way round?",
        body: "You've found a new scheduling problem, X. You want to show it is NP-hard. What do you prove?",
        question: {
          type: "choice",
          options: [
            "Any instance of X turns into an instance of 3-SAT",
            "Any 3-SAT instance turns into an X instance, quickly",
            "X can be checked in polynomial time",
            "No algorithm you tried solves X quickly",
          ],
          answer: 1,
          feedback: {
            0: "That shows X is no harder than 3-SAT. Even easy problems reduce to 3-SAT.",
            2: "Fast checking puts X in NP. It says nothing about X being hard.",
            3: "Failing to find a fast algorithm isn't a proof that none exists.",
          },
          hint: "A solver for X should be able to solve the known hard problem.",
        },
        explanation: "Reduce the **known hard** problem **to X**. Then a fast X solver would solve 3-SAT fast, which nobody believes is possible. Add a fast checker for X and it's NP-complete.",
      },
      {
        kind: "question",
        title: "The easy one",
        body: "Three of these are NP-complete. Which one has a polynomial-time algorithm?",
        question: {
          type: "choice",
          options: [
            "Can this map be coloured with 3 colours so neighbours differ?",
            "Is there a route visiting every town exactly once?",
            "Do some of these numbers add up to exactly 1,000?",
            "Can every clause of two literals be satisfied at once?",
          ],
          answer: 3,
          feedback: {
            0: "3-colouring is NP-complete. With 2 colours it becomes easy (a bipartite check).",
            1: "That's a Hamiltonian cycle: NP-complete. Every *edge* once (Euler) would be easy.",
            2: "Subset sum is NP-complete, though a DP over totals is fast when the total is small.",
          },
          hint: "Look for the version with a 2 where the hard problem has a 3.",
        },
        explanation: "**2-SAT** is solvable in linear time with strongly connected components of an implication graph. 3-SAT, 3-colouring, Hamiltonian cycle and subset sum are all NP-complete.",
      },
      {
        kind: "question",
        title: "The complement reduction",
        body: "You have `min_cover(n, edges)`, which returns the size of the smallest vertex cover. Use it to get the largest independent set, and to turn a cover into an independent set.",
        question: {
          type: "blanks",
          code: "def max_independent(n, edges):\n    return ___ - min_cover(n, edges)\n\ndef to_independent(n, cover):\n    return [v for v in range(n) if v ___ cover]",
          language: "python",
          answers: [["n"], ["not in"]],
          options: ["n", "len(edges)", "not in", "in", "0"],
          hint: "A cover and an independent set split the nodes between them.",
        },
        explanation: "The nodes outside a cover are independent, and the other way round, so the largest independent set has **n** − (smallest cover) nodes, and `to_independent` keeps the nodes **not in** the cover.",
      },
      {
        kind: "code",
        title: "The fast part: checking",
        body: "Write `check_cover(edges, cover, k)`. `edges` is a list of `(u, v)` pairs and `cover` a set of nodes. Return `True` if the cover has at most `k` nodes **and** every edge touches it, otherwise `False`. This is the polynomial-time checker that puts vertex cover in NP.",
        language: "python",
        starter: `def check_cover(edges, cover, k):
    # size first, then every edge
    return None
`,
        solution: `def check_cover(edges, cover, k):
    if len(cover) > k:
        return False
    for u, v in edges:
        if u not in cover and v not in cover:
            return False
    return True
`,
        tests: [
          { id: "t1", description: "a good cover", assertionCode: `_e = [("A", "B"), ("D", "E"), ("B", "C"), ("B", "D")]\n_r = check_cover(_e, {"B", "D"}, 2)\nassert _r is True, f"{{B, D}} touches every edge and has 2 nodes: expected True, got {_r}"` },
          { id: "t2", description: "an edge left uncovered", assertionCode: `_e = [("A", "B"), ("D", "E"), ("B", "C"), ("B", "D")]\n_r = check_cover(_e, {"B", "C"}, 2)\nassert _r is False, f"D-E touches neither B nor C: expected False, got {_r}"` },
          { id: "t3", description: "too many nodes", assertionCode: `_e = [(0, 1), (1, 2)]\n_r = check_cover(_e, {0, 1, 2}, 2)\nassert _r is False, f"3 nodes is more than k = 2: expected False, got {_r}"\n_r = check_cover([], set(), 0)\nassert _r is True, f"no edges: the empty set is a cover of size 0, got {_r}"` },
          { id: "t4", description: "a large graph is still quick to check", assertionCode: `_e = [(i, i + 1) for i in range(20000)]\n_r = check_cover(_e, set(range(1, 20001, 2)), 10000)\nassert _r is True, f"every other node covers a path: expected True, got {_r}"` },
        ],
        hints: ["Return `False` straight away if `len(cover) > k`.", "Then any edge with `u not in cover and v not in cover` fails the check."],
      },
      {
        kind: "code",
        title: "The slow part: searching",
        body: "Write `min_cover(n, edges)` for nodes `0` to `n - 1` (n is at most 12). Return the size of the smallest vertex cover by trying **every subset** of nodes, stored as a bitmask: bit i set means node i is in the set.\n\nThat's 2ⁿ subsets, each checked in O(E). Fine for 12 nodes; hopeless for 60, which is exactly what NP-hardness predicts.",
        language: "python",
        starter: `def min_cover(n, edges):
    best = n
    # for mask in range(1 << n): is it a cover? then keep the smallest size
    return -1
`,
        solution: `def min_cover(n, edges):
    best = n
    for mask in range(1 << n):
        size = bin(mask).count("1")
        if size >= best:
            continue
        if all(mask >> u & 1 or mask >> v & 1 for u, v in edges):
            best = size
    return best
`,
        tests: [
          { id: "t1", description: "a star and a triangle", assertionCode: `_r = min_cover(5, [(0, 1), (0, 2), (0, 3), (0, 4)])\nassert _r == 1, f"the centre alone covers a star: expected 1, got {_r}"\n_r = min_cover(3, [(0, 1), (1, 2), (2, 0)])\nassert _r == 2, f"a triangle needs 2, got {_r}"` },
          { id: "t2", description: "the trace's graph", assertionCode: `# A=0 B=1 C=2 D=3 E=4\n_r = min_cover(5, [(0, 1), (3, 4), (1, 2), (1, 3)])\nassert _r == 2, f"{{B, D}} works: expected 2, got {_r}"` },
          { id: "t3", description: "no edges", assertionCode: `_r = min_cover(4, [])\nassert _r == 0, f"nothing to cover: expected 0, got {_r}"` },
          { id: "t4", description: "a 10-node graph with 15 edges", assertionCode: `_e = [(i, (i + 1) % 5) for i in range(5)] + [(i, i + 5) for i in range(5)] + [(5 + i, 5 + (i + 2) % 5) for i in range(5)]\n_r = min_cover(10, _e)\nassert _r == 6, f"expected 6, got {_r}"\n_r = min_cover(12, [(i, (i + 1) % 12) for i in range(12)])\nassert _r == 6, f"a 12-node ring needs every other node: expected 6, got {_r}"` },
        ],
        hints: ["`mask >> u & 1` is 1 when node u is in the subset.", "A subset is a cover when every edge has at least one end in it; keep the smallest `bin(mask).count(\"1\")`."],
      },
      {
        kind: "recap",
        points: [
          "**P**: fast to solve. **NP**: a yes-answer is fast to **check**. **NP-complete**: in NP and as hard as anything in it.",
          "A **reduction** from A to B shows B is at least as hard as A. To prove X hard, reduce a known hard problem **to X**.",
          "Learn the pairs: 3-SAT vs 2-SAT, 3-colouring vs bipartite, Hamiltonian vs Euler, longest vs shortest path, max cut vs min cut.",
          "Vertex cover of size k ⇔ independent set of size n − k: the complement is the reduction.",
          "In interviews, NP-hard means: small n (2ⁿ search), special structure, pseudo-polynomial DP, or approximate.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 5. Approximation ───────────────────────────────
  {
    id: "fnd-iv-hard-5-approximation",
    title: "Approximation: good enough, with a guarantee",
    summary: "The 2-approximation for vertex cover, nearest-neighbour and 2-opt tours, and when an exact answer isn't worth it.",
    level: "Professional",
    minutes: 15,
    xp: 90,
    steps: [
      {
        kind: "explain",
        title: "Within a factor of the best",
        body: "When the exact answer is NP-hard, an **approximation algorithm** runs fast and proves how close it gets. A **2-approximation** for a minimisation problem always returns at most **2 × OPT**, where OPT is the best possible answer, even though we never compute OPT.\n\n**Vertex cover, 2-approximation:**\n\n" +
          py(`
cover = set()
for u, v in edges:
    if u not in cover and v not in cover:   # an uncovered edge
        cover.add(u)
        cover.add(v)                        # take both ends
`) +
          "\n\n**Why 2?** The edges where we took both ends share no nodes: once an edge adds its ends, any later edge touching them is already covered. Every cover, including the best one, must contain **at least one end** of each of those edges. So OPT ≥ (number of picked edges), and we took exactly 2 × that.\n\n**Pitfall:** the obvious greedy, \"take the node with the most uncovered edges\", sounds smarter but has **no** constant guarantee: on some graphs it is a log n factor worse than OPT.",
      },
      {
        kind: "explain",
        title: "Tours, and when to give up on exact",
        body: "The **travelling salesperson problem** (TSP) asks for the shortest round trip through every city. Exact methods:\n\n- Trying every order: O(n!). Hopeless past about 10 cities.\n- **Held-Karp** DP over subsets: O(n² · 2ⁿ). Fine up to about 16-20 cities.\n\nHeuristics for more:\n\n- **Nearest neighbour:** from the current city go to the closest unvisited one. O(n²), usually 15-25% longer than the best, but it can be much worse.\n- **2-opt:** take a tour and look for two edges that cross (or just two edges); reversing the stretch between them shortens the tour. Repeat until no swap helps. A cheap and strong improvement step.\n- **MST doubling:** walk round a minimum spanning tree. At most **2 × OPT**, but only when distances obey the **triangle inequality** (going direct is never longer than a detour). Christofides improves the bound to 1.5.\n\n**When to give up on exact (how to spot it):** the problem is NP-hard (you recognise it from the last lesson) **and** n is beyond what 2ⁿ or n! allows: roughly n > 20 for subset DP, n > 10 for permutations. Say it out loud in an interview, then offer: an exact method for small n, a heuristic or approximation for large n, and ask what quality is acceptable. Also check for structure first: vertex cover on a **tree** or a **bipartite** graph is exact and fast.",
      },
      {
        kind: "question",
        title: "Cover by taking both ends",
        body: "The cells list the edges in scan order. Step through the 2-approximation and tap what each question asks for. Bold lines are the edges whose ends were taken.",
        widget: {
          type: "iv-trace",
          props: {
            title: "Vertex cover, 2-approximation",
            frames: [
              { graph: VC_GRAPH, array: VC_EDGES, code: APPROX_CODE, line: 1, vars: { cover: "" }, note: "Scan the edges in order. An edge with neither end in the cover adds both ends." },
              { graph: { roles: { swap: ["A", "B"] }, activeEdges: [["A", "B"]] }, roles: { swap: [0] }, pointers: { scan: 0 }, line: 4, vars: { cover: "A B" }, note: "A-B is uncovered, so A and B both join." },
              { graph: { roles: { sorted: ["A", "B"] }, activeEdges: [["A", "B"]] }, roles: { sorted: [0, 1, 2] }, pointers: { scan: 2 }, line: 3, note: "A-C touches A and B-D touches B: both are covered, so they are skipped.", pick: { prompt: "Which is the next edge with neither end in the cover? Tap its cell.", answer: 3, on: "array" } },
              { graph: { roles: { sorted: ["A", "B"], swap: ["C", "D"] }, activeEdges: [["A", "B"], ["C", "D"]] }, roles: { sorted: [0, 1, 2], swap: [3] }, pointers: { scan: 3 }, line: 4, vars: { cover: "A B C D" }, note: "C-D: neither C nor D is in, so both join." },
              { graph: { roles: { sorted: ["A", "B", "C", "D"] }, activeEdges: [["A", "B"], ["C", "D"]] }, roles: { sorted: [0, 1, 2, 3, 4] }, pointers: { scan: 4 }, line: 3, note: "D-E touches D: skipped. One edge is left.", pick: { prompt: "Which node joins the cover together with F?", answer: "E", on: "graph" } },
              { graph: { roles: { sorted: ["A", "B", "C", "D", "E", "F"] }, activeEdges: [["A", "B"], ["C", "D"], ["E", "F"]] }, roles: { sorted: [0, 1, 2, 3, 4, 5] }, pointers: { scan: 5 }, line: 5, vars: { cover: "A B C D E F", size: 6 }, note: "E-F adds E and F. The cover has 6 nodes, from 3 picked edges that share no ends." },
              { graph: { roles: { found: ["A", "D", "E"] }, activeEdges: [["A", "B"], ["C", "D"], ["E", "F"]] }, line: 5, vars: { approx: 6, best: 3 }, note: "The best cover is {A, D, E}: 3 nodes, one end of each bold edge. Here the approximation is exactly 2 × OPT." },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer both picks.", hint: "An edge is skipped as soon as one of its ends is already in the cover." },
        explanation: "The bold edges form a **matching** (no shared ends). The best cover needs one end of each, so it has at least 3 nodes, and the algorithm took 6. That's the whole proof of the factor 2, and this graph shows it can't be improved.",
      },
      {
        kind: "question",
        title: "Approximate a cover yourself",
        body: "Run the vertex cover simulator. Compare the 2-approximation with the exact answer on a few graphs: how often does it actually hit 2 × OPT?",
        widget: {
          type: "viz-lab",
          props: {
            sim: "vertex-cover",
            allow: ["approx"],
            task: "Run the 2-approximation and compare its size with the best cover.",
          },
        },
        question: { type: "widget", goal: { ran: "approx" }, prompt: "Run the 2-approximation once.", hint: "Press the approximation button and step through the edge scan." },
        explanation: "On most graphs it lands well under the bound; the guarantee is about the worst case. The exact search is what blows up as the graph grows.",
      },
      {
        kind: "question",
        title: "Build and improve a tour",
        body: "Build a nearest-neighbour tour of six cities. It ends up crossing itself once. With **Then 2-opt** on, the simulator goes on to remove the crossing by swapping two edges.",
        widget: {
          type: "viz-lab",
          props: {
            sim: "tsp",
            input: "15 10, 90 90, 30 45, 70 10, 50 10, 90 25",
            allow: ["heuristic", "compare"],
            task: "Run **Nearest neighbour** from P1 and watch 2-opt remove the crossing, then press **Compare** to see how both tours measure up to the best.",
          },
        },
        question: { type: "widget", goal: { ran: "heuristic" }, prompt: "Build a nearest-neighbour tour once.", hint: "Press **Nearest neighbour** and step through the choices. Watch which cities are left for the end." },
        explanation: "Nearest neighbour is greedy: it leaves P3 and P2 for last, so the trip home from P2 is a jump of 110 that crosses P6–P3, and the tour is 328 long. 2-opt swaps those two edges by reversing the stretch between them: 258, which is the best possible here. On other inputs 2-opt can stop a little above the best.",
      },
      {
        kind: "question",
        title: "A greedy road trip",
        body: "Towns sit along one straight road at km 0 (the depot), 1, −2, 5 and −10. A nearest-neighbour tour starts at the depot, always drives to the closest unvisited town, and finally returns to the depot. Find the tour's total length in km.",
        question: { type: "number", answer: 36, hint: "From 0 the closest is 1. From 1, compare −2 (3 km) with 5 (4 km). Keep going, then add the drive back to 0." },
        explanation: "0 → 1 (1) → −2 (3) → 5 (7) → −10 (15) → 0 (10): **36 km**. Driving to one end and back would take 2 × (5 + 10) = 30 km. The greedy zig-zag is 20% longer.",
      },
      {
        kind: "question",
        title: "Fill in the 2-approximation",
        body: "Complete the vertex cover 2-approximation.",
        question: {
          type: "blanks",
          code: "def cover_2approx(edges):\n    cover = set()\n    for u, v in edges:\n        if u not in cover ___ v not in cover:\n            cover.add(u)\n            ___\n    return cover",
          language: "python",
          answers: [["and"], ["cover.add(v)"]],
          options: ["and", "or", "cover.add(v)", "cover.discard(v)", "break"],
          hint: "Only act when the edge has neither end in the cover yet; then take both ends.",
        },
        explanation: "The edge is uncovered when u is not in **and** v is not in (with `or`, an edge with one end covered would add a node for nothing). Then add both ends: `cover.add(v)` alongside `cover.add(u)`.",
      },
      {
        kind: "code",
        title: "Guards for the museum",
        body: "A museum puts a guard in rooms so that every corridor has a guard at one end. Write `cover_2approx(corridors)` for a list of `(room, room)` pairs: scan them in order and, whenever neither end has a guard, put guards in **both** rooms. Return the set of rooms with guards.",
        language: "python",
        starter: `def cover_2approx(corridors):
    guards = set()
    # take both ends of every corridor that has no guard yet
    return None
`,
        solution: `def cover_2approx(corridors):
    guards = set()
    for u, v in corridors:
        if u not in guards and v not in guards:
            guards.add(u)
            guards.add(v)
    return guards
`,
        tests: [
          { id: "t1", description: "the trace's graph", assertionCode: `_e = [("A", "B"), ("A", "C"), ("B", "D"), ("C", "D"), ("D", "E"), ("E", "F")]\n_r = cover_2approx(_e)\nassert _r == {"A", "B", "C", "D", "E", "F"}, f"A-B, C-D and E-F are taken, so every room gets a guard, got {_r}"` },
          { id: "t2", description: "a skipped corridor", assertionCode: `_r = cover_2approx([(1, 2), (2, 3), (3, 4)])\nassert _r == {1, 2, 3, 4}, f"1-2 is taken, 2-3 is skipped, 3-4 is taken: expected {{1, 2, 3, 4}}, got {_r}"\n_r = cover_2approx([(1, 2), (1, 3), (1, 4)])\nassert _r == {1, 2}, f"a star: only the first corridor is taken, expected {{1, 2}}, got {_r}"` },
          { id: "t3", description: "always a cover, never more than twice the best", assertionCode: `def _best(n, e):\n    return min(bin(m).count("1") for m in range(1 << n) if all(m >> a & 1 or m >> b & 1 for a, b in e))\nfor _k in range(6):\n    _e = [(i, (i * 3 + _k + 1) % 9) for i in range(9) if i != (i * 3 + _k + 1) % 9]\n    _r = cover_2approx(_e)\n    assert isinstance(_r, set), f"return a set, got {_r!r}"\n    assert all(a in _r or b in _r for a, b in _e), f"some corridor has no guard: {_e}"\n    assert len(_r) <= 2 * _best(9, _e), f"{len(_r)} guards is more than twice the best {_best(9, _e)}"` },
          { id: "t4", description: "no corridors", assertionCode: `_r = cover_2approx([])\nassert _r == set(), f"no corridors need no guards, got {_r}"` },
        ],
        hints: ["Loop over the corridors; skip one if either end is already in `guards`.", "Otherwise add both ends."],
      },
      {
        kind: "code",
        title: "A quick delivery round",
        body: "Write `nn_tour(points)` for a list of `(x, y)` stops. Start at stop 0, and repeatedly go to the **nearest** unvisited stop (straight-line distance; on a tie, the smaller index). Return the list of stop indexes in visiting order (without returning to 0 at the end).\n\n" +
          py(`
nn_tour([(0, 0), (0, 2), (3, 2), (3, 0), (1, 1)])   # [0, 4, 1, 2, 3]
`),
        language: "python",
        starter: `import math

def nn_tour(points):
    n = len(points)
    order = [0]
    # keep a visited list; from the last stop, pick the closest unvisited one
    return order
`,
        solution: `import math

def nn_tour(points):
    n = len(points)
    if n == 0:
        return []
    visited = [False] * n
    visited[0] = True
    order = [0]
    cur = 0
    for _ in range(n - 1):
        best, best_d = -1, float('inf')
        for j in range(n):
            if not visited[j]:
                d = math.dist(points[cur], points[j])
                if d < best_d:
                    best, best_d = j, d
        visited[best] = True
        order.append(best)
        cur = best
    return order
`,
        tests: [
          { id: "t1", description: "the example", assertionCode: `_r = nn_tour([(0, 0), (0, 2), (3, 2), (3, 0), (1, 1)])\nassert _r == [0, 4, 1, 2, 3], f"expected [0, 4, 1, 2, 3], got {_r}"` },
          { id: "t2", description: "the zig-zag road", assertionCode: `_r = nn_tour([(0, 0), (1, 0), (-2, 0), (5, 0), (-10, 0)])\nassert _r == [0, 1, 2, 3, 4], f"0 -> 1 -> -2 -> 5 -> -10: expected [0, 1, 2, 3, 4], got {_r}"` },
          { id: "t3", description: "ties go to the smaller index", assertionCode: `_r = nn_tour([(0, 0), (5, 5), (0, 1), (1, 0)])\nassert _r == [0, 2, 3, 1], f"from (0, 0), stops 2 and 3 are both 1 away: take 2 first. Expected [0, 2, 3, 1], got {_r}"` },
          { id: "t4", description: "300 stops", assertionCode: `_p = [((i * 37) % 101, (i * 53) % 97) for i in range(300)]\n_r = nn_tour(_p)\nassert sorted(_r) == list(range(300)), "every stop must appear exactly once"\nassert _r[:8] == [0, 11, 22, 194, 205, 33, 44, 216], f"expected the tour to start 0, 11, 22, 194, 205, 33, 44, 216, got {_r[:8]}"` },
        ],
        hints: ["Keep `visited` and the current stop. Each round, scan every unvisited stop and keep the closest.", "Use a strict `<` when comparing distances so the smaller index wins a tie."],
      },
      {
        kind: "recap",
        points: [
          "An **approximation algorithm** is fast and proves a bound, like at most **2 × OPT**.",
          "**Vertex cover**: take both ends of each uncovered edge. The taken edges share no ends, so OPT needs one per edge: factor 2.",
          "Greedy highest-degree has no constant guarantee; don't confuse \"sounds smart\" with \"proven\".",
          "**TSP**: Held-Karp is exact to ~20 cities; nearest neighbour plus **2-opt** is the practical heuristic; MST doubling is 2 × OPT with the triangle inequality.",
          "Give up on exact when the problem is NP-hard **and** n is past what 2ⁿ or n! allows. Say so, and offer exact-for-small, approximate-for-large.",
        ],
      },
    ],
  },
];
