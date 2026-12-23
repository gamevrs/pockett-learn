import type { TraceFrame, TraceLang } from "../../learn/widgets/iv/model.ts";

/**
 * The Visual Lab's engine contract. A simulator (VizSim) is plain data plus pure functions: given the same input,
 * params and seed it always makes the same frames, so it runs in node (scripts/test-viz.mjs), on the server (the hub's
 * thumbnails) and in the browser (src/components/viz/VizPlayer.tsx). Frames are iv-trace frames
 * (src/learn/widgets/iv/model.ts), drawn by the same renderer the lessons use.
 *
 * No React, no DOM, no Math.random, no Date in here or in any sim: randomness comes from the Rng you are given.
 * Imports use relative paths with .ts extensions so node's type stripping can load them.
 */

/** A frame the player shows. Exactly an iv-trace frame: `code` and `line` point at the op's pseudo-code. */
export type VizFrame = TraceFrame;

export type VizCategoryId = "lists" | "trees" | "hashing" | "sorting" | "strings" | "graphs" | "dp-recursion" | "ranges" | "geometry-math" | "complexity" | "data-systems";

/** Seeded random numbers (src/lib/viz/rng.ts). */
export interface Rng {
  readonly seed: number;
  /** A float in [0, 1). */
  next(): number;
  /** A whole number in [lo, hi], both included. */
  int(lo: number, hi: number): number;
  /** True with probability p. */
  chance(p: number): boolean;
  pick<T>(items: readonly T[]): T;
  /** A shuffled copy. */
  shuffle<T>(items: readonly T[]): T[];
  /** `count` distinct whole numbers from [lo, hi], in random order. */
  distinct(count: number, lo: number, hi: number): number[];
}

// ── input ──

export type VizInputKind = "numbers" | "string" | "graph" | "points" | "records" | "none";

export type Parsed<V> = { ok: true; value: V } | { ok: false; error: string };

export interface VizPreset {
  label: string;
  /** The text put in the input field. Must parse. */
  text: string;
}

/**
 * What the learner types. The text field is the source of truth: presets and Random produce text, `parse` turns it
 * into the value `init` gets (or a plain-language error shown under the field). Build one with the helpers in
 * src/lib/viz/input.ts rather than by hand.
 */
export interface VizInput<V> {
  kind: VizInputKind;
  /** Field label, e.g. "Numbers" or "Edges". */
  label: string;
  /** One line under the field saying the format and the limits, e.g. "2 to 16 whole numbers from 1 to 99, separated by commas". */
  help: string;
  placeholder?: string;
  /** A textarea (edge lists) instead of a one-line field. */
  multiline?: boolean;
  /** The text the sim starts with. Must parse. */
  default: string;
  presets: VizPreset[];
  /** Random input text, valid by construction. */
  random(rng: Rng): string;
  parse(text: string): Parsed<V>;
}

// ── graph and points values (what graphInput / pointsInput parse to) ──

export interface VizGraphNode {
  id: string;
  /** 0–100, as in iv-trace graphs. */
  x: number;
  y: number;
}

export interface VizGraph {
  nodes: VizGraphNode[];
  /** [from, to] or [from, to, weight]. Undirected graphs list each edge once. */
  edges: [string, string, number?][];
  directed: boolean;
  weighted: boolean;
}

export interface VizPoint {
  id: string;
  x: number;
  y: number;
}

/** One keyed record (what recordsInput and eventsInput parse to). */
export interface VizRecord {
  /** r1, r2… in the order typed. */
  id: string;
  key: string;
  /** recordsInput: the number after the colon (1 when left out). eventsInput: the time after the @. */
  value: number;
}

// ── ops ──

export type VizParamValue = number | string | boolean;
export type VizParams = Record<string, VizParamValue>;
export interface VizOption {
  value: string;
  label: string;
}

/** A field next to an op button. Defaults may depend on the current state (e.g. "the first node"). */
export type VizParam<S> =
  | { id: string; label: string; kind: "number"; min?: number; max?: number; default?: number | ((state: S) => number) }
  | { id: string; label: string; kind: "text"; maxLength?: number; default?: string | ((state: S) => string) }
  | { id: string; label: string; kind: "choice"; options: VizOption[] | ((state: S) => VizOption[]); default?: string | ((state: S) => string) }
  | { id: string; label: string; kind: "toggle"; default?: boolean };

export interface VizOpResult<S> {
  /** The animation. At least one frame; every frame has a note. */
  frames: VizFrame[];
  /** The state after the op. Structures keep it; algorithms throw it away. Never mutate the state you were given. */
  state: S;
  /** One short line for the op log, e.g. "found", "not found", "5 swaps". */
  result?: string;
  /** Refuse the op (nothing changes, no frames shown), e.g. "The tree is full (15 keys).". */
  error?: string;
}

export interface VizOp<S> {
  /** Stable id, used by lessons (`ops`, `allow`, goal `{ ran: id }`). Lowercase, a-z and dashes. */
  id: string;
  /** Button text, e.g. "Insert". */
  label: string;
  params?: VizParam<S>[];
  /** Which `sim.code` listing the frames' `line` refers to. Defaults to the op id. */
  code?: string | ((params: VizParams) => string);
  /** False greys the button out (e.g. Delete on an empty tree). */
  enabled?(state: S): boolean;
  run(state: S, params: VizParams): VizOpResult<S>;
}

// ── practice ──

export type VizQuestionKind = "choice" | "number" | "text" | "pick" | "order";

/**
 * One generated practice question. `answer` by kind:
 *  - choice: the index of the right option in `options`
 *  - number: the number (compared exactly)
 *  - text: the accepted answers; compared case-insensitively, with runs of spaces, commas and semicolons treated as one space
 *    (so "1, 2, 3" matches "1 2 3")
 *  - pick: the array index (number), or the id (string) of the tree/graph node, lane, lane block or table row to tap on `frame`
 *  - order: the items in the right order; `options` holds the same items shuffled
 */
export interface VizQuestion {
  prompt: string;
  kind: VizQuestionKind;
  options?: string[];
  answer: number | string | string[];
  /** Why the answer is right, shown after checking. Say the reasoning, not just the answer. */
  explanation: string;
  /** A picture to answer about (required for pick). Not a pick frame: the player adds the pick itself. */
  frame?: VizFrame;
  /** The facts the question was built from (input, k, target…), so tests can recompute the answer independently. */
  data?: Record<string, unknown>;
}

export type VizDifficulty = 1 | 2 | 3;

export interface VizPractice {
  /** Stable id, e.g. "after-pass". */
  id: string;
  /** Shown as the question type, e.g. "Array after pass k". */
  label: string;
  generate(rng: Rng, difficulty: VizDifficulty): VizQuestion;
}

// ── the simulator ──

export interface VizComplexityRow {
  /** "Insert", "Best case", "Space"… */
  label: string;
  /** "O(log n) average, O(n) worst". */
  value: string;
  note?: string;
}

export interface VizSim<S = unknown, V = unknown> {
  /** URL slug and file name: src/lib/viz/sims/<category>/<slug>.ts. Lowercase, a-z, 0-9 and dashes. */
  slug: string;
  title: string;
  category: VizCategoryId;
  /** One line for the hub card. */
  summary: string;
  /** "What you're seeing": 1–3 short paragraphs of mini-markdown (`code`, **bold**), blank-line separated. */
  intro: string;
  /** structure: ops accumulate on a kept state (insert 5, then insert 3). algorithm: each run starts from init(input). */
  kind: "structure" | "algorithm";
  complexity: VizComplexityRow[];
  /** Extra words the hub search matches ("priority queue" for heap). */
  keywords?: string[];
  input: VizInput<V>;
  init(input: V): S;
  /** A still picture of a state, with a note. Shown before any op runs and used for the hub thumbnail. */
  view(state: S): VizFrame;
  /** A JSON value that identifies the state for lesson goals ({ stateEquals }); e.g. a heap's array. */
  snapshot?(state: S): unknown;
  ops: VizOp<S>[];
  /** Pseudo-code listings by key (usually the op id). One string per line. */
  code: Record<string, string[]>;
  /** How the code pane highlights `code`. Default "text" (plain pseudo-code). */
  lang?: TraceLang;
  practice: VizPractice[];
}

/** Any simulator, for registries and the player. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnySim = VizSim<any, any>;

/** Identity helper that infers S and V, so a sim file can write `export default defineSim({ ... })`. */
export function defineSim<S, V>(sim: VizSim<S, V>): VizSim<S, V> {
  return sim;
}
