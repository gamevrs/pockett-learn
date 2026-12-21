import type { ConceptLesson } from "../../learn/types.ts";

/** Fenced Python block for lesson prose. */
const py = (code: string) => "~~~python\n" + code.trim() + "\n~~~";

// ── shared trace data ──
const FW_CODE = [
  "for k in range(n):",
  "    for i in range(n):",
  "        for j in range(n):",
  "            if d[i][k] + d[k][j] < d[i][j]:",
  "                d[i][j] = d[i][k] + d[k][j]",
];
const FW_GRAPH = {
  nodes: [
    { id: "A", x: 6, y: 32 },
    { id: "B", x: 32, y: 6 },
    { id: "C", x: 94, y: 32 },
    { id: "D", x: 68, y: 94 },
  ],
  edges: [
    ["A", "B", 3],
    ["A", "C", 8],
    ["B", "C", 2],
    ["B", "D", 7],
    ["C", "D", 1],
    ["D", "A", 4],
  ] as [string, string, number][],
  directed: true,
};
const H = ["", "A", "B", "C", "D"];
/** The distance table with a header row and column; "∞" where no route is known yet. */
const table = (rows: (number | string)[][]) => [H, ...rows.map((r, i) => [H[i + 1], ...r])];
const FW0 = table([
  [0, 3, 8, "∞"],
  ["∞", 0, 2, 7],
  ["∞", "∞", 0, 1],
  [4, "∞", "∞", 0],
]);
const FW_A = table([
  [0, 3, 8, "∞"],
  ["∞", 0, 2, 7],
  ["∞", "∞", 0, 1],
  [4, 7, 12, 0],
]);
const FW_B = table([
  [0, 3, 5, 10],
  ["∞", 0, 2, 7],
  ["∞", "∞", 0, 1],
  [4, 7, 9, 0],
]);
const FW_C = table([
  [0, 3, 5, 6],
  ["∞", 0, 2, 3],
  ["∞", "∞", 0, 1],
  [4, 7, 9, 0],
]);
const FW_D = table([
  [0, 3, 5, 6],
  [7, 0, 2, 3],
  [5, 8, 0, 1],
  [4, 7, 9, 0],
]);
/** Grid cells of row r and column c of the table (1-based, past the headers), toned "path": the "through k" values. */
const through = (k: number) => [1, 2, 3, 4].flatMap((x) => [{ r: k, c: x, tone: "path" as const }, { r: x, c: k, tone: "path" as const }]);

const MF_CODE = [
  "flow = 0",
  "while True:",
  "    path = bfs(residual, s, t)     # fewest edges",
  "    if path is None: break",
  "    push = min(residual[u][v] for u, v in path)",
  "    for u, v in path:",
  "        residual[u][v] -= push",
  "        residual[v][u] += push     # the undo edge",
  "    flow += push",
];
const MF_NODES = [
  { id: "S", x: 6, y: 50 },
  { id: "A", x: 34, y: 14 },
  { id: "D", x: 34, y: 86 },
  { id: "B", x: 62, y: 60 },
  { id: "C", x: 70, y: 12 },
  { id: "T", x: 94, y: 50 },
];
/** The network with each pipe labelled by what it can still take (its residual capacity). */
const mfEdges = (sa: number, sd: number, ab: number, ac: number, bt: number, ct: number, db: number): [string, string, number][] => [
  ["S", "A", sa],
  ["S", "D", sd],
  ["A", "B", ab],
  ["A", "C", ac],
  ["B", "T", bt],
  ["C", "T", ct],
  ["D", "B", db],
];

/** Lessons 1 and 2 of "Advanced graphs": Floyd-Warshall, maximum flow and minimum cut. */
export const ivFlowsLessonsA: ConceptLesson[] = [
  // ─────────────────────────────── 1. Floyd-Warshall ───────────────────────────────
  {
    id: "fnd-iv-flows-1-floyd-warshall",
    title: "All-pairs shortest paths with Floyd-Warshall",
    summary: "One table, three loops: the shortest route between every pair of places, and why the stop loop goes outside.",
    level: "Advanced",
    minutes: 14,
    xp: 80,
    steps: [
      {
        kind: "explain",
        title: "Every pair at once",
        body: "Dijkstra answers \"how far is everything from **one** start?\". Sometimes you need the distance between **every** pair: a travel-time table for a whole map, or many queries like \"how far from x to y?\".\n\n**Floyd-Warshall** keeps a table `d[i][j]`, the best known distance from i to j. It starts with the direct roads (0 on the diagonal, ∞ where there is no road). Then it lets each node `k` in turn act as a **stop on the way**: if going i → k → j is shorter than the best i → j so far, take it.\n\n" +
          py(`
for k in range(n):            # the stop being allowed
    for i in range(n):        # from
        for j in range(n):    # to
            if d[i][k] + d[k][j] < d[i][j]:
                d[i][j] = d[i][k] + d[k][j]
`) +
          "\n\nAfter round k, `d[i][j]` is the shortest route that only stops at nodes 0..k. After the last round, every node is allowed, so the table is final. It costs **O(V³)** time and **O(V²)** space, and it handles negative weights as long as there is no negative cycle.",
      },
      {
        kind: "explain",
        title: "How to spot it, and the traps",
        body: "**How to spot it:** *\"between any two\"*, *\"for every pair\"*, *\"many distance queries\"*, *\"can x reach y\"* for all x and y, or a per-node score built from distances to all others (the most central town, the friend within k hops). Check the size: V³ is fine up to about **400 nodes** in Python-like languages, so small n is a strong hint.\n\n**Pitfalls:**\n\n- **k must be the outer loop.** With k inside, a route is fixed before its middle part is known, and you get wrong answers that look plausible.\n- Start with `d[i][i] = 0`, and when two roads join the same pair, keep the **cheaper** one.\n- Two-way roads go in **both** cells.\n- In languages with fixed-size integers, `INF + INF` overflows. Skip the check when `d[i][k]` is ∞.\n- A **negative cycle** shows up as `d[i][i] < 0` at the end. Distances that pass through it are meaningless.",
      },
      {
        kind: "question",
        title: "Fill the table",
        body: "Four towns and six one-way roads. The table's rows are \"from\", its columns are \"to\". Step through the four rounds and tap what each question asks for.",
        widget: {
          type: "iv-trace",
          props: {
            title: "Floyd-Warshall, one round per stop",
            frames: [
              { graph: FW_GRAPH, grid: FW0, code: FW_CODE, vars: { k: "none yet" }, note: "The table starts with the direct roads: 0 on the diagonal, ∞ where there is no road." },
              { graph: { roles: { pivot: ["A"] } }, cells: through(1), line: 1, vars: { k: "A" }, note: "Round 1: A may be a stop. A route i → A → j needs a road into A first.", pick: { prompt: "Which town's row can change in this round? Tap the town.", answer: "D", on: "graph" } },
              { graph: { roles: { pivot: ["A"], swap: ["D"] }, activeEdges: [["D", "A"]] }, grid: FW_A, cells: [{ r: 4, c: 2, tone: "active" }, { r: 4, c: 3, tone: "active" }], line: 5, note: "Only D reaches A. D → A → B is 4 + 3 = 7, and D → A → C is 4 + 8 = 12." },
              { graph: { roles: { pivot: ["B"] } }, grid: FW_B, cells: [{ r: 1, c: 3, tone: "active" }, { r: 1, c: 4, tone: "active" }, { r: 4, c: 3, tone: "active" }], line: 5, vars: { k: "B" }, note: "Round 2, through B: A → C drops from 8 to 3 + 2 = 5, A → D becomes 10, and D → C drops from 12 to 9." },
              { graph: { roles: { pivot: ["C"] } }, cells: through(3), line: 4, vars: { k: "C" }, note: "Round 3, through C. The shaded row and column hold the routes into and out of C.", pick: { prompt: "Which entry in **row B** gets shorter this round? Tap the cell.", answer: "2,4", on: "grid" } },
              { graph: { roles: { pivot: ["C"] } }, grid: FW_C, cells: [{ r: 1, c: 4, tone: "active" }, { r: 2, c: 4, tone: "active" }], line: 5, note: "B → C → D is 2 + 1 = 3, better than the direct 7. A → D also drops, from 10 to 5 + 1 = 6." },
              { graph: { roles: { pivot: ["D"] } }, grid: FW_D, cells: [{ r: 2, c: 1, tone: "active" }, { r: 3, c: 1, tone: "active" }, { r: 3, c: 2, tone: "active" }], line: 5, vars: { k: "D" }, note: "Round 4, through D: the ∞ cells in rows B and C fill in, because D is the only road back to A." },
              { graph: { roles: { found: ["B", "A"] } }, line: 1, vars: { k: "done" }, note: "The table is final. B → A is 7.", pick: { prompt: "Which town does the 7-long route from B to A visit **right after B**?", answer: "C", on: "graph" } },
              { graph: { roles: { found: ["B", "A"], sorted: ["C", "D"] }, activeEdges: [["B", "C"], ["C", "D"], ["D", "A"]] }, note: "B → C → D → A is 2 + 1 + 4 = 7. Four rounds of 16 checks each found all 12 routes." },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer all three picks.", hint: "A route through k needs both halves: some road into k and some road out of it." },
        explanation: "Each round only asks one question per cell: is going through k better? Because every earlier stop is already folded into the table, a single pass per k is enough.",
      },
      {
        kind: "question",
        title: "Try your own map",
        body: "Run Floyd-Warshall on the same four towns, then change a road (try making D → A cost 1) and run it again. Watch which cells change in which round.",
        widget: {
          type: "viz-lab",
          props: {
            sim: "floyd-warshall",
            input: "A>B:3, A>C:8, B>C:2, B>D:7, C>D:1, D>A:4\nA@6/32, B@32/6, C@94/32, D@68/94",
            allow: ["run"],
            task: "Run the algorithm and step through at least one round.",
          },
        },
        question: { type: "widget", goal: { ran: "run" }, prompt: "Run Floyd-Warshall once.", hint: "Press the run button, then step forward through the frames." },
        explanation: "A cell only changes in round k if the route through k beats every route found so far. Cheaper roads into a busy hub change many cells at once.",
      },
      {
        kind: "question",
        title: "Why the stop loop is outside",
        body: "A teammate writes the loops as `for i: for j: for k:` and the tests mostly pass. What goes wrong?",
        question: {
          type: "choice",
          options: [
            "It is slower: O(V⁴) instead of O(V³)",
            "Nothing: the order of the loops never matters",
            "Cell i → j is settled before the cells it depends on are",
            "It only breaks when some weights are negative",
          ],
          answer: 2,
          feedback: {
            0: "Three nested loops over V are still V³ checks, whatever their order.",
            1: "The order matters: each round relies on the previous rounds being finished for every pair.",
            3: "It breaks with positive weights too, whenever the best route has two or more stops.",
          },
          hint: "When cell i → j is decided, which other cells must already be correct?",
        },
        explanation: "With k inside, `d[i][j]` is finished in one go while `d[i][k]` and `d[k][j]` may still be waiting for later rows. Routes with two or more stops get missed. With k outside, every cell has seen all stops before k by the time round k starts.",
      },
      {
        kind: "question",
        title: "How much work",
        body: "A delivery map has 120 junctions. Floyd-Warshall checks line 4 once per (k, i, j). How many checks is that in total?",
        question: { type: "number", answer: 1728000, hint: "Each of the three loops runs once per junction." },
        explanation: "120 × 120 × 120 = **1,728,000**. That's about a second of plain Python, and fine in a faster language. At 1,000 junctions it would be a billion: switch to Dijkstra from each source if the graph is sparse.",
      },
      {
        kind: "question",
        title: "Fill in the update",
        body: "Complete the core of Floyd-Warshall. `d` is an n × n list of lists that starts with the direct roads.",
        question: {
          type: "blanks",
          code: "for ___ in range(n):\n    for i in range(n):\n        for j in range(n):\n            if d[i][k] + ___ < d[i][j]:\n                d[i][j] = ___",
          language: "python",
          answers: [["k"], ["d[k][j]"], ["d[i][k] + d[k][j]"]],
          options: ["k", "i", "d[k][j]", "d[j][k]", "d[i][k] + d[k][j]", "min(d[i][j], d[k][j])"],
          hint: "The outer loop picks the stop. The route goes from i to the stop, then from the stop to j.",
        },
        explanation: "The outer loop is the stop **k**. The detour is i → k plus **k → j**, `d[k][j]`, and the cell takes the detour's total when it is shorter.",
      },
      {
        kind: "code",
        title: "The travel table",
        body: "Write `all_pairs(n, roads)`. Towns are numbered `0` to `n - 1`; each `(a, b, minutes)` in `roads` is a **one-way** road. Return an n × n list of lists where entry `[i][j]` is the shortest travel time from i to j, `0` when i == j, and `float('inf')` when j can't be reached.\n\nTwo roads can join the same pair of towns: keep the faster one.\n\n" +
          py(`
all_pairs(3, [(0, 1, 4), (1, 2, 1), (0, 2, 9)])
# [[0, 4, 5], [inf, 0, 1], [inf, inf, 0]]
`),
        language: "python",
        starter: `def all_pairs(n, roads):
    INF = float('inf')
    d = [[0 if i == j else INF for j in range(n)] for i in range(n)]
    # 1. put each road in the table (keep the faster of two roads)
    # 2. let each town k be a stop, in the outer loop
    return []
`,
        solution: `def all_pairs(n, roads):
    INF = float('inf')
    d = [[0 if i == j else INF for j in range(n)] for i in range(n)]
    for a, b, w in roads:
        if w < d[a][b]:
            d[a][b] = w
    for k in range(n):
        dk = d[k]
        for i in range(n):
            dik = d[i][k]
            if dik == INF:
                continue
            di = d[i]
            for j in range(n):
                if dik + dk[j] < di[j]:
                    di[j] = dik + dk[j]
    return d
`,
        tests: [
          { id: "t1", description: "the example", assertionCode: `_inf = float('inf')\n_r = all_pairs(3, [(0, 1, 4), (1, 2, 1), (0, 2, 9)])\nassert _r == [[0, 4, 5], [_inf, 0, 1], [_inf, _inf, 0]], f"expected [[0, 4, 5], [inf, 0, 1], [inf, inf, 0]], got {_r}"` },
          { id: "t2", description: "the four towns from the trace", assertionCode: `_r = all_pairs(4, [(0, 1, 3), (0, 2, 8), (1, 2, 2), (1, 3, 7), (2, 3, 1), (3, 0, 4)])\n_want = [[0, 3, 5, 6], [7, 0, 2, 3], [5, 8, 0, 1], [4, 7, 9, 0]]\nassert _r == _want, f"expected {_want}, got {_r}"` },
          { id: "t3", description: "two roads between the same towns", assertionCode: `_r = all_pairs(2, [(0, 1, 9), (0, 1, 2), (1, 0, 5)])\nassert _r == [[0, 2], [5, 0]], f"keep the faster of the two roads 0 -> 1: expected [[0, 2], [5, 0]], got {_r}"` },
          { id: "t4", description: "a route with many stops", assertionCode: `_n = 40\n_r = all_pairs(_n, [(i, i + 1, 1) for i in range(_n - 1)] + [(0, _n - 1, 100)])\nassert _r[0][_n - 1] == 39, f"39 short roads beat the direct road of 100: expected 39, got {_r[0][_n - 1]}"\nassert _r[_n - 1][0] == float('inf'), f"there is no way back from the last town, expected inf, got {_r[_n - 1][0]}"` },
        ],
        hints: ["Put each road in with `d[a][b] = min(d[a][b], w)`.", "Three loops: `for k`, then `for i`, then `for j`, and relax `d[i][j]` through k."],
      },
      {
        kind: "code",
        title: "Where to put the depot",
        body: "A company wants one depot in the town whose **farthest** customer town is as close as possible. Roads are **two-way** this time.\n\nWrite `best_depot(n, roads)` with `(a, b, km)` roads. Return the town index whose largest distance to any other town is smallest; on a tie, the smaller index. If some town can't reach all the others, return `-1`.",
        language: "python",
        starter: `def best_depot(n, roads):
    # build the all-pairs table (two-way roads go in both cells)
    # then score each town by its largest distance
    return None
`,
        solution: `def best_depot(n, roads):
    INF = float('inf')
    d = [[0 if i == j else INF for j in range(n)] for i in range(n)]
    for a, b, w in roads:
        if w < d[a][b]:
            d[a][b] = w
            d[b][a] = w
    for k in range(n):
        for i in range(n):
            if d[i][k] == INF:
                continue
            for j in range(n):
                if d[i][k] + d[k][j] < d[i][j]:
                    d[i][j] = d[i][k] + d[k][j]
    best, best_score = -1, INF
    for i in range(n):
        score = max(d[i])
        if score < best_score:
            best, best_score = i, score
    return best
`,
        tests: [
          { id: "t1", description: "the middle of a line", assertionCode: `_r = best_depot(5, [(0, 1, 2), (1, 2, 2), (2, 3, 2), (3, 4, 2)])\nassert _r == 2, f"town 2 is at most 4 km from every town: expected 2, got {_r}"` },
          { id: "t2", description: "a hub with a long spoke", assertionCode: `_r = best_depot(4, [(0, 1, 1), (0, 2, 1), (0, 3, 10), (2, 3, 3)])\nassert _r == 2, f"town 2 is at most 3 km from every town (town 0's farthest is 4 km, via 2): expected 2, got {_r}"` },
          { id: "t3", description: "a town nobody can reach", assertionCode: `_r = best_depot(3, [(0, 1, 5)])\nassert _r == -1, f"town 2 has no roads, so no depot can serve everyone: expected -1, got {_r}"` },
          { id: "t4", description: "a tie goes to the smaller index", assertionCode: `_r = best_depot(2, [(0, 1, 7)])\nassert _r == 0, f"both towns score 7, so pick town 0, got {_r}"` },
        ],
        hints: ["Reuse the Floyd-Warshall loops, filling `d[a][b]` and `d[b][a]` for each road.", "A town's score is `max(d[i])`. If the best score is still infinity, nobody reaches everyone."],
      },
      {
        kind: "recap",
        points: [
          "**Floyd-Warshall** gives the shortest route between every pair in O(V³) time and O(V²) space.",
          "Each round lets one more node be a stop: `d[i][j] = min(d[i][j], d[i][k] + d[k][j])`.",
          "The stop loop **k goes outside**; the order of i and j doesn't matter.",
          "Spot it by *every pair*, *many queries* and a small V (up to a few hundred).",
          "It allows negative weights; `d[i][i] < 0` at the end means a negative cycle.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 2. Maximum flow and minimum cut ───────────────────────────────
  {
    id: "fnd-iv-flows-2-max-flow",
    title: "Maximum flow and minimum cut",
    summary: "Push flow along augmenting paths, undo it with reverse edges, and read the bottleneck off the residual graph.",
    level: "Professional",
    minutes: 16,
    xp: 90,
    steps: [
      {
        kind: "explain",
        title: "Pipes with limits",
        body: "A **flow network** is a directed graph where each edge has a **capacity**, with a source S and a sink T. A **flow** sends some amount along each edge, never more than its capacity, and everything that enters a middle node leaves it again. The **maximum flow** is the most that can travel from S to T at once.\n\n**Ford-Fulkerson** grows the flow one **augmenting path** at a time:\n\n1. Find any path from S to T where every edge still has room.\n2. Push as much as the tightest edge on it allows (the **bottleneck**).\n3. Repeat until no such path exists.\n\nThe catch is step 1: the room is measured in the **residual graph**. An edge `u → v` with capacity 5 carrying 3 has 2 units of room forward, **and** an undo edge `v → u` with 3 units: sending flow backwards along it cancels flow you pushed earlier. Without undo edges, an early bad choice can block the best answer for good.\n\n**Edmonds-Karp** is Ford-Fulkerson with **BFS**, so each path has the fewest edges. That bounds the work at **O(V·E²)** no matter how large the capacities are.",
      },
      {
        kind: "explain",
        title: "Cuts, and how to spot a flow problem",
        body: "A **cut** splits the nodes into an S side and a T side. Its capacity is the total of the edges going **from the S side to the T side**. Every unit of flow must cross the cut, so no flow beats any cut.\n\nThe **max-flow min-cut theorem** says the best flow equals the smallest cut. When Edmonds-Karp stops, the nodes BFS can still reach from S are the S side of a minimum cut, and the full edges leaving them are the bottleneck.\n\n**How to spot it:** *\"the most X that can be sent at once\"*, *\"how many routes with no shared road\"*, *\"the fewest links to remove to disconnect\"*, assignment with limits (each worker takes up to 3 jobs), and matching.\n\n**Pitfalls:**\n\n- Forgetting the undo edges, or forgetting to add flow back to them.\n- A two-way pipe of capacity c is **two** directed edges, each of capacity c.\n- Two pipes between the same nodes: add their capacities.\n- A limit on a **node** (a station handles 4 trains): split it into `v_in → v_out` with that capacity.\n- Plain DFS Ford-Fulkerson can take one step per unit of flow when capacities are huge. Use BFS.",
      },
      {
        kind: "question",
        title: "Push, undo, push again",
        body: "Each pipe is labelled with how much more it can take. BFS tries neighbours in alphabetical order. Step through Edmonds-Karp and tap what each question asks for.",
        widget: {
          type: "iv-trace",
          props: {
            title: "Edmonds-Karp on a small network",
            frames: [
              { graph: { nodes: MF_NODES, edges: mfEdges(3, 2, 2, 2, 2, 2, 2), directed: true, roles: { pivot: ["S", "T"] } }, code: MF_CODE, line: 1, vars: { flow: 0 }, note: "Every pipe is empty. The labels are capacities, and S must send as much as it can to T." },
              { graph: { roles: { compare: ["S", "A", "B", "T"] }, activeEdges: [["S", "A"], ["A", "B"], ["B", "T"]] }, line: 5, vars: { flow: 0, push: 2 }, note: "BFS finds S → A → B → T, 3 pipes. The tightest has room 2, so 2 units go along it." },
              { graph: { edges: mfEdges(1, 2, 0, 2, 0, 2, 2), roles: { sorted: ["T"] } }, line: 9, vars: { flow: 2, undo: "A→B: 2" }, note: "A → B and B → T are full. The undo edge B → A now has 2 units: flow on A → B can be taken back." },
              { graph: { roles: { pivot: ["S", "T"] } }, line: 3, note: "BFS runs again on the remaining room.", pick: { prompt: "B → T is full. The new path reaches T from which node?", answer: "C" } },
              { graph: { edges: mfEdges(0, 2, 0, 1, 0, 1, 2), roles: { compare: ["S", "A", "C", "T"] }, activeEdges: [["S", "A"], ["A", "C"], ["C", "T"]] }, line: 9, vars: { flow: 3, undo: "A→B: 2" }, note: "S → A → C → T has room min(1, 2, 2) = 1. S → A is now full too." },
              { graph: { roles: { compare: ["S", "D", "B"] }, activeEdges: [["S", "D"], ["D", "B"]] }, line: 3, note: "BFS goes S → D → B. B → T is full, but A → B carries 2 units that can be undone.", pick: { prompt: "Which node can B still reach?", answer: "A" } },
              { graph: { edges: mfEdges(0, 1, 1, 0, 0, 0, 1), roles: { swap: ["A", "B"], compare: ["S", "D", "C", "T"] }, activeEdges: [["S", "D"], ["D", "B"], ["A", "B"], ["A", "C"], ["C", "T"]] }, line: 8, vars: { flow: 4, undo: "A→B: 1" }, note: "S → D → B → A → C → T pushes 1. Going B → A cancels 1 unit on A → B, which now flows A → C instead." },
              { graph: { roles: { compare: ["S"] } }, line: 4, note: "BFS once more: S → A is full, S → D has 1 left.", pick: { prompt: "No path reaches T now. Tap the **last** node this BFS reaches.", answer: "A" } },
              { graph: { roles: { sorted: ["S", "D", "B", "A"], removed: ["C", "T"] }, activeEdges: [["A", "C"], ["B", "T"]] }, line: 4, vars: { flow: 4, cut: "A→C + B→T = 4" }, note: "BFS reached S, D, B, A. The full pipes leaving them, A → C and B → T, hold 2 + 2 = 4: the max flow." },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer all three picks.", hint: "A pipe that carries flow can be walked backwards, by up to the amount it carries." },
        explanation: "The third path only exists because of the undo edge B → A. Without it the algorithm would stop at 3, which is the classic greedy mistake. When no path is left, the nodes BFS reaches mark the S side of a minimum cut.",
      },
      {
        kind: "question",
        title: "Watch the residual graph",
        body: "Run the max-flow simulator on the network from the trace. Then make B → T a capacity-5 pipe and run it again: does the undo edge still get used?",
        widget: {
          type: "viz-lab",
          props: {
            sim: "max-flow",
            input: "S>A:3, S>D:2, A>B:2, A>C:2, B>T:2, C>T:2, D>B:2\nS@6/50, A@34/14, D@34/86, B@62/60, C@70/12, T@94/50",
            allow: ["run"],
            task: "Run max flow from S to T and step to the end, where the minimum cut is shown.",
          },
        },
        question: { type: "widget", goal: { ran: "run" }, prompt: "Run max flow once.", hint: "Press the run button and step through each augmenting path." },
        explanation: "With B → T widened to 5, BFS finds enough room without undoing anything: S → D → B → T is open. Undo edges matter exactly when an early path took a pipe a later path needs.",
      },
      {
        kind: "question",
        title: "Price a cut",
        body: "In the trace's network (S → A 3, S → D 2, A → B 2, A → C 2, B → T 2, C → T 2, D → B 2), put **S and A** on one side and **B, C, D, T** on the other. Find the capacity of that cut.",
        question: { type: "number", answer: 6, hint: "Add the capacities of the pipes that start on the S side and end on the other side. Pipes pointing back don't count." },
        explanation: "S → D (2), A → B (2) and A → C (2) leave the S side: **6**. That's more than the flow of 4, so this isn't a minimum cut. The minimum, {S, A, B, D} against {C, T}, costs exactly 4.",
      },
      {
        kind: "question",
        title: "Model the problem",
        body: "Three couriers each make at most 2 deliveries. Each parcel needs one courier, and each courier can only take certain parcels. You want the most parcels delivered. How do you build the network?",
        question: {
          type: "choice",
          options: [
            "S → courier (capacity 2), courier → parcel (1), parcel → T (1)",
            "S → parcel (capacity 2), parcel → courier (1), courier → T (1)",
            "S → courier (capacity 1), courier → parcel (2), parcel → T (2)",
            "One edge per courier-parcel pair with capacity 2, and no S or T",
          ],
          answer: 0,
          feedback: {
            1: "Now each parcel could be delivered twice, and couriers would have no limit of 2.",
            2: "A courier could then make only one delivery, and a parcel could arrive twice.",
            3: "Max flow needs a source and a sink to measure what gets through.",
          },
          hint: "Put each limit on the edge that every unit for that thing must pass through.",
        },
        explanation: "Every delivery by a courier passes through S → courier, so that edge carries the limit 2. Each parcel is delivered at most once, so parcel → T has capacity 1. The max flow is the number of parcels delivered.",
      },
      {
        kind: "question",
        title: "The augment step",
        body: "Complete the update after BFS has found `path`, a list of `(u, v)` pipes from S to T. `room[u][v]` is what pipe u → v can still take.",
        question: {
          type: "blanks",
          code: "push = ___(room[u][v] for u, v in path)\nfor u, v in path:\n    room[u][v] ___ push\n    room[v][u] ___ push\nflow += push",
          language: "python",
          answers: [["min"], ["-="], ["+="]],
          options: ["min", "max", "sum", "-=", "+=", "="],
          hint: "The path can carry only what its tightest pipe allows. Then forward room shrinks and the undo room grows.",
        },
        explanation: "The bottleneck is the **min** room on the path. Pushing it uses up forward room (`-=`) and creates the same amount of undo room the other way (`+=`). Forgetting the second line is the most common max-flow bug.",
      },
      {
        kind: "code",
        title: "How much water gets through",
        body: "Write `max_flow(n, pipes, s, t)`. Nodes are `0` to `n - 1`; each `(u, v, cap)` is a one-way pipe. Return the maximum flow from `s` to `t` using BFS for the paths (Edmonds-Karp).\n\nAn n × n room table is fine here (n is at most 60). Several pipes can join the same pair: add their capacities.",
        language: "python",
        starter: `from collections import deque

def max_flow(n, pipes, s, t):
    room = [[0] * n for _ in range(n)]
    for u, v, cap in pipes:
        room[u][v] += cap
    flow = 0
    # repeat: BFS from s over pipes with room > 0, remembering each node's parent
    # if t is not reached, stop; otherwise push the bottleneck along the path
    return -1
`,
        solution: `from collections import deque

def max_flow(n, pipes, s, t):
    room = [[0] * n for _ in range(n)]
    for u, v, cap in pipes:
        room[u][v] += cap
    flow = 0
    while True:
        parent = [-1] * n
        parent[s] = s
        queue = deque([s])
        while queue and parent[t] == -1:
            u = queue.popleft()
            for v in range(n):
                if parent[v] == -1 and room[u][v] > 0:
                    parent[v] = u
                    queue.append(v)
        if parent[t] == -1:
            return flow
        push = float('inf')
        v = t
        while v != s:
            u = parent[v]
            push = min(push, room[u][v])
            v = u
        v = t
        while v != s:
            u = parent[v]
            room[u][v] -= push
            room[v][u] += push
            v = u
        flow += push
`,
        tests: [
          { id: "t1", description: "the trace's network (needs an undo edge)", assertionCode: `# S=0 A=1 D=2 B=3 C=4 T=5\n_r = max_flow(6, [(0, 1, 3), (0, 2, 2), (1, 3, 2), (1, 4, 2), (3, 5, 2), (4, 5, 2), (2, 3, 2)], 0, 5)\nassert _r == 4, f"expected 4 (the cut A->C plus B->T), got {_r}"` },
          { id: "t2", description: "no route at all", assertionCode: `_r = max_flow(4, [(0, 1, 5), (2, 3, 5)], 0, 3)\nassert _r == 0, f"nothing connects 0 to 3, so the flow is 0, got {_r}"` },
          { id: "t3", description: "parallel pipes add up", assertionCode: `_r = max_flow(3, [(0, 1, 4), (0, 1, 3), (1, 2, 10)], 0, 2)\nassert _r == 7, f"the two pipes 0->1 carry 4 + 3 = 7 together, got {_r}"` },
          { id: "t4", description: "the crossing pipe trap", assertionCode: `_r = max_flow(4, [(0, 1, 1), (0, 2, 1), (1, 2, 1), (1, 3, 1), (2, 3, 1)], 0, 3)\nassert _r == 2, f"expected 2, got {_r}"\n_r = max_flow(4, [(0, 1, 1000), (0, 2, 1000), (1, 2, 1), (1, 3, 1000), (2, 3, 1000)], 0, 3)\nassert _r == 2000, f"big capacities: expected 2000, got {_r}"` },
          { id: "t5", description: "a layered network of 50 nodes", assertionCode: `_p = [(0, i, 3) for i in range(1, 25)] + [(i, i + 24, 2) for i in range(1, 25)] + [(i + 24, 49, 5) for i in range(1, 25)] + [(i, i + 25, 1) for i in range(1, 24)]\n_r = max_flow(50, _p, 0, 49)\nassert _r == 71, f"expected 71, got {_r}"` },
        ],
        hints: ["Each round: BFS from `s` with a `parent` list, only stepping along pipes where `room[u][v] > 0`.", "Walk back from `t` with `parent` to find the bottleneck, then walk back again to subtract it forward and add it to `room[v][u]`."],
      },
      {
        kind: "recap",
        points: [
          "**Max flow**: push along augmenting paths until none is left; each push is the path's **bottleneck**.",
          "The **residual graph** has forward room and **undo edges**; skipping undo edges gives wrong, too-small answers.",
          "**Edmonds-Karp** finds each path with BFS: O(V·E²), whatever the capacities.",
          "**Max flow = min cut**: at the end, the nodes reachable from S form the S side, and the full edges leaving it are the bottleneck.",
          "Spot it by *the most at once*, *disjoint routes*, *the fewest links to cut*, and assignments with limits.",
        ],
      },
    ],
  },
];
