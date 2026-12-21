import type { Rng } from "../../types.ts";

/**
 * Small helpers shared by the sorting sims. Not a sim: the leading "_" keeps it out of the registry
 * (scripts/gen-viz-index.mjs skips it).
 */

/** from, from + 1, ..., to - 1 (empty when to <= from). */
export const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);

/** "5, 3, 8" */
export const list = (a: (number | string)[]) => a.join(", ");

/** "1 swap", "3 swaps", "2 passes" */
export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : word.endsWith("s") ? "es" : "s"}`;

/** Copies of a repeated value get letters in input order (5a, 5b); values that appear once keep their plain number. */
export function tagValues(values: number[]): string[] {
  const total = new Map<number, number>();
  for (const v of values) total.set(v, (total.get(v) ?? 0) + 1);
  const seen = new Map<number, number>();
  return values.map((v) => {
    if ((total.get(v) ?? 0) < 2) return String(v);
    const k = seen.get(v) ?? 0;
    seen.set(v, k + 1);
    return `${v}${String.fromCharCode(97 + k)}`;
  });
}

/** Pairs out of order: the swaps an exchange sort needs. */
export const inversions = (a: number[]) => {
  let k = 0;
  for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) if (a[i] > a[j]) k++;
  return k;
};

/** n distinct values from 1..hi that are not already sorted (falls back to n..1). */
export function unsorted(rng: Rng, n: number, hi: number): number[] {
  for (let tries = 0; tries < 20; tries++) {
    const a = rng.distinct(n, 1, hi);
    if (inversions(a) > 0) return a;
  }
  return range(0, n).map((i) => n - i);
}
