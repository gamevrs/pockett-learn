import type { Rng } from "./types.ts";

/**
 * A small seeded generator (mulberry32). Same seed, same sequence, in node and in every browser. Sims get one from
 * the player or the tests; they never call Math.random.
 */
export function createRng(seed: number): Rng {
  let a = seed >>> 0 || 0x9e3779b9;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1));
  const shuffle = <T>(items: readonly T[]) => {
    const out = items.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };
  return {
    seed: seed >>> 0,
    next,
    int,
    chance: (p) => next() < p,
    pick: (items) => {
      if (!items.length) throw new Error("rng.pick of an empty list");
      return items[Math.floor(next() * items.length)];
    },
    shuffle,
    distinct: (count, lo, hi) => {
      const span = hi - lo + 1;
      if (count > span) throw new Error(`rng.distinct: cannot take ${count} distinct numbers from ${lo}..${hi}`);
      const seen = new Set<number>();
      while (seen.size < count) seen.add(int(lo, hi));
      return shuffle([...seen]);
    },
  };
}

/** A fresh seed for the browser (Random button, a new practice question). Not for sims. */
export function freshSeed(): number {
  return (Math.random() * 2 ** 32) >>> 0;
}
