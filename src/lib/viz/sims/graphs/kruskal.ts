import type { TreeNode } from "../../../../learn/widgets/iv/model.ts";
import { formatGraph, graphInput, layoutNodes } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizGraph, type VizQuestion } from "../../types.ts";

/**
 * Kruskal's minimum spanning tree: sort the edges by weight and take each one that joins two different pieces, which a
 * union-find answers quickly. The union-find (by size, with path compression) is drawn as a forest beside the graph.
 * Ties keep the order the edges were listed in. It stops once the tree has V - 1 edges; on a graph in pieces it builds
 * a minimum spanning forest, one tree per piece.
 */

type State = { graph: VizGraph };
type Edge = [string, string, number];

const CODE = [
  "sort the edges by weight, lightest first",
  "every node starts in a set of its own",
  "for each edge u-v in sorted order:",
  "  if find(u) != find(v):",
  "    take u-v; union(u, v)",
  "  else: skip u-v, it would close a cycle",
  "  stop once the tree has V - 1 edges",
];

const edgesOf = (g: VizGraph): Edge[] => g.edges.map(([a, b, w]) => [a, b, w ?? 1]);
/** Stable sort by weight: ties stay in the listed order. */
const sortEdges = (g: VizGraph): Edge[] => edgesOf(g).map((e, i) => ({ e, i })).sort((x, y) => x.e[2] - y.e[2] || x.i - y.i).map((x) => x.e);
const name = ([a, b]: Edge) => `${a}-${b}`;

/** A small union-find: by size (ties: v's root under u's root), with path compression. */
class Sets {
  parent: Record<string, string>;
  size: Record<string, number>;
  constructor(ids: string[]) {
    this.parent = Object.fromEntries(ids.map((id) => [id, id]));
    this.size = Object.fromEntries(ids.map((id) => [id, 1]));
  }
  find(x: string): string {
    let r = x;
    while (this.parent[r] !== r) r = this.parent[r];
    for (let y = x; y !== r; ) {
      const up = this.parent[y];
      this.parent[y] = r;
      y = up;
    }
    return r;
  }
  union(u: string, v: string) {
    let [ru, rv] = [this.find(u), this.find(v)];
    if (ru === rv) return false;
    if (this.size[ru] < this.size[rv]) [ru, rv] = [rv, ru];
    this.parent[rv] = ru;
    this.size[ru] += this.size[rv];
    return true;
  }
}

/** Kruskal without frames: taken and skipped edges (in the order tried) and the total weight. */
export function kruskalPlain(g: VizGraph) {
  const sets = new Sets(g.nodes.map((n) => n.id));
  const taken: Edge[] = [];
  const skipped: Edge[] = [];
  const need = g.nodes.length - 1;
  for (const e of sortEdges(g)) {
    if (taken.length === need) break;
    if (sets.union(e[0], e[1])) taken.push(e);
    else skipped.push(e);
  }
  return { taken, skipped, total: taken.reduce((s, e) => s + e[2], 0) };
}

function kruskalFrames(g: VizGraph): VizFrame[] {
  const sorted = sortEdges(g);
  const ids = g.nodes.map((n) => n.id);
  const sets = new Sets(ids);
  const taken: number[] = [];
  const skipped: number[] = [];
  const frames: VizFrame[] = [];
  let total = 0;
  const forest = (): TreeNode[] => ids.map((id) => (sets.parent[id] === id ? { id, label: id } : { id, label: id, parent: sets.parent[id] }));
  const snap = (note: string, line: number | undefined, extra: { at?: number; took?: boolean; roots?: string[] } = {}): VizFrame => {
    const e = extra.at === undefined ? null : sorted[extra.at];
    const lit = taken.map((i) => [sorted[i][0], sorted[i][1]] as [string, string]);
    const frame: VizFrame = {
      graph: {
        nodes: g.nodes,
        edges: g.edges,
        directed: false,
        activeEdges: e && !taken.includes(extra.at!) ? [...lit, [e[0], e[1]]] : lit,
        roles: { compare: e ? [e[0], e[1]] : [] },
      },
      tree: {
        nodes: forest(),
        roles: { found: extra.roots ?? [] },
        badges: Object.fromEntries(ids.filter((id) => sets.parent[id] === id && sets.size[id] > 1).map((id) => [id, `s=${sets.size[id]}`])),
      },
      vars: { "tree edges": taken.length, weight: total },
      line,
      note,
    };
    if (sorted.length) {
      frame.array = sorted.map((x) => `${name(x)}:${x[2]}`);
      const now = extra.at;
      frame.roles = {
        swap: now !== undefined && extra.took ? [now] : [],
        removed: now !== undefined && extra.took === false ? [now] : [],
        compare: now !== undefined && extra.took === undefined ? [now] : [],
        sorted: taken.filter((i) => i !== now),
      };
      frame.done = skipped.filter((i) => i !== now);
    }
    return frame;
  };
  frames.push(snap(sorted.length ? `Sort the ${sorted.length} edges by weight (ties keep their listed order). The lightest edges get the first chance.` : "There are no edges to sort.", 1));
  frames.push(snap(`Each node starts as its own piece: ${ids.length} one-node trees in the union-find forest.`, 2));
  const need = ids.length - 1;
  for (const [i, [u, v, w]] of sorted.entries()) {
    if (taken.length === need) {
      frames.push(snap(`The tree already has ${need} edge${need === 1 ? "" : "s"}, enough to join all ${ids.length} nodes: stop. The remaining edges are never needed.`, 7));
      break;
    }
    frames.push(snap(`Next lightest: ${u}-${v} (${w}). Does it join two different pieces?`, 3, { at: i }));
    const [ru, rv] = [sets.find(u), sets.find(v)];
    if (ru !== rv) {
      sets.union(u, v);
      taken.push(i);
      total += w;
      frames.push(snap(`find(${u}) = ${ru} and find(${v}) = ${rv} differ, so take ${u}-${v} and union the two pieces. Tree weight ${total}.`, 5, { at: i, took: true, roots: [sets.find(u)] }));
    } else {
      skipped.push(i);
      frames.push(snap(`find(${u}) and find(${v}) are both ${ru}: ${u} and ${v} are already joined, so ${u}-${v} would close a cycle. Skip it.`, 6, { at: i, took: false, roots: [ru] }));
    }
  }
  const pieces = ids.filter((id) => sets.find(id) === id).length;
  frames.push(
    snap(
      pieces === 1
        ? `Done: ${taken.length} edge${taken.length === 1 ? "" : "s"} join all ${ids.length} nodes with total weight ${total}, a minimum spanning tree.`
        : `Every edge was tried, but the graph is in ${pieces} pieces: the ${taken.length} edges taken form a minimum spanning forest of weight ${total}.`,
      undefined,
    ),
  );
  return frames;
}

/** A random connected graph for practice, with distinct weights so the answers are unambiguous. */
function randomWeighted(rng: Rng, n: number, extra: number): VizGraph {
  const ids = Array.from({ length: n }, (_, i) => String.fromCharCode(65 + i));
  const pairs: [string, string][] = [];
  const has = new Set<string>();
  const add = (a: string, b: string) => {
    const k = [a, b].sort().join("-");
    if (a === b || has.has(k)) return;
    has.add(k);
    // the earlier letter first, so typed answers have one spelling
    pairs.push(a < b ? [a, b] : [b, a]);
  };
  const order = rng.shuffle(ids);
  for (let i = 1; i < n; i++) add(order[rng.int(0, i - 1)], order[i]);
  for (let k = 0; k < extra; k++) add(rng.pick(ids), rng.pick(ids));
  const weights = rng.distinct(pairs.length, 1, 20);
  return { nodes: layoutNodes(ids), edges: rng.shuffle(pairs.map(([a, b], i) => [a, b, weights[i]] as [string, string, number])), directed: false, weighted: true };
}

const plainFrame = (g: VizGraph, note: string): VizFrame => ({ graph: { nodes: g.nodes, edges: g.edges, directed: false }, note });

export default defineSim<State, VizGraph>({
  slug: "kruskal",
  title: "Kruskal's minimum spanning tree",
  category: "graphs",
  summary: "Try edges lightest first and keep each one that joins two pieces, with union-find to tell.",
  intro:
    "Kruskal's algorithm builds a minimum spanning tree from the edges up: sort them by weight, then take each edge unless both its ends are already joined, which would make a cycle. The lightest edge between two pieces is always safe to take.\n\nThe row at the top is the sorted edge list: green edges are taken, grey ones skipped. The forest is the **union-find** that answers \"already joined?\": two nodes are joined when they share a root. Lit edges in the graph are the tree so far.",
  kind: "algorithm",
  keywords: ["mst", "minimum spanning tree", "greedy", "union-find", "disjoint set", "spanning forest", "cycle"],
  complexity: [
    { label: "Time", value: "O(E log E)", note: "Sorting the edges dominates; the union-find work is nearly linear." },
    { label: "Space", value: "O(V + E)", note: "The sorted edge list and the union-find." },
    { label: "Union-find", value: "O(α(V)) per edge", note: "By size with path compression." },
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
  view: (s) => plainFrame(s.graph, `${s.graph.nodes.length} node${s.graph.nodes.length === 1 ? "" : "s"}, ${s.graph.edges.length} weighted edge${s.graph.edges.length === 1 ? "" : "s"}. Press Run to sort them and build the tree.`),
  snapshot: (s) => formatGraph(s.graph),
  ops: [
    {
      id: "kruskal",
      label: "Run Kruskal",
      enabled: (s) => s.graph.nodes.length > 0,
      run(s) {
        const { taken, total } = kruskalPlain(s.graph);
        return { frames: kruskalFrames(s.graph), state: s, result: `weight ${total}; ${taken.length ? taken.map(name).join(" ") : "no edges"}` };
      },
    },
  ],
  code: { kruskal: CODE },
  practice: [
    {
      id: "mst-weight",
      label: "Tree weight",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 4 : difficulty === 2 ? 6 : 7;
        const g = randomWeighted(rng, n, difficulty === 1 ? 2 : n - 1);
        const { taken, skipped, total } = kruskalPlain(g);
        return {
          kind: "number",
          prompt: "What is the total weight of a minimum spanning tree of this graph?",
          answer: total,
          explanation: `Lightest first, Kruskal takes ${taken.map((e) => `${name(e)} (${e[2]})`).join(", ")}${skipped.length ? ` and skips ${skipped.map((e) => `${name(e)} (${e[2]})`).join(", ")}, which would close cycles` : ""}. Total: ${taken.map((e) => e[2]).join(" + ")} = ${total}.`,
          frame: plainFrame(g, `${n} nodes.`),
          data: { graph: formatGraph(g) },
        };
      },
    },
    {
      id: "first-skip",
      label: "First edge skipped",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 4 : difficulty === 2 ? 5 : 7;
        let g = randomWeighted(rng, n, n);
        for (let tries = 0; tries < 30 && !kruskalPlain(g).skipped.length; tries++) g = randomWeighted(rng, n, n);
        if (!kruskalPlain(g).skipped.length) {
          // a square with a diagonal always skips the diagonal or a side
          g = { nodes: layoutNodes(["A", "B", "C", "D"]), edges: [["A", "B", 1], ["B", "C", 2], ["A", "C", 3], ["C", "D", 4], ["A", "D", 5]], directed: false, weighted: true };
        }
        const { taken, skipped } = kruskalPlain(g);
        const first = skipped[0];
        // the other options: three more edges of the graph, taken or not
        const others = rng.shuffle(sortEdges(g).filter((e) => name(e) !== name(first))).slice(0, 3);
        const all = rng.shuffle([first, ...others]);
        const before = taken.filter((e) => e[2] < first[2]);
        return {
          kind: "choice",
          prompt: "Kruskal's algorithm tries the edges lightest first. Which edge is the **first** one it skips?",
          options: all.map((e) => `${name(e)} (${e[2]})`),
          answer: all.indexOf(first),
          explanation: `Before it, Kruskal takes ${before.map((e) => `${name(e)} (${e[2]})`).join(", ")}. Those already join ${first[0]} and ${first[1]}, so ${name(first)} (${first[2]}) would close a cycle: the first skip.`,
          frame: plainFrame(g, "Weights are on the edges."),
          data: { graph: formatGraph(g), options: all.map(name) },
        };
      },
    },
    {
      id: "take-order",
      label: "Edges in the order taken",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 4 : difficulty === 2 ? 5 : 6;
        const g = randomWeighted(rng, n, n - 2);
        const { taken } = kruskalPlain(g);
        const answer = taken.map(name);
        const why = `Sorted by weight, the edges that join two different pieces are ${taken.map((e) => `${name(e)} (${e[2]})`).join(", ")}; every other edge would close a cycle or come after the tree is complete.`;
        const frame = plainFrame(g, "Weights are on the edges.");
        const data = { graph: formatGraph(g) };
        if (difficulty === 3) return { kind: "text", prompt: "Type the edges Kruskal's algorithm takes, in the order it takes them, earlier letter first and separated by spaces, like `A-B C-D`.", answer: [answer.join(" ")], explanation: why, frame, data };
        let options = rng.shuffle(answer);
        if (options.every((v, i) => v === answer[i])) options = [...options.slice(1), options[0]];
        return { kind: "order", prompt: "Put the edges Kruskal's algorithm takes in the order it takes them.", options, answer, explanation: why, frame, data };
      },
    },
  ],
});
