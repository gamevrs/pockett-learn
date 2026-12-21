import { adjacency, formatGraph, graphInput } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizGraph, type VizQuestion } from "../../types.ts";

/**
 * Topological sort of a directed graph, two ways. Kahn's algorithm keeps each node's in-degree and a queue of nodes
 * with none left: output the front node, then remove its edges. The DFS way puts each node at the front of the list as
 * it finishes. Both detect a cycle: Kahn's gets stuck with nodes left over, DFS meets a grey node (a back edge).
 * The queue starts in alphabetical order, neighbours are tried A to Z, and the DFS outer loop goes A to Z.
 */

type State = { graph: VizGraph };
type Method = "kahn" | "dfs";

const CODE: Record<Method, string[]> = {
  kahn: [
    "in[v] = number of edges into v, for every node v",
    "queue = the nodes with in[v] == 0, A to Z",
    "while the queue is not empty:",
    "  u = take from the front; append u to order",
    "  for each edge u -> v, v from A to Z:",
    "    in[v] -= 1",
    "    if in[v] == 0: add v to the back of the queue",
    "if order is missing nodes: there is a cycle",
  ],
  dfs: [
    "for each node s from A to Z:",
    "  if s is white: visit(s)",
    "visit(u): u turns grey",
    "  for each edge u -> v, v from A to Z:",
    "    if v is grey: a cycle, so no order exists",
    "    if v is white: visit(v)",
    "  u turns black; put u at the front of order",
  ],
};

const ids = (g: VizGraph) => g.nodes.map((n) => n.id);
const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Kahn's algorithm without frames: the order, and the nodes never output (non-empty exactly when there is a cycle). */
export function kahnPlain(g: VizGraph) {
  const adj = adjacency(g);
  const indeg: Record<string, number> = Object.fromEntries(ids(g).map((id) => [id, 0]));
  for (const [, b] of g.edges) indeg[b]++;
  const queue = ids(g).filter((id) => indeg[id] === 0).sort(byId);
  const order: string[] = [];
  while (queue.length) {
    const u = queue.shift()!;
    order.push(u);
    for (const { to } of adj.get(u) ?? []) if (--indeg[to] === 0) queue.push(to);
  }
  return { order, left: ids(g).filter((id) => !order.includes(id)).sort(byId) };
}

/** The DFS method without frames: the order (reverse finish order), or the first cycle found. */
export function dfsTopoPlain(g: VizGraph): { order: string[]; cycle: string[] | null } {
  const adj = adjacency(g);
  const colour: Record<string, number> = Object.fromEntries(ids(g).map((id) => [id, 0]));
  const stack: string[] = [];
  const order: string[] = [];
  let cycle: string[] | null = null;
  const visit = (u: string) => {
    colour[u] = 1;
    stack.push(u);
    for (const { to: v } of adj.get(u) ?? []) {
      if (cycle) return;
      if (colour[v] === 1) {
        cycle = stack.slice(stack.indexOf(v));
        return;
      }
      if (colour[v] === 0) visit(v);
    }
    if (cycle) return;
    colour[u] = 2;
    stack.pop();
    order.unshift(u);
  };
  for (const s of ids(g).sort(byId)) if (!cycle && colour[s] === 0) visit(s);
  return { order, cycle };
}

function kahnFrames(g: VizGraph): VizFrame[] {
  const adj = adjacency(g);
  const indeg: Record<string, number> = Object.fromEntries(ids(g).map((id) => [id, 0]));
  for (const [, b] of g.edges) indeg[b]++;
  const queue: string[] = [];
  const order: string[] = [];
  const frames: VizFrame[] = [];
  const badges = () => Object.fromEntries(ids(g).map((id) => [id, order.includes(id) ? `#${order.indexOf(id) + 1}` : `in=${indeg[id]}`]));
  const snap = (note: string, line: number | undefined, u: string | null, extra: { look?: string; edge?: [string, string]; stuck?: string[] } = {}): VizFrame => ({
    graph: {
      nodes: g.nodes,
      edges: g.edges,
      directed: true,
      active: u ? [u] : [],
      activeEdges: extra.edge ? [extra.edge] : [],
      roles: { removed: extra.stuck ?? [], compare: extra.look ? [extra.look] : [], pivot: queue.filter((x) => x !== extra.look), sorted: order.filter((x) => x !== u) },
      badges: badges(),
    },
    array: order.slice(),
    stacks: [{ label: "Queue", kind: "queue", items: queue.slice() }],
    vars: { output: order.length, left: g.nodes.length - order.length },
    line,
    note,
  });
  frames.push(snap(`Count each node's incoming edges: the tag shows its in-degree. A node can go out once nothing has to come before it.`, 1, null));
  queue.push(...ids(g).filter((id) => indeg[id] === 0).sort(byId));
  frames.push(snap(queue.length ? `${queue.join(", ")} ${queue.length === 1 ? "has" : "have"} in-degree 0: nothing must come first, so ${queue.length === 1 ? "it starts" : "they start"} the queue.` : `Every node has an incoming edge, so the queue starts empty: some edges must form a cycle.`, 2, null));
  while (queue.length) {
    const u = queue.shift()!;
    order.push(u);
    frames.push(snap(`Take ${u} from the front and output it as number ${order.length}. Its edges no longer hold anything back.`, 4, u));
    for (const { to: v } of adj.get(u) ?? []) {
      indeg[v]--;
      if (indeg[v] === 0) {
        queue.push(v);
        frames.push(snap(`Remove ${u}>${v}: ${v}'s in-degree drops to 0. Everything before ${v} is placed, so ${v} joins the back of the queue.`, 7, u, { look: v, edge: [u, v] }));
      } else frames.push(snap(`Remove ${u}>${v}: ${v}'s in-degree drops to ${indeg[v]}. It still waits for ${indeg[v]} more node${indeg[v] === 1 ? "" : "s"}.`, 6, u, { look: v, edge: [u, v] }));
    }
  }
  const left = ids(g).filter((id) => !order.includes(id));
  frames.push(
    left.length
      ? snap(`Stuck: the queue is empty, but ${left.join(", ")} ${left.length === 1 ? "is" : "are"} still waiting. ${left.length === 1 ? "It is" : "Each is"} on a cycle or after one: no order exists.`, 8, null, { stuck: left })
      : snap(`Every node is out: ${order.join(" ")}. Each edge points from an earlier node to a later one.`, 8, null),
  );
  return frames;
}

function dfsFrames(g: VizGraph): VizFrame[] {
  const adj = adjacency(g);
  const colour: Record<string, number> = Object.fromEntries(ids(g).map((id) => [id, 0]));
  const stack: string[] = [];
  const order: string[] = [];
  const frames: VizFrame[] = [];
  let cycle: string[] | null = null;
  const snap = (note: string, line: number | undefined, u: string | null, extra: { look?: string; edge?: [string, string]; added?: boolean } = {}): VizFrame => {
    const loop = cycle ?? [];
    const loopEdges = loop.map((x, i) => [x, loop[(i + 1) % loop.length]] as [string, string]);
    return {
      graph: {
        nodes: g.nodes,
        edges: g.edges,
        directed: true,
        active: u && !cycle ? [u] : [],
        activeEdges: cycle ? loopEdges : extra.edge ? [extra.edge] : [],
        roles: { removed: loop, compare: extra.look ? [extra.look] : [], pivot: stack.filter((x) => x !== u), sorted: order },
        badges: Object.fromEntries(order.map((x, i) => [x, `#${i + 1}`])),
      },
      array: order.slice(),
      roles: extra.added ? { swap: [0] } : {},
      stacks: [{ label: "Call stack", kind: "stack", items: stack.slice() }],
      vars: { finished: order.length, left: g.nodes.length - order.length },
      line,
      note,
    };
  };
  const visit = (u: string) => {
    colour[u] = 1;
    stack.push(u);
    frames.push(snap(`Visit ${u}: it turns grey (in progress) until everything reachable from it is placed.`, 3, u));
    for (const { to: v } of adj.get(u) ?? []) {
      if (colour[v] === 1) {
        cycle = stack.slice(stack.indexOf(v));
        frames.push(snap(`${v} is grey, still in progress, so ${u}>${v} leads back into the current path: the cycle ${[...cycle, v].join(" → ")}. No order can put each of these before the next.`, 5, u, { look: v, edge: [u, v] }));
        return;
      }
      if (colour[v] === 2) {
        frames.push(snap(`${v} is already finished and in the list. ${u} finishes later, so it will land in front of ${v} anyway.`, 4, u, { look: v, edge: [u, v] }));
        continue;
      }
      frames.push(snap(`${v} is white: visit it first, because it must end up after ${u}.`, 6, u, { look: v, edge: [u, v] }));
      visit(v);
      if (cycle) return;
    }
    colour[u] = 2;
    stack.pop();
    order.unshift(u);
    frames.push(snap(`${u} is finished: everything after it is already in the list, so ${u} goes at the front.`, 7, u, { added: true }));
  };
  frames.push(snap(`Run DFS from each white node, A to Z. A node goes at the front of the list when it finishes, after everything it points to.`, 1, null));
  for (const s of ids(g).sort(byId)) {
    if (cycle) break;
    if (colour[s] !== 0) continue;
    if (order.length) frames.push(snap(`${s} is still white: start a new search there.`, 2, null, { look: s }));
    visit(s);
  }
  if (cycle) {
    const c = cycle as string[];
    frames.push(snap(`Cycle found: ${[...c, c[0]].join(" → ")}. A topological order does not exist.`, undefined, null));
  } else frames.push(snap(`Done: ${order.join(" ")}. Reversed finish order puts every edge's start before its end.`, undefined, null));
  return frames;
}

/**
 * A random graph that is usually a DAG: nodes get a random rank and edges point from lower to higher rank, laid out
 * left to right by longest path. With probability `cyclic` one edge points backwards and makes a cycle.
 */
function randomDag(rng: Rng, n: number, cyclic: number): VizGraph {
  const names = Array.from({ length: n }, (_, i) => String.fromCharCode(65 + i));
  const rank = rng.shuffle(names);
  const edges: [string, string][] = [];
  const has = new Set<string>();
  const add = (a: string, b: string) => {
    if (a === b || has.has(`${a}>${b}`) || has.has(`${b}>${a}`)) return false;
    has.add(`${a}>${b}`);
    edges.push([a, b]);
    return true;
  };
  // every node after the first gets an edge from an earlier one, so the picture is one piece
  for (let i = 1; i < n; i++) add(rank[rng.int(0, i - 1)], rank[i]);
  for (let k = rng.int(1, Math.max(1, n - 2)); k > 0; k--) {
    const i = rng.int(0, n - 2);
    add(rank[i], rank[rng.int(i + 1, n - 1)]);
  }
  if (rng.chance(cyclic) && n >= 3) {
    // an edge from a node back to one of its ancestors (not a direct parent) always closes a cycle
    for (let tries = 0; tries < 10; tries++) {
      const v = rank[rng.int(2, n - 1)];
      const anc = new Set<string>();
      const up = (x: string) => {
        for (const [a, b] of edges) {
          if (b !== x || anc.has(a)) continue;
          anc.add(a);
          up(a);
        }
      };
      up(v);
      const far = [...anc].filter((a) => !has.has(`${a}>${v}`)).sort(byId);
      if (far.length && add(v, rng.pick(far))) break;
    }
  }
  // longest-path layers along the rank order (back edges ignored)
  const layer: Record<string, number> = {};
  for (const v of rank) layer[v] = Math.max(0, ...edges.filter(([a, b]) => b === v && rank.indexOf(a) < rank.indexOf(v)).map(([a]) => layer[a] + 1));
  const depth = Math.max(...Object.values(layer));
  const nodes = names.map((id) => {
    const same = rank.filter((v) => layer[v] === layer[id]);
    const k = same.indexOf(id);
    return { id, x: depth ? Math.round(10 + (80 * layer[id]) / depth) : 50, y: Math.round(((k + 1) * 100) / (same.length + 1)) };
  });
  return { nodes, edges, directed: true, weighted: false };
}

const base = graphInput({
  directed: true,
  weighted: false,
  maxNodes: 9,
  default: "A>C, B>C, C>D, B>E, E>D, D>F\nA@10/25, B@10/75, C@40/25, E@40/75, D@68/50, F@90/50",
  presets: [
    { label: "Course plan", text: "A>C, B>C, C>D, B>E, E>D, D>F\nA@10/25, B@10/75, C@40/25, E@40/75, D@68/50, F@90/50" },
    { label: "A chain", text: "A>B, B>C, C>D, D>E\nA@10/50, B@30/50, C@50/50, D@70/50, E@90/50" },
    { label: "Has a cycle", text: "A>B, B>C, C>D, D>B, A>E, E>D\nA@10/50, B@38/20, C@70/20, D@70/80, E@38/80" },
    { label: "No edges", text: "C, A, B" },
    { label: "One node", text: "A" },
  ],
});

export default defineSim<State, VizGraph>({
  slug: "topological-sort",
  title: "Topological sort",
  category: "graphs",
  summary: "Order a directed graph so every edge points forward, with Kahn's queue or DFS finish times.",
  intro:
    "A topological order lists the nodes so that every edge goes from an earlier node to a later one: prerequisites before courses, build steps before what needs them. It exists exactly when the graph has no cycle.\n\n**Kahn's algorithm** tags each node with its in-degree and outputs nodes that have none left, from a queue. The **DFS** way puts each node at the front of the list as it finishes. Dark nodes are in the queue (or in progress), green ones are placed, and the row above the graph is the order so far.",
  kind: "algorithm",
  keywords: ["topo sort", "kahn", "in-degree", "dag", "dependency order", "cycle detection", "scheduling"],
  complexity: [
    { label: "Time", value: "O(V + E)", note: "Both methods touch each node and each edge once." },
    { label: "Space", value: "O(V)", note: "In-degrees and the queue, or colours and the call stack." },
    { label: "Exists when", value: "No cycle", note: "Kahn's ends with nodes left over; DFS meets a grey node." },
  ],
  input: { ...base, random: (rng: Rng) => formatGraph(randomDag(rng, rng.int(4, 8), 0.25)) },
  init: (graph) => ({ graph }),
  view: (s) => ({
    graph: { nodes: s.graph.nodes, edges: s.graph.edges, directed: true },
    note: `${s.graph.nodes.length} node${s.graph.nodes.length === 1 ? "" : "s"}, ${s.graph.edges.length} edge${s.graph.edges.length === 1 ? "" : "s"}. Choose Kahn's queue or DFS and press Sort.`,
  }),
  snapshot: (s) => formatGraph(s.graph),
  ops: [
    {
      id: "sort",
      label: "Sort",
      params: [
        {
          id: "method",
          label: "Method",
          kind: "choice",
          options: [
            { value: "kahn", label: "Kahn's (in-degree queue)" },
            { value: "dfs", label: "DFS finish order" },
          ],
          default: "kahn",
        },
      ],
      code: (p) => (p.method === "dfs" ? "dfs" : "kahn"),
      enabled: (s) => s.graph.nodes.length > 0,
      run(s, p) {
        if (p.method === "dfs") {
          const { order, cycle } = dfsTopoPlain(s.graph);
          return { frames: dfsFrames(s.graph), state: s, result: cycle ? `cycle ${cycle.join(" ")}` : `order ${order.join(" ")}` };
        }
        const { order, left } = kahnPlain(s.graph);
        return { frames: kahnFrames(s.graph), state: s, result: left.length ? `cycle: ${left.join(" ")} never output` : `order ${order.join(" ")}` };
      },
    },
  ],
  code: CODE,
  practice: [
    {
      id: "kahn-order",
      label: "Kahn's output order",
      generate(rng, difficulty): VizQuestion {
        const g = randomDag(rng, difficulty === 1 ? 4 : difficulty === 2 ? 6 : 7, 0);
        const { order } = kahnPlain(g);
        const why = `The queue starts with the in-degree 0 nodes from A to Z. Each node taken from the front lowers its neighbours' in-degrees (A to Z), and a neighbour that reaches 0 joins the back. Output: ${order.join(" → ")}.`;
        const prompt = "Kahn's algorithm, with the starting queue in alphabetical order, a first-in first-out queue, and neighbours handled A to Z.";
        const frame: VizFrame = { graph: { nodes: g.nodes, edges: g.edges, directed: true }, note: "Edges point from what must come first." };
        const data = { graph: formatGraph(g) };
        if (difficulty === 3) return { kind: "text", prompt: `${prompt} Type the output order, separated by spaces.`, answer: [order.join(" ")], explanation: why, frame, data };
        let options = rng.shuffle(order);
        if (options.every((v, i) => v === order[i])) options = [...options.slice(1), options[0]];
        return { kind: "order", prompt: `${prompt} Put the nodes in the order it outputs them.`, options, answer: order, explanation: why, frame, data };
      },
    },
    {
      id: "valid-order",
      label: "Spot the valid order",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 4 : difficulty === 2 ? 5 : 6;
        let g = randomDag(rng, n, 0);
        // a valid order picked at random: repeatedly take any node with no unplaced predecessor
        const randomTopo = (): string[] => {
          const out: string[] = [];
          const rest = new Set(ids(g));
          while (rest.size) {
            const free = [...rest].filter((v) => !g.edges.some(([a, b]) => b === v && rest.has(a))).sort(byId);
            const v = rng.pick(free);
            out.push(v);
            rest.delete(v);
          }
          return out;
        };
        const broken = (o: string[]) => g.edges.find(([a, b]) => o.indexOf(a) > o.indexOf(b));
        let good = randomTopo();
        const wrong: string[][] = [];
        for (let tries = 0; tries < 60 && wrong.length < 3; tries++) {
          if (tries === 30) {
            g = randomDag(rng, n, 0);
            good = randomTopo();
            wrong.length = 0;
          }
          // swap the two ends of one edge (harder: an edge whose ends sit next to each other)
          const o = good.slice();
          const adjacentEdges = g.edges.filter(([a, b]) => Math.abs(o.indexOf(a) - o.indexOf(b)) === 1);
          const [a, b] = difficulty === 3 && adjacentEdges.length ? rng.pick(adjacentEdges) : rng.pick(g.edges);
          const [i, j] = [o.indexOf(a), o.indexOf(b)];
          [o[i], o[j]] = [o[j], o[i]];
          if (broken(o) && !wrong.some((w) => w.join() === o.join())) wrong.push(o);
        }
        // fallback: random shuffles (the graph is connected with n - 1 >= 3 edges, so most shuffles break one)
        for (let tries = 0; tries < 400 && wrong.length < 3; tries++) {
          const o = rng.shuffle(good);
          if (broken(o) && !wrong.some((w) => w.join() === o.join())) wrong.push(o);
        }
        const all = rng.shuffle([good, ...wrong.slice(0, 3)]);
        const options = all.map((o) => o.join(" "));
        const answer = all.indexOf(good);
        const reasons = all.filter((o) => o !== good).map((o) => {
          const [a, b] = broken(o)!;
          return `${o.join(" ")} puts ${b} before ${a}, but ${a}>${b} is an edge`;
        });
        return {
          kind: "choice",
          prompt: "Which of these is a valid topological order of the graph?",
          options,
          answer,
          explanation: `In a topological order every edge points forward. ${options[answer]} does that. The others break an edge: ${reasons.join("; ")}.`,
          frame: { graph: { nodes: g.nodes, edges: g.edges, directed: true }, note: "Every edge must point from an earlier node to a later one." },
          data: { graph: formatGraph(g), options },
        };
      },
    },
    {
      id: "dfs-order",
      label: "DFS finish order",
      generate(rng, difficulty): VizQuestion {
        const g = randomDag(rng, difficulty === 1 ? 4 : difficulty === 2 ? 5 : 7, 0);
        const { order } = dfsTopoPlain(g);
        return {
          kind: "text",
          prompt: "Topological sort by DFS: start a search at each white node from A to Z, try neighbours A to Z, and put each node at the **front** of the list when it finishes. Type the final list, separated by spaces.",
          answer: [order.join(" ")],
          explanation: `A node finishes only after everything it points to has finished, so putting finished nodes at the front keeps every edge pointing forward. Reading the finishes backwards gives ${order.join(" ")}.`,
          frame: { graph: { nodes: g.nodes, edges: g.edges, directed: true }, note: "Edges point from what must come first." },
          data: { graph: formatGraph(g) },
        };
      },
    },
    {
      id: "stuck-count",
      label: "Nodes Kahn's can't place",
      generate(rng, difficulty): VizQuestion {
        let g = randomDag(rng, difficulty === 1 ? 4 : difficulty === 2 ? 6 : 7, 1);
        for (let tries = 0; tries < 20 && !kahnPlain(g).left.length; tries++) g = randomDag(rng, difficulty === 1 ? 4 : difficulty === 2 ? 6 : 7, 1);
        const { order, left } = kahnPlain(g);
        return {
          kind: "number",
          prompt: "Run Kahn's algorithm on this graph. How many nodes are **never** output?",
          answer: left.length,
          explanation: left.length
            ? `Kahn's outputs ${order.length ? order.join(", ") : "nothing"} and then the queue runs dry: ${left.join(", ")} each keep an incoming edge from a node that is never output, because they sit on a cycle or after one. So ${left.length} ${left.length === 1 ? "node is" : "nodes are"} left.`
            : `There is no cycle here, so every node's in-degree reaches 0 and all ${order.length} are output: 0 are left.`,
          frame: { graph: { nodes: g.nodes, edges: g.edges, directed: true }, note: "Look for a loop of edges." },
          data: { graph: formatGraph(g) },
        };
      },
    },
  ],
});
