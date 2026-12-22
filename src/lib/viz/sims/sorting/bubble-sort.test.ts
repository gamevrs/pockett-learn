import type { VizTestKit } from "../../testkit.ts";

/** Bubble sort: sorted output, a permutation of the input, swaps = inversions, and practice answers recomputed here. */

const inversions = (a: number[]) => {
  let n = 0;
  for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) if (a[i] > a[j]) n++;
  return n;
};
const ascending = (a: number[]) => a.slice().sort((x, y) => x - y);

/** An independent bubble sort: the array after each pass. */
function passes(input: number[], earlyExit: boolean): number[][] {
  const a = input.slice();
  const out: number[][] = [];
  for (let end = a.length - 1; end > 0; end--) {
    let changed = false;
    for (let i = 0; i < end; i++) {
      if (a[i] > a[i + 1]) {
        const t = a[i];
        a[i] = a[i + 1];
        a[i + 1] = t;
        changed = true;
      }
    }
    out.push(a.slice());
    if (earlyExit && !changed) break;
  }
  return out;
}

export default function test(t: VizTestKit) {
  for (const seed of t.seeds(150)) {
    const text = t.sim.input.random(t.rng(seed));
    const state = t.init(text) as { values: number[] };
    const input = state.values;
    for (const earlyExit of [true, false]) {
      const out = t.run(state, "sort", { earlyExit });
      const last = out.frames[out.frames.length - 1].array as number[];
      t.equal(last, ascending(input), `sort of ${text} (early exit ${earlyExit}) ends sorted and is a permutation of the input`);
      t.equal((out.state as { values: number[] }).values, ascending(input), "the state after sorting is sorted");
      const swapFrames = out.frames.filter((f) => f.roles?.swap);
      t.equal(swapFrames.length, inversions(input), `swap frames of ${text} = inversions`);
      // every swap exchanges two neighbours and nothing else
      let prev = input;
      for (const f of out.frames) {
        const now = f.array as number[];
        const diff = now.map((v, i) => (v !== prev[i] ? i : -1)).filter((i) => i >= 0);
        t.check(diff.length === 0 || (diff.length === 2 && diff[1] === diff[0] + 1 && f.roles?.swap?.join() === diff.join()), `only marked neighbour swaps change ${text}`);
        prev = now;
      }
      const expectedPasses = passes(input, earlyExit).length;
      t.check(out.result === `${expectedPasses} passes, ${inversions(input)} swaps`, `result line of ${text}: ${out.result}`);
    }
  }
  // the best case: one quiet pass with early exit
  const sorted = t.run(t.init("1, 2, 3, 4, 5"), "sort", { earlyExit: true });
  t.check(sorted.result === "1 passes, 0 swaps", `sorted input stops after one pass (${sorted.result})`);

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("after-pass", d, 40)) {
      const { array, k } = q.data as { array: number[]; k: number };
      t.equal((q.answer as string[])[0].split(", ").map(Number), passes(array, false)[k - 1], `after-pass answer for ${array} k=${k}`);
    }
    for (const q of t.questions("swaps", d, 40)) t.equal(q.answer, inversions((q.data as { array: number[] }).array), "swaps answer = inversions");
    for (const q of t.questions("passes", d, 40)) {
      const n = passes((q.data as { array: number[] }).array, true).length;
      t.equal(q.options?.[q.answer as number], String(n), `passes answer for ${(q.data as { array: number[] }).array}`);
    }
  }

  t.check(!t.sim.view(t.init("1, 2, 3")).note?.includes("not sorted"), "the opening note doesn't call a sorted list unsorted");
}
