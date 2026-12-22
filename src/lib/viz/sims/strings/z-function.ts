import type { CellTone, Role } from "../../../../learn/widgets/iv/model.ts";
import { stringInput } from "../../input.ts";
import { defineSim, type Parsed, type VizFrame, type VizInput, type VizQuestion } from "../../types.ts";
import { listAnd, plural, randomWord } from "./_match.ts";

/**
 * The Z-function: Z[i] is the length of the longest common prefix of s and s[i..]. The Z-box [l, r) is the
 * rightmost stretch found so far that copies a prefix of s; inside it, Z[i - l] gives a head start, so the total
 * work is linear. Given "text pattern", it runs on pattern + "$" + text and a Z value of m marks a match.
 */

interface State {
  s: string;
  text?: string;
  pattern?: string;
}
type Value = { s: string; text?: string; pattern?: string };

const CODE = [
  "l = 0; r = 0  (s[l..r-1] copies a prefix of s)",
  "for i = 1 to n - 1:",
  "  z = min(r - i, Z[i - l]) if i < r, else 0",
  "  while i + z < n and s[z] == s[i + z]: z = z + 1",
  "  Z[i] = z",
  "  if z > 0 and i + z > r: l = i; r = i + z",
  "done (with a pattern, Z[i] == m marks a match)",
];

/** The plain algorithm: Z (Z[0] left as 0), letter comparisons, and the box and head start at each i. */
export function zArray(s: string) {
  const n = s.length;
  const Z = new Array(n).fill(0);
  const steps: { i: number; l: number; r: number; start: number }[] = [];
  let l = 0;
  let r = 0;
  let comparisons = 0;
  for (let i = 1; i < n; i++) {
    let z = i < r ? Math.min(r - i, Z[i - l]) : 0;
    steps.push({ i, l, r, start: z });
    while (i + z < n) {
      comparisons++;
      if (s[z] !== s[i + z]) break;
      z++;
    }
    Z[i] = z;
    if (z > 0 && i + z > r) {
      l = i;
      r = i + z;
    }
  }
  return { Z, comparisons, steps };
}

const fail = <V>(error: string): Parsed<V> => ({ ok: false, error });

function zInput(): VizInput<Value> {
  const one = stringInput({ minLen: 1, maxLen: 16, default: "a" });
  const text = stringInput({ minLen: 1, maxLen: 12, default: "a" });
  const pat = stringInput({ minLen: 1, maxLen: 4, default: "a" });
  return {
    kind: "string",
    label: "String (or text and pattern)",
    help: "One word of up to 16 lowercase letters, or a text (up to 12) and a pattern (up to 4) separated by a space to search with pattern$text.",
    placeholder: "aabxaab",
    default: "aabcaabxaaab",
    presets: [
      { label: "Repeats and a box", text: "aabcaabxaaab" },
      { label: "All one letter", text: "aaaaaaa" },
      { label: "Period 3", text: "abcabcabcab" },
      { label: "No repeats", text: "abcdefg" },
      { label: "One letter", text: "a" },
      { label: "Search with pattern$text", text: "abaababa aba" },
    ],
    random(rng) {
      const alphabet = rng.pick(["ab", "ab", "abc"]);
      if (rng.chance(0.3)) {
        const t = randomWord(rng, rng.int(6, 10), alphabet);
        const m = rng.int(1, 3);
        const at = rng.int(0, t.length - m);
        return `${t} ${rng.chance(0.7) ? t.slice(at, at + m) : randomWord(rng, m, alphabet)}`;
      }
      return randomWord(rng, rng.int(5, 12), alphabet);
    },
    parse(raw) {
      const tokens = raw.trim().split(/[\s,/]+/).filter(Boolean);
      if (tokens.length === 0) return fail("Type a word first.");
      if (tokens.length > 2) return fail("Use one word, or two: a text and a pattern.");
      if (tokens.length === 1) {
        const r = one.parse(tokens[0]);
        return r.ok ? { ok: true, value: { s: r.value } } : r;
      }
      const t = text.parse(tokens[0]);
      if (!t.ok) return fail(`Text: ${t.error}`);
      const p = pat.parse(tokens[1]);
      if (!p.ok) return fail(`Pattern: ${p.error}`);
      return { ok: true, value: { s: `${p.value}$${t.value}`, text: t.value, pattern: p.value } };
    },
  };
}

const zText = (Z: number[]) => (Z.length ? ["–", ...Z.slice(1)].join(" ") : "");

interface Look {
  box?: [number, number];
  matched?: [number, number];
  hit?: [number, number];
  miss?: [number, number];
  zTone?: Record<number, CellTone>;
}

function zGrid(s: string, Z: (number | string)[], o: Look = {}): Pick<VizFrame, "grid" | "cells"> {
  const n = s.length;
  const grid: (number | string)[][] = [
    ["i", ...Array.from({ length: n }, (_, i) => i)],
    ["s", ...s.split("")],
    ["Z", ...Array.from({ length: n }, (_, i) => (i === 0 ? "–" : (Z[i] ?? "")))],
  ];
  // one mark per cell, the last one set wins: a tone, or a colour role (matched letters are settled, the pair
  // compared now is found when equal and removed when not)
  const marks = new Map<string, { tone: CellTone } | { role: Role }>();
  const set = (r: number, c: number, t: CellTone) => marks.set(`${r},${c + 1}`, { tone: t });
  const role = (r: number, c: number, x: Role) => marks.set(`${r},${c + 1}`, { role: x });
  for (let r = 0; r < 3; r++) marks.set(`${r},0`, { tone: "done" });
  for (let c = 0; c < n; c++) set(0, c, o.box && c >= o.box[0] && c < o.box[1] ? "path" : "done");
  if (o.matched) {
    const [i, z] = o.matched;
    for (let k = 0; k < z; k++) {
      role(1, k, "sorted");
      role(1, i + k, "sorted");
    }
  }
  if (o.hit) for (const c of o.hit) role(1, c, "found");
  if (o.miss) for (const c of o.miss) role(1, c, "removed");
  for (const [c, t] of Object.entries(o.zTone ?? {})) set(2, Number(c), t);
  return { grid, cells: [...marks].map(([k, m]) => ({ r: Number(k.split(",")[0]), c: Number(k.split(",")[1]), ...m })) };
}

function runFrames(st: State): VizFrame[] {
  const s = st.s;
  const n = s.length;
  const m = st.pattern?.length ?? 0;
  const Z: (number | string)[] = new Array(n).fill("");
  const frames: VizFrame[] = [];
  let l = 0;
  let r = 0;
  let comparisons = 0;
  const vars = (i: number | string, z: number | string) => ({ i, z, box: r > l ? `[${l}, ${r - 1}]` : "empty", comparisons });
  frames.push({
    ...zGrid(s, Z),
    vars: vars("–", "–"),
    line: 1,
    note: st.pattern ? `Z runs on pattern + $ + text. $ is in neither, so no Z value can pass ${m}, and Z[i] = ${m} means the pattern starts there.` : `Z[i] is how many letters from i match the start of the string. Z[0] is left out: the whole string matches itself.`,
  });
  for (let i = 1; i < n; i++) {
    let z = 0;
    if (i < r) {
      z = Math.min(r - i, Z[i - l] as number);
      frames.push({
        ...zGrid(s, Z, { box: [l, r], matched: [i, z], zTone: { [i - l]: "path" } }),
        vars: vars(i, z),
        line: 3,
        note: `i = ${i} is inside the box [${l}, ${r - 1}], a copy of s[0..${r - l - 1}]. So s[${i}..] starts like s[${i - l}..]: Z[${i - l}] = ${Z[i - l]}, capped at ${r - i}, gives a head start of ${z}.`,
      });
    } else {
      frames.push({ ...zGrid(s, Z, { box: r > l ? [l, r] : undefined }), vars: vars(i, 0), line: 3, note: `i = ${i} is ${r > l ? "past the box" : "not in any box yet"}, so nothing is known: start from z = 0.` });
    }
    while (i + z < n) {
      comparisons++;
      const same = s[z] === s[i + z];
      frames.push({
        ...zGrid(s, Z, { box: r > l ? [l, r] : undefined, matched: [i, z], ...(same ? { hit: [z, i + z] } : { miss: [z, i + z] }) }),
        vars: vars(i, z),
        line: 4,
        note: same ? `s[${z}] = s[${i + z}] = ${s[z]}: the match from ${i} grows to ${z + 1}.` : `s[${z}] = ${s[z]} but s[${i + z}] = ${s[i + z]}: the match from ${i} stops at ${z}.`,
      });
      if (!same) break;
      z++;
    }
    Z[i] = z;
    const grows = z > 0 && i + z > r;
    const isMatchHere = m > 0 && z === m;
    const ending = i + z === n && z > 0 && !isMatchHere ? " It runs to the end of the string." : "";
    if (grows) {
      l = i;
      r = i + z;
    }
    const isMatch = m > 0 && z === m;
    frames.push({
      ...zGrid(s, Z, { box: r > l ? [l, r] : undefined, matched: [i, z], zTone: { [i]: "active" } }),
      vars: vars(i, z),
      line: grows ? 6 : 5,
      note: `Z[${i}] = ${z}.${ending}${grows ? ` It reaches past the old box, so the box becomes [${l}, ${r - 1}].` : ""}${isMatch ? ` That is the whole pattern: a match at text index ${i - m - 1}.` : ""}`,
    });
  }
  const done = (Z as number[]).map((v, i) => (i > 0 ? v : 0));
  const hits = m ? done.map((v, i) => (i > m && v === m ? i : -1)).filter((i) => i >= 0) : [];
  frames.push({
    ...zGrid(s, Z, { zTone: Object.fromEntries(hits.map((i) => [i, "active" as CellTone])) }),
    vars: vars("–", "–"),
    line: 7,
    note: st.pattern
      ? hits.length
        ? `The pattern occurs in the text at ${listAnd(hits.map((i) => i - m - 1))}, found with ${plural(comparisons, "comparison")}.`
        : `No Z value equals ${m}, so the pattern never occurs. ${plural(comparisons, "comparison")} in all.`
      : `Done with ${plural(comparisons, "comparison")} for ${n} letters: the box keeps the total under 2n.`,
  });
  return frames;
}

const view = (st: State): VizFrame => ({
  ...zGrid(st.s, []),
  note: st.pattern ? `Searching ${st.text} for ${st.pattern} by computing Z on ${st.s}.` : `${st.s.length} letters. Z[i] will say how far s[i..] agrees with the start of s.`,
});

export default defineSim<State, Value>({
  slug: "z-function",
  title: "Z-function",
  category: "strings",
  summary: "For every index, how far the string from there matches its own start, in linear time.",
  intro:
    "Z[i] is the length of the longest stretch starting at i that matches the start of the string. The outlined indexes are the **Z-box**: the rightmost stretch found so far that copies a prefix. Inside it, the value at the mirrored index gives a head start, so a letter that has already matched is never matched again.\n\nGreen letters are equal, red dashed letters differ, and lightly tinted letters already match. Type a text and a pattern to search: Z runs on pattern$text and every Z value equal to the pattern's length is a match.",
  kind: "algorithm",
  keywords: ["z algorithm", "z array", "z box", "prefix matching", "pattern matching"],
  complexity: [
    { label: "Time", value: "O(n)", note: "Each successful comparison moves the box's right end, which never goes back." },
    { label: "Search", value: "O(n + m)", note: "On pattern + $ + text." },
    { label: "Extra space", value: "O(n)", note: "The Z array." },
  ],
  input: zInput(),
  init: (v) => ({ ...v }),
  view,
  snapshot: (st) => st.s,
  ops: [
    {
      id: "run",
      label: "Compute Z",
      run(st) {
        const { Z, comparisons } = zArray(st.s);
        const m = st.pattern?.length ?? 0;
        const hits = m ? Z.map((v, i) => (i > m && v === m ? i - m - 1 : -1)).filter((i) => i >= 0) : [];
        const tail = st.pattern ? `, ${hits.length ? `${plural(hits.length, "match", "matches")} (at ${hits.join(", ")})` : "no match"}` : "";
        return { frames: runFrames(st), state: st, result: `Z = ${zText(Z)}${tail}, ${plural(comparisons, "comparison")}` };
      },
    },
  ],
  code: { run: CODE },
  practice: [
    {
      id: "z-array",
      label: "The Z array",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 6 : difficulty === 2 ? 8 : 10;
        let s = randomWord(rng, n, difficulty === 3 ? "abc" : "ab");
        if (zArray(s).Z.every((v) => v === 0)) s = s[0] + s.slice(1, -1) + s[0];
        const { Z } = zArray(s);
        const big = Z.indexOf(Math.max(...Z));
        return {
          kind: "text",
          prompt: `Type Z[1] to Z[${n - 1}] for **${s}**, separated by spaces. Z[i] is how many letters from i match the start of the string.`,
          answer: [Z.slice(1).join(" ")],
          explanation: `Compare each suffix with the whole string. For example s[${big}..] = ${s.slice(big)} agrees with the start for ${Z[big]} letter${Z[big] === 1 ? "" : "s"}. Z[1..] = ${Z.slice(1).join(" ")}.`,
          data: { s },
        };
      },
    },
    {
      id: "z-at",
      label: "One Z value",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 7 : difficulty === 2 ? 10 : 12;
        const s = randomWord(rng, n, difficulty === 2 ? "abc" : "ab");
        const { Z } = zArray(s);
        const pos = Z.map((v, i) => (i > 0 && v > (difficulty === 3 ? 1 : 0) ? i : -1)).filter((i) => i > 0);
        const i = pos.length ? rng.pick(pos) : rng.int(1, n - 1);
        return {
          kind: "number",
          prompt: `What is Z[${i}] for **${s}**? That is, how many letters starting at index ${i} match the start of the string?`,
          answer: Z[i],
          explanation: `s[${i}..] = ${s.slice(i)} and the string starts ${s.slice(0, Math.min(n, Z[i] + 1))}…: they agree for ${Z[i]} letter${Z[i] === 1 ? "" : "s"}${i + Z[i] < n ? `, then ${s[Z[i]]} ≠ ${s[i + Z[i]]}` : ", up to the end"}.`,
          frame: { ...zGrid(s, []), note: `Z[${i}]?` },
          data: { s, i },
        };
      },
    },
    {
      id: "head-start",
      label: "Head start from the Z-box",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 8 : difficulty === 2 ? 10 : 12;
        const useful = (w: string) => zArray(w).steps.filter((x) => x.i < x.r && x.start > 0);
        let s = randomWord(rng, n, "ab");
        for (let k = 0; k < 20 && !useful(s).length; k++) s = randomWord(rng, n, "ab");
        if (!useful(s).length) s = "aabaabaab".padEnd(n, "a").slice(0, n);
        const inside = useful(s);
        const { Z } = zArray(s);
        // the hard version: the copied value runs past the box, so the cap matters
        const capped = inside.filter((x) => Z[x.i - x.l] >= x.r - x.i);
        const x = rng.pick(difficulty === 3 && capped.length ? capped : inside);
        const k = x.i - x.l;
        return {
          kind: "number",
          prompt: `Computing Z for **${s}**, the algorithm reaches i = ${x.i} with the box [${x.l}, ${x.r - 1}] and already knows Z[${k}] = ${Z[k]}. How many letters can it skip comparing at i = ${x.i}?`,
          answer: x.start,
          explanation: `The box copies s[0..${x.r - x.l - 1}], so s[${x.i}..] starts like s[${k}..], but only up to the box's end. Head start = min(Z[${k}], letters left in the box) = min(${Z[k]}, ${x.r - 1} - ${x.i} + 1) = ${x.start}.`,
          frame: { ...zGrid(s, Z.map((v, i) => (i < x.i ? v : "")), { box: [x.l, x.r] }), note: `At i = ${x.i}.` },
          data: { s, i: x.i },
        };
      },
    },
  ],
});
