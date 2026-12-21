import type { VizTestKit } from "../../testkit.ts";

/**
 * Sieve: the primes found match trial division for every n, the crossing count matches a sum written here, crossed
 * cells never come back, each crossed cell is a multiple of the prime in use, and trial division's verdict matches.
 */

const isPrime = (x: number) => {
  if (x < 2) return false;
  for (let d = 2; d < x; d++) if (x % d === 0) return false;
  return true;
};
const primesTo = (n: number) => Array.from({ length: n }, (_, k) => k + 1).filter(isPrime);
const spf = (x: number) => {
  for (let d = 2; d <= x; d++) if (x % d === 0) return d;
  return x;
};
/** Crossings: each prime p with p*p <= n crosses every multiple from its start up to n. */
const crossingCount = (n: number, fromSquare: boolean) =>
  primesTo(n)
    .filter((p) => p * p <= n)
    .reduce((s, p) => {
      let c = 0;
      for (let m = fromSquare ? p * p : 2 * p; m <= n; m += p) c++;
      return s + c;
    }, 0);

type Cell = { r: number; c: number; tone: string };

export default function test(t: VizTestKit) {
  for (let n = 2; n <= 150; n++) {
    for (const fromSquare of [true, false]) {
      const cols = n % 2 ? "6" : "10";
      const out = t.run({ n }, "sieve", { fromSquare, cols });
      const want = primesTo(n);
      t.check(out.result === `${want.length} primes, ${crossingCount(n, fromSquare)} crossings`, `sieve to ${n} (from ${fromSquare ? "p²" : "2p"}): ${out.result}`);
      const w = Number(cols);
      const value = (cell: Cell) => cell.r * w + cell.c + 1;
      const last = out.frames[out.frames.length - 1];
      const shownPrimes = (last.cells as Cell[])
        .filter((c) => c.tone === "path")
        .map(value)
        .sort((a, b) => a - b);
      t.equal(shownPrimes, want, `the last frame of the sieve to ${n} marks exactly the primes`);
      // crossed cells stay crossed; a just-crossed cell is a multiple of the prime in use
      let grey = new Set<number>();
      for (const f of out.frames) {
        const cells = (f.cells ?? []) as Cell[];
        const now = new Set(cells.filter((c) => c.tone === "done" || c.tone === "wall").map(value));
        // (a skipped composite p is drawn as the current cell for one frame)
        for (const g of grey) t.check(now.has(g) || g === f.vars?.p, `sieve to ${n}: ${g} was crossed out and must stay crossed`);
        grey = new Set([...grey, ...now]);
        const wall = cells.filter((c) => c.tone === "wall").map(value);
        if (wall.length) t.check(wall.length === 1 && wall[0] % (f.vars!.p as number) === 0 && wall[0] !== f.vars!.p, `sieve to ${n}: ${wall} is a multiple of ${f.vars!.p}`);
        for (const v of now) t.check(v === 1 || !isPrime(v) || f.vars?.p === v, `sieve to ${n}: the prime ${v} is never crossed out`);
      }
    }
  }
  for (let x = 2; x <= 400; x++) {
    const out = t.run({ n: 100 }, "trial", { x });
    t.check(out.result === (isPrime(x) ? `${x} is prime` : `${x} = ${spf(x)} × ${x / spf(x)}`), `trial division of ${x}: ${out.result}`);
  }

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("count-primes", d, 40)) t.equal(q.answer, primesTo((q.data as { n: number }).n).length, "count-primes = trial division count");
    for (const q of t.questions("crossed-by", d, 40)) {
      const x = (q.data as { x: number }).x;
      t.check(!isPrime(x), `${x} is composite`);
      t.equal(q.answer, spf(x), `first prime to cross out ${x}`);
    }
    for (const q of t.questions("crossings", d, 40)) {
      const { n, p } = q.data as { n: number; p: number };
      if (p === 0) t.equal(q.answer, crossingCount(n, true), `total crossings to ${n}`);
      else {
        let c = 0;
        for (let m = p * p; m <= n; m += p) c++;
        t.equal(q.answer, c, `crossings by ${p} up to ${n}`);
      }
    }
  }
}
