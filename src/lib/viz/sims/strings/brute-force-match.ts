import { defineSim, type Rng, type VizFrame, type VizQuestion } from "../../types.ts";
import { alignGrid, listAnd, matchResult, plural, randomWord, textPatternInput, type TextPattern } from "./_match.ts";

/**
 * Brute-force (naive) string matching: try every shift of the pattern under the text and compare left to right
 * until a mismatch or a full match. Every comparison is one frame, so the cost is easy to count.
 */

type State = TextPattern;

const CODE = [
  "for s = 0 to n - m:",
  "  j = 0",
  "  while j < m and text[s + j] == pat[j]:",
  "    j = j + 1",
  "  if j == m: report a match at s",
  "done: every shift has been tried",
];

/** The plain algorithm: match positions, total comparisons and comparisons per shift. */
export function bruteMatch(text: string, pattern: string) {
  const n = text.length;
  const m = pattern.length;
  const positions: number[] = [];
  const perShift: number[] = [];
  let comparisons = 0;
  for (let s = 0; s + m <= n; s++) {
    let j = 0;
    let here = 0;
    while (j < m) {
      here++;
      if (text[s + j] !== pattern[j]) break;
      j++;
    }
    comparisons += here;
    perShift.push(here);
    if (j === m) positions.push(s);
  }
  return { positions, comparisons, perShift };
}

const range = (k: number) => Array.from({ length: k }, (_, i) => i);

function searchFrames(text: string, pattern: string): VizFrame[] {
  const n = text.length;
  const m = pattern.length;
  const frames: VizFrame[] = [];
  const found: number[] = [];
  let comparisons = 0;
  const vars = (s: number | string, j: number | string) => ({ s, j, comparisons, matches: found.length });
  if (m > n) {
    frames.push({ ...alignGrid(text, pattern, { shift: 0 }), vars: vars("–", "–"), line: 6, note: `The pattern (${m} letters) is longer than the text (${n}), so there is no shift to try: no match.` });
    return frames;
  }
  frames.push({ ...alignGrid(text, pattern, { shift: 0 }), vars: vars(0, 0), line: 1, note: `Try every shift from 0 to ${n - m}. At each one, compare left to right and stop at the first mismatch.` });
  for (let s = 0; s + m <= n; s++) {
    let j = 0;
    while (j < m) {
      comparisons++;
      const a = text[s + j];
      const b = pattern[j];
      const head = j === 0 ? `Shift ${s}: ` : "";
      if (a === b) {
        frames.push({
          ...alignGrid(text, pattern, { shift: s, matched: range(j), hit: j, found }),
          vars: vars(s, j),
          line: 3,
          note: `${head}text[${s + j}] = ${a} matches pat[${j}] = ${b}${j + 1 < m ? ", so compare the next pair." : "."}`,
        });
        j++;
      } else {
        frames.push({
          ...alignGrid(text, pattern, { shift: s, matched: range(j), miss: j, found }),
          vars: vars(s, j),
          line: 3,
          note: `${head}text[${s + j}] = ${a} but pat[${j}] = ${b}: a mismatch, so shift ${s} fails.${s + m < n ? " Slide the pattern one place right." : ""}`,
        });
        break;
      }
    }
    if (j === m) {
      found.push(s);
      frames.push({ ...alignGrid(text, pattern, { shift: s, whole: true, found }), vars: vars(s, j), line: 5, note: `All ${m} characters match: the pattern occurs at ${s}.` });
    }
  }
  frames.push({
    ...alignGrid(text, pattern, { shift: 0, hidePattern: true, found }),
    vars: vars("–", "–"),
    line: 6,
    note: found.length
      ? `Found at ${listAnd(found)} after ${plural(comparisons, "comparison")} over ${plural(n - m + 1, "shift")}.`
      : `No match: all ${plural(n - m + 1, "shift")} failed, after ${plural(comparisons, "comparison")}.`,
  });
  return frames;
}

/** A text with the pattern in it at least once (most of the time), over a small alphabet so near-misses happen. */
function pickCase(rng: Rng, n: number, m: number, alphabet: string): TextPattern {
  const text = randomWord(rng, n, alphabet);
  if (rng.chance(0.75)) {
    const s = rng.int(0, n - m);
    return { text, pattern: text.slice(s, s + m) };
  }
  return { text, pattern: randomWord(rng, m, alphabet) };
}

const sizes = (d: 1 | 2 | 3) => (d === 1 ? { n: 6, m: 2, alphabet: "ab" } : d === 2 ? { n: 8, m: 3, alphabet: "abc" } : { n: 11, m: 3, alphabet: "ab" });

const view = (s: State): VizFrame => ({
  ...alignGrid(s.text, s.pattern, { shift: 0 }),
  note:
    s.pattern.length > s.text.length
      ? `The pattern is longer than the text, so it cannot occur.`
      : `Text of ${s.text.length}, pattern of ${s.pattern.length}: ${plural(s.text.length - s.pattern.length + 1, "shift")} to try. Press Search.`,
});

export default defineSim<State, TextPattern>({
  slug: "brute-force-match",
  title: "Brute-force string matching",
  category: "strings",
  summary: "Slide the pattern under the text one place at a time and compare letter by letter.",
  intro:
    "The top row is the text and the row under it is the pattern, lined up at the current **shift**. At each shift the letters are compared left to right; the first mismatch ends that shift and the pattern slides one place right.\n\nA green pair matched just now and a red dashed pair is a mismatch; lightly tinted letters already matched at this shift. A green index in the top row is where a match starts.",
  kind: "algorithm",
  keywords: ["naive string matching", "substring search", "pattern matching", "strstr", "indexOf"],
  complexity: [
    { label: "Worst case", value: "O(n·m)", note: "Like aaaa…ab in aaaa…a: almost every shift compares the whole pattern." },
    { label: "Typical text", value: "O(n)", note: "Most shifts fail on the first or second letter." },
    { label: "Extra space", value: "O(1)" },
  ],
  input: textPatternInput({
    maxText: 16,
    maxPattern: 8,
    default: "abacabadabac abac",
    presets: [
      { label: "Two matches", text: "abacabadabac abac" },
      { label: "Worst case (many near misses)", text: "aaaaaaaaab aaab" },
      { label: "Overlapping matches", text: "aaaaaa aaa" },
      { label: "No match", text: "abcabcabc abd" },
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
      run(s) {
        const { positions, comparisons } = bruteMatch(s.text, s.pattern);
        return { frames: searchFrames(s.text, s.pattern), state: s, result: matchResult(positions, comparisons) };
      },
    },
  ],
  code: { search: CODE },
  practice: [
    {
      id: "comparisons",
      label: "Total comparisons",
      generate(rng, difficulty): VizQuestion {
        const { n, m, alphabet } = sizes(difficulty);
        const c = pickCase(rng, n, m, alphabet);
        const { comparisons, perShift } = bruteMatch(c.text, c.pattern);
        return {
          kind: "number",
          prompt: `Brute force looks for **${c.pattern}** in **${c.text}**. How many letter comparisons does it make in total? A shift stops at its first mismatch.`,
          answer: comparisons,
          explanation: `Each shift compares until the first mismatch, or all ${m} letters on a match. Per shift: ${perShift.join(" + ")} = ${comparisons}.`,
          frame: view(c),
          data: { ...c },
        };
      },
    },
    {
      id: "positions",
      label: "Where the pattern occurs",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 7 : difficulty === 2 ? 9 : 12;
        const m = difficulty === 3 ? 3 : 2;
        const c = pickCase(rng, n, m, difficulty === 2 ? "abc" : "ab");
        const { positions } = bruteMatch(c.text, c.pattern);
        const answer = positions.length ? [positions.join(" ")] : ["none", "no match", "-"];
        return {
          kind: "text",
          prompt: `Type every index where **${c.pattern}** starts in **${c.text}**, separated by spaces (overlaps count). Type none if it never occurs.`,
          answer,
          explanation: positions.length
            ? `Check each shift from 0 to ${n - m}: the pattern matches in full at ${listAnd(positions)}.${difficulty === 3 ? " Matches may overlap, because every shift is tried." : ""}`
            : `Every shift from 0 to ${n - m} hits a mismatch, so the pattern never occurs.`,
          frame: view(c),
          data: { ...c },
        };
      },
    },
    {
      id: "shift-cost",
      label: "Comparisons at one shift",
      generate(rng, difficulty): VizQuestion {
        const { n, m, alphabet } = sizes(difficulty);
        const c = pickCase(rng, n, difficulty === 1 ? 3 : m + 1, alphabet);
        const { perShift } = bruteMatch(c.text, c.pattern);
        // prefer shifts that get past the first letter
        const good = perShift.map((k, s) => (k > 1 ? s : -1)).filter((s) => s >= 0);
        const s = good.length && difficulty > 1 ? rng.pick(good) : rng.int(0, perShift.length - 1);
        const k = perShift[s];
        const full = k === c.pattern.length && c.text.startsWith(c.pattern, s);
        return {
          kind: "number",
          prompt: `The pattern **${c.pattern}** sits at shift ${s} under **${c.text}**. How many comparisons does brute force make at this shift before it moves on?`,
          answer: k,
          explanation: full
            ? `All ${k} letters match, so it compares every one of them: ${k}, and reports a match at ${s}.`
            : `It compares left to right and stops at the first mismatch, which is pair ${k} (pattern index ${k - 1}): ${k} comparison${k === 1 ? "" : "s"}.`,
          frame: { ...alignGrid(c.text, c.pattern, { shift: s }), note: `Shift ${s}.` },
          data: { ...c, s },
        };
      },
    },
  ],
});
