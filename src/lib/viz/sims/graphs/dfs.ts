import { adjacency, formatGraph, graphInput, layoutNodes } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizGraph, type VizQuestion } from "../../types.ts";

/**
 * Depth-first search on a directed graph, with the textbook colours: white (not found yet), grey (found, still on the
 * call stack) and black (finished). Every node gets a discovery time and a finish time from one clock, and every edge
 * is classified the moment DFS looks along it: tree, back, forward or cross. Neighbours are tried in alphabetical order,
 * and after the start node's tree is done the outer loop starts new trees at the remaining white nodes from A to Z.
 */

type State = { graph: VizGraph };
export type EdgeKind = "tree" | "back" | "forward" | "cross";

const CODE = [
  "for each node s, start first, then A to Z:",
  "  if s is white: visit(s)",
  "visit(u): time += 1; d[u] = time; u turns grey",
  "  for each edge u -> v, v from A to Z:",
  "    if v is white: tree edge; visit(v)",
  "    else if v is grey: back edge (a cycle)",
  "    else if d[u] < d[v]: forward edge",
  "    else: cross edge",
  "  time += 1; f[u] = time; u turns black",
];

const KIND_LETTER: Record<EdgeKind, string> = { tree: "T", back: "B", forward: "F", cross: "C" };
const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** The order the outer loop tries start nodes in: the chosen start, then everything else from A to Z. */
function startOrder(g: VizGraph, start: string): string[] {
  return [start, ...g.nodes.map((n) => n.id).filter((id) => id !== start).sort(byId)];
}

/** DFS without frames: discovery order, d and f times, and each edge's kind in the order DFS looked at them. */
export function dfsPlain(g: VizGraph, start: string) {
  const adj = adjacency(g);
  const colour: Record<string, "white" | "grey" | "black"> = Object.fromEntries(g.nodes.map((n) => [n.id, "white"]));
  const d: Record<string, number> = {};
  const f: Record<string, number> = {};
  const order: string[] = [];
  const edges: { from: string; to: string; kind: EdgeKind }[] = [];
  let time = 0;
  const visit = (u: string) => {
    d[u] = ++time;
    colour[u] = "grey";
    order.push(u);
    for (const { to: v } of adj.get(u) ?? []) {
      if (colour[v] === "white") {
        edges.push({ from: u, to: v, kind: "tree" });
        visit(v);
      } else if (colour[v] === "grey") edges.push({ from: u, to: v, kind: "back" });
      else edges.push({ from: u, to: v, kind: d[u] < d[v] ? "forward" : "cross" });
    }
    f[u] = ++time;
    colour[u] = "black";
  };
  for (const s of startOrder(g, start)) if (colour[s] === "white") visit(s);
  return { order, d, f, edges };
}

function dfsFrames(g: VizGraph, start: string) {
  const adj = adjacency(g);
  const colour: Record<string, "white" | "grey" | "black"> = Object.fromEntries(g.nodes.map((n) => [n.id, "white"]));
  const d: Record<string, number> = {};
  const f: Record<string, number> = {};
  const stack: string[] = [];
  const log: string[] = [];
  const treeEdges: [string, string][] = [];
  const count: Record<EdgeKind, number> = { tree: 0, back: 0, forward: 0, cross: 0 };
  const frames: VizFrame[] = [];
  let time = 0;
  const badges = () => Object.fromEntries(Object.keys(d).map((k) => [k, f[k] === undefined ? `${d[k]}/` : `${d[k]}/${f[k]}`]));
  const snap = (note: string, line: number | undefined, u: string | null, extra: { look?: string; edge?: [string, string]; logged?: boolean } = {}): VizFrame => {
    const grey = g.nodes.map((n) => n.id).filter((id) => colour[id] === "grey" && id !== u);
    const black = g.nodes.map((n) => n.id).filter((id) => colour[id] === "black");
    const frame: VizFrame = {
      graph: {
        nodes: g.nodes,
        edges: g.edges,
        directed: true,
        active: u ? [u] : [],
        activeEdges: extra.edge ? [...treeEdges, extra.edge] : treeEdges.slice(),
        roles: { compare: extra.look ? [extra.look] : [], pivot: grey, sorted: black },
        badges: badges(),
      },
      stacks: [{ label: "Call stack", kind: "stack", items: stack.slice() }],
      vars: { time, tree: count.tree, back: count.back, forward: count.forward, cross: count.cross },
      line,
      note,
    };
    if (log.length) {
      frame.array = log.slice();
      if (extra.logged) frame.roles = { swap: [log.length - 1] };
    }
    return frame;
  };
  const classify = (u: string, v: string, kind: EdgeKind) => {
    count[kind]++;
    log.push(`${u}>${v} ${KIND_LETTER[kind]}`);
    if (kind === "tree") treeEdges.push([u, v]);
  };
  const visit = (u: string) => {
    d[u] = ++time;
    colour[u] = "grey";
    stack.push(u);
    frames.push(snap(`Discover ${u} at time ${time}: it turns grey and goes on the call stack while DFS explores below it.`, 3, u));
    const out = adj.get(u) ?? [];
    if (!out.length) frames.push(snap(`${u} has no outgoing edges, so there is nothing to explore from it.`, 4, u));
    for (const { to: v } of out) {
      if (colour[v] === "white") {
        classify(u, v, "tree");
        frames.push(snap(`${v} is white (not found yet), so ${u}>${v} is a **tree edge**. Go down into ${v} before trying ${u}'s other edges.`, 5, u, { look: v, edge: [u, v], logged: true }));
        visit(v);
        frames.push(snap(`Back at ${u}: ${v}'s whole subtree is finished.`, 4, u));
      } else if (colour[v] === "grey") {
        classify(u, v, "back");
        frames.push(snap(`${v} is grey: it is still on the call stack, an ancestor of ${u}. So ${u}>${v} is a **back edge**, and it closes a cycle.`, 6, u, { look: v, edge: [u, v], logged: true }));
      } else if (d[u] < d[v]) {
        classify(u, v, "forward");
        frames.push(snap(`${v} is black and was found after ${u} (time ${d[v]} > ${d[u]}): it is a finished descendant, so ${u}>${v} is a **forward edge**.`, 7, u, { look: v, edge: [u, v], logged: true }));
      } else {
        classify(u, v, "cross");
        frames.push(snap(`${v} is black and was found before ${u} (time ${d[v]} < ${d[u]}): it is not below ${u}, so ${u}>${v} is a **cross edge**.`, 8, u, { look: v, edge: [u, v], logged: true }));
      }
    }
    f[u] = ++time;
    colour[u] = "black";
    stack.pop();
    frames.push(snap(`Every edge out of ${u} is done: ${u} finishes at time ${time} and turns black.`, 9, u));
  };
  const starts = startOrder(g, start);
  frames.push(snap(`Every node starts white. DFS begins at ${start}, then starts a new tree at any node still white, from A to Z.`, 1, null));
  let trees = 0;
  for (const s of starts) {
    if (colour[s] !== "white") continue;
    if (trees > 0) frames.push(snap(`${s} is still white: nothing found so far reaches it, so start a new DFS tree at ${s}.`, 2, null, { look: s }));
    trees++;
    visit(s);
  }
  const cyc = count.back > 0 ? "A back edge means the graph has a cycle." : "No back edges, so the graph has no cycle.";
  frames.push(snap(`Done in ${trees} tree${trees === 1 ? "" : "s"}: ${count.tree} tree, ${count.back} back, ${count.forward} forward and ${count.cross} cross edges. ${cyc}`, undefined, null));
  return { frames, count, trees };
}

const nodeOptions = (s: State) => s.graph.nodes.map((n) => ({ value: n.id, label: n.id }));

/** A random directed graph for practice: a spanning tree pointing away from a random root, then extra edges either way. */
function randomDigraph(rng: Rng, n: number, extra: number): VizGraph {
  const ids = Array.from({ length: n }, (_, i) => String.fromCharCode(65 + i));
  const edges: [string, string][] = [];
  const has = new Set<string>();
  const add = (a: string, b: string) => {
    if (a === b || has.has(`${a}>${b}`)) return;
    has.add(`${a}>${b}`);
    edges.push([a, b]);
  };
  const shuffled = rng.shuffle(ids);
  for (let i = 1; i < n; i++) add(shuffled[rng.int(0, i - 1)], shuffled[i]);
  for (let k = 0; k < extra; k++) add(rng.pick(ids), rng.pick(ids));
  return { nodes: layoutNodes(ids), edges, directed: true, weighted: false };
}

const graphFrame = (g: VizGraph, note: string, start?: string, edge?: [string, string]): VizFrame => ({
  graph: { nodes: g.nodes, edges: g.edges, directed: true, roles: start ? { pivot: [start] } : {}, activeEdges: edge ? [edge] : [] },
  note,
});

const KIND_OPTIONS = ["Tree edge", "Back edge", "Forward edge", "Cross edge"];
const KINDS: EdgeKind[] = ["tree", "back", "forward", "cross"];
const KIND_WHY: Record<EdgeKind, string> = {
  tree: "When DFS looked along it the far end was still white, so DFS went down it: a tree edge.",
  back: "When DFS looked along it the far end was grey, still on the call stack: an edge back to an ancestor, a back edge.",
  forward: "When DFS looked along it the far end was already black and had been found later than the near end: a finished descendant, so a forward edge.",
  cross: "When DFS looked along it the far end was already black and had been found earlier than the near end: neither an ancestor nor a descendant, so a cross edge.",
};

export default defineSim<State, VizGraph>({
  slug: "dfs",
  title: "Depth-first search",
  category: "graphs",
  summary: "Go deep first, stamp discovery and finish times, and sort every edge into tree, back, forward or cross.",
  intro:
    "DFS follows one edge as far as it can, then backs up to the most recent node with an edge left to try. A clock ticks when a node is **discovered** and again when it **finishes**; each node's tag shows `d/f`.\n\nThe filled node is the one being explored and outlined nodes are being looked at. Dark nodes are **grey** in textbook terms (on the call stack), green nodes are **black** (finished), plain nodes are white (not found yet). Tree edges stay lit; the list above the graph logs each edge as T, B, F or C.\n\nEdges are one-way: `A>B` and `A-B` both mean an edge from A to B. Neighbours are tried in alphabetical order.",
  kind: "algorithm",
  keywords: ["depth first", "edge classification", "back edge", "cycle detection", "discovery time", "finish time", "white grey black"],
  complexity: [
    { label: "Time", value: "O(V + E)", note: "Each node is discovered once and each edge is looked along once." },
    { label: "Space", value: "O(V)", note: "The colours, the times and a call stack as deep as the longest path DFS follows." },
    { label: "Cycle test", value: "Back edge", note: "A directed graph has a cycle exactly when DFS finds a back edge." },
  ],
  input: graphInput({
    directed: true,
    weighted: false,
    maxNodes: 9,
    randomNodes: [4, 7],
    default: "A>B, B>D, D>A, A>C, C>D, C>E, E>D, A>E\nA@15/50, B@40/15, C@40/85, D@70/50, E@88/85",
    presets: [
      { label: "All four edge kinds", text: "A>B, B>D, D>A, A>C, C>D, C>E, E>D, A>E\nA@15/50, B@40/15, C@40/85, D@70/50, E@88/85" },
      { label: "No cycle (a DAG)", text: "A>B, A>C, B>D, C>D, D>E, B>E\nA@12/50, B@38/18, C@38/82, D@65/50, E@90/50" },
      { label: "One big cycle", text: "A>B, B>C, C>D, D>E, E>A" },
      { label: "Two pieces", text: "A>B, B>C, C>A, D>E, F\nA@15/25, B@40/15, C@30/60, D@65/30, E@88/60, F@60/85" },
      { label: "One node", text: "A" },
    ],
  }),
  init: (graph) => ({ graph }),
  view: (s) => graphFrame(s.graph, `${s.graph.nodes.length} node${s.graph.nodes.length === 1 ? "" : "s"}, ${s.graph.edges.length} one-way edge${s.graph.edges.length === 1 ? "" : "s"}. Pick a start node and press Run DFS.`),
  snapshot: (s) => formatGraph(s.graph),
  ops: [
    {
      id: "dfs",
      label: "Run DFS",
      params: [{ id: "start", label: "Start", kind: "choice", options: nodeOptions, default: (s) => s.graph.nodes[0]?.id ?? "" }],
      enabled: (s) => s.graph.nodes.length > 0,
      run(s, p) {
        const start = String(p.start);
        const { frames, count } = dfsFrames(s.graph, start);
        const { order } = dfsPlain(s.graph, start);
        return { frames, state: s, result: `order ${order.join(" ")}; ${count.tree} tree, ${count.back} back, ${count.forward} forward, ${count.cross} cross` };
      },
    },
  ],
  code: { dfs: CODE },
  practice: [
    {
      id: "discovery-order",
      label: "Discovery order",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 5 : difficulty === 2 ? 6 : 7;
        const g = randomDigraph(rng, n, rng.int(1, n - 2));
        const start = rng.pick(g.nodes).id;
        const { order } = dfsPlain(g, start);
        const why = `DFS discovers a node, then goes down its first unexplored edge (alphabetically) before its siblings; when a tree is done it restarts at the first white node. Discovery order: ${order.join(" → ")}.`;
        const data = { graph: formatGraph(g), start };
        const frame = graphFrame(g, `Start at ${start}.`, start);
        if (difficulty === 3) return { kind: "text", prompt: `DFS starts at **${start}**, then restarts at white nodes from A to Z. Type the order nodes are **discovered**, separated by spaces.`, answer: [order.join(" ")], explanation: why, frame, data };
        let options = rng.shuffle(order);
        if (options.every((v, i) => v === order[i])) options = [...options.slice(1), options[0]];
        return { kind: "order", prompt: `DFS starts at **${start}**, then restarts at white nodes from A to Z. Put the nodes in the order they are **discovered**.`, options, answer: order, explanation: why, frame, data };
      },
    },
    {
      id: "finish-time",
      label: "Finish time",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 4 : difficulty === 2 ? 5 : 7;
        const g = randomDigraph(rng, n, rng.int(1, n - 1));
        const start = rng.pick(g.nodes).id;
        const { d, f } = dfsPlain(g, start);
        // past easy, skip the start: its finish time is often just 2n
        const ids = g.nodes.map((x) => x.id).filter((id) => difficulty === 1 || id !== start);
        const x = rng.pick(ids);
        return {
          kind: "number",
          prompt: `DFS starts at **${start}** with the clock at 0, ticking once when a node is discovered and once when it finishes. Neighbours go A to Z. What is **${x}**'s finish time?`,
          answer: f[x],
          explanation: `${x} is discovered at time ${d[x]}. Every node DFS discovers below it gets two ticks before ${x} can finish, so ${x} finishes at time ${f[x]}.`,
          frame: graphFrame(g, `Start at ${start}.`, start),
          data: { graph: formatGraph(g), start, node: x },
        };
      },
    },
    {
      id: "edge-kind",
      label: "Classify an edge",
      generate(rng, difficulty): VizQuestion {
        const want: EdgeKind[] = difficulty === 1 ? ["tree", "back"] : difficulty === 2 ? ["back", "forward", "cross"] : ["forward", "cross"];
        let g = randomDigraph(rng, 6, 4);
        let start = "A";
        let pick: { from: string; to: string; kind: EdgeKind } | undefined;
        for (let tries = 0; tries < 40 && !pick; tries++) {
          g = randomDigraph(rng, difficulty === 1 ? 5 : 6, rng.int(2, 5));
          start = rng.pick(g.nodes).id;
          const hits = dfsPlain(g, start).edges.filter((e) => want.includes(e.kind));
          if (hits.length) pick = rng.pick(hits);
        }
        if (!pick) {
          // the four-kinds preset always has one of each
          g = { nodes: layoutNodes(["A", "B", "C", "D", "E"]), edges: [["A", "B"], ["B", "D"], ["D", "A"], ["A", "C"], ["C", "D"], ["C", "E"], ["E", "D"], ["A", "E"]], directed: true, weighted: false };
          start = "A";
          pick = dfsPlain(g, start).edges.find((e) => e.kind === want[0])!;
        }
        const { d } = dfsPlain(g, start);
        return {
          kind: "choice",
          prompt: `DFS starts at **${start}** (restarting at white nodes from A to Z, neighbours A to Z). What kind of edge is **${pick.from}>${pick.to}**?`,
          options: KIND_OPTIONS,
          answer: KINDS.indexOf(pick.kind),
          explanation: `${KIND_WHY[pick.kind]} (${pick.from} was discovered at time ${d[pick.from]}, ${pick.to} at time ${d[pick.to]}.)`,
          frame: graphFrame(g, `Start at ${start}; the edge ${pick.from}>${pick.to} is lit.`, start, [pick.from, pick.to]),
          data: { graph: formatGraph(g), start, from: pick.from, to: pick.to },
        };
      },
    },
  ],
});
