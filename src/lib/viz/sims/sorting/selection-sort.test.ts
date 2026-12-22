import type { VizTestKit } from "../../testkit.ts";

/**
 * Selection sort: sorted output that is a permutation of the input, n(n-1)/2 comparisons, swaps against an
 * independent counter, only the marked pair changes, the tags row follows the real (unstable) swaps, and every
 * practice answer recomputed here.
 */

type Frame = { array?: (number | string | null)[]; roles?: Record<string, number[]>; grid?: (number | string)[][] };

const ascending = (a: number[]) => a.slice().sort((x, y) => x - y);
function letters(values: number[]): string[] {
  const counts: Record<number, number> = {};
  values.forEach((v) => (counts[v] = (counts[v] ?? 0) + 1));
  const used: Record<number, number> = {};
  return values.map((v) => (counts[v] > 1 ? v + "abcdefghijklmnop"[(used[v] = (used[v] ?? -1) + 1)] : String(v)));
}

/** Independent selection sort on { v, tag } items: picks the first minimum with indexOf over the rest. */
function reference(input: number[]) {
  const items = input.map((v, i) => ({ v, tag: letters(input)[i] }));
  let swaps = 0;
  const passes: number[][] = [];
  for (let i = 0; i + 1 < items.length; i++) {
    const rest = items.slice(i).map((x) => x.v);
    const m = i + rest.indexOf(Math.min(...rest));
    if (m !== i) {
      const t = items[i];
      items[i] = items[m];
      items[m] = t;
      swaps++;
    }
    passes.push(items.map((x) => x.v));
  }
  const n = input.length;
  return { values: items.map((x) => x.v), tags: items.map((x) => x.tag), swaps, cmp: n < 2 ? 0 : (n * (n - 1)) / 2, passes };
}

const num = (re: RegExp, s: string | undefined) => Number(re.exec(s ?? "")?.[1] ?? NaN);

export default function test(t: VizTestKit) {
  const texts: string[] = [];
  for (const seed of t.seeds(150)) texts.push(t.sim.input.random(t.rng(seed)));
  for (const seed of t.seeds(60)) {
    const r = t.rng(500 + seed);
    texts.push(Array.from({ length: r.int(2, 12) }, () => r.int(1, 6)).join(", "));
  }
  let unstableSeen = 0;
  for (const text of texts) {
    const state = t.init(text) as { values: number[] };
    const input = state.values;
    const out = t.run(state, "sort");
    const frames = out.frames as Frame[];
    const ref = reference(input);
    t.equal(frames.at(-1)!.array, ascending(input), `sort of ${text} ends sorted and is a permutation of the input`);
    t.equal((out.state as { values: number[] }).values, ascending(input), "the state after sorting is sorted");
    t.equal(frames.filter((f) => f.roles?.compare).length, ref.cmp, `compare frames of ${text} = n(n-1)/2`);
    t.equal(frames.filter((f) => f.roles?.swap).length, ref.swaps, `swap frames of ${text} = independent swaps`);
    t.check(num(/(\d+) comparisons?/, out.result) === ref.cmp && num(/(\d+) swaps?/, out.result) === ref.swaps, `result line of ${text}: ${out.result}`);
    let prev = input as (number | string | null)[];
    for (const f of frames) {
      const now = f.array!;
      const diff = now.map((v, i) => (v !== prev[i] ? i : -1)).filter((i) => i >= 0);
      t.check(diff.length === 0 || (diff.length === 2 && f.roles?.swap?.join() === diff.join()), `only the marked pair changes (${text})`);
      prev = now;
    }
    if (new Set(input).size < input.length) {
      const tagsNow = frames.at(-1)!.grid?.[0].slice(1);
      t.equal(tagsNow, ref.tags, `tags row follows the real swaps on ${text}`);
      const stable = input.map((v, i) => ({ v, tag: letters(input)[i] })).sort((x, y) => x.v - y.v).map((x) => x.tag);
      if (JSON.stringify(tagsNow) !== JSON.stringify(stable)) unstableSeen++;
    }
  }
  t.check(unstableSeen > 0, "some random inputs show equal values changing order");
  const fixed = t.run(t.init("5, 8, 5, 2, 9"), "sort");
  t.equal((fixed.frames.at(-1) as Frame).grid?.[0].slice(1), ["2", "5b", "5a", "8", "9"], "the preset shows 5a jumping past 5b");
  t.check(t.run(t.init("1, 2, 3, 4, 5"), "sort").result === "10 comparisons, 0 swaps", "sorted input: all comparisons, no swaps");
  t.equal(t.run(t.init(""), "sort").frames.length, 1, "empty input: one frame");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("after-pass", d, 40)) {
      const { array, k } = q.data as { array: number[]; k: number };
      t.equal((q.answer as string[])[0].split(", ").map(Number), reference(array).passes[k - 1], `after-pass answer for ${array} k=${k}`);
    }
    for (const q of t.questions("swaps", d, 40)) t.equal(q.answer, reference((q.data as { array: number[] }).array).swaps, "swaps answer");
    for (const q of t.questions("stability", d, 40)) {
      const array = (q.data as { array: number[] }).array;
      t.equal((q.answer as string[])[0].split(", "), reference(array).tags, `stability answer for ${array}`);
    }
  }

  t.check(!t.sim.view(t.init("1, 2, 3")).note?.includes("not sorted"), "the opening note doesn't call a sorted list unsorted");
}
