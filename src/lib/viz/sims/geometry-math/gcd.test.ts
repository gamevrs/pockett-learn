import type { VizTestKit } from "../../testkit.ts";

/**
 * GCD: Euclid's answer matches the largest common divisor found by trying every candidate, its step count matches a
 * separate recursive count, every row of the extended table satisfies r = s·a + t·b, the final x, y solve
 * a·x + b·y = gcd, and each practice answer is rebuilt here.
 */

const bruteGcd = (a: number, b: number) => {
  if (a === 0 || b === 0) return a + b;
  for (let d = Math.min(a, b); d >= 1; d--) if (a % d === 0 && b % d === 0) return d;
  return 1;
};
const countSteps = (a: number, b: number): number => (b === 0 ? 0 : 1 + countSteps(b, a % b));

export default function test(t: VizTestKit) {
  const cases: [number, number][] = [
    [240, 46],
    [46, 240],
    [89, 55],
    [18, 0],
    [0, 18],
    [1, 1],
    [9999, 9998],
    [7, 7],
    [1, 9999],
    [6765 % 9999, 4181],
  ];
  for (const s of t.seeds(200)) {
    const r = t.rng(s);
    cases.push([r.int(0, 9999), r.int(1, 9999)]);
    const text = t.sim.input.random(t.rng(s));
    const st = t.init(text) as { a: number; b: number };
    cases.push([st.a, st.b]);
  }
  for (const [a, b] of cases) {
    const g = bruteGcd(a, b);
    const e = t.run({ a, b }, "euclid");
    t.check(e.result === `gcd ${g} in ${countSteps(a, b)} steps`, `euclid(${a}, ${b}): ${e.result}, want gcd ${g} in ${countSteps(a, b)} steps`);
    // every table row is a = q·b + r
    const lastE = e.frames[e.frames.length - 1].grid!;
    for (const row of lastE.slice(1)) {
      const [x, y, q, rem] = row.map(Number);
      t.check(x === q * y + rem && rem >= 0 && rem < y, `euclid row ${row} is a = q·b + r with 0 <= r < b`);
    }
    const x = t.run({ a, b }, "extended");
    const m = /^gcd (-?\d+) = (-?\d+)·(\d+) \+ (-?\d+)·(\d+)$/.exec(x.result ?? "");
    t.check(m !== null, `extended result shape: ${x.result}`);
    if (m) {
      const [gg, xx, yy] = [Number(m[1]), Number(m[2]), Number(m[4])];
      t.check(gg === g && xx * a + yy * b === g, `extended(${a}, ${b}): ${xx}·${a} + ${yy}·${b} should be ${g}`);
    }
    for (const f of x.frames)
      for (const row of f.grid!.slice(1)) {
        const [, rr, ss, tt] = row.map(Number);
        t.check(ss * a + tt * b === rr, `extended(${a}, ${b}) row ${row}: s·a + t·b = r`);
      }
  }
  t.check(!t.sim.input.parse("0, 0").ok, "gcd(0, 0) is refused");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("gcd-value", d, 40)) {
      const { a, b } = q.data as { a: number; b: number };
      t.equal(q.answer, bruteGcd(a, b), `gcd(${a}, ${b})`);
    }
    for (const q of t.questions("steps", d, 40)) {
      const { a, b } = q.data as { a: number; b: number };
      t.equal(q.answer, countSteps(a, b), `steps(${a}, ${b})`);
    }
    for (const q of t.questions("bezout", d, 40)) {
      const { a, b, options } = q.data as { a: number; b: number; options: string[] };
      const g = bruteGcd(a, b);
      const good = options
        .map((o, i) => [i, o.match(/-?\d+/g)!.map(Number)] as const)
        .filter(([, [p, r]]) => p * a + r * b === g)
        .map(([i]) => i);
      t.equal(good, [q.answer], `exactly one option of ${options} solves ${a}x + ${b}y = ${g}`);
      t.check((q.options?.length ?? 0) === 4, "four options");
    }
  }
}
