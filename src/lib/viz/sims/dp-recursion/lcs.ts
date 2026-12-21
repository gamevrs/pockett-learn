import type { CellTone } from "../../../../learn/widgets/iv/model.ts";
import { defineSim, type Parsed, type Rng, type VizFrame, type VizInput, type VizPreset, type VizQuestion } from "../../types.ts";

/**
 * Longest common subsequence of two words. The table L[i][j] holds the LCS length of the first i letters of a and the
 * first j letters of b. It fills row by row; then a walk back from the bottom-right corner recovers one LCS. On a tie
 * the walk goes up, so when several LCSs exist this one is the one that "up first" finds.
 *
 * Grid layout: row 0 holds b's letters, column 0 holds a's letters, so table cell (i, j) is grid cell (i + 1, j + 1).
 */

type State = { a: string; b: string };
type Cell = { r: number; c: number; tone: CellTone };

const MAX_LEN = 8;

const CODE = {
  lcs: [
    "fill row 0 and column 0 with 0",
    "for i = 1 to len(a):",
    "  for j = 1 to len(b):",
    "    if a[i] == b[j]:",
    "      L[i][j] = L[i-1][j-1] + 1",
    "    else:",
    "      L[i][j] = max(L[i-1][j], L[i][j-1])",
    "walk back from L[len(a)][len(b)]:",
    "  if a[i] == b[j]: keep the letter, go up-left",
    "  else: go up if L[i-1][j] >= L[i][j-1], else left",
  ],
};

const fail = <V>(error: string): Parsed<V> => ({ ok: false, error });

/** Two words separated by a comma or space ("-" is the empty word). Built on the same rules as stringInput. */
function wordPairInput(o: { maxLen: number; alphabet: string; randomAlphabet: string; randomLen: [number, number]; default: string; presets: VizPreset[] }): VizInput<[string, string]> {
  return {
    kind: "string",
    label: "Two words",
    help: `Two words of up to ${o.maxLen} capital letters, separated by a comma. Write - for an empty word.`,
    placeholder: o.default,
    default: o.default,
    presets: o.presets,
    random(rng: Rng) {
      const word = () => Array.from({ length: rng.int(o.randomLen[0], o.randomLen[1]) }, () => rng.pick(o.randomAlphabet.split(""))).join("");
      return `${word()}, ${word()}`;
    },
    parse(text: string) {
      const parts = text.split(/[\s,;]+/).filter(Boolean);
      if (parts.length !== 2) return fail(parts.length < 2 ? "Type two words, separated by a comma." : `Type exactly two words (you have ${parts.length}).`);
      const words: string[] = [];
      for (const p of parts) {
        const w = p === "-" ? "" : p.toUpperCase();
        if (w.length > o.maxLen) return fail(`Keep each word to ${o.maxLen} letters (“${p}” has ${w.length}).`);
        for (const ch of w) if (!o.alphabet.includes(ch)) return fail(`“${ch}” is not allowed: use letters A to Z.`);
        words.push(w);
      }
      return { ok: true, value: [words[0], words[1]] };
    },
  };
}

/** The LCS length table, no frames. */
export function lcsTable(a: string, b: string): number[][] {
  const L = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) L[i][j] = a[i - 1] === b[j - 1] ? L[i - 1][j - 1] + 1 : Math.max(L[i - 1][j], L[i][j - 1]);
  return L;
}

type Step = { i: number; j: number; kind: "match" | "up" | "left" };

/** The walk back from the corner (ties go up) and the LCS it spells. */
function walkBack(a: string, b: string, L: number[][]): { steps: Step[]; lcs: string; end: { i: number; j: number } } {
  let i = a.length;
  let j = b.length;
  const steps: Step[] = [];
  let lcs = "";
  while (i > 0 && j > 0) {
    if (a[i - 1] === b[j - 1]) {
      steps.push({ i, j, kind: "match" });
      lcs = a[i - 1] + lcs;
      i--;
      j--;
    } else if (L[i - 1][j] >= L[i][j - 1]) {
      steps.push({ i, j, kind: "up" });
      i--;
    } else {
      steps.push({ i, j, kind: "left" });
      j--;
    }
  }
  return { steps, lcs, end: { i, j } };
}

/** Every distinct LCS (small words only: practice uses it to accept any right answer). */
function allLcs(a: string, b: string, L: number[][]): string[] {
  const memo = new Map<string, Set<string>>();
  const go = (i: number, j: number): Set<string> => {
    const key = `${i},${j}`;
    const hit = memo.get(key);
    if (hit) return hit;
    let out: Set<string>;
    if (i === 0 || j === 0) out = new Set([""]);
    else if (a[i - 1] === b[j - 1]) out = new Set([...go(i - 1, j - 1)].map((s) => s + a[i - 1]));
    else {
      out = new Set<string>();
      if (L[i - 1][j] === L[i][j]) for (const s of go(i - 1, j)) out.add(s);
      if (L[i][j - 1] === L[i][j]) for (const s of go(i, j - 1)) out.add(s);
    }
    memo.set(key, out);
    return out;
  };
  return [...go(a.length, b.length)].sort();
}

/** The table as a grid with letter headers. `L[i][j] === null` is a cell not filled yet; `ask` shows "?" there. */
function grid(a: string, b: string, L: (number | null)[][], ask?: { i: number; j: number }): (number | string)[][] {
  const g: (number | string)[][] = [["", "", ...b.split("")]];
  for (let i = 0; i <= a.length; i++) g.push([i === 0 ? "" : a[i - 1], ...L[i].map((v, j) => (ask && ask.i === i && ask.j === j ? "?" : (v ?? "")))]);
  return g;
}

/** A table with row 0 and column 0 filled and everything else empty. */
const emptyTable = (a: string, b: string): (number | null)[][] => Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i === 0 || j === 0 ? 0 : null)));

const at = (i: number, j: number, tone: CellTone): Cell => ({ r: i + 1, c: j + 1, tone });
const rowHead = (i: number, tone: CellTone): Cell => ({ r: i + 1, c: 0, tone });
const colHead = (j: number, tone: CellTone): Cell => ({ r: 0, c: j + 1, tone });

function lcsFrames(a: string, b: string): { frames: VizFrame[]; lcs: string } {
  const m = a.length;
  const n = b.length;
  const L = emptyTable(a, b);
  const frames: VizFrame[] = [];
  frames.push({
    grid: grid(a, b, L),
    line: 1,
    vars: { a: a || "(empty)", b: b || "(empty)" },
    note: "Row 0 and column 0 stand for an empty prefix, which has nothing in common with anything: 0.",
  });
  if (m === 0 || n === 0) {
    frames.push({ grid: grid(a, b, L), cells: [at(m, n, "active")], line: 8, note: `${m === 0 && n === 0 ? "Both words are" : "One word is"} empty, so there is nothing in common: the LCS is empty.` });
    return { frames, lcs: "" };
  }
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const x = a[i - 1];
      const y = b[j - 1];
      const vars = { i, j, "a[i]": x, "b[j]": y };
      const heads = [rowHead(i, "active"), colHead(j, "active")];
      if (x === y) {
        const d = L[i - 1][j - 1] as number;
        L[i][j] = d + 1;
        frames.push({ grid: grid(a, b, L), cells: [at(i, j, "active"), at(i - 1, j - 1, "path"), ...heads], vars, line: 5, note: `${x} = ${y}: extend the best answer without both letters (up-left, ${d}) by this letter: ${d + 1}.` });
      } else {
        const up = L[i - 1][j] as number;
        const left = L[i][j - 1] as number;
        L[i][j] = Math.max(up, left);
        frames.push({
          grid: grid(a, b, L),
          cells: [at(i, j, "active"), at(i - 1, j, "path"), at(i, j - 1, "path"), ...heads],
          vars,
          line: 7,
          note: `${x} ≠ ${y}: they can't both end the LCS, so drop one of them. Up gives ${up}, left gives ${left}: keep ${Math.max(up, left)}.`,
        });
      }
    }
  }
  const full = L as number[][];
  const { steps, lcs, end } = walkBack(a, b, full);
  const path: Cell[] = [];
  const taken: Cell[] = [];
  let sofar = "";
  frames.push({ grid: grid(a, b, L), cells: [at(m, n, "active")], vars: { length: full[m][n], lcs: "–" }, line: 8, note: `The corner holds ${full[m][n]}, the LCS length of the whole words. Walk back from it to find the letters.` });
  for (const s of steps) {
    const here = at(s.i, s.j, "active");
    if (s.kind === "match") {
      sofar = a[s.i - 1] + sofar;
      taken.push(rowHead(s.i, "path"), colHead(s.j, "path"));
      frames.push({ grid: grid(a, b, L), cells: [here, ...path, ...taken], vars: { length: full[m][n], lcs: sofar }, line: 9, note: `${a[s.i - 1]} = ${b[s.j - 1]}: this cell came from up-left plus one, so ${a[s.i - 1]} is in the LCS. Go up-left.` });
    } else {
      const up = full[s.i - 1][s.j];
      const left = full[s.i][s.j - 1];
      frames.push({
        grid: grid(a, b, L),
        cells: [here, ...path, ...taken],
        vars: { length: full[m][n], lcs: sofar || "–" },
        line: 10,
        note: s.kind === "up" ? `${a[s.i - 1]} ≠ ${b[s.j - 1]}: the value came from a neighbour. Up (${up}) ≥ left (${left}), so go up.` : `${a[s.i - 1]} ≠ ${b[s.j - 1]}: the value came from a neighbour. Left (${left}) > up (${up}), so go left.`,
      });
    }
    path.push(at(s.i, s.j, "path"));
  }
  frames.push({
    grid: grid(a, b, L),
    cells: [...path, at(end.i, end.j, "path"), ...taken],
    vars: { length: lcs.length, lcs: lcs || "–" },
    note: lcs ? `Reached the edge of the table. LCS: **${lcs}** (length ${lcs.length}). Ties went up, so another LCS of the same length may exist.` : "Reached the edge of the table: no letter is shared, so the LCS is empty.",
  });
  return { frames, lcs };
}

const randWord = (rng: Rng, len: number, alphabet: string) => Array.from({ length: len }, () => rng.pick(alphabet.split(""))).join("");

/** Two random words with an LCS of at least `min` letters (a few tries, then a fixed good pair). */
function wordPair(rng: Rng, lens: [number, number], alphabet: string, min: number): [string, string] {
  for (let t = 0; t < 20; t++) {
    const a = randWord(rng, lens[0], alphabet);
    const b = randWord(rng, lens[1], alphabet);
    if (a !== b && lcsTable(a, b)[a.length][b.length] >= min) return [a, b];
  }
  return ["ABCBDAB", "BDCABA"];
}

const view = (s: State): VizFrame => ({
  grid: grid(s.a, s.b, emptyTable(s.a, s.b)),
  note: `${s.a || "(empty)"} and ${s.b || "(empty)"}: a ${s.a.length + 1} × ${s.b.length + 1} table, one cell per pair of prefixes. Press Run to fill it.`,
});

export default defineSim<State, [string, string]>({
  slug: "lcs",
  title: "Longest common subsequence",
  category: "dp-recursion",
  summary: "Fill the LCS table cell by cell, then walk back from the corner to read off the shared letters.",
  intro:
    "A subsequence keeps letters in order but may skip some: ACE is a subsequence of ABCDE. Cell (i, j) holds the length of the longest subsequence shared by the first i letters of the left word and the first j letters of the top word.\n\nThe filled cell is being worked out, from the outlined cells it reads. When the two letters match, the answer is one more than up-left; otherwise one letter is dropped and the better neighbour wins. After the fill, the walk back from the corner marks the path and the letters it keeps.",
  kind: "algorithm",
  keywords: ["lcs", "subsequence", "dynamic programming", "diff", "table", "traceback"],
  complexity: [
    { label: "Time", value: "O(m · n)", note: "One constant-time step per table cell." },
    { label: "Space", value: "O(m · n)", note: "The whole table, so the walk back can read it. Two rows are enough for the length alone." },
    { label: "Walk back", value: "O(m + n)", note: "Each step moves up, left or both." },
  ],
  input: wordPairInput({
    maxLen: MAX_LEN,
    alphabet: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
    randomAlphabet: "ABCD",
    randomLen: [4, 7],
    default: "ABCBDAB, BDCABA",
    presets: [
      { label: "Classic pair", text: "ABCBDAB, BDCABA" },
      { label: "Same word", text: "DYNAMIC, DYNAMIC" },
      { label: "Nothing shared", text: "ABC, XYZ" },
      { label: "Repeated letters", text: "AAAB, ABAA" },
      { label: "One word empty", text: "HELLO, -" },
      { label: "One letter", text: "A, BANANA" },
    ],
  }),
  init: ([a, b]) => ({ a, b }),
  view,
  snapshot: (s) => [s.a, s.b],
  ops: [
    {
      id: "lcs",
      label: "Run",
      run(s) {
        const { frames, lcs } = lcsFrames(s.a, s.b);
        return { frames, state: s, result: lcs ? `LCS ${lcs}, length ${lcs.length}` : "LCS empty, length 0" };
      },
    },
  ],
  code: CODE,
  practice: [
    {
      id: "length",
      label: "LCS length",
      generate(rng, difficulty): VizQuestion {
        const [a, b] = difficulty === 1 ? wordPair(rng, [4, 4], "ABC", 1) : difficulty === 2 ? wordPair(rng, [5, 6], "ABCD", 1) : wordPair(rng, [7, 7], "ABCDE", 2);
        const k = lcsTable(a, b)[a.length][b.length];
        return {
          kind: "number",
          prompt: `How long is the longest common subsequence of **${a}** and **${b}**?`,
          answer: k,
          explanation: `Fill the table: a match adds one to the cell up-left, a mismatch copies the larger of up and left. The bottom-right cell is ${k}${k ? `, for example ${walkBack(a, b, lcsTable(a, b)).lcs}` : ""}.`,
          frame: { grid: grid(a, b, emptyTable(a, b)), note: "The empty table." },
          data: { a, b },
        };
      },
    },
    {
      id: "cell",
      label: "Fill one cell",
      generate(rng, difficulty): VizQuestion {
        const [a, b] = difficulty === 1 ? wordPair(rng, [4, 4], "ABC", 1) : difficulty === 2 ? wordPair(rng, [5, 5], "ABCD", 1) : wordPair(rng, [6, 7], "ABCD", 2);
        const full = lcsTable(a, b);
        // difficulty 1 asks about a match half the time; later ones anywhere in the bottom half
        let i = rng.int(Math.max(1, Math.ceil(a.length / 2)), a.length);
        let j = rng.int(1, b.length);
        if (difficulty === 1 && rng.chance(0.5)) {
          const matches: [number, number][] = [];
          for (let p = 1; p <= a.length; p++) for (let q = 1; q <= b.length; q++) if (a[p - 1] === b[q - 1] && p > 1 && q > 1) matches.push([p, q]);
          if (matches.length) [i, j] = rng.pick(matches);
        }
        const L = emptyTable(a, b);
        for (let p = 1; p <= a.length; p++) for (let q = 1; q <= b.length; q++) if (p < i || (p === i && q < j)) L[p][q] = full[p][q];
        const x = a[i - 1];
        const y = b[j - 1];
        const why =
          x === y
            ? `${x} = ${y}, so the cell is one more than up-left: ${full[i - 1][j - 1]} + 1 = ${full[i][j]}.`
            : `${x} ≠ ${y}, so the cell is the larger of up (${full[i - 1][j]}) and left (${full[i][j - 1]}): ${full[i][j]}.`;
        return {
          kind: "number",
          prompt: `The table for **${a}** (down) and **${b}** (across) is filled row by row up to the highlighted cell, row ${x}, column ${y}. What number goes there?`,
          answer: full[i][j],
          explanation: why,
          frame: { grid: grid(a, b, L, { i, j }), cells: [at(i, j, "active")], note: "Fill the highlighted cell." },
          data: { a, b, i, j },
        };
      },
    },
    {
      id: "subsequence",
      label: "Name an LCS",
      generate(rng, difficulty): VizQuestion {
        const [a, b] = difficulty === 1 ? wordPair(rng, [4, 5], "ABC", 2) : difficulty === 2 ? wordPair(rng, [5, 6], "ABCD", 2) : wordPair(rng, [7, 8], "ABCD", 3);
        const L = lcsTable(a, b);
        const all = allLcs(a, b, L);
        const answer = all.flatMap((s) => [s, s.split("").join(" ")]);
        return {
          kind: "text",
          prompt: `Type a longest common subsequence of **${a}** and **${b}** (the letters, in order).`,
          answer,
          explanation: `The table's corner says ${L[a.length][b.length]} letters. Walking back, every match cell keeps its letter: ${walkBack(a, b, L).lcs}.${all.length > 1 ? ` There are ${all.length} different answers (${all.join(", ")}); any one counts.` : ""}`,
          data: { a, b },
        };
      },
    },
  ],
});
