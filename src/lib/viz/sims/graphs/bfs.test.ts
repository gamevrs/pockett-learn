import type { VizGraph } from "../../types.ts";
import type { VizTestKit } from "../../testkit.ts";

/** BFS: distances match Floyd–Warshall, the visit order matches a separate BFS, and the queue is always FIFO by distance. */

function allPairs(g: VizGraph): Map<string, Map<string, number>> {
  const ids = g.nodes.map((n) => n.id);
  const d = new Map(ids.map((a) => [a, new Map(ids.map((b) => [b, a === b ? 0 : Infinity]))]));
  for (const [a, b] of g.edges) {
    d.get(a)!.set(b, 1);
    d.get(b)!.set(a, 1);
  }
  for (const k of ids) for (const i of ids) for (const j of ids) if (d.get(i)!.get(k)! + d.get(k)!.get(j)! < d.get(i)!.get(j)!) d.get(i)!.set(j, d.get(i)!.get(k)! + d.get(k)!.get(j)!);
  return d;
}

function visitOrder(g: VizGraph, s: string): string[] {
  const nb = (u: string) => g.edges.flatMap(([a, b]) => (a === u ? [b] : b === u ? [a] : [])).sort();
  const seen = new Set([s]);
  const q = [s];
  for (let i = 0; i < q.length; i++) {
    for (const v of nb(q[i])) {
      if (seen.has(v)) continue;
      seen.add(v);
      q.push(v);
    }
  }
  return q;
}

export default function test(t: VizTestKit) {
  const texts = [t.sim.input.default, ...t.sim.input.presets.map((p) => p.text), ...t.seeds(150).map((s) => t.sim.input.random(t.rng(s)))];
  for (const [i, text] of texts.entries()) {
    const state = t.init(text) as { graph: VizGraph };
    const g = state.graph;
    const source = t.rng(i).pick(g.nodes).id;
    const out = t.run(state, "bfs", { source });
    const d = allPairs(g).get(source)!;
    const last = out.frames[out.frames.length - 1];
    for (const n of g.nodes) {
      const badge = last.graph?.badges?.[n.id];
      const want = d.get(n.id)!;
      t.check(want === Infinity ? badge === undefined : badge === `d=${want}`, `BFS from ${source} on ${JSON.stringify(text)}: ${n.id} shows ${badge}, shortest is ${want}`);
    }
    t.check(out.result === `visit order ${visitOrder(g, source).join(" ")}`, `visit order from ${source}: ${out.result}`);
    for (const f of out.frames) {
      const items = (f.stacks?.[0]?.items ?? []).map(String);
      const ds = items.map((v) => d.get(v)!);
      t.check(ds.every((x, k) => k === 0 || x >= ds[k - 1]) && ds.length > 0 ? ds[ds.length - 1] - ds[0] <= 1 : true, `the queue holds at most two neighbouring distances, in order (${items})`);
    }
  }
  for (const dlevel of [1, 2, 3] as const) {
    for (const q of t.questions("visit-order", dlevel, 40)) {
      const { graph, source } = q.data as { graph: string; source: string };
      const g = (t.init(graph) as { graph: VizGraph }).graph;
      t.equal(q.kind === "text" ? (q.answer as string[])[0].split(" ") : q.answer, visitOrder(g, source), `visit-order from ${source}`);
    }
    for (const q of t.questions("distance", dlevel, 40)) {
      const { graph, source, target } = q.data as { graph: string; source: string; target: string };
      const g = (t.init(graph) as { graph: VizGraph }).graph;
      t.equal(q.answer, allPairs(g).get(source)!.get(target), `distance ${source}→${target}`);
    }
    for (const q of t.questions("next-out", dlevel, 40)) {
      const { graph, source, queue } = q.data as { graph: string; source: string; queue: string[] };
      const g = (t.init(graph) as { graph: VizGraph }).graph;
      t.equal(q.answer, queue[0], "next-out is the front of the queue");
      // the queue shown is a real BFS state: a window of the visit order
      const order = visitOrder(g, source);
      const at = order.indexOf(queue[0]);
      t.equal(order.slice(at, at + queue.length), queue, `next-out queue ${queue} is a window of the visit order ${order}`);
    }
  }
}
