import type { VizFrame, VizGraph } from "../../types.ts";
import type { VizTestKit } from "../../testkit.ts";

/**
 * Euler paths: whenever the sim finds one it uses every edge exactly once (and a circuit closes), its verdict matches
 * a brute-force search for a trail through all edges on small graphs, the used-edge count only grows by one per push,
 * and every practice answer is checked with separate code.
 */

const key = (a: string, b: string) => [a, b].sort().join("-");

/** Does `walk` use every edge of g exactly once, along real edges? */
function coversOnce(g: VizGraph, walk: string[]): boolean {
  if (walk.length !== g.edges.length + 1) return false;
  const left = new Set(g.edges.map(([a, b]) => key(a, b)));
  for (let i = 1; i < walk.length; i++) {
    const k = key(walk[i - 1], walk[i]);
    if (!left.has(k)) return false;
    left.delete(k);
  }
  return left.size === 0;
}

/** Brute force: every trail that uses all edges (counted), by trying every start and every next edge. */
function bruteTrails(g: VizGraph, limit = 5000): string[] {
  const out: string[] = [];
  const nb = (u: string) => g.edges.flatMap(([a, b]) => (a === u ? [b] : b === u ? [a] : []));
  const used = new Set<string>();
  const go = (walk: string[]) => {
    if (out.length >= limit) return;
    if (used.size === g.edges.length) {
      out.push(walk.join(" "));
      return;
    }
    for (const w of nb(walk[walk.length - 1])) {
      const k = key(walk[walk.length - 1], w);
      if (used.has(k)) continue;
      used.add(k);
      go([...walk, w]);
      used.delete(k);
    }
  };
  for (const n of g.nodes) go([n.id]);
  return out;
}

export default function test(t: VizTestKit) {
  const texts = [t.sim.input.default, ...t.sim.input.presets.map((p) => p.text), ...t.seeds(160).map((s) => t.sim.input.random(t.rng(s)))];
  const kinds = new Set<string>();
  for (const text of texts) {
    const state = t.init(text) as { graph: VizGraph };
    const g = state.graph;
    const out = t.run(state, "run");
    const result = out.result ?? "";
    kinds.add(result.split(":")[0].split(" (")[0]);
    const m = /^(circuit|path): (.+)$/.exec(result);
    if (m) {
      const walk = m[2].split(" ");
      t.check(coversOnce(g, walk), `${result} must use every edge of ${JSON.stringify(text)} exactly once`);
      t.check(m[1] === "circuit" ? walk[0] === walk[walk.length - 1] : walk[0] !== walk[walk.length - 1], `${m[1]} ends: ${m[2]}`);
    }
    if (g.edges.length && g.edges.length <= 10) {
      const trails = bruteTrails(g, 1);
      t.check(Boolean(m) === trails.length > 0, `verdict "${result}" vs brute force (${trails[0] ?? "no trail"}) on ${JSON.stringify(text)}`);
      if (!m) t.check(result.startsWith("no Euler path"), `failure is explained: ${result}`);
    }
    // the walk lights one more used edge per push, and the stack grows or shrinks by one each step
    let lit = -1;
    let depth = -1;
    for (const f of out.frames as VizFrame[]) {
      if (!f.stacks) continue;
      const now = f.graph?.activeEdges?.length ?? 0;
      const d = f.stacks[0].items.length;
      if (lit >= 0 && f.line === 8) t.check(now === lit + 1 && d === depth + 1, "a push uses exactly one new edge");
      if (lit >= 0 && f.line === 9) t.check(now === lit && d === depth - 1, "a pop uses no edge");
      lit = now;
      depth = d;
    }
  }
  t.check(["circuit", "path", "no Euler path"].every((k) => kinds.has(k)), `random inputs and presets show every outcome (${[...kinds]})`);
  // fixed cases
  t.equal(t.run(t.init("A-B"), "run").result, "path: A B", "single edge");
  t.equal(t.run(t.init("A-B, B-C, C-A, C-D, D-E, E-C"), "run").result, "circuit: A B C D E C A", "bow tie splices the second loop in");
  t.equal(t.run(t.init(t.sim.input.presets[2].text), "run").result, "no Euler path (4 odd nodes)", "K4");
  t.equal(t.run(t.init(t.sim.input.presets[3].text), "run").result, "no Euler path (edges not connected)", "two pieces");
  t.equal(t.run(t.init("A"), "run").result, "no edges", "a lone node");

  const graphOf = (q: { data?: Record<string, unknown> }) => (t.init(String(q.data!.graph)) as { graph: VizGraph }).graph;
  const degreeOf = (g: VizGraph, v: string) => g.edges.filter(([a, b]) => a === v || b === v).length;
  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("which-case", d, 40)) {
      const g = graphOf(q);
      const trails = bruteTrails(g);
      const closed = trails.some((w) => w.split(" ")[0] === w.split(" ").at(-1));
      t.equal(q.answer, closed ? 0 : trails.length ? 1 : 2, "which case");
    }
    for (const q of t.questions("other-end", d, 40)) {
      const g = graphOf(q);
      const from = String(q.data!.from);
      const ends = new Set(bruteTrails(g).filter((w) => w.startsWith(`${from} `)).map((w) => w.split(" ").at(-1)));
      t.equal([...ends], [q.answer], `Euler paths from ${from} all end at ${q.answer}`);
      t.check(degreeOf(g, from) % 2 === 1, "the start is odd");
    }
    for (const q of t.questions("euler-path", d, 40)) {
      const g = graphOf(q);
      const answers = q.answer as string[];
      for (const a of answers) t.check(coversOnce(g, a.split(" ")), `accepted answer ${a} is an Euler path`);
      t.equal(answers.slice().sort(), bruteTrails(g).sort(), "every Euler path is accepted, nothing else");
    }
  }
}
