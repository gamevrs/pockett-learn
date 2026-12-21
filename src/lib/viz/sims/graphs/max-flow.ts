import type { Roles } from "../../../../learn/widgets/iv/model.ts";
import { formatGraph, graphInput, layoutNodes } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizGraph, type VizInput, type VizQuestion } from "../../types.ts";

/**
 * Maximum flow with Edmonds-Karp: repeat a BFS on the residual graph from the source; each time it reaches the sink,
 * push the path's bottleneck along it (forward edges gain flow, edges used backwards give flow back). When the BFS
 * can't reach the sink, the nodes it did reach are one side of a minimum cut, whose capacity equals the flow.
 * Edges are labelled flow/capacity. BFS tries targets alphabetically, a forward edge before a backward one.
 */

type State = { graph: VizGraph };

const MAX_NODES = 8;

const CODE = [
  "flow = 0 on every edge",
  "repeat: BFS from s in the residual graph",
  "  residual of u→v: capacity − flow; v→u gets the flow",
  "  if t was not reached: stop",
  "  b = smallest residual along the path s ⇝ t",
  "  push b: add to forward edges, cancel on back edges",
  "min cut: the edges from nodes s reaches to the rest",
];

const ids = (g: VizGraph) => g.nodes.map((n) => n.id).sort();

/** A residual arc: edge e used forwards (u→v) or backwards (v→u). */
interface Arc {
  from: string;
  to: string;
  e: number;
  back: boolean;
}

function residualArcs(g: VizGraph, flow: number[], u: string): (Arc & { left: number })[] {
  const out: (Arc & { left: number })[] = [];
  g.edges.forEach(([a, b, c], e) => {
    if (a === u && (c ?? 1) - flow[e] > 0) out.push({ from: a, to: b, e, back: false, left: (c ?? 1) - flow[e] });
    if (b === u && flow[e] > 0) out.push({ from: b, to: a, e, back: true, left: flow[e] });
  });
  return out.sort((p, q) => (p.to < q.to ? -1 : p.to > q.to ? 1 : Number(p.back) - Number(q.back)));
}

/** One BFS on the residual graph: the dequeue order, the arc that first reached each node, and the path to t if any. */
function residualBfs(g: VizGraph, flow: number[], s: string, t: string) {
  const via = new Map<string, Arc & { left: number }>();
  const seen = new Set([s]);
  const queue = [s];
  const order: string[] = [];
  const steps: { u: string; found: (Arc & { left: number })[] }[] = [];
  while (queue.length && !seen.has(t)) {
    const u = queue.shift()!;
    order.push(u);
    const found: (Arc & { left: number })[] = [];
    for (const arc of residualArcs(g, flow, u)) {
      if (seen.has(arc.to)) continue;
      seen.add(arc.to);
      via.set(arc.to, arc);
      queue.push(arc.to);
      found.push(arc);
    }
    steps.push({ u, found });
  }
  if (!seen.has(t)) return { path: null, seen, steps, queue };
  const path: (Arc & { left: number })[] = [];
  for (let v = t; v !== s; v = via.get(v)!.from) path.unshift(via.get(v)!);
  return { path, seen, steps, queue };
}

/** Edmonds-Karp without frames: every augmenting path with its bottleneck, the final flow per edge, the value and the min cut. */
export function edmondsKarp(g: VizGraph, s: string, t: string) {
  const flow = g.edges.map(() => 0);
  const rounds: { nodes: string[]; bottleneck: number }[] = [];
  for (;;) {
    const { path, seen } = residualBfs(g, flow, s, t);
    if (!path) {
      const side = [...seen].sort();
      const cut = g.edges.map((e, i) => [e, i] as const).filter(([[a, b]]) => seen.has(a) && !seen.has(b)).map(([, i]) => i);
      const value = rounds.reduce((sum, r) => sum + r.bottleneck, 0);
      return { flow, rounds, value, side, cut };
    }
    const b = Math.min(...path.map((a) => a.left));
    for (const a of path) flow[a.e] += a.back ? -b : b;
    rounds.push({ nodes: [s, ...path.map((a) => a.to)], bottleneck: b });
  }
}

/**
 * Edge labels read flow/capacity. The iv-trace edge type says number, but the renderer prints whatever value it gets,
 * so a "2/5" string draws as the label. (Reported to the lead: the weight slot could be typed number | string.)
 */
const label = (f: number, c: number) => `${f}/${c}` as unknown as number;

const pathText = (nodes: string[]) => nodes.join(" → ");

function flowFrames(g: VizGraph, s: string, t: string): { frames: VizFrame[]; value: number; side: string[]; cutCap: number } {
  const flow = g.edges.map(() => 0);
  const frames: VizFrame[] = [];
  let value = 0;
  let round = 0;
  const edges = () => g.edges.map(([a, b, c], i) => [a, b, label(flow[i], c ?? 1)] as [string, string, number]);
  const snap = (note: string, line: number, marks: { active?: string[]; done?: string[]; roles?: Roles<string>; lit?: [string, string][]; queue?: string[] } = {}): VizFrame => ({
    graph: { nodes: g.nodes, edges: edges(), directed: true, active: marks.active ?? [], done: marks.done ?? [], roles: marks.roles ?? { pivot: [s], found: [t] }, activeEdges: marks.lit ?? [] },
    stacks: [{ label: "Queue", kind: "queue", items: marks.queue ?? [] }],
    vars: { round, flow: value },
    line,
    note,
  });
  frames.push(snap(`Every edge starts empty: 0 of its capacity is used. Look for a path from ${s} to ${t} that still has room.`, 1));
  for (;;) {
    round++;
    const { path, seen, steps } = residualBfs(g, flow, s, t);
    frames.push(snap(`Round ${round}: BFS from ${s}. An edge can be used forwards if it has room left, or backwards if it carries flow to give back.`, 2, { roles: { pivot: [s], found: [t] }, queue: [s] }));
    const reached = new Set([s]);
    const done: string[] = [];
    const waiting = [s];
    for (const step of steps) {
      waiting.shift();
      for (const a of step.found) {
        reached.add(a.to);
        waiting.push(a.to);
      }
      const what = step.found.map((a) => (a.back ? `${a.to} (backwards on ${a.to}→${step.u}, ${a.left} to give back)` : `${a.to} (${a.left} left)`));
      frames.push(
        snap(what.length ? `From ${step.u}, the residual graph reaches ${what.join(", ")}.` : `From ${step.u} every edge is full or leads to a node already reached.`, 3, {
          active: [step.u],
          done: done.slice(),
          roles: { compare: step.found.map((a) => a.to), pivot: waiting.filter((v) => !step.found.some((a) => a.to === v)) },
          lit: step.found.map((a) => (a.back ? [a.to, a.from] : [a.from, a.to]) as [string, string]),
          queue: waiting.slice(),
        }),
      );
      done.push(step.u);
    }
    if (!path) {
      const side = [...seen].sort();
      const cut = g.edges.filter(([a, b]) => seen.has(a) && !seen.has(b));
      const cutCap = cut.reduce((sum, [, , c]) => sum + (c ?? 1), 0);
      frames.push(snap(`${t} was not reached: no augmenting path is left, so the flow of ${value} is the maximum.`, 4, { done: side, roles: { pivot: side, removed: [t] } }));
      frames.push(
        snap(
          cut.length
            ? `Min cut: ${side.length === 1 ? `only ${s} is` : `{${side.join(" ")}} are`} on the source side. Every edge leaving it is full: ${cut.map(([a, b, c]) => `${a}→${b} (${c})`).join(" + ")} = ${cutCap}, the same as the flow.`
            : `Min cut: nothing leaves ${s}'s side {${side.join(" ")}}, so the cut has capacity 0 and no flow can get to ${t}.`,
          7,
          { roles: { pivot: side }, lit: cut.map(([a, b]) => [a, b] as [string, string]) },
        ),
      );
      return { frames, value, side, cutCap };
    }
    const b = Math.min(...path.map((a) => a.left));
    const nodes = [s, ...path.map((a) => a.to)];
    const lit = path.map((a) => (a.back ? [a.to, a.from] : [a.from, a.to]) as [string, string]);
    const tight = path.filter((a) => a.left === b).map((a) => (a.back ? `${a.from}→${a.to} (backwards)` : `${a.from}→${a.to}`));
    frames.push(snap(`${t} reached. Shortest augmenting path: ${pathText(nodes)}. Its bottleneck is ${b}, set by ${tight.join(" and ")}.`, 5, { roles: { swap: nodes }, lit }));
    for (const a of path) flow[a.e] += a.back ? -b : b;
    value += b;
    const backs = path.filter((a) => a.back).map((a) => `${a.to}→${a.from}`);
    frames.push(snap(`Push ${b} along the path${backs.length ? `; on ${backs.join(", ")} that cancels flow sent earlier, rerouting it` : ""}. Total flow: ${value}.`, 6, { roles: { swap: nodes }, lit }));
  }
}

// ── input ──

/** A small network from S to T: two columns of middle nodes, edges mostly left to right, now and then one going back. */
function randomNetwork(rng: Rng, mid: number): VizGraph {
  const middle = Array.from({ length: mid }, (_, i) => String.fromCharCode(65 + i));
  const left = middle.slice(0, Math.ceil(mid / 2));
  const right = middle.slice(Math.ceil(mid / 2));
  const place = new Map<string, { x: number; y: number }>([["S", { x: 6, y: 50 }], ["T", { x: 94, y: 50 }]]);
  left.forEach((v, i) => place.set(v, { x: 35, y: Math.round(((i + 1) * 100) / (left.length + 1)) }));
  right.forEach((v, i) => place.set(v, { x: 65, y: Math.round(((i + 1) * 100) / (right.length + 1)) }));
  const edges: [string, string, number][] = [];
  const has = new Set<string>();
  const add = (a: string, b: string) => {
    if (a === b || has.has(`${a}>${b}`) || has.has(`${b}>${a}`)) return;
    has.add(`${a}>${b}`);
    edges.push([a, b, rng.int(1, 9)]);
  };
  for (const v of left) add("S", v);
  for (const v of right) add(v, "T");
  for (const a of left) for (const b of right) if (rng.chance(0.6)) add(a, b);
  for (const v of left) if (!edges.some(([a]) => a === v)) add(v, right.length ? rng.pick(right) : "T");
  for (const v of right) if (!edges.some(([, b]) => b === v)) add(rng.pick(left), v);
  if (left.length > 1 && rng.chance(0.5)) add(left[0], left[1]);
  if (right.length > 1 && rng.chance(0.5)) add(right[1], right[0]);
  if (rng.chance(0.4) && right.length) add("S", rng.pick(right));
  if (rng.chance(0.4)) add(rng.pick(left), "T");
  const order = ["S", ...middle, "T"];
  return { nodes: layoutNodes(order, place), edges, directed: true, weighted: true };
}

const base = graphInput({
  directed: true,
  weighted: true,
  maxNodes: MAX_NODES,
  weights: [1, 20],
  default: "S>A:7, S>B:5, A>B:3, A>C:4, B>D:6, C>T:6, D>C:2, D>T:4\nS@6/50, A@35/20, B@35/80, C@65/20, D@65/80, T@94/50",
  presets: [
    { label: "Two lanes and a link", text: "S>A:7, S>B:5, A>B:3, A>C:4, B>D:6, C>T:6, D>C:2, D>T:4\nS@6/50, A@35/20, B@35/80, C@65/20, D@65/80, T@94/50" },
    { label: "Needs a backward step", text: "S>A:3, S>C:2, A>B:3, A>D:2, C>B:2, B>T:3, D>T:3\nS@6/50, A@35/20, C@35/80, B@62/58, D@68/15, T@94/50" },
    { label: "One pipe", text: "S>T:5\nS@10/50, T@90/50" },
    { label: "Sink cut off", text: "S>A:4, A>B:3, C>T:5\nS@8/50, A@35/25, B@62/25, C@62/80, T@92/50" },
    { label: "Wide bottleneck", text: "S>A:9, S>B:9, S>C:9, A>D:9, B>D:9, C>D:9, D>T:4\nS@6/50, A@35/15, B@35/50, C@35/85, D@65/50, T@94/50" },
  ],
});

const input: VizInput<VizGraph> = { ...base, help: `${base.help} Name the source S and the sink T to have them picked for you.`, random: (rng) => formatGraph(randomNetwork(rng, rng.int(2, 5))) };

const nodeOptions = (s: State) => ids(s.graph).map((id) => ({ value: id, label: id }));
const defaultSource = (s: State) => (ids(s.graph).includes("S") ? "S" : (ids(s.graph)[0] ?? ""));
const defaultSink = (s: State) => {
  const all = ids(s.graph);
  if (all.includes("T") && defaultSource(s) !== "T") return "T";
  return all.filter((v) => v !== defaultSource(s)).at(-1) ?? all[0] ?? "";
};

const graphFrame = (g: VizGraph, note: string, flow?: number[]): VizFrame => ({
  graph: { nodes: g.nodes, edges: flow ? g.edges.map(([a, b, c], i) => [a, b, label(flow[i], c ?? 1)] as [string, string, number]) : g.edges, directed: true, roles: { pivot: ["S"], found: ["T"] } },
  note,
});

/** A practice network with a positive flow and at least `rounds` augmenting paths. */
function practiceNetwork(rng: Rng, mid: number, rounds: number): VizGraph {
  let g = randomNetwork(rng, mid);
  for (let tries = 0; tries < 40 && edmondsKarp(g, "S", "T").rounds.length < rounds; tries++) g = randomNetwork(rng, mid);
  return g;
}

export default defineSim<State, VizGraph>({
  slug: "max-flow",
  title: "Max flow (Edmonds-Karp)",
  category: "graphs",
  summary: "Push flow along shortest augmenting paths until none is left, then read off the minimum cut.",
  intro:
    "Each edge is a pipe labelled `flow/capacity`. The **residual graph** says what can still change: an edge with room can take more, and an edge carrying flow can give some back, which is how a bad early choice gets rerouted.\n\nEach round a BFS finds the shortest path from source to sink in the residual graph and pushes its bottleneck along it. When the sink can't be reached, the nodes the BFS did reach are one side of a **minimum cut**: every edge leaving them is full, and their capacities add up to the max flow.",
  kind: "algorithm",
  keywords: ["maximum flow", "min cut", "ford fulkerson", "edmonds karp", "residual graph", "augmenting path", "network flow"],
  complexity: [
    { label: "Time", value: "O(V · E²)", note: "At most O(V · E) augmenting paths, each found by an O(E) BFS." },
    { label: "Space", value: "O(V + E)", note: "The flow on every edge and the BFS bookkeeping." },
    { label: "Max-flow min-cut", value: "Flow = cut", note: "The largest flow equals the smallest total capacity of edges whose removal separates s from t." },
  ],
  input,
  init: (graph) => ({ graph }),
  view: (s) => ({ graph: { nodes: s.graph.nodes, edges: s.graph.edges.map(([a, b, c]) => [a, b, label(0, c ?? 1)] as [string, string, number]), directed: true, roles: { pivot: [defaultSource(s)], found: [defaultSink(s)] } }, note: `${s.graph.nodes.length} nodes, ${s.graph.edges.length} pipes, each labelled flow/capacity. Pick a source and a sink.` }),
  snapshot: (s) => formatGraph(s.graph),
  ops: [
    {
      id: "run",
      label: "Run Edmonds-Karp",
      params: [
        { id: "source", label: "Source", kind: "choice", options: nodeOptions, default: defaultSource },
        { id: "sink", label: "Sink", kind: "choice", options: nodeOptions, default: defaultSink },
      ],
      enabled: (s) => s.graph.nodes.length >= 2,
      run(s, p) {
        const [src, snk] = [String(p.source), String(p.sink)];
        if (src === snk) return { frames: [], state: s, error: "Pick a sink that is not the source." };
        const { frames, value, side, cutCap } = flowFrames(s.graph, src, snk);
        return { frames, state: s, result: `max flow ${value}, min cut ${cutCap} (${side.join(" ")} | rest)` };
      },
    },
  ],
  code: { run: CODE },
  practice: [
    {
      id: "max-flow-value",
      label: "Maximum flow",
      generate(rng, difficulty): VizQuestion {
        const g = practiceNetwork(rng, difficulty === 1 ? 2 : difficulty === 2 ? 3 : 4, difficulty === 1 ? 1 : 2);
        const { value, side, cut } = edmondsKarp(g, "S", "T");
        return {
          kind: "number",
          prompt: "What is the **maximum flow** from S to T? Labels are capacities.",
          answer: value,
          explanation: `Push flow until no path has room left: ${value} in total. A cut proves it can't be more: ${cut.map((i) => `${g.edges[i][0]}→${g.edges[i][1]} (${g.edges[i][2]})`).join(" + ")} = ${value} separate {${side.join(" ")}} from T.`,
          frame: graphFrame(g, "Capacities on the edges."),
          data: { graph: formatGraph(g) },
        };
      },
    },
    {
      id: "bottleneck",
      label: "How much a path pushes",
      generate(rng, difficulty): VizQuestion {
        const want = difficulty;
        const g = practiceNetwork(rng, difficulty === 1 ? 2 : 4, want);
        const { rounds } = edmondsKarp(g, "S", "T");
        const k = Math.min(want, rounds.length) - 1;
        const flow = g.edges.map(() => 0);
        // replay the rounds before k to draw the flow so far
        for (let r = 0; r < k; r++) {
          const { path } = residualBfs(g, flow, "S", "T");
          const b = Math.min(...path!.map((a) => a.left));
          for (const a of path!) flow[a.e] += a.back ? -b : b;
        }
        const before = rounds.slice(0, k).map((r) => `${pathText(r.nodes)} (${r.bottleneck})`);
        const { path } = residualBfs(g, flow, "S", "T");
        const parts = path!.map((a) => (a.back ? `${a.to}→${a.from} used backwards: ${a.left}` : `${a.from}→${a.to}: ${a.left}`));
        return {
          kind: "number",
          prompt: `${k ? `The flow so far came from ${before.join(", then ")}. ` : ""}Edmonds-Karp's next path is **${pathText(rounds[k].nodes)}**. How much flow can it push?`,
          answer: rounds[k].bottleneck,
          explanation: `A path pushes its smallest residual capacity. Room left on each step: ${parts.join(", ")}. The smallest is ${rounds[k].bottleneck}.`,
          frame: graphFrame(g, k ? `Labels are flow/capacity after ${k} round${k === 1 ? "" : "s"}.` : "Labels are flow/capacity: nothing flows yet.", flow),
          data: { graph: formatGraph(g), round: k + 1 },
        };
      },
    },
    {
      id: "min-cut",
      label: "Source side of the min cut",
      generate(rng, difficulty): VizQuestion {
        const g = practiceNetwork(rng, difficulty === 1 ? 2 : difficulty === 2 ? 3 : 5, difficulty);
        const { side, value, cut } = edmondsKarp(g, "S", "T");
        return {
          kind: "text",
          prompt: "After the maximum flow is pushed, which nodes can S still reach in the residual graph? Type them in alphabetical order separated by spaces (S included).",
          answer: [side.join(" ")],
          explanation: `Those nodes, ${side.join(", ")}, are the source side of a minimum cut: every edge leaving them is full (${cut.map((i) => `${g.edges[i][0]}→${g.edges[i][1]}`).join(", ")}), with total capacity ${value}, equal to the max flow.`,
          frame: graphFrame(g, "Capacities on the edges."),
          data: { graph: formatGraph(g) },
        };
      },
    },
  ],
});
