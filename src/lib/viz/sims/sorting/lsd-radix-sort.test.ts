import type { VizTestKit } from "../../testkit.ts";

/**
 * LSD radix sort: sorted output that is a permutation of the input, the array after each pass and the buckets against
 * an independent string-digit implementation, one deal per value per pass and no comparisons, only collected cells
 * change, buckets behave as queues, equal values keep their order (stable), and every practice answer recomputed here.
 */

type Frame = {
  array?: (number | string | null)[];
  roles?: Record<string, number[]>;
  grid?: (number | string)[][];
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

/** Independent: pad to the widest value and stable-sort by one character at a time, rightmost first. */
function reference(input: number[]) {
  const width = input.length ? String(Math.max(...input)).length : 0;
  const pad = (v: number) => String(v).padStart(width, "0");
  let items = input.map((v, i) => ({ v, tag: letters(input)[i] }));
  const after: number[][] = [];
  const buckets: number[][][] = [];
  for (let p = 1; p <= width; p++) {
    const ch = (v: number) => Number(pad(v)[width - p]);
    buckets.push(Array.from({ length: 10 }, (_, d) => items.filter((x) => ch(x.v) === d).map((x) => x.v)));
    items = items.slice().sort((x, y) => ch(x.v) - ch(y.v)); // Array.prototype.sort is stable
    after.push(items.map((x) => x.v));
  }
  return { width, after, buckets, tags: items.map((x) => x.tag) };
}

export default function test(t: VizTestKit) {
  const texts: string[] = [];
  for (const seed of t.seeds(150)) texts.push(t.sim.input.random(t.rng(seed)));
  for (const seed of t.seeds(40)) {
    const r = t.rng(500 + seed);
    texts.push(Array.from({ length: r.int(2, 12) }, () => r.pick([7, 70, 707, 77, 700, 0])).join(", "));
  }
  texts.push("0", "0, 0", "999, 0, 99, 9");
  for (const text of texts) {
    const state = t.init(text) as { values: number[] };
    const input = state.values;
    const out = t.run(state, "sort");
    const frames = out.frames as Frame[];
    const ref = reference(input);
    const n = input.length;
    t.equal(frames.at(-1)!.array, ascending(input), `sort of ${text} ends sorted and is a permutation of the input`);
    t.equal(frames.filter((f) => f.roles?.compare).length, ref.width * n, `one deal per value per pass (${text})`);
    t.check(out.result === `${ref.width} pass${ref.width === 1 ? "" : "es"}, ${ref.width * n} move${ref.width * n === 1 ? "" : "s"}, 0 comparisons`, `result line of ${text}: ${out.result}`);
    let prev = input as (number | string | null)[];
    let pass = 0;
    let lastStacks: Frame["stacks"] = [];
    for (const f of frames) {
      const now = f.array!;
      const diff = now.map((v, i) => (v !== prev[i] ? i : -1)).filter((i) => i >= 0);
      t.check(diff.every((i) => f.roles?.swap?.includes(i)), `only collected cells change (${text})`);
      if (f.line === 5) {
        // a collect frame empties exactly one bucket, front first, into the marked cells
        const gone = lastStacks!.filter((s) => !f.stacks!.some((x) => x.label === s.label));
        t.check(gone.length === 1 && (f.roles?.swap ?? []).map((i) => (new Set(input).size < n ? f.grid![0][i + 1] : String(now[i]))).join() === gone[0].items.map(String).join(), `a bucket empties front first into the marked cells (${text})`);
      }
      if (f.line === 4 || f.line === 2) lastStacks = f.stacks;
      if (f.line === 5 && f.stacks!.length === 0) {
        // the last collect of a pass: the buckets as dealt, and the array after the pass
        t.equal(now, ref.after[pass], `array after pass ${pass + 1} (${text})`);
        pass++;
      }
      if (f.line === 4 && frames[frames.indexOf(f) + 1]?.line !== 4) {
        const dealt = Array.from({ length: 10 }, (_, d) => (f.stacks!.find((s) => s.label === `Bucket ${d}`)?.items ?? []).map((x) => String(x).replace(/[a-p]$/, "")));
        t.equal(dealt, ref.buckets[pass].map((b) => b.map(String)), `buckets after dealing in pass ${pass + 1} (${text})`);
      }
      if (f.line === 5) lastStacks = f.stacks;
      prev = now;
    }
    t.equal(pass, ref.width, `one pass per digit (${text})`);
    if (new Set(input).size < n) t.equal(frames.at(-1)!.grid?.[0].slice(1), ref.tags, `equal values keep their order (stable) on ${text}`);
  }
  t.equal(t.run(t.init(""), "sort").frames.length, 1, "empty input: one frame");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("after-pass", d, 40)) {
      const { array, p } = q.data as { array: number[]; p: number };
      t.equal((q.answer as string[])[0].split(", ").map(Number), reference(array).after[p - 1], `after-pass answer for ${array} p=${p}`);
    }
    for (const q of t.questions("bucket-contents", d, 40)) {
      const { array, p, d: b } = q.data as { array: number[]; p: number; d: number };
      t.equal((q.answer as string[])[0].split(", ").map(Number), reference(array).buckets[p - 1][b], `bucket-contents answer for ${array} p=${p} bucket ${b}`);
    }
    for (const q of t.questions("tie-order", d, 40)) {
      const { array, x, y, pass } = q.data as { array: number[]; x: number; y: number; pass: number };
      const before = pass === 1 ? array : reference(array).after[pass - 2];
      const first = before.indexOf(x) < before.indexOf(y) ? x : y;
      t.equal(q.options?.[q.answer as number], String(first), `tie-order answer for ${array} (${x} vs ${y}, pass ${pass})`);
      t.check(String(x).padStart(3, "0")[3 - pass] === String(y).padStart(3, "0")[3 - pass], "the two values really share the digit");
    }
  }
}
