import type { CellTone } from "../../../../learn/widgets/iv/model.ts";
import { numbersInput } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizQuestion } from "../../types.ts";

/**
 * Longest strictly increasing subsequence, two ways.
 *  - O(n log n): tails[k] is the smallest value that ends an increasing run of length k + 1 seen so far. Each value
 *    binary-searches for the first tail >= it and replaces it (or appends). prev[i] links each value to the one ending
 *    the run before it, so one LIS can be rebuilt from the last slot. The tails array itself need not be a subsequence.
 *  - O(n²): len[i] is the longest run ending at a[i], from every earlier smaller a[j]; prev[i] is the first best j.
 * Both give a longest run; when several exist they may pick different ones.
 */

type State = { values: number[] };
type Cell = { r: number; c: number; tone: CellTone };

const CODE = {
  lis: [
    "tails = []   (tails[k]: least end of a run of length k+1)",
    "for i = 0 to n - 1:",
    "  k = first slot with tails[k] >= a[i]   (binary search)",
    "  if k == len(tails): append a[i]   (a longer run)",
    "  else: tails[k] = a[i]   (same length, smaller end)",
    "  prev[i] = index of the value now in tails[k - 1]",
    "rebuild: start at the value in the last slot,",
    "  then follow prev back to the start",
  ],
  "lis-n2": [
    "for i = 0 to n - 1:",
    "  len[i] = 1; prev[i] = none",
    "  for j = 0 to i - 1:",
    "    if a[j] < a[i] and len[j] + 1 > len[i]:",
    "      len[i] = len[j] + 1; prev[i] = j",
    "end = first index with the largest len",
    "rebuild: follow prev back from end",
  ],
};

/** O(n log n) without frames: tails after each value, prev links and one LIS (as indexes). */
export function lisFast(a: number[]): { tails: number[]; tailsAfter: number[][]; prev: number[]; seq: number[] } {
  const tails: number[] = [];
  const tailIdx: number[] = [];
  const prev = new Array<number>(a.length).fill(-1);
  const tailsAfter: number[][] = [];
  a.forEach((x, i) => {
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (tails[mid] >= x) hi = mid;
      else lo = mid + 1;
    }
    tails[lo] = x;
    tailIdx[lo] = i;
    prev[i] = lo > 0 ? tailIdx[lo - 1] : -1;
    tailsAfter.push(tails.slice());
  });
  const seq: number[] = [];
  for (let k = tailIdx.length ? tailIdx[tailIdx.length - 1] : -1; k >= 0; k = prev[k]) seq.unshift(k);
  return { tails, tailsAfter, prev, seq };
}

/** O(n²) without frames: len[i], prev[i] and one LIS (as indexes). */
export function lisSlow(a: number[]): { len: number[]; prev: number[]; seq: number[] } {
  const len = a.map(() => 1);
  const prev = a.map(() => -1);
  for (let i = 0; i < a.length; i++) for (let j = 0; j < i; j++) if (a[j] < a[i] && len[j] + 1 > len[i]) {
    len[i] = len[j] + 1;
    prev[i] = j;
  }
  let end = 0;
  for (let i = 1; i < a.length; i++) if (len[i] > len[end]) end = i;
  const seq: number[] = [];
  for (let k = a.length ? end : -1; k >= 0; k = prev[k]) seq.unshift(k);
  return { len, prev, seq };
}

const tailsGrid = (tails: number[]): (number | string)[][] => [["length", ...tails.map((_, k) => String(k + 1))], ["tail", ...tails]];
const slot = (k: number, tone: CellTone): Cell => ({ r: 1, c: k + 1, tone });
const valuesOf = (a: number[], idx: number[]) => idx.map((i) => a[i]);

function fastFrames(a: number[]): { frames: VizFrame[]; seq: number[] } {
  const n = a.length;
  const tails: number[] = [];
  const tailIdx: number[] = [];
  const prev = new Array<number>(n).fill(-1);
  const frames: VizFrame[] = [];
  frames.push({ array: a.slice(), grid: tailsGrid(tails), line: 1, vars: { n, length: 0 }, note: "Scan left to right. tails[k] keeps the smallest value that can end an increasing run of length k + 1." });
  for (let i = 0; i < n; i++) {
    const x = a[i];
    const base = { array: a.slice(), pointers: { i } };
    let lo = 0;
    let hi = tails.length;
    if (!tails.length) frames.push({ ...base, roles: { pivot: [i] }, grid: tailsGrid(tails), line: 3, vars: { x, lo, hi }, note: `tails is empty, so ${x} goes in slot 0: on its own it is a run of length 1.` });
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      const big = tails[mid] >= x;
      frames.push({
        ...base,
        roles: { pivot: [i], compare: [tailIdx[mid]] },
        grid: tailsGrid(tails),
        cells: [slot(mid, "path")],
        line: 3,
        vars: { x, lo, hi, mid },
        note: big
          ? `tails[${mid}] = ${tails[mid]} ≥ ${x}: the first slot ${x} can take is here or further left.`
          : `tails[${mid}] = ${tails[mid]} < ${x}: ${x} can extend that run, so its slot is further right.`,
      });
      if (big) hi = mid;
      else lo = mid + 1;
    }
    const k = lo;
    if (k === tails.length) {
      tails.push(x);
      tailIdx.push(i);
      frames.push({ ...base, roles: { swap: [i] }, grid: tailsGrid(tails), cells: [slot(k, "active")], line: 4, vars: { x, slot: k, length: tails.length }, note: k === 0 ? `${x} starts the first run, of length 1.` : `${x} is bigger than every tail, so append it: there is now an increasing run of length ${tails.length}.` });
    } else {
      const old = tails[k];
      tails[k] = x;
      tailIdx[k] = i;
      frames.push({
        ...base,
        roles: { swap: [i] },
        grid: tailsGrid(tails),
        cells: [slot(k, "active")],
        line: 5,
        vars: { x, slot: k, length: tails.length },
        note: `Replace ${old} with ${x}: a run of length ${k + 1} can now end in ${x}, which is${x === old ? " no worse" : " smaller and easier to extend"}.`,
      });
    }
    if (k > 0) {
      prev[i] = tailIdx[k - 1];
      frames.push({ ...base, roles: { swap: [i], pivot: [prev[i]] }, grid: tailsGrid(tails), cells: [slot(k - 1, "path"), slot(k, "active")], line: 6, vars: { x, slot: k, "prev[i]": prev[i] }, note: `Remember that ${x} came after ${a[prev[i]]} (index ${prev[i]}), the end of the length-${k} run, to rebuild the answer later.` });
    }
  }
  const L = tails.length;
  const seq: number[] = [];
  let cur = tailIdx[L - 1];
  frames.push({ array: a.slice(), roles: { found: [cur] }, grid: tailsGrid(tails), cells: [slot(L - 1, "active")], pointers: { i: cur }, line: 7, vars: { length: L, lis: a[cur] }, note: `The longest run has length ${L}. It ends at ${a[cur]} (index ${cur}), the value that last went into slot ${L - 1}.` });
  seq.unshift(cur);
  while (prev[cur] >= 0) {
    const p = prev[cur];
    seq.unshift(p);
    frames.push({ array: a.slice(), roles: { found: seq.slice() }, grid: tailsGrid(tails), pointers: { i: p }, line: 8, vars: { length: L, lis: valuesOf(a, seq).join(" ") }, note: `${a[cur]} came after ${a[p]} (index ${p}).` });
    cur = p;
  }
  const lis = valuesOf(a, seq);
  const same = lis.join() === tails.join();
  frames.push({
    array: a.slice(),
    roles: { found: seq.slice() },
    grid: tailsGrid(tails),
    vars: { length: L, lis: lis.join(" ") },
    note: `LIS: ${lis.join(", ")} (length ${L}).${same ? "" : " The tails array is not itself a run of the input; the prev links rebuild one."}`,
  });
  return { frames, seq };
}

function slowGrid(n: number, len: (number | null)[], prev: (number | null)[]): (number | string)[][] {
  return [["i", ...Array.from({ length: n }, (_, k) => String(k))], ["len", ...len.map((v) => v ?? "")], ["prev", ...prev.map((v) => (v === null ? "" : v < 0 ? "–" : v))]];
}

function slowFrames(a: number[]): { frames: VizFrame[]; seq: number[] } {
  const n = a.length;
  const len: (number | null)[] = new Array(n).fill(null);
  const prev: (number | null)[] = new Array(n).fill(null);
  const frames: VizFrame[] = [];
  const done = (i: number) => Array.from({ length: i }, (_, k) => k);
  frames.push({ array: a.slice(), grid: slowGrid(n, len, prev), line: 1, vars: { n }, note: "len[i] will be the longest increasing run that ends exactly at a[i]. Work left to right." });
  for (let i = 0; i < n; i++) {
    len[i] = 1;
    prev[i] = -1;
    frames.push({ array: a.slice(), roles: { pivot: [i], sorted: done(i) }, pointers: { i }, grid: slowGrid(n, len, prev), cells: [{ r: 1, c: i + 1, tone: "active" }], line: 2, vars: { i, "a[i]": a[i], "len[i]": 1 }, note: `${a[i]} alone is a run of length 1. Now look for an earlier, smaller value to put before it.` });
    for (let j = 0; j < i; j++) {
      const smaller = a[j] < a[i];
      const better = smaller && (len[j] as number) + 1 > (len[i] as number);
      const before = len[i] as number;
      if (better) {
        len[i] = (len[j] as number) + 1;
        prev[i] = j;
      }
      frames.push({
        array: a.slice(),
        roles: { pivot: [i], compare: [j], sorted: done(i) },
        pointers: { i, j },
        grid: slowGrid(n, len, prev),
        cells: [{ r: 1, c: i + 1, tone: "active" }, { r: 1, c: j + 1, tone: "path" }],
        line: better ? 5 : 4,
        vars: { i, j, "a[i]": a[i], "len[i]": len[i] },
        note: !smaller
          ? `${a[j]} ≥ ${a[i]}: it can't come before ${a[i]} in an increasing run.`
          : better
            ? `${a[j]} < ${a[i]}: the run ending at ${a[j]} (length ${len[j]}) plus ${a[i]} gives ${len[i]}, better than ${before}.`
            : `${a[j]} < ${a[i]}, but its run plus ${a[i]} gives ${(len[j] as number) + 1}, not more than ${before}.`,
      });
    }
  }
  const lens = len as number[];
  let end = 0;
  for (let i = 1; i < n; i++) if (lens[i] > lens[end]) end = i;
  const L = lens[end];
  frames.push({ array: a.slice(), roles: { found: [end] }, pointers: { i: end }, grid: slowGrid(n, len, prev), cells: [{ r: 1, c: end + 1, tone: "active" }], line: 6, vars: { length: L, end }, note: `The largest len is ${L}, first at index ${end} (${a[end]}): a longest run ends there.` });
  const seq = [end];
  for (let k = prev[end] as number; k >= 0; k = prev[k] as number) {
    seq.unshift(k);
    frames.push({ array: a.slice(), roles: { found: seq.slice() }, pointers: { i: k }, grid: slowGrid(n, len, prev), cells: seq.map((s) => ({ r: 1, c: s + 1, tone: "path" as const })), line: 7, vars: { length: L, lis: valuesOf(a, seq).join(" ") }, note: `prev says the value before ${a[seq[1]]} is ${a[k]} (index ${k}).` });
  }
  frames.push({ array: a.slice(), roles: { found: seq.slice() }, grid: slowGrid(n, len, prev), vars: { length: L, lis: valuesOf(a, seq).join(" ") }, note: `LIS: ${valuesOf(a, seq).join(", ")} (length ${L}), after ${(n * (n - 1)) / 2} pair comparisons.` });
  return { frames, seq };
}

const list = (a: number[]) => a.join(", ");

/** Strictly increasing subsequences need some ups and downs to be interesting: retry until the LIS is 3 to n - 2. */
function bumpy(rng: Rng, n: number, max: number, distinct: boolean): number[] {
  for (let t = 0; t < 30; t++) {
    const a = distinct ? rng.distinct(n, 1, max) : Array.from({ length: n }, () => rng.int(1, max));
    const L = lisFast(a).tails.length;
    if (L >= 3 && L <= n - 2) return a;
  }
  return [3, 10, 2, 1, 20, 4, 6, 7, 5, 8].slice(0, Math.max(n, 6));
}

export default defineSim<State, number[]>({
  slug: "lis",
  title: "Longest increasing subsequence",
  category: "dp-recursion",
  summary: "Find the longest strictly increasing run with a tails array and binary search, or the O(n²) table.",
  intro:
    "A subsequence keeps the order but may skip values; here it must strictly increase. The fast method keeps **tails**: slot k holds the smallest value that ends an increasing run of length k + 1. Each new value binary-searches the tails and either extends the longest run or lowers one tail.\n\nThe dark value is the one being placed and the outlined one is being compared; the outlined slot is the binary search's probe. At the end the green values are one longest run, rebuilt from the prev links. Turn on O(n²) to see the simpler table of run lengths instead.",
  kind: "algorithm",
  keywords: ["lis", "patience sorting", "tails", "binary search", "subsequence", "dynamic programming"],
  complexity: [
    { label: "Tails method", value: "O(n log n)", note: "One binary search over at most n tails per value." },
    { label: "Table method", value: "O(n²)", note: "Every pair j < i is compared once." },
    { label: "Space", value: "O(n)", note: "tails and prev, or len and prev." },
  ],
  input: numbersInput({
    minLen: 1,
    maxLen: 12,
    min: 0,
    max: 99,
    randomLen: [7, 10],
    default: "3, 10, 2, 1, 20, 4, 6, 7, 5",
    presets: [
      { label: "Mixed", text: "3, 10, 2, 1, 20, 4, 6, 7, 5" },
      { label: "Tails is not the answer", text: "5, 6, 7, 1, 2" },
      { label: "Already increasing", text: "2, 4, 6, 8, 10, 12" },
      { label: "Decreasing", text: "9, 7, 5, 3, 1" },
      { label: "Duplicates", text: "4, 4, 2, 4, 3, 3, 5" },
      { label: "One value", text: "42" },
    ],
  }),
  init: (values) => ({ values }),
  view: (s) => ({ array: s.values.slice(), note: `${s.values.length} value${s.values.length === 1 ? "" : "s"}. Press Run to find the longest strictly increasing subsequence.` }),
  snapshot: (s) => s.values,
  ops: [
    {
      id: "lis",
      label: "Run",
      params: [{ id: "quadratic", label: "O(n²) table", kind: "toggle", default: false }],
      code: (p) => (p.quadratic ? "lis-n2" : "lis"),
      run(s, p) {
        const { frames, seq } = p.quadratic ? slowFrames(s.values) : fastFrames(s.values);
        return { frames, state: s, result: `length ${seq.length}: ${valuesOf(s.values, seq).join(" ")}` };
      },
    },
  ],
  code: CODE,
  practice: [
    {
      id: "length",
      label: "LIS length",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 6 : difficulty === 2 ? 8 : 10;
        const a = bumpy(rng, n, difficulty === 3 ? 12 : 20, difficulty !== 3);
        const { seq } = lisFast(a);
        return {
          kind: "number",
          prompt: `How long is the longest strictly increasing subsequence of [${list(a)}]?`,
          answer: seq.length,
          explanation: `Keep the tails: each value replaces the first tail ≥ it, or is appended. The tails end with ${seq.length} slots; one longest run is ${valuesOf(a, seq).join(", ")}.`,
          frame: { array: a.slice(), note: "The input." },
          data: { values: a },
        };
      },
    },
    {
      id: "tails",
      label: "Tails after k values",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 6 : difficulty === 2 ? 8 : 10;
        const a = bumpy(rng, n, 20, difficulty !== 3);
        const k = difficulty === 1 ? rng.int(4, 5) : difficulty === 2 ? rng.int(5, 7) : n;
        const tails = lisFast(a).tailsAfter[k - 1];
        return {
          kind: "text",
          prompt: `The tails method runs on [${list(a)}]. Type the tails array after the first ${k} values, separated by spaces.`,
          answer: [tails.join(" "), list(tails)],
          explanation: `Each value goes in the first slot whose tail is ≥ it (or on the end), so the tails stay sorted. After ${k} values: ${tails.join(", ")}.`,
          frame: { array: a.slice(), range: [0, k - 1], note: `The first ${k} values are shaded.` },
          data: { values: a, k },
        };
      },
    },
    {
      id: "ending-at",
      label: "Longest run ending here",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 6 : difficulty === 2 ? 8 : 10;
        const a = bumpy(rng, n, 20, difficulty !== 3);
        const { len } = lisSlow(a);
        const i = rng.int(Math.floor(n / 2), n - 1);
        return {
          kind: "number",
          prompt: `In [${list(a)}], how long is the longest strictly increasing subsequence that **ends at ${a[i]}** (index ${i})?`,
          answer: len[i],
          explanation: `len[${i}] = 1 + the largest len[j] over earlier values smaller than ${a[i]} (or 1 if there are none): ${len[i]}.`,
          frame: { array: a.slice(), roles: { pivot: [i] }, pointers: { i }, note: `The run must end at index ${i}.` },
          data: { values: a, i },
        };
      },
    },
  ],
});
