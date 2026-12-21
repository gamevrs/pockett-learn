import type { VizFrame, VizGraph } from "../../types.ts";
import type { VizTestKit } from "../../testkit.ts";

/**
 * Bridges and cut vertices match brute force (remove the edge or the node, count the pieces), the final frame lights
 * exactly the bridges and marks exactly the cut vertices, the disc/low badges match a separate DFS, and every practice
 * answer is recomputed here.
 */

function pieces(nodes: string[], edges: [string, string][]): number {
  const parent = new Map(nodes.map((v) => [v, v]));
  const find = (v: string): string => (parent.get(v) === v ? v : find(parent.get(v)!));
  let count = nodes.length;
  for (const [a, b] of edges) {
    const [x, y] = [find(a), find(b)];
    if (x !== y) {
      parent.set(x, y);
      count--;
    }
  }
  return count;
}

function brute(g: VizGraph) {
  const nodes = g.nodes.map((n) => n.id);
  const edges = g.edges.map(([a, b]) => [a, b] as [string, string]);
  const whole = pieces(nodes, edges);
  const bridges = edges.filter((e) => pieces(nodes, edges.filter((x) => x !== e)) > whole).map(([a, b]) => (a < b ? `${a}-${b}` : `${b}-${a}`)).sort();
  const cuts = nodes.filter((v) => pieces(nodes.filter((x) => x !== v), edges.filter(([a, b]) => a !== v && b !== v)) > whole - (isolated(v, edges) ? 1 : 0)).sort();
  return { bridges, cuts };
}

/** A node with no edges: removing it removes a whole piece. */
const isolated = (v: string, edges: [string, string][]) => !edges.some(([a, b]) => a === v || b === v);

/** disc and low from a separate DFS (start alphabetical, neighbours alphabetical). */
function discLow(g: VizGraph) {
  const nb = (u: string) => g.edges.flatMap(([a, b]) => (a === u ? [b] : b === u ? [a] : [])).sort();
  const disc = new Map<string, number>();
  const low = new Map<string, number>();
  let t = 0;
  const go = (u: string, p: string | null) => {
    disc.set(u, ++t);
    low.set(u, t);
    for (const v of nb(u)) {
      if (!disc.has(v)) {
        go(v, u);
        low.set(u, Math.min(low.get(u)!, low.get(v)!));
      } else if (v !== p) low.set(u, Math.min(low.get(u)!, disc.get(v)!));
    }
  };
  for (const v of g.nodes.map((x) => x.id).sort()) if (!disc.has(v)) go(v, null);
  return { disc, low };
}

export default function test(t: VizTestKit) {
  const texts = [t.sim.input.default, ...t.sim.input.presets.map((p) => p.text), ...t.seeds(160).map((s) => t.sim.input.random(t.rng(s)))];
  for (const text of texts) {
    const state = t.init(text) as { graph: VizGraph };
    const g = state.graph;
    const want = brute(g);
    const out = t.run(state, "run");
    t.equal(out.result, `bridges: ${want.bridges.join(" ") || "none"} | cut vertices: ${want.cuts.join(" ") || "none"}`, `bridges and cuts of ${JSON.stringify(text)}`);
    const last = out.frames.at(-1) as VizFrame;
    const lit = (last.graph?.activeEdges ?? []).map(([a, b]) => (a < b ? `${a}-${b}` : `${b}-${a}`)).sort();
    t.equal(lit, want.bridges, "the last frame lights exactly the bridges");
    t.equal((last.graph?.roles?.found ?? []).slice().sort(), want.cuts, "the last frame marks exactly the cut vertices");
    const { disc, low } = discLow(g);
    for (const n of g.nodes) t.equal(last.graph?.badges?.[n.id], `${disc.get(n.id)}/${low.get(n.id)}`, `disc/low of ${n.id}`);
    // a node's low value never rises and its disc never changes once shown
    const seen = new Map<string, [number, number]>();
    for (const f of out.frames as VizFrame[]) {
      for (const [id, tag] of Object.entries(f.graph?.badges ?? {})) {
        const [d, l] = tag.split("/").map(Number);
        const prev = seen.get(id);
        if (prev) t.check(prev[0] === d && l <= prev[1], `${id}: ${prev.join("/")} then ${tag}`);
        seen.set(id, [d, l]);
      }
    }
  }
  // fixed cases
  t.equal(t.run(t.init("A-B, B-C, C-A"), "run").result, "bridges: none | cut vertices: none", "a triangle");
  t.equal(t.run(t.init("A-B, B-C"), "run").result, "bridges: A-B B-C | cut vertices: B", "a path of three");
  t.equal(t.run(t.init("A"), "run").result, "bridges: none | cut vertices: none", "one node");
  t.equal(t.run(t.init(t.sim.input.presets[3].text), "run").result, "bridges: none | cut vertices: C", "bow tie");

  const graphOf = (q: { data?: Record<string, unknown> }) => (t.init(String(q.data!.graph)) as { graph: VizGraph }).graph;
  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("count-bridges", d, 40)) t.equal(q.answer, brute(graphOf(q)).bridges.length, "bridge count");
    for (const q of t.questions("cut-vertices", d, 40)) t.equal(q.answer, [brute(graphOf(q)).cuts.join(" ") || "none"], "cut vertices");
    for (const q of t.questions("low-value", d, 40)) t.equal(q.answer, discLow(graphOf(q)).low.get(String(q.data!.node)), `low[${q.data!.node}]`);
  }
}
