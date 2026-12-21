import type { VizFrame } from "../../types.ts";
import type { VizTestKit } from "../../testkit.ts";

/**
 * LCS: the answer's length equals a brute-force search over subsequences, the answer is a common subsequence, every
 * filled cell equals a separate recursive LCS of the two prefixes, only the cell being worked out changes between
 * frames, the walk back moves one step at a time, and every practice answer is recomputed here.
 */

const isSub = (s: string, t: string) => {
  let k = 0;
  for (const ch of t) if (k < s.length && s[k] === ch) k++;
  return k === s.length;
};

/** Brute force: try every subsequence of the shorter word, longest first. */
function bruteAll(a: string, b: string): { len: number; all: Set<string> } {
  const [s, t] = a.length <= b.length ? [a, b] : [b, a];
  let best = 0;
  const all = new Set<string>();
  for (let mask = 0; mask < 1 << s.length; mask++) {
    let sub = "";
    for (let k = 0; k < s.length; k++) if (mask & (1 << k)) sub += s[k];
    if (!isSub(sub, t)) continue;
    if (sub.length > best) {
      best = sub.length;
      all.clear();
    }
    if (sub.length === best) all.add(sub);
  }
  return { len: best, all };
}

/** LCS length of prefixes by plain recursion with a cache. */
function rec(a: string, b: string): (i: number, j: number) => number {
  const memo = new Map<number, number>();
  const f = (i: number, j: number): number => {
    if (i <= 0 || j <= 0) return 0;
    const k = i * 100 + j;
    if (memo.has(k)) return memo.get(k)!;
    const v = a[i - 1] === b[j - 1] ? 1 + f(i - 1, j - 1) : Math.max(f(i - 1, j), f(i, j - 1));
    memo.set(k, v);
    return v;
  };
  return f;
}

const diffCells = (g1: (number | string)[][], g2: (number | string)[][]) => {
  const out: string[] = [];
  g2.forEach((row, r) => row.forEach((v, c) => g1[r]?.[c] !== v && out.push(`${r},${c}`)));
  return out;
};

export default function test(t: VizTestKit) {
  const texts = [t.sim.input.default, ...t.sim.input.presets.map((p) => p.text), ...t.seeds(150).map((s) => t.sim.input.random(t.rng(s)))];
  for (const text of texts) {
    const state = t.init(text) as { a: string; b: string };
    const { a, b } = state;
    const out = t.run(state, "lcs");
    const m = /^LCS (\S+), length (\d+)$/.exec(out.result ?? "");
    const brute = bruteAll(a, b);
    t.check(m !== null, `result line for ${text}: ${out.result}`);
    if (m) {
      const lcs = m[1] === "empty" ? "" : m[1];
      t.equal(Number(m[2]), brute.len, `LCS length of ${a}, ${b}`);
      t.check(lcs.length === brute.len && brute.all.has(lcs) && isSub(lcs, a) && isSub(lcs, b), `${lcs} is a longest common subsequence of ${a}, ${b}`);
    }
    // the fill: one frame per cell, each changing only its own cell, to the right value
    const f = rec(a, b);
    const fills = out.frames.filter((fr) => fr.line === 5 || fr.line === 7);
    t.equal(fills.length, a.length * b.length, `one fill frame per cell for ${text}`);
    let prev = out.frames[0].grid!;
    for (const fr of fills) {
      const g = fr.grid!;
      const changed = diffCells(prev, g);
      const active = (fr.cells ?? []).filter((c) => c.tone === "active" && c.r > 0 && c.c > 0);
      t.check(changed.length === 1 && active.length === 1 && changed[0] === `${active[0].r},${active[0].c}`, `only the active cell changes (${text}: ${changed})`);
      if (active.length === 1) {
        const [i, j] = [active[0].r - 1, active[0].c - 1];
        t.equal(g[i + 1][j + 1], f(i, j), `L[${i}][${j}] for ${a}, ${b}`);
        t.check((a[i - 1] === b[j - 1]) === (fr.line === 5), `the match line is used exactly when a[${i}] = b[${j}]`);
      }
      prev = g;
    }
    // the walk back: from the corner, one step up, left or diagonal at a time; diagonal steps spell the LCS
    const walk = out.frames.filter((fr) => fr.line === 9 || fr.line === 10);
    let pos = [a.length, b.length];
    let spelled = "";
    for (const fr of walk) {
      const cur = (fr.cells ?? []).find((c) => c.tone === "active")!;
      t.equal([cur.r - 1, cur.c - 1], pos, `walk-back position in ${text}`);
      const [i, j] = pos;
      if (fr.line === 9) {
        t.check(a[i - 1] === b[j - 1], "a diagonal step is a match");
        spelled = a[i - 1] + spelled;
        pos = [i - 1, j - 1];
      } else {
        t.check(a[i - 1] !== b[j - 1], "an up or left step is a mismatch");
        pos = f(i - 1, j) >= f(i, j - 1) ? [i - 1, j] : [i, j - 1];
      }
    }
    if (a.length && b.length) t.check(pos[0] === 0 || pos[1] === 0, `the walk ends on row or column 0 (${text})`);
    if (m) t.equal(spelled, m[1] === "empty" ? "" : m[1], `the walk spells the LCS for ${text}`);
  }
  // fixed cases
  t.equal(t.run(t.init("ABCBDAB, BDCABA"), "lcs").result, "LCS BCBA, length 4", "classic pair, ties go up");
  t.equal(t.run(t.init("ABC, XYZ"), "lcs").result, "LCS empty, length 0", "nothing shared");
  t.equal(t.run(t.init("HELLO, -"), "lcs").result, "LCS empty, length 0", "an empty word");
  t.equal(t.run(t.init("DYNAMIC, DYNAMIC"), "lcs").result, "LCS DYNAMIC, length 7", "same word");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("length", d, 40)) {
      const { a, b } = q.data as { a: string; b: string };
      t.equal(q.answer, bruteAll(a, b).len, `length question ${a}, ${b}`);
    }
    for (const q of t.questions("cell", d, 40)) {
      const { a, b, i, j } = q.data as { a: string; b: string; i: number; j: number };
      t.equal(q.answer, rec(a, b)(i, j), `cell question ${a}, ${b} at ${i},${j}`);
      const g = (q.frame as VizFrame).grid!;
      // everything before the cell (row by row) is filled, nothing after it
      for (let p = 1; p <= a.length; p++) for (let r = 1; r <= b.length; r++) {
        const before = p < i || (p === i && r < j);
        t.check(before ? g[p + 1][r + 1] === rec(a, b)(p, r) : g[p + 1][r + 1] === (p === i && r === j ? "?" : ""), `cell question table at ${p},${r}`);
      }
    }
    for (const q of t.questions("subsequence", d, 40)) {
      const { a, b } = q.data as { a: string; b: string };
      const brute = bruteAll(a, b);
      const plain = (q.answer as string[]).filter((s) => !s.includes(" ") || s.length === 1);
      t.equal([...new Set(plain)].sort(), [...brute.all].sort(), `accepted LCSs of ${a}, ${b}`);
      t.check(brute.len >= 2, "an LCS question asks for at least two letters");
    }
  }
}
