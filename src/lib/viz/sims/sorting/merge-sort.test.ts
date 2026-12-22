import type { VizTestKit } from "../../testkit.ts";

/**
 * Merge sort: sorted output that is a permutation of the input, comparisons, merges and depth against an independent
 * functional merge sort, only the copied-back range changes, the temp row and call stack tell the truth, equal values
 * keep their order (stable), and every practice answer recomputed here.
 */

type Frame = {
  array?: (number | string | null)[];
  roles?: Record<string, number[]>;
  grid?: (number | string)[][];
  range?: [number, number];
  line?: number;
  stacks?: { label: string; items: (number | string)[] }[];
};

const ascending = (a: number[]) => a.slice().sort((x, y) => x - y);
function letters(values: number[]): string[] {
  const counts: Record<number, number> = {};
  values.forEach((v) => (counts[v] = (counts[v] ?? 0) + 1));
  const used: Record<number, number> = {};
  return values.map((v) => (counts[v] > 1 ? v + "abcdefghijklmnop"[(used[v] = (used[v] ?? -1) + 1)] : String(v)));
}

/** Independent: a functional merge sort that returns new lists and records the whole array after each merge. */
function reference(input: number[]) {
  const whole = input.slice();
  let cmp = 0;
  let deepest = 0;
  const snaps: number[][] = [];
  const go = (from: number, xs: number[], depth: number): number[] => {
    deepest = Math.max(deepest, depth);
    if (xs.length <= 1) return xs;
    const cut = Math.ceil(xs.length / 2); // left half lo..mid with mid rounded down
    const l = go(from, xs.slice(0, cut), depth + 1);
    const r = go(from + cut, xs.slice(cut), depth + 1);
    const out: number[] = [];
    while (l.length && r.length) {
      cmp++;
      out.push(r[0] < l[0] ? r.shift()! : l.shift()!);
    }
    const merged = out.concat(l, r);
    merged.forEach((v, k) => (whole[from + k] = v));
    snaps.push(whole.slice());
    return merged;
  };
  go(0, input.slice(), 0);
  return { cmp, snaps, merges: snaps.length, deepest };
}

export default function test(t: VizTestKit) {
  const texts: string[] = [];
  for (const seed of t.seeds(150)) texts.push(t.sim.input.random(t.rng(seed)));
  for (const seed of t.seeds(60)) {
    const r = t.rng(500 + seed);
    texts.push(Array.from({ length: r.int(2, 16) }, () => r.int(1, 6)).join(", "));
  }
  for (const text of texts) {
    const state = t.init(text) as { values: number[] };
    const input = state.values;
    const out = t.run(state, "sort");
    const frames = out.frames as Frame[];
    const ref = reference(input);
    const dup = new Set(input).size < input.length;
    t.equal(frames.at(-1)!.array, ascending(input), `sort of ${text} ends sorted and is a permutation of the input`);
    t.equal((out.state as { values: number[] }).values, ascending(input), "the state after sorting is sorted");
    t.equal(frames.filter((f) => f.roles?.compare).length, ref.cmp, `compare frames of ${text} = independent comparisons`);
    t.check(out.result === `${ref.merges} merge${ref.merges === 1 ? "" : "s"}, ${ref.cmp} comparison${ref.cmp === 1 ? "" : "s"}, depth ${ref.deepest}`, `result line of ${text}: ${out.result} vs ${ref.merges}/${ref.cmp}/${ref.deepest}`);
    t.equal(ref.merges, Math.max(0, input.length - 1), "n - 1 merges");
    if (input.length) t.equal(ref.deepest, Math.ceil(Math.log2(input.length)), "depth = ceil(log2 n)");
    // the array changes only when a merged run is copied back, and then to the independent snapshot
    let prev = input as (number | string | null)[];
    let merge = 0;
    for (const f of frames) {
      const now = f.array!;
      const diff = now.map((v, i) => (v !== prev[i] ? i : -1)).filter((i) => i >= 0);
      t.check(diff.every((i) => f.roles?.swap?.includes(i)), `only the copied-back range changes (${text})`);
      if (f.line === 9) {
        t.equal(now, ref.snaps[merge], `array after merge ${merge + 1} of ${text}`);
        const [lo, hi] = f.range!;
        const temp = f.grid!.at(-1)!;
        t.equal(temp[0], "temp", "the last grid row is temp");
        if (!dup) t.equal(temp.slice(1), now.slice(lo, hi + 1).map(String), `temp row = the copied-back run (${text})`);
        merge++;
      }
      if (f.line === 3 || f.line === 2) {
        const [lo, hi] = f.range!;
        const top = f.stacks![0].items.at(-1);
        t.check(top === (lo === hi ? `sort ${lo}` : `sort ${lo}..${hi}`), `the top call is the shaded range (${text})`);
      }
      prev = now;
    }
    t.equal(merge, ref.merges, "one copy-back frame per merge");
    if (dup) {
      const expected = input.map((v, i) => ({ v, tag: letters(input)[i] })).sort((x, y) => x.v - y.v).map((x) => x.tag);
      t.equal(frames.at(-1)!.grid?.[0].slice(1), expected, `equal values keep their order (stable) on ${text}`);
    }
  }
  t.check(t.run(t.init("1, 2, 3, 4"), "sort").result === "3 merges, 4 comparisons, depth 2", "sorted input of 4: 1 + 1 + 2 comparisons");
  t.equal(t.run(t.init(""), "sort").frames.length, 1, "empty input: one frame");
  t.check(t.run(t.init("9"), "sort").result === "0 merges, 0 comparisons, depth 0", "one value: nothing to merge");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("merge-compares", d, 40)) {
      const { left, right } = q.data as { left: number[]; right: number[] };
      // independent count: everything except the run of the other list that is larger than the last value to run out
      const all = [...left, ...right].sort((x, y) => x - y);
      const leftover = left.at(-1)! > right.at(-1)! ? left.filter((v) => v > right.at(-1)!).length : right.filter((v) => v > left.at(-1)!).length;
      t.equal(q.answer, all.length - leftover, `merge-compares answer for ${left} | ${right}`);
    }
    for (const q of t.questions("after-merges", d, 40)) {
      const { array, m } = q.data as { array: number[]; m: number };
      t.equal((q.answer as string[])[0].split(", ").map(Number), reference(array).snaps[m - 1], `after-merges answer for ${array} m=${m}`);
    }
    for (const q of t.questions("depth", d, 40)) {
      const n = (q.data as { n: number }).n;
      t.equal(q.answer, Math.ceil(Math.log2(n)), `depth answer for n=${n}`);
    }
  }

  t.check(!t.sim.view(t.init("1, 2, 3")).note?.includes("not sorted"), "the opening note doesn't call a sorted list unsorted");
}
