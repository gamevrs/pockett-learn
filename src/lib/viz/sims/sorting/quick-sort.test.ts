import type { VizTestKit } from "../../testkit.ts";

/**
 * Quick sort: sorted output that is a permutation of the input for both schemes, with and without a random pivot;
 * comparisons and swaps against independent Lomuto and Hoare implementations (same seeded rng); only the marked pair
 * changes; pivots marked final really are in their sorted place; the tags row follows the real swaps; and every
 * practice answer recomputed here.
 */

type Frame = { array?: (number | string | null)[]; roles?: Record<string, number[]>; grid?: (number | string)[][]; line?: number; range?: [number, number]; stacks?: { items: (number | string)[] }[] };

const ascending = (a: number[]) => a.slice().sort((x, y) => x - y);
function letters(values: number[]): string[] {
  const counts: Record<number, number> = {};
  values.forEach((v) => (counts[v] = (counts[v] ?? 0) + 1));
  const used: Record<number, number> = {};
  return values.map((v) => (counts[v] > 1 ? v + "abcdefghijklmnop"[(used[v] = (used[v] ?? -1) + 1)] : String(v)));
}

/** Independent quick sort on { v, tag } items with an explicit stack of ranges (left side first). */
function reference(t: VizTestKit, input: number[], scheme: "lomuto" | "hoare", random: boolean, seed: number) {
  const it = input.map((v, i) => ({ v, tag: letters(input)[i] }));
  const r = t.rng(seed);
  let cmp = 0;
  let sw = 0;
  let first = null as { after: number[]; split: number; swaps: number } | null;
  const exch = (x: number, y: number) => {
    if (x === y) return;
    const tmp = it[x];
    it[x] = it[y];
    it[y] = tmp;
    sw++;
  };
  const todo: [number, number][] = [[0, input.length - 1]];
  while (todo.length) {
    const [lo, hi] = todo.pop()!;
    if (hi - lo < 1) continue;
    const s0 = sw;
    let left: [number, number];
    let right: [number, number];
    if (scheme === "lomuto") {
      if (random) exch(r.int(lo, hi), hi);
      const pv = it[hi].v;
      let store = lo;
      for (let k = lo; k < hi; k++) {
        cmp++;
        if (it[k].v < pv) exch(store++, k);
      }
      exch(store, hi);
      left = [lo, store - 1];
      right = [store + 1, hi];
      if (!first) first = { after: it.map((x) => x.v), split: store, swaps: sw - s0 };
    } else {
      if (random) exch(r.int(lo, hi), lo);
      const pv = it[lo].v;
      let i = lo;
      let j = hi;
      for (;;) {
        cmp++;
        while (it[i].v < pv) {
          i++;
          cmp++;
        }
        cmp++;
        while (it[j].v > pv) {
          j--;
          cmp++;
        }
        if (i >= j) break;
        exch(i, j);
        i++;
        j--;
      }
      left = [lo, j];
      right = [j + 1, hi];
      if (!first) first = { after: it.map((x) => x.v), split: j, swaps: sw - s0 };
    }
    todo.push(right, left); // left is popped first, like the recursion
  }
  return { values: it.map((x) => x.v), tags: it.map((x) => x.tag), cmp, sw, first };
}

const num = (re: RegExp, s: string | undefined) => Number(re.exec(s ?? "")?.[1] ?? NaN);

export default function test(t: VizTestKit) {
  const texts: string[] = [];
  for (const seed of t.seeds(120)) texts.push(t.sim.input.random(t.rng(seed)));
  for (const seed of t.seeds(50)) {
    const r = t.rng(500 + seed);
    texts.push(Array.from({ length: r.int(2, 16) }, () => r.int(1, 5)).join(", "));
  }
  texts.push("1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16", "16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1", "5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5");
  let k = 0;
  for (const text of texts) {
    const state = t.init(text) as { values: number[] };
    const input = state.values;
    const sorted = ascending(input);
    for (const scheme of ["lomuto", "hoare"] as const) {
      for (const random of [false, true]) {
        const seed = 1 + (k++ % 997);
        const out = t.run(state, "sort", { scheme, randomPivot: random, seed });
        const frames = out.frames as Frame[];
        const ref = reference(t, input, scheme, random, seed);
        const where = `${scheme}${random ? " random" : ""} on ${text}`;
        t.equal(frames.at(-1)!.array, sorted, `${where} ends sorted and is a permutation of the input`);
        t.equal(ref.values, sorted, `the reference sorts ${where}`);
        t.equal(frames.filter((f) => f.roles?.compare).length, ref.cmp, `compare frames = independent comparisons (${where})`);
        t.equal(frames.filter((f) => f.roles?.swap).length, ref.sw, `swap frames = independent swaps (${where})`);
        t.check(num(/(\d+) comparisons?/, out.result) === ref.cmp && num(/(\d+) swaps?/, out.result) === ref.sw, `result line (${where}): ${out.result}`);
        t.check(frames.length < 600, `frame count stays reasonable (${where}: ${frames.length})`);
        let prev = input as (number | string | null)[];
        for (const f of frames) {
          const now = f.array!;
          const diff = now.map((v, i) => (v !== prev[i] ? i : -1)).filter((i) => i >= 0);
          t.check(diff.length === 0 || (diff.length === 2 && diff.every((i) => f.roles?.swap?.includes(i))), `only the marked pair changes (${where})`);
          for (const i of f.roles?.sorted ?? []) t.check(now[i] === sorted[i], `a value marked final is in its sorted place (${where})`);
          if (f.line === 1 && f.range) t.check(f.stacks?.[0].items.at(-1) === `quicksort ${f.range[0]}..${f.range[1]}`, `the top call is the shaded range (${where})`);
          prev = now;
        }
        if (new Set(input).size < input.length) t.equal(frames.at(-1)!.grid?.[0].slice(1), ref.tags, `tags row follows the real swaps (${where})`);
      }
    }
  }
  // Lomuto on sorted input with a fixed pivot: n(n-1)/2 comparisons, the worst case
  t.check(t.run(t.init("1, 2, 3, 4, 5, 6"), "sort", { scheme: "lomuto" }).result === "15 comparisons, 0 swaps", "sorted input is Lomuto's worst case");
  t.equal(t.run(t.init(""), "sort").frames.length, 1, "empty input: one frame");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("first-partition", d, 40)) {
      const { array, scheme } = q.data as { array: number[]; scheme: "lomuto" | "hoare" };
      t.equal((q.answer as string[])[0].split(", ").map(Number), reference(t, array, scheme, false, 1).first!.after, `first-partition answer for ${array} (${scheme})`);
    }
    for (const q of t.questions("pivot-index", d, 40)) {
      const array = (q.data as { array: number[] }).array;
      t.equal(q.answer, array.filter((v) => v < array[array.length - 1]).length, `pivot-index answer for ${array}`);
    }
    for (const q of t.questions("partition-swaps", d, 40)) {
      const array = (q.data as { array: number[] }).array;
      t.equal(q.answer, reference(t, array, "lomuto", false, 1).first!.swaps, `partition-swaps answer for ${array}`);
    }
  }

  t.check(!t.sim.view(t.init("1, 2, 3")).note?.includes("not sorted"), "the opening note doesn't call a sorted list unsorted");
}
