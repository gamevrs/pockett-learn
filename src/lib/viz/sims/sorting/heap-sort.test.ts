import type { VizTestKit } from "../../testkit.ts";

/**
 * Heap sort: sorted output that is a permutation of the input, comparisons and swaps against an independent
 * recursive heap sort, a valid max-heap after the build phase, a tree that always mirrors the heap part of the array,
 * only marked pairs change, the tags row follows the real swaps, and every practice answer recomputed here.
 */

type Frame = {
  array?: (number | string | null)[];
  roles?: Record<string, number[]>;
  grid?: (number | string)[][];
  line?: number;
  tree?: { nodes?: { id: string; label: string; parent?: string }[] };
};

const ascending = (a: number[]) => a.slice().sort((x, y) => x - y);
function letters(values: number[]): string[] {
  const counts: Record<number, number> = {};
  values.forEach((v) => (counts[v] = (counts[v] ?? 0) + 1));
  const used: Record<number, number> = {};
  return values.map((v) => (counts[v] > 1 ? v + "abcdefghijklmnop"[(used[v] = (used[v] ?? -1) + 1)] : String(v)));
}
const isMaxHeap = (a: number[], size: number) => a.slice(0, size).every((v, i) => i === 0 || a[(i - 1) >> 1] >= v);

/** Independent recursive heap sort on { v, tag } items. */
function reference(input: number[]) {
  const it = input.map((v, i) => ({ v, tag: letters(input)[i] }));
  const c = { cmp: 0, sw: 0 };
  const exch = (x: number, y: number) => {
    const tmp = it[x];
    it[x] = it[y];
    it[y] = tmp;
    c.sw++;
  };
  const heapify = (i: number, size: number) => {
    const l = 2 * i + 1;
    const r = l + 1;
    if (l >= size) return;
    let big = l;
    if (r < size) {
      c.cmp++;
      big = it[r].v > it[l].v ? r : l;
    }
    c.cmp++;
    if (it[big].v > it[i].v) {
      exch(i, big);
      heapify(big, size);
    }
  };
  const n = input.length;
  for (let i = (n >> 1) - 1; i >= 0; i--) heapify(i, n);
  const built = it.map((x) => x.v);
  const buildSwaps = c.sw;
  const extracts: number[][] = [];
  for (let size = n - 1; size > 0; size--) {
    exch(0, size);
    heapify(0, size);
    extracts.push(it.map((x) => x.v));
  }
  return { values: it.map((x) => x.v), tags: it.map((x) => x.tag), ...c, built, buildSwaps, extracts };
}

const num = (re: RegExp, s: string | undefined) => Number(re.exec(s ?? "")?.[1] ?? NaN);

export default function test(t: VizTestKit) {
  const texts: string[] = [];
  for (const seed of t.seeds(150)) texts.push(t.sim.input.random(t.rng(seed)));
  for (const seed of t.seeds(60)) {
    const r = t.rng(500 + seed);
    texts.push(Array.from({ length: r.int(2, 15) }, () => r.int(1, 6)).join(", "));
  }
  texts.push("1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15");
  for (const text of texts) {
    const state = t.init(text) as { values: number[] };
    const input = state.values;
    const out = t.run(state, "sort");
    const frames = out.frames as Frame[];
    const ref = reference(input);
    const dup = new Set(input).size < input.length;
    t.equal(frames.at(-1)!.array, ascending(input), `sort of ${text} ends sorted and is a permutation of the input`);
    t.equal(frames.filter((f) => f.roles?.compare).length, ref.cmp, `compare frames of ${text} = independent comparisons`);
    t.equal(frames.filter((f) => f.roles?.swap).length, ref.sw, `swap frames of ${text} = independent swaps`);
    t.check(num(/(\d+) comparisons?/, out.result) === ref.cmp && num(/(\d+) swaps?/, out.result) === ref.sw, `result line of ${text}: ${out.result}`);
    let prev = input as (number | string | null)[];
    let tree = frames[0].tree?.nodes ?? [];
    for (const f of frames) {
      const now = f.array as number[];
      const diff = now.map((v, i) => (v !== prev[i] ? i : -1)).filter((i) => i >= 0);
      t.check(diff.length === 0 || (diff.length === 2 && diff.every((i) => f.roles?.swap?.includes(i))), `only the marked pair changes (${text})`);
      if (f.tree?.nodes) tree = f.tree.nodes;
      // the tree is the heap part of the array: everything not marked final, laid out by index
      const size = now.length - (f.roles?.sorted?.length ?? 0);
      if (f !== frames.at(-1) && input.length > 1) {
        t.equal(tree.length, size, `tree size = heap size (${text})`);
        t.check(tree.every((nd, k) => nd.id === `h${k}` && (k === 0 ? nd.parent === undefined : nd.parent === `h${(k - 1) >> 1}`)), `tree shape follows the indexes (${text})`);
        if (!dup) t.check(tree.every((nd, k) => nd.label === String(now[k])), `tree labels = heap values (${text})`);
        t.check((f.roles?.sorted ?? []).every((i) => now[i] === ascending(input)[i]), `final bars hold their sorted values (${text})`);
      }
      if (f.line === 2) {
        t.check(isMaxHeap(now, now.length), `a valid max-heap after the build phase (${text})`);
        t.equal(now, ref.built, `build phase matches the reference (${text})`);
      }
      prev = now;
    }
    if (dup) t.equal(frames.at(-1)!.grid?.[0].slice(1), ref.tags, `tags row follows the real swaps on ${text}`);
  }
  t.check(t.run(t.init("90, 75, 62, 50, 41, 33, 20"), "sort").frames.some((f) => f.line === 2), "reverse order is already a heap");
  t.equal(reference([90, 75, 62, 50, 41, 33, 20]).buildSwaps, 0, "reverse order: no swaps to build");
  t.equal(t.run(t.init(""), "sort").frames.length, 1, "empty input: one frame");
  t.equal(t.run(t.init("4"), "sort").frames.at(-1)?.array, [4], "one value stays");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("after-build", d, 40)) {
      const array = (q.data as { array: number[] }).array;
      const ans = (q.answer as string[])[0].split(", ").map(Number);
      t.equal(ans, reference(array).built, `after-build answer for ${array}`);
      t.check(isMaxHeap(ans, ans.length), "after-build answer is a max-heap");
    }
    for (const q of t.questions("build-swaps", d, 40)) t.equal(q.answer, reference((q.data as { array: number[] }).array).buildSwaps, "build-swaps answer");
    for (const q of t.questions("after-extract", d, 40)) {
      const { array, m } = q.data as { array: number[]; m: number };
      t.equal((q.answer as string[])[0].split(", ").map(Number), reference(array).extracts[m - 1], `after-extract answer for ${array} m=${m}`);
    }
  }
}
