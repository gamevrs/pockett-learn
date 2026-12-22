import { BLANKS_LANGUAGES, type Question } from "./types.ts";

/**
 * Fill-in-the-blank code ("blanks" questions). The code marks each blank with `___` (three or more underscores,
 * numbered left to right) or with explicit slots `{{0}}`, `{{1}}`… (use one style per question; explicit slots let the
 * same answer list read in a different order than the code). Pure, so the validator uses it too.
 */

export type BlankPart = string | { slot: number };

export interface ParsedBlanks {
  /** Lines of the code, each a list of text pieces and slots. */
  lines: BlankPart[][];
  slots: number;
  problems: string[];
}

const UNDERSCORES = /_{3,}/g;
const EXPLICIT = /\{\{(\d+)\}\}/g;

export function parseBlanks(code: string): ParsedBlanks {
  const problems: string[] = [];
  const explicit = EXPLICIT.test(code);
  EXPLICIT.lastIndex = 0;
  const plain = UNDERSCORES.test(code);
  UNDERSCORES.lastIndex = 0;
  if (explicit && plain) problems.push("blanks: use either ___ or {{n}} slots, not both");
  const re = explicit ? EXPLICIT : UNDERSCORES;
  let next = 0;
  const seen: number[] = [];
  const lines = code.replace(/\n$/, "").split("\n").map((line) => {
    const parts: BlankPart[] = [];
    let last = 0;
    for (const m of line.matchAll(re)) {
      const at = m.index ?? 0;
      if (at > last) parts.push(line.slice(last, at));
      const slot = explicit ? Number(m[1]) : next++;
      if (explicit && seen.includes(slot)) problems.push(`blanks: slot {{${slot}}} appears twice`);
      seen.push(slot);
      parts.push({ slot });
      last = at + m[0].length;
    }
    if (last < line.length || parts.length === 0) parts.push(line.slice(last));
    return parts;
  });
  const slots = seen.length ? Math.max(...seen) + 1 : 0;
  if (explicit) for (let i = 0; i < slots; i++) if (!seen.includes(i)) problems.push(`blanks: slot {{${i}}} is missing (slots must be numbered 0, 1, 2… without gaps)`);
  if (slots === 0) problems.push("blanks: the code has no blanks (mark them with ___ or {{0}})");
  return { lines, slots, problems };
}

/** One token of an answer, longest match first, so `<=` and `< =` stay different. */
const TOKEN = new RegExp(
  [
    /[rbfuRBFU]{0,2}(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|`(?:[^`\\]|\\.)*`/u, // a string literal (Python prefixes included)
    /\d+\.\d[\p{L}\p{N}_]*|[\p{L}\p{N}_$]+/u, // a decimal, or a word
    />>>=?|<=>|\.\.\.|[=!]==?|(?:\*\*|\/\/|<<|>>|&&|\|\||\?\?)=?|<>|[-+*/%&|^@:<>]=|\?\.|[=-]>|::|\+\+|--/u, // an operator of 2+ characters
    /\S/u,
  ]
    .map((r) => r.source)
    .join("|"),
  "gsu",
);

/**
 * Code answers are compared token by token: spacing around operators and brackets doesn't matter (`p+1` is `p + 1`),
 * but a space that separates two words does (`not in` is not `notin`), and so does one that would split an operator
 * (`< =` is not `<=`). Text inside quotes is kept exactly, and so is case. Shell code is the exception this does not
 * know about (`x = 1` is not `x=1` there): give shell blanks a word bank.
 */
export function normalizeBlank(s: string): string {
  return (s.match(TOKEN) ?? []).join(" ");
}

export function blankIsRight(accepted: string[] | undefined, given: string | undefined): boolean {
  return Boolean(accepted && given !== undefined && accepted.some((a) => normalizeBlank(a) === normalizeBlank(given)));
}

/**
 * The house rules for a blanks question (scripts/validate-content.mjs): the code's blanks match `answers`, every
 * accepted answer is a non-empty string, a word bank can fill every blank (its first accepted answer, as many times as
 * blanks need it) and has at most 12 chips, the language is known, and a hint is given.
 */
export function blanksProblems(q: Extract<Question, { type: "blanks" }>): string[] {
  const out: string[] = [];
  const parsed = typeof q.code === "string" && q.code.trim() ? parseBlanks(q.code) : { slots: 0, problems: ["blanks: needs `code` with ___ or {{n}} blanks"] };
  out.push(...parsed.problems);
  if (!Array.isArray(q.answers) || q.answers.length !== parsed.slots) out.push(`blanks has ${parsed.slots} blank(s) but ${Array.isArray(q.answers) ? q.answers.length : "no"} answer list(s); give one list of accepted answers per blank`);
  else
    q.answers.forEach((a, i) => {
      if (!Array.isArray(a) || a.length === 0 || a.some((x) => typeof x !== "string" || !x.trim())) out.push(`blanks answers[${i}] must be a non-empty list of non-empty strings`);
    });
  if (q.language !== undefined && !BLANKS_LANGUAGES.includes(q.language)) out.push(`blanks language "${q.language}" must be one of ${BLANKS_LANGUAGES.join(", ")}`);
  if (q.options !== undefined) {
    if (!Array.isArray(q.options) || q.options.some((o) => typeof o !== "string" || !o.trim())) out.push("blanks options (the word bank) must be non-empty strings");
    else if (Array.isArray(q.answers)) {
      const need = new Map<string, number>();
      for (const a of q.answers) if (Array.isArray(a) && a[0]) need.set(a[0], (need.get(a[0]) ?? 0) + 1);
      for (const [word, n] of need) if (q.options.filter((o) => o === word).length < n) out.push(`the word bank needs "${word}"${n > 1 ? ` ${n} times` : ""} (the first accepted answer of a blank)`);
      if (q.options.length > 12) out.push("keep the word bank to 12 chips or fewer");
    }
  }
  if (typeof q.hint !== "string" || q.hint.trim().length < 8) out.push("blanks questions need a hint (a sentence shown after a wrong answer)");
  return out;
}
