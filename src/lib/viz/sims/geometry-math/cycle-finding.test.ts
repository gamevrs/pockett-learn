import type { VizTestKit } from "../../testkit.ts";

/**
 * Cycle finding: Floyd's μ and λ (and the table op's) match a dictionary method written here; in phase 1 the
 * frames' t and h really are f^i(x0) and f^2i(x0); practice answers are recomputed by brute-force iteration.
 */

type P = { A: number; B: number; C: number; M: number; x0: number };
const f = (p: P, x: number) => (p.A * x * x + p.B * x + p.C) % p.M;
const iterate = (p: P, n: number) => {
  let x = p.x0;
  for (let k = 0; k < n; k++) x = f(p, x);
  return x;
};

/** μ and λ by storing every value in a dictionary keyed by value. */
function dict(p: P): { mu: number; lam: number; seq: number[] } {
  const where: Record<number, number> = {};
  const seq: number[] = [];
  let x = p.x0;
  for (let i = 0; ; i++) {
    if (where[x] !== undefined) return { mu: where[x], lam: i - where[x], seq };
    where[x] = i;
    seq.push(x);
    x = f(p, x);
  }
}

/** The first round where the tortoise and the hare stand on the same value, by simulation. */
function firstMeet(p: P): { nu: number; at: number } {
  for (let i = 1; ; i++) if (iterate(p, i) === iterate(p, 2 * i)) return { nu: i, at: iterate(p, i) };
}

export default function test(t: VizTestKit) {
  const texts = [t.sim.input.default, ...t.sim.input.presets.map((x) => x.text), ...t.seeds(150).map((s) => t.sim.input.random(t.rng(s)))];
  // every small case too: all x0 for a few maps
  for (const [A, B, C, M] of [
    [1, 0, 3, 13],
    [1, 1, 0, 16],
    [2, 3, 1, 11],
    [0, 1, 5, 16],
    [0, 0, 0, 2],
    [3, 0, 7, 16],
  ])
    for (let x0 = 0; x0 < M; x0++) texts.push(`${A}, ${B}, ${C}, ${M}, ${x0}`);
  for (const text of texts) {
    const p = t.init(text) as P;
    const want = dict(p);
    for (const op of ["floyd", "table"]) {
      const out = t.run(p, op);
      t.check(out.result === `μ = ${want.mu}, λ = ${want.lam}`, `${op} on ${text}: ${out.result}, dictionary says μ = ${want.mu}, λ = ${want.lam}`);
      const last = out.frames[out.frames.length - 1];
      t.equal(last.range, [want.mu, want.mu + want.lam - 1], `${op} on ${text}: the last frame shades the loop`);
      t.equal(last.array, want.seq, `${op} on ${text}: the array is the sequence up to the first repeat`);
    }
    const floyd = t.run(p, "floyd");
    for (const fr of floyd.frames) {
      if (fr.line !== 2 && fr.line !== 3) continue;
      const i = fr.vars!.round as number;
      t.check(fr.vars!.t === iterate(p, i) && fr.vars!.h === iterate(p, 2 * i), `${text} round ${i}: t = f^i(x0), h = f^2i(x0)`);
      const meetFrame = fr.line === 3;
      t.check(meetFrame === (iterate(p, i) === iterate(p, 2 * i)), `${text} round ${i}: the meeting frame is where they are equal`);
    }
    // the rounds in phase 1 match a simulation
    const rounds = floyd.frames.filter((fr) => fr.line === 2 || fr.line === 3).length;
    t.equal(rounds, firstMeet(p).nu, `${text}: phase 1 rounds`);
  }
  t.check(!t.sim.input.parse("1, 0, 3, 17, 5").ok && !t.sim.input.parse("1, 0, 3, 13, 13").ok && !t.sim.input.parse("1, 0, 3, 1, 0").ok, "out-of-range M and x0 are rejected");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("mu-lambda", d, 40)) {
      const p = q.data as P;
      const { mu, lam } = dict(p);
      const want = d === 1 ? lam : d === 2 ? mu : [`${mu} ${lam}`];
      t.equal(q.answer, want, `mu-lambda d${d} for ${JSON.stringify(p)}`);
    }
    for (const q of t.questions("meet", d, 40)) {
      const p = q.data as P;
      t.equal(q.answer, String(firstMeet(p).at), `meet for ${JSON.stringify(p)}`);
    }
    for (const q of t.questions("phase-one", d, 40)) {
      const p = q.data as P;
      t.equal(q.answer, firstMeet(p).nu, `phase-one for ${JSON.stringify(p)}`);
    }
  }
}
