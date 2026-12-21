import { formatGraph, graphInput, layoutNodes } from "../../input.ts";
import { defineSim, type Parsed, type Rng, type VizFrame, type VizGraph, type VizInput, type VizQuestion } from "../../types.ts";

/**
 * Bellman-Ford single-source shortest paths on a directed graph that may have negative weights. Each round relaxes
 * every edge once, in the order listed; after round k every shortest path of at most k edges is right, so V - 1 rounds
 * are enough. A round that changes nothing stops the run early. If all V - 1 rounds changed something, one more pass
 * looks for an edge that can still improve: that means a negative cycle, and the sim traces it with the prev links.
 */

type State = { graph: VizGraph };
type Edge = [string, string, number];

const CODE = [
  "dist[s] = 0; every other dist = ∞",
  "repeat up to V - 1 rounds:",
  "  for each edge u -> v with weight w, in list order:",
  "    if dist[u] + w < dist[v]: dist[v] = dist[u] + w",
  "  if nothing changed this round: stop early",
  "for each edge u -> v with weight w:",
  "  if dist[u] + w < dist[v]: there is a negative cycle",
];

const MAX_EDGES = 18;
const edgesOf = (g: VizGraph): Edge[] => g.edges.map(([a, b, w]) => [a, b, w ?? 1]);
const fmtD = (d: number | undefined) => (d === undefined ? "∞" : String(d));
const label = ([a, b, w]: Edge) => `${a}>${b}:${w}`;

/** Bellman-Ford without frames. `cycle` is a negative cycle in edge order, when one is reachable from the source. */
export function bellmanPlain(g: VizGraph, source: string) {
  const edges = edgesOf(g);
  const dist: Record<string, number> = { [source]: 0 };
  const prev: Record<string, string> = {};
  const relax = ([u, v, w]: Edge) => {
    if (dist[u] === undefined || (dist[v] !== undefined && dist[u] + w >= dist[v])) return false;
    dist[v] = dist[u] + w;
    prev[v] = u;
    return true;
  };
  let rounds = 0;
  let early = false;
  const afterRound: Record<string, number>[] = [];
  for (let r = 1; r <= g.nodes.length - 1; r++) {
    rounds = r;
    let changed = false;
    for (const e of edges) if (relax(e)) changed = true;
    afterRound.push({ ...dist });
    if (!changed) {
      early = true;
      break;
    }
  }
  let cycle: string[] | null = null;
  if (!early) {
    const bad = edges.find(relax);
    if (bad) cycle = traceCycle(prev, bad[1], g.nodes.length);
  }
  return { dist, prev, rounds, early, cycle, afterRound };
}

/** Walk prev links V times from v to land on the cycle, then collect it and return it in edge order. */
function traceCycle(prev: Record<string, string>, v: string, n: number): string[] {
  let x = v;
  for (let i = 0; i < n && prev[x] !== undefined; i++) x = prev[x];
  const cyc = [x];
  for (let y = prev[x], k = 0; y !== undefined && y !== x && k < n; y = prev[y], k++) cyc.push(y);
  return cyc.reverse();
}

function bfFrames(g: VizGraph, source: string): VizFrame[] {
  const edges = edgesOf(g);
  const n = g.nodes.length;
  const dist: Record<string, number> = { [source]: 0 };
  const prev: Record<string, string> = {};
  const frames: VizFrame[] = [];
  let round = 0;
  let changes = 0;
  const snap = (note: string, line: number | undefined, extra: { at?: number; hit?: boolean; cycle?: string[] } = {}): VizFrame => {
    const e = extra.at === undefined ? null : edges[extra.at];
    const loop = extra.cycle ?? [];
    const tree = Object.entries(prev).map(([v, p]) => [p, v] as [string, string]);
    const frame: VizFrame = {
      graph: {
        nodes: g.nodes,
        edges: g.edges,
        directed: true,
        active: e && !loop.length ? [e[0]] : [],
        activeEdges: loop.length ? loop.map((x, i) => [x, loop[(i + 1) % loop.length]] as [string, string]) : e ? [[e[0], e[1]]] : tree,
        roles: { removed: loop, swap: e && extra.hit ? [e[1]] : [], compare: e && !extra.hit ? [e[1]] : [], pivot: [source] },
        badges: Object.fromEntries(g.nodes.map((x) => [x.id, `d=${fmtD(dist[x.id])}`])),
      },
      vars: { round, "changed this round": changes },
      line,
      note,
    };
    if (edges.length) {
      frame.array = edges.map(label);
      frame.roles = extra.at === undefined ? {} : extra.hit ? { swap: [extra.at] } : { compare: [extra.at] };
    }
    return frame;
  };
  if (n === 1) {
    frames.push(snap(`${source} is the only node: it is 0 from itself, and there are no edges to relax.`, 1));
    return frames;
  }
  frames.push(snap(`${source} starts at 0 and every other node at ∞. Each round relaxes all ${edges.length} edge${edges.length === 1 ? "" : "s"} in the listed order.`, 1));
  let early = false;
  for (round = 1; round <= n - 1; round++) {
    changes = 0;
    frames.push(snap(`Round ${round}: after it, every shortest path that uses at most ${round} edge${round === 1 ? "" : "s"} is right.`, 2));
    for (const [i, [u, v, w]] of edges.entries()) {
      if (dist[u] === undefined) {
        frames.push(snap(`${u} is still ∞, so ${u}>${v} can't lead anywhere yet.`, 4, { at: i }));
      } else if (dist[v] === undefined || dist[u] + w < dist[v]) {
        const was = fmtD(dist[v]);
        dist[v] = dist[u] + w;
        prev[v] = u;
        changes++;
        frames.push(snap(`${dist[u]} + (${w}) = ${dist[v]} beats ${v}'s ${was}: lower it to ${dist[v]}, reached from ${u}.`, 4, { at: i, hit: true }));
      } else {
        frames.push(snap(`${dist[u]} + (${w}) = ${dist[u] + w} is not less than ${v}'s ${dist[v]}: no change.`, 4, { at: i }));
      }
    }
    if (changes === 0) {
      early = true;
      frames.push(snap(`Round ${round} changed nothing, so no later round can either: stop early. The distances are final.`, 5));
      break;
    }
  }
  round = Math.min(round, Math.max(n - 1, 0));
  if (early) return frames;
  frames.push(snap(`All ${n - 1} round${n - 1 === 1 ? "" : "s"} done. One more pass: if an edge can still improve, a negative cycle is reachable.`, 6));
  for (const [i, [u, v, w]] of edges.entries()) {
    if (dist[u] !== undefined && (dist[v] === undefined || dist[u] + w < dist[v])) {
      dist[v] = dist[u] + w;
      prev[v] = u;
      const cyc = traceCycle(prev, v, n);
      const total = cyc.reduce((sum, x, k) => sum + edges.find(([a, b]) => a === x && b === cyc[(k + 1) % cyc.length])![2], 0);
      frames.push(snap(`${u}>${v} still lowers ${v}. The prev links lead back to the cycle ${[...cyc, cyc[0]].join(" → ")}, total ${total}: each lap makes paths cheaper.`, 7, { at: i, hit: true, cycle: cyc }));
      frames.push(snap(`Negative cycle: shortest distances to nodes it reaches are not defined (they fall forever).`, undefined, { cycle: cyc }));
      return frames;
    }
  }
  frames.push(snap(`No edge can improve, so there is no negative cycle: the distances after ${n - 1} rounds are final.`, 7));
  return frames;
}

// ── input ──

const PRESETS = [
  { label: "Negative edge", text: "A>B:4, A>C:5, C>B:-3, B>D:2, C>D:6, D>E:1\nA@10/50, B@45/15, C@45/85, D@70/50, E@92/50" },
  { label: "Bad order (slow)", text: "D>E:1, C>D:1, B>C:1, A>B:1\nA@10/50, B@30/50, C@50/50, D@70/50, E@90/50" },
  { label: "Good order (fast)", text: "A>B:1, B>C:1, C>D:1, D>E:1\nA@10/50, B@30/50, C@50/50, D@70/50, E@90/50" },
  { label: "Negative cycle", text: "A>B:2, B>C:1, C>D:-4, D>B:2, D>E:3\nA@10/50, B@38/20, C@65/20, D@52/75, E@88/75" },
  { label: "Unreachable part", text: "A>B:3, B>C:-1, D>E:2\nA@15/30, B@45/20, C@40/70, D@70/40, E@88/75" },
  { label: "One node", text: "A" },
];

const base = graphInput({ directed: true, weighted: true, maxNodes: 8, weights: [-9, 9], default: PRESETS[0].text, presets: PRESETS });
const randomBase = graphInput({ directed: true, weighted: true, maxNodes: 8, weights: [-3, 9], randomNodes: [4, 7], default: PRESETS[0].text });

const input: VizInput<VizGraph> = {
  ...base,
  help: `One-way edges like A>B:4 (or A-B:4, read as A to B), one per line or comma. Up to 8 nodes and ${MAX_EDGES} edges, weights -9 to 9. Add A@20/30 to place a node.`,
  random: (rng: Rng) => randomBase.random(rng),
  parse(text: string): Parsed<VizGraph> {
    const p = base.parse(text);
    if (p.ok && p.value.edges.length > MAX_EDGES) return { ok: false, error: `Use at most ${MAX_EDGES} edges (you have ${p.value.edges.length}).` };
    return p;
  },
};

/** A random directed graph for practice, every node reachable from A (a tree out of A plus extra edges). */
function randomDigraph(rng: Rng, n: number, extra: number, neg: [number, number]): VizGraph {
  const ids = Array.from({ length: n }, (_, i) => String.fromCharCode(65 + i));
  const edges: [string, string, number][] = [];
  const has = new Set<string>();
  const add = (a: string, b: string) => {
    if (a === b || has.has(`${a}>${b}`) || has.has(`${b}>${a}`)) return;
    has.add(`${a}>${b}`);
    edges.push([a, b, rng.chance(0.25) ? rng.int(neg[0], neg[1]) : rng.int(1, 9)]);
  };
  for (let i = 1; i < n; i++) add(ids[rng.int(0, i - 1)], ids[i]);
  for (let k = 0; k < extra; k++) add(rng.pick(ids), rng.pick(ids));
  return { nodes: layoutNodes(ids), edges: rng.shuffle(edges), directed: true, weighted: true };
}

const plainFrame = (g: VizGraph, note: string, source: string | null = "A"): VizFrame => ({
  graph: { nodes: g.nodes, edges: g.edges, directed: true, roles: source ? { pivot: [source] } : {} },
  ...(g.edges.length ? { array: edgesOf(g).map(label) } : {}),
  note,
});

export default defineSim<State, VizGraph>({
  slug: "bellman-ford",
  title: "Bellman-Ford",
  category: "graphs",
  summary: "Relax every edge, round after round: shortest paths with negative weights and negative-cycle detection.",
  intro:
    "Bellman-Ford makes rounds over the whole edge list (the row above the graph), relaxing each edge: if going through it is cheaper, the far end's distance drops. After round k, every shortest path with at most k edges is right, so V - 1 rounds always do it, and a quiet round stops it early.\n\nIt copes with negative weights. If an edge can still improve after V - 1 rounds, some cycle has a negative total and distances could fall forever; the sim finds that cycle. The edge order matters for how many rounds it takes: try the two chain presets.",
  kind: "algorithm",
  keywords: ["shortest path", "negative weights", "negative cycle", "relaxation", "single source", "sssp", "arbitrage"],
  complexity: [
    { label: "Time", value: "O(V · E)", note: "Up to V - 1 rounds, each relaxing every edge." },
    { label: "Best case", value: "O(E)", note: "With a lucky edge order, one round settles everything and the next changes nothing." },
    { label: "Space", value: "O(V)", note: "A distance and a prev link per node." },
  ],
  input,
  init: (graph) => ({ graph }),
  view: (s) => plainFrame(s.graph, `${s.graph.nodes.length} node${s.graph.nodes.length === 1 ? "" : "s"}, ${s.graph.edges.length} edge${s.graph.edges.length === 1 ? "" : "s"}${s.graph.edges.length ? ", relaxed in the order listed above" : ""}. Pick a source and press Run.`, null),
  snapshot: (s) => formatGraph(s.graph),
  ops: [
    {
      id: "bellman-ford",
      label: "Run Bellman-Ford",
      params: [{ id: "source", label: "From", kind: "choice", options: (s) => s.graph.nodes.map((n) => ({ value: n.id, label: n.id })), default: (s) => s.graph.nodes[0]?.id ?? "" }],
      enabled: (s) => s.graph.nodes.length > 0,
      run(s, p) {
        const source = String(p.source);
        const { dist, cycle } = bellmanPlain(s.graph, source);
        return { frames: bfFrames(s.graph, source), state: s, result: cycle ? `negative cycle ${cycle.join(" ")}` : s.graph.nodes.map((n) => `${n.id}=${fmtD(dist[n.id])}`).join(" ") };
      },
    },
  ],
  code: { "bellman-ford": CODE },
  practice: [
    {
      id: "distance",
      label: "Shortest distance",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 4 : difficulty === 2 ? 5 : 6;
        let g = randomDigraph(rng, n, n - 2, [-4, -1]);
        for (let tries = 0; tries < 40 && (bellmanPlain(g, "A").cycle || (difficulty > 1 && !g.edges.some(([, , w]) => (w ?? 1) < 0))); tries++) g = randomDigraph(rng, n, n - 2, [-4, -1]);
        if (bellmanPlain(g, "A").cycle) g = { ...g, edges: g.edges.map(([a, b, w]) => [a, b, Math.abs(w ?? 1)]) };
        const { dist, prev } = bellmanPlain(g, "A");
        const target = rng.pick(g.nodes.map((x) => x.id).filter((v) => v !== "A"));
        const route = [target];
        while (route[0] !== "A") route.unshift(prev[route[0]]);
        return {
          kind: "number",
          prompt: `Negative weights are allowed here. What is the length of the shortest path from **A** to **${target}**?`,
          answer: dist[target],
          explanation: `Relaxing every edge round after round gives ${target} the distance ${dist[target]}, along ${route.join(" → ")}. Negative edges can make a path with more edges the cheaper one, which is why Bellman-Ford keeps relaxing.`,
          frame: plainFrame(g, "From A."),
          data: { graph: formatGraph(g), target },
        };
      },
    },
    {
      id: "rounds",
      label: "Rounds until it stops",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 4 : difficulty === 2 ? 5 : 6;
        // positive weights only ([1, 3] for the "negative" ones), so there is never a negative cycle
        let g = randomDigraph(rng, n, difficulty === 1 ? 1 : 2, [1, 3]);
        // prefer an edge order that needs more than one round
        for (let tries = 0; tries < 20 && bellmanPlain(g, "A").rounds < 3; tries++) g = randomDigraph(rng, n, difficulty === 1 ? 1 : 2, [1, 3]);
        const { rounds, early } = bellmanPlain(g, "A");
        const changing = early ? rounds - 1 : rounds;
        return {
          kind: "number",
          prompt: `Bellman-Ford from **A** relaxes the edges in the order shown above the graph. It stops after a round that changes nothing, and never makes more than V - 1 = ${n - 1} rounds. How many rounds does it make?`,
          answer: rounds,
          explanation: early
            ? `Rounds 1 to ${changing} each lower some distance; round ${rounds} changes nothing, so it stops there: ${rounds} rounds. An edge listed before the edge that feeds it has to wait a round.`
            : `Every one of the ${rounds} rounds lowers some distance, and V - 1 = ${n - 1} is the limit, so it makes ${rounds} rounds.`,
          frame: plainFrame(g, "Edges are relaxed in the order listed above."),
          data: { graph: formatGraph(g) },
        };
      },
    },
    {
      id: "negative-cycle",
      label: "Negative cycle?",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 4 : difficulty === 2 ? 5 : 6;
        const wantCycle = rng.chance(0.5);
        let g = randomDigraph(rng, n, n - 1, [-6, -1]);
        for (let tries = 0; tries < 60 && Boolean(bellmanPlain(g, "A").cycle) !== wantCycle; tries++) g = randomDigraph(rng, n, n - 1, difficulty === 3 ? [-5, -1] : [-6, -1]);
        const { cycle } = bellmanPlain(g, "A");
        const w = (a: string, b: string) => edgesOf(g).find(([x, y]) => x === a && y === b)![2];
        const total = cycle ? cycle.reduce((s, x, k) => s + w(x, cycle[(k + 1) % cycle.length]), 0) : 0;
        return {
          kind: "choice",
          prompt: "Is a negative cycle reachable from **A**? (A cycle whose weights add up to less than 0.)",
          options: ["Yes", "No"],
          answer: cycle ? 0 : 1,
          explanation: cycle
            ? `Yes: ${[...cycle, cycle[0]].join(" → ")} adds up to ${total}. After V - 1 rounds an edge on it can still lower a distance, which is how Bellman-Ford spots it.`
            : "No: after the rounds, no edge can lower any distance, so every cycle reachable from A has a total of 0 or more (or there is none).",
          frame: plainFrame(g, "Check each loop's total weight."),
          data: { graph: formatGraph(g) },
        };
      },
    },
  ],
});
