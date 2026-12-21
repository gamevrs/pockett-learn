/**
 * Data model of the `iv-trace` widget (a step-through animation of an algorithm), kept free of React so the
 * content validator can check lesson data with it.
 *
 * A trace is a list of frames. Each frame may show an array, a grid, a tree, a graph, stacks/queues, a variables
 * table and pseudo-code, plus a note. The structure (array, grid, tree nodes, graph nodes and edges, stacks, vars,
 * code) carries over from the previous frame when a frame leaves it out, so authors only write what changes;
 * the per-frame marks (pointers, highlight, range, done, cells, active, activeEdges, line, pick) never carry over.
 *
 * To stop drawing a carried-over picture, set it to null: `array: null` (or `grid`, `tree`, `graph`, `stacks`,
 * `vars: null`) clears it from that frame on, until a later frame sets it again.
 */

export type Cell = number | string | null;
export type CellTone = "active" | "done" | "path" | "wall";

/**
 * Colour roles (the Visual Lab's vocabulary, usable in any trace). A cell or node in several roles takes the first one
 * in this order. found: the answer or a match. removed: about to be deleted. swap: just moved or written. compare: being
 * looked at or compared right now. pivot: the reference item (pivot, key being placed, current minimum, successor).
 * sorted: in its final place or settled.
 */
export const ROLES = ["found", "removed", "swap", "compare", "pivot", "sorted"] as const;
export type Role = (typeof ROLES)[number];
/** Which items take a role: array indexes (array) or node ids (tree, graph). */
export type Roles<K extends number | string> = Partial<Record<Role, K[]>>;

/** The first role (in ROLES order) that lists `key`, if any. */
export function roleOf<K extends number | string>(roles: Roles<K> | undefined, key: K): Role | undefined {
  if (!roles) return undefined;
  for (const r of ROLES) if (roles[r]?.includes(key)) return r;
  return undefined;
}

export interface TreeNode {
  id: string;
  label: string;
  /** Parent id; nodes without one are roots. */
  parent?: string;
  /** Binary trees: which child of the parent this is. Leaving every side out lays the tree out as n-ary. */
  side?: "L" | "R";
}

export interface TraceTree {
  nodes?: TreeNode[];
  active?: string[];
  done?: string[];
  /** Colour roles by node id (see ROLES). Per frame. */
  roles?: Roles<string>;
  /** A short tag drawn under a node, e.g. { "7": "h=2" }. Per frame. */
  badges?: Record<string, string>;
}

export interface GraphNode {
  /** Unique within the frame; what edges, marks and picks refer to. */
  id: string;
  /** x and y in 0–100. */
  x: number;
  y: number;
  /** What the node shows, when it differs from the id (two nodes holding the same value, say). Default the id. */
  label?: string;
}

/** An edge's label: a weight, or any short text such as "2/5" (flow over capacity). */
export type EdgeLabel = number | string;
/** [from, to] or [from, to, label]. An edge from a node to itself is drawn as a small loop. */
export type GraphEdge = [string, string, EdgeLabel?];

export interface TraceGraph {
  nodes?: GraphNode[];
  edges?: GraphEdge[];
  directed?: boolean;
  active?: string[];
  done?: string[];
  activeEdges?: [string, string][];
  /** Colour roles by node id (see ROLES). Per frame. */
  roles?: Roles<string>;
  /** A short tag drawn under a node, e.g. { "C": "d=2" }. Per frame. */
  badges?: Record<string, string>;
}

export interface TraceStack {
  label: string;
  items: (number | string)[];
  /** stack: drawn upright, top first. queue: front on the left. heap: as a row, root first. Default stack. */
  kind?: "stack" | "queue" | "heap";
}

export interface TracePick {
  /** What to tap, e.g. "Where does `mid` land next?". Mini-markdown. */
  prompt: string;
  /** Array index (number), or a tree node id, graph node id, or grid "r,c" (string). */
  answer: number | string;
  /** Which picture to tap when the frame has several; inferred otherwise. */
  on?: PickTarget;
}

export type PickTarget = "array" | "grid" | "tree" | "graph";

/** How a trace's `code` is highlighted. "text" is plain (pseudo-code). */
export type TraceLang = "python" | "javascript" | "sql" | "shell" | "text";
export const TRACE_LANGS: readonly TraceLang[] = ["python", "javascript", "sql", "shell", "text"];

/** One marked grid cell: a tone (the older iv-trace marks) and/or a colour role (as arrays use). The role wins. */
export interface GridCellMark {
  r: number;
  c: number;
  tone?: CellTone;
  role?: Role;
}

export interface TraceFrame {
  /** null clears a carried-over array (see the top of this file). */
  array?: Cell[] | null;
  /** Draw `array` as bars whose heights are the values (numbers; other cells draw as empty slots). Carries over like `array`. */
  bars?: boolean;
  /** Colour roles by array index, e.g. { compare: [2, 3], sorted: [7] } (see ROLES). Per frame. */
  roles?: Roles<number>;
  /** Labelled arrows under array cells: { lo: 0, hi: 7 }. */
  pointers?: Record<string, number>;
  highlight?: number[];
  /** Shaded window [from, to], inclusive. */
  range?: [number, number];
  /** Greyed-out (settled) cells. */
  done?: number[];
  grid?: (number | string)[][] | null;
  cells?: GridCellMark[];
  tree?: TraceTree | null;
  graph?: TraceGraph | null;
  stacks?: TraceStack[] | null;
  vars?: Record<string, string | number | boolean | null> | null;
  code?: string[];
  /** 1-based line of `code` to highlight. */
  line?: number;
  /** Highlighting for this frame's `code` (carries over like `code`); defaults to the trace's `lang`. */
  lang?: TraceLang;
  /** What is happening in this frame. Mini-markdown (`code`, **bold**). */
  note: string;
  /** Stop here until the learner taps the right cell or node. */
  pick?: TracePick;
}

export interface TraceProps {
  title?: string;
  /** Highlighting for the frames' `code`. Default "python". */
  lang?: TraceLang;
  frames: TraceFrame[];
  /** Optional instruction shown above the trace (e.g. "Step through, then answer below."). */
  ask?: { prompt: string };
}

export interface TraceState {
  frame: number;
  seenAll: boolean;
  /** Every pick in the trace was answered correctly (true when there are none). */
  picked: boolean;
  /** How many picks were answered correctly, out of how many. */
  answered: number;
  picks: number;
  /** The last thing tapped: an array index, node id or "r,c". */
  choice?: number | string;
}

/** A frame with everything carried over filled in (and nulls turned into "not drawn"). */
export interface ResolvedFrame extends Omit<TraceFrame, "array" | "grid" | "tree" | "graph" | "stacks" | "vars"> {
  array?: Cell[];
  grid?: (number | string)[][];
  tree?: TraceTree & { nodes: TreeNode[] };
  graph?: TraceGraph & { nodes: GraphNode[]; edges: GraphEdge[] };
  stacks?: TraceStack[];
  vars?: Record<string, string | number | boolean | null>;
}

export function resolveFrames(frames: TraceFrame[]): ResolvedFrame[] {
  const out: ResolvedFrame[] = [];
  let prev: ResolvedFrame | null = null;
  for (const f of frames) {
    const { tree: _tree, graph: _graph, array, grid, stacks, vars, ...rest } = f;
    const r: ResolvedFrame = rest;
    // undefined carries the previous value over; null clears it
    const carry = <T>(own: T | null | undefined, before: T | undefined): T | undefined => (own === null ? undefined : own === undefined ? before : own);
    r.array = carry(array, prev?.array);
    r.grid = carry(grid, prev?.grid);
    r.stacks = carry(stacks, prev?.stacks);
    r.vars = carry(vars, prev?.vars);
    for (const k of ["array", "grid", "stacks", "vars"] as const) if (r[k] === undefined) delete r[k];
    if (prev) {
      if (r.bars === undefined && prev.bars !== undefined) r.bars = prev.bars;
      if (r.code === undefined) r.code = prev.code;
      if (r.lang === undefined) r.lang = prev.lang;
    }
    const tree = _tree === null ? undefined : (_tree ?? (prev?.tree ? {} : undefined));
    if (tree) {
      const nodes = tree.nodes ?? prev?.tree?.nodes ?? [];
      r.tree = { ...tree, nodes };
    }
    const graph = _graph === null ? undefined : (_graph ?? (prev?.graph ? {} : undefined));
    if (graph) {
      r.graph = {
        ...graph,
        nodes: graph.nodes ?? prev?.graph?.nodes ?? [],
        edges: graph.edges ?? prev?.graph?.edges ?? [],
        directed: graph.directed ?? prev?.graph?.directed,
      };
    }
    out.push(r);
    prev = r;
  }
  return out;
}

/** What a frame's pick is answered on: given by `on`, or inferred from the answer and what the frame shows. */
export function pickTarget(f: ResolvedFrame): PickTarget | null {
  const p = f.pick;
  if (!p) return null;
  if (p.on) return p.on;
  if (typeof p.answer === "number") return f.array ? "array" : null;
  if (f.grid && /^\d+,\d+$/.test(p.answer)) return "grid";
  if (f.tree?.nodes.some((n) => n.id === p.answer)) return "tree";
  if (f.graph?.nodes.some((n) => n.id === p.answer)) return "graph";
  return null;
}

/** What a tree or graph node id reads as on screen (its label), for answers and aria text. */
export function nodeLabel(f: ResolvedFrame, id: string): string {
  const t = f.tree?.nodes.find((n) => n.id === id);
  if (t) return t.label;
  const g = f.graph?.nodes.find((n) => n.id === id);
  return g ? (g.label ?? g.id) : id;
}

/** Problems with a trace's props, in plain words (empty when it is fine). Used by scripts/validate-content.mjs. */
export function traceProblems(props: unknown): string[] {
  const problems: string[] = [];
  const p = props as Partial<TraceProps> | undefined;
  if (!p || !Array.isArray(p.frames) || p.frames.length === 0) return ["iv-trace needs a non-empty `frames` list"];
  if (p.lang !== undefined && !TRACE_LANGS.includes(p.lang)) problems.push(`lang "${p.lang}" must be one of ${TRACE_LANGS.join(", ")}`);
  const frames = resolveFrames(p.frames);
  frames.forEach((f, i) => {
    const at = `frame ${i + 1}`;
    if (f.lang !== undefined && !TRACE_LANGS.includes(f.lang)) problems.push(`${at}: lang "${f.lang}" must be one of ${TRACE_LANGS.join(", ")}`);
    if (typeof f.note !== "string" || !f.note.trim()) problems.push(`${at}: every frame needs a note`);
    const n = f.array?.length ?? 0;
    for (const [name, idx] of Object.entries(f.pointers ?? {})) {
      if (!f.array) problems.push(`${at}: pointer "${name}" without an array`);
      else if (!Number.isInteger(idx) || idx < -1 || idx > n) problems.push(`${at}: pointer "${name}" = ${idx} is outside the array (0..${n - 1}; -1 and ${n} are allowed for "just outside")`);
    }
    for (const key of ["highlight", "done"] as const) {
      for (const idx of f[key] ?? []) if (!Number.isInteger(idx) || idx < 0 || idx >= n) problems.push(`${at}: ${key} index ${idx} is outside the array`);
    }
    for (const [role, idxs] of Object.entries(f.roles ?? {})) {
      if (!(ROLES as readonly string[]).includes(role)) problems.push(`${at}: unknown role "${role}" (known: ${ROLES.join(", ")})`);
      if (!f.array) problems.push(`${at}: roles without an array`);
      else for (const idx of idxs ?? []) if (!Number.isInteger(idx) || idx < 0 || idx >= n) problems.push(`${at}: role ${role} index ${idx} is outside the array`);
    }
    if (f.bars && f.array && !f.array.some((v) => typeof v === "number")) problems.push(`${at}: bars need numbers in the array`);
    if (f.range && (!f.array || f.range[0] < 0 || f.range[1] >= n || f.range[0] > f.range[1])) problems.push(`${at}: range [${f.range}] is not a window of the array`);
    if (f.grid && !f.grid.every((row) => Array.isArray(row))) problems.push(`${at}: grid must be a list of rows`);
    for (const c of f.cells ?? []) {
      if (!f.grid || c.r < 0 || c.r >= f.grid.length || c.c < 0 || c.c >= (f.grid[c.r]?.length ?? 0)) problems.push(`${at}: cell ${c.r},${c.c} is outside the grid`);
      if (c.tone === undefined && c.role === undefined) problems.push(`${at}: cell ${c.r},${c.c} needs a tone or a role`);
      if (c.tone !== undefined && !["active", "done", "path", "wall"].includes(c.tone)) problems.push(`${at}: cell tone "${c.tone}" must be active, done, path or wall`);
      if (c.role !== undefined && !(ROLES as readonly string[]).includes(c.role)) problems.push(`${at}: unknown cell role "${c.role}" (known: ${ROLES.join(", ")})`);
    }
    if (f.tree) {
      const ids = new Set(f.tree.nodes.map((t) => t.id));
      if (ids.size !== f.tree.nodes.length) problems.push(`${at}: tree node ids must be unique`);
      for (const t of f.tree.nodes) if (t.parent !== undefined && !ids.has(t.parent)) problems.push(`${at}: tree node "${t.id}" has unknown parent "${t.parent}"`);
      for (const id of [...(f.tree.active ?? []), ...(f.tree.done ?? [])]) if (!ids.has(id)) problems.push(`${at}: tree marks unknown node "${id}"`);
      problems.push(...markProblems(at, "tree", ids, f.tree.roles, f.tree.badges));
    }
    if (f.graph) {
      const ids = new Set(f.graph.nodes.map((g) => g.id));
      if (ids.size !== f.graph.nodes.length) problems.push(`${at}: graph node ids must be unique`);
      for (const g of f.graph.nodes) {
        if (!(g.x >= 0 && g.x <= 100 && g.y >= 0 && g.y <= 100)) problems.push(`${at}: graph node "${g.id}" must have x and y in 0–100`);
        if (g.label !== undefined && (typeof g.label !== "string" || !g.label.trim() || g.label.length > 12)) problems.push(`${at}: graph node "${g.id}" label must be a string of 1–12 characters`);
      }
      for (const [a, b] of [...f.graph.edges, ...(f.graph.activeEdges ?? [])]) if (!ids.has(a) || !ids.has(b)) problems.push(`${at}: graph edge ${a}-${b} uses an unknown node`);
      for (const e of f.graph.edges) if (e[2] !== undefined && e[2] !== null && typeof e[2] !== "number" && (typeof e[2] !== "string" || e[2].length > 10)) problems.push(`${at}: graph edge ${e[0]}-${e[1]} label must be a number or a string of at most 10 characters`);
      for (const id of [...(f.graph.active ?? []), ...(f.graph.done ?? [])]) if (!ids.has(id)) problems.push(`${at}: graph marks unknown node "${id}"`);
      problems.push(...markProblems(at, "graph", ids, f.graph.roles, f.graph.badges));
    }
    if (f.line !== undefined && (!f.code || f.line < 1 || f.line > f.code.length)) problems.push(`${at}: line ${f.line} is not a line of the code`);
    if (f.pick) {
      if (typeof f.pick.prompt !== "string" || !f.pick.prompt.trim()) problems.push(`${at}: pick needs a prompt`);
      const target = pickTarget(f);
      if (!target) problems.push(`${at}: pick answer ${JSON.stringify(f.pick.answer)} is not an array index, tree node, graph node or grid "r,c" shown in this frame`);
      else if (target === "array" && !(typeof f.pick.answer === "number" && f.pick.answer >= 0 && f.pick.answer < n)) problems.push(`${at}: pick answer ${f.pick.answer} is outside the array`);
      else if (target === "tree" && !f.tree?.nodes.some((t) => t.id === f.pick?.answer)) problems.push(`${at}: pick answer "${f.pick.answer}" is not a tree node`);
      else if (target === "graph" && !f.graph?.nodes.some((g) => g.id === f.pick?.answer)) problems.push(`${at}: pick answer "${f.pick.answer}" is not a graph node`);
      else if (target === "grid" && !/^\d+,\d+$/.test(String(f.pick.answer))) problems.push(`${at}: grid pick answers are "r,c" strings`);
    }
  });
  return problems;
}

/** Problems with the roles and badges of a tree or graph: known roles, known node ids. */
function markProblems(at: string, what: string, ids: Set<string>, roles?: Roles<string>, badges?: Record<string, string>): string[] {
  const out: string[] = [];
  for (const [role, list] of Object.entries(roles ?? {})) {
    if (!(ROLES as readonly string[]).includes(role)) out.push(`${at}: unknown ${what} role "${role}" (known: ${ROLES.join(", ")})`);
    for (const id of list ?? []) if (!ids.has(id)) out.push(`${at}: ${what} role ${role} marks unknown node "${id}"`);
  }
  for (const [id, text] of Object.entries(badges ?? {})) {
    if (!ids.has(id)) out.push(`${at}: ${what} badge on unknown node "${id}"`);
    if (typeof text !== "string" || text.length > 8) out.push(`${at}: ${what} badge on "${id}" must be a string of at most 8 characters`);
  }
  return out;
}

/** Goal check: { seenAll: true } stepped to the last frame; { picked: true } every pick answered; { frame: N } reached frame N (1-based). */
export function checkTrace(state: unknown, goal: Record<string, unknown>): boolean {
  const s = state as TraceState | undefined;
  if (!s) return false;
  const known = ["seenAll", "picked", "frame"].filter((k) => k in goal);
  if (!known.length) return false;
  if (goal.seenAll === true && !s.seenAll) return false;
  if (goal.picked === true && !s.picked) return false;
  if (typeof goal.frame === "number" && s.frame + 1 < goal.frame) return false;
  return true;
}
