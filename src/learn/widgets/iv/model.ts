/**
 * Data model of the `iv-trace` widget (a step-through animation of an algorithm), kept free of React so the
 * content validator can check lesson data with it.
 *
 * A trace is a list of frames. Each frame may show an array, a grid, a tree, a graph, lanes of blocks, small tables,
 * stacks/queues, a variables table and pseudo-code, plus a note. The structure (array, grid, tree nodes, graph nodes and
 * edges, lanes and their blocks, tables and their rows, stacks, vars, code) carries over from the previous frame when a
 * frame leaves it out, so authors only write what changes; the per-frame marks (pointers, highlight, range, done, cells,
 * active, activeEdges, roles, badges, markers, struck, line, pick) never carry over.
 *
 * To stop drawing a carried-over picture, set it to null: `array: null` (or `grid`, `tree`, `graph`, `lanes`, `tables`,
 * `stacks`, `vars: null`) clears it from that frame on, until a later frame sets it again.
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

// ── lanes ──

/** How many categorical colours (`tag`) there are: 1 to TAGS, drawn from the theme's --tag-1 … --tag-6. */
export const TAGS = 6;

/**
 * One tag per distinct key, in order of first appearance: tagsFor(["ana", "bo", "ana"]) is { ana: 1, bo: 2 }. Keys after
 * the sixth get none (a plain block), never a repeated colour. Build it once per run, so a key keeps its colour.
 */
export function tagsFor(keys: readonly string[]): Record<string, number | undefined> {
  const out: Record<string, number | undefined> = {};
  let next = 1;
  for (const k of keys) if (!(k in out)) out[k] = next <= TAGS ? next++ : undefined;
  return out;
}

/** One block in a lane: a record, a file, a task, an event. */
export interface LaneItem {
  /** Unique among every lane and block of the frame. A block that keeps its id glides to its new lane or place. */
  id: string;
  /** 1–14 characters. */
  label: string;
  /** 1–6: a colour for the block's key or group (see TAGS). It never replaces the label. */
  tag?: number;
  /**
   * With an axis: where the block starts (required). Without one: the block's number in its lane, e.g. a Kafka offset;
   * by default 0, 1, 2…, and one more than the block before it after a block that sets it.
   */
  at?: number;
  /** With an axis only: how long the block is, in axis units. Left out, the block is a moment (drawn as a dot). */
  len?: number;
  /** The id of the block this one is copied or merged from: when it first appears it glides out of that block's place. */
  from?: string;
}

/** One horizontal row: a partition, an executor, a consumer, a worker slot. */
export interface Lane {
  id: string;
  /** 1–24 characters. */
  label: string;
  /** A second, quieter line: "leader on broker 2". At most 32 characters. */
  sub?: string;
  /** The heading this lane sits under ("After shuffle", "Consumer A"). Lanes with the same group are drawn together. */
  group?: string;
  items: LaneItem[];
}

/** A shared scale under the lanes (usually time): blocks sit at `at` and are `len` long. */
export interface LaneAxis {
  from: number;
  to: number;
  /** Written after the axis' last tick and read out with times: "s", "min". */
  unit?: string;
  /** A clock axis in minutes: the time of day at 0, e.g. "12:00". Ticks and read-out times are then written as 12:10. */
  clock?: string;
  /** Where the ticks go; a pair gives the text to show: [60, "13:00"]. Default: about five round numbers. */
  ticks?: (number | [number, string])[];
}

/**
 * A named place on a lane. With an axis: a vertical line at `at`, through every lane, or one lane if `lane` is given.
 * Without: an arrow under block number `at` of `lane`; one past the last block points at the free slot after it (a Kafka
 * log end), and a number that is gone (compacted away) points at the next block that is left.
 */
export interface LaneMarker {
  lane?: string;
  at: number;
  /** 1–18 characters. */
  label: string;
}

export interface TraceLanes {
  // structure: carries over
  lanes?: Lane[];
  /** New blocks for some lanes, by lane id; the other lanes keep theirs. Saves repeating `lanes` in every frame. */
  items?: Record<string, LaneItem[]>;
  /** The scale. null goes back to plain rows of blocks. */
  axis?: LaneAxis | null;
  /** Group headings in order. Only needed to fix the order or to show a group that has no lanes right now. */
  groups?: string[];
  /** Draw the groups side by side where there is room (two or three groups, no axis); phones stack them. */
  columns?: boolean;
  /** Show each block's number (its offset) above it. Rows of blocks only. */
  numbered?: boolean;
  // marks: this frame only. Ids are block ids or lane ids.
  roles?: Roles<string>;
  active?: string[];
  done?: string[];
  /** A short tag: under a block (at most 8 characters) or beside a lane's name (at most 18), e.g. { p0: "lag 3" }. */
  badges?: Record<string, string>;
  markers?: LaneMarker[];
}

// ── tables ──

export type TableCell = string | number | boolean | null;

export interface TableRow {
  /** Unique among the rows of every table in the frame. */
  id: string;
  /** One cell per column. null is shown as NULL. */
  cells: TableCell[];
  /** 1–6: a colour dot for the row's key or group (see TAGS). */
  tag?: number;
}

export interface TraceTable {
  id: string;
  /** The table's name, 1–28 characters. */
  title: string;
  /** A quieter word after the name: "source", "after run 2". At most 32 characters. */
  sub?: string;
  /** Column names, at most 7 (6 or fewer read best on a phone). */
  columns: string[];
  /** At most 12. */
  rows: TableRow[];
}

/** A coloured cell: `col` is the column's name or its index. */
export interface TableCellMark {
  row: string;
  col: string | number;
  role: Role;
}

export interface TraceTables {
  // structure: carries over
  tables?: TraceTable[];
  /** New rows for some tables, by table id; the other tables keep theirs. */
  rows?: Record<string, TableRow[]>;
  // marks: this frame only
  /** Colour roles by row id. */
  roles?: Roles<string>;
  /** Greyed rows (passed, expired, not looked at). */
  done?: string[];
  /** Rows crossed out: deleted or replaced, but still shown so the learner sees what went. */
  struck?: string[];
  cells?: TableCellMark[];
  /** A short tag at the end of a row, at most 10 characters: { r3: "late" }. */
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
  /** Array index (number), or a tree node id, graph node id, grid "r,c", lane id, lane block id, or table row id (string). */
  answer: number | string;
  /** Which picture to tap when the frame has several; inferred otherwise. */
  on?: PickTarget;
}

export type PickTarget = "array" | "grid" | "tree" | "graph" | "lanes" | "tables";

/** How a trace's `code` is highlighted. "text" is plain (pseudo-code). */
export type TraceLang = "python" | "javascript" | "sql" | "shell" | "yaml" | "text";
export const TRACE_LANGS: readonly TraceLang[] = ["python", "javascript", "sql", "shell", "yaml", "text"];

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
  /** Labelled rows of blocks: partitions, executors, consumers, or a time axis with bars and events. */
  lanes?: TraceLanes | null;
  /** One or more small named tables with stable rows. */
  tables?: TraceTables | null;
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
  /** The last thing tapped: an array index, "r,c", or the id of a node, lane, block or row. */
  choice?: number | string;
}

/** A frame with everything carried over filled in (and nulls turned into "not drawn"). */
export interface ResolvedFrame extends Omit<TraceFrame, "array" | "grid" | "tree" | "graph" | "lanes" | "tables" | "stacks" | "vars"> {
  array?: Cell[];
  grid?: (number | string)[][];
  tree?: TraceTree & { nodes: TreeNode[] };
  graph?: TraceGraph & { nodes: GraphNode[]; edges: GraphEdge[] };
  lanes?: Omit<TraceLanes, "items" | "axis"> & { lanes: Lane[]; axis?: LaneAxis };
  tables?: Omit<TraceTables, "rows"> & { tables: TraceTable[] };
  stacks?: TraceStack[];
  vars?: Record<string, string | number | boolean | null>;
}

export function resolveFrames(frames: TraceFrame[]): ResolvedFrame[] {
  const out: ResolvedFrame[] = [];
  let prev: ResolvedFrame | null = null;
  for (const f of frames) {
    const { tree: _tree, graph: _graph, lanes: _lanes, tables: _tables, array, grid, stacks, vars, ...rest } = f;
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
    const lanes = _lanes === null ? undefined : (_lanes ?? (prev?.lanes ? {} : undefined));
    if (lanes) {
      const { items, axis, ...own } = lanes;
      const before = prev?.lanes;
      const list = own.lanes ?? before?.lanes ?? [];
      r.lanes = { ...own, lanes: items ? list.map((l) => (items[l.id] ? { ...l, items: items[l.id] } : l)) : list };
      const scale = carry(axis, before?.axis);
      if (scale) r.lanes.axis = scale;
      const groups = own.groups ?? before?.groups;
      if (groups) r.lanes.groups = groups;
      for (const k of ["columns", "numbered"] as const) {
        const v = own[k] ?? before?.[k];
        if (v !== undefined) r.lanes[k] = v;
      }
    }
    const tables = _tables === null ? undefined : (_tables ?? (prev?.tables ? {} : undefined));
    if (tables) {
      const { rows, ...own } = tables;
      const list = own.tables ?? prev?.tables?.tables ?? [];
      r.tables = { ...own, tables: rows ? list.map((t) => (rows[t.id] ? { ...t, rows: rows[t.id] } : t)) : list };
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
  if (lanePickKind(f)) return "lanes";
  if (f.tables?.tables.some((t) => t.rows.some((r) => r.id === p.answer))) return "tables";
  return null;
}

/** On lanes, either the lanes or the blocks take taps: whichever kind the pick's answer is. */
export function lanePickKind(f: ResolvedFrame): "lane" | "item" | null {
  const id = f.pick?.answer;
  if (f.lanes?.lanes.some((l) => l.id === id)) return "lane";
  if (f.lanes?.lanes.some((l) => l.items.some((it) => it.id === id))) return "item";
  return null;
}

/** What the learner is asked to tap: "cell", "square", "node", "lane", "block" or "row". */
export function pickNoun(f: ResolvedFrame): string {
  switch (pickTarget(f)) {
    case "array":
      return "cell";
    case "grid":
      return "square";
    case "lanes":
      return lanePickKind(f) === "lane" ? "lane" : "block";
    case "tables":
      return "row";
    default:
      return "node";
  }
}

/** A table row in words: "7, Ana, Lisbon" (its first three cells). */
export const rowText = (r: TableRow) => r.cells.slice(0, 3).map((c) => (c === null ? "NULL" : String(c))).join(", ");

/** What a node, lane, block or table row id reads as on screen (its label), for answers and aria text. */
export function nodeLabel(f: ResolvedFrame, id: string): string {
  const t = f.tree?.nodes.find((n) => n.id === id);
  if (t) return t.label;
  const g = f.graph?.nodes.find((n) => n.id === id);
  if (g) return g.label ?? g.id;
  for (const l of f.lanes?.lanes ?? []) {
    if (l.id === id) return l.label;
    const it = l.items.find((x) => x.id === id);
    if (it) return `${it.label} (${l.label})`;
  }
  for (const t of f.tables?.tables ?? []) {
    const row = t.rows.find((x) => x.id === id);
    if (row) return `the row ${rowText(row)}`;
  }
  return id;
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
    if (f.lanes) problems.push(...laneProblems(at, f.lanes, p.frames![i].lanes?.items));
    if (f.tables) problems.push(...tableProblems(at, f.tables, p.frames![i].tables?.rows));
    if (f.line !== undefined && (!f.code || f.line < 1 || f.line > f.code.length)) problems.push(`${at}: line ${f.line} is not a line of the code`);
    if (f.pick) {
      if (typeof f.pick.prompt !== "string" || !f.pick.prompt.trim()) problems.push(`${at}: pick needs a prompt`);
      const target = pickTarget(f);
      if (!target) problems.push(`${at}: pick answer ${JSON.stringify(f.pick.answer)} is not an array index, tree node, graph node, grid "r,c", lane, lane block or table row shown in this frame`);
      else if (target === "array" && !(typeof f.pick.answer === "number" && f.pick.answer >= 0 && f.pick.answer < n)) problems.push(`${at}: pick answer ${f.pick.answer} is outside the array`);
      else if (target === "tree" && !f.tree?.nodes.some((t) => t.id === f.pick?.answer)) problems.push(`${at}: pick answer "${f.pick.answer}" is not a tree node`);
      else if (target === "graph" && !f.graph?.nodes.some((g) => g.id === f.pick?.answer)) problems.push(`${at}: pick answer "${f.pick.answer}" is not a graph node`);
      else if (target === "lanes" && !lanePickKind(f)) problems.push(`${at}: pick answer "${f.pick.answer}" is not a lane or a block`);
      else if (target === "tables" && !f.tables?.tables.some((t) => t.rows.some((r) => r.id === f.pick?.answer))) problems.push(`${at}: pick answer "${f.pick.answer}" is not a table row`);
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
    for (const id of list ?? []) if (!ids.has(id)) out.push(`${at}: ${what} role ${role} marks unknown ${what === "lanes" ? "lane or block" : what === "tables" ? "row" : "node"} "${id}"`);
  }
  for (const [id, text] of Object.entries(badges ?? {})) {
    if (!ids.has(id)) out.push(`${at}: ${what} badge on unknown node "${id}"`);
    if (typeof text !== "string" || text.length > 8) out.push(`${at}: ${what} badge on "${id}" must be a string of at most 8 characters`);
  }
  return out;
}

/** A string of `min` to `max` characters. */
const textOk = (v: unknown, min: number, max: number) => typeof v === "string" && v.trim().length >= min && v.length <= max;
const tagOk = (tag: number | undefined) => tag === undefined || (Number.isInteger(tag) && tag >= 1 && tag <= TAGS);

export const MAX_LANES = 12;
export const MAX_LANE_ITEMS = 16;

function laneProblems(at: string, g: NonNullable<ResolvedFrame["lanes"]>, items?: Record<string, LaneItem[]>): string[] {
  const out: string[] = [];
  const bad = (msg: string) => out.push(`${at}: ${msg}`);
  if (g.lanes.length > MAX_LANES) bad(`${g.lanes.length} lanes is too many to read (at most ${MAX_LANES})`);
  const laneIds = new Set(g.lanes.map((l) => l.id));
  for (const id of Object.keys(items ?? {})) if (!laneIds.has(id)) bad(`lanes.items names unknown lane "${id}"`);
  const ids = new Set<string>();
  const claim = (id: string, what: string) => {
    if (typeof id !== "string" || !id) bad(`${what} without an id`);
    else if (ids.has(id)) bad(`lane and block ids must be unique across the frame ("${id}" repeats)`);
    ids.add(id);
  };
  const axis = g.axis;
  if (axis) {
    if (!(Number.isFinite(axis.from) && Number.isFinite(axis.to) && axis.from < axis.to)) bad(`lanes axis must go from a smaller to a larger number`);
    for (const t of axis.ticks ?? []) {
      const v = Array.isArray(t) ? t[0] : t;
      if (!(v >= axis.from && v <= axis.to)) bad(`lanes axis tick ${v} is outside ${axis.from}–${axis.to}`);
    }
    if (axis.clock !== undefined && !/^([01]\d|2[0-3]):[0-5]\d$/.test(axis.clock)) bad(`lanes axis clock must be a time like "09:30" (got ${JSON.stringify(axis.clock)})`);
    if (axis.clock !== undefined && axis.unit) bad("lanes axis: a clock axis needs no unit");
    if (g.columns) bad("lanes: columns do not work with an axis");
    if (g.numbered) bad("lanes: numbered does not work with an axis");
  }
  for (const l of g.lanes) {
    claim(l.id, "a lane");
    if (!textOk(l.label, 1, 24)) bad(`lane "${l.id}" needs a label of 1–24 characters`);
    if (l.sub !== undefined && !textOk(l.sub, 1, 32)) bad(`lane "${l.id}" sub must be 1–32 characters`);
    if (g.groups && (l.group === undefined || !g.groups.includes(l.group))) bad(`lane "${l.id}" must be in one of the listed groups (${g.groups.join(", ")})`);
    if (l.items.length > MAX_LANE_ITEMS) bad(`lane "${l.id}" has ${l.items.length} blocks (at most ${MAX_LANE_ITEMS})`);
    let last = -Infinity;
    for (const it of l.items) {
      claim(it.id, `a block in lane "${l.id}"`);
      if (!textOk(it.label, 1, 14)) bad(`block "${it.id}" needs a label of 1–14 characters`);
      if (!tagOk(it.tag)) bad(`block "${it.id}" tag must be a whole number from 1 to ${TAGS}`);
      if (axis) {
        if (typeof it.at !== "number") bad(`block "${it.id}" needs \`at\` (the lanes have an axis)`);
        else if (it.at < axis.from || it.at + (it.len ?? 0) > axis.to) bad(`block "${it.id}" (${it.at}${it.len ? ` to ${it.at + it.len}` : ""}) is outside the axis ${axis.from}–${axis.to}`);
        if (it.len !== undefined && !(it.len > 0)) bad(`block "${it.id}" len must be more than 0 (leave it out for a moment in time)`);
      } else {
        if (it.len !== undefined) bad(`block "${it.id}" has a len but the lanes have no axis`);
        if (it.at !== undefined && (!Number.isInteger(it.at) || it.at < 0)) bad(`block "${it.id}" number \`at\` must be a whole number from 0`);
        const n: number = it.at ?? (last === -Infinity ? 0 : last + 1);
        if (n <= last) bad(`block "${it.id}" is number ${n}, but blocks in a lane must go up (the one before is ${last})`);
        last = n;
      }
    }
  }
  if (g.groups && new Set(g.groups).size !== g.groups.length) bad("lanes: groups must be different");
  if (g.columns && new Set(g.groups ?? g.lanes.map((l) => l.group)).size < 2) bad("lanes: columns need at least two groups");
  for (const m of g.markers ?? []) {
    if (!textOk(m.label, 1, 18)) bad(`lane marker at ${m.at} needs a label of 1–18 characters`);
    const lane = g.lanes.find((l) => l.id === m.lane);
    if (m.lane !== undefined && !lane) bad(`lane marker "${m.label}" is on unknown lane "${m.lane}"`);
    else if (axis) {
      if (!(m.at >= axis.from && m.at <= axis.to)) bad(`lane marker "${m.label}" at ${m.at} is outside the axis ${axis.from}–${axis.to}`);
    } else if (!lane) bad(`lane marker "${m.label}" needs a \`lane\` (only an axis has lines through every lane)`);
    else {
      let n = -1;
      for (const it of lane.items) n = it.at ?? n + 1;
      if (!Number.isInteger(m.at) || m.at < 0 || (lane.items.length > 0 && m.at > n + 1)) bad(`lane marker "${m.label}" at ${m.at} is past the end of lane "${lane.id}" (its next free number is ${n + 1})`);
    }
  }
  for (const id of [...(g.active ?? []), ...(g.done ?? [])]) if (!ids.has(id)) bad(`lanes mark unknown lane or block "${id}"`);
  out.push(...markProblems(at, "lanes", ids, g.roles));
  for (const [id, text] of Object.entries(g.badges ?? {})) {
    if (!ids.has(id)) bad(`lanes badge on unknown lane or block "${id}"`);
    const max = laneIds.has(id) ? 18 : 8;
    if (!textOk(text, 1, max)) bad(`lanes badge on "${id}" must be a string of at most ${max} characters`);
  }
  return out;
}

export const MAX_COLUMNS = 7;
export const MAX_ROWS = 12;

function tableProblems(at: string, g: NonNullable<ResolvedFrame["tables"]>, rows?: Record<string, TableRow[]>): string[] {
  const out: string[] = [];
  const bad = (msg: string) => out.push(`${at}: ${msg}`);
  const tableIds = new Set(g.tables.map((t) => t.id));
  if (tableIds.size !== g.tables.length) bad("table ids must be unique");
  for (const id of Object.keys(rows ?? {})) if (!tableIds.has(id)) bad(`tables.rows names unknown table "${id}"`);
  const ids = new Set<string>();
  for (const t of g.tables) {
    if (!textOk(t.title, 1, 28)) bad(`table "${t.id}" needs a title of 1–28 characters`);
    if (t.sub !== undefined && !textOk(t.sub, 1, 32)) bad(`table "${t.id}" sub must be 1–32 characters`);
    if (t.columns.length < 1 || t.columns.length > MAX_COLUMNS) bad(`table "${t.id}" has ${t.columns.length} columns (1 to ${MAX_COLUMNS})`);
    if (t.columns.some((c) => !textOk(c, 1, 16)) || new Set(t.columns).size !== t.columns.length) bad(`table "${t.id}" columns need different names of 1–16 characters`);
    if (t.rows.length > MAX_ROWS) bad(`table "${t.id}" has ${t.rows.length} rows (at most ${MAX_ROWS})`);
    for (const r of t.rows) {
      if (typeof r.id !== "string" || !r.id) bad(`a row of table "${t.id}" has no id`);
      else if (ids.has(r.id)) bad(`table row ids must be unique across every table of the frame ("${r.id}" repeats)`);
      ids.add(r.id);
      if (r.cells.length !== t.columns.length) bad(`row "${r.id}" has ${r.cells.length} cells for ${t.columns.length} columns`);
      if (r.cells.some((c) => c !== null && !["string", "number", "boolean"].includes(typeof c))) bad(`row "${r.id}" cells must be text, numbers, true/false or null`);
      if (r.cells.some((c) => typeof c === "string" && c.length > 24)) bad(`row "${r.id}" has a cell over 24 characters`);
      if (!tagOk(r.tag)) bad(`row "${r.id}" tag must be a whole number from 1 to ${TAGS}`);
    }
  }
  for (const id of [...(g.done ?? []), ...(g.struck ?? [])]) if (!ids.has(id)) bad(`tables mark unknown row "${id}"`);
  for (const c of g.cells ?? []) {
    const t = g.tables.find((x) => x.rows.some((r) => r.id === c.row));
    if (!t) bad(`tables cell mark on unknown row "${c.row}"`);
    else if (typeof c.col === "number" ? !(Number.isInteger(c.col) && c.col >= 0 && c.col < t.columns.length) : !t.columns.includes(c.col)) bad(`table "${t.id}" has no column ${JSON.stringify(c.col)}`);
    if (!(ROLES as readonly string[]).includes(c.role)) bad(`unknown cell role "${c.role}" (known: ${ROLES.join(", ")})`);
  }
  out.push(...markProblems(at, "tables", ids, g.roles));
  for (const [id, text] of Object.entries(g.badges ?? {})) {
    if (!ids.has(id)) bad(`tables badge on unknown row "${id}"`);
    if (!textOk(text, 1, 10)) bad(`tables badge on "${id}" must be a string of at most 10 characters`);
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
