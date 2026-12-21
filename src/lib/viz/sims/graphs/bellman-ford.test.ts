import type { VizGraph } from "../../types.ts";
import type { VizTestKit } from "../../testkit.ts";

/**
 * Bellman-Ford: distances match Floyd-Warshall whenever no negative cycle is reachable; a reachable negative cycle (found
 * by Floyd-Warshall's negative diagonal) is always reported, and the reported cycle is real with a negative total; the
 * round count matches a separate simulation; distances only ever fall; each round walks the edges in list order; and
 * every practice answer is recomputed.
 */

const ids = (g: VizGraph) => g.nodes.map((n) => n.id);
const w = (e: [string, string, number?]) => e[2] ?? 1;

function floyd(g: VizGraph) {
  const d = new Map(ids(g).map((a) => [a, new Map(ids(g).map((b) => [b, a === b ? 0 : Infinity]))]));
  for (const e of g.edges) d.get(e[0])!.set(e[1], Math.min(d.get(e[0])!.get(e[1])!, w(e)));
  for (const k of ids(g)) for (const i of ids(g)) for (const j of ids(g)) if (d.get(i)!.get(k)! + d.get(k)!.get(j)! < d.get(i)!.get(j)!) d.get(i)!.set(j, d.get(i)!.get(k)! + d.get(k)!.get(j)!);
  return d;
}

function reachable(g: VizGraph, s: string): Set<string> {
  const seen = new Set([s]);
  const q = [s];
  for (let i = 0; i < q.length; i++) {
    for (const [a, b] of g.edges) {
      if (a !== q[i] || seen.has(b)) continue;
      seen.add(b);
      q.push(b);
    }
  }
  return seen;
}

/** A negative cycle reachable from s: some reachable node has a negative-weight walk back to itself. */
const negCycleFrom = (g: VizGraph, s: string) => {
  const d = floyd(g);
  return [...reachable(g, s)].some((x) => d.get(x)!.get(x)! < 0);
};

/** Rounds made: a separate simulation of the round structure. */
function roundsMade(g: VizGraph, s: string): number {
  const dist = new Map<string, number>([[s, 0]]);
  let r = 0;
  while (r < g.nodes.length - 1) {
    r++;
    let changed = false;
    for (const e of g.edges) {
      const du = dist.get(e[0]);
      if (du !== undefined && du + w(e) < (dist.get(e[1]) ?? Infinity)) {
        dist.set(e[1], du + w(e));
        changed = true;
      }
    }
    if (!changed) break;
  }
  return r;
}

export default function test(t: VizTestKit) {
  const texts = [t.sim.input.default, ...t.sim.input.presets.map((p) => p.text), ...t.seeds(200).map((s) => t.sim.input.random(t.rng(s)))];
  let withCycle = 0;
  for (const [i, text] of texts.entries()) {
    const g = (t.init(text) as { graph: VizGraph }).graph;
    const source = i % 3 === 0 ? g.nodes[0].id : t.rng(i).pick(g.nodes).id;
    const where = `Bellman-Ford from ${source} on ${JSON.stringify(text)}`;
    const out = t.run({ graph: g }, "bellman-ford", { source });
    if (negCycleFrom(g, source)) {
      withCycle++;
      const m = /^negative cycle (.+)$/.exec(out.result ?? "");
      t.check(m, `${where}: a reachable negative cycle is reported (${out.result})`);
      const c = m ? m[1].split(" ") : [];
      const edgesOnIt = c.map((x, k) => g.edges.find(([a, b]) => a === x && b === c[(k + 1) % c.length]));
      t.check(c.length >= 2 && edgesOnIt.every(Boolean), `${where}: ${c} is a cycle of real edges`);
      t.check(edgesOnIt.every(Boolean) && edgesOnIt.reduce((sum, e) => sum + w(e!), 0) < 0, `${where}: the cycle ${c} has a negative total`);
      t.check(reachable(g, source).has(c[0]), `${where}: the cycle is reachable`);
    } else {
      const d = floyd(g).get(source)!;
      t.equal(out.result, ids(g).map((v) => `${v}=${d.get(v) === Infinity ? "∞" : d.get(v)}`).join(" "), `${where}: distances`);
      const rounds = out.frames.filter((f) => f.line === 2).length;
      t.equal(rounds, g.nodes.length === 1 ? 0 : roundsMade(g, source), `${where}: rounds made`);
      t.check(rounds <= g.nodes.length - 1, `${where}: at most V - 1 rounds`);
      const badges = out.frames[out.frames.length - 1].graph?.badges ?? {};
      for (const v of ids(g)) t.equal(badges[v], `d=${d.get(v) === Infinity ? "∞" : d.get(v)}`, `${where}: ${v}'s final tag`);
    }
    // distances only fall, and each round visits the edges in list order
    const seen = new Map<string, number>();
    let k = -1;
    for (const f of out.frames) {
      for (const [v, b] of Object.entries(f.graph?.badges ?? {})) {
        const x = b === "d=∞" ? Infinity : Number(b.slice(2));
        t.check(x <= (seen.get(v) ?? Infinity), `${where}: ${v}'s distance went up (${b})`);
        seen.set(v, x);
      }
      if (f.line === 2) k = -1;
      if (f.line === 4) {
        const at = (f.roles?.compare ?? f.roles?.swap ?? [])[0];
        t.equal(at, k + 1, `${where}: edges in list order`);
        k = at as number;
      }
    }
  }
  t.check(withCycle >= 10 && withCycle <= texts.length - 50, `random inputs mix negative cycles and none (${withCycle} of ${texts.length})`);

  // fixed: the bad and good chain orders
  const chain = (label: string) => t.run(t.init(t.sim.input.presets.find((p) => p.label === label)!.text), "bellman-ford", { source: "A" }).frames.filter((f) => f.line === 2).length;
  t.equal(chain("Bad order (slow)"), 4, "the reversed chain needs all V - 1 = 4 rounds");
  t.equal(chain("Good order (fast)"), 2, "the forward chain stops after round 2");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("distance", d, 40)) {
      const { graph, target } = q.data as { graph: string; target: string };
      const g = (t.init(graph) as { graph: VizGraph }).graph;
      t.check(!negCycleFrom(g, "A"), "distance question has no negative cycle");
      t.equal(q.answer, floyd(g).get("A")!.get(target), `distance A→${target}`);
    }
    for (const q of t.questions("rounds", d, 40)) {
      const g = (t.init((q.data as { graph: string }).graph) as { graph: VizGraph }).graph;
      t.equal(q.answer, roundsMade(g, "A"), "rounds");
    }
    let yes = 0;
    for (const q of t.questions("negative-cycle", d, 40)) {
      const g = (t.init((q.data as { graph: string }).graph) as { graph: VizGraph }).graph;
      const has = negCycleFrom(g, "A");
      if (has) yes++;
      t.equal(q.answer, has ? 0 : 1, "negative-cycle");
    }
    t.check(yes >= 8 && yes <= 32, `negative-cycle answers are mixed at difficulty ${d} (${yes} yes of 40)`);
  }
}
