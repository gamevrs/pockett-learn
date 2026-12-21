import type { VizFrame, VizGraph } from "../../types.ts";
import type { VizTestKit } from "../../testkit.ts";

/**
 * Bipartite matching: the final matching is valid (real edges, no node twice), its size equals a brute-force maximum,
 * between searches the lit edges are exactly the matching, during a search the lit edges form an alternating path from
 * the searching node, and every practice answer is recomputed with separate code.
 */

const letter = (v: string) => /^[A-Za-z]/.test(v);
const order = (a: string, b: string) => (Number.isFinite(Number(a)) && Number.isFinite(Number(b)) ? Number(a) - Number(b) : a < b ? -1 : a > b ? 1 : 0);

/** Brute force: try every way to match or skip each left node. */
function bruteMax(g: VizGraph): number {
  const left = g.nodes.map((n) => n.id).filter(letter).sort(order);
  const go = (i: number, used: Set<string>): number => {
    if (i === left.length) return 0;
    let best = go(i + 1, used);
    for (const [a, b] of g.edges) {
      const [u, v] = letter(a) ? [a, b] : [b, a];
      if (u !== left[i] || used.has(v)) continue;
      best = Math.max(best, 1 + go(i + 1, new Set([...used, v])));
    }
    return best;
  };
  return go(0, new Set());
}

/** A separate Kuhn: for each left node in order, the augmenting path (or null) and the matching before it; plus final partners. */
function kuhn(g: VizGraph) {
  const left = g.nodes.map((n) => n.id).filter(letter).sort(order);
  const nb = (u: string) => g.edges.flatMap(([a, b]) => (a === u ? [b] : b === u ? [a] : [])).sort(order);
  const owner = new Map<string, string>();
  const steps: { u: string; path: string[] | null; before: Map<string, string> }[] = [];
  for (const u of left) {
    const before = new Map(owner);
    const visited = new Set<string>();
    const dfs = (x: string): string[] | null => {
      for (const v of nb(x)) {
        if (visited.has(v)) continue;
        visited.add(v);
        const o = owner.get(v);
        const tail = o === undefined ? [] : dfs(o);
        if (tail) {
          owner.set(v, x);
          return [x, v, ...tail];
        }
      }
      return null;
    };
    steps.push({ u, path: dfs(u), before });
  }
  return { owner, steps };
}

export default function test(t: VizTestKit) {
  const texts = [t.sim.input.default, ...t.sim.input.presets.map((p) => p.text), ...t.seeds(160).map((s) => t.sim.input.random(t.rng(s)))];
  for (const text of texts) {
    const state = t.init(text) as { graph: VizGraph };
    const g = state.graph;
    t.check(g.nodes.every((n) => (letter(n.id) ? n.x === 22 : n.x === 78)), "two columns: letters left, digits right");
    const out = t.run(state, "run");
    const m = /^(\d+) pairs?: (.+)$/.exec(out.result ?? "");
    t.check(m, `result ${out.result}`);
    if (!m) continue;
    const pairs = m[2] === "none" ? [] : m[2].split(" ").map((p) => p.split("-"));
    t.equal(pairs.length, Number(m[1]), "pair count");
    t.equal(pairs.length, bruteMax(g), `matching size vs brute force on ${JSON.stringify(text)}`);
    const used = pairs.flat();
    t.check(new Set(used).size === used.length, `no node twice: ${m[2]}`);
    for (const [u, v] of pairs) t.check(g.edges.some(([a, b]) => (a === u && b === v) || (a === v && b === u)), `${u}-${v} is an edge`);
    // lit edges: the matching between searches, an alternating path during one
    for (const f of out.frames as VizFrame[]) {
      const lit = f.graph?.activeEdges ?? [];
      const badges = f.graph?.badges ?? {};
      const matched = new Set(Object.entries(badges).filter(([k]) => letter(k)).map(([k, b]) => `${k}-${b.replace("↔ ", "")}`));
      const path = (f.stacks?.[0].items ?? []).map(String);
      if (path.length === 0) t.equal(lit.map(([a, b]) => `${a}-${b}`).sort(), [...matched].sort(), "between searches the lit edges are the matching");
      else {
        t.equal(lit.length, path.length - 1, "the lit edges are the path");
        path.slice(1).forEach((v, i) => {
          const [a, b] = letter(path[i]) ? [path[i], v] : [v, path[i]];
          t.check(g.edges.some(([x, y]) => x === a && y === b), `path step ${a}-${b} is an edge`);
          // odd steps (right to left) must be matched edges
          if (i % 2 === 1) t.check(matched.has(`${a}-${b}`), `path step ${a}-${b} going back left is a matched edge`);
          else t.check(!matched.has(`${a}-${b}`), `path step ${a}-${b} going right is unmatched`);
        });
      }
    }
  }
  // fixed cases
  t.equal(t.run(t.init("A-1, B-1, C-1, C-2"), "run").result, "2 pairs: A-1 C-2", "everyone wants 1");
  t.equal(t.run(t.init("A-1, A-2, B-1"), "run").result, "2 pairs: A-2 B-1", "B's search moves A from 1 to 2");
  t.equal(t.run(t.init("A"), "run").result, "0 pairs: none", "a lone node");
  t.check(!t.sim.input.parse("A-B").ok && !t.sim.input.parse("1-2").ok, "edges must join a letter to a digit");

  const graphOf = (q: { data?: Record<string, unknown> }) => (t.init(String(q.data!.graph)) as { graph: VizGraph }).graph;
  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("max-matching", d, 40)) t.equal(q.answer, bruteMax(graphOf(q)), "max matching size");
    for (const q of t.questions("augmenting-path", d, 40)) {
      const g = graphOf(q);
      const step = kuhn(g).steps.find((s) => s.u === q.data!.u)!;
      t.equal(q.answer, step.path, `augmenting path from ${q.data!.u}`);
      const lit = (q.frame?.graph?.activeEdges ?? []).map(([a, b]) => `${a}-${b}`).sort();
      t.equal(lit, [...step.before].map(([v, u]) => `${u}-${v}`).sort(), "the frame lights the matching before the search");
    }
    for (const q of t.questions("partner", d, 40)) {
      const x = String(q.data!.node);
      const { owner } = kuhn(graphOf(q));
      t.equal(q.answer, [...owner].find(([, u]) => u === x)?.[0], `${x}'s final partner`);
    }
  }
}
