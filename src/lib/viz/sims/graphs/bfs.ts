import { adjacency, formatGraph, graphInput, layoutNodes } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizGraph, type VizQuestion } from "../../types.ts";

/**
 * Breadth-first search on an undirected graph from a source node. The queue holds the frontier; a node gets its
 * distance (edges from the source) when it is first seen, which is why BFS finds shortest paths in unweighted graphs.
 * Neighbours are tried in alphabetical order so every run (and every practice answer) is deterministic.
 */

type State = { graph: VizGraph };

const CODE = [
  "dist[s] = 0; queue = [s]",
  "while queue is not empty:",
  "  u = take from the front of queue",
  "  for each neighbour v of u:",
  "    if v has no distance yet:",
  "      dist[v] = dist[u] + 1",
  "      add v to the back of queue",
  "done: unreached nodes have no distance",
];

/** BFS without frames: the dequeue order and the distances (also what the practice answers and tests use). */
export function bfsPlain(g: VizGraph, source: string) {
  const adj = adjacency(g);
  const dist: Record<string, number> = { [source]: 0 };
  const order: string[] = [];
  const queue = [source];
  while (queue.length) {
    const u = queue.shift()!;
    order.push(u);
    for (const { to } of adj.get(u) ?? []) {
      if (dist[to] !== undefined) continue;
      dist[to] = dist[u] + 1;
      queue.push(to);
    }
  }
  return { order, dist };
}

function bfsFrames(g: VizGraph, source: string): { frames: VizFrame[]; order: string[]; dist: Record<string, number> } {
  const adj = adjacency(g);
  const dist: Record<string, number> = { [source]: 0 };
  const order: string[] = [];
  const queue = [source];
  const frames: VizFrame[] = [];
  const badges = () => Object.fromEntries(Object.entries(dist).map(([k, d]) => [k, `d=${d}`]));
  const snap = (note: string, line: number, u: string | null, extra: { edge?: [string, string]; look?: string } = {}): VizFrame => ({
    graph: {
      nodes: g.nodes,
      edges: g.edges,
      directed: false,
      active: u ? [u] : [],
      activeEdges: extra.edge ? [extra.edge] : [],
      done: order.filter((n) => n !== u),
      // in the queue: waiting to be processed
      roles: { compare: extra.look ? [extra.look] : [], pivot: queue.filter((n) => n !== extra.look) },
      badges: badges(),
    },
    stacks: [{ label: "Queue", kind: "queue", items: queue.slice() }],
    vars: { u: u ?? "–", visited: order.join(" ") || "–" },
    line,
    note,
  });
  frames.push(snap(`Start at ${source}: its distance is 0 and it is the only node in the queue.`, 1, null));
  while (queue.length) {
    const u = queue.shift()!;
    order.push(u);
    frames.push(snap(`Take ${u} from the front of the queue (distance ${dist[u]}). Nodes leave in the order they were found, so nearer nodes go first.`, 3, u));
    const ns = adj.get(u) ?? [];
    if (!ns.length) frames.push(snap(`${u} has no neighbours.`, 4, u));
    for (const { to } of ns) {
      if (dist[to] !== undefined) {
        frames.push(snap(`${to} already has a distance (${dist[to]}), so skip it: a second path to it can't be shorter.`, 5, u, { edge: [u, to] }));
        continue;
      }
      dist[to] = dist[u] + 1;
      queue.push(to);
      frames.push(snap(`${to} is new: it is ${dist[to]} edge${dist[to] === 1 ? "" : "s"} from ${source}. Add it to the back of the queue.`, 7, u, { edge: [u, to], look: to }));
    }
  }
  const missed = g.nodes.map((n) => n.id).filter((id) => dist[id] === undefined);
  frames.push(snap(missed.length ? `The queue is empty. ${missed.join(", ")} ${missed.length === 1 ? "was" : "were"} never reached: there is no path from ${source}.` : `The queue is empty: every node was reached. Visit order: ${order.join(" ")}.`, 8, null));
  return { frames, order, dist };
}

const nodeOptions = (s: State) => s.graph.nodes.map((n) => ({ value: n.id, label: n.id }));

/** A random connected graph with 5–7 nodes laid out on a circle, as practice questions use. */
function randomGraph(rng: Rng, n: number): VizGraph {
  const ids = Array.from({ length: n }, (_, i) => String.fromCharCode(65 + i));
  const edges: [string, string][] = [];
  const has = new Set<string>();
  const add = (a: string, b: string) => {
    const k = [a, b].sort().join("-");
    if (a === b || has.has(k)) return;
    has.add(k);
    edges.push([a, b]);
  };
  // a shuffled spanning tree keeps it connected without making A the hub every time
  const shuffled = rng.shuffle(ids);
  for (let i = 1; i < n; i++) add(shuffled[rng.int(0, i - 1)], shuffled[i]);
  for (let k = rng.int(1, n - 2); k > 0; k--) add(rng.pick(ids), rng.pick(ids));
  return { nodes: layoutNodes(ids), edges, directed: false, weighted: false };
}

const graphFrame = (g: VizGraph, note: string, source?: string): VizFrame => ({ graph: { nodes: g.nodes, edges: g.edges, directed: false, roles: source ? { pivot: [source] } : {} }, note });

export default defineSim<State, VizGraph>({
  slug: "bfs",
  title: "Breadth-first search",
  category: "graphs",
  summary: "Explore a graph in rings around a source and get every node's distance.",
  intro:
    "BFS visits the source, then everything one edge away, then everything two edges away, and so on. A queue makes that happen: nodes are found in order of distance and leave the queue in the same order.\n\nThe filled node is the one being processed; dark nodes wait in the **queue**, grey nodes are finished, and each node's tag is its distance from the source. Neighbours are tried in alphabetical order.",
  kind: "algorithm",
  keywords: ["breadth first", "shortest path", "unweighted", "queue", "level order"],
  complexity: [
    { label: "Time", value: "O(V + E)", note: "Every node is queued once and every edge is looked at twice (once from each end)." },
    { label: "Space", value: "O(V)", note: "The queue and the distance table." },
    { label: "Shortest paths", value: "Yes, unweighted", note: "With weights, use Dijkstra instead." },
  ],
  input: graphInput({
    directed: false,
    weighted: false,
    maxNodes: 10,
    default: "A-B, A-C, B-D, C-D, C-E, D-F, E-F\nA@15/50, B@38/20, C@38/80, D@62/20, E@62/80, F@85/50",
    presets: [
      { label: "Two routes", text: "A-B, A-C, B-D, C-D, C-E, D-F, E-F\nA@15/50, B@38/20, C@38/80, D@62/20, E@62/80, F@85/50" },
      { label: "Grid 3 × 3", text: "A-B, B-C, D-E, E-F, G-H, H-I, A-D, D-G, B-E, E-H, C-F, F-I\nA@20/15, B@50/15, C@80/15, D@20/50, E@50/50, F@80/50, G@20/85, H@50/85, I@80/85" },
      { label: "Tree", text: "A-B, A-C, B-D, B-E, C-F, C-G\nA@50/12, B@28/48, C@72/48, D@15/88, E@40/88, F@60/88, G@85/88" },
      { label: "Not connected", text: "A-B, B-C, A-C, D-E, F\nA@20/25, B@45/15, C@35/60, D@70/30, E@85/70, F@55/85" },
      { label: "Long cycle", text: "A-B, B-C, C-D, D-E, E-F, F-G, G-A" },
    ],
  }),
  init: (graph) => ({ graph }),
  view: (s) => graphFrame(s.graph, `${s.graph.nodes.length} nodes, ${s.graph.edges.length} edges. Pick a source and press Run BFS.`),
  snapshot: (s) => formatGraph(s.graph),
  ops: [
    {
      id: "bfs",
      label: "Run BFS",
      params: [{ id: "source", label: "From", kind: "choice", options: nodeOptions, default: (s) => s.graph.nodes[0]?.id ?? "" }],
      enabled: (s) => s.graph.nodes.length > 0,
      run(s, p) {
        const { frames, order } = bfsFrames(s.graph, String(p.source));
        return { frames, state: s, result: `visit order ${order.join(" ")}` };
      },
    },
  ],
  code: { bfs: CODE },
  practice: [
    {
      id: "visit-order",
      label: "Visit order",
      generate(rng, difficulty): VizQuestion {
        const g = randomGraph(rng, difficulty === 1 ? 5 : difficulty === 2 ? 6 : 7);
        const source = rng.pick(g.nodes).id;
        const { order } = bfsPlain(g, source);
        const why = `BFS takes nodes out of the queue in the order it found them, trying neighbours alphabetically: ${order.join(" → ")}.`;
        if (difficulty === 3) {
          return { kind: "text", prompt: `Type the order BFS from **${source}** takes the nodes out of the queue, separated by spaces. Neighbours are tried in alphabetical order.`, answer: [order.join(" ")], explanation: why, frame: graphFrame(g, `Source ${source}.`, source), data: { graph: formatGraph(g), source } };
        }
        let options = rng.shuffle(order);
        if (options.every((v, i) => v === order[i])) options = [...options.slice(1), options[0]];
        return { kind: "order", prompt: `Put the nodes in the order BFS from **${source}** takes them out of the queue. Neighbours are tried in alphabetical order.`, options, answer: order, explanation: why, frame: graphFrame(g, `Source ${source}.`, source), data: { graph: formatGraph(g), source } };
      },
    },
    {
      id: "distance",
      label: "Distance to a node",
      generate(rng, difficulty): VizQuestion {
        const g = randomGraph(rng, difficulty === 1 ? 5 : 7);
        const source = rng.pick(g.nodes).id;
        const { dist } = bfsPlain(g, source);
        const far = Math.max(...Object.values(dist));
        const candidates = g.nodes.map((n) => n.id).filter((id) => id !== source && (difficulty === 1 || dist[id] >= Math.min(2, far)));
        const target = rng.pick(candidates);
        return {
          kind: "number",
          prompt: `How many edges are on the shortest path from **${source}** to **${target}**?`,
          answer: dist[target],
          explanation: `BFS reaches ${target} in ring ${dist[target]}: it is first found ${dist[target]} edge${dist[target] === 1 ? "" : "s"} out from ${source}, and the first time BFS finds a node is along a shortest path.`,
          frame: graphFrame(g, `From ${source} to ${target}.`, source),
          data: { graph: formatGraph(g), source, target },
        };
      },
    },
    {
      id: "next-out",
      label: "Next node out of the queue",
      generate(rng, difficulty): VizQuestion {
        const g = randomGraph(rng, difficulty === 1 ? 5 : 7);
        const source = rng.pick(g.nodes).id;
        const { frames } = bfsFrames(g, source);
        // a frame right after a node joined the queue, with at least two nodes waiting
        const mid = frames.filter((f) => f.line === 7 && (f.stacks?.[0].items.length ?? 0) >= 2);
        const at = mid.length ? rng.pick(mid) : frames[0];
        const queue = (at.stacks?.[0].items ?? [source]).map(String);
        const frame: VizFrame = { graph: { ...at.graph!, activeEdges: [] }, stacks: at.stacks, vars: at.vars, note: `Mid-run of BFS from ${source}. The queue is ${queue.join(", ")}.` };
        return {
          kind: "pick",
          prompt: `Which node does BFS take out of the queue next? Tap it.`,
          answer: queue[0],
          explanation: `A queue is first in, first out: the next node out is the one at the front, ${queue[0]}, the earliest found of those still waiting.`,
          frame,
          data: { graph: formatGraph(g), source, queue },
        };
      },
    },
  ],
});
