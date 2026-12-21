import type { Roles } from "../../../../learn/widgets/iv/model.ts";
import { adjacency, formatGraph, graphInput, layoutNodes } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizGraph, type VizInput, type VizQuestion } from "../../types.ts";

/**
 * Euler paths and circuits in an undirected graph with Hierholzer's algorithm. First the conditions: all edges in one
 * piece, and 0 or 2 nodes of odd degree. Then a stack walk: keep following unused edges (alphabetically first) and
 * push each node; when the top node has none left, pop it onto the front of the path. Detours found later get spliced
 * in automatically, which is why the popped order is a complete Euler path.
 */

type State = { graph: VizGraph };

const MAX_NODES = 10;

const CODE = [
  "count the nodes with an odd degree",
  "if the edges are not all connected: no Euler path",
  "if there are not 0 or 2 odd nodes: no Euler path",
  "start = an odd node if there is one, else any",
  "stack = [start]; path = []",
  "while stack is not empty:",
  "  v = top of stack",
  "  if v has an unused edge v-w: mark it used, push w",
  "  else: pop v and put it at the front of path",
];

const ids = (g: VizGraph) => g.nodes.map((n) => n.id).sort();
const edgeKey = (a: string, b: string) => (a < b ? `${a}-${b}` : `${b}-${a}`);

/** The facts the verdict rests on: degrees, odd nodes, the pieces that hold edges, and where a walk must start. */
export function eulerCheck(g: VizGraph) {
  const adj = adjacency(g);
  const degree = Object.fromEntries(ids(g).map((v) => [v, adj.get(v)!.length]));
  const odd = ids(g).filter((v) => degree[v] % 2 === 1);
  const seen = new Set<string>();
  const pieces: string[][] = [];
  for (const v of ids(g)) {
    if (seen.has(v) || degree[v] === 0) continue;
    const piece = [v];
    seen.add(v);
    for (let i = 0; i < piece.length; i++) for (const { to } of adj.get(piece[i])!) if (!seen.has(to)) {
      seen.add(to);
      piece.push(to);
    }
    pieces.push(piece.sort());
  }
  const verdict: "circuit" | "path" | "disconnected" | "odd" | "empty" = !g.edges.length ? "empty" : pieces.length > 1 ? "disconnected" : odd.length === 0 ? "circuit" : odd.length === 2 ? "path" : "odd";
  const start = verdict === "path" ? odd[0] : verdict === "circuit" ? pieces[0][0] : null;
  return { degree, odd, pieces, verdict, start };
}

/** Hierholzer without frames, from `start`: the Euler path as a node list. */
export function hierholzer(g: VizGraph, start: string): string[] {
  const adj = adjacency(g);
  const used = new Set<string>();
  const stack = [start];
  const path: string[] = [];
  while (stack.length) {
    const v = stack[stack.length - 1];
    const next = adj.get(v)!.find(({ to }) => !used.has(edgeKey(v, to)));
    if (next) {
      used.add(edgeKey(v, next.to));
      stack.push(next.to);
    } else path.unshift(stack.pop()!);
  }
  return path;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function eulerFrames(g: VizGraph): { frames: VizFrame[]; result: string } {
  const adj = adjacency(g);
  const { degree, odd, pieces, verdict, start } = eulerCheck(g);
  const frames: VizFrame[] = [];
  const base = (note: string, line: number | undefined, marks: { roles?: Roles<string>; lit?: [string, string][]; badges?: Record<string, string>; active?: string[] } = {}): VizFrame => ({
    graph: { nodes: g.nodes, edges: g.edges, directed: false, active: marks.active ?? [], roles: marks.roles ?? {}, activeEdges: marks.lit ?? [], badges: marks.badges ?? {} },
    line,
    note,
  });
  const degBadges = Object.fromEntries(ids(g).map((v) => [v, `deg ${degree[v]}`]));
  frames.push(
    base(
      odd.length ? `Count each node's edges. Odd degree: ${odd.join(", ")}. A walk uses two edges at every node it passes through, so only its two ends can be odd.` : `Count each node's edges: every degree is even.`,
      1,
      { roles: { compare: odd }, badges: degBadges },
    ),
  );
  if (verdict === "empty") {
    frames.push(base("There are no edges, so there is nothing to walk.", 2, { badges: degBadges }));
    return { frames, result: "no edges" };
  }
  if (verdict === "disconnected") {
    frames.push(
      base(`The edges fall into ${pieces.length} separate pieces (${pieces.map((p) => `{${p.join(" ")}}`).join(" and ")}): one walk can't jump between them, so there is **no Euler path**.`, 2, {
        roles: { removed: pieces.slice(1).flat(), pivot: pieces[0] },
        badges: degBadges,
      }),
    );
    return { frames, result: "no Euler path (edges not connected)" };
  }
  frames.push(base("All the edges are in one connected piece, so a single walk could reach them all.", 2, { roles: { compare: odd }, badges: degBadges }));
  if (verdict === "odd") {
    frames.push(base(`${plural(odd.length, "node")} have odd degree (${odd.join(", ")}). A walk has only two ends, so at most two can be odd: **no Euler path**.`, 3, { roles: { removed: odd }, badges: degBadges }));
    return { frames, result: `no Euler path (${odd.length} odd nodes)` };
  }
  frames.push(
    base(verdict === "path" ? `Exactly two odd nodes, ${odd[0]} and ${odd[1]}: an Euler path exists and must run from one to the other. Start at ${start}.` : `No odd nodes: there is an Euler circuit, a walk that ends where it started. Start at ${start}.`, 4, {
      roles: { pivot: [start!], compare: odd.filter((v) => v !== start) },
      badges: degBadges,
    }),
  );
  const used = new Set<string>();
  const lit: [string, string][] = [];
  const stack = [start!];
  const path: string[] = [];
  const left = () => Object.fromEntries(ids(g).map((v) => [v, `${adj.get(v)!.filter(({ to }) => !used.has(edgeKey(v, to))).length} left`]));
  const snap = (note: string, line: number, marks: { top?: string; w?: string; popped?: string } = {}): VizFrame => ({
    ...base(note, line, {
      active: marks.top ? [marks.top] : [],
      roles: { swap: marks.popped ? [marks.popped] : [], compare: marks.w ? [marks.w] : [], pivot: [...new Set(stack)].filter((v) => v !== marks.top && v !== marks.w) },
      lit: lit.slice(),
      badges: left(),
    }),
    stacks: [
      { label: "Stack", kind: "stack", items: stack.slice() },
      { label: "Path", kind: "queue", items: path.slice() },
    ],
    vars: { used: `${used.size} of ${g.edges.length}` },
  });
  frames.push(snap(`Put ${start} on the stack. Tags now count each node's unused edges.`, 5, { top: start! }));
  while (stack.length) {
    const v = stack[stack.length - 1];
    const free = adj.get(v)!.filter(({ to }) => !used.has(edgeKey(v, to)));
    const next = free[0];
    if (next) {
      used.add(edgeKey(v, next.to));
      lit.push([v, next.to]);
      stack.push(next.to);
      frames.push(snap(`${v} still has ${free.length === 1 ? "an unused edge" : `${free.length} unused edges`}: take ${v}-${next.to}${free.length > 1 ? " (first alphabetically)" : ""}, mark it used and push ${next.to}.`, 8, { top: next.to }));
    } else {
      const popped = stack.pop()!;
      path.unshift(popped);
      const below = stack[stack.length - 1];
      const resumes = below !== undefined && adj.get(below)!.some(({ to }) => !used.has(edgeKey(below, to)));
      frames.push(
        snap(
          !stack.length
            ? `${popped} is the last node on the stack: pop it. The path is complete.`
            : resumes
              ? `${popped} is stuck: pop it to the front of the path. ${below} below still has unused edges, so the walk resumes there and that detour lands before ${popped}.`
              : `${popped} has no unused edges: pop it to the front of the path.`,
          9,
          { popped, top: stack[stack.length - 1] },
        ),
      );
    }
  }
  frames.push({
    ...base(`${verdict === "circuit" ? "Euler circuit" : "Euler path"}: ${path.join(" ")}. It uses all ${g.edges.length} edges, each exactly once.`, undefined, { roles: { pivot: [path[0]], found: [path[path.length - 1]] }, lit: lit.slice() }),
    stacks: [
      { label: "Stack", kind: "stack", items: [] },
      { label: "Path", kind: "queue", items: path.slice() },
    ],
  });
  return { frames, result: `${verdict === "circuit" ? "circuit" : "path"}: ${path.join(" ")}` };
}

// ── input ──

/** A random connected graph: a ring or a tree, plus `extra` random chords (each chord flips the parity of its two ends). */
function randomGraph(rng: Rng, n: number, extra: number): VizGraph {
  const names = Array.from({ length: n }, (_, i) => String.fromCharCode(65 + i));
  const edges: [string, string][] = [];
  const has = new Set<string>();
  const add = (a: string, b: string) => {
    if (a === b || has.has(edgeKey(a, b))) return false;
    has.add(edgeKey(a, b));
    edges.push([a, b]);
    return true;
  };
  // a cycle through everyone is Eulerian; extra chords then change the parity of their two ends
  const ring = rng.shuffle(names);
  if (rng.chance(0.7)) ring.forEach((v, i) => add(v, ring[(i + 1) % n]));
  else for (let i = 1; i < n; i++) add(ring[rng.int(0, i - 1)], ring[i]);
  for (let k = 0; k < extra; k++) add(rng.pick(names), rng.pick(names));
  return { nodes: layoutNodes(names), edges, directed: false, weighted: false };
}

/** A graph of the wanted kind, retrying random graphs. */
function graphOfKind(rng: Rng, n: number, extra: number, want: "circuit" | "path" | "neither", allowSplit: boolean): VizGraph {
  let g = randomGraph(rng, n, extra);
  for (let tries = 0; tries < 80; tries++) {
    const v = eulerCheck(g).verdict;
    const kind = v === "circuit" ? "circuit" : v === "path" ? "path" : "neither";
    if (kind === want && (v !== "disconnected" || allowSplit)) return g;
    g = randomGraph(rng, n, extra);
    if (want === "neither" && allowSplit && rng.chance(0.3)) {
      // two separate triangles: even degrees everywhere but no single walk
      const names = Array.from({ length: 6 }, (_, i) => String.fromCharCode(65 + i));
      g = { nodes: layoutNodes(names), edges: [["A", "B"], ["B", "C"], ["C", "A"], ["D", "E"], ["E", "F"], ["F", "D"]], directed: false, weighted: false };
    }
  }
  return g;
}

const base = graphInput({
  directed: false,
  weighted: false,
  maxNodes: MAX_NODES,
  default: "A-B, A-C, B-C, B-D, C-D, C-E, D-E\nA@10/50, B@38/15, C@38/85, D@68/15, E@90/70",
  presets: [
    { label: "Path (two odd nodes)", text: "A-B, A-C, B-C, B-D, C-D, C-E, D-E\nA@10/50, B@38/15, C@38/85, D@68/15, E@90/70" },
    { label: "Circuit with a detour", text: "A-B, B-C, C-A, C-D, D-E, E-C\nA@10/25, B@10/80, C@45/52, D@85/20, E@85/85" },
    { label: "Four odd nodes", text: "A-B, A-C, A-D, B-C, B-D, C-D\nA@15/15, B@85/15, C@15/85, D@85/85" },
    { label: "Two pieces", text: "A-B, B-C, C-A, D-E, E-F, F-D\nA@10/30, B@30/80, C@40/25, D@60/25, E@90/30, F@75/80" },
    { label: "Single edge", text: "A-B" },
  ],
});

const input: VizInput<VizGraph> = {
  ...base,
  random: (rng) => formatGraph(randomGraph(rng, rng.int(4, 7), rng.int(0, 3)), false),
};

const graphFrame = (g: VizGraph, note: string, roles: Roles<string> = {}): VizFrame => ({ graph: { nodes: g.nodes, edges: g.edges, directed: false, roles }, note });

/** Every Euler path of a small graph, as space-separated node lists (circuits from every start, both directions). */
function allEulerPaths(g: VizGraph, cap: number): string[] {
  const adj = adjacency(g);
  const out: string[] = [];
  const used = new Set<string>();
  const walk = (path: string[]) => {
    if (out.length > cap) return;
    if (used.size === g.edges.length) {
      out.push(path.join(" "));
      return;
    }
    const v = path[path.length - 1];
    for (const { to } of adj.get(v)!) {
      const k = edgeKey(v, to);
      if (used.has(k)) continue;
      used.add(k);
      path.push(to);
      walk(path);
      path.pop();
      used.delete(k);
    }
  };
  const { verdict, odd, pieces } = eulerCheck(g);
  const starts = verdict === "path" ? odd : verdict === "circuit" ? pieces[0] : [];
  for (const s of starts) walk([s]);
  return out;
}

const CASES = ["An Euler circuit (it can end where it starts)", "An Euler path, but no circuit", "Neither"];

export default defineSim<State, VizGraph>({
  slug: "eulerian-path",
  title: "Euler path (Hierholzer)",
  category: "graphs",
  summary: "Walk every edge exactly once: check the degree rule, then build the walk with Hierholzer's stack.",
  intro:
    "An **Euler path** uses every edge exactly once; an **Euler circuit** also ends where it started. They exist when all the edges are in one piece and 0 nodes (circuit) or exactly 2 nodes (path, from one to the other) have an odd number of edges.\n\nHierholzer's algorithm keeps walking unused edges, pushing each node on a stack. When the top node is stuck, it is popped onto the front of the path, and the walk carries on from the node below. Lit edges are used, the filled node is the top of the stack, and tags count unused edges.",
  kind: "algorithm",
  keywords: ["eulerian path", "euler circuit", "euler tour", "hierholzer", "seven bridges", "odd degree", "reconstruct itinerary"],
  complexity: [
    { label: "Time", value: "O(V + E)", note: "Every edge is pushed once and popped once." },
    { label: "Space", value: "O(V + E)", note: "The used-edge marks, the stack and the path." },
    { label: "Condition check", value: "O(V + E)", note: "Degrees plus one search for connectivity." },
  ],
  input,
  init: (graph) => ({ graph }),
  view: (s) => graphFrame(s.graph, `${s.graph.nodes.length} nodes, ${s.graph.edges.length} edges. Can one walk use every edge exactly once?`),
  snapshot: (s) => formatGraph(s.graph),
  ops: [
    {
      id: "run",
      label: "Find Euler path",
      run(s) {
        const { frames, result } = eulerFrames(s.graph);
        return { frames, state: s, result };
      },
    },
  ],
  code: { run: CODE },
  practice: [
    {
      id: "which-case",
      label: "Circuit, path or neither",
      generate(rng, difficulty): VizQuestion {
        const want = rng.pick(["circuit", "path", "neither"] as const);
        const n = difficulty === 1 ? 4 : difficulty === 2 ? 5 : 6;
        const g = graphOfKind(rng, n, difficulty, want, difficulty === 3);
        const { verdict, odd, degree, pieces } = eulerCheck(g);
        const answer = verdict === "circuit" ? 0 : verdict === "path" ? 1 : 2;
        const degrees = ids(g).map((v) => `${v} ${degree[v]}`).join(", ");
        const why =
          verdict === "disconnected"
            ? `The edges form ${pieces.length} separate pieces, so no single walk covers them, whatever the degrees.`
            : verdict === "circuit"
              ? `Degrees: ${degrees}. All even and connected, so there is an Euler circuit.`
              : verdict === "path"
                ? `Degrees: ${degrees}. Exactly two are odd (${odd.join(", ")}), so an Euler path runs between them, but it can't close into a circuit.`
                : `Degrees: ${degrees}. ${odd.length} nodes are odd, more than the two ends a walk has, so neither exists.`;
        return {
          kind: "choice",
          prompt: "Which does this graph have?",
          options: CASES,
          answer,
          explanation: why,
          frame: graphFrame(g, "Count the edges at each node."),
          data: { graph: formatGraph(g) },
        };
      },
    },
    {
      id: "other-end",
      label: "Where the path ends",
      generate(rng, difficulty): VizQuestion {
        const g = graphOfKind(rng, difficulty === 1 ? 4 : difficulty === 2 ? 6 : 7, difficulty + 1, "path", false);
        const { odd, degree, verdict } = eulerCheck(g);
        // graphOfKind can fall back to another kind after many tries; a fixed path graph keeps the question sound
        const ok = verdict === "path";
        const gg: VizGraph = ok ? g : { nodes: layoutNodes(["A", "B", "C", "D"]), edges: [["A", "B"], ["B", "C"], ["C", "A"], ["C", "D"]], directed: false, weighted: false };
        const ends = ok ? odd : ["C", "D"];
        const from = rng.pick(ends);
        const to = ends.find((v) => v !== from)!;
        return {
          kind: "pick",
          prompt: `An Euler path through this graph starts at **${from}**. Where must it end? Tap the node.`,
          answer: to,
          explanation: `Every node in the middle of a walk is entered and left, using edges in pairs, so it has even degree. The two odd nodes are the ends: ${from} and ${to}${ok ? ` (degrees ${degree[from]} and ${degree[to]})` : ""}.`,
          frame: graphFrame(gg, `Start at ${from}.`, { pivot: [from] }),
          data: { graph: formatGraph(gg), from },
        };
      },
    },
    {
      id: "euler-path",
      label: "Write an Euler path",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 4 : difficulty === 2 ? 5 : 6;
        let g = graphOfKind(rng, n, difficulty, rng.chance(0.5) ? "path" : "circuit", false);
        let paths = allEulerPaths(g, 600);
        for (let tries = 0; tries < 30 && (!paths.length || paths.length > 600); tries++) {
          g = graphOfKind(rng, n, difficulty, rng.chance(0.5) ? "path" : "circuit", false);
          paths = allEulerPaths(g, 600);
        }
        if (!paths.length || paths.length > 600) {
          g = { nodes: layoutNodes(["A", "B", "C", "D"]), edges: [["A", "B"], ["B", "C"], ["C", "A"], ["C", "D"]], directed: false, weighted: false };
          paths = allEulerPaths(g, 600);
        }
        const { verdict, start } = eulerCheck(g);
        const mine = hierholzer(g, start!).join(" ");
        return {
          kind: "text",
          prompt: `Type a walk that uses every edge exactly once, as node names separated by spaces${verdict === "path" ? " (start at one of the two odd nodes)" : ""}.`,
          answer: [mine, ...paths.filter((p) => p !== mine)],
          explanation: `${verdict === "path" ? "Two nodes are odd, so the walk runs between them." : "Every degree is even, so the walk can start anywhere and come back."} Any walk covering all ${g.edges.length} edges once counts; Hierholzer from ${start} finds ${mine}.`,
          frame: graphFrame(g, `${g.edges.length} edges to cover.`),
          data: { graph: formatGraph(g) },
        };
      },
    },
  ],
});
