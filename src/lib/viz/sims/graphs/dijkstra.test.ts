import type { VizGraph } from "../../types.ts";
import type { VizTestKit } from "../../testkit.ts";

/**
 * Dijkstra: distances match Floyd-Warshall; nodes settle in non-decreasing distance; the queue drawn is sorted (list)
 * or a valid min-heap (heap) and both views tell the same story; every push is popped once, as a settle or a stale
 * skip; the lit edges form a shortest-path tree; negative weights are refused; and practice answers are recomputed.
 */

function floyd(g: VizGraph): Map<string, Map<string, number>> {
  const ids = g.nodes.map((n) => n.id);
  const d = new Map(ids.map((a) => [a, new Map(ids.map((b) => [b, a === b ? 0 : Infinity]))]));
  const set = (a: string, b: string, w: number) => d.get(a)!.set(b, Math.min(d.get(a)!.get(b)!, w));
  for (const [a, b, w] of g.edges) {
    set(a, b, w ?? 1);
    if (!g.directed) set(b, a, w ?? 1);
  }
  for (const k of ids) for (const i of ids) for (const j of ids) if (d.get(i)!.get(k)! + d.get(k)!.get(j)! < d.get(i)!.get(j)!) d.get(i)!.set(j, d.get(i)!.get(k)! + d.get(k)!.get(j)!);
  return d;
}

const weight = (g: VizGraph, a: string, b: string) => {
  const e = g.edges.find(([x, y]) => (x === a && y === b) || (!g.directed && x === b && y === a));
  return e ? (e[2] ?? 1) : undefined;
};
const entry = (s: string) => {
  const [d, v] = s.split(":");
  return { d: Number(d), v };
};
const before = (a: { d: number; v: string }, b: { d: number; v: string }) => a.d < b.d || (a.d === b.d && a.v <= b.v);

/** Settle order with positive weights: by distance, then name (reachable nodes only). */
const settleOrder = (g: VizGraph, s: string) => {
  const d = floyd(g).get(s)!;
  return g.nodes.map((n) => n.id).filter((v) => d.get(v)! < Infinity).sort((a, b) => d.get(a)! - d.get(b)! || (a < b ? -1 : 1));
};

export default function test(t: VizTestKit) {
  const texts = [t.sim.input.default, ...t.sim.input.presets.map((p) => p.text), ...t.seeds(150).map((s) => t.sim.input.random(t.rng(s)))];
  let refused = 0;
  for (const [i, text] of texts.entries()) {
    const state = t.init(text) as { graph: VizGraph };
    const g = state.graph;
    const source = t.rng(i + 11).pick(g.nodes).id;
    const where = `Dijkstra from ${source} on ${JSON.stringify(text)}`;
    if (g.edges.some(([, , w]) => (w ?? 1) < 0)) {
      const out = t.run(state, "dijkstra", { source }, true);
      t.check(out.error?.includes("0 or more") && out.frames.length === 0, `${where}: a negative edge is refused (${out.error})`);
      refused++;
      continue;
    }
    const want = floyd(g).get(source)!;
    const runs = (["list", "heap"] as const).map((show) => t.run(state, "dijkstra", { source, show }));
    const [list, heap] = runs;
    t.equal(list.result, g.nodes.map((n) => `${n.id}=${want.get(n.id) === Infinity ? "∞" : want.get(n.id)}`).join(" "), `${where}: distances`);
    t.equal(list.frames.map((f) => f.note), heap.frames.map((f) => f.note), `${where}: list and heap views tell the same story`);
    t.equal(list.result, heap.result, `${where}: same result in both views`);
    for (const [k, out] of runs.entries()) {
      let lastSettled = -Infinity;
      for (const f of out.frames) {
        const items = (f.stacks?.[0]?.items ?? []).map((x) => entry(String(x)));
        if (k === 0) t.check(items.every((e, j) => j === 0 || before(items[j - 1], e)), `${where}: the list view is sorted (${f.stacks?.[0]?.items})`);
        else t.check(items.every((e, j) => j === 0 || before(items[(j - 1) >> 1], e)), `${where}: the heap view keeps the heap property (${f.stacks?.[0]?.items})`);
        if (f.line === 5) {
          const u = f.graph!.active![0];
          const d = Number(f.graph!.badges![u].slice(2));
          t.equal(d, want.get(u), `${where}: ${u} settles at its true distance`);
          t.check(d >= lastSettled, `${where}: settled distances never decrease`);
          lastSettled = d;
        }
      }
      const count = (line: number) => out.frames.filter((f) => f.line === line).length;
      t.equal(count(4), count(8) + 1 - count(5), `${where}: every push is popped once (settle or stale skip)`);
      t.equal(count(5), [...want.values()].filter((d) => d < Infinity).length, `${where}: each reachable node settles once`);
      const last = out.frames[out.frames.length - 1].graph!;
      for (const [a, b] of last.activeEdges ?? []) t.equal(want.get(a)! + weight(g, a, b)!, want.get(b), `${where}: tree edge ${a}-${b} is tight`);
      t.equal((last.activeEdges ?? []).length, [...want.values()].filter((d) => d < Infinity).length - 1, `${where}: one tree edge per reached node but the source`);
    }
  }
  t.check(refused >= 1, "the negative-edge preset is refused");

  // fixed: the preset where the detour through C beats the direct edge
  const detour = t.run(t.init(t.sim.input.presets[0].text), "dijkstra", { source: "A" });
  t.equal(detour.result, "A=0 B=5 C=2 D=7 E=8 F=10", "detour preset distances");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("distance", d, 40)) {
      const { graph, source, target } = q.data as { graph: string; source: string; target: string };
      const g = (t.init(graph) as { graph: VizGraph }).graph;
      t.equal(q.answer, floyd(g).get(source)!.get(target), `distance ${source}→${target}`);
    }
    for (const q of t.questions("settle-order", d, 40)) {
      const { graph, source } = q.data as { graph: string; source: string };
      const g = (t.init(graph) as { graph: VizGraph }).graph;
      t.equal(q.kind === "text" ? (q.answer as string[])[0].split(" ") : q.answer, settleOrder(g, source), `settle-order from ${source}`);
    }
    let staleTops = 0;
    for (const q of t.questions("next-settled", d, 40)) {
      const { graph, source, settled } = q.data as { graph: string; source: string; settled: string[] };
      const g = (t.init(graph) as { graph: VizGraph }).graph;
      const order = settleOrder(g, source);
      t.equal(settled, order.slice(0, settled.length), "next-settled shows a real moment of the run");
      t.equal(q.answer, order[settled.length], "next-settled answer");
      const dist = floyd(g).get(source)!;
      const tied = order.slice(settled.length).filter((v) => dist.get(v) === dist.get(String(q.answer))).length > 1;
      t.check(!tied || q.prompt.includes("Equal distances go in name order"), "a next-settled question with a tie says how ties are broken");
      const top = String(q.frame?.stacks?.[0]?.items[0] ?? "");
      if (settled.includes(entry(top).v)) staleTops++;
    }
    if (d > 1) t.check(staleTops >= 20, `next-settled at difficulty ${d} usually has a stale entry on top (${staleTops}/40)`);
  }
}
