import { runOp, initFromText } from "../../run.ts";
import type { VizGraph } from "../../types.ts";
import type { VizTestKit } from "../../testkit.ts";
import prim from "./prim.ts";

/**
 * Kruskal: the weight matches a brute-force minimum spanning forest and, on connected graphs, the Prim sim; taken edges
 * come in weight order and each joins two pieces, skipped edges really close a cycle; the union-find forest drawn ends
 * with exactly the pieces of the taken edges; and every practice answer is recomputed with separate code.
 */

type E = [string, string, number];
const edgesOf = (g: VizGraph): E[] => g.edges.map(([a, b, w]) => [a, b, w ?? 1]);
const key = (a: string, b: string) => [a, b].sort().join("-");

/** Pieces of a node set under some edges: node -> piece label. */
function pieces(nodes: string[], edges: [string, string, number?][]): Map<string, string> {
  const label = new Map(nodes.map((v) => [v, v]));
  let changed = true;
  while (changed) {
    changed = false;
    for (const [a, b] of edges) {
      const m = label.get(a)! < label.get(b)! ? label.get(a)! : label.get(b)!;
      for (const v of [a, b]) {
        if (label.get(v) !== m) {
          label.set(v, m);
          changed = true;
        }
      }
    }
  }
  return label;
}

/** Brute force: the lightest edge set with V - c edges that leaves the same pieces as the whole graph. */
function bruteForest(g: VizGraph): number {
  const nodes = g.nodes.map((n) => n.id);
  const all = edgesOf(g);
  const target = pieces(nodes, all);
  const need = nodes.length - new Set(target.values()).size;
  let best = Infinity;
  const pick = (from: number, chosen: E[]) => {
    if (chosen.length === need) {
      const p = pieces(nodes, chosen);
      if (nodes.every((v) => p.get(v) === target.get(v))) best = Math.min(best, chosen.reduce((s, e) => s + e[2], 0));
      return;
    }
    for (let i = from; i <= all.length - (need - chosen.length); i++) pick(i + 1, [...chosen, all[i]]);
  };
  pick(0, []);
  return need === 0 ? 0 : best;
}

export default function test(t: VizTestKit) {
  const texts = [t.sim.input.default, ...t.sim.input.presets.map((p) => p.text), ...t.seeds(140).map((s) => t.sim.input.random(t.rng(s)))];
  for (const text of texts) {
    const g = (t.init(text) as { graph: VizGraph }).graph;
    const where = JSON.stringify(text);
    const out = t.run({ graph: g }, "kruskal");
    const m = /^weight (-?\d+); (.+)$/.exec(out.result ?? "");
    t.check(m, `${where}: result ${out.result}`);
    if (!m) continue;
    const total = Number(m[1]);
    const taken = m[2] === "no edges" ? [] : m[2].split(" ");
    const w = (name: string) => edgesOf(g).find(([a, b]) => key(a, b) === key(...(name.split("-") as [string, string])))![2];
    if (g.edges.length <= 14) t.equal(total, bruteForest(g), `${where}: weight vs brute force`);
    const ids = g.nodes.map((n) => n.id);
    const whole = pieces(ids, g.edges);
    const nPieces = new Set(whole.values()).size;
    t.equal(taken.length, ids.length - nPieces, `${where}: V - (pieces) edges taken`);
    t.equal(taken.reduce((s, x) => s + w(x), 0), total, `${where}: weight is the sum of the taken edges`);
    if (nPieces === 1) {
      const p = runOp(prim, (initFromText(prim, text) as { ok: true; state: unknown }).state, "prim", { source: ids[0] });
      t.equal(Number(/^weight (-?\d+)/.exec(p.result ?? "")?.[1]), total, `${where}: Kruskal and Prim agree`);
    }
    // the frames: taken edges by weight, each joins two pieces; skipped edges close a cycle
    const so: E[] = [];
    let lastW = -Infinity;
    for (const f of out.frames) {
      if (f.line !== 5 && f.line !== 6) continue;
      const at = [...(f.roles?.swap ?? []), ...(f.roles?.removed ?? [])][0];
      const [ab, ws] = String(f.array![at]).split(":");
      const [a, b] = ab.split("-");
      const e: E = [a, b, Number(ws)];
      t.check(e[2] >= lastW, `${where}: edges are tried lightest first`);
      lastW = e[2];
      const joined = pieces(ids, so).get(a) === pieces(ids, so).get(b);
      t.check(f.line === 5 ? !joined : joined, `${where}: ${ab} ${f.line === 5 ? "taken but already joined" : "skipped but not joined"}`);
      if (f.line === 5) so.push(e);
    }
    t.equal(so.map(([a, b]) => `${a}-${b}`), taken, `${where}: the frames take the edges the result lists`);
    // the union-find forest drawn at the end has the pieces of the taken edges
    const last = out.frames[out.frames.length - 1];
    const parent = new Map((last.tree?.nodes ?? []).map((n) => [n.id, n.parent ?? n.id]));
    const root = (v: string): string => (parent.get(v) === v ? v : root(parent.get(v)!));
    const got = pieces(ids, so);
    for (const a of ids) for (const b of ids) t.check((root(a) === root(b)) === (got.get(a) === got.get(b)), `${where}: forest pieces for ${a}, ${b}`);
    t.equal((last.graph?.activeEdges ?? []).map(([a, b]) => `${a}-${b}`), taken, `${where}: lit edges are the tree`);
  }

  t.equal(t.run(t.init(t.sim.input.default), "kruskal").result, "weight 14; B-C B-D A-C E-F D-E", "default tree");
  t.equal(t.run(t.init("A-B:2, B-C:3, A-C:1, D-E:4"), "kruskal").result, "weight 7; A-C A-B D-E", "a spanning forest of two pieces");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("mst-weight", d, 40)) {
      const g = (t.init((q.data as { graph: string }).graph) as { graph: VizGraph }).graph;
      t.equal(q.answer, bruteForest(g), "mst-weight vs brute force");
    }
    for (const q of t.questions("first-skip", d, 40)) {
      const { graph, options } = q.data as { graph: string; options: string[] };
      const g = (t.init(graph) as { graph: VizGraph }).graph;
      // the first edge, by weight, whose ends the lighter edges already join
      const sorted = edgesOf(g).sort((x, y) => x[2] - y[2]);
      const first = sorted.find((e, i) => pieces(g.nodes.map((n) => n.id), sorted.slice(0, i)).get(e[0]) === pieces(g.nodes.map((n) => n.id), sorted.slice(0, i)).get(e[1]))!;
      t.equal(options[q.answer as number], `${first[0]}-${first[1]}`, "first-skip");
    }
    for (const q of t.questions("take-order", d, 40)) {
      const g = (t.init((q.data as { graph: string }).graph) as { graph: VizGraph }).graph;
      const sorted = edgesOf(g).sort((x, y) => x[2] - y[2]);
      const want = sorted.filter((e, i) => pieces(g.nodes.map((n) => n.id), sorted.slice(0, i)).get(e[0]) !== pieces(g.nodes.map((n) => n.id), sorted.slice(0, i)).get(e[1])).map(([a, b]) => `${a}-${b}`);
      t.equal(q.kind === "text" ? (q.answer as string[])[0].split(" ") : q.answer, want, "take-order");
    }
  }
}
