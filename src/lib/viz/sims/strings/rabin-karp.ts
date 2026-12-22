import type { CellTone, Role } from "../../../../learn/widgets/iv/model.ts";
import { defineSim, type Rng, type VizFrame, type VizQuestion } from "../../types.ts";
import { alignGrid, listAnd, plural, randomWord, textPatternInput, type TextPattern } from "./_match.ts";

/**
 * Rabin-Karp with a deliberately small modulus so hash collisions (spurious hits) are common. Letters are worth
 * a = 1 … z = 26, a window's hash reads its letters as base-10 digits mod q, and each next window's hash is rolled
 * from the last one in O(1). Only windows whose hash equals the pattern's are compared letter by letter.
 */

type State = TextPattern;
const B = 10;

const CODE = [
  "val(a) = 1 … val(z) = 26; B = 10; high = B^(m-1) mod q",
  "hp = hash(pat); h = hash(text[0..m-1])",
  "for s = 0 to n - m:",
  "  if h == hp:",
  "    compare text[s..s+m-1] with pat letter by letter",
  "    all equal: report a match at s, else: a spurious hit",
  "  if s < n - m:",
  "    h = ((h - val(text[s])*high)*B + val(text[s+m])) mod q",
  "done",
];

export const val = (c: string) => c.charCodeAt(0) - 96;
const mod = (x: number, q: number) => ((x % q) + q) % q;

/** Horner's rule: h = (h * B + val(c)) mod q for each letter. */
export function hashOf(w: string, q: number): number {
  let h = 0;
  for (const c of w) h = (h * B + val(c)) % q;
  return h;
}
export const highOf = (m: number, q: number) => {
  let h = 1;
  for (let k = 1; k < m; k++) h = (h * B) % q;
  return h;
};
export const roll = (h: number, out: string, inc: string, high: number, q: number) => mod((mod(h - val(out) * high, q)) * B + val(inc), q);

/** The plain algorithm: matches, spurious hits, letter comparisons and every window's hash. */
export function rkSearch(text: string, p: string, q: number) {
  const n = text.length;
  const m = p.length;
  const positions: number[] = [];
  const spurious: number[] = [];
  const hashes: number[] = [];
  let comparisons = 0;
  if (m > n) return { positions, spurious, hashes, comparisons, hp: hashOf(p, q) };
  const hp = hashOf(p, q);
  const high = highOf(m, q);
  let h = hashOf(text.slice(0, m), q);
  for (let s = 0; s + m <= n; s++) {
    hashes.push(h);
    if (h === hp) {
      let j = 0;
      while (j < m) {
        comparisons++;
        if (text[s + j] !== p[j]) break;
        j++;
      }
      (j === m ? positions : spurious).push(s);
    }
    if (s + m < n) h = roll(h, text[s], text[s + m], high, q);
  }
  return { positions, spurious, hashes, comparisons, hp };
}

const range = (k: number) => Array.from({ length: k }, (_, i) => i);
const fromTo = (a: number, b: number) => Array.from({ length: Math.max(0, b - a) }, (_, i) => a + i);

function searchFrames(text: string, p: string, q: number): VizFrame[] {
  const n = text.length;
  const m = p.length;
  const frames: VizFrame[] = [];
  const found: number[] = [];
  const hashes: (number | string)[] = [];
  let comparisons = 0;
  let spurious = 0;
  const high = highOf(m, q);
  let hp: number | string = "–";
  let h: number | string = "–";
  const vars = (s: number | string) => ({ s, "hash(P)": hp, h, comparisons, spurious });
  const hrow = (tones: Record<number, CellTone> = {}, roles: Record<number, Role> = {}) => ({ label: "h", values: hashes.slice(), tones, roles });
  frames.push({
    ...alignGrid(text, p, { shift: 0, rows: [hrow()] }),
    vars: vars(0),
    line: 1,
    note: `Each letter is a number (a = 1, b = 2, …). A window's hash reads them as base-10 digits, mod ${q}. high = 10^${m - 1} mod ${q} = ${high}.`,
  });
  if (m > n) {
    frames.push({ ...alignGrid(text, p, { shift: 0, rows: [hrow()] }), vars: vars("–"), line: 9, note: `The pattern (${m} letters) is longer than the text (${n}), so there is no window to hash.` });
    return frames;
  }
  // the pattern's hash, then the first window's, by Horner's rule
  let acc = 0;
  for (let j = 0; j < m; j++) {
    const next = (acc * B + val(p[j])) % q;
    frames.push({ ...alignGrid(text, p, { shift: 0, pwindow: range(j + 1), rows: [hrow()] }), vars: { ...vars(0), "hash(P)": next }, line: 2, note: `Pattern: (${acc} × 10 + ${val(p[j])}) mod ${q} = ${next}${j === 0 ? `, the value of ${p[0]}` : ""}.` });
    acc = next;
  }
  hp = acc;
  acc = 0;
  for (let j = 0; j < m; j++) {
    const next = (acc * B + val(text[j])) % q;
    frames.push({ ...alignGrid(text, p, { shift: 0, window: range(j + 1), rows: [hrow()] }), vars: { ...vars(0), h: next }, line: 2, note: `First window: (${acc} × 10 + ${val(text[j])}) mod ${q} = ${next}.` });
    acc = next;
  }
  h = acc;
  for (let s = 0; s + m <= n; s++) {
    hashes[s] = h as number;
    const win = fromTo(s, s + m);
    if (h !== hp) {
      frames.push({ ...alignGrid(text, p, { shift: s, window: win, found, rows: [hrow({ [s]: "path" })] }), vars: vars(s), line: 4, note: `Shift ${s}: hash ${h} ≠ ${hp}, so this window can't be the pattern. Skip it without comparing letters.` });
    } else {
      frames.push({ ...alignGrid(text, p, { shift: s, window: win, found, rows: [hrow({ [s]: "active" })] }), vars: vars(s), line: 4, note: `Shift ${s}: hash ${h} = ${hp}. Equal hashes don't prove equal strings, so check the letters.` });
      let j = 0;
      while (j < m) {
        comparisons++;
        const same = text[s + j] === p[j];
        frames.push({
          ...alignGrid(text, p, { shift: s, matched: range(j), ...(same ? { hit: j } : { miss: j }), found, rows: [hrow({ [s]: "active" })] }),
          vars: vars(s),
          line: 5,
          note: same ? `text[${s + j}] = ${text[s + j]} matches pat[${j}].` : `text[${s + j}] = ${text[s + j]} but pat[${j}] = ${p[j]}.`,
        });
        if (!same) break;
        j++;
      }
      if (j === m) {
        found.push(s);
        frames.push({ ...alignGrid(text, p, { shift: s, whole: true, found, rows: [hrow({}, { [s]: "found" })] }), vars: vars(s), line: 6, note: `All ${m} letters match: the pattern occurs at ${s}.` });
      } else {
        spurious++;
        frames.push({ ...alignGrid(text, p, { shift: s, matched: range(j), miss: j, found, rows: [hrow({}, { [s]: "removed" })] }), vars: vars(s), line: 6, note: `A spurious hit: the hashes collide (both ${hp} mod ${q}) but the strings differ. A bigger q makes this rarer.` });
      }
    }
    if (s + m < n) {
      const out = text[s];
      const inc = text[s + m];
      const before = h as number;
      h = roll(before, out, inc, high, q);
      frames.push({
        ...alignGrid(text, p, { shift: s + 1, window: fromTo(s + 1, s + m + 1), found, rows: [hrow()] }),
        vars: vars(s + 1),
        line: 8,
        note: `Roll: drop ${out} (${val(out)}), add ${inc} (${val(inc)}): ((${before} − ${val(out)}×${high}) × 10 + ${val(inc)}) mod ${q} = ${h}.`,
      });
    }
  }
  frames.push({
    ...alignGrid(text, p, { shift: 0, hidePattern: true, found, rows: [hrow(Object.fromEntries(hashes.flatMap((x, i) => (x === hp ? [] : [[i, "done"]]))) as Record<number, CellTone>, Object.fromEntries(hashes.flatMap((x, i) => (x === hp ? [[i, found.includes(i) ? "found" : "removed"]] : []))) as Record<number, Role>)] }),
    vars: vars("–"),
    line: 9,
    note: `${found.length ? `Found at ${listAnd(found)}` : "No match"}; ${plural(spurious, "spurious hit")}, ${plural(comparisons, "letter comparison")} for ${plural(n - m + 1, "window")}.`,
  });
  return frames;
}

const MODS = [
  { value: "7", label: "7" },
  { value: "11", label: "11" },
  { value: "13", label: "13" },
  { value: "101", label: "101" },
];

const view = (s: State): VizFrame => ({
  ...alignGrid(s.text, s.pattern, { shift: 0 }),
  note: `Hash every window of ${s.pattern.length} letters and compare letters only where the hash equals the pattern's.`,
});

const steps = (w: string, q: number) => {
  let h = 0;
  return w
    .split("")
    .map((c) => {
      const next = (h * B + val(c)) % q;
      const line = `(${h} × 10 + ${val(c)}) mod ${q} = ${next}`;
      h = next;
      return line;
    })
    .join(", ");
};

function pickCase(rng: Rng, n: number, m: number): TextPattern {
  const text = randomWord(rng, n, "abc");
  const s = rng.int(0, n - m);
  return { text, pattern: rng.chance(0.6) ? text.slice(s, s + m) : randomWord(rng, m, "abc") };
}

export default defineSim<State, TextPattern>({
  slug: "rabin-karp",
  title: "Rabin-Karp",
  category: "strings",
  summary: "Hash every window with a rolling hash and check letters only when the hashes agree.",
  intro:
    "Each letter is a number (a = 1 … z = 26) and a window's hash reads its letters as base-10 digits, mod a small prime q. The next window's hash is **rolled** from the last in one step: take off the leaving letter, shift a digit, add the new one.\n\nThe **h** row holds each window's hash. Only a window whose hash equals the pattern's is compared letter by letter; if the letters differ, that is a **spurious hit** (a red dashed hash). Try q = 7 to see many, and q = 101 to see them vanish.",
  kind: "algorithm",
  keywords: ["rabin karp", "rolling hash", "polynomial hash", "spurious hit", "hash collision", "fingerprint"],
  complexity: [
    { label: "Expected", value: "O(n + m)", note: "With a large prime, spurious hits are rare." },
    { label: "Worst case", value: "O(n·m)", note: "If every window collides, every window is compared letter by letter." },
    { label: "Each roll", value: "O(1)", note: "One subtraction, two multiplications and one addition, mod q, whatever the window's length." },
  ],
  input: textPatternInput({
    maxText: 16,
    maxPattern: 6,
    default: "cabbacabcab cab",
    presets: [
      { label: "Matches and collisions", text: "cabbacabcab cab" },
      { label: "All one letter", text: "aaaaaaaa aaa" },
      { label: "No match", text: "abcabcabca cba" },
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
      params: [{ id: "q", label: "Modulus q", kind: "choice", options: MODS, default: "13" }],
      run(s, p) {
        const q = Number(p.q);
        const r = rkSearch(s.text, s.pattern, q);
        const head = r.positions.length ? `${plural(r.positions.length, "match", "matches")} (at ${r.positions.join(", ")})` : "no match";
        return { frames: searchFrames(s.text, s.pattern, q), state: s, result: `${head}, ${plural(r.spurious.length, "spurious hit")}, ${plural(r.comparisons, "comparison")}` };
      },
    },
  ],
  code: { search: CODE },
  practice: [
    {
      id: "hash",
      label: "Hash of a word",
      generate(rng, difficulty): VizQuestion {
        const m = difficulty === 1 ? 2 : 3;
        const q = difficulty === 1 ? 13 : difficulty === 2 ? 11 : 101;
        const w = randomWord(rng, m, "abcdefgh");
        const h = hashOf(w, q);
        return {
          kind: "number",
          prompt: `With a = 1, b = 2, …, base 10 and q = ${q}, what is the Rabin-Karp hash of **${w}**?`,
          answer: h,
          explanation: `Horner's rule, one letter at a time: ${steps(w, q)}. The hash is ${h}.`,
          data: { word: w, q },
        };
      },
    },
    {
      id: "roll",
      label: "Roll to the next window",
      generate(rng, difficulty): VizQuestion {
        const m = difficulty === 3 ? 3 : 2;
        const q = difficulty === 1 ? 13 : difficulty === 2 ? 11 : 7;
        const text = randomWord(rng, m + 1, "abcdefgh");
        const h = hashOf(text.slice(0, m), q);
        const high = highOf(m, q);
        const next = roll(h, text[0], text[m], high, q);
        return {
          kind: "number",
          prompt: `The window **${text.slice(0, m)}** has hash ${h} (base 10, q = ${q}, a = 1). The window moves one letter right, to **${text.slice(1)}**. What is the new hash?`,
          answer: next,
          explanation: `high = 10^${m - 1} mod ${q} = ${high}. Drop ${text[0]} (${val(text[0])}), shift, add ${text[m]} (${val(text[m])}): ((${h} − ${val(text[0])}×${high}) × 10 + ${val(text[m])}) mod ${q} = ${next}. Hashing ${text.slice(1)} from scratch gives the same.`,
          data: { text, q },
        };
      },
    },
    {
      id: "spurious",
      label: "Spurious hits",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 8 : difficulty === 2 ? 10 : 12;
        const m = difficulty === 3 ? 3 : 2;
        const q = difficulty === 2 ? 11 : 7;
        let c = pickCase(rng, n, m);
        let r = rkSearch(c.text, c.pattern, q);
        for (let k = 0; k < 8 && r.spurious.length === 0; k++) {
          c = pickCase(rng, n, m);
          r = rkSearch(c.text, c.pattern, q);
        }
        return {
          kind: "number",
          prompt: `Rabin-Karp searches **${c.text}** for **${c.pattern}** with base 10, a = 1 and q = ${q}. How many spurious hits (equal hashes, different letters) does it get?`,
          answer: r.spurious.length,
          explanation: `The pattern hashes to ${r.hp}; the windows hash to ${r.hashes.join(", ")}. ${
            r.positions.length + r.spurious.length === 0
              ? `No window has hash ${r.hp}, so there are 0.`
              : `Windows with hash ${r.hp} start at ${listAnd([...r.positions, ...r.spurious].sort((a, b) => a - b))}. ${r.spurious.length ? `The letters differ at ${listAnd(r.spurious)}, so there ${r.spurious.length === 1 ? "is 1" : `are ${r.spurious.length}`}.` : "Each of them really is the pattern, so there are 0."}`
          }`,
          frame: view(c),
          data: { ...c, q },
        };
      },
    },
  ],
});
