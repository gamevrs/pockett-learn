import { adjacency, formatGraph, graphInput, layoutNodes } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizGraph, type VizQuestion } from "../../types.ts";

/**
 * Vertex cover: a set of vertices touching every edge. Finding the smallest is NP-hard, so three approaches:
 * brute force over sets of size 0, 1, 2, ... (exact, exponential); the 2-approximation that takes both ends of any
 * edge not yet covered (the chosen edges form a maximal matching, and every cover needs one end of each, so the result
 * is at most twice the optimum); and, when the graph is a forest, an exact tree DP with two numbers per vertex.
 */

type State = { graph: VizGraph };

const ids = (g: VizGraph) => g.nodes.map((n) => n.id).sort();
const key = (a: string, b: string) => (a < b ? `${a}-${b}` : `${b}-${a}`);
/** Edges with ends in alphabetical order, sorted: the order the approximation takes them in. */
export const sortedEdges = (g: VizGraph): [string, string][] =>
  g.edges.map(([a, b]) => (a < b ? [a, b] : [b, a]) as [string, string]).sort((p, q) => (p[0] === q[0] ? (p[1] < q[1] ? -1 : 1) : p[0] < q[0] ? -1 : 1));
const covers = (g: VizGraph, set: Set<string>) => g.edges.every(([a, b]) => set.has(a) || set.has(b));
const set = (xs: string[]) => `{${xs.join(", ")}}`;

/** k-element subsets of `items` in lexicographic order. */
function* combos(items: string[], k: number, from = 0): Generator<string[]> {
  if (k === 0) {
    yield [];
    return;
  }
  for (let i = from; i <= items.length - k; i++) for (const rest of combos(items, k - 1, i + 1)) yield [items[i], ...rest];
}

/** The first smallest cover in lexicographic order and how many sets were checked. */
export function bruteCover(g: VizGraph): { cover: string[]; checked: number } {
  const v = ids(g);
  let checked = 0;
  for (let k = 0; k <= v.length; k++) {
    for (const c of combos(v, k)) {
      checked++;
      if (covers(g, new Set(c))) return { cover: c, checked };
    }
  }
  return { cover: v, checked };
}

/** The 2-approximation: both ends of each edge (in sorted order) that is not covered yet. */
export function approxCover(g: VizGraph): { cover: string[]; matching: [string, string][] } {
  const c = new Set<string>();
  const matching: [string, string][] = [];
  for (const [a, b] of sortedEdges(g)) {
    if (c.has(a) || c.has(b)) continue;
    c.add(a);
    c.add(b);
    matching.push([a, b]);
  }
  return { cover: [...c].sort(), matching };
}

/** True when the graph has no cycle (every connected piece is a tree). */
export function isForest(g: VizGraph): boolean {
  const parent = new Map(g.nodes.map((n) => [n.id, n.id]));
  const find = (x: string): string => (parent.get(x) === x ? x : find(parent.get(x)!));
  for (const [a, b] of g.edges) {
    const [ra, rb] = [find(a), find(b)];
    if (ra === rb) return false;
    parent.set(ra, rb);
  }
  return true;
}

interface TreeDp {
  order: string[];
  children: Map<string, string[]>;
  parent: Map<string, string | null>;
  roots: string[];
  out: Map<string, number>;
  inn: Map<string, number>;
  take: Map<string, boolean>;
}

/** Tree DP on a forest: out[v] (v not in the cover) and in[v] (v in it), then choices going down. */
export function treeDp(g: VizGraph): TreeDp {
  const adj = adjacency(g);
  const children = new Map<string, string[]>();
  const parent = new Map<string, string | null>();
  const order: string[] = [];
  const roots: string[] = [];
  for (const r of ids(g)) {
    if (parent.has(r)) continue;
    roots.push(r);
    parent.set(r, null);
    // iterative DFS for a post-order
    const stack: [string, boolean][] = [[r, false]];
    while (stack.length) {
      const [v, expanded] = stack.pop()!;
      if (expanded) {
        order.push(v);
        continue;
      }
      const kids = (adj.get(v) ?? []).map((e) => e.to).filter((u) => u !== parent.get(v) && !parent.has(u));
      for (const u of kids) parent.set(u, v);
      children.set(v, kids);
      stack.push([v, true]);
      for (const u of [...kids].reverse()) stack.push([u, false]);
    }
  }
  const out = new Map<string, number>();
  const inn = new Map<string, number>();
  for (const v of order) {
    const kids = children.get(v) ?? [];
    out.set(
      v,
      kids.reduce((s, c) => s + inn.get(c)!, 0),
    );
    inn.set(v, 1 + kids.reduce((s, c) => s + Math.min(inn.get(c)!, out.get(c)!), 0));
  }
  const take = new Map<string, boolean>();
  for (const v of [...order].reverse()) {
    const p = parent.get(v);
    if (p === null || p === undefined) take.set(v, inn.get(v)! < out.get(v)!);
    else take.set(v, take.get(p) ? inn.get(v)! < out.get(v)! : true);
  }
  return { order, children, parent, roots, out, inn, take };
}

const frameOf = (
  g: VizGraph,
  note: string,
  extra: { roles?: Record<string, string[]>; lit?: [string, string][]; badges?: Record<string, string>; done?: string[] } & Omit<Partial<VizFrame>, "roles" | "done"> = {},
): VizFrame => {
  const { roles = {}, lit = [], badges, done, ...rest } = extra;
  return { graph: { nodes: g.nodes, edges: g.edges, directed: false, roles, activeEdges: lit, badges, done }, note, ...rest };
};

function bruteFrames(g: VizGraph): { frames: VizFrame[]; cover: string[] } {
  const v = ids(g);
  const frames: VizFrame[] = [
    frameOf(g, `Try every set of 0 vertices, then 1, then 2, and so on. The first set that touches all ${g.edges.length} edges is a smallest cover.`, { line: 1, vars: { k: 0, checked: 0 } }),
  ];
  let checked = 0;
  for (let k = 0; k <= v.length; k++) {
    let first: string[] | null = null;
    let count = 0;
    for (const c of combos(v, k)) {
      checked++;
      count++;
      first ??= c;
      if (covers(g, new Set(c))) {
        frames.push(
          frameOf(
            g,
            g.edges.length === 0
              ? "There are no edges, so the empty set already covers them all: the minimum is 0."
              : `${set(c)} touches every edge. No smaller set worked, so the minimum vertex cover has ${k} vertices. ${checked} sets checked.`,
            { roles: { found: c }, lit: g.edges.map(([a, b]) => [a, b] as [string, string]), line: 4, vars: { k, checked } },
          ),
        );
        return { frames, cover: c };
      }
    }
    const s = new Set(first!);
    const miss = g.edges.find(([a, b]) => !s.has(a) && !s.has(b))!;
    frames.push(
      frameOf(g, `None of the ${count} set${count === 1 ? "" : "s"} of ${k} vertices covers every edge. For example ${set(first!)} misses ${miss[0]}–${miss[1]}.`, {
        roles: { compare: first! },
        lit: [[miss[0], miss[1]]],
        line: 2,
        vars: { k, checked },
      }),
    );
  }
  return { frames, cover: v };
}

function approxFrames(g: VizGraph): { frames: VizFrame[]; cover: string[]; opt: number } {
  const frames: VizFrame[] = [frameOf(g, `Take the edges in alphabetical order. Whenever one has neither end in the cover yet, put both ends in.`, { line: 1, vars: { matched: 0, cover: 0 } })];
  const c = new Set<string>();
  const matching: [string, string][] = [];
  for (const [a, b] of sortedEdges(g)) {
    if (c.has(a) || c.has(b)) {
      frames.push(
        frameOf(g, `${a}–${b} is covered already (${c.has(a) ? a : b} is in the cover): skip it.`, {
          roles: { compare: [a, b], pivot: [...c] },
          lit: [...matching, [a, b]],
          line: 3,
          vars: { matched: matching.length, cover: c.size },
        }),
      );
      continue;
    }
    c.add(a);
    c.add(b);
    matching.push([a, b]);
    frames.push(
      frameOf(g, `${a}–${b} is not covered: add both ${a} and ${b}. Any cover must contain at least one of them.`, {
        roles: { swap: [a, b], pivot: [...c] },
        lit: [...matching],
        line: 4,
        vars: { matched: matching.length, cover: c.size },
      }),
    );
  }
  const opt = bruteCover(g).cover.length;
  const size = c.size;
  const ratio = opt === 0 ? "1" : (size / opt).toFixed(2).replace(/\.?0+$/, "");
  frames.push(
    frameOf(
      g,
      g.edges.length === 0
        ? "No edges, so the cover stays empty."
        : `Cover of ${size} from ${matching.length} matched edges. The best has ${opt}, and it needs one end of each matched edge, so ${opt} ≥ ${matching.length}: ratio ${ratio} ≤ 2.`,
      { roles: { pivot: [...c] }, lit: [...matching], line: 5, vars: { matched: matching.length, cover: size, optimum: opt, ratio } },
    ),
  );
  return { frames, cover: [...c].sort(), opt };
}

function treeFrames(g: VizGraph): { frames: VizFrame[]; cover: string[] } {
  const dp = treeDp(g);
  const badges: Record<string, string> = {};
  const finished: string[] = [];
  const frames: VizFrame[] = [
    frameOf(g, `The graph has no cycles. Root each tree at its first vertex (${dp.roots.join(", ")}) and work from the leaves up. Tags will read out|in.`, {
      roles: { pivot: dp.roots },
      line: 1,
      vars: { trees: dp.roots.length },
    }),
  ];
  for (const v of dp.order) {
    const kids = dp.children.get(v) ?? [];
    const [o, i] = [dp.out.get(v)!, dp.inn.get(v)!];
    badges[v] = `${o}|${i}`;
    const note = kids.length
      ? `${v}: leave it out and its child${kids.length === 1 ? "" : "ren"} ${kids.join(", ")} must be in: ${o}. Put it in: 1 + the cheaper case of each child = ${i}.`
      : `${v} is a leaf: leaving it out costs 0, putting it in costs 1.`;
    frames.push(frameOf(g, note, { roles: { compare: [v], sorted: [...finished] }, badges: { ...badges }, line: kids.length ? 3 : 2, vars: { v, out: o, in: i } }));
    finished.push(v);
  }
  const chosen: string[] = [];
  const skipped: string[] = [];
  for (const v of [...dp.order].reverse()) {
    const p = dp.parent.get(v);
    const take = dp.take.get(v)!;
    const [o, i] = [dp.out.get(v)!, dp.inn.get(v)!];
    let note: string;
    let line: number;
    if (p === null || p === undefined) {
      note = `Root ${v}: out costs ${o}, in costs ${i}. ${o === i ? "A tie: take it out." : `Take the cheaper: ${take ? "in" : "out"}.`}`;
      line = 4;
    } else if (!dp.take.get(p)) {
      note = `${p} is out, so the edge ${p}–${v} needs ${v}: put ${v} in.`;
      line = 5;
    } else {
      note = `${p} is in and covers ${p}–${v}, so ${v} takes its cheaper case: ${take ? `in (${i} < ${o})` : `out (${o} ≤ ${i})`}.`;
      line = 6;
    }
    (take ? chosen : skipped).push(v);
    frames.push(
      frameOf(g, note, {
        roles: { compare: [v], found: chosen.filter((x) => x !== v) },
        done: skipped.filter((x) => x !== v),
        badges: { ...badges },
        line,
        vars: { v, choice: take ? "in" : "out", cover: chosen.length },
      }),
    );
  }
  const cover = chosen.sort();
  frames.push(
    frameOf(g, `Minimum vertex cover: ${set(cover)}, ${cover.length} vertices, found in one pass up and one pass down: O(n).`, {
      roles: { found: cover },
      done: skipped,
      badges: { ...badges },
      lit: g.edges.map(([a, b]) => [a, b] as [string, string]),
      line: 4,
      vars: { cover: cover.length },
    }),
  );
  return { frames, cover };
}

// ── practice graphs ──

function randomGraph(rng: Rng, n: number, extra: number): VizGraph {
  const v = Array.from({ length: n }, (_, i) => String.fromCharCode(65 + i));
  const edges: [string, string][] = [];
  const has = new Set<string>();
  const add = (a: string, b: string) => {
    if (a === b || has.has(key(a, b))) return;
    has.add(key(a, b));
    edges.push([a, b]);
  };
  const order = rng.shuffle(v);
  for (let i = 1; i < n; i++) add(order[rng.int(0, i - 1)], order[i]);
  for (let k = 0; k < extra; k++) add(rng.pick(v), rng.pick(v));
  return { nodes: layoutNodes(v), edges, directed: false, weighted: false };
}

const view = (s: State): VizFrame =>
  frameOf(s.graph, `${s.graph.nodes.length} vertices, ${s.graph.edges.length} edges${isForest(s.graph) ? ", no cycles (the tree DP works)" : ""}. A cover must touch every edge.`);

export default defineSim<State, VizGraph>({
  slug: "vertex-cover",
  title: "Vertex cover",
  category: "complexity",
  summary: "Exact brute force, the matching-based 2-approximation and an exact tree DP, with the ratio shown.",
  intro:
    "A **vertex cover** is a set of vertices that touches every edge. The smallest one is NP-hard to find in general, so the choice is between exact but exponential (brute force) and fast but approximate.\n\nThe **2-approximation** takes both ends of any edge that is still uncovered. Those edges share no vertex (a matching), and any cover needs a separate vertex for each, so the result is at most twice the best. On a **tree** there is an exact linear-time DP: for each vertex, the best cover of its subtree with it out and with it in.",
  kind: "algorithm",
  keywords: ["vertex cover", "approximation algorithm", "maximal matching", "np-hard", "tree dp", "independent set", "konig"],
  complexity: [
    { label: "Brute force", value: "O(2^n · m)", note: "Every set of vertices, each checked against the m edges." },
    { label: "2-approximation", value: "O(n + m)", note: "One pass over the edges; at most 2 × the optimum." },
    { label: "Tree DP", value: "O(n)", note: "Exact, but only when there are no cycles." },
  ],
  input: graphInput({
    directed: false,
    weighted: false,
    maxNodes: 10,
    randomNodes: [5, 8],
    default: "A-B, A-C, B-C, B-D, C-E, D-E, D-F, E-G, F-G\nA@15/50, B@38/20, C@38/80, D@62/20, E@62/80, F@85/30, G@85/75",
    presets: [
      { label: "Seven vertices", text: "A-B, A-C, B-C, B-D, C-E, D-E, D-F, E-G, F-G\nA@15/50, B@38/20, C@38/80, D@62/20, E@62/80, F@85/30, G@85/75" },
      { label: "Star (ratio 2)", text: "A-B, A-C, A-D, A-E, A-F\nA@50/50, B@50/12, C@85/38, D@72/85, E@28/85, F@15/38" },
      { label: "Separate edges (ratio 2)", text: "A-B, C-D, E-F\nA@20/25, B@20/75, C@50/25, D@50/75, E@80/25, F@80/75" },
      { label: "Tree", text: "A-B, A-C, B-D, B-E, C-F, C-G, E-H\nA@50/12, B@28/42, C@72/42, D@15/75, E@40/75, F@60/75, G@85/75, H@40/95" },
      { label: "Complete graph K4", text: "A-B, A-C, A-D, B-C, B-D, C-D" },
      { label: "No edges", text: "A, B, C" },
    ],
  }),
  init: (graph) => ({ graph }),
  view,
  snapshot: (s) => formatGraph(s.graph),
  ops: [
    {
      id: "brute",
      label: "Brute force",
      run(s) {
        const { frames, cover } = bruteFrames(s.graph);
        return { frames, state: s, result: `minimum ${cover.length}: ${cover.join(" ")}`.trim() };
      },
    },
    {
      id: "approx",
      label: "2-approximation",
      run(s) {
        const { frames, cover, opt } = approxFrames(s.graph);
        return { frames, state: s, result: `2-approx ${cover.length}, optimum ${opt}` };
      },
    },
    {
      id: "tree-dp",
      label: "Tree DP",
      enabled: (s) => isForest(s.graph),
      run(s) {
        if (!isForest(s.graph)) return { frames: [], state: s, error: "The tree DP needs a graph without cycles." };
        const { frames, cover } = treeFrames(s.graph);
        return { frames, state: s, result: `minimum ${cover.length}: ${cover.join(" ")}`.trim() };
      },
    },
  ],
  code: {
    brute: ["for k = 0, 1, 2, ...:", "  for each set C of k vertices:", "    if every edge has an end in C:", "      return C   (no smaller set worked)"],
    approx: ["C = empty", "for each edge (u, v), in order:", "  if u or v is in C: skip the edge", "  else: add both u and v to C", "return C   (at most 2 × the optimum)"],
    "tree-dp": [
      "root each tree; handle children before parents",
      "out[v] = sum of in[c] over children c",
      "in[v] = 1 + sum of min(in[c], out[c])",
      "best = min(in[root], out[root]) per tree",
      "going down: a child of an out vertex goes in",
      "  a child of an in vertex takes its cheaper case",
    ],
  },
  practice: [
    {
      id: "is-cover",
      label: "Is it a cover?",
      generate(rng, difficulty): VizQuestion {
        const g = randomGraph(rng, difficulty === 1 ? 5 : 7, difficulty + 1);
        const v = ids(g);
        // half the time start from a real cover and maybe drop a vertex
        let chosen = rng.chance(0.5) ? approxCover(g).cover.slice() : rng.shuffle(v).slice(0, Math.ceil(v.length / 2));
        if (rng.chance(0.5) && chosen.length > 1) chosen = rng.shuffle(chosen).slice(1);
        chosen.sort();
        const cs = new Set(chosen);
        const missed = g.edges.filter(([a, b]) => !cs.has(a) && !cs.has(b));
        const frame = frameOf(g, `The set ${set(chosen)} is dark.`, { roles: { pivot: chosen } });
        const why = missed.length ? `${missed.map(([a, b]) => `${a}–${b}`).join(", ")} ${missed.length === 1 ? "has" : "have"} neither end in the set.` : "Every edge has at least one dark end.";
        if (difficulty === 3) {
          return {
            kind: "number",
            prompt: `How many edges does ${set(chosen)} leave uncovered (neither end in the set)?`,
            answer: missed.length,
            explanation: missed.length ? why : `None: ${why}`,
            frame,
            data: { graph: formatGraph(g), set: chosen },
          };
        }
        return {
          kind: "choice",
          prompt: `Is ${set(chosen)} a vertex cover of this graph?`,
          options: ["Yes", "No"],
          answer: missed.length ? 1 : 0,
          explanation: missed.length ? `No: ${why}` : `Yes: ${why}`,
          frame,
          data: { graph: formatGraph(g), set: chosen },
        };
      },
    },
    {
      id: "min-cover",
      label: "Smallest cover",
      generate(rng, difficulty): VizQuestion {
        const g = randomGraph(rng, difficulty + 4, difficulty + 1);
        const { cover } = bruteCover(g);
        return {
          kind: "number",
          prompt: "How many vertices are in a smallest vertex cover of this graph?",
          answer: cover.length,
          explanation: `${set(cover)} touches every edge, and no set of ${cover.length - 1} does (brute force checks them all). So the minimum is ${cover.length}.`,
          frame: frameOf(g, `${g.nodes.length} vertices, ${g.edges.length} edges.`),
          data: { graph: formatGraph(g) },
        };
      },
    },
    {
      id: "approx-size",
      label: "Size of the 2-approximation",
      generate(rng, difficulty): VizQuestion {
        const g = randomGraph(rng, difficulty + 4, difficulty + 2);
        const { cover, matching } = approxCover(g);
        return {
          kind: "number",
          prompt: "The 2-approximation takes edges in alphabetical order (A–B before A–C before B–C…) and adds both ends of any edge that is not covered yet. How many vertices does it end with?",
          answer: cover.length,
          explanation: `It takes ${matching.map(([a, b]) => `${a}–${b}`).join(", ")}; every other edge already has an end in the cover by its turn. ${matching.length} edges × 2 ends = ${cover.length} vertices.`,
          frame: frameOf(g, "Edges in alphabetical order."),
          data: { graph: formatGraph(g) },
        };
      },
    },
    {
      id: "tree-cover",
      label: "Cover of a tree",
      generate(rng, difficulty): VizQuestion {
        const g = randomGraph(rng, difficulty === 1 ? 6 : difficulty === 2 ? 8 : 10, 0);
        const dp = treeDp(g);
        const best = dp.roots.reduce((s, r) => s + Math.min(dp.out.get(r)!, dp.inn.get(r)!), 0);
        return {
          kind: "number",
          prompt: "This graph is a tree. How many vertices are in its smallest vertex cover?",
          answer: best,
          explanation: `Work up from the leaves: a leaf is never needed if its parent is in. The tree DP gives min(out, in) = ${best} at the root ${dp.roots[0]}; one smallest cover is ${set(dp.order.filter((v) => dp.take.get(v)).sort())}.`,
          frame: frameOf(g, `A tree with ${g.nodes.length} vertices.`),
          data: { graph: formatGraph(g) },
        };
      },
    },
  ],
});
