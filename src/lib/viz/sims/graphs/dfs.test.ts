import type { VizGraph } from "../../types.ts";
import type { VizTestKit } from "../../testkit.ts";

/**
 * DFS: times, discovery order and edge kinds match a separate DFS written here; the times nest like parentheses; every
 * edge is classified once; a back edge appears exactly when Kahn's algorithm finds a cycle; the call stack shown is
 * always the grey nodes; and every practice answer is recomputed.
 */

type Kind = "tree" | "back" | "forward" | "cross";

function refDfs(g: VizGraph, start: string) {
  const ids = g.nodes.map((n) => n.id);
  const out = (u: string) => g.edges.filter(([a]) => a === u).map(([, b]) => b).sort();
  const d: Record<string, number> = {};
  const f: Record<string, number> = {};
  const order: string[] = [];
  const kinds: string[] = [];
  let clock = 0;
  const go = (u: string) => {
    d[u] = ++clock;
    order.push(u);
    for (const v of out(u)) {
      let k: Kind;
      if (d[v] === undefined) k = "tree";
      else if (f[v] === undefined) k = "back";
      else k = d[v] > d[u] ? "forward" : "cross";
      kinds.push(`${u}>${v} ${k[0].toUpperCase()}`);
      if (k === "tree") go(v);
    }
    f[u] = ++clock;
  };
  go(start);
  for (const s of [...ids].sort()) if (d[s] === undefined) go(s);
  return { d, f, order, kinds };
}

function hasCycle(g: VizGraph): boolean {
  const indeg: Record<string, number> = Object.fromEntries(g.nodes.map((n) => [n.id, 0]));
  for (const [, b] of g.edges) indeg[b]++;
  const q = Object.keys(indeg).filter((k) => indeg[k] === 0);
  let seen = 0;
  while (q.length) {
    const u = q.pop()!;
    seen++;
    for (const [a, b] of g.edges) if (a === u && --indeg[b] === 0) q.push(b);
  }
  return seen < g.nodes.length;
}

export default function test(t: VizTestKit) {
  const texts = [t.sim.input.default, ...t.sim.input.presets.map((p) => p.text), ...t.seeds(150).map((s) => t.sim.input.random(t.rng(s)))];
  for (const [i, text] of texts.entries()) {
    const state = t.init(text) as { graph: VizGraph };
    const g = state.graph;
    const start = t.rng(i + 3).pick(g.nodes).id;
    const out = t.run(state, "dfs", { start });
    const ref = refDfs(g, start);
    const last = out.frames[out.frames.length - 1];
    const where = `DFS from ${start} on ${JSON.stringify(text)}`;
    for (const n of g.nodes) t.equal(last.graph?.badges?.[n.id], `${ref.d[n.id]}/${ref.f[n.id]}`, `${where}: ${n.id}'s d/f`);
    const counts = (k: string) => ref.kinds.filter((x) => x.endsWith(` ${k}`)).length;
    t.equal(out.result, `order ${ref.order.join(" ")}; ${counts("T")} tree, ${counts("B")} back, ${counts("F")} forward, ${counts("C")} cross`, `${where}: result`);
    // the edge log: every edge exactly once, with the reference kind
    const log = (out.frames.findLast((f) => f.array)?.array ?? []).map(String);
    t.equal(log, ref.kinds, `${where}: edge log`);
    t.equal(log.length, g.edges.length, `${where}: every edge is classified once`);
    t.check(counts("B") > 0 === hasCycle(g), `${where}: back edge iff cycle`);
    // parenthesis theorem: two nodes' [d, f] intervals are disjoint or nested
    for (const a of g.nodes) {
      for (const b of g.nodes) {
        const [da, fa, db, fb] = [ref.d[a.id], ref.f[a.id], ref.d[b.id], ref.f[b.id]];
        t.check(a.id === b.id || fa < db || fb < da || (da < db && fb < fa) || (db < da && fa < fb), `${where}: intervals of ${a.id} and ${b.id} interleave`);
      }
    }
    // frame invariants: the call stack is exactly the grey (current or dark) nodes, bottom to top in discovery order
    for (const f of out.frames) {
      const stack = (f.stacks?.[0]?.items ?? []).map(String);
      // roles win over active when drawn, so a just-finished node (active and sorted) shows as black
      const black = f.graph?.roles?.sorted ?? [];
      const grey = new Set([...(f.graph?.active ?? []).filter((x) => !black.includes(x)), ...(f.graph?.roles?.pivot ?? [])]);
      // the node being looked at may be grey too; then it is on the stack but drawn as compare
      const look = f.graph?.roles?.compare ?? [];
      for (const x of look) if (stack.includes(x)) grey.add(x);
      t.equal([...grey].sort(), [...stack].sort(), `${where}: call stack = grey nodes ("${f.note.slice(0, 40)}")`);
      t.check(stack.every((x, k) => k === 0 || ref.d[x] > ref.d[stack[k - 1]]), `${where}: stack is in discovery order`);
      for (const x of f.graph?.roles?.sorted ?? []) t.check(!stack.includes(x), `${where}: a black node is not on the stack`);
    }
  }
  // a fixed case: the default shows all four kinds
  const fixed = t.run(t.init(t.sim.input.default), "dfs", { start: "A" });
  t.equal(fixed.result, "order A B D C E; 4 tree, 1 back, 1 forward, 2 cross", "the default graph has all four kinds");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("discovery-order", d, 40)) {
      const { graph, start } = q.data as { graph: string; start: string };
      const g = (t.init(graph) as { graph: VizGraph }).graph;
      t.equal(q.kind === "text" ? (q.answer as string[])[0].split(" ") : q.answer, refDfs(g, start).order, `discovery-order from ${start}`);
    }
    for (const q of t.questions("finish-time", d, 40)) {
      const { graph, start, node } = q.data as { graph: string; start: string; node: string };
      const g = (t.init(graph) as { graph: VizGraph }).graph;
      t.equal(q.answer, refDfs(g, start).f[node], `finish time of ${node}`);
    }
    for (const q of t.questions("edge-kind", d, 40)) {
      const { graph, start, from, to } = q.data as { graph: string; start: string; from: string; to: string };
      const g = (t.init(graph) as { graph: VizGraph }).graph;
      const k = refDfs(g, start).kinds.find((x) => x.startsWith(`${from}>${to} `))!.slice(-1);
      t.equal(q.answer, ["T", "B", "F", "C"].indexOf(k), `kind of ${from}>${to}`);
    }
  }
}
