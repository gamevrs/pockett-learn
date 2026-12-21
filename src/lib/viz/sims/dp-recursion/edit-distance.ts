import type { CellTone } from "../../../../learn/widgets/iv/model.ts";
import { defineSim, type Parsed, type Rng, type VizFrame, type VizInput, type VizPreset, type VizQuestion } from "../../types.ts";

/**
 * Edit (Levenshtein) distance: the fewest single-letter inserts, deletes and replacements that turn word a into word b.
 * D[i][j] is the distance from the first i letters of a to the first j letters of b. After the fill, a walk back from
 * the corner reads off one cheapest edit script; it prefers keep, then replace, then delete, then insert.
 *
 * Grid layout: row 0 holds b's letters, column 0 holds a's letters, so table cell (i, j) is grid cell (i + 1, j + 1).
 * The edit script is drawn as an array: a kept letter, "k→s" (replace), "−t" (delete) and "+g" (insert).
 */

type State = { a: string; b: string };
type Cell = { r: number; c: number; tone: CellTone };
type Edit = { kind: "keep" | "replace" | "delete" | "insert"; from?: string; to?: string };

const MAX_LEN = 8;

const CODE = {
  edit: [
    "fill D[i][0] = i and D[0][j] = j",
    "for i = 1 to len(a):",
    "  for j = 1 to len(b):",
    "    if a[i] == b[j]:",
    "      D[i][j] = D[i-1][j-1]   (keep the letter)",
    "    else:",
    "      D[i][j] = 1 + min(D[i-1][j-1], D[i-1][j], D[i][j-1])",
    "walk back from D[len(a)][len(b)]:",
    "  up-left: keep or replace; up: delete a[i]",
    "  left: insert b[j]",
  ],
};

const fail = <V>(error: string): Parsed<V> => ({ ok: false, error });

/** Two words separated by a comma or space ("-" is the empty word). */
function wordPairInput(o: { maxLen: number; randomAlphabet: string; randomLen: [number, number]; default: string; presets: VizPreset[] }): VizInput<[string, string]> {
  return {
    kind: "string",
    label: "From, to",
    help: `Two words of up to ${o.maxLen} lowercase letters, separated by a comma: the first is turned into the second. Write - for an empty word.`,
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
        const w = p === "-" ? "" : p.toLowerCase();
        if (w.length > o.maxLen) return fail(`Keep each word to ${o.maxLen} letters (“${p}” has ${w.length}).`);
        for (const ch of w) if (ch < "a" || ch > "z") return fail(`“${ch}” is not allowed: use letters a to z.`);
        words.push(w);
      }
      return { ok: true, value: [words[0], words[1]] };
    },
  };
}

/** The distance table, no frames. */
export function editTable(a: string, b: string): number[][] {
  const D = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) D[i][j] = a[i - 1] === b[j - 1] ? D[i - 1][j - 1] : 1 + Math.min(D[i - 1][j - 1], D[i - 1][j], D[i][j - 1]);
  return D;
}

type Step = { i: number; j: number; edit: Edit };

/** The walk back from the corner: one edit per step, keep first, then replace, delete, insert. */
function walkBack(a: string, b: string, D: number[][]): Step[] {
  let i = a.length;
  let j = b.length;
  const steps: Step[] = [];
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && a[i - 1] === b[j - 1] && D[i][j] === D[i - 1][j - 1]) {
      steps.push({ i, j, edit: { kind: "keep", from: a[i - 1] } });
      i--;
      j--;
    } else if (i > 0 && j > 0 && D[i][j] === D[i - 1][j - 1] + 1) {
      steps.push({ i, j, edit: { kind: "replace", from: a[i - 1], to: b[j - 1] } });
      i--;
      j--;
    } else if (i > 0 && D[i][j] === D[i - 1][j] + 1) {
      steps.push({ i, j, edit: { kind: "delete", from: a[i - 1] } });
      i--;
    } else {
      steps.push({ i, j, edit: { kind: "insert", to: b[j - 1] } });
      j--;
    }
  }
  return steps;
}

const editText = (e: Edit) => (e.kind === "keep" ? e.from! : e.kind === "replace" ? `${e.from}→${e.to}` : e.kind === "delete" ? `−${e.from}` : `+${e.to}`);

function grid(a: string, b: string, D: (number | null)[][], ask?: (i: number, j: number) => boolean): (number | string)[][] {
  const g: (number | string)[][] = [["", "", ...b.split("")]];
  for (let i = 0; i <= a.length; i++) g.push([i === 0 ? "" : a[i - 1], ...D[i].map((v, j) => (ask?.(i, j) ? "?" : (v ?? "")))]);
  return g;
}

const edgeTable = (a: string, b: string): (number | null)[][] => Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : null)));

const at = (i: number, j: number, tone: CellTone): Cell => ({ r: i + 1, c: j + 1, tone });
const rowHead = (i: number): Cell => ({ r: i + 1, c: 0, tone: "active" });
const colHead = (j: number): Cell => ({ r: 0, c: j + 1, tone: "active" });

function summary(edits: Edit[]): string {
  const count = (k: Edit["kind"]) => edits.filter((e) => e.kind === k).length;
  const parts = (["replace", "delete", "insert"] as const).filter((k) => count(k)).map((k) => `${count(k)} ${k}`);
  return parts.length ? parts.join(", ") : "no edits";
}

function editFrames(a: string, b: string): { frames: VizFrame[]; distance: number; edits: Edit[] } {
  const m = a.length;
  const n = b.length;
  const D = edgeTable(a, b);
  const frames: VizFrame[] = [];
  frames.push({
    grid: grid(a, b, D),
    line: 1,
    vars: { from: a || "(empty)", to: b || "(empty)" },
    note: "Column 0: deleting i letters turns a prefix into nothing. Row 0: inserting j letters builds a prefix from nothing.",
  });
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const x = a[i - 1];
      const y = b[j - 1];
      const vars = { i, j, "a[i]": x, "b[j]": y };
      const d = D[i - 1][j - 1] as number;
      if (x === y) {
        D[i][j] = d;
        frames.push({ grid: grid(a, b, D), cells: [at(i, j, "active"), at(i - 1, j - 1, "path"), rowHead(i), colHead(j)], vars, line: 5, note: `${x} = ${y}: this letter needs no edit, so the cost is the same as up-left: ${d}.` });
      } else {
        const up = D[i - 1][j] as number;
        const left = D[i][j - 1] as number;
        const v = 1 + Math.min(d, up, left);
        D[i][j] = v;
        frames.push({
          grid: grid(a, b, D),
          cells: [at(i, j, "active"), at(i - 1, j - 1, "path"), at(i - 1, j, "path"), at(i, j - 1, "path"), rowHead(i), colHead(j)],
          vars,
          line: 7,
          note: `${x} ≠ ${y}: pay one edit on top of the cheapest of replace (up-left ${d}), delete (up ${up}) and insert (left ${left}): ${v}.`,
        });
      }
    }
  }
  const full = D as number[][];
  const distance = full[m][n];
  const steps = walkBack(a, b, full);
  const edits: Edit[] = [];
  const path: Cell[] = [];
  const roleOf = (es: Edit[]) => ({
    sorted: es.flatMap((e, k) => (e.kind === "keep" ? [k] : [])),
    swap: es.flatMap((e, k) => (e.kind === "replace" ? [k] : [])),
    removed: es.flatMap((e, k) => (e.kind === "delete" ? [k] : [])),
    pivot: es.flatMap((e, k) => (e.kind === "insert" ? [k] : [])),
  });
  frames.push({ grid: grid(a, b, D), cells: [at(m, n, "active")], vars: { distance, edits: "–" }, line: 8, note: m === 0 && n === 0 ? "Both words are empty: they are already equal, distance 0." : `The corner says ${distance} edit${distance === 1 ? "" : "s"}. Walk back to see which ones: each step undoes one letter of a or b.` });
  for (const s of steps) {
    edits.unshift(s.edit);
    const e = s.edit;
    const here = at(s.i, s.j, "active");
    const note =
      e.kind === "keep"
        ? `${e.from} = ${e.from} and the cost didn't rise from up-left: keep ${e.from}.`
        : e.kind === "replace"
          ? `Up-left is one less: replace ${e.from} with ${e.to}.`
          : e.kind === "delete"
            ? `Up is one less: delete ${e.from} from the first word.`
            : `Left is one less: insert ${e.to}.`;
    frames.push({ grid: grid(a, b, D), cells: [here, ...path], array: edits.map(editText), roles: roleOf(edits), vars: { distance, edits: summary(edits) }, line: e.kind === "insert" ? 10 : 9, note });
    path.push(at(s.i, s.j, "path"));
  }
  const final = m === 0 && n === 0 ? "Nothing to do: distance 0." : `${a || "(empty)"} → ${b || "(empty)"} in ${distance} edit${distance === 1 ? "" : "s"}: ${summary(edits)}. Read the script left to right.`;
  frames.push({ grid: grid(a, b, D), cells: [...path, at(0, 0, "path")], ...(edits.length ? { array: edits.map(editText), roles: roleOf(edits) } : {}), vars: { distance, edits: summary(edits) }, note: final });
  return { frames, distance, edits };
}

const randWord = (rng: Rng, len: number, alphabet: string) => Array.from({ length: len }, () => rng.pick(alphabet.split(""))).join("");

/** Two different random words. */
function wordPair(rng: Rng, lens: [number, number], alphabet: string): [string, string] {
  for (let t = 0; t < 20; t++) {
    const a = randWord(rng, lens[0], alphabet);
    const b = randWord(rng, lens[1], alphabet);
    if (a !== b) return [a, b];
  }
  return ["kitten", "sitting"];
}

const view = (s: State): VizFrame => ({
  grid: grid(s.a, s.b, edgeTable(s.a, s.b)),
  note: `Turn ${s.a || "(empty)"} into ${s.b || "(empty)"}: one cell per pair of prefixes. Press Run to fill the table.`,
});

export default defineSim<State, [string, string]>({
  slug: "edit-distance",
  title: "Edit distance",
  category: "dp-recursion",
  summary: "Fill the Levenshtein table, then walk back to read off the cheapest list of edits.",
  intro:
    "The edit distance counts the fewest single-letter edits (insert, delete or replace) that turn the first word into the second. Cell (i, j) is the distance between the first i letters of the left word and the first j letters of the top word.\n\nThe filled cell is being worked out from the outlined cells. When the letters match, the cost carries over from up-left for free; otherwise it is one more than the cheapest neighbour. The walk back from the corner builds the edit script below the table: a plain letter is kept, k→s is a replace, −t a delete and +g an insert.",
  kind: "algorithm",
  keywords: ["levenshtein", "edit distance", "spell check", "diff", "dynamic programming", "alignment"],
  complexity: [
    { label: "Time", value: "O(m · n)", note: "One constant-time step per table cell." },
    { label: "Space", value: "O(m · n)", note: "The whole table, for the walk back. Two rows are enough for the distance alone." },
    { label: "Walk back", value: "O(m + n)", note: "Each step moves up, left or both." },
  ],
  input: wordPairInput({
    maxLen: MAX_LEN,
    randomAlphabet: "abcd",
    randomLen: [3, 6],
    default: "kitten, sitting",
    presets: [
      { label: "kitten to sitting", text: "kitten, sitting" },
      { label: "Same word", text: "level, level" },
      { label: "Nothing alike", text: "abc, xyz" },
      { label: "Insert only", text: "cat, cats" },
      { label: "From nothing", text: "-, code" },
      { label: "Swapped letters", text: "form, from" },
    ],
  }),
  init: ([a, b]) => ({ a, b }),
  view,
  snapshot: (s) => [s.a, s.b],
  ops: [
    {
      id: "edit",
      label: "Run",
      run(s) {
        const { frames, distance, edits } = editFrames(s.a, s.b);
        return { frames, state: s, result: `distance ${distance}: ${edits.map(editText).join(" ") || "nothing to do"}` };
      },
    },
  ],
  code: CODE,
  practice: [
    {
      id: "distance",
      label: "Edit distance",
      generate(rng, difficulty): VizQuestion {
        const [a, b] = difficulty === 1 ? wordPair(rng, [3, 4], "abc") : difficulty === 2 ? wordPair(rng, [4, 5], "abcd") : wordPair(rng, [6, 6], "abcd");
        const D = editTable(a, b);
        const edits = walkBack(a, b, D)
          .map((s) => s.edit)
          .reverse();
        const d = D[a.length][b.length];
        return {
          kind: "number",
          prompt: `How many single-letter edits (insert, delete or replace) does it take, at least, to turn **${a}** into **${b}**?`,
          answer: d,
          explanation: `Fill the table: a match copies up-left, a mismatch is 1 + the cheapest of its three neighbours. The corner is ${d}; one cheapest script is ${edits.map(editText).join(" ")}.`,
          frame: { grid: grid(a, b, edgeTable(a, b)), note: "The table with row 0 and column 0 filled." },
          data: { a, b },
        };
      },
    },
    {
      id: "cell",
      label: "Fill one cell",
      generate(rng, difficulty): VizQuestion {
        const [a, b] = difficulty === 1 ? wordPair(rng, [3, 4], "abc") : difficulty === 2 ? wordPair(rng, [4, 5], "abcd") : wordPair(rng, [6, 7], "abcd");
        const full = editTable(a, b);
        const i = rng.int(difficulty === 1 ? 1 : 2, a.length);
        const j = rng.int(difficulty === 1 ? 1 : 2, b.length);
        const D = edgeTable(a, b);
        for (let p = 1; p <= a.length; p++) for (let q = 1; q <= b.length; q++) if (p < i || (p === i && q < j)) D[p][q] = full[p][q];
        const x = a[i - 1];
        const y = b[j - 1];
        const why =
          x === y
            ? `${x} = ${y}, so no edit is needed here: copy up-left, ${full[i][j]}.`
            : `${x} ≠ ${y}, so it is 1 + the smallest of up-left (${full[i - 1][j - 1]}), up (${full[i - 1][j]}) and left (${full[i][j - 1]}): ${full[i][j]}.`;
        return {
          kind: "number",
          prompt: `The table for turning **${a}** (down) into **${b}** (across) is filled row by row up to the highlighted cell, row ${x}, column ${y}. What number goes there?`,
          answer: full[i][j],
          explanation: why,
          frame: { grid: grid(a, b, D, (p, q) => p === i && q === j), cells: [at(i, j, "active")], note: "Fill the highlighted cell." },
          data: { a, b, i, j },
        };
      },
    },
    {
      id: "row",
      label: "Fill a whole row",
      generate(rng, difficulty): VizQuestion {
        const [a, b] = difficulty === 1 ? wordPair(rng, [3, 4], "abc") : difficulty === 2 ? wordPair(rng, [4, 5], "abcd") : wordPair(rng, [5, 6], "abcde");
        const full = editTable(a, b);
        const i = difficulty === 1 ? rng.int(1, 2) : rng.int(2, a.length);
        const D = edgeTable(a, b);
        for (let p = 1; p < i; p++) for (let q = 1; q <= b.length; q++) D[p][q] = full[p][q];
        const row = full[i];
        return {
          kind: "text",
          prompt: `The table for turning **${a}** into **${b}** is filled down to the row above letter **${a[i - 1]}** (row ${i}). Type row ${i}, from column 0 to the end, separated by spaces.`,
          answer: [row.join(" "), row.join(", ")],
          explanation: `Column 0 is ${i} (delete ${i} letters). Then left to right, a match copies up-left and a mismatch is 1 + the smallest of up-left, up and left: ${row.join(" ")}.`,
          frame: { grid: grid(a, b, D, (p, q) => p === i && q > 0), cells: row.map((_, q) => at(i, q, "active")), note: `Fill row ${i}.` },
          data: { a, b, i },
        };
      },
    },
  ],
});
