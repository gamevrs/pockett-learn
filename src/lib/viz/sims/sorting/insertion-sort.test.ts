import type { VizTestKit } from "../../testkit.ts";

/**
 * Insertion sort: sorted output that is a permutation of the input, comparisons and shifts against an independent
 * counter, shifts = inversions, only marked cells (or the gap) change, stability through the tags row, and every
 * practice answer recomputed here.
 */

type Frame = { array?: (number | string | null)[]; roles?: Record<string, number[]>; grid?: (number | string)[][] };

const ascending = (a: number[]) => a.slice().sort((x, y) => x - y);
const inversions = (a: number[]) => {
  let n = 0;
  for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) if (a[i] > a[j]) n++;
  return n;
};
function letters(values: number[]): string[] {
  const counts: Record<number, number> = {};
  values.forEach((v) => (counts[v] = (counts[v] ?? 0) + 1));
  const used: Record<number, number> = {};
  return values.map((v) => (counts[v] > 1 ? v + "abcdefghijklmnop"[(used[v] = (used[v] ?? -1) + 1)] : String(v)));
}

/** Independent: insert by walking the new value left with neighbour swaps; one comparison per look. */
function reference(input: number[]) {
  const a = input.slice();
  let cmp = 0;
  let moves = 0;
  const steps: number[][] = [];
  for (let i = 1; i < a.length; i++) {
    for (let k = i; k > 0; k--) {
      cmp++;
      if (a[k - 1] <= a[k]) break;
      const t = a[k];
      a[k] = a[k - 1];
      a[k - 1] = t;
      moves++;
    }
    steps.push(a.slice());
  }
  return { a, cmp, moves, steps };
}

const num = (re: RegExp, s: string | undefined) => Number(re.exec(s ?? "")?.[1] ?? NaN);

export default function test(t: VizTestKit) {
  const texts: string[] = [];
  for (const seed of t.seeds(150)) texts.push(t.sim.input.random(t.rng(seed)));
  for (const seed of t.seeds(60)) {
    const r = t.rng(500 + seed);
    texts.push(Array.from({ length: r.int(2, 12) }, () => r.int(1, 6)).join(", "));
  }
  for (const text of texts) {
    const state = t.init(text) as { values: number[] };
    const input = state.values;
    const out = t.run(state, "sort");
    const frames = out.frames as Frame[];
    const ref = reference(input);
    t.equal(frames.at(-1)!.array, ascending(input), `sort of ${text} ends sorted and is a permutation of the input`);
    t.equal((out.state as { values: number[] }).values, ascending(input), "the state after sorting is sorted");
    t.equal(frames.filter((f) => f.roles?.compare).length, ref.cmp, `compare frames of ${text} = independent comparisons`);
    t.equal(frames.filter((f) => f.roles?.swap && f.array!.includes(null)).length, ref.moves, `shift frames of ${text} = independent moves`);
    t.equal(ref.moves, inversions(input), "shifts = inversions");
    t.check(num(/(\d+) comparisons?/, out.result) === ref.cmp && num(/(\d+) shifts?/, out.result) === ref.moves, `result line of ${text}: ${out.result}`);
    let prev = input as (number | string | null)[];
    for (const f of frames) {
      const now = f.array!;
      t.check(now.filter((v) => v === null).length <= 1, `at most one gap at a time (${text})`);
      const diff = now.map((v, i) => (v !== prev[i] ? i : -1)).filter((i) => i >= 0);
      t.check(diff.every((i) => now[i] === null || f.roles?.swap?.includes(i)), `only the marked cell and the gap change (${text})`);
      // the multiset of values plus the lifted key never changes
      const vals = now.filter((v): v is number => v !== null);
      t.check(vals.length >= input.length - 1, "no value is lost");
      prev = now;
    }
    if (new Set(input).size < input.length) {
      const expected = input.map((v, i) => ({ v, tag: letters(input)[i] })).sort((x, y) => x.v - y.v).map((x) => x.tag);
      t.equal(frames.at(-1)!.grid?.[0].slice(1), expected, `equal values keep their order (stable) on ${text}`);
    }
  }
  const best = t.run(t.init("1, 2, 3, 4, 5"), "sort");
  t.check(best.result === "4 comparisons, 0 shifts", `sorted input: n - 1 comparisons, no shifts (${best.result})`);
  const worst = t.run(t.init("5, 4, 3, 2, 1"), "sort");
  t.check(worst.result === "10 comparisons, 10 shifts", `reversed input (${worst.result})`);
  t.equal(t.run(t.init(""), "sort").frames.length, 1, "empty input: one frame");
  t.equal(t.run(t.init("7"), "sort").frames.at(-1)?.array, [7], "one value stays");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("after-step", d, 40)) {
      const { array, i } = q.data as { array: number[]; i: number };
      t.equal((q.answer as string[])[0].split(", ").map(Number), reference(array).steps[i - 1], `after-step answer for ${array} i=${i}`);
    }
    for (const q of t.questions("shifts", d, 40)) t.equal(q.answer, inversions((q.data as { array: number[] }).array), "shifts answer = inversions");
    for (const q of t.questions("comparisons", d, 40)) t.equal(q.answer, reference((q.data as { array: number[] }).array).cmp, "comparisons answer");
  }

  t.check(!t.sim.view(t.init("1, 2, 3")).note?.includes("not sorted"), "the opening note doesn't call a sorted list unsorted");
}
