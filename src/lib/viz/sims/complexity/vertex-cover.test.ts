import type { VizGraph } from "../../types.ts";
import type { VizTestKit } from "../../testkit.ts";

/**
 * Vertex cover: brute force and the tree DP give valid covers of the optimum size found by a bitmask search written
 * here; the 2-approximation always gives a valid cover of at most twice the optimum, of size 2 × a maximal matching;
 * the tree DP refuses graphs with cycles; practice answers are rebuilt with the same independent code.
 */

/** The optimum by trying every subset as a bitmask. */
function optimum(g: VizGraph): number {
  const v = g.nodes.map((n) => n.id);
  let best = v.length;
  for (let mask = 0; mask < 2 ** v.length; mask++) {
    const inSet = (id: string) => Math.floor(mask / 2 ** v.indexOf(id)) % 2 === 1;
    if (g.edges.every(([a, b]) => inSet(a) || inSet(b))) best = Math.min(best, v.filter(inSet).length);
  }
  return best;
}
const isCover = (g: VizGraph, c: string[]) => g.edges.every(([a, b]) => c.includes(a) || c.includes(b));
/** Has a cycle: some edge joins two vertices already connected without it (checked with a search). */
function hasCycle(g: VizGraph): boolean {
  for (let k = 0; k < g.edges.length; k++) {
    const [a, b] = g.edges[k];
    const rest = g.edges.filter((_, i) => i !== k);
    const seen = new Set([a]);
    const stack = [a];
    while (stack.length) {
      const u = stack.pop()!;
      for (const [x, y] of rest) {
        for (const [p, q] of [
          [x, y],
          [y, x],
        ]) {
          if (p !== u || seen.has(q)) continue;
          seen.add(q);
          stack.push(q);
        }
      }
    }
    if (seen.has(b)) return true;
  }
  return false;
}
/** Greedy maximal matching over edges sorted by their alphabetical end pair. */
function greedyMatching(g: VizGraph): [string, string][] {
  const es = g.edges.map(([a, b]) => [a, b].sort() as [string, string]).sort((p, q) => p.join("-").localeCompare(q.join("-")));
  const used = new Set<string>();
  const m: [string, string][] = [];
  for (const [a, b] of es) {
    if (used.has(a) || used.has(b)) continue;
    used.add(a);
    used.add(b);
    m.push([a, b]);
  }
  return m;
}
const listed = (result: string | undefined) => (result ?? "").split(": ")[1]?.split(" ").filter(Boolean) ?? [];

export default function test(t: VizTestKit) {
  const texts = [t.sim.input.default, ...t.sim.input.presets.map((p) => p.text), ...t.seeds(120).map((s) => t.sim.input.random(t.rng(s)))];
  // random forests (several trees, some lone vertices)
  for (const s of t.seeds(80)) {
    const r = t.rng(600 + s);
    const n = r.int(1, 10);
    const v = Array.from({ length: n }, (_, i) => String.fromCharCode(65 + i));
    const edges: string[] = [];
    for (let i = 1; i < n; i++) if (r.chance(0.85)) edges.push(`${v[r.int(0, i - 1)]}-${v[i]}`);
    texts.push([...edges, ...v].join(", "));
  }
  for (const text of texts) {
    const state = t.init(text) as { graph: VizGraph };
    const g = state.graph;
    const opt = optimum(g);
    const brute = t.run(state, "brute");
    const bc = listed(brute.result);
    t.check(brute.result?.startsWith(`minimum ${opt}`) && bc.length === opt && isCover(g, bc), `brute force on ${JSON.stringify(text)}: ${brute.result}, optimum ${opt}`);

    const approx = t.run(state, "approx");
    const m = greedyMatching(g);
    t.check(approx.result === `2-approx ${2 * m.length}, optimum ${opt}`, `2-approx on ${JSON.stringify(text)}: ${approx.result}, want ${2 * m.length} (opt ${opt})`);
    const last = approx.frames[approx.frames.length - 1];
    const cover = last.graph?.roles?.pivot ?? [];
    t.check(isCover(g, cover), `the 2-approx cover ${cover} covers every edge of ${JSON.stringify(text)}`);
    t.check(cover.length <= 2 * opt, `2-approx ${cover.length} <= 2 × ${opt}`);
    t.check(
      g.edges.every(([a, b]) => m.some(([x, y]) => [x, y].includes(a) || [x, y].includes(b))),
      "the matching is maximal",
    );

    const dp = t.run(state, "tree-dp", {}, true);
    if (hasCycle(g)) t.check(dp.error !== undefined, `tree DP refuses ${JSON.stringify(text)}, which has a cycle`);
    else {
      const dc = listed(dp.result);
      t.check(dp.result?.startsWith(`minimum ${opt}`) && dc.length === opt && isCover(g, dc), `tree DP on ${JSON.stringify(text)}: ${dp.result}, optimum ${opt}`);
    }
  }

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("is-cover", d, 40)) {
      const { graph, set } = q.data as { graph: string; set: string[] };
      const g = (t.init(graph) as { graph: VizGraph }).graph;
      const missed = g.edges.filter(([a, b]) => !set.includes(a) && !set.includes(b)).length;
      if (q.kind === "number") t.equal(q.answer, missed, "uncovered edges");
      else t.equal(q.options?.[q.answer as number], missed ? "No" : "Yes", `is ${set} a cover`);
    }
    for (const q of t.questions("min-cover", d, 40)) {
      const g = (t.init((q.data as { graph: string }).graph) as { graph: VizGraph }).graph;
      t.equal(q.answer, optimum(g), "min-cover = bitmask optimum");
    }
    for (const q of t.questions("approx-size", d, 40)) {
      const g = (t.init((q.data as { graph: string }).graph) as { graph: VizGraph }).graph;
      t.equal(q.answer, 2 * greedyMatching(g).length, "approx-size = 2 × greedy matching");
      t.check((q.answer as number) <= 2 * optimum(g), "and at most twice the optimum");
    }
    for (const q of t.questions("tree-cover", d, 40)) {
      const g = (t.init((q.data as { graph: string }).graph) as { graph: VizGraph }).graph;
      t.check(!hasCycle(g) && g.edges.length === g.nodes.length - 1, "tree-cover uses a tree");
      t.equal(q.answer, optimum(g), "tree-cover = bitmask optimum");
    }
  }
}
