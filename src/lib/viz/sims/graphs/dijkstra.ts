import { adjacency, formatGraph, graphInput, layoutNodes } from "../../input.ts";
import { defineSim, type Parsed, type Rng, type VizFrame, type VizGraph, type VizInput, type VizQuestion } from "../../types.ts";

/**
 * Dijkstra's shortest paths from a source, with a priority queue and lazy deletion: instead of lowering an entry's key,
 * a shorter distance just pushes a new entry, and an entry for a node that is already settled is skipped when it comes
 * out. The queue can be drawn as a sorted list or as the binary heap's array. Entries are ordered by distance, then by
 * node name, so runs are deterministic. Negative weights are refused: Dijkstra's settled distances would not be final.
 */

type State = { graph: VizGraph };
type Entry = { d: number; v: string };

const CODE = [
  "dist[s] = 0; push (0, s); every other dist = ∞",
  "while the queue is not empty:",
  "  (d, u) = pop the entry with the smallest d",
  "  if u is settled: skip it, a stale entry",
  "  settle u: d is its final distance",
  "  for each edge u -> v with weight w:",
  "    if d + w < dist[v]:",
  "      dist[v] = d + w; prev[v] = u; push (dist[v], v)",
];

const less = (a: Entry, b: Entry) => a.d < b.d || (a.d === b.d && a.v < b.v);

/** A binary min-heap of entries (array form, root first). */
class Heap {
  items: Entry[] = [];
  push(e: Entry) {
    const h = this.items;
    h.push(e);
    for (let i = h.length - 1; i > 0; ) {
      const p = (i - 1) >> 1;
      if (!less(h[i], h[p])) break;
      [h[i], h[p]] = [h[p], h[i]];
      i = p;
    }
  }
  pop(): Entry | undefined {
    const h = this.items;
    if (!h.length) return undefined;
    const top = h[0];
    const last = h.pop()!;
    if (h.length) {
      h[0] = last;
      for (let i = 0; ; ) {
        const [l, r] = [2 * i + 1, 2 * i + 2];
        let m = i;
        if (l < h.length && less(h[l], h[m])) m = l;
        if (r < h.length && less(h[r], h[m])) m = r;
        if (m === i) break;
        [h[i], h[m]] = [h[m], h[i]];
        i = m;
      }
    }
    return top;
  }
  get size() {
    return this.items.length;
  }
}

const negativeEdge = (g: VizGraph) => g.edges.find(([, , w]) => (w ?? 1) < 0);
const fmtD = (d: number | undefined) => (d === undefined ? "∞" : String(d));

/** Dijkstra without frames: final distances (missing = unreachable), settle order, prev links and the run's counts. */
export function dijkstraPlain(g: VizGraph, source: string, stopAfter = Infinity) {
  const adj = adjacency(g);
  const dist: Record<string, number> = { [source]: 0 };
  const prev: Record<string, string> = {};
  const settled: string[] = [];
  const heap = new Heap();
  heap.push({ d: 0, v: source });
  let pushes = 1;
  let stale = 0;
  while (heap.size && settled.length < stopAfter) {
    const { d, v: u } = heap.pop()!;
    if (settled.includes(u)) {
      stale++;
      continue;
    }
    settled.push(u);
    for (const { to, w } of adj.get(u) ?? []) {
      if (dist[to] === undefined || d + w < dist[to]) {
        dist[to] = d + w;
        prev[to] = u;
        heap.push({ d: d + w, v: to });
        pushes++;
      }
    }
  }
  return { dist, prev, settled, heap: heap.items.slice(), pushes, stale };
}

function dijkstraFrames(g: VizGraph, source: string, show: "list" | "heap"): VizFrame[] {
  const adj = adjacency(g);
  const dist: Record<string, number> = { [source]: 0 };
  const prev: Record<string, string> = {};
  const settled: string[] = [];
  const heap = new Heap();
  const frames: VizFrame[] = [];
  let stale = 0;
  const items = () => (show === "heap" ? heap.items : heap.items.slice().sort((a, b) => (less(a, b) ? -1 : 1))).map((e) => `${e.d}:${e.v}`);
  const snap = (note: string, line: number | undefined, u: string | null, extra: { look?: string; edge?: [string, string]; skip?: string } = {}): VizFrame => {
    const tree = Object.entries(prev).map(([v, p]) => [p, v] as [string, string]);
    const waiting = [...new Set(heap.items.map((e) => e.v))].filter((v) => !settled.includes(v) && v !== extra.look);
    return {
      graph: {
        nodes: g.nodes,
        edges: g.edges,
        directed: g.directed,
        active: u ? [u] : [],
        activeEdges: extra.edge ? [...tree, extra.edge] : tree,
        roles: { removed: extra.skip ? [extra.skip] : [], compare: extra.look ? [extra.look] : [], pivot: waiting, sorted: settled.filter((v) => v !== u) },
        badges: Object.fromEntries(g.nodes.map((n) => [n.id, `d=${fmtD(dist[n.id])}`])),
      },
      stacks: [{ label: "Priority queue", kind: show === "heap" ? "heap" : "queue", items: items() }],
      vars: { settled: settled.length, stale: stale },
      line,
      note,
    };
  };
  heap.push({ d: 0, v: source });
  frames.push(snap(`${source} is 0 from itself; every other node starts at ∞. Push (0, ${source}).`, 1, null));
  while (heap.size) {
    const { d, v: u } = heap.pop()!;
    if (settled.includes(u)) {
      stale++;
      frames.push(snap(`Pop (${d}, ${u}), but ${u} was already settled at ${dist[u]}. This entry is out of date: skip it.`, 4, null, { skip: u }));
      continue;
    }
    settled.push(u);
    frames.push(snap(`Pop (${d}, ${u}), the smallest entry. Every other route to ${u} costs at least ${d}, so ${u} is settled at ${d}.`, 5, u));
    const out = adj.get(u) ?? [];
    for (const { to: v, w } of out) {
      const cand = d + w;
      if (dist[v] === undefined || cand < dist[v]) {
        const was = fmtD(dist[v]);
        dist[v] = cand;
        prev[v] = u;
        heap.push({ d: cand, v });
        frames.push(snap(`${d} + ${w} = ${cand} beats ${v}'s ${was}: the best route to ${v} so far goes through ${u}. Push (${cand}, ${v}).`, 8, u, { look: v, edge: [u, v] }));
      } else if (settled.includes(v)) {
        frames.push(snap(`${v} is settled at ${dist[v]}; ${d} + ${w} = ${cand} can't beat it.`, 7, u, { look: v, edge: [u, v] }));
      } else {
        frames.push(snap(`${d} + ${w} = ${cand} is not shorter than ${v}'s ${dist[v]}, so keep ${dist[v]}.`, 7, u, { look: v, edge: [u, v] }));
      }
    }
  }
  const missed = g.nodes.map((n) => n.id).filter((id) => dist[id] === undefined);
  const stalePart = stale ? ` ${stale} stale entr${stale === 1 ? "y was" : "ies were"} skipped.` : "";
  frames.push(snap(missed.length ? `The queue is empty. ${missed.join(", ")} ${missed.length === 1 ? "is" : "are"} unreachable from ${source}, so ${missed.length === 1 ? "it stays" : "they stay"} at ∞.${stalePart}` : `The queue is empty: all ${settled.length} nodes are settled. Lit edges form the shortest-path tree.${stalePart}`, undefined, null));
  return frames;
}

// ── input: two-way (A-B) or one-way (A>B) edges, chosen by what the text uses ──

const PRESETS = [
  { label: "Detour wins", text: "A-B:7, A-C:2, C-B:3, B-D:2, C-E:8, D-E:1, D-F:6, E-F:2\nA@10/50, B@38/15, C@38/85, D@65/15, E@65/85, F@90/50" },
  { label: "One-way streets", text: "A>B:4, A>C:1, C>B:2, B>D:1, C>D:5, D>E:3, E>C:1\nA@10/50, B@40/15, C@40/85, D@70/15, E@85/75" },
  { label: "Ties", text: "A-B:1, A-C:1, B-D:1, C-D:1, B-E:2, D-E:1\nA@10/50, B@40/15, C@40/85, D@65/50, E@90/50" },
  { label: "Unreachable part", text: "A-B:2, B-C:3, A-C:6, D-E:1\nA@15/30, B@40/15, C@35/65, D@70/40, E@88/75" },
  { label: "Negative edge (refused)", text: "A>B:2, A>C:3, C>B:-2\nA@15/50, B@60/20, C@60/80" },
  { label: "One node", text: "A" },
];

const common = { weighted: true, maxNodes: 9, weights: [-9, 9] as [number, number], default: PRESETS[0].text };
const twoWay = graphInput({ ...common, directed: false });
const oneWay = graphInput({ ...common, directed: true });
const randomTwoWay = graphInput({ ...common, directed: false, weights: [1, 9] });
const randomOneWay = graphInput({ ...common, directed: true, weights: [1, 9] });

function parseRoads(text: string): Parsed<VizGraph> {
  const items = text.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean);
  const arrows = items.some((s) => />/.test(s));
  const dashes = items.some((s) => /^[A-Za-z0-9]{1,3}\s*-(?!>)/.test(s));
  if (arrows && dashes) return { ok: false, error: "Use one kind of edge: A-B:4 for two-way edges or A>B:4 for one-way edges, not both." };
  return (arrows ? oneWay : twoWay).parse(text);
}

const input: VizInput<VizGraph> = {
  ...twoWay,
  help: "One edge per line or comma: A-B:4 is two-way with weight 4, A>B:4 is one-way. Use one kind throughout. Up to 9 nodes, weights 0 to 9 (Dijkstra refuses negative ones). Add A@20/30 to place a node.",
  presets: PRESETS,
  random: (rng: Rng) => (rng.chance(0.3) ? randomOneWay : randomTwoWay).random(rng),
  parse: parseRoads,
};

/** A random connected two-way graph with weights 1-9, for practice. */
function randomRoads(rng: Rng, n: number, extra: number): VizGraph {
  const ids = Array.from({ length: n }, (_, i) => String.fromCharCode(65 + i));
  const edges: [string, string, number][] = [];
  const has = new Set<string>();
  const add = (a: string, b: string) => {
    const k = [a, b].sort().join("-");
    if (a === b || has.has(k)) return;
    has.add(k);
    edges.push([a, b, rng.int(1, 9)]);
  };
  const order = rng.shuffle(ids);
  for (let i = 1; i < n; i++) add(order[rng.int(0, i - 1)], order[i]);
  for (let k = 0; k < extra; k++) add(rng.pick(ids), rng.pick(ids));
  return { nodes: layoutNodes(ids), edges, directed: false, weighted: true };
}

const plainFrame = (g: VizGraph, note: string, source?: string): VizFrame => ({ graph: { nodes: g.nodes, edges: g.edges, directed: g.directed, roles: source ? { pivot: [source] } : {} }, note });

export default defineSim<State, VizGraph>({
  slug: "dijkstra",
  title: "Dijkstra's shortest paths",
  category: "graphs",
  summary: "Settle the nearest node first, relax its edges, and skip stale queue entries along the way.",
  intro:
    "Dijkstra grows a set of **settled** nodes whose distance from the source is final. Each step pops the closest unsettled node from a priority queue and tries every edge out of it: if going through it is shorter, the neighbour's distance drops and a new entry goes in the queue.\n\nThis version never edits an entry; it pushes a new one instead, and skips an entry whose node is already settled (**lazy deletion**). Queue entries read `distance:node`. Green nodes are settled, dark ones wait in the queue, and lit edges are the best routes found so far. Weights must not be negative.",
  kind: "algorithm",
  keywords: ["shortest path", "priority queue", "weighted graph", "relaxation", "lazy deletion", "min heap", "sssp"],
  complexity: [
    { label: "Time", value: "O((V + E) log V)", note: "Each edge can push one entry, and each push or pop costs O(log) in a binary heap." },
    { label: "Space", value: "O(V + E)", note: "Lazy deletion lets the queue hold up to one entry per edge." },
    { label: "Weights", value: "0 or more", note: "A negative edge can shorten a path to a node already settled; use Bellman-Ford." },
  ],
  input,
  init: (graph) => ({ graph }),
  view: (s) => {
    const neg = negativeEdge(s.graph);
    return plainFrame(s.graph, neg ? `${neg[0]}${s.graph.directed ? ">" : "-"}${neg[1]} has weight ${neg[2]}. Dijkstra can't run with a negative edge; Bellman-Ford can.` : `${s.graph.nodes.length} node${s.graph.nodes.length === 1 ? "" : "s"}, ${s.graph.edges.length} ${s.graph.directed ? "one-way" : "two-way"} edge${s.graph.edges.length === 1 ? "" : "s"}. Pick a source and press Run.`);
  },
  snapshot: (s) => formatGraph(s.graph),
  ops: [
    {
      id: "dijkstra",
      label: "Run Dijkstra",
      params: [
        { id: "source", label: "From", kind: "choice", options: (s) => s.graph.nodes.map((n) => ({ value: n.id, label: n.id })), default: (s) => s.graph.nodes[0]?.id ?? "" },
        { id: "show", label: "Queue as", kind: "choice", options: [{ value: "list", label: "Sorted list" }, { value: "heap", label: "Binary heap" }], default: "list" },
      ],
      enabled: (s) => s.graph.nodes.length > 0,
      run(s, p) {
        const neg = negativeEdge(s.graph);
        if (neg) {
          return {
            frames: [],
            state: s,
            error: `Dijkstra needs weights of 0 or more, but ${neg[0]}${s.graph.directed ? ">" : "-"}${neg[1]} is ${neg[2]}. Once a node is settled Dijkstra never revisits it, and a negative edge could still make its route shorter. Bellman-Ford handles negative weights.`,
          };
        }
        const source = String(p.source);
        const { dist } = dijkstraPlain(s.graph, source);
        return { frames: dijkstraFrames(s.graph, source, p.show === "heap" ? "heap" : "list"), state: s, result: s.graph.nodes.map((n) => `${n.id}=${fmtD(dist[n.id])}`).join(" ") };
      },
    },
  ],
  code: { dijkstra: CODE },
  practice: [
    {
      id: "distance",
      label: "Shortest distance",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 5 : difficulty === 2 ? 6 : 7;
        const g = randomRoads(rng, n, difficulty === 1 ? 2 : n - 2);
        const source = rng.pick(g.nodes).id;
        const { dist, prev } = dijkstraPlain(g, source);
        // prefer a target whose best route has two or more edges
        const hops = (v: string): number => (v === source ? 0 : 1 + hops(prev[v]));
        const far = g.nodes.map((x) => x.id).filter((v) => v !== source && hops(v) >= 2);
        const target = rng.pick(far.length && difficulty > 1 ? far : g.nodes.map((x) => x.id).filter((v) => v !== source));
        const route: string[] = [target];
        while (route[0] !== source) route.unshift(prev[route[0]]);
        return {
          kind: "number",
          prompt: `What is the length of the shortest path from **${source}** to **${target}**?`,
          answer: dist[target],
          explanation: `Dijkstra settles nodes in order of distance; ${target} is settled at ${dist[target]}, along ${route.join(" → ")}. No other route is shorter, because every node on a cheaper route would have been settled first.`,
          frame: plainFrame(g, `From ${source} to ${target}.`, source),
          data: { graph: formatGraph(g), source, target },
        };
      },
    },
    {
      id: "settle-order",
      label: "Settle order",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 4 : difficulty === 2 ? 5 : 6;
        const g = randomRoads(rng, n, n - 2);
        const source = rng.pick(g.nodes).id;
        const { settled, dist } = dijkstraPlain(g, source);
        const why = `Dijkstra always settles the closest unsettled node next, so nodes come out in order of distance (ties by name): ${settled.map((v) => `${v} (${dist[v]})`).join(", ")}.`;
        const data = { graph: formatGraph(g), source };
        const frame = plainFrame(g, `Source ${source}.`, source);
        if (difficulty === 3) return { kind: "text", prompt: `In what order does Dijkstra from **${source}** settle the nodes? Equal distances go in name order. Type them separated by spaces.`, answer: [settled.join(" ")], explanation: why, frame, data };
        let options = rng.shuffle(settled);
        if (options.every((v, i) => v === settled[i])) options = [...options.slice(1), options[0]];
        return { kind: "order", prompt: `Put the nodes in the order Dijkstra from **${source}** settles them. Equal distances go in name order.`, options, answer: settled, explanation: why, frame, data };
      },
    },
    {
      id: "next-settled",
      label: "Next node to settle",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 5 : 7;
        let g = randomRoads(rng, n, n - 2);
        let source = g.nodes[0].id;
        let k = 2;
        // on harder levels look for a moment where the smallest entry is stale
        for (let tries = 0; tries < 30; tries++) {
          g = randomRoads(rng, n, n - 1);
          source = rng.pick(g.nodes).id;
          k = rng.int(2, n - 2);
          const mid = dijkstraPlain(g, source, k);
          const top = mid.heap.slice().sort((a, b) => (less(a, b) ? -1 : 1))[0];
          if (top && (difficulty === 1 || mid.settled.includes(top.v))) break;
        }
        const mid = dijkstraPlain(g, source, k);
        const next = dijkstraPlain(g, source, k + 1).settled[k];
        const queue = mid.heap.slice().sort((a, b) => (less(a, b) ? -1 : 1));
        const staleTop = queue.length > 0 && mid.settled.includes(queue[0].v);
        const frame: VizFrame = {
          graph: {
            nodes: g.nodes,
            edges: g.edges,
            directed: false,
            roles: { sorted: mid.settled, pivot: [...new Set(queue.map((e) => e.v))].filter((v) => !mid.settled.includes(v)) },
            badges: Object.fromEntries(g.nodes.map((x) => [x.id, `d=${fmtD(mid.dist[x.id])}`])),
          },
          stacks: [{ label: "Priority queue", kind: "queue", items: queue.map((e) => `${e.d}:${e.v}`) }],
          note: `Dijkstra from ${source}, part way: ${mid.settled.join(", ")} ${mid.settled.length === 1 ? "is" : "are"} settled (green).`,
        };
        return {
          kind: "pick",
          prompt: "Which node does Dijkstra settle next? Equal distances go in name order. Tap it.",
          answer: next,
          explanation: staleTop
            ? `The smallest entry, ${queue[0].d}:${queue[0].v}, is stale: ${queue[0].v} is already settled, so it is skipped. The smallest live entry is for ${next}, so ${next} is settled next at ${mid.dist[next]}.`
            : `The queue's smallest entry is ${queue[0]?.d}:${next}, and ${next} is not settled yet, so it is settled next at ${mid.dist[next]}.`,
          frame,
          data: { graph: formatGraph(g), source, settled: mid.settled },
        };
      },
    },
  ],
});
