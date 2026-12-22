import type { ConceptLesson } from "../../learn/types.ts";

/** Fenced Python block for lesson prose. */
const py = (code: string) => "~~~python\n" + code.trim() + "\n~~~";

// ── shared trace data ──
const KUHN_CODE = [
  "def try_person(u, seen):",
  "    for v in likes[u]:",
  "        if v in seen: continue",
  "        seen.add(v)",
  "        if owner[v] is None or try_person(owner[v], seen):",
  "            owner[v] = u",
  "            return True",
  "    return False",
  "for u in people: try_person(u, set())",
];
const KUHN_GRAPH = {
  nodes: [
    { id: "A", x: 14, y: 10 },
    { id: "B", x: 14, y: 37 },
    { id: "C", x: 14, y: 63 },
    { id: "D", x: 14, y: 90 },
    { id: "1", x: 86, y: 10 },
    { id: "2", x: 86, y: 37 },
    { id: "3", x: 86, y: 63 },
    { id: "4", x: 86, y: 90 },
  ],
  edges: [
    ["A", "1"],
    ["A", "2"],
    ["B", "1"],
    ["C", "2"],
    ["C", "3"],
    ["C", "4"],
    ["D", "3"],
  ] as [string, string][],
};

const RHO_CODE = [
  "t = h = x0",
  "while True:                     # phase 1",
  "    t, h = f(t), f(f(h))",
  "    if t == h: break",
  "t, mu = x0, 0                   # phase 2",
  "while t != h:",
  "    t, h, mu = f(t), f(h), mu + 1",
  "lam, h = 1, f(t)                # phase 3",
  "while h != t: h, lam = f(h), lam + 1",
];
const RHO_GRAPH = {
  nodes: [
    { id: "5", x: 5, y: 50 },
    { id: "2", x: 21, y: 50 },
    { id: "7", x: 37, y: 50 },
    { id: "0", x: 55, y: 50 },
    { id: "3", x: 70, y: 14 },
    { id: "12", x: 94, y: 28 },
    { id: "4", x: 94, y: 72 },
    { id: "6", x: 70, y: 86 },
  ],
  edges: [
    ["5", "2"],
    ["2", "7"],
    ["7", "0"],
    ["0", "3"],
    ["3", "12"],
    ["12", "4"],
    ["4", "6"],
    ["6", "0"],
  ] as [string, string][],
  directed: true,
};
/** Tortoise and hare positions as roles (tortoise compare, hare pivot) plus badges. */
const th = (t: string, h: string) =>
  t === h ? { roles: { found: [t] }, badges: { [t]: "t h" } } : { roles: { compare: [t], pivot: [h] }, badges: { [t]: "t", [h]: "h" } };

/** Lessons 3 and 4 of "Advanced graphs": bipartite matching, cycle finding with tortoise and hare. */
export const ivFlowsLessonsB: ConceptLesson[] = [
  // ─────────────────────────────── 3. Bipartite matching ───────────────────────────────
  {
    id: "fnd-iv-flows-3-bipartite-matching",
    title: "Bipartite matching with augmenting paths",
    summary: "Pair people with slots by bumping earlier choices along alternating paths, and see the same thing as a flow.",
    level: "Professional",
    minutes: 15,
    xp: 90,
    steps: [
      {
        kind: "explain",
        title: "Pairing two kinds of thing",
        body: "A graph is **bipartite** when its nodes split into two sides (volunteers and shifts, students and projects) and every edge joins the two sides. A **matching** picks edges so that no node is used twice. The goal is usually a **maximum matching**: as many pairs as possible.\n\nGreedy fails. If Ana takes the only shift Ben can do, Ben is stuck, even though Ana had another option. The fix is an **augmenting path**: start at a free person, go to a shift, and if that shift is taken, move its current owner to another shift, and so on, until you reach a free shift. Flipping the path adds exactly one pair.\n\n**Kuhn's algorithm** tries this from each person in turn with a DFS:\n\n" +
          py(`
def try_person(u, seen):
    for v in likes[u]:
        if v in seen:
            continue
        seen.add(v)
        if owner[v] is None or try_person(owner[v], seen):
            owner[v] = u          # u takes v; the old owner moved on
            return True
    return False
`) +
          "\n\nEach attempt is O(E), so the whole thing is **O(V·E)**. For large inputs (tens of thousands of nodes), **Hopcroft-Karp** finds many paths per round and runs in O(E·√V).",
      },
      {
        kind: "explain",
        title: "Spotting it, and the traps",
        body: "**How to spot it:** *\"assign each X to at most one Y\"*, *\"pair up\"*, *\"each worker does one task\"*, *\"how many can be served\"*. Grids count too: in a domino tiling, colour the board like a chessboard and every domino joins a dark square to a light one.\n\nThe same problem as a **flow**: S → each person (capacity 1), person → shift for each allowed pair (capacity 1), each shift → T (capacity 1). The max flow is the max matching, and an augmenting path in the flow is the same bumping chain.\n\nTwo results worth naming:\n\n- **König's theorem:** in a bipartite graph, the fewest nodes that touch every edge (a minimum vertex cover) equals the maximum matching.\n- **Hall's condition:** every person can be matched exactly when every group of k people likes at least k different shifts between them.\n\n**Pitfalls:**\n\n- Give each new person a **fresh** `seen` set. Reusing one across people misses paths; never resetting inside one attempt is what keeps it fast.\n- If the graph is **not** bipartite (an odd cycle), Kuhn's can be wrong. General matching needs the Blossom algorithm, which is rarely expected in interviews.\n- With costs (the cheapest assignment), you need the Hungarian algorithm or min-cost flow instead.",
      },
      {
        kind: "question",
        title: "Bump and reassign",
        body: "Volunteers A to D, shifts 1 to 4. Each person tries their shifts in number order. Bold lines are current pairs. Step through Kuhn's algorithm and tap what each question asks for.",
        widget: {
          type: "iv-trace",
          props: {
            title: "Kuhn's algorithm",
            frames: [
              { graph: KUHN_GRAPH, code: KUHN_CODE, line: 9, vars: { pairs: 0 }, note: "A line means the volunteer can work that shift. Nobody has a shift yet." },
              { graph: { roles: { swap: ["A", "1"] }, activeEdges: [["A", "1"]] }, line: 6, vars: { pairs: 1, owner: "1:A" }, note: "A tries shift 1. It's free, so A takes it." },
              { graph: { roles: { compare: ["B", "1"], pivot: ["A"] }, activeEdges: [["A", "1"]] }, line: 5, note: "B can only do shift 1, and A has it. B asks: can A move?", pick: { prompt: "Which shift does A move to?", answer: "2" } },
              { graph: { roles: { swap: ["A", "B", "1", "2"] }, activeEdges: [["A", "2"], ["B", "1"]] }, line: 7, vars: { pairs: 2, owner: "1:B 2:A" }, note: "Shift 2 is free, so the path B → 1 → A → 2 flips: B gets 1 and A gets 2." },
              { graph: { roles: { compare: ["C", "2"], pivot: ["A", "B"] }, activeEdges: [["A", "2"], ["B", "1"]] }, line: 8, note: "C tries 2. A would have to take 1 back, and B has nowhere else to go: that chain fails.", pick: { prompt: "Which shift does C take now?", answer: "3" } },
              { graph: { roles: { swap: ["C", "3"] }, activeEdges: [["A", "2"], ["B", "1"], ["C", "3"]] }, line: 6, vars: { pairs: 3, owner: "1:B 2:A 3:C" }, note: "Shift 3 is free, so C takes it." },
              { graph: { roles: { compare: ["D", "3"], pivot: ["C"] }, activeEdges: [["A", "2"], ["B", "1"], ["C", "3"]] }, line: 5, note: "D can only do shift 3, which C has. C tries to move: shift 2 fails again, as before.", pick: { prompt: "Where does C move to?", answer: "4" } },
              { graph: { roles: { sorted: ["A", "B", "C", "D", "1", "2", "3", "4"] }, activeEdges: [["A", "2"], ["B", "1"], ["C", "4"], ["D", "3"]] }, line: 9, vars: { pairs: 4, owner: "1:B 2:A 3:D 4:C" }, note: "D → 3 → C → 4 flips. All four have a shift: a **perfect matching**. Greedy, with no bumping, would have stopped at 3." },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer all three picks.", hint: "A taken shift is only useful if its current owner can move somewhere else that is free (or can move someone else)." },
        explanation: "Each person's attempt either finds an augmenting path, adding one pair, or proves no path from them exists right now. People already matched stay matched; they only change which shift they hold.",
      },
      {
        kind: "question",
        title: "Match your own graph",
        body: "Run the matching simulator. Then add a fifth volunteer E who can only do shift 3, and run it again: who is left out, and does the number of pairs change?",
        widget: {
          type: "viz-lab",
          props: {
            sim: "bipartite-matching",
            input: "A-1, A-2, B-1, C-2, C-3, C-4, D-3",
            allow: ["run"],
            task: "Run the matching and watch each augmenting path flip.",
          },
        },
        question: { type: "widget", goal: { ran: "run" }, prompt: "Run the matching once.", hint: "Press the run button, then step until all volunteers have been tried." },
        explanation: "With E added there are 5 volunteers but D and E both need shift 3, so Hall's condition fails for {D, E}: two people, one shift between them. The matching stays at 4.",
      },
      {
        kind: "question",
        title: "As a flow network",
        body: "5 volunteers, 7 shifts and 12 allowed (volunteer, shift) pairs. You build the flow model: a source, a sink, and capacity-1 edges. How many edges does the network have?",
        question: { type: "number", answer: 24, hint: "Count the edges out of the source, the edges for the pairs, and the edges into the sink." },
        explanation: "5 edges S → volunteer, 12 volunteer → shift, and 7 shift → T: **24**. The max flow through it equals the max matching.",
      },
      {
        kind: "question",
        title: "König's theorem",
        body: "In a bipartite graph of mentors and students, the maximum matching has 6 pairs. What is the smallest number of people you can pick so that every possible mentor-student edge touches at least one of them?",
        question: {
          type: "choice",
          options: ["Exactly 12", "Exactly 6", "At least 7", "It depends on the edges"],
          answer: 1,
          feedback: {
            0: "Both ends of each pair would be twice as many as needed: one end per matched edge is enough.",
            2: "König's theorem gives equality, not a gap.",
            3: "For bipartite graphs the answer is fixed by the matching size alone.",
          },
          hint: "Each matched pair needs at least one of its two people in the set. König's theorem says that's also enough.",
        },
        explanation: "The 6 matched edges share no people, so any cover needs at least 6. König's theorem says a cover of exactly **6** always exists in a bipartite graph. In general graphs this fails: a triangle has matching 1 but needs 2.",
      },
      {
        kind: "question",
        title: "Fill in the bumping step",
        body: "Complete Kuhn's attempt for one person. `owner[v]` is the person holding shift v, or `None`.",
        question: {
          type: "blanks",
          code: "def try_person(u, seen):\n    for v in likes[u]:\n        if v in seen:\n            continue\n        seen.add(v)\n        if owner[v] is None or ___:\n            ___ = u\n            return True\n    return ___",
          language: "python",
          answers: [["try_person(owner[v], seen)"], ["owner[v]"], ["False"]],
          options: ["try_person(owner[v], seen)", "try_person(v, seen)", "owner[v]", "owner[u]", "False", "True"],
          hint: "If the shift is taken, its current owner has to find another shift. Only then does u take it.",
        },
        explanation: "The recursive call asks the **current owner** to move, using the same `seen` so nobody is offered a shift twice in one attempt. If they can, `owner[v] = u`. A person with no workable shift returns **False**.",
      },
      {
        kind: "code",
        title: "Fill the rota",
        body: "Write `max_matching(n_people, n_shifts, likes)`. People are `0` to `n_people - 1`, shifts `0` to `n_shifts - 1`, and each `(p, s)` in `likes` means person p can work shift s. Return the largest number of people that can each get a different shift.\n\n" +
          py(`
max_matching(2, 2, [(0, 0), (0, 1), (1, 0)])   # 2: person 0 takes shift 1
`),
        language: "python",
        starter: `def max_matching(n_people, n_shifts, likes):
    options = [[] for _ in range(n_people)]
    for p, s in likes:
        options[p].append(s)
    owner = [None] * n_shifts
    # for each person, try to find an augmenting path with a fresh seen set
    return -1
`,
        solution: `def max_matching(n_people, n_shifts, likes):
    options = [[] for _ in range(n_people)]
    for p, s in likes:
        options[p].append(s)
    owner = [None] * n_shifts

    def try_person(u, seen):
        for v in options[u]:
            if v in seen:
                continue
            seen.add(v)
            if owner[v] is None or try_person(owner[v], seen):
                owner[v] = u
                return True
        return False

    return sum(1 for u in range(n_people) if try_person(u, set()))
`,
        tests: [
          { id: "t1", description: "the trace (A..D = 0..3, shifts 1..4 = 0..3)", assertionCode: `_r = max_matching(4, 4, [(0, 0), (0, 1), (1, 0), (2, 1), (2, 2), (2, 3), (3, 2)])\nassert _r == 4, f"everyone can get a shift: expected 4, got {_r}"` },
          { id: "t2", description: "greedy would stop at 1", assertionCode: `_r = max_matching(2, 2, [(0, 0), (0, 1), (1, 0)])\nassert _r == 2, f"person 0 should move to shift 1 so person 1 can have shift 0: expected 2, got {_r}"` },
          { id: "t3", description: "two people, one shift", assertionCode: `_r = max_matching(3, 3, [(0, 2), (1, 2), (2, 0), (2, 1)])\nassert _r == 2, f"persons 0 and 1 both need shift 2, so only one of them gets it: expected 2, got {_r}"\n_r = max_matching(3, 2, [])\nassert _r == 0, f"with no allowed pairs nobody gets a shift, got {_r}"` },
          { id: "t4", description: "long bumping chains, 60 people", assertionCode: `_n = 60\n_likes = [(p, s) for p in range(_n) for s in range(p + 1)]\n_r = max_matching(_n, _n, _likes)\nassert _r == _n, f"person p likes shifts 0..p, so everyone fits: expected {_n}, got {_r}"` },
        ],
        hints: ["Write `try_person(u, seen)` inside the function so it can see `options` and `owner`.", "Call it once per person with `set()` and count how many calls return True."],
      },
      {
        kind: "recap",
        points: [
          "A **bipartite matching** pairs nodes across two sides with no node used twice.",
          "Greedy fails; an **augmenting path** bumps owners along a chain and adds one pair.",
          "**Kuhn's algorithm**: one DFS per person with a fresh `seen`, O(V·E). Hopcroft-Karp for big inputs.",
          "As a **flow**: S → people → shifts → T, all capacity 1.",
          "**König**: minimum vertex cover = maximum matching (bipartite only). **Hall**: every k people need k shifts between them.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 4. Tortoise and hare ───────────────────────────────
  {
    id: "fnd-iv-flows-4-cycle-finding",
    title: "Cycle finding with tortoise and hare",
    summary: "Detect a loop with two pointers and O(1) memory, then find where it starts and how long it is.",
    level: "Professional",
    minutes: 14,
    xp: 90,
    steps: [
      {
        kind: "explain",
        title: "Sequences that must loop",
        body: "Take any rule `next = f(current)` over a **finite** set of values: a linked list's `next`, a hash that maps numbers to numbers, a state machine. Start somewhere and keep applying f. Since there are only finitely many values, you must eventually revisit one, and from then on you go round the same loop forever.\n\nThe path looks like the Greek letter **ρ** (rho): a **tail** of μ (mu) values that are visited once, then a **loop** of λ (lambda) values.\n\nA set of seen values finds the loop, but it costs O(μ + λ) memory. **Floyd's tortoise and hare** uses **O(1)**:\n\n1. **Phase 1:** the tortoise moves 1 step, the hare 2 steps, until they land on the same value. Inside the loop the hare gains one step per move, so it must catch the tortoise.\n2. **Phase 2:** put the tortoise back at the start. Move both **1 step** at a time. They meet exactly at the **start of the loop**, after μ steps.\n3. **Phase 3:** walk once round the loop from there to count λ.",
      },
      {
        kind: "explain",
        title: "Why phase 2 works, and the traps",
        body: "When they first meet, the tortoise has made m moves and the hare 2m, so the hare is m steps further round the same loop: **m is a multiple of λ**. Now walk μ more steps from the meeting point. In total that is m + μ steps from the start, which is the same place as μ steps, because the extra m goes round the loop a whole number of times. And μ steps from the start is the loop's first value. So a pointer from the start and a pointer from the meeting point, both moving 1 at a time, meet there.\n\n**How to spot it:** *\"does the list loop back\"*, *\"does this process ever repeat\"*, *\"where does the loop start\"*, *\"find the repeat using constant extra memory\"*, or any \"apply this rule again and again\" sequence (digit sums, modular maps, `next` pointers).\n\n**Pitfalls:**\n\n- In a linked list, check `fast and fast.next` before `fast.next.next`, or a list without a loop crashes.\n- Start **both** at the head. Starting the hare one ahead changes the phase 2 maths.\n- Compare **nodes** (`is`), not values: two different nodes can hold the same value.\n- The meeting point of phase 1 is usually **not** the loop's start.",
      },
      {
        kind: "question",
        title: "Chase round the loop",
        body: "The rule is f(x) = (x·x + 3) mod 13, starting at 5. Each arrow goes from x to f(x). **t** is the tortoise and **h** the hare. Step through and tap what each question asks for.",
        widget: {
          type: "iv-trace",
          props: {
            title: "Floyd's cycle finding",
            frames: [
              { graph: { ...RHO_GRAPH, ...th("5", "5") }, code: RHO_CODE, line: 1, vars: { moves: 0 }, note: "Both start at 5. The values 5, 2, 7 form the tail; the rest is the loop." },
              { graph: th("2", "7"), line: 3, vars: { moves: 1 }, note: "The tortoise steps once to 2. The hare steps twice: 5 → 2 → 7." },
              { graph: th("7", "3"), line: 3, vars: { moves: 2 }, note: "t = 7, h = 3. The hare is already in the loop.", pick: { prompt: "Where is the hare after its next move (two steps)?", answer: "4" } },
              { graph: th("0", "4"), line: 3, vars: { moves: 3 }, note: "Both are in the loop now. Each move, the hare gains one step on the tortoise.", pick: { prompt: "Where do they meet?", answer: "12" } },
              { graph: th("3", "0"), line: 3, vars: { moves: 4 }, note: "t = 3, h = 0: the hare is one step behind the tortoise now." },
              { graph: th("12", "12"), line: 4, vars: { moves: 5 }, note: "They meet at 12 after 5 moves. So there is a loop, but 12 is not where it starts." },
              { graph: { roles: { compare: ["5"], pivot: ["12"] }, badges: { "5": "t", "12": "h" } }, line: 5, vars: { mu: 0 }, note: "Phase 2: the tortoise goes back to 5 and the hare stays at 12.", pick: { prompt: "Now both move **one** step at a time. Where do they meet?", answer: "0" } },
              { graph: th("2", "4"), line: 7, vars: { mu: 1 }, note: "t = 2, h = 4." },
              { graph: th("7", "6"), line: 7, vars: { mu: 2 }, note: "t = 7, h = 6." },
              { graph: th("0", "0"), line: 6, vars: { mu: 3 }, note: "They meet at 0 after 3 steps: the tail is 5, 2, 7, so **μ = 3** and the loop starts at 0." },
              { graph: { roles: { found: ["0"], sorted: ["3", "12", "4", "6"] } }, line: 9, vars: { mu: 3, lam: 5 }, note: "Walking once round from 0 takes 5 steps (0, 3, 12, 4, 6): **λ = 5**." },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer all three picks.", hint: "Apply the arrows: one arrow for the tortoise, two for the hare in phase 1, one each in phase 2." },
        explanation: "Phase 1 took 5 moves, phase 2 took μ = 3 and phase 3 took λ = 5. Only two pointers were ever stored, however long the sequence.",
      },
      {
        kind: "question",
        title: "Your own rule",
        body: "The simulator's rule is f(x) = (A·x² + B·x + C) mod M. It starts on the trace's rule, x² + 3 mod 13 from 5. Run it, then change only x0 (the last number) a few times: the loop often stays the same while the tail changes.",
        widget: {
          type: "viz-lab",
          props: {
            sim: "cycle-finding",
            input: "1, 0, 3, 13, 5",
            allow: ["floyd", "table"],
            task: "Run **Tortoise and hare**, and check μ and λ against the drawing.",
          },
        },
        question: { type: "widget", goal: { ran: "floyd" }, prompt: "Run tortoise and hare once.", hint: "Press **Tortoise and hare**, then step through all three phases." },
        explanation: "Different starts usually fall into the same loop from different tails, so λ stays the same while μ changes. That's why phase 2 needs the start, and phase 3 needs only the loop.",
      },
      {
        kind: "question",
        title: "Count the values",
        body: "A sequence has a tail of 7 values before its loop, and the loop holds 4 values. How many different values does it ever visit?",
        question: { type: "number", answer: 11, hint: "Every tail value and every loop value is visited, and none of them twice before the loop repeats." },
        explanation: "μ + λ = 7 + 4 = **11** distinct values. That's also the number of steps until the first repeat, and why a seen-set needs O(μ + λ) memory.",
      },
      {
        kind: "question",
        title: "After the first meeting",
        body: "The tortoise and hare have just met in phase 1. What do you do to find the first value of the loop?",
        question: {
          type: "choice",
          options: [
            "Return the meeting point: it is the start of the loop",
            "Keep moving the hare two steps until it returns to the meeting point",
            "Move the tortoise back to the start, then move both one step until they meet",
            "Move the hare back to the start, then keep it moving two steps at a time",
          ],
          answer: 2,
          feedback: {
            0: "In the trace they met at 12, but the loop started at 0.",
            1: "Going round the loop measures how long it is, not where it starts.",
            3: "The hare must slow to one step for the distances to line up.",
          },
          hint: "The meeting point is a whole number of loops ahead of where a pointer at the start will be.",
        },
        explanation: "From the start and from the meeting point, both pointers are the same number of steps (μ) away from the loop's first value, so moving them together **one step at a time** makes them meet right there.",
      },
      {
        kind: "question",
        title: "Fill in phase 2",
        body: "Complete phase 2 for a linked list. `meet` is the node where the two pointers met in phase 1.",
        question: {
          type: "blanks",
          code: "slow = ___\nfast = meet\nwhile slow is not fast:\n    slow = slow.next\n    fast = ___\nreturn ___",
          language: "python",
          answers: [["head"], ["fast.next"], ["slow", "fast"]],
          options: ["head", "meet", "fast.next", "fast.next.next", "slow", "None"],
          hint: "One pointer restarts, and in this phase both move at the same speed.",
        },
        explanation: "The slow pointer restarts at **head**, and the fast one now moves one node at a time (`fast.next`). Where they meet is the first node of the loop, so return **slow** (or fast: they are the same node).",
      },
      {
        kind: "code",
        title: "Measure the rho",
        body: "Write `cycle_info(f, x0)` for a function `f` and a start value `x0`. Return the tuple `(mu, lam)`: the length of the tail before the loop and the length of the loop. Use tortoise and hare (don't store the values you visit).\n\n" +
          py(`
cycle_info(lambda x: (x * x + 3) % 13, 5)   # (3, 5)
cycle_info(lambda x: (x + 1) % 5, 0)        # (0, 5): no tail
`),
        language: "python",
        starter: `def cycle_info(f, x0):
    # phase 1: tortoise 1 step, hare 2 steps, until they meet
    # phase 2: tortoise back to x0, both 1 step, count mu
    # phase 3: walk round the loop once, count lam
    return None
`,
        solution: `def cycle_info(f, x0):
    t, h = f(x0), f(f(x0))
    while t != h:
        t, h = f(t), f(f(h))
    mu, t = 0, x0
    while t != h:
        t, h = f(t), f(h)
        mu += 1
    lam, h = 1, f(t)
    while h != t:
        h = f(h)
        lam += 1
    return (mu, lam)
`,
        tests: [
          { id: "t1", description: "the trace's rule", assertionCode: `_r = cycle_info(lambda x: (x * x + 3) % 13, 5)\nassert _r == (3, 5), f"expected (3, 5), got {_r}"\n_r = cycle_info(lambda x: (x * x + 6) % 17, 6)\nassert _r == (3, 5), f"x*x + 6 mod 17 from 6 also has tail 3 and loop 5, got {_r}"` },
          { id: "t2", description: "a pure loop and a fixed point", assertionCode: `_r = cycle_info(lambda x: (x + 1) % 5, 0)\nassert _r == (0, 5), f"0 is already in the loop: expected (0, 5), got {_r}"\n_r = cycle_info(lambda x: x // 2, 40)\nassert _r == (6, 1), f"40, 20, 10, 5, 2, 1, then 0 forever: expected (6, 1), got {_r}"` },
          { id: "t3", description: "longer sequences", assertionCode: `_f = lambda x: (x * x + 1) % 10007\n_r = cycle_info(_f, 3)\nassert _r == (3, 186), f"start 3: expected (3, 186), got {_r}"\n_r = cycle_info(_f, 11)\nassert _r == (59, 15), f"start 11: expected (59, 15), got {_r}"` },
          { id: "t4", description: "same loop, different tails", assertionCode: `_f = lambda x: (x * x + 3) % 100003\n_r = cycle_info(_f, 3)\nassert _r == (140, 66), f"start 3: expected (140, 66), got {_r}"\n_r = cycle_info(_f, 5)\nassert _r == (213, 66), f"start 5: expected (213, 66), got {_r}"` },
        ],
        hints: ["Phase 1 can start with `t, h = f(x0), f(f(x0))` and loop while `t != h`.", "After phase 2, `t` is the first loop value. Count steps from `f(t)` until you're back at `t`, starting the count at 1."],
      },
      {
        kind: "code",
        title: "Where does the playlist loop?",
        body: "A playlist is a linked list of `Node` objects (`node.val`, `node.next`). A bug may point the last song back at an earlier one. Write `loop_start(head)`: return the **node** where the loop begins, or `None` if the list ends. Use O(1) extra memory.\n\nA hidden helper builds the tests: `make_list(values, loop_to)` returns the list of nodes, with the last one pointing back to `nodes[loop_to]` (or to nothing when `loop_to` is -1). Several songs can share a value, so compare nodes with `is`.",
        language: "python",
        setup: `class Node:
    def __init__(self, val, next=None):
        self.val = val
        self.next = next

def make_list(values, loop_to=-1):
    nodes = [Node(v) for v in values]
    for a, b in zip(nodes, nodes[1:]):
        a.next = b
    if loop_to >= 0 and nodes:
        nodes[-1].next = nodes[loop_to]
    return nodes
`,
        starter: `def loop_start(head):
    slow = fast = head
    # phase 1: move slow 1 and fast 2 until they meet, or fast runs off the end
    # phase 2: restart one pointer at head and move both 1 at a time
    return head
`,
        solution: `def loop_start(head):
    slow = fast = head
    while fast is not None and fast.next is not None:
        slow = slow.next
        fast = fast.next.next
        if slow is fast:
            slow = head
            while slow is not fast:
                slow = slow.next
                fast = fast.next
            return slow
    return None
`,
        tests: [
          { id: "t1", description: "a loop back to the third song", assertionCode: `_n = make_list([4, 8, 15, 16, 23, 42], 2)\n_r = loop_start(_n[0])\nassert _r is _n[2], f"the loop starts at the node holding 15, got {getattr(_r, 'val', _r)}"` },
          { id: "t2", description: "no loop, and a single song looping on itself", assertionCode: `_n = make_list([1, 2, 3])\n_r = loop_start(_n[0])\nassert _r is None, f"the list ends, so return None, got {getattr(_r, 'val', _r)}"\n_s = make_list([7], 0)\n_r = loop_start(_s[0])\nassert _r is _s[0], f"one node pointing at itself loops at itself, got {getattr(_r, 'val', _r)}"` },
          { id: "t3", description: "repeated values", assertionCode: `_n = make_list([5, 5, 5, 5, 5, 5], 3)\n_r = loop_start(_n[0])\nassert _r is _n[3], f"every song is 5, so compare nodes, not values: expected node index 3, got index {next((i for i, x in enumerate(_n) if x is _r), None)}"` },
          { id: "t4", description: "a long playlist", assertionCode: `_n = make_list(list(range(20000)), 12345)\n_r = loop_start(_n[0])\nassert _r is _n[12345], f"expected the node holding 12345, got {getattr(_r, 'val', _r)}"\nassert loop_start(None) is None, "an empty playlist has no loop"` },
        ],
        hints: ["Guard the hare with `while fast is not None and fast.next is not None`.", "When `slow is fast`, set `slow = head` and step both by one until they are the same node."],
      },
      {
        kind: "recap",
        points: [
          "Repeating `next = f(x)` over finitely many values must loop: a **tail** of μ values, then a **loop** of λ.",
          "**Phase 1:** tortoise 1 step, hare 2 steps, until they meet. That proves a loop exists.",
          "**Phase 2:** tortoise back to the start, both 1 step: they meet at the loop's first value after μ steps.",
          "**Phase 3:** go round once to get λ. All of it is O(μ + λ) time and **O(1)** memory.",
          "In lists, guard `fast and fast.next`, start both at the head, and compare nodes with `is`.",
        ],
      },
    ],
  },
];
