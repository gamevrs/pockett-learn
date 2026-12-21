import type { VizGraph } from "../../types.ts";
import type { VizTestKit } from "../../testkit.ts";

/**
 * Topological sort: both methods give a valid order (a permutation with every edge pointing forward) exactly when a
 * brute-force cycle search finds no cycle; the orders match separate Kahn and DFS code; a reported cycle is a real
 * cycle; the in-degree tags are honest; and every practice answer is recomputed.
 */

const names = (g: VizGraph) => g.nodes.map((n) => n.id);
const succ = (g: VizGraph, u: string) => g.edges.filter(([a]) => a === u).map(([, b]) => b).sort();

/** Every node reachable from `from` by one or more edges. */
function reachable(g: VizGraph, from: string): Set<string> {
  const seen = new Set<string>();
  const stack = succ(g, from);
  while (stack.length) {
    const v = stack.pop()!;
    if (seen.has(v)) continue;
    seen.add(v);
    stack.push(...succ(g, v));
  }
  return seen;
}

/** Brute force: some node reaches itself. */
const cyclic = (g: VizGraph) => names(g).some((v) => reachable(g, v).has(v));

function validOrder(g: VizGraph, order: string[]): boolean {
  return order.length === g.nodes.length && new Set(order).size === order.length && order.every((v) => names(g).includes(v)) && g.edges.every(([a, b]) => order.indexOf(a) < order.indexOf(b));
}

function refKahn(g: VizGraph) {
  const indeg = new Map(names(g).map((v) => [v, g.edges.filter(([, b]) => b === v).length]));
  const q = names(g).filter((v) => indeg.get(v) === 0).sort();
  const out: string[] = [];
  for (let i = 0; i < q.length; i++) {
    out.push(q[i]);
    for (const v of succ(g, q[i])) {
      indeg.set(v, indeg.get(v)! - 1);
      if (indeg.get(v) === 0) q.push(v);
    }
  }
  return { order: out, left: names(g).filter((v) => !out.includes(v)).sort() };
}

function refDfsOrder(g: VizGraph): string[] {
  const done = new Set<string>();
  const out: string[] = [];
  const go = (u: string) => {
    done.add(u);
    for (const v of succ(g, u)) if (!done.has(v)) go(v);
    out.push(u);
  };
  for (const s of names(g).sort()) if (!done.has(s)) go(s);
  return out.reverse();
}

export default function test(t: VizTestKit) {
  const texts = [t.sim.input.default, ...t.sim.input.presets.map((p) => p.text), ...t.seeds(160).map((s) => t.sim.input.random(t.rng(s)))];
  let cycles = 0;
  for (const text of texts) {
    const g = (t.init(text) as { graph: VizGraph }).graph;
    const where = JSON.stringify(text);
    const hasCycle = cyclic(g);
    if (hasCycle) cycles++;
    const kahn = t.run({ graph: g }, "sort", { method: "kahn" });
    const ref = refKahn(g);
    if (hasCycle) {
      t.check(ref.left.length > 0, `${where}: reference Kahn leaves nodes on a cycle`);
      t.equal(kahn.result, `cycle: ${ref.left.join(" ")} never output`, `${where}: Kahn reports the stuck nodes`);
    } else {
      t.equal(kahn.result, `order ${ref.order.join(" ")}`, `${where}: Kahn order`);
      t.check(validOrder(g, ref.order), `${where}: Kahn order is valid`);
    }
    t.equal((kahn.frames[kahn.frames.length - 1].array ?? []).map(String), ref.order, `${where}: Kahn output row`);
    // the output row and the in-degree tags at the moments nothing is half done
    for (const f of kahn.frames) {
      const out = (f.array ?? []).map(String);
      const u = f.graph?.active?.[0];
      if (f.line !== 2 && f.line !== 4 && f.line !== 8) continue;
      for (const v of names(g)) {
        if (out.includes(v)) continue;
        const want = g.edges.filter(([a, b]) => b === v && (!out.includes(a) || a === u)).length;
        t.equal(f.graph?.badges?.[v], `in=${want}`, `${where}: ${v}'s in-degree tag at "${f.note.slice(0, 30)}"`);
      }
    }
    const dfs = t.run({ graph: g }, "sort", { method: "dfs" });
    if (hasCycle) {
      const m = /^cycle (.+)$/.exec(dfs.result ?? "");
      t.check(m, `${where}: DFS reports a cycle (${dfs.result})`);
      const c = m ? m[1].split(" ") : [];
      t.check(c.length >= 2 && c.every((x, i) => succ(g, x).includes(c[(i + 1) % c.length])), `${where}: DFS cycle ${c} is a real cycle`);
    } else {
      const order = refDfsOrder(g);
      t.equal(dfs.result, `order ${order.join(" ")}`, `${where}: DFS order`);
      t.check(validOrder(g, order), `${where}: DFS order is valid`);
      t.equal((dfs.frames[dfs.frames.length - 1].array ?? []).map(String), order, `${where}: DFS output row`);
    }
  }
  t.check(cycles > 10 && cycles < texts.length - 40, `random inputs mix DAGs and cycles (${cycles} cyclic of ${texts.length})`);

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("kahn-order", d, 40)) {
      const g = (t.init((q.data as { graph: string }).graph) as { graph: VizGraph }).graph;
      const want = refKahn(g).order;
      t.check(validOrder(g, want), "kahn-order graph is a DAG");
      t.equal(q.kind === "text" ? (q.answer as string[])[0].split(" ") : q.answer, want, "kahn-order");
    }
    for (const q of t.questions("valid-order", d, 40)) {
      const { graph, options } = q.data as { graph: string; options: string[] };
      const g = (t.init(graph) as { graph: VizGraph }).graph;
      const valid = options.map((o) => validOrder(g, o.split(" ")));
      t.equal(valid.filter(Boolean).length, 1, `valid-order has exactly one valid option (${options})`);
      t.equal(q.answer, valid.indexOf(true), "valid-order answer");
    }
    for (const q of t.questions("dfs-order", d, 40)) {
      const g = (t.init((q.data as { graph: string }).graph) as { graph: VizGraph }).graph;
      t.equal((q.answer as string[])[0].split(" "), refDfsOrder(g), "dfs-order");
    }
    let stuck = 0;
    for (const q of t.questions("stuck-count", d, 40)) {
      const g = (t.init((q.data as { graph: string }).graph) as { graph: VizGraph }).graph;
      // brute force: a node is never output iff it is on a cycle or reachable from one
      const onCycle = names(g).filter((v) => reachable(g, v).has(v));
      const after = names(g).filter((v) => onCycle.some((c) => c === v || reachable(g, c).has(v)));
      t.equal(q.answer, after.length, "stuck-count = nodes on or after a cycle");
      if ((q.answer as number) > 0) stuck++;
    }
    t.check(stuck >= 30, `stuck-count questions mostly have a cycle (${stuck}/40 at difficulty ${d})`);
  }
}
