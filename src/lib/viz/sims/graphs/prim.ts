import { adjacency, formatGraph, graphInput, layoutNodes } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizGraph, type VizQuestion } from "../../types.ts";

/**
 * Prim's minimum spanning tree from a source, with a priority queue of edges (lazy version): the tree grows by the
 * lightest edge leaving it. An edge whose far end joined the tree after it was pushed is skipped when it comes out.
 * Entries are ordered by weight, then the far node's name, then the near node's, so runs are deterministic. On a graph
 * in pieces it spans the source's piece only.
 */

type State = { graph: VizGraph };
type Entry = { w: number; v: string; from: string };

const CODE = [
  "put s in the tree; push every edge out of s",
  "while the queue is not empty:",
  "  (w, u, v) = pop the lightest edge",
  "  if v is already in the tree: skip it (a cycle)",
  "  add v and the edge u-v to the tree",
  "  for each edge v-x with x not in the tree:",
  "    push (weight, v, x)",
  "the tree edges form a minimum spanning tree",
];

const less = (a: Entry, b: Entry) => a.w < b.w || (a.w === b.w && (a.v < b.v || (a.v === b.v && a.from < b.from)));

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
}

/** Prim without frames: the nodes in joining order, the tree edges [from, to, w] and the total weight. */
export function primPlain(g: VizGraph, source: string, stopAfter = Infinity) {
  const adj = adjacency(g);
  const inTree = new Set([source]);
  const order = [source];
  const tree: [string, string, number][] = [];
  const heap = new Heap();
  for (const { to, w } of adj.get(source) ?? []) heap.push({ w, v: to, from: source });
  while (heap.items.length && order.length < stopAfter) {
    const { w, v, from } = heap.pop()!;
    if (inTree.has(v)) continue;
    inTree.add(v);
    order.push(v);
    tree.push([from, v, w]);
    for (const { to, w: w2 } of adj.get(v) ?? []) if (!inTree.has(to)) heap.push({ w: w2, v: to, from: v });
  }
  return { order, tree, total: tree.reduce((s, [, , w]) => s + w, 0) };
}

function primFrames(g: VizGraph, source: string, show: "list" | "heap"): VizFrame[] {
  const adj = adjacency(g);
  const inTree: string[] = [source];
  const tree: [string, string, number][] = [];
  const heap = new Heap();
  const frames: VizFrame[] = [];
  let total = 0;
  const items = () => (show === "heap" ? heap.items : heap.items.slice().sort((a, b) => (less(a, b) ? -1 : 1))).map((e) => `${e.w}:${e.from}-${e.v}`);
  const snap = (note: string, line: number | undefined, extra: { edge?: [string, string]; look?: string; added?: string; skip?: string } = {}): VizFrame => {
    const waiting = [...new Set(heap.items.map((e) => e.v))].filter((v) => !inTree.includes(v) && v !== extra.look);
    return {
      graph: {
        nodes: g.nodes,
        edges: g.edges,
        directed: false,
        activeEdges: [...tree.map(([a, b]) => [a, b] as [string, string]), ...(extra.edge ? [extra.edge] : [])],
        roles: { removed: extra.skip ? [extra.skip] : [], swap: extra.added ? [extra.added] : [], compare: extra.look ? [extra.look] : [], pivot: waiting, sorted: inTree },
      },
      stacks: [{ label: "Priority queue", kind: show === "heap" ? "heap" : "queue", items: items() }],
      vars: { "tree edges": tree.length, weight: total },
      line,
      note,
    };
  };
  const pushFrom = (u: string) => {
    const pushed: string[] = [];
    for (const { to, w } of adj.get(u) ?? []) {
      if (inTree.includes(to)) continue;
      heap.push({ w, v: to, from: u });
      pushed.push(`${u}-${to} (${w})`);
    }
    return pushed;
  };
  const first = pushFrom(source);
  frames.push(snap(first.length ? `The tree starts as just ${source}. Push its edges: ${first.join(", ")}.` : `${source} has no edges: the tree is just ${source}.`, 1));
  while (heap.items.length) {
    const { w, v, from } = heap.pop()!;
    if (inTree.includes(v)) {
      frames.push(snap(`Pop ${from}-${v} (${w}), but ${v} joined the tree after this edge was pushed. Taking it would close a cycle: skip.`, 4, { edge: [from, v], skip: v }));
      continue;
    }
    inTree.push(v);
    tree.push([from, v, w]);
    total += w;
    frames.push(snap(`Pop ${from}-${v} (${w}): the lightest edge leaving the tree, so it is safe to take. ${v} joins; the tree weighs ${total}.`, 5, { added: v }));
    const pushed = pushFrom(v);
    if (pushed.length) frames.push(snap(`Push ${v}'s edges to nodes outside the tree: ${pushed.join(", ")}.`, 7));
  }
  const missed = g.nodes.map((n) => n.id).filter((id) => !inTree.includes(id));
  frames.push(
    snap(
      missed.length
        ? `The queue is empty with ${missed.join(", ")} never reached: the graph is in pieces, so this is a spanning tree of ${source}'s piece only (weight ${total}).`
        : `The queue is empty: ${tree.length} edge${tree.length === 1 ? "" : "s"} join all ${inTree.length} nodes, total weight ${total}. That is a minimum spanning tree.`,
      8,
    ),
  );
  return frames;
}

/** A random connected graph for practice, with distinct weights so the tree and its order are unambiguous. */
function randomWeighted(rng: Rng, n: number, extra: number): VizGraph {
  const ids = Array.from({ length: n }, (_, i) => String.fromCharCode(65 + i));
  const pairs: [string, string][] = [];
  const has = new Set<string>();
  const add = (a: string, b: string) => {
    const k = [a, b].sort().join("-");
    if (a === b || has.has(k)) return;
    has.add(k);
    pairs.push([a, b]);
  };
  const order = rng.shuffle(ids);
  for (let i = 1; i < n; i++) add(order[rng.int(0, i - 1)], order[i]);
  for (let k = 0; k < extra; k++) add(rng.pick(ids), rng.pick(ids));
  const weights = rng.distinct(pairs.length, 1, 20);
  return { nodes: layoutNodes(ids), edges: pairs.map(([a, b], i) => [a, b, weights[i]]), directed: false, weighted: true };
}

const plainFrame = (g: VizGraph, note: string, source?: string, tree: [string, string][] = [], inTree: string[] = []): VizFrame => ({
  graph: { nodes: g.nodes, edges: g.edges, directed: false, activeEdges: tree, roles: { sorted: inTree, pivot: source && !inTree.length ? [source] : [] } },
  note,
});

export default defineSim<State, VizGraph>({
  slug: "prim",
  title: "Prim's minimum spanning tree",
  category: "graphs",
  summary: "Grow one tree from a source, always adding the lightest edge that leaves it.",
  intro:
    "A minimum spanning tree joins every node with the least total edge weight. Prim's algorithm grows it from one node: of all the edges with exactly one end in the tree, the lightest is always safe to add (the cut property).\n\nA priority queue holds the candidate edges, written `weight:from-to`. When an edge comes out whose far end is already in the tree, it would make a cycle, so it is skipped. Green nodes are in the tree, dark nodes are reachable by a queued edge, and lit edges are the tree.",
  kind: "algorithm",
  keywords: ["mst", "minimum spanning tree", "greedy", "cut property", "priority queue", "jarnik"],
  complexity: [
    { label: "Time", value: "O(E log V)", note: "Each edge is pushed at most once (by whichever end joins first) and popped once, at O(log E) = O(log V) each." },
    { label: "Space", value: "O(E)", note: "The lazy queue can hold every edge." },
    { label: "With a Fibonacci heap", value: "O(E + V log V)", note: "The version that lowers keys instead of pushing new entries." },
  ],
  input: graphInput({
    directed: false,
    weighted: true,
    maxNodes: 9,
    weights: [0, 20],
    default: "A-B:4, A-C:3, B-C:1, B-D:2, C-D:4, C-E:6, D-E:5, D-F:7, E-F:3\nA@10/50, B@35/15, C@35/85, D@62/15, E@62/85, F@90/50",
    presets: [
      { label: "Two triangles", text: "A-B:4, A-C:3, B-C:1, B-D:2, C-D:4, C-E:6, D-E:5, D-F:7, E-F:3\nA@10/50, B@35/15, C@35/85, D@62/15, E@62/85, F@90/50" },
      { label: "Equal weights", text: "A-B:1, B-C:1, C-D:1, D-A:1, A-C:1\nA@20/20, B@80/20, C@80/80, D@20/80" },
      { label: "Already a tree", text: "A-B:5, A-C:2, B-D:4, B-E:1\nA@50/15, B@30/50, C@70/50, D@15/85, E@45/85" },
      { label: "Two pieces", text: "A-B:2, B-C:3, A-C:1, D-E:4\nA@15/30, B@40/15, C@35/65, D@70/40, E@88/75" },
      { label: "One node", text: "A" },
    ],
  }),
  init: (graph) => ({ graph }),
  view: (s) => plainFrame(s.graph, `${s.graph.nodes.length} node${s.graph.nodes.length === 1 ? "" : "s"}, ${s.graph.edges.length} weighted edge${s.graph.edges.length === 1 ? "" : "s"}. Pick a start node and press Run.`),
  snapshot: (s) => formatGraph(s.graph),
  ops: [
    {
      id: "prim",
      label: "Run Prim",
      params: [
        { id: "source", label: "Start", kind: "choice", options: (s) => s.graph.nodes.map((n) => ({ value: n.id, label: n.id })), default: (s) => s.graph.nodes[0]?.id ?? "" },
        { id: "show", label: "Queue as", kind: "choice", options: [{ value: "list", label: "Sorted list" }, { value: "heap", label: "Binary heap" }], default: "list" },
      ],
      enabled: (s) => s.graph.nodes.length > 0,
      run(s, p) {
        const source = String(p.source);
        const { tree, total } = primPlain(s.graph, source);
        return { frames: primFrames(s.graph, source, p.show === "heap" ? "heap" : "list"), state: s, result: `weight ${total}; ${tree.length ? tree.map(([a, b]) => `${a}-${b}`).join(" ") : "no edges"}` };
      },
    },
  ],
  code: { prim: CODE },
  practice: [
    {
      id: "mst-weight",
      label: "Tree weight",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 4 : difficulty === 2 ? 6 : 7;
        const g = randomWeighted(rng, n, difficulty === 1 ? 2 : n - 1);
        const { total, tree } = primPlain(g, "A");
        return {
          kind: "number",
          prompt: "What is the total weight of a minimum spanning tree of this graph?",
          answer: total,
          explanation: `Growing a tree by the lightest edge leaving it picks ${tree.map(([a, b, w]) => `${a}-${b} (${w})`).join(", ")}: ${tree.map(([, , w]) => w).join(" + ")} = ${total}. Any spanning tree has ${n - 1} edges, and no other choice of them weighs less.`,
          frame: plainFrame(g, `${n} nodes.`),
          data: { graph: formatGraph(g) },
        };
      },
    },
    {
      id: "join-order",
      label: "Order nodes join",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 4 : difficulty === 2 ? 5 : 6;
        const g = randomWeighted(rng, n, n - 2);
        const source = rng.pick(g.nodes).id;
        const { order, tree } = primPlain(g, source);
        const why = `Each step adds the lightest edge with one end in the tree: ${tree.map(([a, b, w]) => `${a}-${b} (${w}) brings in ${b}`).join(", ")}.`;
        const frame = plainFrame(g, `Start at ${source}.`, source);
        const data = { graph: formatGraph(g), source };
        if (difficulty === 3) return { kind: "text", prompt: `Prim's algorithm starts at **${source}**. Type the order the nodes join the tree, starting with ${source}, separated by spaces.`, answer: [order.join(" ")], explanation: why, frame, data };
        let options = rng.shuffle(order);
        if (options.every((v, i) => v === order[i])) options = [...options.slice(1), options[0]];
        return { kind: "order", prompt: `Prim's algorithm starts at **${source}**. Put the nodes in the order they join the tree, ${source} first.`, options, answer: order, explanation: why, frame, data };
      },
    },
    {
      id: "next-node",
      label: "Next node to join",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 5 : 7;
        const g = randomWeighted(rng, n, difficulty === 1 ? 2 : n);
        const source = rng.pick(g.nodes).id;
        const k = rng.int(difficulty === 1 ? 1 : 2, n - 2);
        const mid = primPlain(g, source, k);
        const after = primPlain(g, source, k + 1);
        const next = after.order[k];
        const [from, , w] = after.tree[k - 1];
        const lighter = g.edges.filter(([a, b, x]) => mid.order.includes(a) !== mid.order.includes(b) && (x ?? 0) > w).length;
        return {
          kind: "pick",
          prompt: "The lit edges are Prim's tree so far (green nodes). Which node joins the tree next? Tap it.",
          answer: next,
          explanation: `Of the edges with exactly one end in the tree, ${from}-${next} (${w}) is the lightest${lighter ? `; the ${lighter} other crossing edge${lighter === 1 ? " is" : "s are"} heavier` : ""}. Prim always takes that edge, so ${next} joins next.`,
          frame: plainFrame(g, `Prim from ${source}, ${k} node${k === 1 ? "" : "s"} in the tree.`, source, mid.tree.map(([a, b]) => [a, b]), mid.order),
          data: { graph: formatGraph(g), source, tree: mid.order },
        };
      },
    },
  ],
});
