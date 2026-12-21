import type { VizTestKit } from "../../testkit.ts";

/** Brute force: matches equal a naive indexOf scan, the comparison count equals an independent counter, frames tally. */

type TP = { text: string; pattern: string };

function naivePositions(text: string, pattern: string): number[] {
  const out: number[] = [];
  let at = text.indexOf(pattern);
  while (at !== -1) {
    out.push(at);
    at = text.indexOf(pattern, at + 1);
  }
  return out;
}

/** Comparisons at shift s: the length of the common prefix plus one, capped at m. */
function costAt(text: string, pattern: string, s: number): number {
  let k = 0;
  while (k < pattern.length && text.charCodeAt(s + k) === pattern.charCodeAt(k)) k++;
  return Math.min(pattern.length, k + 1);
}

function totalCost(text: string, pattern: string): number {
  let c = 0;
  for (let s = 0; s <= text.length - pattern.length; s++) c += costAt(text, pattern, s);
  return c;
}

const resultLine = (pos: number[], c: number) => `${pos.length ? `${pos.length} ${pos.length === 1 ? "match" : "matches"} (at ${pos.join(", ")})` : "no match"}, ${c} ${c === 1 ? "comparison" : "comparisons"}`;

export default function test(t: VizTestKit) {
  const texts = [t.sim.input.default, ...t.sim.input.presets.map((p) => p.text), ...t.seeds(200).map((s) => t.sim.input.random(t.rng(s)))];
  for (const text of texts) {
    const state = t.init(text) as TP;
    const out = t.run(state, "search");
    const pos = naivePositions(state.text, state.pattern);
    const cost = state.pattern.length > state.text.length ? 0 : totalCost(state.text, state.pattern);
    t.equal(out.result, resultLine(pos, cost), `result of ${text}`);
    // one frame on line 3 per comparison, and the counter in vars agrees at the end
    t.equal(out.frames.filter((f) => f.line === 3).length, cost, `comparison frames of ${text}`);
    t.equal(out.frames.at(-1)!.vars?.comparisons, cost, `final comparison counter of ${text}`);
    // match frames are exactly the match positions, and the index row of the last frame marks them
    t.equal(out.frames.filter((f) => f.line === 5).map((f) => f.vars?.s), pos, `match frames of ${text}`);
    const lit = (out.frames.at(-1)!.cells ?? []).filter((c) => c.r === 0 && c.role === "found").map((c) => c.c - 1);
    t.equal(lit.sort((a, b) => a - b), pos, `found marks of ${text}`);
    // every compare frame shows the right letters under each other
    for (const f of out.frames.filter((f) => f.line === 3)) {
      const s = f.vars!.s as number;
      const j = f.vars!.j as number;
      t.check(f.grid![1][s + j + 1] === state.text[s + j] && f.grid![2][s + j + 1] === state.pattern[j], `compare frame letters line up for ${text}`);
      const tone = f.cells!.find((c) => c.r === 2 && c.c === s + j + 1)?.role;
      t.check(tone === (state.text[s + j] === state.pattern[j] ? "found" : "removed"), `compare frame tone for ${text} at s=${s} j=${j}`);
    }
  }
  t.equal(t.run(t.init("aaaaaaaaab aaab"), "search").result, "1 match (at 6), 28 comparisons", "worst-case preset");
  t.equal(t.run(t.init("abc abcd"), "search").result, "no match, 0 comparisons", "pattern longer than text");
  t.equal(t.run(t.init("a a"), "search").result, "1 match (at 0), 1 comparison", "one letter each");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("comparisons", d, 40)) {
      const { text, pattern } = q.data as TP;
      t.equal(q.answer, totalCost(text, pattern), `comparisons for ${pattern} in ${text}`);
    }
    for (const q of t.questions("positions", d, 40)) {
      const { text, pattern } = q.data as TP;
      const pos = naivePositions(text, pattern);
      t.equal((q.answer as string[])[0], pos.length ? pos.join(" ") : "none", `positions of ${pattern} in ${text}`);
    }
    for (const q of t.questions("shift-cost", d, 40)) {
      const { text, pattern, s } = q.data as TP & { s: number };
      t.equal(q.answer, costAt(text, pattern, s), `cost at shift ${s} of ${pattern} in ${text}`);
    }
  }
}
