import type { CellTone, GridCellMark, Role } from "../../../../learn/widgets/iv/model.ts";
import { stringInput } from "../../input.ts";
import type { Parsed, Rng, VizFrame, VizInput, VizPreset } from "../../types.ts";

/**
 * Shared by the pattern-matching sims (brute force, Boyer-Moore, KMP, Rabin-Karp): the "text pattern" input and the
 * alignment grid that draws the text with the pattern lined up under it. Not a sim (the leading "_" keeps it out of
 * the registry).
 *
 * The grid has a label column, then one column per text index:
 *   row 0  "i"  the indexes (grey); a filled index is where a match starts
 *   row 1  "T"  the text
 *   row 2  "P"  the pattern, shifted so pattern[0] sits under text[shift]
 *   more rows (failure table, hashes) can be added under those.
 * Colour roles, as arrays use them: found = compared now and equal (or a whole match, or where a match starts),
 * removed = compared now and unequal, sorted = already matched at this shift. Tones: outlined (path) = a window.
 */

export interface TextPattern {
  text: string;
  pattern: string;
}

const fail = <V>(error: string): Parsed<V> => ({ ok: false, error });

export interface TextPatternOptions {
  maxText: number;
  maxPattern: number;
  default: string;
  presets: VizPreset[];
}

/** "text pattern": two words of lowercase letters separated by a space (a comma or slash works too). */
export function textPatternInput(o: TextPatternOptions): VizInput<TextPattern> {
  const textSpec = stringInput({ minLen: 1, maxLen: o.maxText, default: "a" });
  const patSpec = stringInput({ minLen: 1, maxLen: o.maxPattern, default: "a" });
  return {
    kind: "string",
    label: "Text and pattern",
    help: `The text, a space, then the pattern, in lowercase letters. Text up to ${o.maxText} letters, pattern up to ${o.maxPattern}.`,
    placeholder: "abacabad aba",
    default: o.default,
    presets: o.presets,
    random(rng: Rng) {
      const alphabet = rng.pick(["ab", "ab", "abc", "abcd"]).split("");
      const n = rng.int(6, Math.min(o.maxText, 14));
      const text = Array.from({ length: n }, () => rng.pick(alphabet)).join("");
      const m = rng.int(1, Math.min(o.maxPattern, 5, n));
      let pattern: string;
      if (rng.chance(0.65)) {
        const s = rng.int(0, n - m);
        pattern = text.slice(s, s + m);
      } else pattern = Array.from({ length: m }, () => rng.pick(alphabet)).join("");
      return `${text} ${pattern}`;
    },
    parse(raw: string) {
      const tokens = raw.trim().split(/[\s,/]+/).filter(Boolean);
      if (tokens.length === 0) return fail("Type the text, a space, then the pattern.");
      if (tokens.length === 1) return fail(`Add the pattern after a space, like “${tokens[0]} ${tokens[0].slice(0, 2)}”.`);
      if (tokens.length > 2) return fail("Use two words: the text, then the pattern (no spaces inside either).");
      const t = textSpec.parse(tokens[0]);
      if (!t.ok) return fail(`Text: ${t.error}`);
      const p = patSpec.parse(tokens[1]);
      if (!p.ok) return fail(`Pattern: ${p.error}`);
      return { ok: true, value: { text: t.value, pattern: p.value } };
    },
  };
}

export interface ExtraRow {
  label: string;
  values: (number | string)[];
  /** Column (text index) of values[0]. Default 0. */
  at?: number;
  /** Tones by index into `values`. */
  tones?: Record<number, CellTone>;
  /** Colour roles by index into `values` (a role wins over a tone on the same cell). */
  roles?: Record<number, Role>;
}

export interface AlignMarks {
  /** Text index under pattern[0]. */
  shift: number;
  /** Pattern indexes already matched at this shift (outlined). */
  matched?: number[];
  /** Pattern index compared now, equal (filled). */
  hit?: number;
  /** Pattern index compared now, unequal (dark). */
  miss?: number;
  /** Every pattern character matched at this shift (filled). */
  whole?: boolean;
  /** Text indexes where a match starts (filled in the index row). */
  found?: number[];
  /** Leave the pattern row empty (the end frame). */
  hidePattern?: boolean;
  /** Text indexes to outline in the text row (a window being hashed, say). */
  window?: number[];
  /** Pattern indexes to outline in the pattern row only. */
  pwindow?: number[];
  rows?: ExtraRow[];
  /** Labels of the text and pattern rows. Default "T" and "P". */
  labels?: [string, string];
}

/** The grid and its marks for one alignment of the pattern under the text. */
export function alignGrid(text: string, pattern: string, o: AlignMarks): Pick<VizFrame, "grid" | "cells"> {
  const n = text.length;
  const m = pattern.length;
  const width = Math.max(n, o.hidePattern ? 0 : o.shift + m, ...(o.rows ?? []).map((r) => (r.at ?? 0) + r.values.length));
  const blank = () => Array.from({ length: width }, () => "" as number | string);
  const idx = blank().map((_, c) => (c < n ? c : ""));
  const trow = blank().map((_, c) => (c < n ? text[c] : ""));
  const prow = blank();
  if (!o.hidePattern) for (let j = 0; j < m; j++) prow[o.shift + j] = pattern[j];
  const grid: (number | string)[][] = [["i", ...idx], [o.labels?.[0] ?? "T", ...trow], [o.labels?.[1] ?? "P", ...prow]];
  const cells: GridCellMark[] = [];
  const found = new Set(o.found ?? []);
  for (let r = 0; r < grid.length + (o.rows?.length ?? 0); r++) cells.push({ r, c: 0, tone: "done" });
  for (let c = 0; c < n; c++) cells.push(found.has(c) ? { r: 0, c: c + 1, role: "found" } : { r: 0, c: c + 1, tone: "done" });
  const pair = (j: number, role: Role) => {
    const c = o.shift + j + 1;
    if (c - 1 < n) cells.push({ r: 1, c, role });
    cells.push({ r: 2, c, role });
  };
  for (const c of o.window ?? []) if (c < n) cells.push({ r: 1, c: c + 1, tone: "path" });
  if (!o.hidePattern) for (const j of o.pwindow ?? []) cells.push({ r: 2, c: o.shift + j + 1, tone: "path" });
  if (!o.hidePattern) {
    if (o.whole) for (let j = 0; j < m; j++) pair(j, "found");
    else {
      for (const j of o.matched ?? []) pair(j, "sorted");
      if (o.hit !== undefined) pair(o.hit, "found");
      if (o.miss !== undefined) pair(o.miss, "removed");
    }
  }
  for (const row of o.rows ?? []) {
    const r = grid.length;
    const at = row.at ?? 0;
    const line = blank();
    row.values.forEach((v, i) => (line[at + i] = v));
    grid.push([row.label, ...line]);
    for (const [i, tone] of Object.entries(row.tones ?? {})) cells.push({ r, c: at + Number(i) + 1, tone });
    for (const [i, role] of Object.entries(row.roles ?? {})) cells.push({ r, c: at + Number(i) + 1, role });
  }
  // a later mark on the same cell replaces an earlier one
  const seen = new Map<string, number>();
  cells.forEach((cell, i) => seen.set(`${cell.r},${cell.c}`, i));
  return { grid, cells: cells.filter((cell, i) => seen.get(`${cell.r},${cell.c}`) === i) };
}

/** Every index where `pattern` starts in `text` (overlaps included). */
export function occurrences(text: string, pattern: string): number[] {
  const out: number[] = [];
  for (let s = 0; s + pattern.length <= text.length; s++) if (text.startsWith(pattern, s)) out.push(s);
  return out;
}

export const plural = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;

/** "at 0, 4 and 7" */
export function listAnd(xs: (number | string)[]): string {
  if (xs.length <= 1) return xs.join("");
  return `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}

/** A random string over `alphabet`. */
export function randomWord(rng: Rng, length: number, alphabet: string): string {
  return Array.from({ length }, () => rng.pick(alphabet.split(""))).join("");
}

/** The text for the op log: "2 matches (at 0, 5), 23 comparisons". */
export function matchResult(positions: number[], comparisons: number): string {
  return `${positions.length ? `${plural(positions.length, "match", "matches")} (at ${positions.join(", ")})` : "no match"}, ${plural(comparisons, "comparison")}`;
}
