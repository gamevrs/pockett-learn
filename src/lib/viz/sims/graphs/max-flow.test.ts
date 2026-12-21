import type { VizFrame, VizGraph } from "../../types.ts";
import type { VizTestKit } from "../../testkit.ts";

/**
 * Max flow: the final labels are a valid flow (capacities respected, conservation at every inner node), its value
 * equals the min cut the sim reports, a brute-force minimum over every s-t cut, and a separate DFS augmenting-path
 * max flow; the lit cut edges are exactly the edges leaving the source side; every practice answer is recomputed.
 */

const cap = (e: [string, string, number?]) => e[2] ?? 1;

/** Brute force: the smallest capacity of any cut with s on one side and t on the other (every subset of the other nodes). */
function bruteMinCut(g: VizGraph, s: string, t: string): number {
  const others = g.nodes.map((n) => n.id).filter((v) => v !== s && v !== t);
  let best = Infinity;
  for (let mask = 0; mask < 1 << others.length; mask++) {
    const side = new Set([s, ...others.filter((_, i) => mask & (1 << i))]);
    best = Math.min(best, g.edges.filter(([a, b]) => side.has(a) && !side.has(b)).reduce((sum, e) => sum + cap(e), 0));
  }
  return best;
}

/** Ford-Fulkerson with DFS paths on a capacity matrix, written apart from the sim. Returns the value and the residual-reachable set. */
function dfsMaxFlow(g: VizGraph, s: string, t: string) {
  const ids = g.nodes.map((n) => n.id);
  const r = new Map(ids.map((a) => [a, new Map(ids.map((b) => [b, 0]))]));
  for (const e of g.edges) r.get(e[0])!.set(e[1], r.get(e[0])!.get(e[1])! + cap(e));
  const reachable = () => {
    const seen = new Set([s]);
    const stack = [s];
    while (stack.length) {
      const u = stack.pop()!;
      for (const v of ids) if (r.get(u)!.get(v)! > 0 && !seen.has(v)) {
        seen.add(v);
        stack.push(v);
      }
    }
    return seen;
  };
  let value = 0;
  for (;;) {
    const prev = new Map<string, string>();
    const seen = new Set([s]);
    const stack = [s];
    while (stack.length && !seen.has(t)) {
      const u = stack.pop()!;
      for (const v of ids) if (r.get(u)!.get(v)! > 0 && !seen.has(v)) {
        seen.add(v);
        prev.set(v, u);
        stack.push(v);
      }
    }
    if (!seen.has(t)) return { value, side: [...reachable()].sort() };
    let b = Infinity;
    for (let v = t; v !== s; v = prev.get(v)!) b = Math.min(b, r.get(prev.get(v)!)!.get(v)!);
    for (let v = t; v !== s; v = prev.get(v)!) {
      const u = prev.get(v)!;
      r.get(u)!.set(v, r.get(u)!.get(v)! - b);
      r.get(v)!.set(u, r.get(v)!.get(u)! + b);
    }
    value += b;
  }
}

/** Edmonds-Karp rounds following the stated rule (BFS, targets alphabetical, forward before backward), for the path questions. */
function ekRounds(g: VizGraph, s: string, t: string): { nodes: string[]; b: number }[] {
  const flow = g.edges.map(() => 0);
  const out: { nodes: string[]; b: number }[] = [];
  for (;;) {
    const via = new Map<string, { from: string; e: number; back: boolean; left: number }>();
    const queue = [s];
    const seen = new Set([s]);
    while (queue.length && !seen.has(t)) {
      const u = queue.shift()!;
      const opts: { to: string; from: string; e: number; back: boolean; left: number }[] = [];
      g.edges.forEach((e, i) => {
        if (e[0] === u && cap(e) > flow[i]) opts.push({ to: e[1], from: u, e: i, back: false, left: cap(e) - flow[i] });
        if (e[1] === u && flow[i] > 0) opts.push({ to: e[0], from: u, e: i, back: true, left: flow[i] });
      });
      opts.sort((p, q) => (p.to < q.to ? -1 : p.to > q.to ? 1 : Number(p.back) - Number(q.back)));
      for (const o of opts) if (!seen.has(o.to)) {
        seen.add(o.to);
        via.set(o.to, o);
        queue.push(o.to);
      }
    }
    if (!seen.has(t)) return out;
    const nodes = [t];
    let b = Infinity;
    for (let v = t; v !== s; v = via.get(v)!.from) {
      b = Math.min(b, via.get(v)!.left);
      nodes.unshift(via.get(v)!.from);
    }
    for (let v = t; v !== s; v = via.get(v)!.from) flow[via.get(v)!.e] += via.get(v)!.back ? -b : b;
    out.push({ nodes, b });
  }
}

export default function test(t: VizTestKit) {
  const texts = [t.sim.input.default, ...t.sim.input.presets.map((p) => p.text), ...t.seeds(150).map((s) => t.sim.input.random(t.rng(s)))];
  for (const [n, text] of texts.entries()) {
    const state = t.init(text) as { graph: VizGraph };
    const g = state.graph;
    const names = g.nodes.map((x) => x.id).sort();
    const pairs: [string, string][] = names.includes("S") && names.includes("T") ? [["S", "T"]] : [];
    const rng = t.rng(900 + n);
    const a = rng.pick(names);
    const b = rng.pick(names.filter((v) => v !== a));
    pairs.push([a, b]);
    for (const [s, k] of pairs) {
      const out = t.run(state, "run", { source: s, sink: k });
      const m = /^max flow (\d+), min cut (\d+) \((.+) \| rest\)$/.exec(out.result ?? "");
      t.check(m, `result ${out.result}`);
      if (!m) continue;
      const value = Number(m[1]);
      const side = new Set(m[3].split(" "));
      t.check(value === Number(m[2]), `flow ${value} = cut ${m[2]}`);
      t.check(value === bruteMinCut(g, s, k), `flow ${value} vs brute-force min cut ${bruteMinCut(g, s, k)} (${s}→${k} on ${JSON.stringify(text)})`);
      const ref = dfsMaxFlow(g, s, k);
      t.check(value === ref.value, `flow ${value} vs DFS max flow ${ref.value}`);
      t.equal([...side].sort(), ref.side, "the source side is what the residual graph reaches");
      // the final labels are a valid flow of that value
      const last = out.frames.at(-1) as VizFrame;
      const labels = (last.graph?.edges ?? []).map(([x, y, w]) => [x, y, ...String(w).split("/").map(Number)] as [string, string, number, number]);
      t.equal(labels.map(([x, y, , c]) => [x, y, c]), g.edges.map((e) => [e[0], e[1], cap(e)]), "labels keep the edges and capacities");
      for (const [x, y, f, c] of labels) t.check(f >= 0 && f <= c, `${x}→${y} carries ${f}/${c}`);
      const net = (v: string) => labels.reduce((sum, [x, y, f]) => sum + (x === v ? f : 0) - (y === v ? f : 0), 0);
      for (const v of names) t.check(v === s || v === k ? true : net(v) === 0, `flow is conserved at ${v} (${net(v)})`);
      t.check(net(s) === value && net(k) === -value, `${value} leaves ${s} and arrives at ${k}`);
      // the cut is lit, full, and nothing flows back across it
      const lit = (last.graph?.activeEdges ?? []).map(([x, y]) => `${x}>${y}`).sort();
      t.equal(lit, g.edges.filter(([x, y]) => side.has(x) && !side.has(y)).map(([x, y]) => `${x}>${y}`).sort(), "lit edges are the cut");
      for (const [x, y, f, c] of labels) {
        if (side.has(x) && !side.has(y)) t.check(f === c, `cut edge ${x}→${y} is full`);
        if (!side.has(x) && side.has(y)) t.check(f === 0, `edge ${x}→${y} back across the cut carries nothing`);
      }
      // each push frame raises the total by the stated bottleneck and the path is the one the rule picks
      const pushes = (out.frames as VizFrame[]).filter((f) => f.line === 6);
      const rounds = ekRounds(g, s, k);
      t.equal(pushes.length, rounds.length, "one push per augmenting path");
      const found = (out.frames as VizFrame[]).filter((f) => f.line === 5);
      rounds.forEach((r, i) => t.check(found[i]?.note.includes(`path: ${r.nodes.join(" → ")}. Its bottleneck is ${r.b},`), `round ${i + 1}: expected ${r.nodes.join(" → ")} (${r.b}), note ${found[i]?.note}`));
      t.equal(pushes.map((f) => f.vars?.flow), rounds.map((_, i) => rounds.slice(0, i + 1).reduce((sum, r) => sum + r.b, 0)), "the running total after each push");
    }
    t.check(t.run(state, "run", { source: names[0], sink: names[0] }, true).error, "source = sink is refused");
  }
  // fixed cases
  t.equal(t.run(t.init("S>T:5"), "run").result, "max flow 5, min cut 5 (S | rest)", "one pipe");
  t.equal(t.run(t.init(t.sim.input.presets[3].text), "run").result, "max flow 0, min cut 0 (A B S | rest)", "sink cut off");
  const back = t.run(t.init(t.sim.input.presets[1].text), "run");
  t.check(back.frames.some((f) => /cancels flow/.test(f.note)), "the backward-step preset really uses a backward edge");

  const graphOf = (q: { data?: Record<string, unknown> }) => (t.init(String(q.data!.graph)) as { graph: VizGraph }).graph;
  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("max-flow-value", d, 40)) {
      const g = graphOf(q);
      t.equal(q.answer, dfsMaxFlow(g, "S", "T").value, "max flow value");
      t.equal(q.answer, bruteMinCut(g, "S", "T"), "max flow = brute-force min cut");
    }
    for (const q of t.questions("bottleneck", d, 40)) {
      const rounds = ekRounds(graphOf(q), "S", "T");
      const r = rounds[Number(q.data!.round) - 1];
      t.equal(q.answer, r.b, `bottleneck of round ${q.data!.round}`);
      t.check(q.prompt.includes(r.nodes.join(" → ")), `the prompt names the path ${r.nodes.join(" → ")}`);
    }
    for (const q of t.questions("min-cut", d, 40)) t.equal(q.answer, [dfsMaxFlow(graphOf(q), "S", "T").side.join(" ")], "source side of the min cut");
  }
}
