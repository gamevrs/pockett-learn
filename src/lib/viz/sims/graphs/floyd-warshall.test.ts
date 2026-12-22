import type { VizFrame, VizGraph } from "../../types.ts";
import type { VizTestKit } from "../../testkit.ts";

/**
 * Floyd-Warshall: the final matrix matches Bellman-Ford from every source, the negative diagonal matches the nodes
 * Bellman-Ford finds on a negative closed walk, only the decided cell changes between frames, rebuilt paths are real
 * and as short as Bellman-Ford says, and every practice answer is recomputed here.
 */

const NEG = -Infinity;

/** Bellman-Ford from s: distances, with -Infinity for nodes a negative cycle reachable from s can reach. */
function bellmanFord(g: VizGraph, s: string): Map<string, number> {
  const ids = g.nodes.map((n) => n.id);
  const d = new Map(ids.map((v) => [v, v === s ? 0 : Infinity]));
  const relax = () => {
    let changed = false;
    for (const [a, b, w] of g.edges) {
      const via = d.get(a)! + (w ?? 1);
      if (d.get(a)! !== Infinity && via < d.get(b)!) {
        d.set(b, via);
        changed = true;
      }
    }
    return changed;
  };
  for (let k = 0; k < ids.length - 1; k++) relax();
  // anything that can still improve is hurt by a negative cycle, and so is everything it reaches
  const hurt = new Set<string>();
  for (const [a, b, w] of g.edges) if (d.get(a)! !== Infinity && d.get(a)! + (w ?? 1) < d.get(b)!) hurt.add(b);
  const stack = [...hurt];
  while (stack.length) {
    const u = stack.pop()!;
    for (const [a, b] of g.edges) if (a === u && !hurt.has(b)) {
      hurt.add(b);
      stack.push(b);
    }
  }
  for (const v of hurt) d.set(v, NEG);
  return d;
}

/** Does s lie on a closed walk of negative total? (Bellman-Ford from s reaches s at -Infinity.) */
const onNegativeCycle = (g: VizGraph, s: string) => bellmanFord(g, s).get(s) === NEG;

/** Brute force: is v on a simple cycle (no repeated node) of negative total? Tries every simple path from v. */
function onSimpleNegativeCycle(g: VizGraph, v: string): boolean {
  const go = (u: string, seen: Set<string>, sum: number): boolean =>
    g.edges.some(([a, b, w]) => a === u && ((b === v && sum + (w ?? 1) < 0) || (!seen.has(b) && go(b, new Set([...seen, b]), sum + (w ?? 1)))));
  return go(v, new Set([v]), 0);
}

/** Plain Floyd-Warshall rounds, written separately from the sim. */
function rounds(g: VizGraph): { names: string[]; mats: number[][][] } {
  const names = g.nodes.map((n) => n.id).sort();
  const ix = (v: string) => names.indexOf(v);
  let m = names.map((a) => names.map((b) => (a === b ? 0 : Infinity)));
  for (const [a, b, w] of g.edges) m[ix(a)][ix(b)] = Math.min(m[ix(a)][ix(b)], w ?? 1);
  const mats = [m];
  for (let k = 0; k < names.length; k++) {
    m = m.map((r) => r.slice());
    for (let i = 0; i < names.length; i++) for (let j = 0; j < names.length; j++) if (m[i][k] + m[k][j] < m[i][j]) m[i][j] = m[i][k] + m[k][j];
    mats.push(m);
  }
  return { names, mats };
}

const value = (c: number | string) => (c === "∞" ? Infinity : Number(c));

export default function test(t: VizTestKit) {
  const randoms = t.seeds(160).map((s) => t.sim.input.random(t.rng(s)));
  // the negative-cycle questions' graphs have a negative cycle about two times in three: run the sim on those too
  const cyclic = ([2, 3] as const).flatMap((d) => t.questions("negative-cycle", d, 40).map((q) => String(q.data!.graph)));
  const texts = [t.sim.input.default, ...t.sim.input.presets.map((p) => p.text), ...randoms, ...cyclic];
  let withCycle = 0;
  for (const [n, text] of texts.entries()) {
    const state = t.init(text) as { graph: VizGraph };
    const g = state.graph;
    const names = g.nodes.map((x) => x.id).sort();
    const out = t.run(state, "run");
    const last = out.frames.at(-1)!;
    const grid = last.grid!;
    t.equal(grid[0].slice(1), names, "header row lists the nodes alphabetically");
    const negative = names.filter((v) => onNegativeCycle(g, v));
    if (negative.length) withCycle++;
    for (const [i, a] of names.entries()) {
      const bf = bellmanFord(g, a);
      const diag = value(grid[i + 1][i + 1]);
      // a negative diagonal is a real negative round trip; and some diagonal entry is negative iff any negative cycle exists
      if (diag < 0) t.check(negative.includes(a), `${JSON.stringify(text)}: dist[${a}][${a}] = ${diag}, but Bellman-Ford finds no negative round trip from ${a}`);
      if (negative.length) continue;
      for (const [j, b] of names.entries()) t.check(value(grid[i + 1][j + 1]) === bf.get(b), `${JSON.stringify(text)}: dist[${a}][${b}] = ${grid[i + 1][j + 1]}, Bellman-Ford ${bf.get(b)}`);
    }
    const diagNeg = names.filter((_, i) => value(grid[i + 1][i + 1]) < 0);
    t.check(diagNeg.length > 0 === negative.length > 0, `${JSON.stringify(text)}: negative diagonal at ${diagNeg}, Bellman-Ford negative round trips at ${negative}`);
    t.check(negative.length ? out.result === `negative cycle through ${diagNeg.join(" ")}` : /^\d+ updates$/.test(out.result ?? ""), `result ${out.result}`);

    // only the decided cell changes between frames, and the number of changes is the update count
    let prev: (number | string)[][] | undefined;
    let changes = 0;
    for (const f of out.frames as VizFrame[]) {
      const sum = /costs (-?\d+) \+ (-?\d+) = (-?\d+)/.exec(f.note ?? "");
      if (sum) t.check(Number(sum[1]) + Number(sum[2]) === Number(sum[3]), `${JSON.stringify(text)}: the note's sum is right (${f.note})`);
      const cur = f.grid ?? prev!;
      if (prev) {
        for (let r = 1; r < cur.length; r++) for (let c = 1; c < cur.length; c++) if (cur[r][c] !== prev[r][c]) {
          changes++;
          t.check((f.cells ?? []).some((x) => x.r === r && x.c === c && x.tone === "active") && f.line === 6, `cell ${r},${c} changed without being the decided cell`);
          t.check(value(cur[r][c]) < value(prev[r][c]), `cell ${r},${c} only ever goes down`);
        }
      }
      prev = cur;
    }
    if (!negative.length) t.check(out.result === `${changes} updates`, `${changes} cell changes vs result ${out.result}`);

    // path reconstruction
    const rng = t.rng(500 + n);
    for (let k = 0; k < 3; k++) {
      const [s, e] = [rng.pick(names), rng.pick(names)];
      const p = t.run(state, "path", { from: s, to: e });
      const want = bellmanFord(g, s).get(e)!;
      if (want === Infinity) t.equal(p.result, "no path", `${s}→${e} unreachable`);
      else if (want === NEG) t.equal(p.result, "negative cycle", `${s}→${e} through a negative cycle`);
      else {
        const m = /^(.+) \(length (-?\d+)\)$/.exec(p.result ?? "");
        t.check(m, `path result ${p.result}`);
        if (!m) continue;
        const nodes = m[1].split(" ");
        t.check(nodes[0] === s && nodes.at(-1) === e, `path ${m[1]} runs ${s}→${e}`);
        let sum = 0;
        for (let x = 1; x < nodes.length; x++) {
          const edge = g.edges.find(([a, b]) => a === nodes[x - 1] && b === nodes[x]);
          t.check(edge, `path ${m[1]} uses a real edge ${nodes[x - 1]}>${nodes[x]}`);
          sum += edge?.[2] ?? 0;
        }
        t.check(sum === want && Number(m[2]) === want, `path ${m[1]} sums to ${sum}, Bellman-Ford ${want}`);
      }
    }
  }
  t.check(withCycle >= 30, `only ${withCycle} of ${texts.length} test graphs have a negative cycle`);
  t.check(randoms.filter((x) => x.includes(":-")).length > 40, "random inputs include negative weights");

  // fixed cases
  const one = t.run(t.init("A"), "run");
  t.equal(one.frames.at(-1)!.grid, [["", "A"], ["A", "0"]], "one node: a 1 × 1 matrix with 0");
  const cyc = t.run(t.init(t.sim.input.presets[2].text), "run");
  t.check(cyc.result?.startsWith("negative cycle through A B C"), `negative cycle preset: ${cyc.result}`);

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("distance", d, 40)) {
      const { graph, source, target } = q.data as { graph: string; source: string; target: string };
      const g = (t.init(graph) as { graph: VizGraph }).graph;
      t.check(!g.nodes.some((v) => onNegativeCycle(g, v.id)), "distance questions have no negative cycle");
      t.equal(q.answer, bellmanFord(g, source).get(target), `distance ${source}→${target}`);
    }
    for (const q of t.questions("after-round", d, 40)) {
      const { graph, k, from, to } = q.data as { graph: string; k: string; from: string; to: string };
      const g = (t.init(graph) as { graph: VizGraph }).graph;
      const { names, mats } = rounds(g);
      const [K, i, j] = [names.indexOf(k), names.indexOf(from), names.indexOf(to)];
      t.equal(q.answer, mats[K + 1][i][j], `after round ${k}: dist[${from}][${to}]`);
      t.check(mats[K + 1][i][j] !== mats[K][i][j], "the asked cell changes in that round");
      t.equal(q.frame!.grid!.slice(1).map((r) => r.slice(1).map(value)), mats[K], "the frame shows the matrix before the round");
    }
    for (const q of t.questions("negative-cycle", d, 40)) {
      const g = (t.init((q.data as { graph: string }).graph) as { graph: VizGraph }).graph;
      const neg = g.nodes.map((v) => v.id).sort().filter((v) => onSimpleNegativeCycle(g, v));
      t.equal(q.answer, [neg.length ? neg.join(" ") : "none"], "nodes on a negative cycle");
    }
  }
}
