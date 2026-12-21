import type { VizFrame } from "../../types.ts";
import type { VizTestKit } from "../../testkit.ts";

/**
 * 0/1 knapsack: every table cell equals a brute force over all subsets of the first i items, only the cell being worked
 * out changes between frames, the chosen items fit and add up to the best value, and every practice answer is
 * recomputed here by brute force.
 */

type Item = { w: number; v: number };

/** Brute force: the best value of any subset of the first `n` items with total weight at most `cap`. */
function brute(items: Item[], n: number, cap: number): number {
  let best = 0;
  for (let mask = 0; mask < 1 << n; mask++) {
    let w = 0;
    let v = 0;
    for (let k = 0; k < n; k++) if (mask & (1 << k)) {
      w += items[k].w;
      v += items[k].v;
    }
    if (w <= cap && v > best) best = v;
  }
  return best;
}

const diffCells = (g1: (number | string)[][], g2: (number | string)[][]) => {
  const out: string[] = [];
  g2.forEach((row, r) => row.forEach((v, c) => g1[r]?.[c] !== v && out.push(`${r},${c}`)));
  return out;
};

export default function test(t: VizTestKit) {
  const texts = [t.sim.input.default, ...t.sim.input.presets.map((p) => p.text), ...t.seeds(150).map((s) => t.sim.input.random(t.rng(s)))];
  for (const text of texts) {
    const state = t.init(text) as { capacity: number; items: Item[] };
    const { capacity, items } = state;
    const out = t.run(state, "knapsack");
    const best = brute(items, items.length, capacity);
    const m = /^best value (\d+), items (.+)$/.exec(out.result ?? "");
    t.check(m !== null, `result line for ${text}: ${out.result}`);
    if (m) {
      t.equal(Number(m[1]), best, `best value for ${text}`);
      const chosen = m[2] === "none" ? [] : m[2].split(" ").map(Number);
      t.check(new Set(chosen).size === chosen.length && chosen.every((i) => i >= 1 && i <= items.length), `chosen items are distinct item numbers (${m[2]})`);
      t.check(chosen.reduce((s, i) => s + items[i - 1].w, 0) <= capacity, `chosen items fit in ${capacity} (${text})`);
      t.equal(chosen.reduce((s, i) => s + items[i - 1].v, 0), best, `chosen items add up to the best value (${text})`);
    }
    const fills = out.frames.filter((f) => f.line === 5 || f.line === 6);
    t.equal(fills.length, items.length * (capacity + 1), `one fill frame per cell (${text})`);
    let prev = out.frames[0].grid!;
    for (const f of fills) {
      const g = f.grid!;
      const changed = diffCells(prev, g);
      const active = (f.cells ?? []).filter((c) => c.tone === "active" && c.c > 0);
      t.check(changed.length === 1 && active.length === 1 && changed[0] === `${active[0].r},${active[0].c}`, `only the active cell changes (${text})`);
      if (active.length === 1) {
        const [i, c] = [active[0].r - 1, active[0].c - 1];
        t.equal(g[i + 1][c + 1], brute(items, i, c), `best[${i}][${c}] for ${text}`);
        t.check((items[i - 1].w > c) === (f.line === 5), `the no-fit line is used exactly when item ${i} is too heavy for ${c}`);
      }
      prev = g;
    }
  }
  t.equal(t.run(t.init("7 | 1:1, 3:4, 4:5, 5:7"), "knapsack").result, "best value 9, items 2 3", "classic");
  t.equal(t.run(t.init("3 | 4:10, 5:12"), "knapsack").result, "best value 0, items none", "nothing fits");
  t.equal(t.run(t.init("10 | 6:30, 5:20, 5:20"), "knapsack").result, "best value 40, items 2 3", "best ratio first is not best");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("best", d, 40)) {
      const { capacity, items } = q.data as { capacity: number; items: Item[] };
      t.equal(q.answer, brute(items, items.length, capacity), `best question cap ${capacity}`);
    }
    for (const q of t.questions("cell", d, 40)) {
      const { items, i, c } = q.data as { items: Item[]; i: number; c: number };
      t.equal(q.answer, brute(items, i, c), `cell question at ${i},${c}`);
      t.equal((q.frame as VizFrame).grid![i + 1][c + 1], "?", "the asked cell shows ?");
    }
    for (const q of t.questions("take-or-skip", d, 40)) {
      const { items, i, c } = q.data as { items: Item[]; i: number; c: number };
      const { w, v } = items[i - 1];
      const want = w > c ? 2 : v + brute(items, i - 1, c - w) > brute(items, i - 1, c) ? 0 : 1;
      t.equal(q.answer, want, `take-or-skip at item ${i}, capacity ${c}`);
    }
  }
}
