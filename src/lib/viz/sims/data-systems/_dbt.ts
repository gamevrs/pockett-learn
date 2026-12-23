import type { Parsed, VizGraph } from "../../types.ts";

/**
 * The plain parts of the dbt-build simulator, without frames: parsing a project's model graph, laying it out in
 * layers, and resolving a node selector such as `+fct_rides`, `2+x`, `@x`, `a+,+b` or `state:modified+`.
 */

export const NAME = /^[a-z][a-z0-9_]{0,11}$/;
export const MAX_NODES = 12;

const ok = <V>(value: V): Parsed<V> => ({ ok: true, value });
const fail = <V>(error: string): Parsed<V> => ({ ok: false, error });

/** A source is a raw table that other tools load. dbt reads it with source(); it has nothing to build. */
export const isSource = (id: string) => id.startsWith("raw_");

export const parentsOf = (g: VizGraph, id: string) => g.edges.filter(([, b]) => b === id).map(([a]) => a);
export const childrenOf = (g: VizGraph, id: string) => g.edges.filter(([a]) => a === id).map(([, b]) => b);
export const ids = (g: VizGraph) => g.nodes.map((n) => n.id);

/** Nodes within `depth` edges of `from` along `next` (up or down), not counting `from` unless reached again. */
function reach(g: VizGraph, from: Iterable<string>, depth: number, next: (g: VizGraph, id: string) => string[]): Set<string> {
  const seen = new Set<string>();
  let frontier = [...from];
  for (let d = 0; d < depth && frontier.length; d++) {
    const out: string[] = [];
    for (const id of frontier) for (const n of next(g, id)) if (!seen.has(n)) {
        seen.add(n);
        out.push(n);
      }
    frontier = out;
  }
  return seen;
}
export const ancestors = (g: VizGraph, from: Iterable<string>, depth = Infinity) => reach(g, from, depth, parentsOf);
export const descendants = (g: VizGraph, from: Iterable<string>, depth = Infinity) => reach(g, from, depth, childrenOf);

// ── the project text ──

/** `a>b` edges, `a>b>c` chains, and lone names, separated by commas or lines. Lays the nodes out in layers. */
export function parseProject(text: string): Parsed<VizGraph> {
  const items = text.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean);
  if (!items.length) return fail("Type at least one edge, like raw_rides>stg_rides.");
  const order: string[] = [];
  const edges: [string, string][] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const names = item.split(/\s*(?:->|>)\s*/);
    for (const n of names) {
      if (!NAME.test(n)) return fail(`“${n}” is not a model name: use lowercase letters, digits and underscores, starting with a letter, up to 12 characters.`);
      if (!order.includes(n)) order.push(n);
    }
    for (let i = 1; i < names.length; i++) {
      const [a, b] = [names[i - 1], names[i]];
      if (a === b) return fail(`${a}>${b}: a model cannot use itself.`);
      if (isSource(b)) return fail(`${b} is a source (names starting with raw_), so nothing can feed into it.`);
      if (seen.has(`${a}>${b}`)) return fail(`The edge ${a}>${b} is listed twice.`);
      seen.add(`${a}>${b}`);
      edges.push([a, b]);
    }
  }
  if (order.length > MAX_NODES) return fail(`Use at most ${MAX_NODES} nodes (you have ${order.length}).`);
  if (order.every(isSource)) return fail("Add at least one model that is not a raw_ source.");
  const g0: VizGraph = { nodes: order.map((id) => ({ id, x: 0, y: 0 })), edges, directed: true, weighted: false };
  // a cycle: dbt refuses a project where two models need each other
  const left = new Map(order.map((id) => [id, parentsOf(g0, id).length]));
  const queue = order.filter((id) => left.get(id) === 0);
  let done = 0;
  while (queue.length) {
    const u = queue.shift()!;
    done++;
    for (const v of childrenOf(g0, u)) {
      left.set(v, left.get(v)! - 1);
      if (left.get(v) === 0) queue.push(v);
    }
  }
  if (done < order.length) {
    const stuck = order.filter((id) => left.get(id)! > 0);
    return fail(`${stuck.slice(0, 3).join(", ")} wait for each other in a circle. dbt refuses a project whose refs make a loop.`);
  }
  return ok({ ...g0, nodes: layout(g0) });
}

/** Layers by the longest path from a model with no parents; top to bottom; each row ordered by its parents' places. */
function layout(g: VizGraph) {
  const layer = new Map<string, number>();
  const level = (id: string): number => {
    if (!layer.has(id)) layer.set(id, Math.max(-1, ...parentsOf(g, id).map(level)) + 1);
    return layer.get(id)!;
  };
  for (const id of ids(g)) level(id);
  const L = Math.max(...layer.values()) + 1;
  const place = new Map<string, { x: number; y: number }>();
  for (let l = 0; l < L; l++) {
    const row = ids(g).filter((id) => layer.get(id) === l);
    const key = (id: string) => {
      const ps = parentsOf(g, id).filter((p) => place.has(p));
      return ps.length ? ps.reduce((n, p) => n + place.get(p)!.x, 0) / ps.length : 50;
    };
    const order = row.map((id, i) => ({ id, i, k: key(id) })).sort((a, b) => a.k - b.k || a.i - b.i);
    order.forEach(({ id }, i) => {
      const n = row.length;
      const x = n === 1 ? 50 : Math.round(20 + (i * 60) / (n - 1));
      // a crowded row staggers its nodes up and down so wide names do not touch
      const stagger = n >= 4 && i % 2 ? 7 : 0;
      place.set(id, { x, y: (L === 1 ? 50 : Math.round(9 + (l * 76) / (L - 1))) + stagger });
    });
  }
  return ids(g).map((id) => ({ id, ...place.get(id)! }));
}

// ── selectors ──

export interface Part {
  text: string;
  ids: string[];
  /** What the part means, in words: "fct_rides and everything upstream of it". */
  says: string;
}
export interface Item {
  text: string;
  parts: Part[];
  ids: string[];
}
export type Selection = { ok: true; items: Item[]; picked: Set<string> } | { ok: false; error: string };

/** How a source is written in a selector: raw_rides is table rides of source raw. A bare name only finds models. */
export const sourceSelector = (id: string) => `source:raw.${id.slice(4)}`;

const PART = /^(@)?((\d*)\+)?([a-z][a-z0-9_:.]*?)(\+(\d*))?$/;

function evalPart(g: VizGraph, text: string, changed: ReadonlySet<string>): Parsed<Part> {
  const m = PART.exec(text);
  if (!m) return fail(`“${text}” is not a selector. Try a model name with + before or after it, like +fct_rides or stg_rides+.`);
  const [, at, upFull, upN, name, downFull, downN] = m;
  const up = upFull ? (upN ? Number(upN) : Infinity) : 0;
  const down = downFull ? (downN ? Number(downN) : Infinity) : 0;
  if (at && (up || down)) return fail(`“${text}”: @ already means “everything around it”, so it takes no + .`);
  let base: string[];
  let what: string;
  if (name === "state:modified") {
    base = ids(g).filter((id) => changed.has(id));
    what = "the models you changed";
  } else {
    const source = ids(g).find((id) => isSource(id) && sourceSelector(id) === name);
    if (!source && !ids(g).includes(name)) return fail(`“${name}” is not a node in this project.`);
    if (!source && isSource(name)) return fail(`${name} is a source, and a plain name only finds models. dbt selects it as ${sourceSelector(name)}.`);
    base = [source ?? name];
    what = name;
  }
  let out = new Set(base);
  let says = what;
  if (at) {
    const d = descendants(g, base);
    out = new Set([...base, ...d]);
    for (const a of ancestors(g, out)) out.add(a);
    says = `${what}, everything downstream of it, and everything those need`;
  } else {
    const lim = (n: number) => (n === Infinity ? "everything" : n === 1 ? "one step" : `${n} steps`);
    if (up) {
      for (const a of ancestors(g, base, up)) out.add(a);
      says += ` and ${up === Infinity ? "everything upstream of it" : `its parents up to ${lim(up)} back`}`;
    }
    if (down) {
      for (const d of descendants(g, base, down)) out.add(d);
      says += ` and ${down === Infinity ? "everything downstream of it" : `its children up to ${lim(down)} on`}`;
    }
  }
  return ok({ text, ids: ids(g).filter((id) => out.has(id)), says });
}

/** Space means union, a comma means intersection: `a+ b+` is both families, `a+,+b` only the nodes in both. Empty means every node. */
export function select(g: VizGraph, selector: string, changed: ReadonlySet<string> = new Set()): Selection {
  const words = selector.split(/\s+/).filter(Boolean);
  if (!words.length) return { ok: true, items: [], picked: new Set(ids(g)) };
  const items: Item[] = [];
  const picked = new Set<string>();
  for (const w of words) {
    const parts: Part[] = [];
    for (const p of w.split(",")) {
      const r = evalPart(g, p, changed);
      if (!r.ok) return { ok: false, error: r.error };
      parts.push(r.value);
    }
    const idsHere = ids(g).filter((id) => parts.every((p) => p.ids.includes(id)));
    items.push({ text: w, parts, ids: idsHere });
    for (const id of idsHere) picked.add(id);
  }
  return { ok: true, items, picked };
}

/** Does this selector mention state:modified? */
export const usesState = (selector: string) => /state:modified/.test(selector);

export function parseNames(g: VizGraph, text: string): Parsed<Set<string>> {
  const out = new Set<string>();
  for (const n of text.split(/[\s,]+/).filter(Boolean)) {
    if (!ids(g).includes(n)) return fail(`“${n}” is not a node in this project.`);
    if (isSource(n)) return fail(`${n} is a source: you edit models, not sources.`);
    out.add(n);
  }
  return ok(out);
}

// ── builds ──

export type How = "test" | "warn" | "model";
export type Outcome = "ok" | "warn" | "testfail" | "modelfail" | "missing" | "skipped";

/** Models to build, parents first (alphabetical among models that could go in any order). */
export function buildOrder(g: VizGraph, selected: ReadonlySet<string>): string[] {
  const todo = ids(g).filter((id) => selected.has(id) && !isSource(id)).sort();
  const left = new Map(todo.map((id) => [id, parentsOf(g, id).filter((p) => todo.includes(p)).length]));
  const out: string[] = [];
  const ready = todo.filter((id) => left.get(id) === 0);
  while (ready.length) {
    ready.sort();
    const u = ready.shift()!;
    out.push(u);
    for (const v of childrenOf(g, u)) {
      if (!left.has(v)) continue;
      left.set(v, left.get(v)! - 1);
      if (left.get(v) === 0) ready.push(v);
    }
  }
  return out;
}

/** Models that are not selected but that a selected model refs: where they exist decides if the build can work. */
export function unselectedParents(g: VizGraph, selected: ReadonlySet<string>, id: string) {
  return parentsOf(g, id).filter((p) => !isSource(p) && !selected.has(p));
}

/**
 * The outcome of every model in the order, by the rules of `dbt build` (the dev schema starts empty). Only direct parents
 * count, as in dbt v2 (checked with 2.0.20). dbt v1 also skips a model when a selected ancestor failed behind an unselected one.
 */
export function outcomes(g: VizGraph, selected: ReadonlySet<string>, breaks: string, how: How, defer: boolean): Record<string, Outcome> {
  const out: Record<string, Outcome> = {};
  for (const id of buildOrder(g, selected)) {
    const bad = parentsOf(g, id).some((p) => selected.has(p) && !isSource(p) && ["testfail", "modelfail", "missing", "skipped"].includes(out[p]));
    if (bad) out[id] = "skipped";
    else if (!defer && unselectedParents(g, selected, id).length) out[id] = "missing";
    else if (id === breaks) out[id] = how === "model" ? "modelfail" : how === "test" ? "testfail" : "warn";
    else out[id] = "ok";
  }
  return out;
}
