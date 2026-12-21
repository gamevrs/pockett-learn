import { defineSim, type Rng, type VizFrame, type VizQuestion } from "../../types.ts";
import { alignGrid, listAnd, matchResult, plural, randomWord, textPatternInput, type TextPattern } from "./_match.ts";

/**
 * Boyer-Moore. The pattern is compared right to left. On a mismatch the bad-character rule lines the text letter up
 * with its last occurrence in the pattern (or jumps past it when the pattern lacks it). With the good-suffix toggle,
 * the strong good-suffix rule is computed too and the larger shift wins; both rules are safe on their own, so the
 * larger one never skips a match.
 */

type State = TextPattern;

const CODE = {
  search: [
    "last[c] = last index of c in pat, or -1 if absent",
    "s = 0",
    "while s <= n - m:",
    "  j = m - 1",
    "  while j >= 0 and pat[j] == text[s + j]: j = j - 1",
    "  if j < 0: report a match at s; s = s + 1",
    "  else: s = s + max(1, j - last[text[s + j]])",
    "done",
  ],
  "search-gs": [
    "last[c] = last index of c in pat, or -1 if absent",
    "good[j] = good-suffix shift after a mismatch at j",
    "s = 0",
    "while s <= n - m:",
    "  j = m - 1",
    "  while j >= 0 and pat[j] == text[s + j]: j = j - 1",
    "  if j < 0: report a match at s; s = s + full",
    "  else: s = s + max(j - last[text[s + j]], good[j])",
    "done",
  ],
};

/** last[c]: the last index of each letter in the pattern. Letters not in it are -1. */
export function lastTable(p: string): Record<string, number> {
  const last: Record<string, number> = {};
  for (let j = 0; j < p.length; j++) last[p[j]] = j;
  return last;
}
const lastOf = (last: Record<string, number>, c: string) => last[c] ?? -1;

/**
 * The strong good-suffix shift straight from its definition: after pat[j+1..m-1] matched and pat[j] mismatched
 * (j = -1 after a full match), the smallest d >= 1 such that every matched letter that still overlaps the pattern
 * agrees (pat[k - d] == pat[k]) and the letter landing under the mismatch differs (pat[j - d] != pat[j]).
 * d = m always qualifies. Patterns are short (at most 6), so the cubic scan costs nothing.
 */
export function goodShift(p: string, j: number): number {
  const m = p.length;
  for (let d = 1; d < m; d++) {
    let ok = true;
    for (let k = j + 1; k < m && ok; k++) if (k - d >= 0 && p[k - d] !== p[k]) ok = false;
    if (ok && j >= 0 && j - d >= 0 && p[j - d] === p[j]) ok = false;
    if (ok) return d;
  }
  return m;
}

export function goodTable(p: string): { good: number[]; full: number } {
  return { good: p.split("").map((_, j) => goodShift(p, j)), full: goodShift(p, -1) };
}

interface Miss {
  s: number;
  j: number;
  c: string;
  bad: number;
  good?: number;
  shift: number;
}

/** The search without frames: matches, comparisons, the shifts tried and each mismatch. */
export function bmSearch(text: string, p: string, useGood: boolean) {
  const n = text.length;
  const m = p.length;
  const last = lastTable(p);
  const { good, full } = goodTable(p);
  const positions: number[] = [];
  const shifts: number[] = [];
  const misses: Miss[] = [];
  let comparisons = 0;
  let s = 0;
  while (m <= n && s <= n - m) {
    shifts.push(s);
    let j = m - 1;
    while (j >= 0) {
      comparisons++;
      if (p[j] !== text[s + j]) break;
      j--;
    }
    if (j < 0) {
      positions.push(s);
      s += useGood ? full : 1;
    } else {
      const c = text[s + j];
      const bad = j - lastOf(last, c);
      const shift = useGood ? Math.max(bad, good[j]) : Math.max(1, bad);
      misses.push({ s, j, c, bad, good: useGood ? good[j] : undefined, shift });
      s += shift;
    }
  }
  return { positions, comparisons, shifts, misses };
}

const tableText = (p: string) => {
  const last = lastTable(p);
  return `${Object.keys(last).sort().map((c) => `${c}=${last[c]}`).join(" ")}, else -1`;
};
const fromTo = (a: number, b: number) => Array.from({ length: Math.max(0, b - a) }, (_, i) => a + i);

function searchFrames(text: string, p: string, useGood: boolean): VizFrame[] {
  const n = text.length;
  const m = p.length;
  const last = lastTable(p);
  const { good, full } = goodTable(p);
  const L = useGood ? { last: 1, good: 2, loop: 4, cmp: 6, match: 7, shift: 8, done: 9 } : { last: 1, good: 1, loop: 3, cmp: 5, match: 6, shift: 7, done: 8 };
  const frames: VizFrame[] = [];
  const found: number[] = [];
  let comparisons = 0;
  const labels: [string, string] = ["P", ""];
  const partial: Record<string, number> = {};
  const partialText = () => `${Object.keys(partial).sort().map((c) => `${c}=${partial[c]}`).join(" ") || "empty"}, else -1`;
  // the table, letter by letter
  frames.push({ ...alignGrid(p, "", { shift: 0, labels, hidePattern: true }), vars: { last: partialText() }, line: L.last, note: `First the last-occurrence table: scan the pattern left to right, so a later copy of a letter overwrites an earlier one.` });
  for (let j = 0; j < m; j++) {
    const again = partial[p[j]] !== undefined;
    partial[p[j]] = j;
    frames.push({ ...alignGrid(p, "", { shift: 0, labels, hidePattern: true, window: [j] }), vars: { last: partialText() }, line: L.last, note: again ? `${p[j]} again at ${j}: overwrite, last[${p[j]}] = ${j}.` : `last[${p[j]}] = ${j}.` });
  }
  if (useGood) {
    frames.push({
      ...alignGrid(p, "", { shift: 0, labels, hidePattern: true, rows: [{ label: "good", values: good }] }),
      vars: { last: tableText(p), full },
      line: L.good,
      note: `good[j]: the slide after pat[j+1..] matched and pat[j] failed, to where that suffix fits with a different letter before it. Full match: ${full}.`,
    });
  }
  const table = tableText(p);
  const vars = (s: number | string, j: number | string) => ({ s, j, comparisons, last: table });
  if (m > n) {
    frames.push({ ...alignGrid(text, p, { shift: 0 }), vars: vars("–", "–"), line: L.done, note: `The pattern (${m} letters) is longer than the text (${n}), so it can't occur.` });
    return frames;
  }
  let s = 0;
  while (s <= n - m) {
    let j = m - 1;
    for (;;) {
      comparisons++;
      const head = j === m - 1 ? `Shift ${s}, from the right: ` : "";
      if (p[j] === text[s + j]) {
        frames.push({ ...alignGrid(text, p, { shift: s, matched: fromTo(j + 1, m), hit: j, found }), vars: vars(s, j), line: L.cmp, note: `${head}text[${s + j}] = ${text[s + j]} matches pat[${j}].${j > 0 ? " Step left." : ""}` });
        j--;
        if (j < 0) break;
      } else {
        frames.push({ ...alignGrid(text, p, { shift: s, matched: fromTo(j + 1, m), miss: j, found }), vars: vars(s, j), line: L.cmp, note: `${head}text[${s + j}] = ${text[s + j]} but pat[${j}] = ${p[j]}: a mismatch.` });
        break;
      }
    }
    if (j < 0) {
      found.push(s);
      const step = useGood ? full : 1;
      frames.push({
        ...alignGrid(text, p, { shift: s, whole: true, found }),
        vars: vars(s, -1),
        line: L.match,
        note: `All ${m} letters match: the pattern occurs at ${s}. ${useGood ? `The good-suffix rule for a full match slides ${full}.` : "The bad-character rule has nothing to say after a full match, so slide 1."}`,
      });
      s += step;
      if (s <= n - m) frames.push({ ...alignGrid(text, p, { shift: s, found }), vars: vars(s, m - 1), line: L.loop, note: `Shift ${s}.` });
      continue;
    }
    const c = text[s + j];
    const l = lastOf(last, c);
    const bad = j - l;
    const g = good[j];
    const shift = useGood ? Math.max(bad, g) : Math.max(1, bad);
    const why =
      l < 0
        ? `${c} is not in the pattern, so jump past text[${s + j}]: ${j} + 1 = ${bad}`
        : l < j
          ? `the last ${c} in the pattern is at ${l}, so slide ${j} - ${l} = ${bad} to put it under text[${s + j}]`
          : `the last ${c} in the pattern is at ${l}, right of ${j}, so it gives ${j} - ${l} = ${bad}${useGood ? "" : ": slide 1 instead"}`;
    const note = useGood ? `Bad character: ${why}. Good suffix: ${g}. Take the larger: ${shift}.` : `Bad character: ${why}.`;
    const next = s + shift;
    const under = next + l;
    const marks = l >= 0 && next <= n - m && under === s + j ? { window: [s + j], matched: [l] } : { window: [s + j] };
    frames.push({ ...alignGrid(text, p, { shift: next, found, ...marks }), vars: { ...vars(next, m - 1) }, line: L.shift, note: note.charAt(0).toUpperCase() + note.slice(1) });
    s = next;
  }
  frames.push({
    ...alignGrid(text, p, { shift: 0, hidePattern: true, found }),
    vars: vars("–", "–"),
    line: L.done,
    note: found.length ? `Found at ${listAnd(found)} with ${plural(comparisons, "comparison")}.` : `No match, after ${plural(comparisons, "comparison")}. Brute force would check all ${n - m + 1} shifts.`,
  });
  return frames;
}

const view = (s: State): VizFrame => ({
  ...alignGrid(s.text, s.pattern, { shift: 0 }),
  vars: { last: tableText(s.pattern) },
  note: `The pattern is compared from its right end. A mismatch on a letter the pattern lacks lets it jump right past.`,
});

function pickCase(rng: Rng, n: number, m: number, alphabet: string): TextPattern {
  const text = randomWord(rng, n, alphabet);
  if (rng.chance(0.6)) {
    const s = rng.int(0, n - m);
    return { text, pattern: text.slice(s, s + m) };
  }
  return { text, pattern: randomWord(rng, m, alphabet.slice(0, Math.max(2, alphabet.length - 1))) };
}

export default defineSim<State, TextPattern>({
  slug: "boyer-moore",
  title: "Boyer-Moore",
  category: "strings",
  summary: "Compare from the pattern's right end and skip ahead using the last-occurrence table.",
  intro:
    "The pattern sits under the text and is compared **right to left**. When a letter fails, the bad-character rule looks up the text letter in the last-occurrence table and slides the pattern so its last copy of that letter sits under it, or past it entirely if the pattern lacks it. That is how Boyer-Moore can skip most of the text.\n\nTurn on **Good suffix** to add the second rule: the matched end of the pattern must land on another copy of itself. The larger of the two shifts wins. Green pairs match, red dashed pairs don't, and lightly tinted letters already matched.",
  kind: "algorithm",
  keywords: ["boyer moore", "bad character", "good suffix", "last occurrence", "pattern matching", "skip"],
  complexity: [
    { label: "Best case", value: "O(n / m)", note: "Letters missing from the pattern let it jump m places at a time." },
    { label: "Worst case", value: "O(n·m)", note: "With the bad-character rule alone, on text like aaaa… with pattern baaa." },
    { label: "Preprocessing", value: "O(m + σ)", note: "σ is the alphabet size, for the last-occurrence table." },
  ],
  input: textPatternInput({
    maxText: 16,
    maxPattern: 6,
    default: "findinahaystack stack",
    presets: [
      { label: "Big jumps", text: "findinahaystack stack" },
      { label: "Two matches", text: "abacadabacab abac" },
      { label: "Good suffix helps", text: "abcbbcabcabcab abcab" },
      { label: "Worst case for bad character", text: "aaaaaaaaaa baaa" },
      { label: "No match", text: "abcdabcdabcd dcba" },
      { label: "One letter each", text: "a a" },
      { label: "Pattern longer than text", text: "abc abcd" },
    ],
  }),
  init: (v) => ({ text: v.text, pattern: v.pattern }),
  view,
  snapshot: (s) => [s.text, s.pattern],
  ops: [
    {
      id: "search",
      label: "Search",
      params: [{ id: "goodSuffix", label: "Good suffix", kind: "toggle", default: false }],
      code: (p) => (p.goodSuffix ? "search-gs" : "search"),
      run(s, p) {
        const useGood = p.goodSuffix === true;
        const { positions, comparisons, shifts } = bmSearch(s.text, s.pattern, useGood);
        return { frames: searchFrames(s.text, s.pattern, useGood), state: s, result: `${matchResult(positions, comparisons)}, ${plural(shifts.length, "shift")} tried` };
      },
    },
  ],
  code: CODE,
  practice: [
    {
      id: "last-occurrence",
      label: "Last-occurrence table",
      generate(rng, difficulty): VizQuestion {
        const m = difficulty === 1 ? 4 : difficulty === 2 ? 5 : 6;
        const alphabet = difficulty === 3 ? "abcd" : "abc";
        let p = randomWord(rng, m, alphabet);
        // make sure some letter repeats, so the "last" part matters
        if (new Set(p).size === p.length) p = p.slice(0, m - 1) + p[0];
        const last = lastTable(p);
        const absent = alphabet.split("").filter((c) => last[c] === undefined);
        const repeated = Object.keys(last).filter((c) => p.indexOf(c) !== last[c]);
        const c = difficulty === 2 && absent.length && rng.chance(0.4) ? rng.pick(absent) : rng.pick(repeated.length ? repeated : Object.keys(last));
        const v = lastOf(last, c);
        return {
          kind: "number",
          prompt: `In the Boyer-Moore last-occurrence table for **${p}**, what is last[${c}]? Indexes start at 0; a letter not in the pattern gets -1.`,
          answer: v,
          explanation: v < 0 ? `${c} does not appear in ${p}, so last[${c}] = -1: a mismatch on ${c} lets the pattern jump right past it.` : `Scanning left to right, the last ${c} in ${p} is at index ${v}, so last[${c}] = ${v}. Earlier copies are overwritten.`,
          data: { pattern: p, c },
        };
      },
    },
    {
      id: "bad-shift",
      label: "Shift after a mismatch",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 9 : 12;
        const m = difficulty === 1 ? 3 : 4;
        let c = pickCase(rng, n, m, "abcd");
        let misses = bmSearch(c.text, c.pattern, false).misses;
        for (let k = 0; k < 10 && !misses.length; k++) {
          c = pickCase(rng, n, m, "abcd");
          misses = bmSearch(c.text, c.pattern, false).misses;
        }
        if (!misses.length) {
          c = { text: "abcabdabcabd", pattern: "abd" };
          misses = bmSearch(c.text, c.pattern, false).misses;
        }
        const pref = difficulty === 3 ? misses.filter((x) => x.j < m - 1) : misses;
        const x = rng.pick(pref.length ? pref : misses);
        const l = lastOf(lastTable(c.pattern), x.c);
        return {
          kind: "number",
          prompt: `Boyer-Moore (bad-character rule only) has pattern **${c.pattern}** at shift ${x.s} under **${c.text}** and mismatches at pat[${x.j}] against text letter ${x.c}. How many places does the pattern slide?`,
          answer: x.shift,
          explanation:
            l < 0
              ? `${x.c} is not in the pattern, so no shift that still covers it can match: slide j + 1 = ${x.j + 1}.`
              : l < x.j
                ? `last[${x.c}] = ${l}. Sliding j - last = ${x.j} - ${l} = ${x.shift} puts the pattern's last ${x.c} under the text's ${x.c}.`
                : `last[${x.c}] = ${l} is right of j = ${x.j}, so j - last = ${x.j - l} would move backwards: slide 1 instead.`,
          frame: { ...alignGrid(c.text, c.pattern, { shift: x.s, matched: fromTo(x.j + 1, m), miss: x.j }), vars: { last: tableText(c.pattern) }, note: `Mismatch at pat[${x.j}].` },
          data: { ...c, s: x.s, j: x.j },
        };
      },
    },
    {
      id: "comparisons",
      label: "Total comparisons",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 8 : difficulty === 2 ? 11 : 14;
        const m = difficulty === 1 ? 3 : 4;
        const c = pickCase(rng, n, m, difficulty === 3 ? "abcd" : "abc");
        const { comparisons, shifts } = bmSearch(c.text, c.pattern, false);
        return {
          kind: "number",
          prompt: `Boyer-Moore with the bad-character rule (and a slide of 1 after a match) looks for **${c.pattern}** in **${c.text}**. How many letter comparisons does it make?`,
          answer: comparisons,
          explanation: `It tries the shifts ${shifts.join(", ")} (${shifts.length} of the ${n - m + 1} brute force would try), comparing right to left at each until a mismatch or a full match: ${comparisons} comparisons in all.`,
          frame: view(c),
          data: { ...c },
        };
      },
    },
    {
      id: "good-suffix",
      label: "Good-suffix shift",
      generate(rng, difficulty): VizQuestion {
        const m = difficulty === 1 ? 4 : difficulty === 2 ? 5 : 6;
        const p = randomWord(rng, m, "ab");
        const js = Array.from({ length: m - 1 }, (_, j) => j);
        const interesting = js.filter((j) => goodShift(p, j) < m);
        const j = difficulty > 1 && interesting.length ? rng.pick(interesting) : rng.pick(js);
        const g = goodShift(p, j);
        const suffix = p.slice(j + 1);
        return {
          kind: "number",
          prompt: `Pattern **${p}**: the last ${suffix.length} letter${suffix.length === 1 ? "" : "s"} (${suffix}) matched, then pat[${j}] = ${p[j]} failed. How far does the strong good-suffix rule slide the pattern?`,
          answer: g,
          explanation:
            g < m
              ? `Slide until the letters that land over ${suffix} agree with it and the letter landing over the mismatch is not ${p[j]}. The first slide where both hold is ${g}.`
              : `No smaller slide keeps ${suffix} (or the part of it still under the pattern) matching with a letter other than ${p[j]} before it, so the pattern moves its whole length, ${m}.`,
          data: { pattern: p, j },
        };
      },
    },
  ],
});
