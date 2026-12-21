import { numbersInput } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizInput, type VizQuestion } from "../../types.ts";

/**
 * Euclid's algorithm: gcd(a, b) = gcd(b, a mod b), until the second number is 0. The extended version carries two
 * more columns, s and t, with the invariant r = s·a + t·b on every row, so the last non-zero remainder comes with its
 * Bézout coefficients: gcd = x·a + y·b. Both are shown as a table that grows one row per division.
 */

type State = { a: number; b: number };
type Tone = "active" | "done" | "path" | "wall";

const MAX = 9999;

/** The pairs Euclid visits, (a, b) first and (g, 0) last. */
export function euclidPairs(a: number, b: number): [number, number][] {
  const out: [number, number][] = [[a, b]];
  while (b !== 0) {
    [a, b] = [b, a % b];
    out.push([a, b]);
  }
  return out;
}

/** The extended table: rows of [q, r, s, t] with r = s·a + t·b; the last row has r = 0. */
export function extendedRows(a: number, b: number): { q: number | null; r: number; s: number; t: number }[] {
  const rows: { q: number | null; r: number; s: number; t: number }[] = [
    { q: null, r: a, s: 1, t: 0 },
    { q: null, r: b, s: 0, t: 1 },
  ];
  while (rows[rows.length - 1].r !== 0) {
    const [p, c] = [rows[rows.length - 2], rows[rows.length - 1]];
    const q = Math.floor(p.r / c.r);
    rows.push({ q, r: p.r - q * c.r, s: p.s - q * c.s, t: p.t - q * c.t });
  }
  return rows;
}

export function bezout(a: number, b: number): { g: number; x: number; y: number } {
  const rows = extendedRows(a, b);
  const last = rows[rows.length - 2];
  return { g: last.r, x: last.s, y: last.t };
}

const row = (cells: (number | string)[]) => cells.map((c) => (c === null ? "" : c));
const tones = (r: number, cols: number, tone: Tone) => Array.from({ length: cols }, (_, c) => ({ r, c, tone }));

function euclidFrames(a0: number, b0: number): VizFrame[] {
  const pairs = euclidPairs(a0, b0);
  const head = ["a", "b", "q", "a mod b"];
  const rows: (number | string)[][] = [head];
  const frames: VizFrame[] = [];
  const snap = (note: string, line: number, cells: { r: number; c: number; tone: Tone }[], vars: Record<string, number | string>): VizFrame => ({
    grid: rows.map((r) => r.slice()),
    cells,
    vars,
    line,
    note,
  });
  frames.push(snap(`Find gcd(${a0}, ${b0}). Any number dividing both a and b also divides a mod b, so swapping (a, b) for (b, a mod b) keeps the gcd.`, 1, [], { a: a0, b: b0 }));
  for (let i = 0; i + 1 < pairs.length; i++) {
    const [a, b] = pairs[i];
    const q = Math.floor(a / b);
    const r = a % b;
    rows.push([a, b, q, r]);
    const k = rows.length - 1;
    frames.push(
      snap(
        a < b ? `${a} < ${b}, so ${a} mod ${b} = ${a}: this first step just swaps the two.` : `${a} = ${q} × ${b} + ${r}, so ${a} mod ${b} = ${r}. Now find gcd(${b}, ${r}).`,
        2,
        [...tones(k, 4, "active"), { r: k, c: 3, tone: "path" }],
        {
          a,
          b,
          r,
        },
      ),
    );
    frames.push(
      snap(
        r === 0 ? `The remainder is 0: ${b} divides ${a} exactly, so gcd(${a}, ${b}) = ${b}.` : `Shift: a becomes ${b} and b becomes ${r}. The pair is smaller, and the gcd is the same.`,
        3,
        [...tones(k, 4, "done"), { r: k, c: r === 0 ? 1 : 3, tone: "active" }],
        { a: b, b: r },
      ),
    );
  }
  const g = pairs[pairs.length - 1][0];
  const k = rows.length - 1;
  const lcm = g === 0 ? 0 : (a0 / g) * b0;
  frames.push(
    snap(
      b0 === 0 && pairs.length === 1
        ? `b is 0 already, and every number divides 0, so gcd(${a0}, 0) = ${a0}.`
        : `gcd(${a0}, ${b0}) = ${g} after ${pairs.length - 1} division${pairs.length === 2 ? "" : "s"}. Also lcm = ${a0} × ${b0} / ${g} = ${lcm}.`,
      4,
      k > 0 ? [{ r: k, c: 1, tone: "path" }] : [],
      { gcd: g, lcm, steps: pairs.length - 1 },
    ),
  );
  return frames;
}

function extendedFrames(a: number, b: number): VizFrame[] {
  const all = extendedRows(a, b);
  const head = ["q", "r", "s", "t"];
  const rows: (number | string)[][] = [head];
  const frames: VizFrame[] = [];
  const snap = (note: string, line: number, cells: { r: number; c: number; tone: Tone }[], vars: Record<string, number | string>): VizFrame => ({
    grid: rows.map((r) => r.slice()),
    cells,
    vars,
    line,
    note,
  });
  const check = (x: { r: number; s: number; t: number }) => `${x.s}·${a} + ${x.t}·${b} = ${x.r}`;
  rows.push(row(["", all[0].r, all[0].s, all[0].t]));
  frames.push(snap(`Every row keeps r = s·${a} + t·${b}. Row 1 is a itself: ${check(all[0])}.`, 1, tones(1, 4, "active"), { r: a, s: 1, t: 0 }));
  rows.push(row(["", all[1].r, all[1].s, all[1].t]));
  frames.push(snap(`Row 2 is b: ${check(all[1])}.`, 2, tones(2, 4, "active"), { r: b, s: 0, t: 1 }));
  for (let i = 2; i < all.length; i++) {
    const [p, c, n] = [all[i - 2], all[i - 1], all[i]];
    rows.push(row([n.q!, n.r, n.s, n.t]));
    const k = rows.length - 1;
    frames.push(
      snap(
        `q = ${p.r} div ${c.r} = ${n.q}. Each column takes the row two up minus q times the row above: r = ${p.r} − ${n.q}·${c.r} = ${n.r}.`,
        4,
        [...tones(k, 4, "active"), { r: k, c: 0, tone: "path" }],
        { q: n.q!, r: n.r },
      ),
    );
    frames.push(
      snap(
        n.r === 0 ? `r reached 0, so stop. The row above holds the answer.` : `s and t follow the same rule, so the row still balances: ${check(n)}.`,
        n.r === 0 ? 3 : 6,
        n.r === 0 ? tones(k, 4, "done") : tones(k, 4, "path"),
        { r: n.r, s: n.s, t: n.t },
      ),
    );
  }
  const last = all[all.length - 2];
  const k = all.length - 1;
  frames.push(
    snap(`gcd(${a}, ${b}) = ${last.r}, with x = ${last.s} and y = ${last.t}: ${last.s}·${a} + ${last.t}·${b} = ${last.r}. These are Bézout coefficients.`, 8, tones(k, 4, "path"), {
      gcd: last.r,
      x: last.s,
      y: last.t,
    }),
  );
  return frames;
}

const base = numbersInput({ label: "a, b", minLen: 2, maxLen: 2, min: 0, max: MAX, randomLen: [2, 2], default: "240, 46" });

const input: VizInput<number[]> = {
  ...base,
  help: `Two whole numbers a and b from 0 to ${MAX}, not both 0.`,
  placeholder: "240, 46",
  presets: [
    { label: "240 and 46", text: "240, 46" },
    { label: "Fibonacci (slowest)", text: "89, 55" },
    { label: "Coprime", text: "35, 64" },
    { label: "One divides the other", text: "84, 12" },
    { label: "Smaller first", text: "46, 240" },
    { label: "With a zero", text: "18, 0" },
  ],
  random(rng: Rng) {
    const g = rng.pick([1, 1, 2, 3, 4, 6, 7, 12]);
    return `${g * rng.int(2, 400)}, ${g * rng.int(1, 300)}`;
  },
  parse(text: string) {
    const r = base.parse(text);
    if (r.ok && r.value[0] === 0 && r.value[1] === 0) return { ok: false, error: "gcd(0, 0) is not defined: make at least one number bigger than 0." };
    return r;
  },
};

const gcdOf = (a: number, b: number) => euclidPairs(a, b).at(-1)![0];

/** Two numbers with a shared factor, sized by difficulty. */
function pair(rng: Rng, difficulty: number): [number, number] {
  const g = rng.pick(difficulty === 1 ? [2, 3, 4, 5, 6] : [1, 2, 3, 6, 7, 9, 12, 14]);
  const hi = difficulty === 1 ? 15 : difficulty === 2 ? 60 : 300;
  for (;;) {
    const a = g * rng.int(2, hi);
    const b = g * rng.int(2, hi);
    if (a !== b) return [Math.max(a, b), Math.min(a, b)];
  }
}

export default defineSim<State, number[]>({
  slug: "gcd",
  title: "Euclid's algorithm (GCD)",
  category: "geometry-math",
  summary: "Find gcd(a, b) by repeated remainders, and Bézout's x and y with a·x + b·y = gcd.",
  intro:
    "Whatever divides a and b also divides a mod b, so gcd(a, b) = gcd(b, a mod b). Keep going until the second number is 0; the first is then the gcd. The numbers shrink fast: at least by half every two steps.\n\nThe **extended** version adds columns s and t so that every row satisfies r = s·a + t·b. The last non-zero r is the gcd, and its s and t are integers x and y with a·x + b·y = gcd, which is how modular inverses are found.",
  kind: "algorithm",
  keywords: ["euclidean algorithm", "greatest common divisor", "extended euclid", "bezout", "modular inverse", "lcm", "number theory"],
  complexity: [
    { label: "Steps", value: "O(log min(a, b))", note: "The worst case is two neighbouring Fibonacci numbers." },
    { label: "Extra space", value: "O(1)", note: "Only the last two rows are needed; the table is for show." },
  ],
  input,
  init: ([a, b]) => ({ a, b }),
  view: (s) => ({
    grid: [
      ["a", "b"],
      [s.a, s.b],
    ],
    note: `Find the greatest common divisor of ${s.a} and ${s.b}.`,
  }),
  snapshot: (s) => [s.a, s.b],
  ops: [
    {
      id: "euclid",
      label: "Euclid",
      run(s) {
        const steps = euclidPairs(s.a, s.b).length - 1;
        return { frames: euclidFrames(s.a, s.b), state: s, result: `gcd ${gcdOf(s.a, s.b)} in ${steps} steps` };
      },
    },
    {
      id: "extended",
      label: "Extended Euclid",
      run(s) {
        const { g, x, y } = bezout(s.a, s.b);
        return { frames: extendedFrames(s.a, s.b), state: s, result: `gcd ${g} = ${x}·${s.a} + ${y}·${s.b}` };
      },
    },
  ],
  code: {
    euclid: ["while b != 0:", "  r = a mod b", "  a, b = b, r", "return a"],
    extended: [
      "(r0, s0, t0) = (a, 1, 0)",
      "(r1, s1, t1) = (b, 0, 1)",
      "while r1 != 0:",
      "  q = r0 div r1",
      "  (r0, r1) = (r1, r0 - q * r1)",
      "  (s0, s1) = (s1, s0 - q * s1)",
      "  (t0, t1) = (t1, t0 - q * t1)",
      "return gcd = r0, x = s0, y = t0",
    ],
  },
  practice: [
    {
      id: "gcd-value",
      label: "Find the gcd",
      generate(rng, difficulty): VizQuestion {
        const [a, b] = pair(rng, difficulty);
        const pairs = euclidPairs(a, b);
        const g = pairs.at(-1)![0];
        return {
          kind: "number",
          prompt: `What is gcd(${a}, ${b})?`,
          answer: g,
          explanation: `Replace (a, b) by (b, a mod b) until b is 0: ${pairs.map(([x, y]) => `(${x}, ${y})`).join(" → ")}. The gcd is ${g}.`,
          data: { a, b },
        };
      },
    },
    {
      id: "steps",
      label: "Number of steps",
      generate(rng, difficulty): VizQuestion {
        const fib = [1, 2, 3, 5, 8, 13, 21, 34, 55, 89, 144, 233];
        let a: number;
        let b: number;
        const fibCase = difficulty === 3 && rng.chance(0.5);
        if (fibCase) {
          const i = rng.int(4, fib.length - 2);
          [a, b] = [fib[i + 1], fib[i]];
        } else [a, b] = pair(rng, difficulty);
        const pairs = euclidPairs(a, b);
        return {
          kind: "number",
          prompt: `How many mod operations does Euclid's algorithm do on (${a}, ${b}), counting the last one that gives 0?`,
          answer: pairs.length - 1,
          explanation: `${pairs.map(([x, y]) => `(${x}, ${y})`).join(" → ")}: one mod per arrow, ${pairs.length - 1} in all.${fibCase ? " Neighbouring Fibonacci numbers are the slowest case: every quotient but the last is 1." : ""}`,
          data: { a, b },
        };
      },
    },
    {
      id: "bezout",
      label: "Bézout coefficients",
      generate(rng, difficulty): VizQuestion {
        const [a, b] = pair(rng, difficulty);
        const { g, x, y } = bezout(a, b);
        const right = `x = ${x}, y = ${y}`;
        const wrong = [
          [x + 1, y],
          [x, y + 1],
          [-x, -y],
          [y, x],
          [x - 1, y + 1],
          [x + 1, y - 1],
        ]
          .filter(([p, q]) => p * a + q * b !== g)
          .map(([p, q]) => `x = ${p}, y = ${q}`)
          .filter((s, i, arr) => s !== right && arr.indexOf(s) === i);
        const options = rng.shuffle([right, ...rng.shuffle(wrong).slice(0, 3)]);
        return {
          kind: "choice",
          prompt: `Which pair solves ${a}·x + ${b}·y = gcd(${a}, ${b}) = ${g}?`,
          options,
          answer: options.indexOf(right),
          explanation: `Extended Euclid keeps r = s·${a} + t·${b} on every row, and the last non-zero r is ${g} with s = ${x}, t = ${y}. Check: ${x}·${a} + ${y}·${b} = ${x * a + y * b}.`,
          data: { a, b, options },
        };
      },
    },
  ],
});
