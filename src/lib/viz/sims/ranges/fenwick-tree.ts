import type { CellTone } from "../../../../learn/widgets/iv/model.ts";
import { numbersInput } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizOption, type VizQuestion } from "../../types.ts";

/**
 * A Fenwick tree (binary indexed tree), 1-indexed. t[i] holds the sum of a[i - lowbit(i) + 1 .. i], where lowbit(i)
 * is the value of i's lowest set bit (i & -i). A prefix sum walks down by clearing that bit; a point update walks up
 * by adding it. Both take one step per bit, so O(log n).
 */

export interface State {
  /** a[1..n], stored 0-based. */
  a: number[];
  /** t[0] is unused (always 0). */
  t: number[];
}

const LIMIT = 999;

const CODE = {
  prefix: [
    "lowbit(i) = i & -i  (the lowest set bit of i)",
    "sum = 0",
    "while i > 0:",
    "  sum = sum + t[i]   (t[i] covers i - lowbit(i) + 1 .. i)",
    "  i = i - lowbit(i)  (clear the lowest set bit)",
    "return sum",
  ],
  add: [
    "lowbit(i) = i & -i  (the lowest set bit of i)",
    "while i <= n:",
    "  t[i] = t[i] + d   (t[i] covers i, so it changes)",
    "  i = i + lowbit(i)  (the next node that covers i)",
  ],
  range: [
    "sum(l..r) = prefix(r) - prefix(l - 1)",
    "prefix(r): walk down from r, adding t[i]",
    "prefix(l - 1): walk down from l - 1, adding t[i]",
    "answer = prefix(r) - prefix(l - 1)",
  ],
  build: [
    "t[i] = a[i] for i = 1 to n",
    "for i = 1 to n:",
    "  j = i + lowbit(i)  (the node just above i)",
    "  if j <= n: t[j] = t[j] + t[i]",
  ],
};

export const lowbit = (i: number) => i & -i;
export const covers = (i: number): [number, number] => [i - lowbit(i) + 1, i];

export function buildFenwick(a: number[]): State {
  const n = a.length;
  const t = [0, ...a];
  for (let i = 1; i <= n; i++) {
    const j = i + lowbit(i);
    if (j <= n) t[j] += t[i];
  }
  return { a: a.slice(), t };
}

/** Indexes a prefix sum to i visits, in order. */
export function downPath(i: number): number[] {
  const out: number[] = [];
  for (let k = i; k > 0; k -= lowbit(k)) out.push(k);
  return out;
}
/** Indexes an update at i touches, in order. */
export function upPath(i: number, n: number): number[] {
  const out: number[] = [];
  for (let k = i; k <= n; k += lowbit(k)) out.push(k);
  return out;
}

// ── drawing ──

const bin = (i: number, n: number) => i.toString(2).padStart(Math.max(1, n.toString(2).length), "0");
const coverText = (i: number) => {
  const [l, r] = covers(i);
  return l === r ? `${l}` : `${l}-${r}`;
};

interface Look {
  /** Tree cells: current (compare), taken (found), written (swap). */
  at?: number;
  taken?: number[];
  written?: number[];
  /** a cells to outline (path) and fill (active). */
  aOutline?: number[];
  aFill?: number[];
  pointers?: Record<string, number>;
}

function frame(s: { a: number[]; t: number[] }, note: string, o: Look = {}, extra: Partial<VizFrame> = {}): VizFrame {
  const n = s.a.length;
  const tones = new Map<string, CellTone>();
  for (let r = 0; r < 3; r++) tones.set(`${r},0`, "done");
  for (let i = 1; i <= n; i++) tones.set(`0,${i}`, "done");
  for (const i of o.aOutline ?? []) tones.set(`1,${i}`, "path");
  for (const i of o.aFill ?? []) tones.set(`1,${i}`, "active");
  if (o.at !== undefined && o.at >= 1) tones.set(`2,${o.at}`, "path");
  const grid: (number | string)[][] = [
    ["i", ...s.a.map((_, k) => k + 1)],
    ["a", ...s.a],
    ["t[i] covers", ...s.a.map((_, k) => coverText(k + 1))],
  ];
  return {
    array: [null, ...s.t.slice(1)],
    done: [0],
    roles: { found: o.taken ?? [], swap: o.written ?? [], compare: o.at !== undefined && o.at >= 1 ? [o.at] : [] },
    pointers: o.pointers ?? (o.at !== undefined ? { i: Math.max(0, Math.min(n + 1, o.at)) } : {}),
    ...(o.at !== undefined && o.at >= 1 ? { range: covers(o.at) } : {}),
    grid,
    cells: [...tones].map(([k, tone]) => ({ r: Number(k.split(",")[0]), c: Number(k.split(",")[1]), tone })),
    note,
    ...extra,
  };
}

const span = (l: number, r: number) => Array.from({ length: Math.max(0, r - l + 1) }, (_, k) => l + k);

/** Frames for prefix(i), appended to `frames`; returns the sum. */
function prefixFrames(frames: VizFrame[], s: State, i0: number, lines: { start?: number; add: number; step?: number }, label = "prefix"): number {
  const n = s.a.length;
  let sum = 0;
  const taken: number[] = [];
  const vars = (i: number) => ({ i, binary: bin(i, n), lowbit: i ? lowbit(i) : "–", [label]: sum });
  if (lines.start) frames.push(frame(s, `${label === "prefix" ? "Prefix" : "Now the prefix"} sum of a[1..${i0}]: start at t[${i0}] and walk down by clearing the lowest set bit.`, { pointers: { i: i0 }, aOutline: span(1, i0) }, { line: lines.start, vars: vars(i0) }));
  for (let i = i0; i > 0; i -= lowbit(i)) {
    const [l, r] = covers(i);
    sum += s.t[i];
    taken.push(i);
    frames.push(
      frame(s, `${i} = ${bin(i, n)} in binary, lowbit ${lowbit(i)}: t[${i}] = ${s.t[i]} covers a[${l}..${r}]. Running total ${sum}.`, { at: i, taken: taken.slice(0, -1), aOutline: span(1, i0), aFill: span(l, r) }, { line: lines.add, vars: vars(i) }),
    );
    if (lines.step && i - lowbit(i) > 0) {
      const next = i - lowbit(i);
      frames.push(frame(s, `Clear the lowest bit: ${i} - ${lowbit(i)} = ${next}, the next block to the left.`, { taken: taken.slice(), aOutline: span(1, i0), aFill: span(covers(next)[0], next), pointers: { i: next } }, { line: lines.step, vars: vars(next) }));
    }
  }
  return sum;
}

// ── ops ──

const indexOptions = (s: State): VizOption[] => s.a.map((_, k) => ({ value: String(k + 1), label: String(k + 1) }));

const view = (s: State): VizFrame => frame(s, `${s.a.length} values. The bottom row is t: t[i] holds the sum of the a values it covers (see the table).`);

function pickValues(rng: Rng, n: number) {
  return Array.from({ length: n }, () => rng.int(1, 9));
}

export default defineSim<State, number[]>({
  slug: "fenwick-tree",
  title: "Fenwick tree",
  category: "ranges",
  summary: "Prefix sums and point updates in O(log n) by walking the lowest set bit of the index.",
  intro:
    "The table on top is the array a, numbered from 1, with the block each t[i] covers. The row below is the tree t itself: t[i] holds the sum of a over the last **lowbit(i)** positions ending at i, where lowbit(i) is i's lowest set bit (12 = 1100, so lowbit 4 and t[12] covers 9-12).\n\nA **prefix sum** starts at t[i] and clears the lowest bit to jump left block by block. An **update** at i adds the lowest bit instead, visiting every block that covers i. Either way it is one step per bit. The shaded cells are the block being used.",
  kind: "structure",
  keywords: ["fenwick", "binary indexed tree", "bit", "prefix sum", "lowbit", "range sum"],
  complexity: [
    { label: "Prefix sum, update", value: "O(log n)", note: "One step per bit of the index." },
    { label: "Range sum", value: "O(log n)", note: "prefix(r) - prefix(l - 1)." },
    { label: "Build", value: "O(n)", note: "Each t[i] passes its total to the one node above it." },
    { label: "Space", value: "O(n)", note: "Just the array t, the same size as a." },
  ],
  input: numbersInput({
    label: "Array a[1..n]",
    minLen: 1,
    maxLen: 16,
    min: 0,
    max: 99,
    randomLen: [6, 12],
    default: "3, 2, 5, 1, 4, 6, 2, 7, 1, 3, 8, 2",
    presets: [
      { label: "Twelve values", text: "3, 2, 5, 1, 4, 6, 2, 7, 1, 3, 8, 2" },
      { label: "Sixteen ones (see the blocks)", text: "1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1" },
      { label: "Eight values", text: "5, 1, 4, 2, 8, 3, 6, 7" },
      { label: "Sorted", text: "1, 2, 3, 4, 5, 6, 7" },
      { label: "One value", text: "9" },
    ],
  }),
  init: (a) => buildFenwick(a),
  view,
  snapshot: (s) => s.a,
  ops: [
    {
      id: "prefix",
      label: "Prefix sum",
      params: [{ id: "i", label: "Up to", kind: "choice", options: indexOptions, default: (s) => String(s.a.length) }],
      run(s, p) {
        const i = Number(p.i);
        const frames: VizFrame[] = [];
        const sum = prefixFrames(frames, s, i, { start: 2, add: 4, step: 5 });
        frames.push(frame(s, `Sum of a[1..${i}] = ${sum}, from ${downPath(i).length} cells of t: one per set bit of ${i} (${bin(i, s.a.length)}).`, { taken: downPath(i), aFill: span(1, i) }, { line: 6, vars: { i: 0, binary: bin(0, s.a.length), lowbit: "–", prefix: sum } }));
        return { frames, state: s, result: `prefix(${i}) = ${sum}` };
      },
    },
    {
      id: "add",
      label: "Add",
      params: [
        { id: "i", label: "At", kind: "choice", options: indexOptions, default: "1" },
        { id: "d", label: "Add", kind: "number", min: -20, max: 20, default: 5 },
      ],
      run(s, p) {
        const i0 = Number(p.i);
        const d = p.d as number;
        if (d === 0) return { frames: [], state: s, error: "Adding 0 changes nothing: pick another amount." };
        if (Math.abs(s.a[i0 - 1] + d) > LIMIT) return { frames: [], state: s, error: `Keep values between -${LIMIT} and ${LIMIT}.` };
        const n = s.a.length;
        const a = s.a.slice();
        a[i0 - 1] += d;
        const t = s.t.slice();
        const frames: VizFrame[] = [frame({ a, t }, `a[${i0}] changes by ${d}. Every t[i] whose block contains ${i0} must change too: walk up by adding the lowest set bit.`, { pointers: { i: i0 }, aFill: [i0] }, { line: 1 })];
        const written: number[] = [];
        for (let i = i0; i <= n; i += lowbit(i)) {
          const before = t[i];
          t[i] += d;
          written.push(i);
          const next = i + lowbit(i);
          frames.push(
            frame(
              { a, t },
              `t[${i}] covers a[${coverText(i)}], which includes ${i0}: ${before} becomes ${t[i]}. Next ${i} + ${lowbit(i)} = ${next}${next > n ? `, past n = ${n}: done` : ""}.`,
              { at: i, written: written.slice(0, -1), aFill: [i0] },
              { line: 3, vars: { i, binary: bin(i, n), lowbit: lowbit(i) } },
            ),
          );
        }
        frames.push(frame({ a, t }, `Updated ${written.length} cell${written.length === 1 ? "" : "s"} of t: ${written.join(", ")}.`, { written, aFill: [i0] }, { line: 2 }));
        return { frames, state: { a, t }, result: `a[${i0}] ${d > 0 ? "+" : ""}${d}, touched t at ${written.join(" ")}` };
      },
    },
    {
      id: "range",
      label: "Range sum",
      params: [
        { id: "l", label: "From", kind: "choice", options: indexOptions, default: (s) => String(Math.min(3, s.a.length)) },
        { id: "r", label: "To", kind: "choice", options: indexOptions, default: (s) => String(Math.max(1, s.a.length - 1)) },
      ],
      run(s, p) {
        const [l, r] = [Number(p.l), Number(p.r)];
        if (l > r) return { frames: [], state: s, error: "Pick From ≤ To." };
        const frames: VizFrame[] = [frame(s, `Sum of a[${l}..${r}] = prefix(${r}) - prefix(${l - 1}): everything up to ${r}, minus everything before ${l}.`, { aFill: span(l, r) }, { line: 1 })];
        const right = prefixFrames(frames, s, r, { start: 2, add: 2 }, "prefix(r)");
        let left = 0;
        if (l > 1) left = prefixFrames(frames, s, l - 1, { start: 3, add: 3 }, "prefix(l-1)");
        else frames.push(frame(s, `l = 1, so nothing comes before it: prefix(0) is the empty sum, 0.`, { aFill: span(l, r) }, { line: 3, vars: { "prefix(r)": right, "prefix(l-1)": 0 } }));
        frames.push(frame(s, `${right} - ${left} = ${right - left}, using ${downPath(r).length + downPath(l - 1).length} cells of t.`, { aFill: span(l, r) }, { line: 4, vars: { "prefix(r)": right, "prefix(l-1)": left, sum: right - left } }));
        return { frames, state: s, result: `sum(${l}..${r}) = ${right - left}` };
      },
    },
    {
      id: "build",
      label: "Build",
      run(s) {
        const n = s.a.length;
        const t = [0, ...s.a];
        const frames: VizFrame[] = [frame({ a: s.a, t }, `Start with t = a. Then each t[i], once complete, adds itself to the one node just above it.`, {}, { line: 1 })];
        for (let i = 1; i <= n; i++) {
          const j = i + lowbit(i);
          if (j <= n) {
            const before = t[j];
            t[j] += t[i];
            frames.push(frame({ a: s.a, t: t.slice() }, `t[${i}] is complete (covers ${coverText(i)}). Pass it to ${i} + ${lowbit(i)} = ${j}: t[${j}] ${before} becomes ${t[j]}.`, { at: i, written: [j] }, { line: 4, vars: { i, j } }));
          } else frames.push(frame({ a: s.a, t: t.slice() }, `t[${i}] is complete; ${i} + ${lowbit(i)} = ${j} is past n, so it passes nothing on.`, { at: i }, { line: 3, vars: { i, j } }));
        }
        frames.push(frame({ a: s.a, t }, `Built in one pass: each cell passed its total up once, so O(n).`, { taken: span(1, n) }));
        return { frames, state: { a: s.a.slice(), t }, result: "built" };
      },
    },
  ],
  code: CODE,
  practice: [
    {
      id: "query-path",
      label: "Cells a prefix sum reads",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 8 : difficulty === 2 ? 12 : 16;
        const a = pickValues(rng, n);
        const choices = Array.from({ length: n }, (_, k) => k + 1).filter((i) => downPath(i).length >= (difficulty === 3 ? 3 : 2));
        const i = rng.pick(choices.length ? choices : [n - 1]);
        const path = downPath(i).map(String);
        let options = rng.shuffle(path);
        if (options.every((x, k) => x === path[k])) options = [...options.slice(1), options[0]];
        return {
          kind: "order",
          prompt: `Put the indexes of t that prefix(${i}) reads in the order it reads them.`,
          options,
          answer: path,
          explanation: `Start at ${i} (${bin(i, n)}) and clear the lowest set bit each step: ${path.join(" → ")}. One cell per set bit of ${i}.`,
          frame: view(buildFenwick(a)),
          data: { a, i },
        };
      },
    },
    {
      id: "update-path",
      label: "Cells an update changes",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 8 : difficulty === 2 ? 12 : 16;
        const a = pickValues(rng, n);
        const choices = Array.from({ length: n }, (_, k) => k + 1).filter((i) => upPath(i, n).length >= (difficulty === 3 ? 3 : 2));
        const i = rng.pick(choices);
        const path = upPath(i, n).map(String);
        let options = rng.shuffle(path);
        if (options.every((x, k) => x === path[k])) options = [...options.slice(1), options[0]];
        return {
          kind: "order",
          prompt: `n = ${n}. You add 5 to a[${i}]. Put the cells of t that change in the order the update visits them.`,
          options,
          answer: path,
          explanation: `Start at ${i} and add the lowest set bit each step, stopping past ${n}: ${path.join(" → ")}. These are exactly the cells whose block contains ${i}.`,
          frame: view(buildFenwick(a)),
          data: { n, i },
        };
      },
    },
    {
      id: "covers",
      label: "The block t[i] covers",
      generate(rng, difficulty): VizQuestion {
        const [lo, hi] = difficulty === 1 ? [2, 8] : difficulty === 2 ? [9, 16] : [17, 32];
        const evens = Array.from({ length: hi - lo + 1 }, (_, k) => lo + k).filter((i) => lowbit(i) >= (difficulty === 3 ? 4 : 2));
        const i = rng.pick(evens);
        const [l, r] = covers(i);
        return {
          kind: "text",
          prompt: `Which positions of a does t[${i}] add up? Type the first and last, like 5 8.`,
          answer: [`${l} ${r}`, `${l}-${r}`, `${l} to ${r}`],
          explanation: `${i} is ${i.toString(2)} in binary, so lowbit(${i}) = ${lowbit(i)}. t[${i}] covers the last ${lowbit(i)} position${lowbit(i) === 1 ? "" : "s"} ending at ${i}: ${l} to ${r}.`,
          data: { i },
        };
      },
    },
    {
      id: "prefix-sum",
      label: "A prefix sum from t",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 6 : difficulty === 2 ? 10 : 14;
        const a = pickValues(rng, n);
        const s = buildFenwick(a);
        const choices = Array.from({ length: n }, (_, k) => k + 1).filter((i) => downPath(i).length >= 2);
        const i = rng.pick(choices);
        const path = downPath(i);
        const sum = path.reduce((x, k) => x + s.t[k], 0);
        return {
          kind: "number",
          prompt: `Using only the t row, what is prefix(${i}), the sum of a[1..${i}]?`,
          answer: sum,
          explanation: `prefix(${i}) reads t at ${path.join(", ")}: ${path.map((k) => s.t[k]).join(" + ")} = ${sum}.`,
          frame: {
            ...frame(s, `prefix(${i})?`),
            grid: [
              ["i", ...a.map((_, k) => k + 1)],
              ["t[i] covers", ...a.map((_, k) => coverText(k + 1))],
            ],
            cells: [{ r: 0, c: 0, tone: "done" }, { r: 1, c: 0, tone: "done" }, ...a.map((_, k) => ({ r: 0, c: k + 1, tone: "done" as CellTone }))],
          },
          data: { a, i },
        };
      },
    },
  ],
});
