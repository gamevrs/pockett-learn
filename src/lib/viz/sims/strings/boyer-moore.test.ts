import type { VizFrame } from "../../types.ts";
import type { VizTestKit } from "../../testkit.ts";

/**
 * Boyer-Moore: matches equal a naive scan with and without the good-suffix rule; the last-occurrence table equals
 * lastIndexOf; the good-suffix table equals the classic linear-time preprocessing (bpos/shift arrays); comparison
 * counts and shifts equal an independent implementation; no shift ever skips an occurrence.
 */

type TP = { text: string; pattern: string };

function naivePositions(text: string, pattern: string): number[] {
  const out: number[] = [];
  for (let s = 0; s + pattern.length <= text.length; s++) if (text.slice(s, s + pattern.length) === pattern) out.push(s);
  return out;
}

/** The well-known O(m) strong good-suffix preprocessing. shift[j + 1] after a mismatch at j, shift[0] after a match. */
function linearGoodSuffix(p: string): number[] {
  const m = p.length;
  const shift = new Array(m + 1).fill(0);
  const bpos = new Array(m + 1).fill(0);
  let i = m;
  let j = m + 1;
  bpos[i] = j;
  while (i > 0) {
    while (j <= m && p[i - 1] !== p[j - 1]) {
      if (shift[j] === 0) shift[j] = j - i;
      j = bpos[j];
    }
    i--;
    j--;
    bpos[i] = j;
  }
  j = bpos[0];
  for (i = 0; i <= m; i++) {
    if (shift[i] === 0) shift[i] = j;
    if (i === j) j = bpos[j];
  }
  return shift;
}

function reference(text: string, p: string, useGood: boolean) {
  const n = text.length;
  const m = p.length;
  const gs = linearGoodSuffix(p);
  let s = 0;
  let comparisons = 0;
  const found: number[] = [];
  const shifts: number[] = [];
  while (s + m <= n) {
    shifts.push(s);
    let j = m - 1;
    while (j >= 0) {
      comparisons++;
      if (p.charCodeAt(j) !== text.charCodeAt(s + j)) break;
      j--;
    }
    if (j < 0) {
      found.push(s);
      s += useGood ? gs[0] : 1;
    } else {
      const bad = j - p.lastIndexOf(text[s + j]);
      s += useGood ? Math.max(bad, gs[j + 1]) : Math.max(1, bad);
    }
  }
  return { found, comparisons, shifts };
}

const resultLine = (pos: number[], c: number, shifts: number) =>
  `${pos.length ? `${pos.length} ${pos.length === 1 ? "match" : "matches"} (at ${pos.join(", ")})` : "no match"}, ${c} ${c === 1 ? "comparison" : "comparisons"}, ${shifts} ${shifts === 1 ? "shift" : "shifts"} tried`;

function compareFrames(frames: VizFrame[]): VizFrame[] {
  const out: VizFrame[] = [];
  let prev = 0;
  for (const f of frames) {
    const c = typeof f.vars?.comparisons === "number" ? f.vars.comparisons : prev;
    if (c === prev + 1) out.push(f);
    else if (c !== prev) out.push({ note: "counter jumped" });
    prev = c;
  }
  return out;
}

export default function test(t: VizTestKit) {
  const texts = [t.sim.input.default, ...t.sim.input.presets.map((p) => p.text), ...t.seeds(200).map((s) => t.sim.input.random(t.rng(s)))];
  // patterns with lots of self-overlap, where the good-suffix table is subtle
  const rng = t.rng(99);
  for (let k = 0; k < 150; k++) {
    const m = rng.int(1, 6);
    const p = Array.from({ length: m }, () => rng.pick(["a", "b"])).join("");
    const n = rng.int(1, 16);
    texts.push(`${Array.from({ length: n }, () => rng.pick(["a", "b", "a", "c"])).join("")} ${p}`);
  }
  for (const text of texts) {
    const state = t.init(text) as TP;
    const { text: T, pattern: P } = state;
    const pos = naivePositions(T, P);
    for (const useGood of [false, true]) {
      const out = t.run(state, "search", { goodSuffix: useGood });
      const ref = reference(T, P, useGood);
      t.equal(ref.found, pos, `reference BM (good suffix ${useGood}) finds every match in ${text}`);
      t.equal(out.result, resultLine(pos, ref.comparisons, ref.shifts.length), `result for ${text} (good suffix ${useGood})`);
      // no frame claims a match that isn't one, and the last frame marks exactly the matches
      const lit = (out.frames.at(-1)!.cells ?? []).filter((c) => c.r === 0 && c.role === "found").map((c) => c.c - 1);
      t.equal(lit.sort((a, b) => a - b), pos, `found marks for ${text}`);
      const cmp = compareFrames(out.frames);
      t.equal(cmp.length, ref.comparisons, `one frame per comparison for ${text} (good suffix ${useGood})`);
      for (const f of cmp) {
        const s = f.vars?.s as number;
        const j = f.vars?.j as number;
        const tone = f.cells?.find((c) => c.r === 2 && c.c === s + j + 1)?.role;
        t.check(f.grid?.[1][s + j + 1] === T[s + j] && f.grid?.[2][s + j + 1] === P[j] && tone === (T[s + j] === P[j] ? "found" : "removed"), `compare frame for ${text} at s=${s} j=${j}`);
      }
      // shifts only go forwards
      const ss = cmp.map((f) => f.vars?.s as number);
      t.check(ss.every((v, k) => k === 0 || v >= ss[k - 1]), `shifts never go back for ${text}`);
      t.equal([...new Set(ss)], ref.shifts, `shifts tried for ${text} (good suffix ${useGood})`);
      // the table frames
      const tableFrame = out.frames.find((f) => f.grid?.[3]?.[0] === "good");
      const gs = linearGoodSuffix(P);
      if (useGood) {
        t.check(tableFrame, `good-suffix table frame for ${P}`);
        if (tableFrame) {
          t.equal(tableFrame.grid![3].slice(1, P.length + 1), gs.slice(1), `good-suffix table of ${P}`);
          t.equal(tableFrame.vars?.full, gs[0], `full-match shift of ${P}`);
          const expectLast = [...new Set(P)].sort().map((c) => `${c}=${P.lastIndexOf(c)}`).join(" ");
          t.equal(tableFrame.vars?.last, `${expectLast}, else -1`, `last-occurrence table of ${P}`);
        }
      } else t.check(!tableFrame, "no good-suffix table without the toggle");
    }
  }
  t.equal(t.run(t.init("aaaaaaaaaa baaa"), "search").result, "no match, 28 comparisons, 7 shifts tried", "worst case for bad character");
  t.equal(t.run(t.init("aaaaaaaaaa baaa"), "search", { goodSuffix: true }).result, "no match, 8 comparisons, 2 shifts tried", "good suffix rescues the worst case");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("last-occurrence", d, 40)) {
      const { pattern, c } = q.data as { pattern: string; c: string };
      t.equal(q.answer, pattern.lastIndexOf(c), `last[${c}] of ${pattern}`);
    }
    for (const q of t.questions("bad-shift", d, 40)) {
      const { text, pattern, s, j } = q.data as TP & { s: number; j: number };
      // the question's situation is a real mismatch on the bad-character run
      const ref = reference(text, pattern, false);
      t.check(ref.shifts.includes(s), `bad-shift: shift ${s} is tried for ${pattern} in ${text}`);
      let k = pattern.length - 1;
      while (k >= 0 && pattern[k] === text[s + k]) k--;
      t.equal(k, j, `bad-shift: mismatch index for ${pattern} at ${s} in ${text}`);
      t.equal(q.answer, Math.max(1, j - pattern.lastIndexOf(text[s + j])), `bad-shift answer for ${pattern} at ${s} in ${text}`);
    }
    for (const q of t.questions("comparisons", d, 40)) {
      const { text, pattern } = q.data as TP;
      t.equal(q.answer, reference(text, pattern, false).comparisons, `comparisons for ${pattern} in ${text}`);
    }
    for (const q of t.questions("good-suffix", d, 40)) {
      const { pattern, j } = q.data as { pattern: string; j: number };
      t.equal(q.answer, linearGoodSuffix(pattern)[j + 1], `good-suffix shift of ${pattern} at ${j}`);
    }
  }
}
