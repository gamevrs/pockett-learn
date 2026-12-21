import { graphInput, layoutNodes } from "../../input.ts";
import { defineSim, type Parsed, type Rng, type VizFrame, type VizGraph, type VizGraphNode, type VizInput, type VizQuestion } from "../../types.ts";

/**
 * One graph, three ways to store it, all drawn live: the adjacency matrix (the grid), the adjacency lists (the table
 * beside it) and the edge list (the row of cells). Edges can be two-way or one-way, with or without weights. Queries
 * (has-edge, neighbours, degree) run on all three so the cost of each is visible; edits update all three at once.
 */

type Edge = [string, string, number];
export interface RepState {
  nodes: VizGraphNode[];
  /** As listed. Two-way graphs keep one entry per pair; one-way graphs may hold both a>b and b>a. */
  edges: Edge[];
  directed: boolean;
  weighted: boolean;
}

const MAX_NODES = 7;
const MAX_EDGES = 16;

const CODE: Record<string, string[]> = {
  "has-edge": [
    "matrix: answer = M[u][v] is set   (1 look)",
    "list: for each x in adj[u]:",
    "  if x == v: answer yes   (up to deg(u) looks)",
    "edge list: for each edge (a, b):",
    "  if it joins u to v: answer yes   (up to E looks)",
    "all three agree; only the cost differs",
  ],
  neighbours: ["matrix: for each node x: if M[u][x] is set: emit x", "list: emit adj[u] as it is", "edge list: for each edge from u: emit its other end"],
  degree: ["matrix: count the set cells in row u   (V looks)", "one-way: in-degree = set cells in column u", "list: degree = length of adj[u]", "edge list: count the edges that touch u   (E looks)"],
  "add-edge": ["matrix: M[u][v] = w   (two-way: M[v][u] = w too)", "list: append v to adj[u]   (two-way: u to adj[v])", "edge list: append (u, v, w)"],
  "remove-edge": ["matrix: clear M[u][v]   (two-way: M[v][u] too)", "list: find v in adj[u], remove it (and u in adj[v])", "edge list: find (u, v) and remove it"],
  "add-node": ["matrix: add a row and a column of empty cells", "list: add an empty list for the new node", "edge list: unchanged until the node gets an edge"],
  "set-type": ["two-way: M is symmetric; each edge is in two lists", "one-way: M[u][v] is set for the edge u -> v only", "weights: cells and entries hold the weight"],
};

const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const ids = (s: RepState) => s.nodes.map((n) => n.id).sort(byId);

/** The edge between u and v as stored (direction respected for one-way graphs). */
function edgeBetween(s: RepState, u: string, v: string): Edge | undefined {
  return s.edges.find(([a, b]) => (a === u && b === v) || (!s.directed && a === v && b === u));
}

/** Neighbours of u (one-way: successors) with weights, sorted by name. */
function adj(s: RepState, u: string): { to: string; w: number }[] {
  const out: { to: string; w: number }[] = [];
  for (const [a, b, w] of s.edges) {
    if (a === u) out.push({ to: b, w });
    else if (!s.directed && b === u) out.push({ to: a, w });
  }
  return out.sort((p, q) => byId(p.to, q.to));
}

const inNeighbours = (s: RepState, u: string) => s.edges.filter(([, b]) => b === u).map(([a]) => a).sort(byId);
const edgeText = (s: RepState, [a, b, w]: Edge) => `${a}${s.directed ? ">" : "-"}${b}${s.weighted ? `:${w}` : ""}`;
const cellText = (s: RepState, u: string, v: string) => {
  const e = edgeBetween(s, u, v);
  return s.weighted ? (e ? e[2] : "·") : e ? 1 : 0;
};

interface Marks {
  cells?: { u: string; v: string; tone: "active" | "path" | "done" }[];
  nodes?: { found?: string[]; swap?: string[]; compare?: string[]; pivot?: string[]; removed?: string[] };
  edges?: [string, string][];
  array?: { found?: number[]; swap?: number[]; compare?: number[]; removed?: number[] };
  done?: number[];
}

function repFrame(s: RepState, note: string, line: number | undefined, m: Marks = {}): VizFrame {
  const order = ids(s);
  const at = (id: string) => order.indexOf(id) + 1;
  return {
    graph: {
      nodes: s.nodes,
      edges: s.edges.map(([a, b, w]) => (s.weighted ? [a, b, w] : [a, b])),
      directed: s.directed,
      activeEdges: m.edges ?? [],
      roles: m.nodes ?? {},
    },
    grid: [["", ...order], ...order.map((u) => [u, ...order.map((v) => cellText(s, u, v))])],
    cells: (m.cells ?? []).map(({ u, v, tone }) => ({ r: at(u), c: at(v), tone })),
    vars: Object.fromEntries(order.map((u) => [`adj[${u}]`, adj(s, u).map(({ to, w }) => (s.weighted ? `${to}:${w}` : to)).join(" ") || "–"])),
    array: s.edges.map((e) => edgeText(s, e)),
    roles: m.array ?? {},
    done: m.done ?? [],
    line,
    note,
  };
}

const kind = (s: RepState) => `${s.directed ? "one-way" : "two-way"}${s.weighted ? ", weighted" : ""}`;

function view(s: RepState): VizFrame {
  const n = s.nodes.length;
  const E = s.edges.length;
  return repFrame(s, `${n} node${n === 1 ? "" : "s"}, ${E} ${kind(s)} edge${E === 1 ? "" : "s"}. The matrix has ${n * n} cells, the lists ${s.directed ? E : 2 * E} entries, the edge list ${E}.`, undefined);
}

/** A free spot for a new node: the slot of a 7-node circle (or the centre) farthest from every existing node. */
function freeSpot(s: RepState): { x: number; y: number } {
  const slots = [...layoutNodes(["1", "2", "3", "4", "5", "6", "7"]), { id: "c", x: 50, y: 50 }];
  let best = slots[0];
  let bestD = -1;
  for (const p of slots) {
    const d = Math.min(Infinity, ...s.nodes.map((n) => Math.hypot(n.x - p.x, n.y - p.y)));
    if (d > bestD) {
      best = p;
      bestD = d;
    }
  }
  return { x: best.x, y: best.y };
}

// ── input: the text decides one-way (any >) and weighted (any weight given) ──

const PRESETS = [
  { label: "Two-way, 5 nodes", text: "A-B, A-C, B-C, B-D, C-E, D-E\nA@15/50, B@40/15, C@40/85, D@75/20, E@75/80" },
  { label: "One-way", text: "A>B, B>C, C>A, A>D, D>C\nA@15/50, B@50/15, C@85/50, D@50/85" },
  { label: "Weighted roads", text: "A-B:4, A-C:2, B-C:5, C-D:8, B-D:3\nA@15/50, B@50/15, C@50/85, D@85/50" },
  { label: "Both ways", text: "A>B:2, B>A:7, B>C:1, C>B:1\nA@15/50, B@50/50, C@85/50" },
  { label: "No edges", text: "A, B, C" },
  { label: "One node", text: "A" },
];

const make = (directed: boolean, weighted: boolean, weights: [number, number] = [1, 9]) => graphInput({ directed, weighted, maxNodes: MAX_NODES, weights, randomNodes: [4, 6], default: PRESETS[0].text });
const twoWay = make(false, true);
const oneWay = make(true, true);
const randoms = [make(false, false), make(true, false), make(false, true), make(true, true)];
const EDGE_WITH_WEIGHT = /^[A-Za-z0-9]{1,3}\s*(?:-|>|->)\s*[A-Za-z0-9]{1,3}\s*[:\s]\s*-?\d+$/;

function parse(text: string): Parsed<VizGraph> {
  const items = text.split(/[\n,]+/).map((x) => x.trim()).filter(Boolean);
  const arrows = items.some((x) => />/.test(x));
  const dashes = items.some((x) => /^[A-Za-z0-9]{1,3}\s*-(?!>)/.test(x));
  if (arrows && dashes) return { ok: false, error: "Use one kind of edge: A-B for two-way edges or A>B for one-way edges, not both." };
  const p = (arrows ? oneWay : twoWay).parse(text);
  if (!p.ok) return p;
  if (p.value.edges.length > MAX_EDGES) return { ok: false, error: `Use at most ${MAX_EDGES} edges (you have ${p.value.edges.length}).` };
  return { ok: true, value: { ...p.value, weighted: items.some((x) => EDGE_WITH_WEIGHT.test(x)) } };
}

const input: VizInput<VizGraph> = {
  ...twoWay,
  help: `One edge per line or comma: A-B for two-way, A>B for one-way (use one kind throughout), A-B:4 for a weight from 1 to 9. Up to ${MAX_NODES} nodes and ${MAX_EDGES} edges. Add A@20/30 to place a node.`,
  presets: PRESETS,
  random: (rng: Rng) => rng.pick(randoms).random(rng),
  parse,
};

// ── practice ──

function randomRep(rng: Rng, n: number, extra: number, directed: boolean, weighted: boolean): RepState {
  const names = Array.from({ length: n }, (_, i) => String.fromCharCode(65 + i));
  const edges: Edge[] = [];
  const has = new Set<string>();
  const add = (a: string, b: string) => {
    const k = directed ? `${a}>${b}` : [a, b].sort().join("-");
    if (a === b || has.has(k)) return;
    has.add(k);
    edges.push([a, b, rng.int(1, 9)]);
  };
  const order = rng.shuffle(names);
  for (let i = 1; i < n; i++) {
    const other = order[rng.int(0, i - 1)];
    if (rng.chance(0.5)) add(other, order[i]);
    else add(order[i], other);
  }
  for (let k = 0; k < extra; k++) add(rng.pick(names), rng.pick(names));
  return { nodes: layoutNodes(names), edges, directed, weighted };
}

const asText = (s: RepState) => [...s.edges.map((e) => edgeText(s, e)), ...s.nodes.filter((n) => !s.edges.some(([a, b]) => a === n.id || b === n.id)).map((n) => n.id)].join(", ");
const drawing = (s: RepState, note: string): VizFrame => ({ graph: { nodes: s.nodes, edges: s.edges.map(([a, b, w]) => (s.weighted ? [a, b, w] : [a, b])), directed: s.directed }, note });

const nodeChoice = (id: string, label: string, pick: (s: RepState) => string) => ({ id, label, kind: "choice" as const, options: (s: RepState) => ids(s).map((x) => ({ value: x, label: x })), default: pick });

export default defineSim<RepState, VizGraph>({
  slug: "graph-representations",
  title: "Graph representations",
  category: "graphs",
  summary: "See one graph as an adjacency matrix, adjacency lists and an edge list, and what each costs to query.",
  intro:
    "The same graph can be stored three ways. The **adjacency matrix** (the grid) has a cell for every ordered pair of nodes: row u, column v is set when there is an edge u to v. The **adjacency lists** (the table) give each node its neighbours. The **edge list** (the row of cells) just lists the edges.\n\nAsk the same question of all three and watch the cost: the matrix answers \"is there an edge?\" in one look but uses V² cells; lists use space for the edges only and hand you a node's neighbours directly; the edge list is smallest to build but every query scans it. Switch between two-way and one-way edges, and weights on or off, with **Edge type**.",
  kind: "structure",
  keywords: ["adjacency matrix", "adjacency list", "edge list", "graph storage", "sparse", "dense", "degree", "in-degree", "out-degree"],
  complexity: [
    { label: "Space", value: "O(V²), O(V + E), O(E)", note: "Matrix, lists, edge list: the matrix pays for every pair, edge or not." },
    { label: "Has edge u-v", value: "O(1), O(deg u), O(E)", note: "Matrix, lists, edge list." },
    { label: "Neighbours of u", value: "O(V), O(deg u), O(E)", note: "The matrix must scan a whole row." },
    { label: "Add an edge", value: "O(1) for all three", note: "Adding a node to a matrix means a new row and column: O(V²) if it is copied." },
  ],
  input,
  init: (g) => ({ nodes: g.nodes, edges: g.edges.map(([a, b, w]) => [a, b, w ?? 1]), directed: g.directed, weighted: g.weighted }),
  view,
  snapshot: (s) => ({ directed: s.directed, weighted: s.weighted, edges: s.edges.map((e) => edgeText(s, e)).sort() }),
  ops: [
    {
      id: "has-edge",
      label: "Has edge?",
      params: [nodeChoice("u", "From", (s) => ids(s)[0]), nodeChoice("v", "To", (s) => ids(s)[1] ?? ids(s)[0])],
      run(s, p) {
        const [u, v] = [String(p.u), String(p.v)];
        const e = edgeBetween(s, u, v);
        const frames: VizFrame[] = [];
        const name = `${u}${s.directed ? ">" : "-"}${v}`;
        frames.push(repFrame(s, `Matrix: jump straight to row ${u}, column ${v}. It holds ${cellText(s, u, v)}, so ${e ? "yes" : "no"}, after 1 look.`, 1, { cells: [{ u, v, tone: "active" }], nodes: { compare: [u, v] } }));
        const list = adj(s, u);
        let listLooks = 0;
        for (const { to } of list) {
          listLooks++;
          const hit = to === v;
          frames.push(repFrame(s, hit ? `List: ${u}'s list reaches ${v} at entry ${listLooks}: yes.` : `List: entry ${listLooks} of ${u}'s list is ${to}, not ${v}. Keep going.`, hit ? 3 : 2, { nodes: hit ? { found: [v], pivot: [u] } : { compare: [to], pivot: [u] }, edges: [[u, to]] }));
          if (hit) break;
        }
        if (!list.length) frames.push(repFrame(s, `List: ${u}'s list is empty, so no, after 0 looks.`, 2, { nodes: { pivot: [u] } }));
        else if (!e) frames.push(repFrame(s, `List: all ${list.length} entr${list.length === 1 ? "y" : "ies"} of ${u}'s list checked, and ${v} is not there: no.`, 2, { nodes: { pivot: [u] } }));
        let scan = 0;
        for (const [i, x] of s.edges.entries()) {
          scan++;
          const hit = x === e;
          frames.push(repFrame(s, hit ? `Edge list: entry ${scan} is ${edgeText(s, x)}: yes.` : `Edge list: entry ${scan} is ${edgeText(s, x)}, not ${name}.`, hit ? 5 : 4, { array: hit ? { found: [i] } : { compare: [i] }, done: Array.from({ length: i }, (_, k) => k) }));
          if (hit) break;
        }
        const answer = e ? "yes" : "no";
        frames.push(repFrame(s, `All three say ${answer}. Looks: matrix 1, lists ${listLooks}, edge list ${scan}.`, 6, e ? { cells: [{ u, v, tone: "active" }], nodes: { found: [v], pivot: [u] }, edges: [[u, v]] } : { nodes: { pivot: [u, v] } }));
        return { frames, state: s, result: `${name}: ${answer} (looks 1, ${listLooks}, ${scan})` };
      },
    },
    {
      id: "neighbours",
      label: "Neighbours",
      params: [nodeChoice("u", "Of", (s) => ids(s)[0])],
      run(s, p) {
        const u = String(p.u);
        const frames: VizFrame[] = [];
        const found: string[] = [];
        for (const x of ids(s)) {
          const e = edgeBetween(s, u, x);
          if (e) found.push(x);
          frames.push(repFrame(s, e ? `Matrix: row ${u}, column ${x} is set, so ${x} is a neighbour.` : `Matrix: row ${u}, column ${x} is empty. The matrix has to check every column.`, 1, { cells: [...ids(s).slice(0, ids(s).indexOf(x)).map((y) => ({ u, v: y, tone: "path" as const })), { u, v: x, tone: "active" }], nodes: { pivot: [u], found: found.slice() } }));
        }
        const list = adj(s, u).map((x) => x.to);
        frames.push(repFrame(s, list.length ? `List: adj[${u}] already is the answer, ${list.join(", ")}, with no searching.` : `List: adj[${u}] is empty: ${u} has no ${s.directed ? "outgoing edges" : "neighbours"}.`, 2, { nodes: { pivot: [u], found: list }, edges: list.map((x) => [u, x]) }));
        const idx = s.edges.map((e, i) => (e[0] === u || (!s.directed && e[1] === u) ? i : -1)).filter((i) => i >= 0);
        frames.push(repFrame(s, `Edge list: scan all ${s.edges.length} edges for ones ${s.directed ? "starting at" : "touching"} ${u}: ${idx.length ? `${idx.length} found` : "none"}.`, 3, { array: { found: idx }, nodes: { pivot: [u], found: list } }));
        const what = s.directed ? `${u} has edges to` : `${u}'s neighbours are`;
        frames.push(repFrame(s, list.length ? `${what} ${list.join(", ")}.${s.directed && inNeighbours(s, u).length ? ` (Edges into ${u} are in column ${u}.)` : ""}` : `${u} has no ${s.directed ? "outgoing edges" : "neighbours"}.`, undefined, { nodes: { pivot: [u], found: list }, edges: list.map((x) => [u, x]) }));
        return { frames, state: s, result: list.length ? list.join(" ") : "none" };
      },
    },
    {
      id: "degree",
      label: "Degree",
      params: [nodeChoice("u", "Of", (s) => ids(s)[0])],
      run(s, p) {
        const u = String(p.u);
        const order = ids(s);
        const out = adj(s, u).map((x) => x.to);
        const into = inNeighbours(s, u);
        const frames: VizFrame[] = [];
        const row = order.map((v) => ({ u, v, tone: edgeBetween(s, u, v) ? ("active" as const) : ("path" as const) }));
        frames.push(repFrame(s, `Matrix: count the set cells in row ${u}: ${out.length}, after ${order.length} looks.${s.directed ? " That is the out-degree." : ""}`, 1, { cells: row, nodes: { pivot: [u], found: out } }));
        if (s.directed) {
          const col = order.map((v) => ({ u: v, v: u, tone: edgeBetween(s, v, u) ? ("active" as const) : ("path" as const) }));
          frames.push(repFrame(s, `One-way edges: column ${u} counts the edges coming in: ${into.length}. That is the in-degree.`, 2, { cells: col, nodes: { pivot: [u], compare: into } }));
        }
        frames.push(repFrame(s, `List: adj[${u}] has ${out.length} entr${out.length === 1 ? "y" : "ies"}, read off directly.${s.directed ? " Lists only store outgoing edges, so the in-degree needs a scan of every list." : ""}`, 3, { nodes: { pivot: [u], found: out }, edges: out.map((x) => [u, x]) }));
        const touch = s.edges.map((e, i) => (e[0] === u || e[1] === u ? i : -1)).filter((i) => i >= 0);
        frames.push(repFrame(s, `Edge list: ${touch.length} of the ${s.edges.length} edges touch ${u}, but finding them means checking all ${s.edges.length}.`, 4, { array: { found: touch }, nodes: { pivot: [u] } }));
        const result = s.directed ? `out ${out.length}, in ${into.length}` : `degree ${out.length}`;
        frames.push(repFrame(s, s.directed ? `${u} has out-degree ${out.length} and in-degree ${into.length}.` : `${u} has degree ${out.length}: it touches ${out.length} edge${out.length === 1 ? "" : "s"}.`, undefined, { nodes: { pivot: [u], found: s.directed ? [] : out } }));
        return { frames, state: s, result };
      },
    },
    {
      id: "add-edge",
      label: "Add edge",
      params: [nodeChoice("u", "From", (s) => ids(s)[0]), nodeChoice("v", "To", (s) => ids(s)[ids(s).length - 1]), { id: "w", label: "Weight", kind: "number", min: 1, max: 9, default: 1 }],
      enabled: (s) => s.nodes.length > 1,
      run(s, p) {
        const [u, v, w] = [String(p.u), String(p.v), p.w as number];
        if (u === v) return { frames: [], state: s, error: "An edge needs two different nodes: loops are not used here." };
        if (edgeBetween(s, u, v)) return { frames: [], state: s, error: `${u}${s.directed ? ">" : "-"}${v} is already there.` };
        if (s.edges.length >= MAX_EDGES) return { frames: [], state: s, error: `The graph is full (${MAX_EDGES} edges). Remove one first.` };
        const next: RepState = { ...s, edges: [...s.edges, [u, v, w]] };
        const cells = [{ u, v, tone: "active" as const }, ...(s.directed ? [] : [{ u: v, v: u, tone: "active" as const }])];
        const marks = { nodes: { swap: [u, v] }, edges: [[u, v]] as [string, string][] };
        const frames = [
          repFrame(next, `Matrix: set row ${u}, column ${v}${s.directed ? "" : ` and row ${v}, column ${u}, so the matrix stays symmetric`}.`, 1, { ...marks, cells }),
          repFrame(next, `Lists: ${v} goes on ${u}'s list${s.directed ? "" : `, and ${u} on ${v}'s`}.`, 2, marks),
          repFrame(next, `Edge list: one more entry at the end, ${edgeText(next, [u, v, w])}. Every structure changed in O(1).`, 3, { ...marks, array: { swap: [next.edges.length - 1] } }),
        ];
        return { frames, state: next, result: `added ${edgeText(next, [u, v, w])}` };
      },
    },
    {
      id: "remove-edge",
      label: "Remove edge",
      params: [{ id: "e", label: "Edge", kind: "choice", options: (s) => s.edges.map((e, i) => ({ value: String(i), label: edgeText(s, e) })), default: (s) => (s.edges.length ? String(s.edges.length - 1) : "") }],
      enabled: (s) => s.edges.length > 0,
      run(s, p) {
        const i = Number(p.e);
        const [u, v] = s.edges[i];
        const label = edgeText(s, s.edges[i]);
        const next: RepState = { ...s, edges: s.edges.filter((_, k) => k !== i) };
        const cells = [{ u, v, tone: "active" as const }, ...(s.directed ? [] : [{ u: v, v: u, tone: "active" as const }])];
        const frames = [
          repFrame(s, `Remove ${label}. Matrix: clear row ${u}, column ${v}${s.directed ? "" : ` and its mirror, row ${v}, column ${u}`}: O(1).`, 1, { cells, nodes: { removed: [u, v] }, edges: [[u, v]] }),
          repFrame(s, `Lists: find ${v} in ${u}'s list and take it out${s.directed ? "" : `, and ${u} in ${v}'s`}. That search costs up to the list's length.`, 2, { nodes: { removed: [u, v] }, edges: [[u, v]] }),
          repFrame(s, `Edge list: find ${label} (entry ${i + 1}) and remove it. Finding it can mean scanning the whole list.`, 3, { array: { removed: [i] }, done: Array.from({ length: i }, (_, k) => k), nodes: { removed: [u, v] } }),
          repFrame(next, `${label} is gone from all three.`, undefined),
        ];
        return { frames, state: next, result: `removed ${label}` };
      },
    },
    {
      id: "add-node",
      label: "Add node",
      enabled: (s) => s.nodes.length < MAX_NODES,
      run(s) {
        const id = Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i)).find((x) => !s.nodes.some((n) => n.id === x))!;
        const next: RepState = { ...s, nodes: [...s.nodes, { id, ...freeSpot(s) }] };
        const order = ids(next);
        const line = [...order.map((v) => ({ u: id, v, tone: "path" as const })), ...order.map((u) => ({ u, v: id, tone: "path" as const }))];
        const frames = [
          repFrame(next, `Matrix: node ${id} needs a new row and a new column, all empty. The matrix grows to ${order.length} × ${order.length} = ${order.length ** 2} cells.`, 1, { cells: line, nodes: { swap: [id] } }),
          repFrame(next, `Lists: ${id} gets an empty list of its own.`, 2, { nodes: { swap: [id] } }),
          repFrame(next, `Edge list: nothing to add until ${id} has an edge.`, 3, { nodes: { swap: [id] } }),
        ];
        return { frames, state: next, result: `added node ${id}` };
      },
    },
    {
      id: "set-type",
      label: "Edge type",
      params: [
        { id: "direction", label: "Edges", kind: "choice", options: [{ value: "two-way", label: "Two-way" }, { value: "one-way", label: "One-way" }], default: (s) => (s.directed ? "one-way" : "two-way") },
        { id: "weights", label: "Weights", kind: "choice", options: [{ value: "off", label: "Off" }, { value: "on", label: "On" }], default: (s) => (s.weighted ? "on" : "off") },
      ],
      run(s, p) {
        const directed = p.direction === "one-way";
        const weighted = p.weights === "on";
        let edges = s.edges;
        const merged: string[] = [];
        if (s.directed && !directed) {
          // two one-way edges a>b and b>a become a single two-way edge (the first one listed wins)
          edges = [];
          for (const e of s.edges) {
            if (edges.some(([a, b]) => a === e[1] && b === e[0])) merged.push(`${e[0]}>${e[1]}`);
            else edges.push(e);
          }
        }
        const next: RepState = { ...s, edges, directed, weighted };
        const parts: string[] = [];
        if (directed !== s.directed) parts.push(directed ? "Each edge now points from its first node to its second; the matrix no longer has to be symmetric and each edge sits in one list." : "Each edge now works both ways: the matrix is symmetric and each edge sits in both ends' lists.");
        if (merged.length) parts.push(`${merged.join(", ")} merged into the opposite edge.`);
        if (weighted !== s.weighted) parts.push(weighted ? "Weights on: cells and list entries now hold the weight (· is no edge)." : "Weights off: a cell is just 1 (edge) or 0 (none).");
        if (!parts.length) parts.push(`Nothing changes: the edges are already ${kind(s)}.`);
        const line = weighted !== s.weighted && directed === s.directed ? 3 : directed ? 2 : 1;
        return { frames: [repFrame(next, parts.join(" "), line)], state: next, result: kind(next) };
      },
    },
  ],
  code: CODE,
  practice: [
    {
      id: "matrix-cells",
      label: "Set cells in the matrix",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 4 : difficulty === 2 ? 5 : 6;
        const directed = difficulty === 1 ? false : difficulty === 2 ? true : rng.chance(0.5);
        const s = randomRep(rng, n, rng.int(1, n - 1), directed, false);
        const E = s.edges.length;
        const answer = directed ? E : 2 * E;
        return {
          kind: "number",
          prompt: `How many cells of this graph's adjacency matrix are set (hold a 1)? The edges are **${directed ? "one-way" : "two-way"}**.`,
          answer,
          explanation: directed ? `Each one-way edge u>v sets exactly one cell, row u and column v. There are ${E} edges, so ${E} cells.` : `A two-way edge u-v sets two cells, row u column v and row v column u (the matrix is symmetric). ${E} edges set 2 × ${E} = ${answer} cells.`,
          frame: drawing(s, `${n} nodes, ${E} edges.`),
          data: { graph: asText(s) },
        };
      },
    },
    {
      id: "read-matrix",
      label: "Read the matrix",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 4 : difficulty === 2 ? 5 : 6;
        const directed = difficulty > 1;
        const incoming = difficulty === 3;
        const s = randomRep(rng, n, rng.int(2, n), directed, false);
        const pickFrom = ids(s).filter((x) => (incoming ? inNeighbours(s, x) : adj(s, x).map((y) => y.to)).length >= (difficulty === 1 ? 1 : 2));
        const u = rng.pick(pickFrom.length ? pickFrom : ids(s).filter((x) => (incoming ? inNeighbours(s, x) : adj(s, x)).length > 0));
        const list = incoming ? inNeighbours(s, u) : adj(s, u).map((y) => y.to);
        const order = ids(s);
        const grid = [["", ...order], ...order.map((a) => [a, ...order.map((b) => cellText(s, a, b))])];
        const ask = incoming ? `every node with an edge **into** ${u}` : directed ? `every node ${u} has an edge **to**` : `every neighbour of ${u}`;
        return {
          kind: "text",
          prompt: `This is a graph's adjacency matrix (rows are where an edge starts, columns where it ends). Type ${ask}, in alphabetical order, separated by spaces.`,
          answer: [list.join(" ")],
          explanation: incoming ? `Edges into ${u} are the 1s in **column** ${u}: rows ${list.join(", ")}.` : `${u}'s edges are the 1s in **row** ${u}: columns ${list.join(", ")}.`,
          frame: { grid, cells: order.map((x) => (incoming ? { r: order.indexOf(x) + 1, c: order.indexOf(u) + 1, tone: "path" as const } : { r: order.indexOf(u) + 1, c: order.indexOf(x) + 1, tone: "path" as const })), note: `The ${incoming ? "column" : "row"} for ${u} is shaded.` },
          data: { graph: asText(s), u, incoming },
        };
      },
    },
    {
      id: "scan-cost",
      label: "Edge-list scan cost",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 4 : difficulty === 2 ? 5 : 6;
        const s = randomRep(rng, n, rng.int(1, n), difficulty === 3, false);
        const present = difficulty === 1 || rng.chance(0.6);
        let u: string;
        let v: string;
        const nonEdges = ids(s).flatMap((a) => ids(s).filter((b) => a !== b && !edgeBetween(s, a, b)).map((b) => [a, b] as [string, string]));
        if (present || !nonEdges.length) [u, v] = rng.pick(s.edges);
        else [u, v] = rng.pick(nonEdges);
        const e = edgeBetween(s, u, v);
        const answer = e ? s.edges.indexOf(e) + 1 : s.edges.length;
        const name = `${u}${s.directed ? ">" : "-"}${v}`;
        return {
          kind: "number",
          prompt: `To answer "is there an edge **${name}**?" from the edge list above (checked left to right${s.directed ? "" : ", either direction counts"}), how many entries does the scan look at?`,
          answer,
          explanation: e ? `${edgeText(s, e)} is entry ${answer}, so the scan stops there after ${answer} looks. The matrix would answer in 1.` : `${name} is not there, so the scan has to check all ${answer} entries to be sure. The matrix would answer in 1.`,
          frame: { ...drawing(s, "The edge list is the row above the graph."), array: s.edges.map((x) => edgeText(s, x)) },
          data: { graph: asText(s), u, v },
        };
      },
    },
    {
      id: "degree",
      label: "Degree",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 4 : difficulty === 2 ? 5 : 6;
        const directed = difficulty > 1;
        const s = randomRep(rng, n, rng.int(1, n), directed, false);
        const u = rng.pick(ids(s));
        const which = directed ? rng.pick(["in", "out"] as const) : "all";
        const out = adj(s, u).length;
        const into = inNeighbours(s, u).length;
        const answer = which === "in" ? into : out;
        return {
          kind: "number",
          prompt: which === "all" ? `What is the degree of **${u}**?` : `What is the **${which}-degree** of **${u}**?`,
          answer,
          explanation: which === "all" ? `${u} touches ${answer} edge${answer === 1 ? "" : "s"}: that is its degree, the number of 1s in row ${u}, and the length of ${u}'s list.` : which === "out" ? `${answer} edge${answer === 1 ? " starts" : "s start"} at ${u}: the 1s in row ${u}, and the length of ${u}'s list.` : `${answer} edge${answer === 1 ? " ends" : "s end"} at ${u}: the 1s in column ${u}. Lists don't store this directly.`,
          frame: drawing(s, `Node ${u}.`),
          data: { graph: asText(s), u, which },
        };
      },
    },
  ],
});
