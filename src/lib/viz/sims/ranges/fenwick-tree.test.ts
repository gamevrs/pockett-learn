import type { VizTestKit } from "../../testkit.ts";

/**
 * Fenwick tree: after random sequences of adds, prefix sums, range sums and rebuilds, a matches a plain array model,
 * every t[i] equals the sum of its block computed straight from the model, and every query equals a brute-force sum.
 * The cells each walk visits equal the bit tricks done independently (i & (i - 1) down, (i | (i - 1)) + 1 up).
 */

type State = { a: number[]; t: number[] };

const lsb = (i: number) => {
  let b = 1;
  while (!(i & b)) b <<= 1;
  return b;
};
const sum = (xs: number[]) => xs.reduce((x, y) => x + y, 0);
const down = (i: number) => {
  const out: number[] = [];
  for (let k = i; k > 0; k = k & (k - 1)) out.push(k);
  return out;
};
const up = (i: number, n: number) => {
  const out: number[] = [];
  for (let k = i; k <= n; k = (k | (k - 1)) + 1) out.push(k);
  return out;
};

function checkTree(t: VizTestKit, s: State, model: number[], where: string) {
  t.equal(s.a, model, `${where}: a`);
  t.equal(s.t.length, model.length + 1, `${where}: t has n + 1 slots`);
  for (let i = 1; i <= model.length; i++) t.check(s.t[i] === sum(model.slice(i - lsb(i), i)), `${where}: t[${i}] = ${s.t[i]}, block sum ${sum(model.slice(i - lsb(i), i))}`);
}

export default function test(t: VizTestKit) {
  for (const seed of t.seeds(150)) {
    const rng = t.rng(seed);
    const text = t.sim.input.random(rng);
    let state = t.init(text) as State;
    const model = state.a.slice();
    const n = model.length;
    checkTree(t, state, model, `init ${text}`);
    for (let step = 0; step < 30; step++) {
      const kind = rng.pick(["add", "add", "prefix", "range", "build"]);
      const where = `${text} step ${step} ${kind}`;
      if (kind === "add") {
        const i = rng.int(1, n);
        const d = rng.pick([-7, -3, -1, 1, 2, 4, 9, 20]);
        if (Math.abs(model[i - 1] + d) > 999) continue;
        const out = t.run(state, "add", { i: String(i), d });
        model[i - 1] += d;
        const touched = (out.frames.at(-1)!.roles?.swap ?? []).slice().sort((x, y) => x - y);
        t.equal(touched, up(i, n), `${where}: cells changed by add at ${i}`);
        t.equal(out.frames.filter((f) => f.line === 3).map((f) => f.vars?.i), up(i, n), `${where}: the walk up from ${i}`);
        state = out.state as State;
      } else if (kind === "prefix") {
        const i = rng.int(1, n);
        const out = t.run(state, "prefix", { i: String(i) });
        t.equal(out.result, `prefix(${i}) = ${sum(model.slice(0, i))}`, `${where}: prefix(${i})`);
        t.equal(out.frames.filter((f) => f.line === 4).map((f) => f.vars?.i), down(i), `${where}: the walk down from ${i}`);
        // each block read is shaded on the tree row and lies inside 1..i, and the blocks tile 1..i exactly
        const blocks = out.frames.filter((f) => f.line === 4).map((f) => f.range!);
        t.equal(blocks.flatMap(([l, r]) => Array.from({ length: r - l + 1 }, (_, k) => l + k)).sort((x, y) => x - y), Array.from({ length: i }, (_, k) => k + 1), `${where}: blocks tile 1..${i}`);
        state = out.state as State;
      } else if (kind === "range") {
        const l = rng.int(1, n);
        const r = rng.int(l, n);
        const out = t.run(state, "range", { l: String(l), r: String(r) });
        t.equal(out.result, `sum(${l}..${r}) = ${sum(model.slice(l - 1, r))}`, `${where}: range [${l}, ${r}]`);
        state = out.state as State;
      } else {
        const out = t.run(state, "build");
        state = out.state as State;
        t.equal(out.frames.filter((f) => f.line === 4).length, Array.from({ length: n }, (_, k) => k + 1).filter((i) => i + lsb(i) <= n).length, `${where}: one pass-up frame per cell with a parent`);
      }
      checkTree(t, state, model, where);
    }
  }
  t.equal(t.run(t.init("9"), "prefix", { i: "1" }).result, "prefix(1) = 9", "one value");
  t.equal(t.run(t.init("1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1"), "prefix", { i: "13" }).result, "prefix(13) = 13", "ones");
  t.equal(t.run(t.init("1, 1, 1, 1, 1, 1, 1, 1"), "add", { i: "3", d: 2 }).result, "a[3] +2, touched t at 3 4 8", "update path of 3 in 8");
  t.check(t.run(t.init("1, 2, 3"), "range", { l: "3", r: "1" }, true).error, "From > To is refused");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("query-path", d, 40)) {
      const { i } = q.data as { i: number };
      t.equal(q.answer, down(i).map(String), `query path of ${i}`);
    }
    for (const q of t.questions("update-path", d, 40)) {
      const { n, i } = q.data as { n: number; i: number };
      t.equal(q.answer, up(i, n).map(String), `update path of ${i} in ${n}`);
    }
    for (const q of t.questions("covers", d, 40)) {
      const { i } = q.data as { i: number };
      t.equal((q.answer as string[])[0], `${i - lsb(i) + 1} ${i}`, `block of t[${i}]`);
    }
    for (const q of t.questions("prefix-sum", d, 40)) {
      const { a, i } = q.data as { a: number[]; i: number };
      t.equal(q.answer, sum(a.slice(0, i)), `prefix(${i}) of ${a}`);
    }
  }
}
