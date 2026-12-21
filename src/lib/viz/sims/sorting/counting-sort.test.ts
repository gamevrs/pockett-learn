import type { VizTestKit } from "../../testkit.ts";

/**
 * Counting sort: sorted output that is a permutation of the input, the count, next and out rows against an
 * independent tally, no comparisons (each value is looked at twice), the array only changes when out is copied back,
 * equal keys keep their order (stable), and every practice answer recomputed here.
 */

type Frame = { array?: (number | string | null)[]; roles?: Record<string, number[]>; grid?: (number | string)[][]; line?: number };

const ascending = (a: number[]) => a.slice().sort((x, y) => x - y);
function letters(values: number[]): string[] {
  const counts: Record<number, number> = {};
  values.forEach((v) => (counts[v] = (counts[v] ?? 0) + 1));
  const used: Record<number, number> = {};
  return values.map((v) => (counts[v] > 1 ? v + "abcdefghijklmnop"[(used[v] = (used[v] ?? -1) + 1)] : String(v)));
}

/** Independent tally with a Map, and first positions by counting smaller values directly. */
function reference(input: number[]) {
  const max = Math.max(0, ...input);
  const tally = new Map<number, number>();
  for (const x of input) tally.set(x, (tally.get(x) ?? 0) + 1);
  const count = Array.from({ length: max + 1 }, (_, v) => tally.get(v) ?? 0);
  const first = count.map((_, v) => input.filter((x) => x < v).length);
  const landing = input.map((x, i) => first[x] + input.slice(0, i).filter((y) => y === x).length);
  const tags = letters(input);
  const outTags = input.map((v, i) => ({ v, tag: tags[i] })).sort((a, b) => a.v - b.v).map((p) => p.tag);
  return { max, count, first, landing, outTags };
}

const row = (f: Frame, name: string) => f.grid?.find((r) => r[0] === name)?.slice(1);

export default function test(t: VizTestKit) {
  const texts: string[] = [];
  for (const seed of t.seeds(150)) texts.push(t.sim.input.random(t.rng(seed)));
  texts.push("0", "0, 0, 0", "9, 9, 0", "5, 4, 3, 2, 1, 0, 9, 8, 7, 6, 5, 4");
  for (const text of texts) {
    const state = t.init(text) as { values: number[] };
    const input = state.values;
    const out = t.run(state, "sort");
    const frames = out.frames as Frame[];
    const ref = reference(input);
    const last = frames.at(-1)!;
    t.equal(last.array, ascending(input), `sort of ${text} ends sorted and is a permutation of the input`);
    t.equal(frames.filter((f) => f.roles?.compare).length, 2 * input.length, `each value is looked at twice, never compared (${text})`);
    t.check(out.result === `keys 0..${ref.max}: ${input.length} value${input.length === 1 ? "" : "s"} placed, 0 comparisons`, `result line of ${text}: ${out.result}`);
    t.equal(row(last, "count"), ref.count.map(String), `count row (${text})`);
    t.equal(row(last, "next"), ref.count.map((c, v) => String(ref.first[v] + c)), `next ends one past each key's last slot (${text})`);
    const afterPrefix = frames.filter((f) => f.line === 3 || f.line === 4).at(-1)!;
    t.equal(row(afterPrefix, "next"), ref.first.map(String), `prefix sums = first positions (${text})`);
    const dup = new Set(input).size < input.length;
    t.equal(row(last, "out"), dup ? ref.outTags : ascending(input).map(String), `out row: equal keys keep their order (${text})`);
    // the out row fills one slot per placement, at the independent landing index
    let placed = 0;
    for (const f of frames) {
      if (f.line !== 6) continue;
      const i = f.roles!.compare[0];
      const o = row(f, "out")!;
      t.check(o[ref.landing[i]] === (dup ? letters(input)[i] : String(input[i])) && o.filter((x) => x !== "").length === ++placed, `placement of index ${i} (${text})`);
    }
    let prev = input as (number | string | null)[];
    for (const f of frames) {
      const diff = f.array!.map((v, i) => (v !== prev[i] ? i : -1)).filter((i) => i >= 0);
      t.check(diff.length === 0 || (f.line === 8 && diff.every((i) => f.roles?.swap?.includes(i))), `the array changes only when out is copied back (${text})`);
      prev = f.array!;
    }
  }
  t.equal(t.run(t.init(""), "sort").frames.length, 1, "empty input: one frame");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("counts", d, 40)) {
      const array = (q.data as { array: number[] }).array;
      t.equal((q.answer as string[])[0].split(", ").map(Number), reference(array).count, `counts answer for ${array}`);
    }
    for (const q of t.questions("starts", d, 40)) {
      const array = (q.data as { array: number[] }).array;
      t.equal((q.answer as string[])[0].split(", ").map(Number), reference(array).first, `starts answer for ${array}`);
    }
    for (const q of t.questions("landing", d, 40)) {
      const { array, i } = q.data as { array: number[]; i: number };
      t.equal(q.answer, reference(array).landing[i], `landing answer for ${array} i=${i}`);
      t.check(array.filter((v) => v === array[i]).length > 1, "landing asks about a repeated key");
    }
  }
}
