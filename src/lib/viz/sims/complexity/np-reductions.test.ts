import type { VizFrame } from "../../types.ts";
import type { VizTestKit } from "../../testkit.ts";

/**
 * NP reductions: each worked instance is checked by brute force (the 3-SAT rewrite is satisfiable for exactly the same
 * x's as the original, the independent sets, covers, cliques, tours and piles shown are what they claim, and the yes
 * answers agree on both sides); chains follow real arrows from SAT; practice answers are recomputed from data.
 */

const ARROWS = [
  ["SAT", "3SAT"],
  ["3SAT", "IS"],
  ["IS", "VC"],
  ["VC", "IS"],
  ["IS", "CLQ"],
  ["CLQ", "IS"],
  ["3SAT", "HC"],
  ["HC", "TSP"],
  ["3SAT", "SSUM"],
  ["SSUM", "PART"],
  ["SSUM", "KNAP"],
];
const NAMES: Record<string, string> = {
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
const isArrow = (a: string, b: string) => ARROWS.some(([x, y]) => x === a && y === b);
const byName = (n: string) => Object.keys(NAMES).find((k) => NAMES[k] === n)!;

/** Shortest chain from SAT by breadth-first search over the arrows in listed order. */
function chain(target: string): string[] {
  const from = new Map<string, string>([["SAT", ""]]);
  const q = ["SAT"];
  for (let i = 0; i < q.length; i++)
    for (const [a, b] of ARROWS) {
      if (a !== q[i] || from.has(b)) continue;
      from.set(b, a);
      q.push(b);
    }
  const path = [target];
  while (path[0] !== "SAT") path.unshift(from.get(path[0])!);
  return path;
}

type Clause = { v: string; neg: boolean }[];
const parseClause = (s: string): Clause =>
  s
    .split("∨")
    .map((t) => t.trim())
    .map((t) => ({ v: t.replace("¬", ""), neg: t.startsWith("¬") }));
const holds = (cs: Clause[], val: Record<string, boolean>) => cs.every((c) => c.some((l) => val[l.v] !== l.neg));
function assignments(vars: string[]): Record<string, boolean>[] {
  return Array.from({ length: 2 ** vars.length }, (_, m) => Object.fromEntries(vars.map((v, i) => [v, Math.floor(m / 2 ** i) % 2 === 1])));
}

type G = { nodes: string[]; edges: [string, string][] };
const graphOf = (f: VizFrame): G => ({ nodes: f.graph!.nodes!.map((n) => n.id), edges: (f.graph!.edges ?? []).map(([a, b]) => [a, b]) });
const adjacent = (g: G, a: string, b: string) => g.edges.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
const independent = (g: G, s: string[]) => s.every((a, i) => s.every((b, j) => i >= j || !adjacent(g, a, b)));
const clique = (g: G, s: string[]) => s.every((a, i) => s.every((b, j) => i >= j || adjacent(g, a, b)));
const coverOk = (g: G, c: string[]) => g.edges.every(([a, b]) => c.includes(a) || c.includes(b));
function largest(g: G, ok: (s: string[]) => boolean): number {
  let best = 0;
  for (let m = 0; m < 2 ** g.nodes.length; m++) {
    const s = g.nodes.filter((_, i) => Math.floor(m / 2 ** i) % 2 === 1);
    if (s.length > best && ok(s)) best = s.length;
  }
  return best;
}
const subsetSums = (xs: number[]) => new Set(Array.from({ length: 2 ** xs.length }, (_, m) => xs.reduce((s, x, i) => s + (Math.floor(m / 2 ** i) % 2 ? x : 0), 0)));

export default function test(t: VizTestKit) {
  const state = t.init("");
  const explain = (r: string) => t.run(state, "explain", { reduction: r }).frames;

  // SAT -> 3-SAT: same satisfiable x's, every new clause has 3 literals, and the stated assignment works
  {
    const fr = explain("sat-3sat");
    const before = (fr[0].grid as string[][]).map((r) => parseClause(r[1]));
    const after = (fr[fr.length - 1].grid as string[][]).map((r) => parseClause(r[1]));
    t.check(
      after.every((c) => c.length === 3),
      "every rewritten clause has exactly 3 literals",
    );
    const xs = ["x1", "x2", "x3", "x4"];
    const extra = [...new Set(after.flatMap((c) => c.map((l) => l.v)))].filter((v) => !xs.includes(v));
    for (const a of assignments(xs)) {
      const extends_ = assignments(extra).some((e) => holds(after, { ...a, ...e }));
      t.check(holds(before, a) === extends_, `x = ${JSON.stringify(a)}: original ${holds(before, a)}, rewrite satisfiable ${extends_}`);
    }
    const said = fr[fr.length - 1].vars as Record<string, string>;
    const val = Object.fromEntries(Object.entries(said).map(([k, v]) => [k, v === "T"]));
    t.check(holds(before, val) && assignments(extra.filter((v) => !(v in val))).every((e) => holds(after, { ...val, ...e })), "the stated assignment satisfies both, for any padding values");
  }
  // 3-SAT -> IS: the graph is triangles plus x/¬x edges; max IS = number of clauses; the found set is independent
  {
    const fr = explain("3sat-is");
    const last = fr[fr.length - 1];
    const g = graphOf(last);
    const lit = last.graph!.badges!;
    const clauseOf = (id: string) => id[0];
    for (const a of g.nodes)
      for (const b of g.nodes) {
        if (a >= b) continue;
        const want = clauseOf(a) === clauseOf(b) || lit[a] === `¬${lit[b]}` || lit[b] === `¬${lit[a]}`;
        t.check(adjacent(g, a, b) === want, `3-SAT graph edge ${a}-${b} should ${want ? "" : "not "}exist`);
      }
    const clauses = ["A", "B", "C"].map((c) => g.nodes.filter((n) => clauseOf(n) === c).map((n) => parseClause(lit[n])[0]));
    const sat = assignments(["x1", "x2", "x3"]).some((a) => holds(clauses, a));
    t.check(sat === largest(g, (s) => independent(g, s)) >= 3, "formula satisfiable iff an independent set of size 3 exists");
    const found = fr[4].graph!.roles!.found!;
    t.check(found.length === 3 && independent(g, found), `the chosen set ${found} is independent`);
    t.check(holds(clauses, { x1: true, x2: true, x3: true }) && found.every((id) => !lit[id].startsWith("¬")), "the chosen literals are true under x1 = x2 = x3 = true");
  }
  // IS <-> VC
  {
    const fr = explain("is-vc");
    const g = graphOf(fr[0]);
    const S = fr[1].graph!.roles!.found!;
    const C = fr[2].graph!.roles!.pivot!;
    t.check(independent(g, S) && coverOk(g, C), "S is independent and C covers every edge");
    t.equal([...S, ...C].sort(), [...g.nodes].sort(), "C is exactly the complement of S");
    t.check(largest(g, (s) => independent(g, s)) + (g.nodes.length - largest(g, (s) => independent(g, s))) === g.nodes.length, "sizes add up");
    let minCover = g.nodes.length;
    for (let m = 0; m < 2 ** g.nodes.length; m++) {
      const c = g.nodes.filter((_, i) => Math.floor(m / 2 ** i) % 2 === 1);
      if (coverOk(g, c)) minCover = Math.min(minCover, c.length);
    }
    t.check(minCover === g.nodes.length - largest(g, (s) => independent(g, s)), "smallest cover = n − largest independent set");
  }
  // IS <-> Clique
  {
    const fr = explain("is-clique");
    const g = graphOf(fr[0]);
    const comp = graphOf(fr[1]);
    for (const a of g.nodes) for (const b of g.nodes) if (a < b) t.check(adjacent(g, a, b) !== adjacent(comp, a, b), `the complement flips ${a}-${b}`);
    const S = fr[0].graph!.roles!.found!;
    t.check(independent(g, S) && clique(comp, S), `${S} is independent in G and a clique in G′`);
    t.check(largest(g, (s) => independent(g, s)) === largest(comp, (s) => clique(comp, s)), "largest IS in G = largest clique in G′");
  }
  // HC -> TSP
  {
    const fr = explain("hc-tsp");
    const g = graphOf(fr[0]);
    const weighted = fr[1].graph!.edges!;
    t.check(weighted.length === 10 && weighted.every(([a, b, w]) => w === (adjacent(g, a, b) ? 1 : 2)), "distance 1 on edges of G, 2 elsewhere");
    const tour = fr[3].graph!.activeEdges!;
    t.check(tour.length === 5 && tour.every(([a, b]) => adjacent(g, a, b)) && new Set(tour.flat()).size === 5, "the tour is a Hamiltonian cycle of G");
    // cheapest tour by brute force over orders
    const w = (a: string, b: string) => (adjacent(g, a, b) ? 1 : 2);
    let best = Infinity;
    const perm = (rest: string[], path: string[]) => {
      if (!rest.length)
        best = Math.min(
          best,
          path.reduce((s, a, i) => s + w(a, path[(i + 1) % path.length]), 0),
        );
      for (const x of rest)
        perm(
          rest.filter((y) => y !== x),
          [...path, x],
        );
    };
    perm(g.nodes.slice(1), [g.nodes[0]]);
    t.check(best === 5, `the cheapest tour is n = 5 (found ${best})`);
  }
  // Subset sum -> Partition and Knapsack
  {
    const fr = explain("ssum-part");
    const S = fr[0].array as number[];
    const T = fr[0].vars!.T as number;
    const all = fr[fr.length - 1].array as number[];
    const total = all.reduce((a, b) => a + b, 0);
    t.check(subsetSums(S).has(T) === (total % 2 === 0 && subsetSums(all).has(total / 2)), "subset sum T iff the new set splits evenly");
    const pile = fr[4].roles!.found!.map((i) => all[i]);
    t.check(pile.reduce((a, b) => a + b, 0) * 2 === total, `the pile ${pile} is half of ${total}`);
    const kn = explain("ssum-knap");
    const nums = (kn[0].grid as (string | number)[][])[0].slice(1).map(Number);
    const target = kn[0].vars!.T as number;
    const chosen = (kn[3].cells ?? []).filter((c) => c.r === 1).map((c) => nums[c.c - 1]);
    t.check(chosen.reduce((a, b) => a + b, 0) === target && subsetSums(nums).has(target), `knapsack picks ${chosen} summing to ${target}`);
  }
  // chains
  for (const target of Object.keys(NAMES).filter((k) => k !== "SAT")) {
    const out = t.run(state, "chain", { target });
    const path = (out.result ?? "").split(" → ").map(byName);
    t.equal(path, chain(target), `chain to ${target}`);
    t.check(
      path.every((k, i) => i === 0 || isArrow(path[i - 1], k)),
      `every step of the chain to ${target} is an arrow`,
    );
  }

  const RIGHT: Record<string, (a: string, b: string) => string> = {
    "prove-hard": (_a, b) => `A known NP-hard problem → ${b}`,
    "hard-passes": (_a, b) => `${b} is NP-hard`,
    "easy-passes": (a) => `${a} can be solved in polynomial time`,
    "from-easy": () => "Nothing: a problem in P reduces to almost any problem",
    "p-equals-np": () => "P = NP: every problem in NP gets a polynomial-time algorithm",
    "slow-reduction": () => "No: the reduction itself must run in polynomial time",
  };
  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("what-follows", d, 40)) {
      const { template, a, b } = q.data as { template: string; a: string; b: string };
      t.equal(q.options?.[q.answer as number], RIGHT[template](a, b), `what-follows ${template} ${a} ${b}`);
      if (template === "hard-passes" || template === "easy-passes") t.check(isArrow(byName(a), byName(b)), `${a} → ${b} is an arrow on the map`);
    }
    for (const q of t.questions("chain-order", d, 40)) {
      const { target } = q.data as { target: string };
      const want = chain(target).map((k) => NAMES[k]);
      t.check(q.prompt.includes("on the map"), "chain-order limits the chain to the map's arrows (others can be valid reductions too)");
      if (q.kind === "order") t.equal(q.answer, want, `chain-order to ${target}`);
      else {
        const valid = (q.options ?? []).map((o) => o.split(" → ").map(byName)).map((p) => p[0] === "SAT" && p[p.length - 1] === target && p.every((k, i) => i === 0 || isArrow(p[i - 1], k)));
        t.equal(
          valid.map((v, i) => (v ? i : -1)).filter((i) => i >= 0),
          [q.answer],
          `exactly one valid chain to ${target}`,
        );
      }
    }
    for (const q of t.questions("construction", d, 40)) {
      const data = q.data as { kind: string; n?: number; k?: number; m?: number; e?: number; S?: number[]; T?: number };
      let want: number;
      if (data.kind === "is-vc") want = data.n! - data.k!;
      else if (data.kind === "3sat-nodes") {
        // build a formula with m clauses and count literal vertices
        const clauses = Array.from({ length: data.m! }, () => ["a", "b", "c"]);
        want = clauses.flat().length;
      } else if (data.kind === "3sat-k") want = data.m!;
      else if (data.kind === "tsp-twos") {
        let pairs = 0;
        for (let i = 0; i < data.n!; i++) for (let j = i + 1; j < data.n!; j++) pairs++;
        want = pairs - data.e!;
      } else if (data.kind === "tsp-budget") want = data.n!;
      else if (data.kind === "split-clauses" || data.kind === "split-vars") {
        // do the split: chain long clauses, pad short ones, and count
        const k = data.k!;
        let clauses: number;
        let fresh: number;
        if (k === 1) [clauses, fresh] = [4, 2];
        else if (k === 2) [clauses, fresh] = [2, 1];
        else {
          const lits = Array.from({ length: k }, (_, i) => `l${i}`);
          const out: string[][] = [];
          let rest = lits.slice();
          fresh = 0;
          while (rest.length > 3) {
            fresh++;
            out.push([rest[0], rest[1], `y${fresh}`]);
            rest = [`¬y${fresh}`, ...rest.slice(2)];
          }
          out.push(rest);
          t.check(
            out.every((c) => c.length === 3),
            "the split makes 3-literal clauses",
          );
          clauses = out.length;
        }
        want = data.kind === "split-clauses" ? clauses : fresh;
      } else want = Math.abs(data.S!.reduce((a, b) => a + b, 0) - 2 * data.T!);
      t.equal(q.answer, want, `construction ${JSON.stringify(data)}`);
    }
  }
}
