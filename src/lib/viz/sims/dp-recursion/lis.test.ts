import type { VizTestKit } from "../../testkit.ts";

/**
 * LIS: both methods name a strictly increasing subsequence of the input whose length equals a brute force over every
 * subsequence; the tails grid after each value matches a separate patience scan (linear, not binary search); the
 * binary search's probes stay inside the tails and halve the window; and every practice answer is recomputed here.
 */

/** Brute force over every subset of indexes: the longest strictly increasing one (optionally ending at `end`). */
function brute(a: number[], end?: number): number {
  let best = 0;
  for (let mask = 1; mask < 1 << a.length; mask++) {
    const idx = a.map((_, k) => k).filter((k) => mask & (1 << k));
    if (end !== undefined && idx[idx.length - 1] !== end) continue;
    if (idx.every((k, p) => p === 0 || a[idx[p - 1]] < a[k])) best = Math.max(best, idx.length);
  }
  return best;
}

/** Patience scan with a linear search: the tails after each value. */
function tailsAfter(a: number[]): number[][] {
  const tails: number[] = [];
  return a.map((x) => {
    let k = 0;
    while (k < tails.length && tails[k] < x) k++;
    tails[k] = x;
    return tails.slice();
  });
}

const isIncreasingSub = (sub: number[], a: number[]) => {
  let k = 0;
  for (const x of a) if (k < sub.length && sub[k] === x) k++;
  return k === sub.length && sub.every((x, p) => p === 0 || sub[p - 1] < x);
};

export default function test(t: VizTestKit) {
  const texts = [t.sim.input.default, ...t.sim.input.presets.map((p) => p.text), ...t.seeds(150).map((s) => t.sim.input.random(t.rng(s)))];
  for (const text of texts) {
    const state = t.init(text) as { values: number[] };
    const a = state.values;
    const want = brute(a);
    for (const quadratic of [false, true]) {
      const out = t.run(state, "lis", { quadratic });
      const m = /^length (\d+): (.+)$/.exec(out.result ?? "");
      t.check(m !== null, `result line for ${text}: ${out.result}`);
      if (!m) continue;
      const sub = m[2].split(" ").map(Number);
      t.equal(Number(m[1]), want, `LIS length of ${text} (quadratic ${quadratic})`);
      t.check(sub.length === want && isIncreasingSub(sub, a), `${m[2]} is a longest increasing subsequence of ${text}`);
      const last = out.frames[out.frames.length - 1];
      t.equal((last.roles?.found ?? []).map((i) => a[i]), sub, "the final frame marks the run it names");
      if (!quadratic) {
        // the tails grid after each value is placed, and the binary search's probes
        const expect = tailsAfter(a);
        const placed = out.frames.filter((f) => f.line === 4 || f.line === 5);
        t.equal(placed.length, a.length, `one placing frame per value (${text})`);
        placed.forEach((f, i) => t.equal(f.grid![1].slice(1), expect[i], `tails after ${i + 1} values of ${text}`));
        const probes = out.frames.filter((f) => f.line === 3 && f.vars?.mid !== undefined);
        for (const f of probes) {
          const { lo, hi, mid } = f.vars as { lo: number; hi: number; mid: number };
          t.check(lo <= mid && mid < hi && mid === Math.floor((lo + hi) / 2) && hi <= f.grid![1].length - 1, `probe ${mid} sits in [${lo}, ${hi}) (${text})`);
        }
        const perValue = a.map((_, i) => probes.filter((f) => f.pointers?.i === i).length);
        t.check(perValue.every((c, i) => c <= Math.ceil(Math.log2((expect[i - 1]?.length ?? 0) + 1))), `each binary search makes at most ⌈log₂(len + 1)⌉ probes (${text}: ${perValue})`);
      } else {
        // the len row ends as the brute-force longest run ending at each index
        const lens = last.grid![1].slice(1);
        if (a.length <= 10) t.equal(lens, a.map((_, i) => brute(a, i)), `len row of ${text}`);
        t.equal(out.frames.filter((f) => f.line === 4 || f.line === 5).length, (a.length * (a.length - 1)) / 2, `one frame per pair (${text})`);
      }
    }
  }
  t.equal(t.run(t.init("5, 6, 7, 1, 2"), "lis").result, "length 3: 5 6 7", "tails 1 2 7 is not the answer, the prev links are");
  t.equal(t.run(t.init("9, 7, 5, 3, 1"), "lis").result, "length 1: 1", "decreasing: the last value is the run that the tails keep");
  t.equal(t.run(t.init("9, 7, 5, 3, 1"), "lis", { quadratic: true }).result, "length 1: 9", "decreasing, table method: the first index with the largest len");
  t.equal(t.run(t.init("4, 4, 2, 4, 3, 3, 5"), "lis").result, "length 3: 2 3 5", "duplicates never extend a strict run");
  t.equal(t.run(t.init("42"), "lis").result, "length 1: 42", "one value");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("length", d, 40)) {
      const { values } = q.data as { values: number[] };
      t.equal(q.answer, brute(values), `length question ${values}`);
    }
    for (const q of t.questions("tails", d, 40)) {
      const { values, k } = q.data as { values: number[]; k: number };
      t.equal((q.answer as string[])[0], tailsAfter(values)[k - 1].join(" "), `tails question ${values} k=${k}`);
      t.check(k >= 3, "a tails question looks at three values or more");
    }
    for (const q of t.questions("ending-at", d, 40)) {
      const { values, i } = q.data as { values: number[]; i: number };
      t.equal(q.answer, brute(values, i), `ending-at question ${values} at ${i}`);
    }
  }
}
