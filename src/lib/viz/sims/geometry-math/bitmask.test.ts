import type { VizTestKit } from "../../testkit.ts";

/**
 * Bitmask: random op sequences checked against a model that keeps the 8 bits as a list of booleans (no bitwise
 * operators), lowbit against a scan for the first 1, subsets against a filter over every number 0..255, popcount
 * against counting "1" characters, and every practice answer rebuilt from its data.
 */

type State = { mask: number };
const toBits = (x: number) => Array.from({ length: 8 }, (_, j) => Math.floor(x / 2 ** j) % 2 === 1);
const fromBits = (b: boolean[]) => b.reduce((s, on, j) => s + (on ? 2 ** j : 0), 0);
const ones = (x: number) =>
  x
    .toString(2)
    .split("")
    .filter((c) => c === "1").length;
const lowest = (x: number) => {
  for (let j = 0; j < 8; j++) if (toBits(x)[j]) return j;
  return -1;
};
/** Is a a submask of b: every 1 of a is a 1 of b. */
const within = (a: number, b: number) => toBits(a).every((on, j) => !on || toBits(b)[j]);
const binom = (n: number, k: number): number => (k === 0 || k === n ? 1 : binom(n - 1, k - 1) + binom(n - 1, k));

function model(bits: boolean[], op: string, j: number): boolean[] {
  const b = bits.slice();
  if (op === "set") b[j] = true;
  if (op === "clear") b[j] = false;
  if (op === "toggle") b[j] = !b[j];
  return b;
}

export default function test(t: VizTestKit) {
  const ops = ["set", "clear", "toggle", "check", "lowbit", "popcount"];
  for (const seed of t.seeds(150)) {
    const rng = t.rng(seed);
    let state = t.init(t.sim.input.random(rng)) as State;
    let bits = toBits(state.mask);
    for (let k = 0; k < 20; k++) {
      const op = rng.pick(ops);
      const j = rng.int(0, 7);
      const out = t.run(state, op, ["set", "clear", "toggle", "check"].includes(op) ? { j } : {});
      const last = out.frames[out.frames.length - 1];
      if (op === "check") t.check(out.result === `bit ${j} is ${bits[j] ? 1 : 0}`, `check ${j} of ${fromBits(bits)}: ${out.result}`);
      if (op === "lowbit") {
        const lo = lowest(fromBits(bits));
        t.check(out.result === `S & -S = ${lo < 0 ? 0 : 2 ** lo}`, `lowbit of ${fromBits(bits)}: ${out.result}`);
        if (lo >= 0) t.equal(last.roles?.found, [lo], "the last lowbit frame marks the lowest 1");
        if (lo >= 0) t.equal(last.array, toBits(2 ** lo).map(Number), "the last lowbit frame shows one bit");
      }
      if (op === "popcount") t.check(out.result === `${ones(fromBits(bits))} bits`, `popcount of ${fromBits(bits)}: ${out.result}`);
      const before = bits;
      bits = model(bits, op, j);
      const next = (out.state as State).mask;
      t.equal(toBits(next), bits, `${op} ${j} on ${fromBits(before)} gives the model's bits`);
      if (["set", "clear", "toggle"].includes(op)) {
        t.equal(last.array, bits.map(Number), `${op}: the last frame shows the new bits`);
        // only bit j can differ between the first and the last frame of a single-bit op
        const first = out.frames[0].array as number[];
        const diff = first.map((v, i) => (v !== (last.array as number[])[i] ? i : -1)).filter((i) => i >= 0);
        t.check(
          diff.every((i) => i === j),
          `${op} ${j}: only bit ${j} changes (${diff})`,
        );
      }
      state = out.state as State;
    }
  }

  // subsets: every submask once, largest first, ending at 0; one frame per submask
  for (const mask of [0, 1, 6, 178, 255, 0b10010, 0b1111]) {
    const out = t.run({ mask }, "subsets");
    const shown = out.frames.map((f) => fromBits((f.array as number[]).map((b) => b === 1)));
    const want = Array.from({ length: 256 }, (_, x) => 255 - x).filter((x) => within(x, mask));
    t.equal([...new Set(shown)], want, `subsets of ${mask} in decreasing order`);
    t.check(out.result === `${want.length} subsets`, `subset count of ${mask}: ${out.result}`);
    t.check(want.length === 2 ** ones(mask), "2^popcount submasks");
  }
  // binary input parses to the same mask
  t.equal((t.init("0b10110010") as State).mask, 178, "0b10110010 is 178");
  t.check(!t.sim.input.parse("0b102").ok && !t.sim.input.parse("256").ok && !t.sim.input.parse("1, 2").ok, "bad masks are rejected");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("after-ops", d, 40)) {
      const { mask, ops: steps } = q.data as { mask: number; ops: { op: string; j: number }[] };
      t.equal(q.answer, fromBits(steps.reduce((b, s) => model(b, s.op, s.j), toBits(mask))), `after-ops ${mask} ${JSON.stringify(steps)}`);
    }
    for (const q of t.questions("lowbit", d, 40)) {
      const { mask, expr } = q.data as { mask: number; expr: string };
      const lo = lowest(mask);
      const want = expr === "pick" ? lo : expr === "S & -S" ? 2 ** lo : mask - 2 ** lo;
      t.equal(q.answer, want, `lowbit ${expr} of ${mask}`);
    }
    for (const q of t.questions("submask-count", d, 40)) {
      const { mask, k } = q.data as { mask: number; k: number };
      const subs = Array.from({ length: 256 }, (_, x) => x).filter((x) => within(x, mask));
      const want = k === -1 ? subs.length : k === -2 ? subs.length - 1 : subs.filter((x) => ones(x) === k).length;
      t.equal(q.answer, want, `submask-count ${mask} k=${k}`);
      if (k >= 0) t.equal(want, binom(ones(mask), k), "matches C(c, k)");
    }
    for (const q of t.questions("next-submask", d, 40)) {
      const { mask, sub } = q.data as { mask: number; sub: number };
      // the next smaller submask of mask, found by counting down
      let next = sub - 1;
      while (next > 0 && !within(next, mask)) next--;
      t.equal(q.answer, next, `next submask of ${mask} after ${sub}`);
    }
  }
}
