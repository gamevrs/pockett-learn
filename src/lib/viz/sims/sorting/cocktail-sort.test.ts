import type { VizTestKit } from "../../testkit.ts";

/**
 * Cocktail sort: sorted output that is a permutation of the input, comparisons and swaps against an independent
 * shaker sort, swaps = inversions, only marked neighbour pairs change, stability through the tags row, and every
 * practice answer recomputed here.
 */

type Frame = { array?: (number | string | null)[]; roles?: Record<string, number[]>; grid?: (number | string)[][] };

const ascending = (a: number[]) => a.slice().sort((x, y) => x - y);
const inversions = (a: number[]) => {
  let n = 0;
  for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) if (a[i] > a[j]) n++;
  return n;
};

/** Letters for repeated values, written independently of the sim. */
function letters(values: number[]): string[] {
  const counts: Record<number, number> = {};
  values.forEach((v) => (counts[v] = (counts[v] ?? 0) + 1));
  const used: Record<number, number> = {};
  return values.map((v) => (counts[v] > 1 ? v + "abcdefghijklmnop"[(used[v] = (used[v] ?? -1) + 1)] : String(v)));
}

/** An independent shaker sort with a direction flag: snapshots and right edges after each sweep, and the counters. */
function shaker(input: number[]) {
  const a = input.slice();
  let left = 0;
  let right = a.length - 1;
  let cmp = 0;
  let sw = 0;
  let dir = 1;
  const snaps: number[][] = [];
  const rights: number[] = [];
  while (left < right) {
    let lastSwap = dir === 1 ? left : right;
    if (dir === 1) {
      for (let k = left; k + 1 <= right; k++) {
        cmp++;
        if (a[k] > a[k + 1]) {
          const t = a[k];
          a[k] = a[k + 1];
          a[k + 1] = t;
          sw++;
          lastSwap = k;
        }
      }
      right = lastSwap;
    } else {
      for (let k = right; k - 1 >= left; k--) {
        cmp++;
        if (a[k - 1] > a[k]) {
          const t = a[k];
          a[k] = a[k - 1];
          a[k - 1] = t;
          sw++;
          lastSwap = k;
        }
      }
      left = lastSwap;
    }
    snaps.push(a.slice());
    rights.push(right);
    dir = -dir;
  }
  return { a, cmp, sw, snaps, rights };
}

const num = (re: RegExp, s: string | undefined) => Number(re.exec(s ?? "")?.[1] ?? NaN);

export default function test(t: VizTestKit) {
  const texts: string[] = [];
  for (const seed of t.seeds(150)) texts.push(t.sim.input.random(t.rng(seed)));
  // duplicates on purpose, for stability
  for (const seed of t.seeds(60)) {
    const r = t.rng(500 + seed);
    texts.push(Array.from({ length: r.int(2, 12) }, () => r.int(1, 6)).join(", "));
  }
  for (const text of texts) {
    const state = t.init(text) as { values: number[] };
    const input = state.values;
    const out = t.run(state, "sort");
    const frames = out.frames as Frame[];
    const ref = shaker(input);
    t.equal(frames.at(-1)!.array, ascending(input), `sort of ${text} ends sorted and is a permutation of the input`);
    t.equal((out.state as { values: number[] }).values, ascending(input), "the state after sorting is sorted");
    t.equal(frames.filter((f) => f.roles?.compare).length, ref.cmp, `compare frames of ${text} = independent comparisons`);
    t.equal(frames.filter((f) => f.roles?.swap).length, ref.sw, `swap frames of ${text} = independent swaps`);
    t.equal(ref.sw, inversions(input), "swaps = inversions");
    t.check(num(/(\d+) sweeps?/, out.result) === ref.snaps.length && num(/(\d+) comparisons?/, out.result) === ref.cmp && num(/(\d+) swaps?/, out.result) === ref.sw, `result line of ${text}: ${out.result}`);
    let prev = input as (number | string | null)[];
    for (const f of frames) {
      const now = f.array!;
      const diff = now.map((v, i) => (v !== prev[i] ? i : -1)).filter((i) => i >= 0);
      t.check(diff.length === 0 || (diff.length === 2 && diff[1] === diff[0] + 1 && f.roles?.swap?.join() === diff.join()), `only the marked neighbour pair changes (${text})`);
      prev = now;
    }
    if (new Set(input).size < input.length) {
      const expected = input.map((v, i) => ({ v, tag: letters(input)[i] })).sort((x, y) => x.v - y.v).map((x) => x.tag);
      t.equal(frames.at(-1)!.grid?.[0].slice(1), expected, `equal values keep their order (stable) on ${text}`);
    }
  }
  // fixed cases
  const best = t.run(t.init("1, 2, 3, 4, 5"), "sort");
  t.check(best.result === "1 sweep, 4 comparisons, 0 swaps", `sorted input: one quiet sweep (${best.result})`);
  const worst = t.run(t.init("5, 4, 3, 2, 1"), "sort");
  t.check(worst.result === "4 sweeps, 10 comparisons, 10 swaps", `reversed input (${worst.result})`);
  t.equal(t.run(t.init(""), "sort").frames.length, 1, "empty input: one frame");
  t.equal(t.run(t.init("7"), "sort").frames.at(-1)?.array, [7], "one value stays");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("after-sweep", d, 40)) {
      const { array, k } = q.data as { array: number[]; k: number };
      t.equal((q.answer as string[])[0].split(", ").map(Number), shaker(array).snaps[k - 1], `after-sweep answer for ${array} k=${k}`);
    }
    for (const q of t.questions("swaps", d, 40)) t.equal(q.answer, inversions((q.data as { array: number[] }).array), "swaps answer = inversions");
    for (const q of t.questions("new-hi", d, 40)) t.equal(q.answer, shaker((q.data as { array: number[] }).array).rights[0], "new-hi answer");
    for (const q of t.questions("comparisons", d, 40)) t.equal(q.answer, shaker((q.data as { array: number[] }).array).cmp, "comparisons answer");
  }

  t.check(!t.sim.view(t.init("1, 2, 3")).note?.includes("not sorted"), "the opening note doesn't call a sorted list unsorted");
}
