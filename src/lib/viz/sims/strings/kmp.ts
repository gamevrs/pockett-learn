import { defineSim, type Rng, type VizFrame, type VizQuestion } from "../../types.ts";
import { alignGrid, listAnd, matchResult, plural, randomWord, textPatternInput, type TextPattern } from "./_match.ts";

/**
 * Knuth-Morris-Pratt. First the failure table: fail[i] is the length of the longest proper prefix of pat[0..i] that
 * is also a suffix of it (its longest border). Then the search reads each text letter once: on a mismatch after q
 * matched letters it keeps the fail[q - 1] letters it knows still match and never moves backwards in the text.
 */

type State = TextPattern;

const CODE = {
  build: [
    "fail[0] = 0; k = 0",
    "for i = 1 to m - 1:",
    "  while k > 0 and pat[i] != pat[k]:",
    "    k = fail[k - 1]",
    "  if pat[i] == pat[k]: k = k + 1",
    "  fail[i] = k",
  ],
  search: [
    "build fail[] (see Build table)",
    "q = 0  (letters of pat matched so far)",
    "for i = 0 to n - 1:",
    "  while q > 0 and text[i] != pat[q]: q = fail[q - 1]",
    "  if text[i] == pat[q]: q = q + 1",
    "  if q == m: report a match at i - m + 1; q = fail[q - 1]",
    "done",
  ],
};

/** The failure table and the letter comparisons it took. */
export function failureTable(p: string): { fail: number[]; comparisons: number } {
  const fail = p.length ? [0] : [];
  let k = 0;
  let comparisons = 0;
  for (let i = 1; i < p.length; i++) {
    for (;;) {
      comparisons++;
      if (p[i] === p[k]) {
        k++;
        break;
      }
      if (k === 0) break;
      k = fail[k - 1];
    }
    fail.push(k);
  }
  return { fail, comparisons };
}

/** The search alone (the table is given): match positions and letter comparisons. */
export function kmpSearch(text: string, p: string, fail: number[]): { positions: number[]; comparisons: number } {
  const positions: number[] = [];
  let q = 0;
  let comparisons = 0;
  const m = p.length;
  if (m > text.length) return { positions, comparisons };
  for (let i = 0; i < text.length; i++) {
    for (;;) {
      comparisons++;
      if (text[i] === p[q]) {
        q++;
        break;
      }
      if (q === 0) break;
      q = fail[q - 1];
    }
    if (q === m) {
      positions.push(i - m + 1);
      q = fail[q - 1];
    }
  }
  return { positions, comparisons };
}

const range = (k: number) => Array.from({ length: k }, (_, i) => i);
const failRow = (fail: (number | string)[], at: number, tones: Record<number, "path" | "active"> = {}) => ({ label: "fail", values: fail, at, tones });

function buildFrames(p: string): VizFrame[] {
  const m = p.length;
  const frames: VizFrame[] = [];
  const fail: (number | string)[] = p.split("").map(() => "");
  let comparisons = 0;
  const labels: [string, string] = ["P", "pre"];
  const grid = (i: number, k: number, marks: { hit?: boolean; miss?: boolean; tone?: Record<number, "path" | "active"> } = {}) =>
    alignGrid(p, p.slice(0, k + 1), { shift: i - k, matched: range(k), hit: marks.hit ? k : undefined, miss: marks.miss ? k : undefined, labels, rows: [failRow(fail, 0, marks.tone)] });
  fail[0] = 0;
  frames.push({
    ...alignGrid(p, "", { shift: 0, labels, rows: [failRow(fail, 0, { 0: "active" })] }),
    vars: { i: 0, k: 0, comparisons },
    line: 1,
    note: `fail[i] is the longest proper prefix of pat[0..i] that is also its suffix. A single letter has none, so fail[0] = 0.`,
  });
  let k = 0;
  for (let i = 1; i < m; i++) {
    for (;;) {
      comparisons++;
      const vars = { i, k, comparisons };
      if (p[i] === p[k]) {
        frames.push({ ...grid(i, k, { hit: true }), vars, line: 5, note: `pat[${i}] = ${p[i]} equals pat[${k}]: the border grows to ${k + 1} letter${k === 0 ? "" : "s"}.` });
        k++;
        break;
      }
      if (k === 0) {
        frames.push({ ...grid(i, k, { miss: true }), vars, line: 5, note: `pat[${i}] = ${p[i]} differs from pat[0] = ${p[0]}, and there is no shorter border to fall back to: k stays 0.` });
        break;
      }
      const back = fail[k - 1] as number;
      frames.push({ ...grid(i, k, { miss: true }), vars, line: 3, note: `pat[${i}] = ${p[i]} differs from pat[${k}] = ${p[k]}, so the border of ${k} can't grow.` });
      frames.push({
        ...grid(i, back, { tone: { [k - 1]: "path" } }),
        vars: { i, k: back, comparisons },
        line: 4,
        note: `Fall back to fail[${k - 1}] = ${back}: the longest shorter border that could still grow${back ? ` (${p.slice(0, back)})` : ""}.`,
      });
      k = back;
    }
    fail[i] = k;
    const border = k ? alignGrid(p, p.slice(0, k), { shift: i - k + 1, matched: range(k), labels, rows: [failRow(fail, 0, { [i]: "active" })] }) : alignGrid(p, "", { shift: 0, labels, rows: [failRow(fail, 0, { [i]: "active" })] });
    frames.push({ ...border, vars: { i, k, comparisons }, line: 6, note: k ? `fail[${i}] = ${k}: ${p.slice(0, k)} is both a prefix and a suffix of ${p.slice(0, i + 1)}.` : `fail[${i}] = 0: ${p.slice(0, i + 1)} has no border.` });
  }
  frames.push({ ...alignGrid(p, "", { shift: 0, labels, rows: [failRow(fail, 0)] }), vars: { i: "–", k: "–", comparisons }, note: `Table done after ${plural(comparisons, "comparison")}: fail = ${fail.join(" ")}.` });
  return frames;
}

function searchFrames(text: string, p: string): VizFrame[] {
  const n = text.length;
  const m = p.length;
  const { fail } = failureTable(p);
  const frames: VizFrame[] = [];
  const found: number[] = [];
  let comparisons = 0;
  const vars = (i: number | string, q: number | string) => ({ i, q, comparisons, matches: found.length });
  const at = (i: number, q: number, marks: { hit?: boolean; miss?: boolean; whole?: boolean; tone?: Record<number, "path" | "active"> } = {}) =>
    alignGrid(text, p, { shift: i - q, matched: range(q), hit: marks.hit ? q : undefined, miss: marks.miss ? q : undefined, whole: marks.whole, found, rows: [failRow(fail, i - q, marks.tone)] });
  if (m > n) {
    frames.push({ ...alignGrid(text, p, { shift: 0, rows: [failRow(fail, 0)] }), vars: vars("–", "–"), line: 7, note: `The pattern (${m} letters) is longer than the text (${n}), so it can't occur.` });
    return frames;
  }
  frames.push({ ...at(0, 0), vars: vars(0, 0), line: 1, note: `The failure table is fail = ${fail.join(" ")}. Now read the text left to right, never stepping back.` });
  let q = 0;
  for (let i = 0; i < n; i++) {
    for (;;) {
      comparisons++;
      if (text[i] === p[q]) {
        frames.push({ ...at(i, q, { hit: true }), vars: vars(i, q), line: 5, note: `text[${i}] = ${text[i]} matches pat[${q}]: now ${plural(q + 1, "letter")} matched.` });
        q++;
        break;
      }
      if (q === 0) {
        frames.push({ ...at(i, q, { miss: true }), vars: vars(i, q), line: 5, note: `text[${i}] = ${text[i]} isn't pat[0] = ${p[0]}, and nothing is matched, so move on to the next text letter.` });
        break;
      }
      const back = fail[q - 1];
      frames.push({ ...at(i, q, { miss: true }), vars: vars(i, q), line: 4, note: `text[${i}] = ${text[i]} isn't pat[${q}] = ${p[q]}. The text index stays put; only the pattern moves.` });
      frames.push({
        ...at(i, back, { tone: { [q - 1]: "path" } }),
        vars: vars(i, back),
        line: 4,
        note: back ? `fail[${q - 1}] = ${back}: the last ${back} matched letters (${p.slice(0, back)}) are also the pattern's start, so slide ${q - back} and keep them.` : `fail[${q - 1}] = 0: no part of the match can be reused, so the pattern slides ${q} places to start over at text[${i}].`,
      });
      q = back;
    }
    if (q === m) {
      found.push(i - m + 1);
      frames.push({ ...at(i, m - 1, { whole: true }), vars: vars(i, q), line: 6, note: `All ${m} letters match: the pattern occurs at ${i - m + 1}.` });
      const back = fail[m - 1];
      q = back;
      if (i + 1 < n) frames.push({ ...at(i + 1, back, { tone: { [m - 1]: "path" } }), vars: vars(i + 1, q), line: 6, note: back ? `To catch overlapping matches, keep fail[${m - 1}] = ${back} letters (${p.slice(0, back)}) matched and carry on.` : `fail[${m - 1}] = 0, so no match can overlap this one: start again with pat[0] at the next letter.` });
    }
  }
  frames.push({
    ...alignGrid(text, p, { shift: 0, hidePattern: true, found }),
    vars: vars("–", "–"),
    line: 7,
    note: found.length ? `Found at ${listAnd(found)} with ${plural(comparisons, "comparison")}: never more than 2n = ${2 * n}.` : `No match, after ${plural(comparisons, "comparison")} (never more than 2n = ${2 * n}).`,
  });
  return frames;
}

const view = (s: State): VizFrame => ({
  ...alignGrid(s.text, s.pattern, { shift: 0 }),
  note: `Build the failure table for ${s.pattern} first, then search the text of ${s.text.length} letters with it.`,
});

/** A pattern over a small alphabet with at least one border (so the table is not all zeros), within 20 tries. */
function borderedPattern(rng: Rng, m: number, alphabet: string): string {
  let best = randomWord(rng, m, alphabet);
  for (let k = 0; k < 20; k++) {
    const fail = failureTable(best).fail;
    if (Math.max(...fail) >= 2 || (m <= 4 && Math.max(...fail) >= 1)) return best;
    best = randomWord(rng, m, alphabet);
  }
  return "abab".repeat(3).slice(0, m);
}

export default defineSim<State, TextPattern>({
  slug: "kmp",
  title: "Knuth-Morris-Pratt",
  category: "strings",
  summary: "Build the failure table, then search without ever moving backwards in the text.",
  intro:
    "**Build table** works out fail[i]: how many letters at the end of pat[0..i] are also its start (its longest border). The pattern is matched against a copy of its own prefix, and a mismatch falls back to a shorter border instead of starting over.\n\n**Search** reads each text letter once. On a mismatch after q matched letters, fail[q - 1] says how many of them still match, so the pattern slides forward and the text index never goes back. Green pairs match, red dashed pairs don't, and lightly tinted letters are already matched.",
  kind: "algorithm",
  keywords: ["knuth morris pratt", "prefix function", "failure function", "lps", "border", "pattern matching"],
  complexity: [
    { label: "Build table", value: "O(m)", note: "k rises by at most one per letter, so it can't fall more than m times." },
    { label: "Search", value: "O(n)", note: "At most 2n comparisons: each one either advances i or slides the pattern." },
    { label: "Extra space", value: "O(m)", note: "The failure table." },
  ],
  input: textPatternInput({
    maxText: 16,
    maxPattern: 8,
    default: "abababcababc ababc",
    presets: [
      { label: "Fall back and reuse", text: "abababcababc ababc" },
      { label: "Overlapping matches", text: "aaaaaa aaa" },
      { label: "Long border (aabaa)", text: "aabaabaaabaa aabaa" },
      { label: "No border (abcd)", text: "abcabdabcd abcd" },
      { label: "No match", text: "aaaaaaaa ab" },
      { label: "One letter each", text: "a a" },
      { label: "Pattern longer than text", text: "ab abc" },
    ],
  }),
  init: (v) => ({ text: v.text, pattern: v.pattern }),
  view,
  snapshot: (s) => [s.text, s.pattern],
  ops: [
    {
      id: "build",
      label: "Build table",
      run(s) {
        const { fail, comparisons } = failureTable(s.pattern);
        return { frames: buildFrames(s.pattern), state: s, result: `fail = ${fail.join(" ")} (${plural(comparisons, "comparison")})` };
      },
    },
    {
      id: "search",
      label: "Search",
      run(s) {
        const { positions, comparisons } = kmpSearch(s.text, s.pattern, failureTable(s.pattern).fail);
        return { frames: searchFrames(s.text, s.pattern), state: s, result: matchResult(positions, comparisons) };
      },
    },
  ],
  code: CODE,
  practice: [
    {
      id: "failure-table",
      label: "Failure table",
      generate(rng, difficulty): VizQuestion {
        const m = difficulty === 1 ? 5 : difficulty === 2 ? 7 : 8;
        const p = borderedPattern(rng, m, difficulty === 3 ? "abc" : "ab");
        const { fail } = failureTable(p);
        const best = fail.indexOf(Math.max(...fail));
        return {
          kind: "text",
          prompt: `Type the KMP failure table for **${p}**: for each i, the length of the longest proper prefix of pat[0..i] that is also a suffix. Separate with spaces.`,
          answer: [fail.join(" ")],
          explanation: `fail[0] is always 0. Then each entry is at most one more than the one before. For example fail[${best}] = ${fail[best]}: ${fail[best] ? `${p.slice(0, fail[best])} starts and ends ${p.slice(0, best + 1)}` : "no border"}. Table: ${fail.join(" ")}.`,
          data: { pattern: p },
        };
      },
    },
    {
      id: "fallback",
      label: "Where to resume after a mismatch",
      generate(rng, difficulty): VizQuestion {
        const m = difficulty === 1 ? 5 : difficulty === 2 ? 6 : 8;
        const p = borderedPattern(rng, m, difficulty === 3 ? "abc" : "ab");
        const { fail } = failureTable(p);
        const qs = Array.from({ length: m - 1 }, (_, i) => i + 1);
        const useful = qs.filter((q) => fail[q - 1] > 0);
        const q = difficulty > 1 && useful.length ? rng.pick(useful) : rng.pick(qs);
        const back = fail[q - 1];
        return {
          kind: "number",
          prompt: `KMP has matched the first ${q} letters of **${p}** (${p.slice(0, q)}), and the next text letter is not pat[${q}] = ${p[q]}. Which pattern index does it compare with that same text letter next?`,
          answer: back,
          explanation: back
            ? `fail[${q - 1}] = ${back}: ${p.slice(0, back)} ends the matched part and also starts the pattern, so ${back === 1 ? "that letter still matches" : `those ${back} letters still match`} and the next comparison is with pat[${back}].`
            : `fail[${q - 1}] = 0: no suffix of ${p.slice(0, q)} is a prefix of the pattern, so it starts again at pat[0].`,
          data: { pattern: p, q },
        };
      },
    },
    {
      id: "comparisons",
      label: "Search comparisons",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 7 : difficulty === 2 ? 9 : 12;
        const m = difficulty === 1 ? 2 : 3;
        const text = randomWord(rng, n, "ab");
        const s = rng.int(0, n - m);
        const p = rng.chance(0.7) ? text.slice(s, s + m) : randomWord(rng, m, "ab");
        const { fail } = failureTable(p);
        const { comparisons, positions } = kmpSearch(text, p, fail);
        return {
          kind: "number",
          prompt: `KMP searches for **${p}** (fail = ${fail.join(" ")}) in **${text}**. How many letter comparisons does the search make? Count a comparison every time a text letter is checked against a pattern letter.`,
          answer: comparisons,
          explanation: `Each comparison either matches and moves to the next text letter, or fails and slides the pattern (or, with nothing matched, moves on). Here that is ${comparisons} comparisons for ${n} letters${positions.length ? `, with ${positions.length === 1 ? "a match" : "matches"} at ${listAnd(positions)}` : ""}.`,
          frame: view({ text, pattern: p }),
          data: { text, pattern: p },
        };
      },
    },
  ],
});
