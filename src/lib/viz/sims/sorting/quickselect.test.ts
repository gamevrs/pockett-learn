import type { VizTestKit } from "../../testkit.ts";

/**
 * Quickselect: for every k the answer is the k-th smallest (checked by sorting), the final array is partitioned
 * around it, the input is a permutation of the final array, comparisons, swaps and partitions match an independent
 * implementation (same seeded rng), only marked pairs change, and every practice answer recomputed here.
 */

type Frame = { array?: (number | string | null)[]; roles?: Record<string, number[]> };

const ascending = (a: number[]) => a.slice().sort((x, y) => x - y);

/** Independent: recursive Lomuto select with a counter object. */
function reference(t: VizTestKit, input: number[], k: number, random: boolean, seed: number) {
  const a = input.slice();
  const r = t.rng(seed);
  const c = { cmp: 0, sw: 0, parts: 0 };
  let firstQ = -1;
  let firstAfter: number[] = [];
  const exch = (x: number, y: number) => {
    if (x !== y) {
      const tmp = a[x];
      a[x] = a[y];
      a[y] = tmp;
      c.sw++;
    }
  };
  const find = (lo: number, hi: number): number => {
    c.parts++;
    if (random) exch(r.int(lo, hi), hi);
    let store = lo;
    for (let j = lo; j < hi; j++) {
      c.cmp++;
      if (a[j] < a[hi]) exch(store++, j);
    }
    exch(store, hi);
    if (firstQ < 0) {
      firstQ = store;
      firstAfter = a.slice();
    }
    if (store === k - 1) return a[store];
    return k - 1 < store ? find(lo, store - 1) : find(store + 1, hi);
  };
  const value = find(0, a.length - 1);
  return { value, ...c, firstQ, firstAfter };
}

const num = (re: RegExp, s: string | undefined) => Number(re.exec(s ?? "")?.[1] ?? NaN);

export default function test(t: VizTestKit) {
  const texts: string[] = [];
  for (const seed of t.seeds(80)) texts.push(t.sim.input.random(t.rng(seed)));
  for (const seed of t.seeds(30)) {
    const r = t.rng(500 + seed);
    texts.push(Array.from({ length: r.int(1, 12) }, () => r.int(1, 5)).join(", "));
  }
  texts.push("1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16");
  let s = 0;
  for (const text of texts) {
    const state = t.init(text) as { values: number[] };
    const input = state.values;
    const sorted = ascending(input);
    for (let k = 1; k <= input.length; k++) {
      for (const random of [false, true]) {
        const seed = 1 + (s++ % 997);
        const out = t.run(state, "select", { k, randomPivot: random, seed });
        const frames = out.frames as Frame[];
        const ref = reference(t, input, k, random, seed);
        const where = `k=${k}${random ? " random" : ""} on ${text}`;
        const last = frames.at(-1)!.array as number[];
        t.equal(ref.value, sorted[k - 1], `reference finds the k-th smallest (${where})`);
        t.check(last[k - 1] === sorted[k - 1] && frames.at(-1)!.roles?.found?.join() === String(k - 1), `the found value is the k-th smallest (${where})`);
        t.check(last.slice(0, k - 1).every((v) => v <= last[k - 1]) && last.slice(k).every((v) => v >= last[k - 1]), `the final array is partitioned around the answer (${where})`);
        t.equal(ascending(last), sorted, `the final array is a permutation of the input (${where})`);
        t.equal(frames.filter((f) => f.roles?.compare).length, ref.cmp, `compare frames = independent comparisons (${where})`);
        t.equal(frames.filter((f) => f.roles?.swap).length, ref.sw, `swap frames = independent swaps (${where})`);
        t.check(num(/= (\d+)/, out.result) === sorted[k - 1] && num(/(\d+) partitions?/, out.result) === ref.parts && num(/(\d+) comparisons?/, out.result) === ref.cmp, `result line (${where}): ${out.result}`);
        let prev = input as (number | string | null)[];
        for (const f of frames) {
          const now = f.array!;
          const diff = now.map((v, i) => (v !== prev[i] ? i : -1)).filter((i) => i >= 0);
          t.check(diff.length === 0 || (diff.length === 2 && diff.every((i) => f.roles?.swap?.includes(i))), `only the marked pair changes (${where})`);
          prev = now;
        }
      }
    }
    t.check(Boolean(t.run(state, "select", { k: input.length + 1 }, true).error) || input.length === 16, `k > n is refused (${text})`);
  }
  t.check(t.run(t.init("5, 10, 15, 20, 25"), "select", { k: 1 }).result === "1st smallest = 5 (5 partitions, 10 comparisons)", "sorted input, k = 1: the worst case");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("next-side", d, 40)) {
      const { array, k } = q.data as { array: number[]; k: number };
      const pos = array.filter((v) => v < array[array.length - 1]).length;
      t.equal(q.answer, k - 1 < pos ? 0 : k - 1 > pos ? 1 : 2, `next-side answer for ${array} k=${k}`);
    }
    for (const q of t.questions("partitions", d, 40)) {
      const { array, k } = q.data as { array: number[]; k: number };
      t.equal(q.answer, reference(t, array, k, false, 1).parts, `partitions answer for ${array} k=${k}`);
    }
    for (const q of t.questions("after-first", d, 40)) {
      const { array, k } = q.data as { array: number[]; k: number };
      t.equal((q.answer as string[])[0].split(", ").map(Number), reference(t, array, k, false, 1).firstAfter, `after-first answer for ${array}`);
    }
  }

  t.check(!t.run(t.init("24"), "select", { k: 1 }).frames.some((f) => f.note.includes("Every other value")), "a range of one value has no other values");
}
