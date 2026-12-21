import type { VizFrame, VizGraph } from "../../types.ts";
import type { VizTestKit } from "../../testkit.ts";

/**
 * SCCs: both methods give exactly the groups a reachability matrix gives (u, v together iff each reaches the other),
 * Tarjan emits them sinks first and Kosaraju sources first, Tarjan's stack only ever pushes and pops at the top, and
 * every practice answer is recomputed with separate DFS code.
 */

function reach(g: VizGraph): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const { id } of g.nodes) {
    const seen = new Set([id]);
    const todo = [id];
    while (todo.length) {
      const u = todo.pop()!;
      for (const [a, b] of g.edges) if (a === u && !seen.has(b)) {
        seen.add(b);
        todo.push(b);
      }
    }
    out.set(id, seen);
  }
  return out;
}

/** The SCCs from mutual reachability, each sorted, the list sorted by first node. */
function groups(g: VizGraph): string[][] {
  const r = reach(g);
  const ids = g.nodes.map((n) => n.id).sort();
  const done = new Set<string>();
  const out: string[][] = [];
  for (const u of ids) {
    if (done.has(u)) continue;
    const c = ids.filter((v) => r.get(u)!.has(v) && r.get(v)!.has(u));
    c.forEach((v) => done.add(v));
    out.push(c);
  }
  return out;
}

const parse = (result: string) => [...result.matchAll(/\{([^}]*)\}/g)].map((m) => m[1].split(" "));
const norm = (cs: string[][]) => cs.map((c) => c.slice().sort()).sort((a, b) => (a[0] < b[0] ? -1 : 1));

/** Separate recursive Tarjan, for the low-link questions. */
function lowLinks(g: VizGraph) {
  const nb = (u: string) => g.edges.filter(([a]) => a === u).map(([, b]) => b).sort();
  const idx = new Map<string, number>();
  const low = new Map<string, number>();
  const onStack: string[] = [];
  let n = 0;
  const go = (v: string) => {
    idx.set(v, ++n);
    low.set(v, n);
    onStack.push(v);
    for (const w of nb(v)) {
      if (!idx.has(w)) {
        go(w);
        low.set(v, Math.min(low.get(v)!, low.get(w)!));
      } else if (onStack.includes(w)) low.set(v, Math.min(low.get(v)!, idx.get(w)!));
    }
    if (low.get(v) === idx.get(v)) onStack.splice(onStack.indexOf(v));
  };
  for (const v of g.nodes.map((x) => x.id).sort()) if (!idx.has(v)) go(v);
  return low;
}

/** Finish order of a plain DFS (start nodes and neighbours alphabetical). */
function finishOrder(g: VizGraph): string[] {
  const nb = (u: string) => g.edges.filter(([a]) => a === u).map(([, b]) => b).sort();
  const seen = new Set<string>();
  const out: string[] = [];
  const go = (v: string) => {
    seen.add(v);
    for (const w of nb(v)) if (!seen.has(w)) go(w);
    out.push(v);
  };
  for (const v of g.nodes.map((x) => x.id).sort()) if (!seen.has(v)) go(v);
  return out;
}

export default function test(t: VizTestKit) {
  const texts = [t.sim.input.default, ...t.sim.input.presets.map((p) => p.text), ...t.seeds(150).map((s) => t.sim.input.random(t.rng(s)))];
  for (const text of texts) {
    const state = t.init(text) as { graph: VizGraph };
    const g = state.graph;
    const want = groups(g);
    const r = reach(g);
    for (const method of ["tarjan", "kosaraju"]) {
      const out = t.run(state, "run", { method });
      const got = parse(out.result ?? "");
      t.equal(norm(got), want, `${method} on ${JSON.stringify(text)}`);
      t.check(out.result?.startsWith(`${want.length} SCC`), `${method} count in ${out.result}`);
      // emission order: Tarjan never emits a group before a group it has an edge into; Kosaraju the other way round
      const pos = new Map<string, number>();
      got.forEach((c, i) => c.forEach((v) => pos.set(v, i)));
      for (const [a, b] of g.edges) {
        if (pos.get(a) === pos.get(b)) continue;
        t.check(method === "tarjan" ? pos.get(a)! > pos.get(b)! : pos.get(a)! < pos.get(b)!, `${method}: order of SCCs around edge ${a}>${b} in ${out.result}`);
        t.check(!r.get(b)!.has(a), `edge ${a}>${b} between SCCs is one-way`);
      }
      // the stack (Tarjan) and the order stack (Kosaraju) only change at the top
      let prev: string[] = [];
      for (const f of out.frames as VizFrame[]) {
        const cur = (f.stacks?.[0].items ?? prev).map(String);
        const shorter = cur.length <= prev.length ? cur : prev;
        const longer = cur.length <= prev.length ? prev : cur;
        t.check(shorter.every((v, i) => v === longer[i]), `${method}: the stack changed below the top (${prev} → ${cur})`);
        if (method === "tarjan" && cur.length < prev.length) {
          // a pop removes exactly one whole SCC
          const popped = prev.slice(cur.length).sort();
          t.check(want.some((c) => c.join(" ") === popped.join(" ")), `tarjan popped ${popped}, which is not an SCC`);
        }
        prev = cur;
      }
      if (method === "kosaraju") {
        // the badges in pass 1 are the finish order
        const order = finishOrder(g);
        const firstPass = (out.frames as VizFrame[]).filter((f) => f.vars?.pass === 1).at(-1)!;
        t.equal(order.map((v) => firstPass.graph?.badges?.[v]), order.map((_, i) => `f=${i + 1}`), "kosaraju pass-1 finish numbers");
      }
    }
  }
  // fixed cases
  t.equal(t.run(t.init("A>B, B>C, C>A"), "run").result, "1 SCC: {A B C}", "a triangle is one SCC");
  t.equal(t.run(t.init("A>B, B>C"), "run").result, "3 SCCs: {C} {B} {A}", "a path gives singletons, sinks first (Tarjan)");
  t.equal(t.run(t.init("A>B, B>C"), "run", { method: "kosaraju" }).result, "3 SCCs: {A} {B} {C}", "sources first (Kosaraju)");
  t.equal(t.run(t.init("A"), "run").result, "1 SCC: {A}", "one node");

  const graphOf = (q: { data?: Record<string, unknown> }) => (t.init(String(q.data!.graph)) as { graph: VizGraph }).graph;
  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("count", d, 40)) t.equal(q.answer, groups(graphOf(q)).length, "count");
    for (const q of t.questions("component-of", d, 40)) {
      const x = String(q.data!.node);
      t.equal(q.answer, [groups(graphOf(q)).find((c) => c.includes(x))!.join(" ")], `component of ${x}`);
    }
    for (const q of t.questions("last-finish", d, 40)) t.equal(q.answer, finishOrder(graphOf(q)).at(-1), "last to finish");
    for (const q of t.questions("low-link", d, 40)) t.equal(q.answer, lowLinks(graphOf(q)).get(String(q.data!.node)), `low[${q.data!.node}]`);
  }
}
