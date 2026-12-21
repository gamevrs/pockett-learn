import type { VizFrame } from "../../types.ts";
import type { VizTestKit } from "../../testkit.ts";

/** KMP: the failure table equals a naive border search, matches equal indexOf, comparisons equal a two-pointer counter. */

type TP = { text: string; pattern: string };

function naiveFail(p: string): number[] {
  return p.split("").map((_, i) => {
    for (let len = i; len > 0; len--) if (p.slice(0, len) === p.slice(i + 1 - len, i + 1)) return len;
    return 0;
  });
}

function naivePositions(text: string, pattern: string): number[] {
  const out: number[] = [];
  for (let s = 0; s + pattern.length <= text.length; s++) if (text.slice(s, s + pattern.length) === pattern) out.push(s);
  return out;
}

/** The textbook two-pointer loop; one comparison per iteration. */
function twoPointer(text: string, p: string, f: number[]): { comparisons: number; found: number[] } {
  let i = 0;
  let j = 0;
  let comparisons = 0;
  const found: number[] = [];
  if (p.length > text.length) return { comparisons, found };
  while (i < text.length) {
    comparisons++;
    if (text[i] === p[j]) {
      i++;
      j++;
      if (j === p.length) {
        found.push(i - j);
        j = f[j - 1];
      }
    } else if (j > 0) j = f[j - 1];
    else i++;
  }
  return { comparisons, found };
}

/** Build-table comparisons with the same two-pointer shape over the pattern itself. */
function buildCost(p: string, f: number[]): number {
  let i = 1;
  let len = 0;
  let c = 0;
  while (i < p.length) {
    c++;
    if (p[i] === p[len]) {
      len++;
      i++;
    } else if (len > 0) len = f[len - 1];
    else i++;
  }
  return c;
}

/** The comparison counter in vars only ever rises by one, and only on frames that show the compared pair. */
function counterFrames(frames: VizFrame[]): VizFrame[] {
  const out: VizFrame[] = [];
  let prev = 0;
  for (const f of frames) {
    const c = Number(f.vars?.comparisons ?? prev);
    if (c === prev + 1) out.push(f);
    else if (c !== prev) out.push({ note: "bad", vars: { jump: c - prev } });
    prev = c;
  }
  return out;
}

export default function test(t: VizTestKit) {
  const texts = [t.sim.input.default, ...t.sim.input.presets.map((p) => p.text), ...t.seeds(200).map((s) => t.sim.input.random(t.rng(s)))];
  for (const text of texts) {
    const state = t.init(text) as TP;
    const { text: T, pattern: P } = state;
    const f = naiveFail(P);
    const build = t.run(state, "build");
    const bc = buildCost(P, f);
    t.equal(build.result, `fail = ${f.join(" ")} (${bc} ${bc === 1 ? "comparison" : "comparisons"})`, `build result for ${P}`);
    const lastBuild = build.frames.at(-1)!;
    t.equal(lastBuild.grid![3].slice(1, P.length + 1), f, `failure row in the last build frame for ${P}`);
    const bFrames = counterFrames(build.frames);
    t.equal(bFrames.length, bc, `one build frame per comparison for ${P}`);
    for (const fr of bFrames) {
      const i = fr.vars?.i as number;
      const k = fr.vars?.k as number;
      t.check(fr.grid?.[1][i + 1] === P[i] && fr.grid?.[2][i + 1] === P[k], `build frame for ${P} shows pat[${i}] over pat[${k}]`);
    }

    const search = t.run(state, "search");
    const pos = naivePositions(T, P);
    const tp = twoPointer(T, P, f);
    t.equal(tp.found, pos, `reference KMP agrees with naive for ${text}`);
    t.equal(search.result, `${pos.length ? `${pos.length} ${pos.length === 1 ? "match" : "matches"} (at ${pos.join(", ")})` : "no match"}, ${tp.comparisons} ${tp.comparisons === 1 ? "comparison" : "comparisons"}`, `search result for ${text}`);
    t.check(tp.comparisons <= 2 * T.length, `at most 2n comparisons for ${text}`);
    const sFrames = counterFrames(search.frames);
    t.equal(sFrames.length, tp.comparisons, `one search frame per comparison for ${text}`);
    for (const fr of sFrames) {
      const i = fr.vars?.i as number;
      const q = fr.vars?.q as number;
      const shown = fr.cells?.find((c) => c.r === 2 && c.c === i + 1)?.role;
      t.check(fr.grid?.[1][i + 1] === T[i] && fr.grid?.[2][i + 1] === P[q] && shown === (T[i] === P[q] ? "found" : "removed"), `search frame for ${text} shows text[${i}] over pat[${q}] with the right tone`);
    }
    // the text index never goes back
    const is = search.frames.map((fr) => fr.vars?.i).filter((v): v is number => typeof v === "number");
    t.check(is.every((v, k) => k === 0 || v >= is[k - 1]), `the text index never decreases for ${text}`);
  }

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("failure-table", d, 40)) {
      const { pattern } = q.data as { pattern: string };
      t.equal((q.answer as string[])[0], naiveFail(pattern).join(" "), `failure table of ${pattern}`);
    }
    for (const q of t.questions("fallback", d, 40)) {
      const { pattern, q: k } = q.data as { pattern: string; q: number };
      // the longest proper border of the matched prefix
      t.equal(q.answer, naiveFail(pattern.slice(0, k))[k - 1], `fallback for ${pattern} after ${k}`);
    }
    for (const q of t.questions("comparisons", d, 40)) {
      const { text, pattern } = q.data as TP;
      t.equal(q.answer, twoPointer(text, pattern, naiveFail(pattern)).comparisons, `comparisons for ${pattern} in ${text}`);
    }
  }
}
