import type { Parsed, Rng, VizGraph, VizGraphNode, VizInput, VizPoint, VizPreset } from "./types.ts";

/**
 * Input specs for the common shapes. Each returns a VizInput whose `parse` gives a plain-language error for anything
 * outside its limits, and whose `random` only produces text that parses. Sims pick one and pass their limits.
 */

const ok = <V>(value: V): Parsed<V> => ({ ok: true, value });
const fail = <V>(error: string): Parsed<V> => ({ ok: false, error });

// ── numbers ──

export interface NumbersOptions {
  label?: string;
  /** Fewest and most numbers. Defaults 1 and 16. */
  minLen?: number;
  maxLen?: number;
  /** Smallest and largest value. Defaults 0 and 99. */
  min?: number;
  max?: number;
  /** Allow decimals. Default false (whole numbers only). */
  decimals?: boolean;
  /** Every value at most once (search trees, sets). Default false. */
  distinct?: boolean;
  /** How many numbers Random makes. Defaults to [max(minLen, 5), min(maxLen, 9)]. */
  randomLen?: [number, number];
  default: string;
  presets?: VizPreset[];
}

/** A list of numbers separated by commas or spaces: "5, 3, 8". Parses to number[]. */
export function numbersInput(o: NumbersOptions): VizInput<number[]> {
  const minLen = o.minLen ?? 1;
  const maxLen = o.maxLen ?? 16;
  const min = o.min ?? 0;
  const max = o.max ?? 99;
  const [rLo, rHi] = o.randomLen ?? [Math.max(minLen, 5), Math.min(maxLen, 9)];
  const kind = o.decimals ? "numbers" : "whole numbers";
  const count = minLen === maxLen ? `${minLen}` : `${minLen} to ${maxLen}`;
  return {
    kind: "numbers",
    label: o.label ?? "Numbers",
    help: `${count} ${kind} from ${min} to ${max}${o.distinct ? ", no repeats" : ""}, separated by commas or spaces.`,
    placeholder: "e.g. 5, 3, 8, 1",
    default: o.default,
    presets: o.presets ?? [],
    random(rng: Rng) {
      const n = rng.int(rLo, rHi);
      const span = max - min + 1;
      const values = o.distinct ? rng.distinct(Math.min(n, span), min, max) : Array.from({ length: n }, () => rng.int(min, max));
      return values.join(", ");
    },
    parse(text: string) {
      const tokens = text.split(/[\s,;]+/).filter(Boolean);
      if (tokens.length < minLen) return fail(tokens.length === 0 ? "Type some numbers first." : `Use at least ${minLen} numbers (you have ${tokens.length}).`);
      if (tokens.length > maxLen) return fail(`Use at most ${maxLen} numbers (you have ${tokens.length}).`);
      const values: number[] = [];
      const seen = new Set<number>();
      for (const t of tokens) {
        const v = Number(t);
        if (!/^-?\d+(\.\d+)?$/.test(t) || !Number.isFinite(v)) return fail(`“${t}” is not a number.`);
        if (!o.decimals && !Number.isInteger(v)) return fail(`Use whole numbers (“${t}” has a decimal point).`);
        if (v < min || v > max) return fail(`Keep every number between ${min} and ${max} (${t} is not).`);
        if (o.distinct && seen.has(v)) return fail(`Each number may appear once: ${t} is there twice.`);
        seen.add(v);
        values.push(v);
      }
      return ok(values);
    },
  };
}

// ── string ──

export interface StringOptions {
  label?: string;
  minLen?: number;
  maxLen?: number;
  /** The characters allowed, e.g. "abc" or "ACGT". Default lowercase a–z. */
  alphabet?: string;
  /** How long Random makes it. Defaults to [max(minLen, 5), min(maxLen, 10)]. */
  randomLen?: [number, number];
  default: string;
  presets?: VizPreset[];
}

/** A short string over a fixed alphabet. Parses to the string (spaces trimmed off the ends). */
export function stringInput(o: StringOptions): VizInput<string> {
  const minLen = o.minLen ?? 1;
  const maxLen = o.maxLen ?? 16;
  const alphabet = o.alphabet ?? "abcdefghijklmnopqrstuvwxyz";
  const [rLo, rHi] = o.randomLen ?? [Math.max(minLen, 5), Math.min(maxLen, 10)];
  const shown = alphabet.length > 8 && alphabet === "abcdefghijklmnopqrstuvwxyz" ? "lowercase letters" : `the letters ${alphabet.split("").join(" ")}`;
  return {
    kind: "string",
    label: o.label ?? "Text",
    help: `${minLen === maxLen ? minLen : `${minLen} to ${maxLen}`} characters, ${shown}.`,
    placeholder: o.default,
    default: o.default,
    presets: o.presets ?? [],
    random(rng: Rng) {
      const n = rng.int(rLo, rHi);
      return Array.from({ length: n }, () => rng.pick(alphabet.split(""))).join("");
    },
    parse(text: string) {
      const s = text.trim();
      if (s.length < minLen) return fail(s.length === 0 ? "Type some text first." : `Use at least ${minLen} characters.`);
      if (s.length > maxLen) return fail(`Use at most ${maxLen} characters (you have ${s.length}).`);
      for (const ch of s) if (!alphabet.includes(ch)) return fail(`“${ch}” is not allowed here; use ${shown}.`);
      return ok(s);
    },
  };
}

// ── graph ──

export interface GraphOptions {
  label?: string;
  directed: boolean;
  weighted: boolean;
  minNodes?: number;
  maxNodes?: number;
  /** Weights allowed, default [1, 9]. Random weights come from here too. */
  weights?: [number, number];
  /** How many nodes Random makes. Default [5, min(maxNodes, 7)]. */
  randomNodes?: [number, number];
  /** Random makes a connected graph (a spanning tree plus extra edges). Default true. */
  connected?: boolean;
  default: string;
  presets?: VizPreset[];
}

const NODE = /^[A-Za-z0-9]{1,3}$/;

/**
 * An edge list, one item per line or comma: `A-B` (an edge), `A-B:4` or `A-B 4` (with a weight), `A>B` (in a directed
 * graph, same as A-B), `E` (a node with no edges yet) and, optionally, `A@20/30` to place node A at x 20, y 30 (0–100).
 * Nodes without a place go on a circle, in the order they first appear. Parses to a VizGraph.
 */
export function graphInput(o: GraphOptions): VizInput<VizGraph> {
  const minNodes = o.minNodes ?? 1;
  const maxNodes = o.maxNodes ?? 10;
  const [wLo, wHi] = o.weights ?? [1, 9];
  const [nLo, nHi] = o.randomNodes ?? [Math.min(5, maxNodes), Math.min(maxNodes, 7)];
  const connected = o.connected ?? true;
  return {
    kind: "graph",
    label: o.label ?? "Edges",
    help: `One edge per line or comma, like ${o.weighted ? "A-B:4 (weight 4)" : "A-B"}${o.directed ? " for an edge from A to B" : ""}. Up to ${maxNodes} nodes, names of 1–3 letters or digits.${o.weighted ? ` Weights ${wLo} to ${wHi}.` : ""} Add A@20/30 to place a node.`,
    placeholder: o.weighted ? "A-B:4, B-C:2, A-C:7" : "A-B, B-C, A-C",
    multiline: true,
    default: o.default,
    presets: o.presets ?? [],
    random(rng: Rng) {
      const n = rng.int(nLo, nHi);
      const ids = Array.from({ length: n }, (_, i) => String.fromCharCode(65 + i));
      const edges: [string, string, number?][] = [];
      const has = new Set<string>();
      const add = (a: string, b: string) => {
        const k = o.directed ? `${a}>${b}` : [a, b].sort().join("-");
        if (a === b || has.has(k)) return;
        has.add(k);
        edges.push(o.weighted ? [a, b, rng.int(wLo, wHi)] : [a, b]);
      };
      if (connected) for (let i = 1; i < n; i++) add(ids[rng.int(0, i - 1)], ids[i]);
      const extra = rng.int(connected ? 0 : n - 1, Math.max(1, n - 2) + (connected ? 0 : 1));
      for (let k = 0; k < extra; k++) add(rng.pick(ids), rng.pick(ids));
      return formatGraph({ nodes: ids.map((id) => ({ id, x: 0, y: 0 })), edges, directed: o.directed, weighted: o.weighted }, false);
    },
    parse(text: string) {
      const items = text.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean);
      if (!items.length) return fail("Type at least one node or edge.");
      const order: string[] = [];
      const placed = new Map<string, { x: number; y: number }>();
      const edges: [string, string, number?][] = [];
      const keys = new Set<string>();
      const node = (id: string) => {
        if (!order.includes(id)) order.push(id);
      };
      for (const item of items) {
        const pos = /^([A-Za-z0-9]{1,3})\s*@\s*(\d{1,3})\s*\/\s*(\d{1,3})$/.exec(item);
        if (pos) {
          const [x, y] = [Number(pos[2]), Number(pos[3])];
          if (x > 100 || y > 100) return fail(`“${item}”: places are from 0 to 100.`);
          node(pos[1]);
          placed.set(pos[1], { x, y });
          continue;
        }
        if (NODE.test(item)) {
          node(item);
          continue;
        }
        const m = /^([A-Za-z0-9]{1,3})\s*(-|>|->)\s*([A-Za-z0-9]{1,3})(?:\s*[:\s]\s*(-?\d+))?$/.exec(item);
        if (!m) return fail(`“${item}” is not an edge. Write it like ${o.weighted ? "A-B:4" : "A-B"}.`);
        const [, a, , b, w] = m;
        if (a === b) return fail(`${a}-${b} joins a node to itself; loops are not allowed here.`);
        if (w !== undefined && !o.weighted) return fail(`“${item}”: this graph has no weights; write ${a}-${b}.`);
        const weight = w === undefined ? (o.weighted ? 1 : undefined) : Number(w);
        if (weight !== undefined && (weight < wLo || weight > wHi)) return fail(`“${item}”: weights go from ${wLo} to ${wHi}.`);
        const k = o.directed ? `${a}>${b}` : [a, b].sort().join("-");
        if (keys.has(k)) return fail(`The edge ${a}-${b} is listed twice.`);
        keys.add(k);
        node(a);
        node(b);
        edges.push(weight === undefined ? [a, b] : [a, b, weight]);
      }
      if (order.length < minNodes) return fail(`Use at least ${minNodes} nodes.`);
      if (order.length > maxNodes) return fail(`Use at most ${maxNodes} nodes (you have ${order.length}).`);
      return ok({ nodes: layoutNodes(order, placed), edges, directed: o.directed, weighted: o.weighted });
    },
  };
}

/** Places nodes without a position on a circle (in order, starting at the top), keeping given positions. */
export function layoutNodes(order: string[], placed: Map<string, { x: number; y: number }> = new Map()): VizGraphNode[] {
  const free = order.filter((id) => !placed.has(id));
  return order.map((id) => {
    const p = placed.get(id);
    if (p) return { id, ...p };
    const k = free.indexOf(id);
    if (free.length === 1) return { id, x: 50, y: 50 };
    const a = -Math.PI / 2 + (2 * Math.PI * k) / free.length;
    return { id, x: Math.round(50 + 38 * Math.cos(a)), y: Math.round(50 + 40 * Math.sin(a)) };
  });
}

/** A graph as edge-list text that graphInput parses back (positions included when `positions` is true). */
export function formatGraph(g: VizGraph, positions = true): string {
  const used = new Set(g.edges.flatMap(([a, b]) => [a, b]));
  const lines = g.edges.map(([a, b, w]) => `${a}${g.directed ? ">" : "-"}${b}${g.weighted && w !== undefined ? `:${w}` : ""}`);
  for (const n of g.nodes) if (!used.has(n.id)) lines.push(n.id);
  if (positions) for (const n of g.nodes) lines.push(`${n.id}@${n.x}/${n.y}`);
  return lines.join("\n");
}

/** Neighbours of every node, each list sorted by id (the order traversals try them in). */
export function adjacency(g: VizGraph): Map<string, { to: string; w: number }[]> {
  const adj = new Map<string, { to: string; w: number }[]>(g.nodes.map((n) => [n.id, []]));
  for (const [a, b, w] of g.edges) {
    adj.get(a)?.push({ to: b, w: w ?? 1 });
    if (!g.directed) adj.get(b)?.push({ to: a, w: w ?? 1 });
  }
  for (const list of adj.values()) list.sort((p, q) => (p.to < q.to ? -1 : p.to > q.to ? 1 : 0));
  return adj;
}

// ── points ──

export interface PointsOptions {
  label?: string;
  minPoints?: number;
  maxPoints?: number;
  randomPoints?: [number, number];
  default: string;
  presets?: VizPreset[];
}

/** Points as "x y" pairs, e.g. "10 20, 30 40" (0–100 each). Parses to VizPoint[] with ids P1, P2… */
export function pointsInput(o: PointsOptions): VizInput<VizPoint[]> {
  const minPoints = o.minPoints ?? 1;
  const maxPoints = o.maxPoints ?? 16;
  const [rLo, rHi] = o.randomPoints ?? [Math.max(minPoints, 6), Math.min(maxPoints, 10)];
  return {
    kind: "points",
    label: o.label ?? "Points",
    help: `${minPoints} to ${maxPoints} points as “x y” pairs from 0 to 100, separated by commas: 10 20, 30 40.`,
    placeholder: "10 20, 30 40, 50 10",
    multiline: true,
    default: o.default,
    presets: o.presets ?? [],
    random(rng: Rng) {
      const n = rng.int(rLo, rHi);
      const seen = new Set<string>();
      const out: string[] = [];
      while (out.length < n) {
        const p = `${rng.int(5, 95)} ${rng.int(5, 95)}`;
        if (seen.has(p)) continue;
        seen.add(p);
        out.push(p);
      }
      return out.join(", ");
    },
    parse(text: string) {
      const pairs = text.split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean);
      if (pairs.length < minPoints) return fail(`Use at least ${minPoints} points.`);
      if (pairs.length > maxPoints) return fail(`Use at most ${maxPoints} points (you have ${pairs.length}).`);
      const pts: VizPoint[] = [];
      const seen = new Set<string>();
      for (const [i, pair] of pairs.entries()) {
        const m = /^\(?\s*(\d{1,3})\s+(\d{1,3})\s*\)?$/.exec(pair);
        if (!m) return fail(`“${pair}” is not a point. Write it as two numbers: x y.`);
        const [x, y] = [Number(m[1]), Number(m[2])];
        if (x > 100 || y > 100) return fail(`“${pair}”: keep x and y between 0 and 100.`);
        if (seen.has(`${x} ${y}`)) return fail(`The point ${x} ${y} is listed twice.`);
        seen.add(`${x} ${y}`);
        pts.push({ id: `P${i + 1}`, x, y });
      }
      return ok(pts);
    },
  };
}

// ── none ──

/** For sims with no typed input (everything happens through op params). */
export function noInput(): VizInput<null> {
  return {
    kind: "none",
    label: "",
    help: "",
    default: "",
    presets: [],
    random: () => "",
    parse: () => ok(null),
  };
}
