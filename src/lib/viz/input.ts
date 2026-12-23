import type { Parsed, Rng, VizGraph, VizGraphNode, VizInput, VizPoint, VizPreset, VizRecord } from "./types.ts";

/**
 * Input specs for the common shapes. Each returns a VizInput whose `parse` gives a plain-language error for anything
 * outside its limits, and whose `random` only produces text that parses. Sims pick one and pass their limits.
 */

const ok = <V>(value: V): Parsed<V> => ({ ok: true, value });

/** Random's default length range: about [lo, hi], but always inside [minLen, maxLen] (so a 1- or 2-number input works). */
function lengthRange(minLen: number, maxLen: number, lo: number, hi: number): [number, number] {
  const a = Math.min(Math.max(minLen, lo), maxLen);
  return [a, Math.max(a, Math.min(maxLen, hi))];
}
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
  /** How many numbers Random makes. Defaults to [5, 9], clamped into [minLen, maxLen]. */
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
  const [rLo, rHi] = o.randomLen ?? lengthRange(minLen, maxLen, 5, 9);
  const one = maxLen === 1;
  const kind = o.decimals ? (one ? "number" : "numbers") : one ? "whole number" : "whole numbers";
  const count = minLen === maxLen ? (one ? "One" : `${minLen}`) : `${minLen} to ${maxLen}`;
  return {
    kind: "numbers",
    label: o.label ?? "Numbers",
    help: one ? `${count} ${kind} from ${min} to ${max}.` : `${count} ${kind} from ${min} to ${max}${o.distinct ? ", no repeats" : ""}, separated by commas or spaces.`,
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
  /** How long Random makes it. Defaults to [5, 10], clamped into [minLen, maxLen]. */
  randomLen?: [number, number];
  default: string;
  presets?: VizPreset[];
}

/** A short string over a fixed alphabet. Parses to the string (spaces trimmed off the ends). */
export function stringInput(o: StringOptions): VizInput<string> {
  const minLen = o.minLen ?? 1;
  const maxLen = o.maxLen ?? 16;
  const alphabet = o.alphabet ?? "abcdefghijklmnopqrstuvwxyz";
  const [rLo, rHi] = o.randomLen ?? lengthRange(minLen, maxLen, 5, 10);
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
  /** How many points Random makes. Defaults to [6, 10], clamped into [minPoints, maxPoints]. */
  randomPoints?: [number, number];
  /**
   * The closest two random points may be, in the units the graph is drawn in (x, and y scaled by the canvas's 0.62
   * aspect), so their circles never overlap. Default 12; Random relaxes it only if the points can't otherwise fit.
   */
  spacing?: number;
  default: string;
  presets?: VizPreset[];
}

/** Points as "x y" pairs, e.g. "10 20, 30 40" (0–100 each). Parses to VizPoint[] with ids P1, P2… */
export function pointsInput(o: PointsOptions): VizInput<VizPoint[]> {
  const minPoints = o.minPoints ?? 1;
  const maxPoints = o.maxPoints ?? 16;
  const [rLo, rHi] = o.randomPoints ?? lengthRange(minPoints, maxPoints, 6, 10);
  const spacing = o.spacing ?? 12;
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
      const pts: { x: number; y: number }[] = [];
      let gap = spacing;
      for (let tries = 0; pts.length < n; tries++) {
        if (tries > 0 && tries % 400 === 0) gap *= 0.85; // crowded: relax the spacing a little rather than loop forever
        const x = rng.int(6, 94);
        const y = rng.int(6, 94);
        if (pts.some((p) => (p.x === x && p.y === y) || Math.hypot(p.x - x, (p.y - y) * 0.62) < gap)) continue;
        pts.push({ x, y });
      }
      return pts.map((p) => `${p.x} ${p.y}`).join(", ");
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

// ── records and events ──

export interface RecordsOptions {
  label?: string;
  /** Fewest and most records. Defaults 1 and 12. */
  minLen?: number;
  maxLen?: number;
  /** Smallest and largest value. Defaults 1 and 9 (0 and 60 for events). */
  min?: number;
  max?: number;
  /** Most different keys. Default 6, which is how many tag colours there are. */
  maxKeys?: number;
  /** Longest key. Default 6 characters, so `key:value` fits a block on a phone. */
  maxKeyLen?: number;
  /** How many records Random makes. Defaults to [6, 10], clamped into [minLen, maxLen]. */
  randomLen?: [number, number];
  /** The keys Random draws from (at most maxKeys of them). Keys listed twice come up twice as often: that makes skew. */
  randomKeys?: string[];
  default: string;
  presets?: VizPreset[];
}

const RANDOM_KEYS = ["ana", "bo", "cy", "dee", "eli"];

function keyedInput(o: RecordsOptions, events: boolean): VizInput<VizRecord[]> {
  const minLen = o.minLen ?? 1;
  const maxLen = o.maxLen ?? 12;
  const min = o.min ?? (events ? 0 : 1);
  const max = o.max ?? (events ? 60 : 9);
  const maxKeys = o.maxKeys ?? 6;
  const maxKeyLen = o.maxKeyLen ?? 6;
  const [rLo, rHi] = o.randomLen ?? lengthRange(minLen, maxLen, 6, 10);
  const randomKeys = o.randomKeys ?? RANDOM_KEYS;
  const sep = events ? "@" : ":";
  const what = events ? "event" : "record";
  const things = (n: number) => `${n} ${what}${n === 1 ? "" : "s"}`;
  const shape = events ? "`name@time`, like ana@5" : "`key:value`, like ana:5";
  const pattern = events ? /^([A-Za-z][A-Za-z0-9_-]*)\s*@\s*(\d+)$/ : /^([A-Za-z][A-Za-z0-9_-]*)(?:\s*:\s*(\d+))?$/;
  return {
    kind: "records",
    label: o.label ?? (events ? "Events, in the order they arrive" : "Records"),
    help: `${minLen === maxLen ? things(minLen) : `${minLen} to ${things(maxLen)}`} as ${shape.replaceAll("`", "")}, separated by commas. ${events ? "Times" : "Values"} from ${min} to ${max}, at most ${maxKeys} different ${events ? "names" : "keys"}.`,
    placeholder: events ? "ana@5, bo@7, ana@3" : "ana:5, bo:3, ana:2",
    multiline: true,
    default: o.default,
    presets: o.presets ?? [],
    random(rng: Rng) {
      const pool = randomKeys.filter((k) => [...new Set(randomKeys)].indexOf(k) < maxKeys);
      const n = rng.int(rLo, rHi);
      return Array.from({ length: n }, () => `${rng.pick(pool)}${sep}${rng.int(min, max)}`).join(", ");
    },
    parse(text: string) {
      const items = text.split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean);
      if (items.length < minLen) return fail(items.length === 0 ? `Type at least ${things(minLen)}.` : `Use at least ${things(minLen)} (you have ${items.length}).`);
      if (items.length > maxLen) return fail(`Use at most ${things(maxLen)} (you have ${items.length}).`);
      const out: VizRecord[] = [];
      const keys = new Set<string>();
      for (const [i, item] of items.entries()) {
        const m = pattern.exec(item);
        if (!m) return fail(`“${item}” is not ${events ? "an event" : "a record"}. Write it like ${events ? "ana@5" : "ana:5"}.`);
        const key = m[1];
        const value = m[2] === undefined ? Math.max(min, Math.min(max, 1)) : Number(m[2]);
        if (key.length > maxKeyLen) return fail(`Keep ${events ? "names" : "keys"} to ${maxKeyLen} characters (“${key}” is longer).`);
        if (value < min || value > max) return fail(`“${item}”: keep ${events ? "times" : "values"} between ${min} and ${max}.`);
        keys.add(key);
        if (keys.size > maxKeys) return fail(`Use at most ${maxKeys} different ${events ? "names" : "keys"} (“${key}” is one too many).`);
        out.push({ id: `r${i + 1}`, key, value });
      }
      return ok(out);
    },
  };
}

/** Keyed records: "ana:5, bo:3, ana" (a missing value is 1). Parses to VizRecord[] with ids r1, r2… */
export function recordsInput(o: RecordsOptions): VizInput<VizRecord[]> {
  return keyedInput(o, false);
}

/**
 * Events with a time, in the order they arrive: "ana@5, bo@7, ana@3" (the last one is late). Parses to VizRecord[] whose
 * `value` is the time; the list order is the arrival order.
 */
export function eventsInput(o: RecordsOptions): VizInput<VizRecord[]> {
  return keyedInput(o, true);
}

/**
 * The hash the data simulators use: add up the letters' places in the alphabet (a = 1 … z = 26, digits count as
 * themselves, anything else 0). A learner can check it by hand, which a real hash (Spark and Kafka use murmur hashes)
 * does not allow: say so in the sim's intro. The partition is keyHash(key) % partitions.
 */
export function keyHash(key: string): number {
  let h = 0;
  for (const ch of key.toLowerCase()) h += /[a-z]/.test(ch) ? ch.charCodeAt(0) - 96 : /\d/.test(ch) ? Number(ch) : 0;
  return h;
}

/** The sum behind keyHash, written out: "tea" is "20 + 5 + 1". */
export function keyHashText(key: string): string {
  return key.split("").map((ch) => keyHash(ch)).join(" + ");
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
