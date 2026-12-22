import type { Roles } from "../../../../learn/widgets/iv/model.ts";
import { formatGraph, graphInput, layoutNodes } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizGraph, type VizInput, type VizQuestion } from "../../types.ts";

/**
 * Floyd-Warshall on a directed weighted graph. The distance matrix is drawn as a grid (row = from, column = to). Round
 * k allows paths to pass through node k: every pair i, j asks whether going i → k → j beats the best known i → j. After
 * the last round every cell is a shortest distance, a negative number on the diagonal means a round trip from that
 * node adds up below 0 (so there is a negative cycle; every negative cycle leaves at least one such mark), and the
 * `next` table rebuilds any path. Nodes are taken in alphabetical order.
 */

type State = { graph: VizGraph };
type Cell = { r: number; c: number; tone: "active" | "done" | "path" | "wall" };

const MAX_NODES = 6;

const CODE: Record<string, string[]> = {
  run: [
    "dist = edge weights, 0 on the diagonal, ∞ elsewhere",
    "for each node k:",
    "  for each node i:",
    "    for each node j:",
    "      if dist[i][k] + dist[k][j] < dist[i][j]:",
    "        dist[i][j] = dist[i][k] + dist[k][j]",
    "        next[i][j] = next[i][k]",
    "any dist[v][v] < 0: there is a negative cycle",
  ],
  path: [
    "run Floyd-Warshall, keeping next[i][j]",
    "if dist[s][t] is ∞: there is no path",
    "if a negative cycle sits on the way: no answer",
    "path = [s]; u = s",
    "while u != t:",
    "  u = next[u][t]; add u to path",
  ],
};

const ids = (g: VizGraph) => g.nodes.map((n) => n.id).sort();
const fmt = (v: number) => (v === Infinity ? "∞" : String(v));

/** Floyd-Warshall without frames: the matrix after every round (rounds[0] is the start), the final next table and the nodes with a negative diagonal. */
export function fwPlain(g: VizGraph) {
  const names = ids(g);
  const n = names.length;
  const at = new Map(names.map((id, i) => [id, i]));
  const d = names.map((_, i) => names.map((__, j) => (i === j ? 0 : Infinity)));
  const next: (number | null)[][] = names.map((_, i) => names.map((__, j) => (i === j ? i : null)));
  for (const [a, b, w] of g.edges) {
    const [i, j] = [at.get(a)!, at.get(b)!];
    if ((w ?? 1) < d[i][j]) {
      d[i][j] = w ?? 1;
      next[i][j] = j;
    }
  }
  const rounds = [d.map((r) => r.slice())];
  for (let k = 0; k < n; k++) {
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        if (d[i][k] === Infinity || d[k][j] === Infinity) continue;
        if (d[i][k] + d[k][j] < d[i][j]) {
          d[i][j] = d[i][k] + d[k][j];
          next[i][j] = next[i][k];
        }
      }
    }
    rounds.push(d.map((r) => r.slice()));
  }
  const negative = names.filter((_, i) => d[i][i] < 0);
  return { names, d, next, rounds, negative };
}

/** The path s → t from the next table, or why there is none. */
function pathPlain(g: VizGraph, s: string, t: string): { path: string[] | null; why: "none" | "negative" | null; dist: number } {
  const { names, d, next } = fwPlain(g);
  const [si, ti] = [names.indexOf(s), names.indexOf(t)];
  if (d[si][ti] === Infinity) return { path: null, why: "none", dist: Infinity };
  if (names.some((_, w) => d[si][w] !== Infinity && d[w][ti] !== Infinity && d[w][w] < 0)) return { path: null, why: "negative", dist: d[si][ti] };
  const path = [s];
  let u = si;
  for (let step = 0; u !== ti && step < names.length; step++) {
    u = next[u][ti]!;
    path.push(names[u]);
  }
  return { path, why: null, dist: d[si][ti] };
}

/** The matrix as a grid with a header row and column, so the learner can read row and column names. */
function gridOf(names: string[], d: number[][]): (number | string)[][] {
  return [["", ...names], ...names.map((id, i) => [id, ...d[i].map(fmt)])];
}

function nextGrid(names: string[], next: (number | null)[][]): (number | string)[][] {
  return [["", ...names], ...names.map((id, i) => [id, ...next[i].map((v) => (v === null ? "–" : names[v]))])];
}

/** A cell of the matrix (0-based i, j) in grid coordinates (the header takes row and column 0). */
const cell = (i: number, j: number, tone: Cell["tone"]): Cell => ({ r: i + 1, c: j + 1, tone });

const graphPart = (g: VizGraph, roles: Roles<string> = {}, activeEdges: [string, string][] = [], done: string[] = []) => ({
  nodes: g.nodes,
  edges: g.edges,
  directed: true,
  roles,
  activeEdges,
  done,
});

function runFrames(g: VizGraph): { frames: VizFrame[]; d: number[][]; names: string[]; negative: string[]; updates: number } {
  const names = ids(g);
  const n = names.length;
  const at = new Map(names.map((id, i) => [id, i]));
  const d = names.map((_, i) => names.map((__, j) => (i === j ? 0 : Infinity)));
  for (const [a, b, w] of g.edges) d[at.get(a)!][at.get(b)!] = Math.min(d[at.get(a)!][at.get(b)!], w ?? 1);
  const frames: VizFrame[] = [];
  let updates = 0;
  const snap = (note: string, line: number, cells: Cell[], roles: Roles<string>, vars: Record<string, string | number>): VizFrame => ({
    grid: gridOf(names, d),
    cells,
    graph: graphPart(g, roles),
    vars,
    line,
    note,
  });
  frames.push(snap(`Start with direct edges only: each cell is the edge weight, 0 on the diagonal, ∞ where there is no edge yet.`, 1, [], {}, { k: "–", updates: 0 }));
  for (let k = 0; k < n; k++) {
    const K = names[k];
    const lane: Cell[] = [];
    for (let x = 0; x < n; x++) {
      lane.push(cell(x, k, "path"));
      if (x !== k) lane.push(cell(k, x, "path"));
    }
    frames.push(snap(`Round ${k + 1}: paths may now pass through **${K}**. Only cells with a finite ${K} column entry and ${K} row entry can get shorter.`, 2, lane, { pivot: [K] }, { k: K, updates }));
    for (let i = 0; i < n; i++) {
      if (d[i][k] === Infinity) continue;
      for (let j = 0; j < n; j++) {
        if (d[k][j] === Infinity) continue;
        // read both parts before writing: when k is i or j, the written cell is one of them
        const [ik, kj] = [d[i][k], d[k][j]];
        const via = ik + kj;
        const better = via < d[i][j];
        // i == k or j == k can only improve when dist[k][k] < 0, and i == j only when a negative cycle shows up, so quiet checks there are skipped
        if ((i === k || j === k || i === j) && !better) continue;
        const [I, J] = [names[i], names[j]];
        const operands = [cell(i, k, "path"), cell(k, j, "path")];
        const roles = { compare: i === j ? [I] : [I, J], pivot: [K] };
        const route = i === j ? `${I} → ${K} → ${I}` : `${I} → ${K} → ${J}`;
        if (!better) {
          frames.push(snap(`${route} costs ${ik} + ${kj} = ${via}, not less than ${fmt(d[i][j])}: keep ${fmt(d[i][j])}.`, 5, [cell(i, j, "active"), ...operands], roles, { k: K, i: I, j: J }));
          continue;
        }
        const old = d[i][j];
        d[i][j] = via;
        updates++;
        frames.push(
          snap(
            i === j
              ? `${route} costs ${via}, below 0: a round trip from ${I} that adds up to less than nothing, so there is a negative cycle.`
              : `${route} costs ${ik} + ${kj} = ${via}, less than ${fmt(old)}: going through ${K} is shorter, so write ${via}.`,
            6,
            [cell(i, j, "active"), ...operands],
            { swap: i === j ? [I] : [I, J], pivot: [K] },
            { k: K, i: I, j: J },
          ),
        );
      }
    }
  }
  const negative = names.filter((_, i) => d[i][i] < 0);
  frames.push(
    negative.length
      ? snap(
          `Negative diagonal at ${negative.join(", ")}: a round trip from there adds up below 0, so the graph has a negative cycle and paths that can use it have no minimum.`,
          8,
          negative.map((v) => cell(names.indexOf(v), names.indexOf(v), "active")),
          { removed: negative },
          { k: "–", updates },
        )
      : snap(`Done after ${n} round${n === 1 ? "" : "s"} and ${updates} update${updates === 1 ? "" : "s"}: every cell is a shortest distance, and ∞ means no path at all.`, 8, [], {}, { k: "–", updates }),
  );
  return { frames, d, names, negative, updates };
}

function pathFrames(g: VizGraph, s: string, t: string): { frames: VizFrame[]; result: string } {
  const { names, d, next } = fwPlain(g);
  const [si, ti] = [names.indexOf(s), names.indexOf(t)];
  const frames: VizFrame[] = [];
  const target = cell(si, ti, "active");
  frames.push({ grid: gridOf(names, d), cells: [target], graph: graphPart(g, { pivot: [s], compare: s === t ? [] : [t] }), vars: { s, t, "dist[s][t]": fmt(d[si][ti]) }, line: 1, note: `After all rounds, dist[${s}][${t}] is ${fmt(d[si][ti])}. The next table says where to step first on each best path.` });
  if (d[si][ti] === Infinity) {
    frames.push({ cells: [target], graph: graphPart(g, { removed: [t], pivot: [s] }), line: 2, note: `dist[${s}][${t}] is ∞: no chain of edges leads from ${s} to ${t}, so there is no path to rebuild.` });
    return { frames, result: "no path" };
  }
  const bad = names.filter((_, w) => d[si][w] !== Infinity && d[w][ti] !== Infinity && d[w][w] < 0);
  if (bad.length) {
    frames.push({ cells: bad.map((v) => cell(names.indexOf(v), names.indexOf(v), "active")), graph: graphPart(g, { removed: bad, pivot: [s], compare: [t] }), line: 3, note: `${s} can reach the negative cycle through ${bad.join(", ")} and come back to ${t}: going round again always helps, so no shortest path exists.` });
    return { frames, result: "negative cycle" };
  }
  const path = [s];
  let u = si;
  frames.push({ grid: nextGrid(names, next), cells: [cell(si, ti, "active")], graph: graphPart(g, { compare: [s], found: [t] }), vars: { u: s, path: s }, line: 4, note: `Switch to the next table: next[u][${t}] is the first step from u on a best path to ${t}. Start the path at ${s}.` });
  for (let step = 0; u !== ti && step < names.length; step++) {
    const from = u;
    u = next[u][ti]!;
    path.push(names[u]);
    const edges = path.slice(1).map((v, k) => [path[k], v] as [string, string]);
    const arrived = u === ti;
    frames.push({
      cells: [cell(from, ti, "path"), ...(arrived ? [] : [cell(u, ti, "active")])],
      graph: graphPart(g, arrived ? { found: [t] } : { compare: [names[u]], found: [t] }, edges, path.slice(0, -1)),
      vars: { u: names[u], path: path.join(" ") },
      line: 6,
      note: arrived ? `next[${names[from]}][${t}] is ${t}: arrived. The path ${path.join(" → ")} has length ${d[si][ti]}.` : `next[${names[from]}][${t}] is ${names[u]}: step to ${names[u]}, then look up row ${names[u]}.`,
    });
  }
  if (s === t) frames.push({ cells: [target], graph: graphPart(g, { found: [s] }), line: 5, note: `The path from ${s} to itself is just ${s}, length 0.` });
  return { frames, result: `${path.join(" ")} (length ${d[si][ti]})` };
}

/** Every simple cycle with a negative total, each listed once starting from its smallest node (graphs are tiny). */
function negativeCycles(g: VizGraph): string[][] {
  const names = ids(g);
  const out: string[][] = [];
  const walk = (start: string, path: string[], sum: number) => {
    const u = path[path.length - 1];
    for (const [a, b, w] of g.edges) {
      if (a !== u) continue;
      if (b === start && sum + (w ?? 1) < 0) out.push(path.slice());
      else if (b > start && !path.includes(b)) walk(start, [...path, b], sum + (w ?? 1));
    }
  };
  for (const v of names) walk(v, [v], 0);
  return out;
}

const cycleWeight = (g: VizGraph, c: string[]) => c.reduce((sum, v, i) => sum + (g.edges.find(([a, b]) => a === v && b === c[(i + 1) % c.length])?.[2] ?? 0), 0);

// ── input ──

const base = graphInput({
  directed: true,
  weighted: true,
  maxNodes: MAX_NODES,
  weights: [-9, 9],
  default: "A>B:4, A>C:9, B>C:3, B>D:7, C>D:1, D>A:2, C>E:6, D>E:5\nA@12/50, B@38/15, C@38/85, D@65/50, E@90/50",
  presets: [
    { label: "Detours win", text: "A>B:4, A>C:9, B>C:3, B>D:7, C>D:1, D>A:2, C>E:6, D>E:5\nA@12/50, B@38/15, C@38/85, D@65/50, E@90/50" },
    { label: "Negative edge, no cycle", text: "A>B:2, B>C:-3, A>C:4, C>D:2, B>D:6\nA@12/50, B@40/15, C@60/85, D@88/50" },
    { label: "Negative cycle", text: "A>B:1, B>C:-4, C>A:2, C>D:3, D>E:1\nA@15/20, B@40/80, C@50/30, D@75/30, E@90/80" },
    { label: "Not strongly connected", text: "A>B:3, B>C:2, D>C:1, D>E:4\nA@15/30, B@40/30, C@65/30, D@40/80, E@80/80" },
    { label: "One node", text: "A" },
  ],
});

/** Random graphs: mostly positive weights, the odd negative one, so a negative cycle is possible but not the norm. */
function randomGraph(rng: Rng, n: number, negatives: number): VizGraph {
  const names = Array.from({ length: n }, (_, i) => String.fromCharCode(65 + i));
  const edges: [string, string, number][] = [];
  const has = new Set<string>();
  const add = (a: string, b: string) => {
    if (a === b || has.has(`${a}>${b}`) || has.has(`${b}>${a}`)) return;
    has.add(`${a}>${b}`);
    edges.push([a, b, rng.chance(negatives) ? -rng.int(1, 4) : rng.int(1, 9)]);
  };
  const order = rng.shuffle(names);
  for (let i = 1; i < n; i++) {
    const other = order[rng.int(0, i - 1)];
    if (rng.chance(0.5)) add(other, order[i]);
    else add(order[i], other);
  }
  for (let k = rng.int(2, n); k > 0; k--) add(rng.pick(names), rng.pick(names));
  return { nodes: layoutNodes(names), edges, directed: true, weighted: true };
}

const input: VizInput<VizGraph> = {
  ...base,
  help: `${base.help} Negative weights are allowed.`,
  random: (rng) => formatGraph(randomGraph(rng, rng.int(4, MAX_NODES), 0.18), false),
};

const graphFrame = (g: VizGraph, note: string, roles: Roles<string> = {}): VizFrame => ({ graph: graphPart(g, roles), note });

const nodeOptions = (s: State) => ids(s.graph).map((id) => ({ value: id, label: id }));

/** A graph without a negative cycle (retrying), for the questions that need real distances. */
function cleanGraph(rng: Rng, n: number, negatives: number): VizGraph {
  for (let tries = 0; tries < 40; tries++) {
    const g = randomGraph(rng, n, negatives);
    if (!fwPlain(g).negative.length) return g;
  }
  return randomGraph(rng, n, 0);
}

export default defineSim<State, VizGraph>({
  slug: "floyd-warshall",
  title: "Floyd-Warshall",
  category: "graphs",
  summary: "All-pairs shortest paths in a distance matrix, one round per node, with negative-cycle detection.",
  intro:
    "The grid is the distance matrix: row = from, column = to. Round k lets paths pass through node k, so each cell asks one question: is going **through k** shorter than the best route known so far?\n\nThe outlined cells are the two halves of the detour (row i to k, then k to j) and the filled cell is the one being decided. After the last round, a negative number on the diagonal means a round trip from that node adds up below 0: the graph has a **negative cycle**. **Find path** rebuilds a route from the `next` table.",
  kind: "algorithm",
  keywords: ["all pairs shortest path", "apsp", "distance matrix", "negative cycle", "dynamic programming", "transitive closure"],
  complexity: [
    { label: "Time", value: "O(V³)", note: "Three nested loops over the nodes, whatever the number of edges." },
    { label: "Space", value: "O(V²)", note: "The matrix, updated in place, plus the next table for paths." },
    { label: "Negative edges", value: "Allowed", note: "Negative cycles are detected, not solved: dist[v][v] turns negative." },
  ],
  input,
  init: (graph) => ({ graph }),
  view: (s) => {
    const { names, rounds } = fwPlain(s.graph);
    return { grid: gridOf(names, rounds[0]), ...graphFrame(s.graph, `${names.length} nodes, ${s.graph.edges.length} edges. The grid holds only direct edges so far; press Run to improve it.`) };
  },
  snapshot: (s) => formatGraph(s.graph),
  ops: [
    {
      id: "run",
      label: "Run Floyd-Warshall",
      run(s) {
        const { frames, negative, updates } = runFrames(s.graph);
        return { frames, state: s, result: negative.length ? `negative cycle through ${negative.join(" ")}` : `${updates} updates` };
      },
    },
    {
      id: "path",
      label: "Find path",
      params: [
        { id: "from", label: "From", kind: "choice", options: nodeOptions, default: (s) => ids(s.graph)[0] ?? "" },
        { id: "to", label: "To", kind: "choice", options: nodeOptions, default: (s) => ids(s.graph).at(-1) ?? "" },
      ],
      run(s, p) {
        const { frames, result } = pathFrames(s.graph, String(p.from), String(p.to));
        return { frames, state: s, result };
      },
    },
  ],
  code: CODE,
  practice: [
    {
      id: "distance",
      label: "Shortest distance",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 4 : 5;
        let best: { g: VizGraph; s: string; t: string } | null = null;
        for (let tries = 0; tries < 40 && !best; tries++) {
          const g = cleanGraph(rng, n, difficulty === 3 ? 0.25 : 0);
          const { names, d } = fwPlain(g);
          const pairs: [string, string][] = [];
          // prefer pairs whose best route is not the direct edge
          for (const [i, a] of names.entries()) for (const [j, b] of names.entries()) if (i !== j && d[i][j] !== Infinity && !g.edges.some(([x, y, w]) => x === a && y === b && w === d[i][j])) pairs.push([a, b]);
          if (pairs.length) {
            const [s, t] = rng.pick(pairs);
            best = { g, s, t };
          }
        }
        const { g, s, t } = best ?? { g: { nodes: layoutNodes(["A", "B", "C"]), edges: [["A", "B", 2], ["B", "C", 3], ["A", "C", 9]] as [string, string, number][], directed: true, weighted: true }, s: "A", t: "C" };
        const { path, dist } = pathPlain(g, s, t);
        return {
          kind: "number",
          prompt: `What is the shortest distance from **${s}** to **${t}**? Edges are one-way.${difficulty === 3 ? " Some weights are negative, but there is no negative cycle." : ""}`,
          answer: dist,
          explanation: `Floyd-Warshall tries every node as a stopover. The best route is ${path!.join(" → ")}, which adds up to ${dist}; no other chain of edges from ${s} to ${t} is cheaper.`,
          frame: graphFrame(g, `From ${s} to ${t}.`, { pivot: [s], compare: [t] }),
          data: { graph: formatGraph(g), source: s, target: t },
        };
      },
    },
    {
      id: "after-round",
      label: "A cell after one round",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 3 ? 5 : 4;
        let pick: { g: VizGraph; k: number; i: number; j: number } | null = null;
        for (let tries = 0; tries < 60 && !pick; tries++) {
          const g = cleanGraph(rng, n, 0);
          const { rounds } = fwPlain(g);
          const k = difficulty === 1 ? 0 : rng.int(0, n - 1);
          const changed: [number, number][] = [];
          for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (rounds[k + 1][i][j] !== rounds[k][i][j]) changed.push([i, j]);
          if (changed.length) {
            const [i, j] = rng.pick(changed);
            pick = { g, k, i, j };
          }
        }
        const fallback: VizGraph = { nodes: layoutNodes(["A", "B", "C", "D"]), edges: [["B", "A", 2], ["A", "C", 3], ["B", "C", 8], ["C", "D", 1]], directed: true, weighted: true };
        const { g, k, i, j } = pick ?? { g: fallback, k: 0, i: 1, j: 2 };
        const { names, rounds } = fwPlain(g);
        const [K, I, J] = [names[k], names[i], names[j]];
        const before = rounds[k];
        const after = rounds[k + 1][i][j];
        return {
          kind: "number",
          prompt: `This is the matrix just before round **k = ${K}**. What is dist[${I}][${J}] after that round?`,
          answer: after,
          explanation: `Round ${K} compares dist[${I}][${K}] + dist[${K}][${J}] = ${before[i][k]} + ${before[k][j]} = ${before[i][k] + before[k][j]} with the old value ${fmt(before[i][j])}, and keeps the smaller: ${after}.`,
          frame: { grid: gridOf(names, before), cells: [cell(i, j, "active"), cell(i, k, "path"), cell(k, j, "path")], graph: graphPart(g, { pivot: [K] }), note: `Before round ${K}.` },
          data: { graph: formatGraph(g), k: K, from: I, to: J },
        };
      },
    },
    {
      id: "negative-cycle",
      label: "Nodes on a negative cycle",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 4 : difficulty === 2 ? 5 : 6;
        // aim for a negative cycle about two times in three
        const want = rng.chance(0.65);
        let g = randomGraph(rng, n, 0.3);
        for (let tries = 0; tries < 60 && fwPlain(g).negative.length > 0 !== want; tries++) g = randomGraph(rng, n, 0.3);
        const cycles = negativeCycles(g);
        const on = [...new Set(cycles.flat())].sort();
        const answer = on.length ? on.join(" ") : "none";
        const shown = cycles.slice(0, 2).map((c) => `${[...c, c[0]].join(" → ")} (${cycleWeight(g, c)})`);
        return {
          kind: "text",
          prompt: `Which nodes lie on a cycle whose weights add up to **less than 0**? Edges are one-way. Type them in alphabetical order separated by spaces, or \`none\`.`,
          answer: [answer],
          explanation: on.length
            ? `Floyd-Warshall would flag this with a negative diagonal entry. The negative cycle${cycles.length === 1 ? " is" : "s include"} ${shown.join(" and ")}, so the nodes on one are ${on.join(", ")}.`
            : `Every cycle here adds up to 0 or more, so no diagonal entry ever drops below 0 and the answer is none.`,
          frame: graphFrame(g, "Look for cycles whose weights add up to less than 0."),
          data: { graph: formatGraph(g) },
        };
      },
    },
  ],
});
