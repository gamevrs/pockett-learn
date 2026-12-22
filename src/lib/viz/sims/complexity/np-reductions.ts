import { layoutNodes, noInput } from "../../input.ts";
import { defineSim, type VizFrame, type VizQuestion } from "../../types.ts";

/**
 * A map of classic NP-complete problems and the polynomial-time reductions between them. An arrow X → Y means any
 * instance of X can be turned, in polynomial time, into an instance of Y with the same yes/no answer; so a fast Y
 * solver gives a fast X solver, and if X is NP-hard then so is Y. "Explain" steps through a small worked instance of
 * one reduction; "Chain" follows the arrows from SAT (NP-complete by the Cook-Levin theorem) to a chosen problem.
 * All instances and wording are written for Pockett.
 */

type State = Record<string, never>;

export const NAMES: Record<string, string> = {
  SAT: "SAT",
  "3SAT": "3-SAT",
  IS: "Independent set",
  VC: "Vertex cover",
  CLQ: "Clique",
  HC: "Hamiltonian cycle",
  TSP: "TSP",
  SSUM: "Subset sum",
  PART: "Partition",
  KNAP: "Knapsack",
};

const PLACES: Record<string, [number, number]> = {
  SAT: [10, 15],
  "3SAT": [32, 15],
  IS: [56, 15],
  CLQ: [86, 15],
  VC: [56, 48],
  HC: [14, 55],
  TSP: [14, 90],
  SSUM: [44, 78],
  PART: [70, 92],
  KNAP: [86, 62],
};

/** The arrows of the map, with a one-line reason each. */
export const ARROWS: [string, string, string][] = [
  ["SAT", "3SAT", "split long clauses and pad short ones"],
  ["3SAT", "IS", "a triangle per clause, every x joined to every ¬x"],
  ["IS", "VC", "the vertices outside an independent set cover every edge"],
  ["VC", "IS", "the vertices outside a cover are independent"],
  ["IS", "CLQ", "swap edges and non-edges"],
  ["CLQ", "IS", "swap the edges back"],
  ["3SAT", "HC", "variable paths and clause detours (too big to show)"],
  ["HC", "TSP", "distance 1 on edges, 2 elsewhere, budget n"],
  ["3SAT", "SSUM", "a digit per variable and per clause (too big to show)"],
  ["SSUM", "PART", "add the number |sum − 2T|"],
  ["SSUM", "KNAP", "weight = value = each number, capacity T"],
];

const mapNodes = () => Object.entries(PLACES).map(([id, [x, y]]) => ({ id, x, y }));
const mapEdges = (): [string, string][] => ARROWS.map(([a, b]) => [a, b]);

function mapFrame(note: string, extra: { roles?: Record<string, string[]>; lit?: [string, string][]; badges?: Record<string, string> } & Omit<Partial<VizFrame>, "roles"> = {}): VizFrame {
  const { roles = {}, lit = [], badges, ...rest } = extra;
  return { graph: { nodes: mapNodes(), edges: mapEdges(), directed: true, roles, activeEdges: lit, badges }, note, ...rest };
}

/** The arrows from SAT to `target` along a shortest chain (arrows tried in the order listed). */
export function chainTo(target: string): string[] {
  const prev = new Map<string, string>([["SAT", ""]]);
  const queue = ["SAT"];
  while (queue.length) {
    const u = queue.shift()!;
    for (const [a, b] of ARROWS) {
      if (a !== u || prev.has(b)) continue;
      prev.set(b, a);
      queue.push(b);
    }
  }
  const path = [target];
  while (path[0] !== "SAT") path.unshift(prev.get(path[0])!);
  return path;
}

// ── worked instances ──

type Tone = "active" | "done" | "path" | "wall";
const rowTones = (rows: number[], tone: Tone, cols = 2) => rows.flatMap((r) => Array.from({ length: cols }, (_, c) => ({ r, c, tone })));

function sat3satFrames(): VizFrame[] {
  const original: [string, string][] = [
    ["C1", "x1 ∨ ¬x2 ∨ x3 ∨ x4"],
    ["C2", "x2 ∨ ¬x3"],
    ["C3", "¬x1"],
    ["C4", "x2 ∨ x3 ∨ ¬x4"],
  ];
  const c1: [string, string][] = [
    ["C1a", "x1 ∨ ¬x2 ∨ y1"],
    ["C1b", "¬y1 ∨ x3 ∨ x4"],
  ];
  const c2: [string, string][] = [
    ["C2a", "x2 ∨ ¬x3 ∨ z1"],
    ["C2b", "x2 ∨ ¬x3 ∨ ¬z1"],
  ];
  const c3: [string, string][] = [
    ["C3a", "¬x1 ∨ u1 ∨ u2"],
    ["C3b", "¬x1 ∨ u1 ∨ ¬u2"],
    ["C3c", "¬x1 ∨ ¬u1 ∨ u2"],
    ["C3d", "¬x1 ∨ ¬u1 ∨ ¬u2"],
  ];
  const g = (rows: [string, string][]) => rows.map((r) => r.slice());
  const s1 = [...c1, original[1], original[2], original[3]];
  const s2 = [...c1, ...c2, original[2], original[3]];
  const s3 = [...c1, ...c2, ...c3, original[3]];
  return [
    {
      grid: g(original),
      line: 1,
      vars: { clauses: 4, "new vars": 0 },
      note: "A SAT formula: four clauses joined by ∧, with 4, 2, 1 and 3 literals. 3-SAT allows exactly 3 per clause, so rewrite each one.",
    },
    { grid: g(original), cells: rowTones([3], "active"), line: 2, vars: { clauses: 4, "new vars": 0 }, note: "C4 has exactly 3 literals: keep it as it is." },
    {
      grid: g([...s1]),
      cells: rowTones([0, 1], "active"),
      line: 3,
      vars: { clauses: 5, "new vars": 1 },
      note: "C1 has 4 literals: split it with a new variable y1. C1a says x1 or ¬x2, or else y1; C1b says if y1, then x3 or x4.",
    },
    {
      grid: g([...s1]),
      cells: rowTones([0, 1], "path"),
      line: 3,
      vars: { clauses: 5, "new vars": 1 },
      note: "If a literal of C1 is true, y1 can satisfy the other half. If all four are false, C1a needs y1 and C1b needs ¬y1: impossible.",
    },
    {
      grid: g(s2),
      cells: rowTones([2, 3], "active"),
      line: 4,
      vars: { clauses: 6, "new vars": 2 },
      note: "C2 has 2 literals: pad it with a new z1, once plain and once negated. Whatever z1 is, one copy still needs x2 or ¬x3.",
    },
    {
      grid: g(s3),
      cells: rowTones([4, 5, 6, 7], "active"),
      line: 5,
      vars: { clauses: 9, "new vars": 4 },
      note: "C3 has 1 literal: four copies with every sign pattern of new u1 and u2. One copy has both padding literals false, so ¬x1 must hold.",
    },
    {
      grid: g(s3),
      cells: rowTones([0, 1, 2, 3, 4, 5, 6, 7, 8], "path"),
      line: 6,
      vars: { clauses: 9, "new vars": 4 },
      note: "9 clauses of exactly 3 literals, built in time linear in the formula's size, satisfiable exactly when the original is: SAT ≤p 3-SAT.",
    },
    {
      grid: g(s3),
      cells: rowTones([0, 1, 2, 3, 4, 5, 6, 7, 8], "done"),
      line: 6,
      vars: { x1: "F", x2: "T", x3: "F", x4: "T", y1: "T" },
      note: "Check: x1 = F, x2 = T, x3 = F, x4 = T satisfies the original. Add y1 = T (C1a needs it) and any z1, u1, u2: all 9 new clauses hold.",
    },
  ];
}

// 3-SAT → IS: literal nodes laid out so no conflict edge runs through another node
const IS_NODES: { id: string; lit: string; x: number; y: number; clause: number }[] = [
  { id: "A1", lit: "x1", x: 6, y: 46, clause: 0 },
  { id: "A2", lit: "x2", x: 16, y: 10, clause: 0 },
  { id: "A3", lit: "¬x3", x: 28, y: 46, clause: 0 },
  { id: "B1", lit: "¬x1", x: 38, y: 92, clause: 1 },
  { id: "B2", lit: "x2", x: 62, y: 92, clause: 1 },
  { id: "B3", lit: "x3", x: 50, y: 58, clause: 1 },
  { id: "C1", lit: "x1", x: 94, y: 46, clause: 2 },
  { id: "C2", lit: "¬x2", x: 72, y: 46, clause: 2 },
  { id: "C3", lit: "x3", x: 84, y: 10, clause: 2 },
];
const negate = (l: string) => (l.startsWith("¬") ? l.slice(1) : `¬${l}`);

/** The reduction's graph for the clauses as literal lists: triangle edges and conflict edges. */
export function threeSatGraph(clauses: string[][]): { triangle: [number, number][]; conflict: [number, number][]; nodes: { clause: number; lit: string }[] } {
  const nodes = clauses.flatMap((c, ci) => c.map((lit) => ({ clause: ci, lit })));
  const triangle: [number, number][] = [];
  const conflict: [number, number][] = [];
  for (let i = 0; i < nodes.length; i++)
    for (let j = i + 1; j < nodes.length; j++) {
      if (nodes[i].clause === nodes[j].clause) triangle.push([i, j]);
      else if (nodes[i].lit === negate(nodes[j].lit)) conflict.push([i, j]);
    }
  return { triangle, conflict, nodes };
}

function threeSatIsFrames(): VizFrame[] {
  const clauses = [0, 1, 2].map((c) => IS_NODES.filter((n) => n.clause === c).map((n) => n.lit));
  const { triangle, conflict } = threeSatGraph(clauses);
  const id = (i: number) => IS_NODES[i].id;
  const tri = triangle.map(([a, b]) => [id(a), id(b)] as [string, string]);
  const con = conflict.map(([a, b]) => [id(a), id(b)] as [string, string]);
  const nodes = IS_NODES.map(({ id: nid, x, y }) => ({ id: nid, x, y }));
  const badges = Object.fromEntries(IS_NODES.map((n) => [n.id, n.lit]));
  const formula = clauses.map((c) => `(${c.join(" ∨ ")})`).join(" ∧ ");
  const f = (note: string, line: number, edges: [string, string][], extra: { roles?: Record<string, string[]>; lit?: [string, string][] } = {}): VizFrame => ({
    graph: { nodes, edges, directed: false, roles: extra.roles ?? {}, activeEdges: extra.lit ?? [], badges },
    vars: { k: 3 },
    line,
    note,
  });
  const pick = ["A1", "B2", "C1"];
  return [
    f(`Start from the formula ${formula}: 3 clauses, 3 literals each.`, 1, []),
    f(`Make one triangle per clause, one vertex per literal (see the tags). An independent set takes at most one vertex per triangle.`, 1, tri),
    f(`Join every literal to every copy of its negation: x1 to ¬x1 and so on. Now no independent set can hold a contradiction.`, 2, [...tri, ...con], { lit: con }),
    f(`Ask: is there an independent set of size k = 3, the number of clauses? It would need exactly one vertex from each triangle.`, 3, [...tri, ...con]),
    f(`x1 = x2 = x3 = true satisfies the formula. Take one true literal per clause, A1, B2, C1: no edge joins them, so they are independent.`, 4, [...tri, ...con], { roles: { found: pick } }),
    f(`Backwards: an independent set of size 3 has one literal per clause and never both x and ¬x. Make them true: every clause holds.`, 5, [...tri, ...con], {
      roles: { found: pick },
    }),
    f(`The graph has 3m vertices for m clauses and is built in polynomial time, so 3-SAT ≤p Independent set: Independent set is NP-hard.`, 6, [...tri, ...con], {
      roles: { sorted: IS_NODES.map((n) => n.id) },
    }),
  ];
}

function isVcFrames(): VizFrame[] {
  const nodes = [
    { id: "A", x: 10, y: 50 },
    { id: "B", x: 35, y: 15 },
    { id: "C", x: 35, y: 85 },
    { id: "D", x: 62, y: 40 },
    { id: "E", x: 62, y: 88 },
    { id: "F", x: 90, y: 62 },
  ];
  const edges: [string, string][] = [
    ["A", "B"],
    ["A", "C"],
    ["B", "D"],
    ["C", "D"],
    ["C", "E"],
    ["D", "F"],
    ["E", "F"],
  ];
  const S = ["A", "D", "E"];
  const C = ["B", "C", "F"];
  const f = (note: string, line: number, roles: Record<string, string[]>, lit: [string, string][] = [], vars: Record<string, number | string> = {}): VizFrame => ({
    graph: { nodes, edges, directed: false, roles, activeEdges: lit },
    line,
    note,
    vars,
  });
  return [
    f("A graph with 6 vertices and 7 edges.", 1, {}, [], { n: 6 }),
    f(`S = {A, D, E} is independent: no edge has both ends in S.`, 1, { found: S }, [], { n: 6, "|S|": 3 }),
    f(`Take the other vertices: C = {B, C, F}.`, 2, { found: S, pivot: C }, [], { n: 6, "|S|": 3, "|C|": 3 }),
    f(`Every edge has at most one end in S, so at least one end in C: C touches all 7 edges, a vertex cover.`, 3, { pivot: C }, edges, { "|C|": 3 }),
    f(`Backwards: if C covers every edge, no edge can have both ends outside C, so the rest, V − C, is independent.`, 4, { pivot: C, found: S }, [], { "|S|": 3, "|C|": 3 }),
    f(`So G has an independent set of size k exactly when it has a cover of size n − k. The reduction only changes k: (G, k) → (G, n − k).`, 5, { pivot: C, found: S }, [], {
      k: 3,
      "n − k": 3,
    }),
  ];
}

function isCliqueFrames(): VizFrame[] {
  const nodes = layoutNodes(["A", "B", "C", "D", "E"]);
  const g: [string, string][] = [
    ["A", "B"],
    ["A", "C"],
    ["B", "D"],
    ["C", "D"],
    ["D", "E"],
  ];
  const all: [string, string][] = [];
  for (const [i, a] of nodes.entries()) for (const b of nodes.slice(i + 1)) all.push([a.id, b.id]);
  const has = (a: string, b: string) => g.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
  const comp = all.filter(([a, b]) => !has(a, b));
  const S = ["B", "C", "E"];
  const inside = comp.filter(([a, b]) => S.includes(a) && S.includes(b));
  const f = (note: string, line: number, edges: [string, string][], roles: Record<string, string[]>, lit: [string, string][] = []): VizFrame => ({
    graph: { nodes, edges, directed: false, roles, activeEdges: lit },
    line,
    note,
    vars: { k: 3 },
  });
  return [
    f("G has 5 vertices and 5 edges. S = {B, C, E} is independent: none of B–C, B–E, C–E is an edge.", 2, g, { found: S }),
    f(`Build the complement G′: join exactly the pairs that G does not join. G has 5 of the 10 pairs, so G′ gets the other 5.`, 1, comp, {}),
    f(`In G′, every pair inside S is joined (B–C, B–E, C–E): S is a clique of size 3.`, 3, comp, { found: S }, inside),
    f(`This works both ways and the size stays k: (G, k) → (G′, k). Flipping the edges takes O(n²) time, so the two problems are equally hard.`, 4, comp, { found: S }, inside),
  ];
}

function hcTspFrames(): VizFrame[] {
  const nodes = layoutNodes(["A", "B", "C", "D", "E"]);
  const g: [string, string][] = [
    ["A", "B"],
    ["B", "C"],
    ["C", "D"],
    ["D", "E"],
    ["E", "A"],
    ["A", "C"],
    ["C", "E"],
  ];
  const has = (a: string, b: string) => g.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
  const all: [string, string, number][] = [];
  for (const [i, a] of nodes.entries()) for (const b of nodes.slice(i + 1)) all.push([a.id, b.id, has(a.id, b.id) ? 1 : 2]);
  const tour: [string, string][] = [
    ["A", "B"],
    ["B", "C"],
    ["C", "D"],
    ["D", "E"],
    ["E", "A"],
  ];
  const f = (note: string, line: number, edges: [string, string, number?][], lit: [string, string][] = [], roles: Record<string, string[]> = {}): VizFrame => ({
    graph: { nodes, edges, directed: false, roles, activeEdges: lit },
    line,
    note,
    vars: { n: 5, budget: 5 },
  });
  return [
    f("Hamiltonian cycle asks: is there a cycle through every vertex of G exactly once? G has 5 vertices and 7 edges.", 1, g),
    f("Make a TSP instance on the same 5 cities: distance 1 between neighbours in G, 2 between any other pair.", 2, all),
    f("Ask TSP: is there a tour of length at most n = 5?", 3, all),
    f("G has the cycle A B C D E. As a tour it uses only distance-1 edges: length 5, within the budget.", 4, all, tour, { found: ["A", "B", "C", "D", "E"] }),
    f("Backwards: a tour of 5 legs with length 5 can only use distance-1 legs, which are edges of G: a Hamiltonian cycle.", 5, all, tour, { found: ["A", "B", "C", "D", "E"] }),
    f("Building the distances takes O(n²) time, so Hamiltonian cycle ≤p TSP: the decision version of TSP is NP-hard.", 6, all, tour),
  ];
}

function ssumPartFrames(): VizFrame[] {
  const S = [3, 7, 12, 5, 9];
  const T = 17;
  const sum = S.reduce((a, b) => a + b, 0);
  const d = Math.abs(sum - 2 * T);
  const all = [...S, d];
  const half = (sum + d) / 2;
  return [
    { array: S, line: 1, vars: { T }, note: `Subset sum: can some of 3, 7, 12, 5, 9 add up to exactly T = ${T}?` },
    { array: S, line: 2, vars: { T, sum }, note: `They add up to ${sum}.` },
    {
      array: all,
      roles: { swap: [5] },
      line: 3,
      vars: { T, sum, d },
      note: `Add one number d = |${sum} − 2·${T}| = ${d}. Partition then asks: can these 6 numbers split into two piles of equal sum?`,
    },
    { array: all, line: 4, vars: { total: sum + d, half }, note: `The new total is ${sum + d}, so each pile must reach ${half}.` },
    {
      array: all,
      roles: { found: [0, 3, 4, 5] },
      line: 5,
      vars: { half, pile: "3 + 5 + 9 + 2" },
      note: `3 + 5 + 9 = ${T} is a yes for subset sum. With d it makes 3 + 5 + 9 + 2 = ${half}; the rest, 7 + 12, is ${half} too.`,
    },
    { array: all, roles: { found: [0, 3, 4, 5] }, line: 5, vars: { half }, note: `Backwards: the pile holding d = ${d} has ${half} − ${d} = ${T} from the original numbers, a subset summing to T.` },
    {
      array: all,
      roles: { sorted: [0, 1, 2, 3, 4, 5] },
      line: 6,
      vars: { T, d },
      note: `It takes one addition, so Subset sum ≤p Partition. (When 2T > sum, the pile without d is the subset; d = 2T − sum.)`,
    },
  ];
}

function ssumKnapFrames(): VizFrame[] {
  const S = [4, 6, 9, 13];
  const T = 19;
  const head = ["item", "1", "2", "3", "4"];
  const g1 = [["number", ...S]];
  const g2 = [head, ["weight", ...S], ["value", ...S]];
  const cols = (cs: number[], tone: Tone) => cs.flatMap((c) => [1, 2].map((r) => ({ r, c, tone })));
  return [
    { grid: g1, line: 1, vars: { T }, note: `Subset sum: can some of 4, 6, 9, 13 add up to exactly T = ${T}?` },
    { grid: g2, cells: cols([1, 2, 3, 4], "active"), line: 1, vars: { T }, note: "Make one knapsack item per number, with weight and value both equal to the number." },
    { grid: g2, line: 2, vars: { capacity: T, goal: T }, note: `Capacity W = ${T}, and ask for a total value of at least ${T}.` },
    {
      grid: g2,
      cells: cols([2, 4], "path"),
      line: 4,
      vars: { weight: 19, value: 19 },
      note: `6 + 13 = 19 answers subset sum. Packing items 2 and 4 weighs 19 ≤ 19 and is worth 19 ≥ 19: a yes for knapsack.`,
    },
    {
      grid: g2,
      cells: cols([2, 4], "path"),
      line: 5,
      vars: { weight: 19, value: 19 },
      note: `Backwards: value = weight for every item, so weight ≤ 19 and value ≥ 19 force the chosen numbers to add up to exactly 19.`,
    },
    { grid: g2, line: 6, vars: { capacity: T, goal: T }, note: "Copying the numbers is linear time, so Subset sum ≤p Knapsack: the decision version of knapsack is NP-hard." },
  ];
}

const REDUCTIONS: { value: string; label: string; frames: () => VizFrame[] }[] = [
  { value: "sat-3sat", label: "SAT → 3-SAT", frames: sat3satFrames },
  { value: "3sat-is", label: "3-SAT → Independent set", frames: threeSatIsFrames },
  { value: "is-vc", label: "Independent set ↔ Vertex cover", frames: isVcFrames },
  { value: "is-clique", label: "Independent set ↔ Clique", frames: isCliqueFrames },
  { value: "hc-tsp", label: "Hamiltonian cycle → TSP", frames: hcTspFrames },
  { value: "ssum-part", label: "Subset sum → Partition", frames: ssumPartFrames },
  { value: "ssum-knap", label: "Subset sum → Knapsack", frames: ssumKnapFrames },
];

function chainFrames(target: string): VizFrame[] {
  const path = chainTo(target);
  const frames: VizFrame[] = [
    mapFrame("SAT is NP-complete (Cook and Levin): every problem in NP reduces to it. Each arrow passes that hardness one step on.", { roles: { pivot: ["SAT"] }, line: 1, vars: { step: 0 } }),
  ];
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1], path[i]];
    const why = ARROWS.find(([x, y]) => x === a && y === b)![2];
    frames.push(
      mapFrame(`${NAMES[a]} → ${NAMES[b]}: ${why}. So ${NAMES[b]} is NP-hard too.`, {
        roles: { compare: [b], sorted: path.slice(0, i) },
        lit: path.slice(1, i + 1).map((y, k) => [path[k], y] as [string, string]),
        line: i === 1 ? 2 : 3,
        vars: { step: i },
      }),
    );
  }
  frames.push(
    mapFrame(`${NAMES[target]} is NP-hard, and a proposed answer can be checked in polynomial time, so it is in NP too: NP-complete.`, {
      roles: { found: [target], sorted: path.slice(0, -1) },
      lit: path.slice(1).map((y, k) => [path[k], y] as [string, string]),
      line: 5,
      vars: { steps: path.length - 1 },
    }),
  );
  return frames;
}

// ── practice ──

/** Reasoning questions about what a reduction proves. The first option listed is the right one. */
export const TEMPLATES: Record<string, { prompt: (a: string, b: string) => string; options: (a: string, b: string) => string[]; why: (a: string, b: string) => string }> = {
  "prove-hard": {
    prompt: (_a, b) => `You want to prove that a new problem **${b}** is NP-hard. Which reduction do you build?`,
    options: (_a, b) => [`A known NP-hard problem → ${b}`, `${b} → a known NP-hard problem`, `${b} → a problem in P`, `A problem in P → ${b}`],
    why: (_a, b) =>
      `A reduction X → ${b} shows ${b} is at least as hard as X. To pass hardness on to ${b}, X must already be known to be hard. Reducing ${b} to something hard only shows ${b} is no harder than that.`,
  },
  "hard-passes": {
    prompt: (a, b) => `There is a polynomial-time reduction **${a} → ${b}**, and ${a} is NP-hard. What follows?`,
    options: (a, b) => [`${b} is NP-hard`, `${a} is in P`, `${b} is in P`, `Nothing about ${b}`],
    why: (a, b) => `A fast ${b} algorithm plus the reduction would solve ${a} fast. Since ${a} is NP-hard, ${b} must be at least as hard: NP-hard.`,
  },
  "easy-passes": {
    prompt: (a, b) => `There is a polynomial-time reduction **${a} → ${b}**. Suppose someone finds a polynomial-time algorithm for ${b}. What follows?`,
    options: (a, b) => [`${a} can be solved in polynomial time`, `${b} is NP-hard`, `${a} is NP-hard`, `Nothing about ${a}`],
    why: (a, b) => `Turn the ${a} instance into a ${b} instance (polynomial time), then run the fast ${b} algorithm: polynomial time overall. Easiness flows backwards along the arrow.`,
  },
  "from-easy": {
    prompt: (_a, b) => `Checking whether a list is sorted is in P, and it reduces to **${b}**. What does that tell you about ${b}?`,
    options: (_a, b) => [`Nothing: a problem in P reduces to almost any problem`, `${b} is NP-hard`, `${b} is in P`, `${b} is not in P`],
    why: (_a, b) => `A problem in P can be reduced to ${b} by solving it during the reduction and outputting a fixed yes or no instance of ${b}. So the arrow says nothing about ${b}.`,
  },
  "p-equals-np": {
    prompt: (_a, b) => `Someone finds a polynomial-time algorithm for **${b}**. What follows?`,
    options: (_a, b) => [
      `P = NP: every problem in NP gets a polynomial-time algorithm`,
      `Only the problems on ${b}'s chain from SAT get faster`,
      `Nothing: ${b} was already known to be in P`,
      `Only ${b} itself becomes easy`,
    ],
    why: (_a, b) => `${b} is NP-complete: every problem in NP reduces to it (through SAT and the chain of arrows). So one fast algorithm for ${b} solves all of NP fast, which would mean P = NP.`,
  },
  "slow-reduction": {
    prompt: (a, b) => `A reduction **${a} → ${b}** takes exponential time to build the ${b} instance. Does it show ${b} is NP-hard?`,
    options: () => ["No: the reduction itself must run in polynomial time", "Yes: any correct reduction works", "Yes, as long as the answers match", "Only if the new instance is small"],
    why: () => `With exponential time allowed, the reduction could simply solve the instance itself and output a trivial answer. Only a polynomial-time reduction carries hardness.`,
  },
};

const LEVELS: Record<number, string[]> = { 1: ["prove-hard", "hard-passes"], 2: ["hard-passes", "easy-passes", "from-easy"], 3: ["from-easy", "p-equals-np", "slow-reduction"] };

/** Numbers that come straight out of a reduction's construction. */
export function clauseSplit(k: number): { clauses: number; vars: number } {
  if (k === 1) return { clauses: 4, vars: 2 };
  if (k === 2) return { clauses: 2, vars: 1 };
  return { clauses: k - 2, vars: k - 3 };
}

export default defineSim<State, null>({
  slug: "np-reductions",
  title: "NP-completeness and reductions",
  category: "complexity",
  summary: "A map of classic reductions from SAT, with a small worked instance of each one to step through.",
  intro:
    "An arrow **X → Y** is a polynomial-time reduction: it turns any instance of X into an instance of Y with the same yes or no answer. So Y is at least as hard as X, and a fast Y solver would give a fast X solver. Hardness follows the arrows forwards; easiness follows them backwards.\n\nSAT was the first problem proved NP-complete (Cook and Levin). Every problem here is reachable from it, so all of them are NP-hard, and since an answer to each can be checked quickly they are in NP too: NP-complete. **Explain** walks through one reduction on a small example; **Chain** follows the arrows from SAT.",
  kind: "algorithm",
  keywords: [
    "np-complete",
    "np-hard",
    "reduction",
    "cook-levin",
    "3-sat",
    "sat",
    "independent set",
    "clique",
    "vertex cover",
    "hamiltonian cycle",
    "subset sum",
    "partition",
    "knapsack",
    "p vs np",
    "karp",
  ],
  complexity: [
    { label: "A reduction", value: "Polynomial time", note: "Building the new instance must be fast, or the argument proves nothing." },
    { label: "Best known for NP-complete", value: "Exponential", note: "No polynomial algorithm is known for any of them; finding one would show P = NP." },
    { label: "Checking an answer", value: "Polynomial", note: "That is what puts each problem in NP." },
  ],
  input: noInput(),
  init: () => ({}),
  view: () =>
    mapFrame("Ten NP-complete problems. An arrow X → Y is a polynomial-time reduction: Y is at least as hard as X. Everything starts from SAT.", {
      roles: { pivot: ["SAT"] },
    }),
  snapshot: () => null,
  ops: [
    {
      id: "explain",
      label: "Explain a reduction",
      params: [{ id: "reduction", label: "Reduction", kind: "choice", options: REDUCTIONS.map(({ value, label }) => ({ value, label })), default: "3sat-is" }],
      code: (p) => String(p.reduction),
      run(s, p) {
        const r = REDUCTIONS.find((x) => x.value === p.reduction)!;
        return { frames: r.frames(), state: s, result: r.label };
      },
    },
    {
      id: "chain",
      label: "Chain from SAT",
      params: [
        {
          id: "target",
          label: "Problem",
          kind: "choice",
          options: Object.keys(NAMES)
            .filter((k) => k !== "SAT")
            .map((k) => ({ value: k, label: NAMES[k] })),
          default: "CLQ",
        },
      ],
      run(s, p) {
        const path = chainTo(String(p.target));
        return { frames: chainFrames(String(p.target)), state: s, result: path.map((k) => NAMES[k]).join(" → ") };
      },
    },
  ],
  code: {
    "sat-3sat": [
      "for each clause C of the formula:",
      "  3 literals: keep C",
      "  k > 3: split it with k - 3 new variables",
      "  2 literals: (C ∨ z) ∧ (C ∨ ¬z), z new",
      "  1 literal: 4 clauses, all signs of new u1, u2",
      "output: satisfiable exactly when the input is",
    ],
    "3sat-is": [
      "for each clause: a triangle of its 3 literals",
      "join every literal x to every ¬x",
      "k = number of clauses",
      "satisfying assignment → one true literal each",
      "independent set of size k → an assignment",
      "so: satisfiable iff an IS of size k exists",
    ],
    "is-vc": [
      "S is an independent set of G",
      "C = every vertex not in S",
      "each edge has an end outside S, so in C",
      "and if C covers G, V - C is independent",
      "so (G, k) maps to (G, n - k), both ways",
    ],
    "is-clique": ["G' = complement of G (swap edges, non-edges)", "S independent in G: no edge inside S", "so in G' every pair in S is joined: a clique", "(G, k) maps to (G', k); it works both ways"],
    "hc-tsp": [
      "cities = vertices of G",
      "d(u, v) = 1 if u-v is an edge of G, else 2",
      "budget = n, the number of vertices",
      "a Hamiltonian cycle is a tour of length n",
      "a tour of length n uses only edges of G",
      "so: Ham. cycle iff a tour of length <= n",
    ],
    "ssum-part": [
      "input: numbers S, target T",
      "s = sum of S",
      "add one number d = |s - 2T|",
      "each pile must then sum to (s + d) / 2",
      "subset summing to T, with or without d = a pile",
      "so: subset sum T iff S + {d} splits evenly",
    ],
    "ssum-knap": [
      "for each number s: an item, weight s, value s",
      "capacity W = T",
      "goal: total value at least T",
      "a subset summing to T fits and reaches T",
      "weight <= T and value >= T force sum == T",
      "so subset sum reduces to knapsack (decision)",
    ],
    chain: [
      "start at SAT, NP-complete by Cook-Levin",
      "follow the first arrow out of SAT",
      "follow each next arrow X → Y on the path:",
      "  fast Y + the reduction = fast X",
      "the end problem is NP-hard, and in NP",
    ],
  },
  practice: [
    {
      id: "what-follows",
      label: "What a reduction proves",
      generate(rng, difficulty): VizQuestion {
        const template = rng.pick(LEVELS[difficulty]);
        const [a, b] = rng.pick(ARROWS);
        const A = NAMES[a];
        const B = template === "prove-hard" ? "Z" : NAMES[b];
        const tpl = TEMPLATES[template];
        const right = tpl.options(A, B)[0];
        const options = rng.shuffle(tpl.options(A, B));
        return { kind: "choice", prompt: tpl.prompt(A, B), options, answer: options.indexOf(right), explanation: tpl.why(A, B), data: { template, a: A, b: B } };
      },
    },
    {
      id: "chain-order",
      label: "Chain from SAT",
      generate(rng, difficulty): VizQuestion {
        if (difficulty === 3) {
          const target = rng.pick(["VC", "CLQ", "TSP", "PART", "KNAP"]);
          const good = chainTo(target);
          const label = (p: string[]) => p.map((k) => NAMES[k]).join(" → ");
          const others = Object.keys(NAMES).filter((k) => !good.includes(k));
          const wrong = [[...good].reverse(), [good[0], good[2], good[1], good[3]], [good[0], good[1], rng.pick(others), good[good.length - 1]]].map(label);
          const options = rng.shuffle([label(good), ...wrong.filter((w, i, arr) => w !== label(good) && arr.indexOf(w) === i)]);
          return {
            kind: "choice",
            prompt: `Using only the arrows on the map, which chain of reductions proves that ${NAMES[target]} is NP-hard?`,
            options,
            answer: options.indexOf(label(good)),
            explanation: `It must start at a problem already known to be hard (SAT) and follow arrows that exist on the map: ${label(good)}. A reversed chain proves nothing about ${NAMES[target]}.`,
            frame: mapFrame("The map of reductions."),
            data: { target, options },
          };
        }
        const target = rng.pick(difficulty === 1 ? ["IS", "HC", "SSUM"] : ["VC", "CLQ", "TSP", "PART", "KNAP"]);
        const answer = chainTo(target).map((k) => NAMES[k]);
        let options = rng.shuffle(answer);
        if (options.every((v, i) => v === answer[i])) options = [...options.slice(1), options[0]];
        return {
          kind: "order",
          prompt: `Order the problems along the chain of arrows on the map that proves **${NAMES[target]}** NP-hard, starting from SAT.`,
          options,
          answer,
          explanation: `Follow the arrows from SAT: ${answer.join(" → ")}. Each arrow passes NP-hardness one step on.`,
          frame: mapFrame("The map of reductions."),
          data: { target },
        };
      },
    },
    {
      id: "construction",
      label: "Inside a reduction",
      generate(rng, difficulty): VizQuestion {
        const kinds = difficulty === 1 ? ["is-vc", "3sat-nodes", "3sat-k"] : difficulty === 2 ? ["tsp-twos", "tsp-budget", "split-clauses"] : ["ssum-part", "split-vars", "tsp-twos"];
        const kind = rng.pick(kinds);
        if (kind === "is-vc") {
          const n = rng.int(6, 20);
          const k = rng.int(2, n - 2);
          return {
            kind: "number",
            prompt: `A graph has ${n} vertices and its largest independent set has ${k}. How many vertices are in its smallest vertex cover?`,
            answer: n - k,
            explanation: `S is independent exactly when the other vertices form a cover, so the smallest cover is what is left of the largest independent set: ${n} − ${k} = ${n - k}.`,
            data: { kind, n, k },
          };
        }
        if (kind === "3sat-nodes" || kind === "3sat-k") {
          const m = rng.int(3, 12);
          return kind === "3sat-nodes"
            ? {
                kind: "number",
                prompt: `A 3-SAT formula has ${m} clauses. How many vertices does the independent-set graph of the reduction have?`,
                answer: 3 * m,
                explanation: `One vertex per literal and 3 literals per clause: 3 × ${m} = ${3 * m}.`,
                data: { kind, m },
              }
            : {
                kind: "number",
                prompt: `A 3-SAT formula has ${m} clauses. What size k of independent set does the reduction ask for?`,
                answer: m,
                explanation: `One true literal from each clause, and at most one vertex per triangle fits in an independent set: k = ${m}.`,
                data: { kind, m },
              };
        }
        if (kind === "tsp-twos" || kind === "tsp-budget") {
          const n = rng.int(4, 9);
          const e = rng.int(n, (n * (n - 1)) / 2 - 1);
          return kind === "tsp-twos"
            ? {
                kind: "number",
                prompt: `Hamiltonian cycle → TSP on a graph with ${n} vertices and ${e} edges. How many pairs of cities get distance 2?`,
                answer: (n * (n - 1)) / 2 - e,
                explanation: `${n} cities make ${n}·${n - 1}/2 = ${(n * (n - 1)) / 2} pairs. The ${e} edges get distance 1, the other ${(n * (n - 1)) / 2 - e} pairs get 2.`,
                data: { kind, n, e },
              }
            : {
                kind: "number",
                prompt: `Hamiltonian cycle → TSP on a graph with ${n} vertices and ${e} edges. What tour-length budget does the TSP question use?`,
                answer: n,
                explanation: `A Hamiltonian cycle has ${n} legs, each of distance 1 in the new instance, so the budget is n = ${n}. Any longer leg would push a ${n}-leg tour over it.`,
                data: { kind, n, e },
              };
        }
        if (kind === "split-clauses" || kind === "split-vars") {
          const k = difficulty === 2 ? rng.int(1, 7) : rng.pick([1, 2, rng.int(4, 9)]);
          const r = clauseSplit(k);
          const what = kind === "split-clauses" ? "how many 3-literal clauses replace it" : "how many new variables does that add";
          const answer = kind === "split-clauses" ? r.clauses : r.vars;
          const why =
            k >= 3
              ? `A clause of k ≥ 3 literals becomes a chain of k − 2 clauses linked by k − 3 new variables: ${r.clauses} clauses, ${r.vars} new variables.`
              : k === 2
                ? "A 2-literal clause is padded with one new variable z, once as z and once as ¬z: 2 clauses, 1 new variable."
                : "A 1-literal clause gets two new variables in all four sign patterns: 4 clauses, 2 new variables.";
          return { kind: "number", prompt: `SAT → 3-SAT meets a clause with ${k} literal${k === 1 ? "" : "s"}: ${what}?`, answer, explanation: why, data: { kind, k } };
        }
        const S = rng.distinct(rng.int(4, 6), 1, 20);
        const sum = S.reduce((a, b) => a + b, 0);
        const T = rng.int(2, sum - 1);
        return {
          kind: "number",
          prompt: `Subset sum → Partition on S = {${S.join(", ")}} with target T = ${T}. What number d does the reduction add?`,
          answer: Math.abs(sum - 2 * T),
          explanation: `d = |sum − 2T| = |${sum} − ${2 * T}| = ${Math.abs(sum - 2 * T)}. Then a pile of the new set reaching half the total corresponds to a subset of S summing to ${T}.`,
          data: { kind, S, T },
        };
      },
    },
  ],
});
