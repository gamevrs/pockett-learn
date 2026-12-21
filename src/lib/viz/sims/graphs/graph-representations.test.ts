import type { VizTestKit } from "../../testkit.ts";

/**
 * Graph representations: after random op sequences the matrix, the lists and the edge list drawn all match a plain
 * model of the edge set kept here (a Map of edges); the matrix is symmetric for two-way edges and has E or 2E set cells;
 * has-edge, neighbours and degree answer what the model says; refusals happen exactly when the model says so; and
 * every practice answer is recomputed.
 */

interface S {
  nodes: { id: string; x: number; y: number }[];
  edges: [string, string, number][];
  directed: boolean;
  weighted: boolean;
}

/** The model: an edge set keyed "a>b" (one-way) or "a|b" with a < b (two-way), and the node names. */
class Model {
  names: string[];
  edges = new Map<string, number>();
  directed: boolean;
  weighted: boolean;
  constructor(s: S) {
    this.names = s.nodes.map((n) => n.id);
    this.directed = s.directed;
    this.weighted = s.weighted;
    for (const [a, b, w] of s.edges) this.edges.set(this.key(a, b), w);
  }
  key(a: string, b: string) {
    return this.directed ? `${a}>${b}` : [a, b].sort().join("|");
  }
  has(a: string, b: string) {
    return this.edges.has(this.key(a, b));
  }
  out(u: string) {
    return this.names.filter((v) => v !== u && this.has(u, v)).sort();
  }
  into(u: string) {
    return this.names.filter((v) => v !== u && this.has(v, u)).sort();
  }
  matrix() {
    const order = [...this.names].sort();
    return [["", ...order], ...order.map((u) => [u, ...order.map((v) => (u !== v && this.has(u, v) ? (this.weighted ? this.edges.get(this.key(u, v))! : 1) : this.weighted ? "·" : 0))])];
  }
  lists() {
    return Object.fromEntries([...this.names].sort().map((u) => [`adj[${u}]`, this.out(u).map((v) => (this.weighted ? `${v}:${this.edges.get(this.key(u, v))}` : v)).join(" ") || "–"]));
  }
}

export default function test(t: VizTestKit) {
  for (const seed of t.seeds(120)) {
    const rng = t.rng(seed);
    const text = t.sim.input.random(rng);
    let s = t.init(text) as S;
    const m = new Model(s);
    for (let step = 0; step < 30; step++) {
      const names = [...m.names].sort();
      const [u, v] = [rng.pick(names), rng.pick(names)];
      const op = rng.pick(["has-edge", "neighbours", "degree", "add-edge", "add-edge", "remove-edge", "add-node", "set-type"]);
      const where = `seed ${seed} step ${step} ${op}(${u}, ${v}) on ${JSON.stringify(text)}`;
      let params: Record<string, unknown> = {};
      if (op === "has-edge" || op === "add-edge") params = { u, v, ...(op === "add-edge" ? { w: rng.int(1, 9) } : {}) };
      if (op === "neighbours" || op === "degree") params = { u };
      if (op === "remove-edge") {
        if (!s.edges.length) continue;
        params = { e: String(rng.int(0, s.edges.length - 1)) };
      }
      if (op === "add-node" && m.names.length >= 7) continue;
      if (op === "add-edge" && m.names.length < 2) continue;
      if (op === "set-type") params = { direction: rng.pick(["one-way", "two-way"]), weights: rng.pick(["on", "off"]) };
      const refuse = op === "add-edge" && (u === v || m.has(u, v) || m.edges.size >= 16);
      const out = t.run(s, op, params, refuse);
      t.check(Boolean(out.error) === refuse, `${where}: refused ${out.error ?? "no"}, model says ${refuse}`);
      if (refuse) continue;
      // apply the op to the model
      if (op === "add-edge") m.edges.set(m.key(u, v), params.w as number);
      if (op === "remove-edge") {
        const [a, b] = s.edges[Number(params.e)];
        t.check(m.edges.delete(m.key(a, b)), `${where}: removed edge was in the model`);
      }
      if (op === "add-node") m.names.push(["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"].find((x) => !m.names.includes(x))!);
      if (op === "set-type") {
        m.directed = params.direction === "one-way";
        m.weighted = params.weights === "on";
        m.edges = new Map();
        // rebuild from the listed edges: of two opposite one-way edges, the first listed keeps its weight
        for (const [a, b, w] of s.edges) if (!m.edges.has(m.key(a, b))) m.edges.set(m.key(a, b), w);
      }
      if (op === "has-edge") t.check(out.result?.includes(m.has(u, v) ? ": yes" : ": no"), `${where}: has-edge says ${out.result}`);
      if (op === "neighbours") t.equal(out.result, m.out(u).join(" ") || "none", `${where}: neighbours`);
      if (op === "degree") t.equal(out.result, m.directed ? `out ${m.out(u).length}, in ${m.into(u).length}` : `degree ${m.out(u).length}`, `${where}: degree`);
      s = out.state as S;
      // every frame: the matrix is symmetric for two-way edges and has E or 2E set cells; the last frame is the model
      for (const f of out.frames) {
        const g = f.grid!;
        const E = (f.array ?? []).length;
        const set = g.slice(1).flatMap((row) => row.slice(1)).filter((x) => x !== 0 && x !== "·").length;
        const dir = Boolean(f.graph?.directed ?? s.directed);
        t.equal(set, dir ? E : 2 * E, `${where}: set cells vs edge list ("${f.note.slice(0, 30)}")`);
        if (!dir) for (let r = 1; r < g.length; r++) for (let c = 1; c < g.length; c++) t.equal(g[r][c], g[c][r], `${where}: symmetric matrix`);
      }
      const last = out.frames[out.frames.length - 1];
      t.equal(last.grid, m.matrix(), `${where}: matrix`);
      t.equal(last.vars, m.lists(), `${where}: adjacency lists`);
      t.equal([...(last.array ?? [])].map((x) => String(x).replace(/:\d+$/, "")).map((x) => (m.directed ? x : x.split("-").sort().join("|"))).sort(), [...m.edges.keys()].sort(), `${where}: edge list`);
      t.equal(s.directed, m.directed, `${where}: direction`);
    }
  }

  // fixed cases
  const both = t.init(t.sim.input.presets.find((p) => p.label === "Both ways")!.text) as S;
  t.check(both.directed && both.weighted, "the Both ways preset is one-way and weighted");
  const merged = t.run(both, "set-type", { direction: "two-way", weights: "on" }).state as S;
  t.equal(merged.edges, [["A", "B", 2], ["B", "C", 1]], "two-way merges opposite edges, the first listed wins");
  t.check(!(t.init("A-B, B-C") as S).weighted && (t.init("A-B:3") as S).weighted, "weights are on exactly when the text gives one");
  t.check(!t.sim.input.parse("A-B, B>C").ok, "mixing - and > is refused");
  const hit = t.run(t.init("A-B, B-C, C-D, A-D"), "has-edge", { u: "D", v: "A" });
  t.equal(hit.result, "D-A: yes (looks 1, 1, 4)", "has-edge costs on a square");

  const graphOf = (text: string) => new Model(t.init(text) as S);
  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("matrix-cells", d, 40)) {
      const g = graphOf((q.data as { graph: string }).graph);
      t.equal(q.answer, g.matrix().slice(1).flatMap((r) => r.slice(1)).filter((x) => x === 1).length, "matrix-cells");
    }
    for (const q of t.questions("read-matrix", d, 40)) {
      const { graph, u, incoming } = q.data as { graph: string; u: string; incoming: boolean };
      const g = graphOf(graph);
      t.equal(q.answer, [(incoming ? g.into(u) : g.out(u)).join(" ")], "read-matrix");
      t.equal(q.frame?.grid, g.matrix(), "read-matrix shows the matrix");
    }
    for (const q of t.questions("scan-cost", d, 40)) {
      const { graph, u, v } = q.data as { graph: string; u: string; v: string };
      const s = t.init(graph) as S;
      const at = s.edges.findIndex(([a, b]) => (a === u && b === v) || (!s.directed && a === v && b === u));
      t.equal(q.answer, at >= 0 ? at + 1 : s.edges.length, "scan-cost");
    }
    for (const q of t.questions("degree", d, 40)) {
      const { graph, u, which } = q.data as { graph: string; u: string; which: string };
      const g = graphOf(graph);
      t.equal(q.answer, which === "in" ? g.into(u).length : g.out(u).length, "degree");
    }
  }
}
