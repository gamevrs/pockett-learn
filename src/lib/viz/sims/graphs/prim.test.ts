import type { VizGraph } from "../../types.ts";
import type { VizTestKit } from "../../testkit.ts";

/**
 * Prim: the tree's weight matches a brute-force minimum spanning tree of the source's piece; the tree really spans that
 * piece; every edge added is a lightest edge crossing the cut at that moment; the queue drawn is sorted (list) or a
 * valid heap, with both views telling the same story; and every practice answer is recomputed with separate code.
 */

type E = [string, string, number];
const edgesOf = (g: VizGraph): E[] => g.edges.map(([a, b, w]) => [a, b, w ?? 1]);

function component(g: VizGraph, s: string): Set<string> {
  const seen = new Set([s]);
  const q = [s];
  for (let i = 0; i < q.length; i++) {
    for (const [a, b] of g.edges) {
      const o = a === q[i] ? b : b === q[i] ? a : null;
      if (o && !seen.has(o)) {
        seen.add(o);
        q.push(o);
      }
    }
  }
  return seen;
}

/** Brute force: the lightest set of k - 1 edges inside the piece that connects all k nodes. */
function bruteMst(nodes: string[], edges: E[]): number {
  const k = nodes.length;
  let best = Infinity;
  const pick = (from: number, chosen: E[]) => {
    if (chosen.length === k - 1) {
      const comp = new Map(nodes.map((v) => [v, v]));
      const root = (v: string): string => (comp.get(v) === v ? v : root(comp.get(v)!));
      for (const [a, b] of chosen) comp.set(root(a), root(b));
      if (new Set(nodes.map(root)).size === 1) best = Math.min(best, chosen.reduce((s, e) => s + e[2], 0));
      return;
    }
    for (let i = from; i < edges.length; i++) pick(i + 1, [...chosen, edges[i]]);
  };
  pick(0, []);
  return k <= 1 ? 0 : best;
}

/** A separate Prim: repeatedly take the lightest crossing edge (ties by far node, then near node). */
function slowPrim(g: VizGraph, s: string) {
  const inTree = new Set([s]);
  const order = [s];
  for (;;) {
    const crossing = edgesOf(g)
      .flatMap(([a, b, w]) => (inTree.has(a) && !inTree.has(b) ? [{ w, v: b, u: a }] : inTree.has(b) && !inTree.has(a) ? [{ w, v: a, u: b }] : []))
      .sort((x, y) => x.w - y.w || (x.v < y.v ? -1 : x.v > y.v ? 1 : x.u < y.u ? -1 : 1));
    if (!crossing.length) return order;
    inTree.add(crossing[0].v);
    order.push(crossing[0].v);
  }
}

export default function test(t: VizTestKit) {
  const texts = [t.sim.input.default, ...t.sim.input.presets.map((p) => p.text), ...t.seeds(140).map((s) => t.sim.input.random(t.rng(s)))];
  for (const [i, text] of texts.entries()) {
    const g = (t.init(text) as { graph: VizGraph }).graph;
    const source = t.rng(i + 5).pick(g.nodes).id;
    const where = `Prim from ${source} on ${JSON.stringify(text)}`;
    const piece = component(g, source);
    const inside = edgesOf(g).filter(([a]) => piece.has(a));
    const [list, heap] = (["list", "heap"] as const).map((show) => t.run({ graph: g }, "prim", { source, show }));
    const m = /^weight (-?\d+); (.+)$/.exec(list.result ?? "");
    t.check(m, `${where}: result ${list.result}`);
    if (!m) continue;
    if (inside.length <= 14) t.equal(Number(m[1]), bruteMst([...piece], inside), `${where}: weight vs brute force`);
    const tree = m[2] === "no edges" ? [] : m[2].split(" ").map((x) => x.split("-"));
    t.equal(tree.length, piece.size - 1, `${where}: a tree has one edge fewer than the nodes it spans`);
    t.equal(component({ ...g, edges: tree.map(([a, b]) => [a, b]) }, source).size, piece.size, `${where}: the tree spans the piece`);
    t.equal(Number(m[1]), tree.reduce((s, [a, b]) => s + edgesOf(g).find(([x, y]) => (x === a && y === b) || (x === b && y === a))![2], 0), `${where}: weight is the sum of the tree edges`);
    t.equal(list.frames.map((f) => f.note), heap.frames.map((f) => f.note), `${where}: list and heap views tell the same story`);
    // what the frames draw: one join per tree edge, the final lit edges are the tree, and the weight shown is right
    const last = list.frames[list.frames.length - 1];
    t.equal(list.frames.filter((f) => f.line === 5).length, tree.length, `${where}: one join frame per tree edge`);
    t.equal((last.graph?.activeEdges ?? []).map(([a, b]) => `${a}-${b}`), tree.map(([a, b]) => `${a}-${b}`), `${where}: final lit edges are the tree`);
    t.equal(last.vars?.weight, Number(m[1]), `${where}: weight shown`);
    t.equal([...(last.graph?.roles?.sorted ?? [])].sort(), [...piece].sort(), `${where}: the tree's nodes are the piece`);
    // cut property at each join: the added edge is a lightest one crossing from the tree so far
    const inTree = new Set([source]);
    for (const [a, b] of tree) {
      const crossing = edgesOf(g).filter(([x, y]) => inTree.has(x) !== inTree.has(y));
      const w = edgesOf(g).find(([x, y]) => (x === a && y === b) || (x === b && y === a))![2];
      t.check(inTree.has(a) && !inTree.has(b), `${where}: ${a}-${b} leaves the tree`);
      t.equal(w, Math.min(...crossing.map((e) => e[2])), `${where}: ${a}-${b} is a lightest crossing edge`);
      inTree.add(b);
    }
    for (const [k, out] of [list, heap].entries()) {
      for (const f of out.frames) {
        const items = (f.stacks?.[0]?.items ?? []).map((x) => {
          const [w, rest] = String(x).split(":");
          const [u, v] = rest.split("-");
          return { w: Number(w), v, u };
        });
        const le = (x: (typeof items)[0], y: (typeof items)[0]) => x.w < y.w || (x.w === y.w && (x.v < y.v || (x.v === y.v && x.u <= y.u)));
        t.check(items.every((e, j) => j === 0 || le(items[k === 0 ? j - 1 : (j - 1) >> 1], e)), `${where}: queue order (${k === 0 ? "list" : "heap"})`);
      }
    }
  }

  // fixed: the default graph's tree weighs 1 + 2 + 3 + 5 + 3 = 14
  t.equal(t.run(t.init(t.sim.input.default), "prim", { source: "A" }).result, "weight 14; A-C C-B B-D D-E E-F", "default tree");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("mst-weight", d, 40)) {
      const g = (t.init((q.data as { graph: string }).graph) as { graph: VizGraph }).graph;
      t.equal(q.answer, bruteMst(g.nodes.map((n) => n.id), edgesOf(g)), "mst-weight vs brute force");
    }
    for (const q of t.questions("join-order", d, 40)) {
      const { graph, source } = q.data as { graph: string; source: string };
      const g = (t.init(graph) as { graph: VizGraph }).graph;
      t.equal(q.kind === "text" ? (q.answer as string[])[0].split(" ") : q.answer, slowPrim(g, source), "join-order");
    }
    for (const q of t.questions("next-node", d, 40)) {
      const { graph, source, tree } = q.data as { graph: string; source: string; tree: string[] };
      const g = (t.init(graph) as { graph: VizGraph }).graph;
      const order = slowPrim(g, source);
      t.equal(tree, order.slice(0, tree.length), "next-node shows a real moment of the run");
      t.equal(q.answer, order[tree.length], "next-node answer");
    }
  }
}
