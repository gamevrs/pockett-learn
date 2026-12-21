import type { Roles } from "../../../../learn/widgets/iv/model.ts";
import { adjacency, formatGraph, graphInput, layoutNodes } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizGraph, type VizInput, type VizQuestion } from "../../types.ts";

/**
 * Bridges and cut vertices (articulation points) of an undirected graph, from one DFS. Every node gets a discovery
 * number and a low value: the smallest discovery number its DFS subtree can reach with one back edge. A tree edge
 * u-v is a bridge when low[v] > disc[u]; a non-root u is a cut vertex when some child v has low[v] >= disc[u]; the
 * root is one when it has two or more DFS children. Nodes and neighbours go in alphabetical order.
 */

type State = { graph: VizGraph };

const MAX_NODES = 10;

const CODE = [
  "for each node u not yet visited: dfs(u, none)",
  "dfs(u, parent): disc[u] = low[u] = next number",
  "  for each neighbour v of u:",
  "    if v is not visited: dfs(v, u)",
  "      low[u] = min(low[u], low[v])",
  "      if low[v] > disc[u]: u-v is a bridge",
  "      if low[v] >= disc[u] and u is no root: cut u",
  "    else if v != parent: low[u] = min(low[u], disc[v])",
  "  a root with 2 or more DFS children is a cut vertex",
];

const ids = (g: VizGraph) => g.nodes.map((n) => n.id).sort();
const edgeName = (a: string, b: string) => (a < b ? `${a}-${b}` : `${b}-${a}`);

/** The DFS without frames: discovery numbers, low values, bridges (as "A-B", sorted) and cut vertices (sorted). */
export function lowLinkPlain(g: VizGraph) {
  const adj = adjacency(g);
  const disc: Record<string, number> = {};
  const low: Record<string, number> = {};
  const bridges: string[] = [];
  const cuts = new Set<string>();
  let counter = 1;
  const dfs = (u: string, parent: string | null) => {
    disc[u] = low[u] = counter++;
    let children = 0;
    for (const { to: v } of adj.get(u) ?? []) {
      if (disc[v] === undefined) {
        children++;
        dfs(v, u);
        low[u] = Math.min(low[u], low[v]);
        if (low[v] > disc[u]) bridges.push(edgeName(u, v));
        if (parent !== null && low[v] >= disc[u]) cuts.add(u);
      } else if (v !== parent) low[u] = Math.min(low[u], disc[v]);
    }
    if (parent === null && children >= 2) cuts.add(u);
  };
  for (const u of ids(g)) if (disc[u] === undefined) dfs(u, null);
  return { disc, low, bridges: bridges.sort(), cuts: [...cuts].sort() };
}

const describe = (bridges: string[], cuts: string[]) => `bridges: ${bridges.join(" ") || "none"} | cut vertices: ${cuts.join(" ") || "none"}`;

function dfsFrames(g: VizGraph): { frames: VizFrame[]; bridges: string[]; cuts: string[] } {
  const adj = adjacency(g);
  const disc: Record<string, number> = {};
  const low: Record<string, number> = {};
  const bridges: [string, string][] = [];
  const cuts = new Set<string>();
  const calls: string[] = [];
  const finished: string[] = [];
  const frames: VizFrame[] = [];
  let counter = 1;
  const badges = () => Object.fromEntries(Object.keys(disc).map((v) => [v, `${disc[v]}/${low[v]}`]));
  const snap = (note: string, line: number, u: string | null, extra: { v?: string } = {}): VizFrame => {
    const cutList = [...cuts];
    const roles: Roles<string> = {
      found: cutList,
      compare: extra.v ? [extra.v] : [],
      pivot: calls.filter((x) => x !== u && x !== extra.v),
      sorted: finished,
    };
    return {
      graph: {
        nodes: g.nodes,
        edges: g.edges,
        directed: false,
        active: u && !cuts.has(u) ? [u] : [],
        activeEdges: [...bridges, ...(u && extra.v ? [[u, extra.v] as [string, string]] : [])],
        roles,
        badges: badges(),
      },
      stacks: [{ label: "Calls", kind: "stack", items: calls.slice() }],
      vars: { u: u ?? "–", bridges: bridges.length, cuts: cutList.sort().join(" ") || "–" },
      line,
      note,
    };
  };
  frames.push(snap("One DFS. Each node gets a tag disc/low: when it was discovered, and the earliest discovery its subtree can reach by one back edge.", 1, null));
  const dfs = (u: string, parent: string | null) => {
    disc[u] = low[u] = counter++;
    calls.push(u);
    frames.push(snap(`Discover ${u}: disc = low = ${disc[u]}.${parent === null ? ` ${u} is the root of this DFS tree.` : ""}`, 2, u));
    let children = 0;
    const ns = adj.get(u) ?? [];
    if (!ns.length) frames.push(snap(`${u} has no neighbours.`, 3, u));
    for (const { to: v } of ns) {
      if (disc[v] === undefined) {
        children++;
        frames.push(snap(`${v} is new: walk the tree edge ${u}-${v}.`, 4, u, { v }));
        dfs(v, u);
        const before = low[u];
        low[u] = Math.min(low[u], low[v]);
        frames.push(snap(low[u] < before ? `Back at ${u}: ${v}'s subtree reaches disc ${low[v]}, so low[${u}] drops to ${low[u]}.` : `Back at ${u}: low[${v}] = ${low[v]} doesn't beat low[${u}] = ${low[u]}.`, 5, u, { v }));
        if (low[v] > disc[u]) {
          bridges.push([u, v]);
          if (parent !== null) cuts.add(u);
          frames.push(snap(`low[${v}] = ${low[v]} > disc[${u}] = ${disc[u]}: nothing under ${v} gets back to ${u} or above, so ${u}-${v} is a **bridge**${parent !== null ? ` and ${u} is a cut vertex` : ""}.`, 6, u, { v }));
        } else if (low[v] === disc[u] && parent !== null) {
          cuts.add(u);
          frames.push(snap(`low[${v}] = disc[${u}] = ${disc[u]}: ${v}'s subtree climbs back only as far as ${u}, so removing ${u} cuts it off: ${u} is a **cut vertex**.`, 7, u, { v }));
        } else if (low[v] === disc[u]) {
          frames.push(snap(`low[${v}] = disc[${u}]: ${v}'s subtree loops back to ${u} itself, so ${u}-${v} is not a bridge. ${u} is the root: its rule comes at the end.`, 7, u, { v }));
        } else {
          frames.push(snap(`low[${v}] = ${low[v]} < disc[${u}] = ${disc[u]}: ${v}'s subtree has a back edge above ${u}, so ${u}-${v} is no bridge and ${u} doesn't cut it off.`, 6, u, { v }));
        }
      } else if (v === parent) {
        frames.push(snap(`${v} is ${u}'s parent: that is the tree edge we came in on, not a back edge.`, 8, u, { v }));
      } else if (disc[v] > disc[u]) {
        frames.push(snap(`${v} was discovered after ${u}, inside its subtree: this back edge was already counted from ${v}'s end.`, 8, u, { v }));
      } else {
        const before = low[u];
        low[u] = Math.min(low[u], disc[v]);
        frames.push(snap(low[u] < before ? `${v} is already discovered (disc ${disc[v]}): a back edge, so low[${u}] drops to ${low[u]}.` : `Back edge to ${v}, but disc[${v}] = ${disc[v]} is not below low[${u}] = ${low[u]}.`, 8, u, { v }));
      }
    }
    calls.pop();
    finished.push(u);
    if (parent === null) {
      if (children >= 2) cuts.add(u);
      frames.push(snap(children >= 2 ? `Root ${u} has ${children} DFS children: they only connect through ${u}, so ${u} is a cut vertex.` : `Root ${u} has ${children === 0 ? "no DFS children" : "one DFS child"}, so removing it disconnects nothing: not a cut vertex.`, 9, u));
    }
  };
  for (const u of ids(g)) {
    if (disc[u] !== undefined) continue;
    if (counter > 1) frames.push(snap(`${u} was never reached: start a new DFS tree there.`, 1, null, { v: u }));
    dfs(u, null);
  }
  const b = bridges.map(([x, y]) => edgeName(x, y)).sort();
  const c = [...cuts].sort();
  frames.push({
    ...snap(`Done: ${b.length ? `bridge${b.length === 1 ? "" : "s"} ${b.join(", ")}` : "no bridges"}, and ${c.length ? `cut vert${c.length === 1 ? "ex" : "ices"} ${c.join(", ")}` : "no cut vertices"}. Lit edges are the bridges.`, 9, null),
    line: undefined,
  });
  return { frames, bridges: b, cuts: c };
}

// ── input ──

/** A graph built from cycles and single edges hung on existing nodes, so it has both bridges and cycles. */
function randomBlocks(rng: Rng, n: number): VizGraph {
  const names = rng.shuffle(Array.from({ length: n }, (_, i) => String.fromCharCode(65 + i)));
  const edges: [string, string][] = [];
  const has = new Set<string>();
  const add = (a: string, b: string) => {
    if (a === b || has.has(edgeName(a, b))) return;
    has.add(edgeName(a, b));
    edges.push([a, b]);
  };
  let used = 1;
  while (used < n) {
    const anchor = names[rng.int(0, used - 1)];
    const size = Math.min(n - used, rng.pick([1, 1, 2, 2, 3]));
    if (size === 1 || rng.chance(0.25)) {
      add(anchor, names[used]);
      used++;
      continue;
    }
    // a cycle through the anchor and `size` new nodes
    let prev = anchor;
    for (let k = 0; k < size; k++) {
      add(prev, names[used + k]);
      prev = names[used + k];
    }
    add(prev, anchor);
    used += size;
  }
  if (rng.chance(0.3)) add(rng.pick(names), rng.pick(names));
  return { nodes: layoutNodes(names.slice().sort()), edges, directed: false, weighted: false };
}

const base = graphInput({
  directed: false,
  weighted: false,
  maxNodes: MAX_NODES,
  default: "A-B, B-C, C-A, C-D, D-E, E-F, F-D, F-G\nA@10/25, B@10/80, C@32/52, D@56/52, E@72/15, F@80/72, G@95/40",
  presets: [
    { label: "Two loops and a tail", text: "A-B, B-C, C-A, C-D, D-E, E-F, F-D, F-G\nA@10/25, B@10/80, C@32/52, D@56/52, E@72/15, F@80/72, G@95/40" },
    { label: "A tree: every edge is a bridge", text: "A-B, A-C, B-D, B-E, C-F\nA@50/12, B@28/50, C@72/50, D@15/88, E@40/88, F@72/88" },
    { label: "A cycle: none at all", text: "A-B, B-C, C-D, D-E, E-A" },
    { label: "Bow tie (one cut, no bridge)", text: "A-B, B-C, C-A, C-D, D-E, E-C\nA@12/20, B@12/85, C@50/52, D@88/20, E@88/85" },
    { label: "Two pieces", text: "A-B, B-C, D-E, E-F, F-D, G\nA@10/30, B@30/70, C@50/30, D@65/80, E@90/80, F@78/30, G@40/90" },
  ],
});

const input: VizInput<VizGraph> = { ...base, random: (rng) => formatGraph(randomBlocks(rng, rng.int(5, 8)), false) };

const graphFrame = (g: VizGraph, note: string, roles: Roles<string> = {}): VizFrame => ({ graph: { nodes: g.nodes, edges: g.edges, directed: false, roles }, note });

export default defineSim<State, VizGraph>({
  slug: "bridges-articulation",
  title: "Bridges and cut vertices",
  category: "graphs",
  summary: "Find the edges and nodes whose removal splits a graph, with one DFS and low values.",
  intro:
    "A **bridge** is an edge whose removal disconnects the graph; a **cut vertex** (articulation point) is a node whose removal does. One DFS finds them all.\n\nEach tag is `disc/low`: when the node was discovered, and the earliest discovery its subtree can reach through a single back edge. If a child's subtree can't climb above its parent, the parent cuts it off. Dark nodes are on the DFS call stack, highlighted nodes are cut vertices, and lit edges are bridges (plus the edge being looked at).",
  kind: "algorithm",
  keywords: ["articulation point", "cut vertex", "bridge", "cut edge", "low link", "biconnected", "tarjan"],
  complexity: [
    { label: "Time", value: "O(V + E)", note: "One DFS; each edge is looked at once from each end." },
    { label: "Space", value: "O(V)", note: "disc and low per node, plus the recursion stack." },
    { label: "Brute force", value: "O(E · (V + E))", note: "Remove each edge and recount the components: much slower." },
  ],
  input,
  init: (graph) => ({ graph }),
  view: (s) => graphFrame(s.graph, `${s.graph.nodes.length} nodes, ${s.graph.edges.length} edges. Run the DFS to find bridges and cut vertices.`),
  snapshot: (s) => formatGraph(s.graph),
  ops: [
    {
      id: "run",
      label: "Find bridges and cuts",
      code: "run",
      run(s) {
        const { frames, bridges, cuts } = dfsFrames(s.graph);
        return { frames, state: s, result: describe(bridges, cuts) };
      },
    },
  ],
  code: { run: CODE },
  practice: [
    {
      id: "count-bridges",
      label: "How many bridges",
      generate(rng, difficulty): VizQuestion {
        const g = randomBlocks(rng, difficulty === 1 ? 5 : difficulty === 2 ? 7 : 9);
        const { bridges } = lowLinkPlain(g);
        return {
          kind: "number",
          prompt: "How many **bridges** does this graph have? A bridge is an edge whose removal splits the graph into more pieces.",
          answer: bridges.length,
          explanation: bridges.length
            ? `An edge on a cycle always has a way around it, so only edges on no cycle are bridges: ${bridges.join(", ")}. That makes ${bridges.length}.`
            : "Every edge lies on some cycle, so there is always a way around it: no bridges.",
          frame: graphFrame(g, "Which edges lie on no cycle?"),
          data: { graph: formatGraph(g) },
        };
      },
    },
    {
      id: "cut-vertices",
      label: "List the cut vertices",
      generate(rng, difficulty): VizQuestion {
        const g = randomBlocks(rng, difficulty === 1 ? 5 : difficulty === 2 ? 7 : 9);
        const { cuts } = lowLinkPlain(g);
        return {
          kind: "text",
          prompt: "Which nodes are **cut vertices** (removing the node and its edges leaves more pieces)? Type them in alphabetical order separated by spaces, or `none`.",
          answer: [cuts.join(" ") || "none"],
          explanation: cuts.length
            ? `Each of ${cuts.join(", ")} is the only link between two parts: remove it and they fall apart. Every other node has its neighbours still joined without it.`
            : "Removing any one node leaves the rest joined, so there are none.",
          frame: graphFrame(g, "Which nodes hold two parts together?"),
          data: { graph: formatGraph(g) },
        };
      },
    },
    {
      id: "low-value",
      label: "A node's low value",
      generate(rng, difficulty): VizQuestion {
        const g = randomBlocks(rng, difficulty === 1 ? 5 : difficulty === 2 ? 6 : 8);
        const { disc, low } = lowLinkPlain(g);
        const names = ids(g);
        const lower = names.filter((v) => low[v] < disc[v]);
        const x = lower.length && (difficulty > 1 || rng.chance(0.7)) ? rng.pick(lower) : rng.pick(names);
        return {
          kind: "number",
          prompt: `Run the DFS from A (discovery numbers start at 1, neighbours in alphabetical order). What is **low[${x}]**?`,
          answer: low[x],
          explanation: `The discovery numbers are ${names.map((v) => `${v}=${disc[v]}`).join(", ")}. low[${x}] is the smallest of disc[${x}] and the disc of any node reached by one back edge from ${x}'s subtree: ${low[x]}.`,
          frame: graphFrame(g, `low[${x}]?`, { pivot: [x] }),
          data: { graph: formatGraph(g), node: x },
        };
      },
    },
  ],
});
