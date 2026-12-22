import { numbersInput } from "../../input.ts";
import { defineSim, type VizFrame, type VizInput, type VizQuestion } from "../../types.ts";

/**
 * The sieve of Eratosthenes on a grid of 1..n. Each number still unmarked when the scan reaches it is prime, and its
 * multiples get crossed out, starting from p² (smaller multiples have a smaller prime factor and are crossed already)
 * or, with the toggle off, from 2p to show the wasted work. The scan stops once p² > n. A second op tests one number
 * by trial division up to its square root, for comparison.
 */

type State = { n: number };
type CellTone = "active" | "done" | "path" | "wall";

const MAX_N = 150;

/** Primes up to n and the number of crossings made (counting repeats), without frames. */
export function sievePlain(n: number, fromSquare = true): { primes: number[]; crossings: number } {
  const crossed = new Array<boolean>(n + 1).fill(false);
  let crossings = 0;
  for (let p = 2; p * p <= n; p++) {
    if (crossed[p]) continue;
    for (let m = fromSquare ? p * p : 2 * p; m <= n; m += p) {
      crossed[m] = true;
      crossings++;
    }
  }
  const primes: number[] = [];
  for (let k = 2; k <= n; k++) if (!crossed[k]) primes.push(k);
  return { primes, crossings };
}

export const smallestFactor = (x: number) => {
  for (let d = 2; d * d <= x; d++) if (x % d === 0) return d;
  return x;
};

function grid(n: number, cols: number): number[][] {
  const rows: number[][] = [];
  for (let v = 1; v <= n; v++) {
    if ((v - 1) % cols === 0) rows.push([]);
    rows[rows.length - 1].push(v);
  }
  return rows;
}

const at = (v: number, cols: number) => ({ r: Math.floor((v - 1) / cols), c: (v - 1) % cols });

function sieveFrames(n: number, fromSquare: boolean, cols: number): { frames: VizFrame[]; primes: number[]; crossings: number } {
  const crossed = new Set<number>([1]);
  const by = new Map<number, number>();
  const primes: number[] = [];
  let crossings = 0;
  const frames: VizFrame[] = [];
  const g = grid(n, cols);
  const snap = (note: string, line: number, p: number | null, m: number | null, extra: { final?: boolean } = {}): VizFrame => {
    const tones = new Map<number, CellTone>();
    for (const v of crossed) tones.set(v, "done");
    for (const q of primes) tones.set(q, "path");
    if (extra.final) for (let v = 2; v <= n; v++) if (!crossed.has(v)) tones.set(v, "path");
    if (p !== null) tones.set(p, "active");
    if (m !== null) tones.set(m, "wall");
    return {
      grid: g,
      cells: [...tones].map(([v, tone]) => ({ ...at(v, cols), tone })),
      vars: { p: p ?? "–", m: m ?? "–", crossings, primes: extra.final ? n - crossed.size : primes.length },
      line,
      note,
    };
  };
  frames.push(snap(`Write 1 to ${n}. 1 is not prime, so it starts crossed out (grey). Every other number starts unmarked.`, 1, null, null));
  let p = 2;
  for (; p * p <= n; p++) {
    if (crossed.has(p)) {
      frames.push(snap(`${p} is crossed out (a multiple of ${by.get(p)}), so skip it: its multiples are multiples of ${by.get(p)} too and are handled.`, 3, p, null));
      continue;
    }
    primes.push(p);
    const start = fromSquare ? p * p : 2 * p;
    frames.push(
      snap(
        fromSquare
          ? `${p} is unmarked, so no smaller prime divides it: ${p} is prime. Cross its multiples from ${p}² = ${p * p}; smaller ones have a smaller factor.`
          : `${p} is unmarked, so no smaller prime divides it: ${p} is prime. Cross its multiples from 2 × ${p} = ${2 * p}.`,
        4,
        p,
        null,
      ),
    );
    for (let m = start; m <= n; m += p) {
      crossings++;
      const again = crossed.has(m);
      frames.push(snap(again ? `${m} = ${p} × ${m / p} was already crossed out by ${by.get(m)}. Crossing it again is wasted work.` : `Cross out ${m} = ${p} × ${m / p}.`, 6, p, m));
      if (!again) {
        crossed.add(m);
        by.set(m, p);
      }
    }
  }
  const left = [];
  for (let v = 2; v <= n; v++) if (!crossed.has(v)) left.push(v);
  frames.push(snap(`${p}² = ${p * p} > ${n}, so stop: a composite number up to ${n} has a prime factor of at most ${rootText(n)}, so it is crossed out by now.`, 2, null, null));
  frames.push(snap(`Every number still unmarked is prime: ${left.length} primes up to ${n}, found with ${crossings} crossings.`, 7, null, null, { final: true }));
  return { frames, primes: left, crossings };
}

/** √n as text: exact for a square, else marked as rounded down. */
function rootText(n: number): string {
  const r = Math.floor(Math.sqrt(n));
  return r * r === n ? `√${n} = ${r}` : `√${n} (${r} rounded down)`;
}

function trialFrames(x: number): { frames: VizFrame[]; factor: number } {
  const cands: number[] = [];
  for (let d = 2; d * d <= x; d++) cands.push(d);
  const frames: VizFrame[] = [];
  const base = (extra: Partial<VizFrame>, note: string, line: number): VizFrame => ({ ...(cands.length ? { array: cands } : {}), note, line, ...extra });
  if (!cands.length) {
    frames.push(base({ vars: { x } }, `2 × 2 = 4 > ${x}, so there is no divisor to try: ${x} is prime.`, 3));
    return { frames, factor: x };
  }
  frames.push(base({ vars: { x, d: "–" } }, `Is ${x} prime? Try each d from 2 while d × d ≤ ${x}: a factor bigger than √${x} would pair with one smaller than it.`, 1));
  for (let i = 0; i < cands.length; i++) {
    const d = cands[i];
    const r = x % d;
    const done = Array.from({ length: i }, (_, k) => k);
    if (r === 0) {
      frames.push(base({ pointers: { d: i }, roles: { found: [i] }, done, vars: { x, d, "x mod d": r } }, `${x} mod ${d} = 0: ${d} divides ${x} (${x} = ${d} × ${x / d}), so ${x} is not prime.`, 2));
      return { frames, factor: d };
    }
    frames.push(base({ pointers: { d: i }, roles: { compare: [i] }, done, vars: { x, d, "x mod d": r } }, `${x} mod ${d} = ${r}, not 0: ${d} does not divide ${x}.`, 2));
  }
  frames.push(
    base(
      { roles: { sorted: cands.map((_, k) => k) }, vars: { x, d: "–" } },
      `No d up to ${rootText(x)} divides ${x}, so ${x} is prime after ${cands.length} division${cands.length === 1 ? "" : "s"}.`,
      3,
    ),
  );
  return { frames, factor: x };
}

const base = numbersInput({ label: "Up to n", minLen: 1, maxLen: 1, min: 2, max: MAX_N, default: "100" });

const input: VizInput<number[]> = {
  ...base,
  help: `One whole number n from 2 to ${MAX_N}: the sieve finds every prime up to n.`,
  placeholder: "100",
  presets: [
    { label: "Up to 100", text: "100" },
    { label: "Up to 30", text: "30" },
    { label: `Up to ${MAX_N}`, text: String(MAX_N) },
    { label: "Up to 2 (smallest)", text: "2" },
    { label: "Up to 48 (just under 7²)", text: "48" },
  ],
  random: (rng) => String(rng.int(20, 120)),
};

const TEN = [
  { value: "10", label: "10" },
  { value: "6", label: "6" },
];

export default defineSim<State, number[]>({
  slug: "sieve",
  title: "Sieve of Eratosthenes",
  category: "geometry-math",
  summary: "Find every prime up to n by crossing out multiples, starting each prime at its square.",
  intro:
    "Scan from 2. A number that is still unmarked when the scan reaches it has no smaller prime factor, so it is **prime**; cross out all its multiples. Once p² passes n, every number left unmarked is prime.\n\nThe filled cell is the prime being used, the dark cell was just crossed out, grey cells are composite and outlined cells are primes found so far. Rows of 6 show that every prime above 3 sits next to a multiple of 6.",
  kind: "algorithm",
  keywords: ["eratosthenes", "prime sieve", "primes", "number theory", "trial division", "composite"],
  complexity: [
    { label: "Time", value: "O(n log log n)", note: "The crossings add up to n/2 + n/3 + n/5 + …, which grows like n log log n." },
    { label: "Space", value: "O(n)", note: "One mark per number." },
    { label: "Trial division", value: "O(√x)", note: "For a single number x, try divisors up to √x." },
  ],
  input,
  init: ([n]) => ({ n }),
  view: (s) => ({ grid: grid(s.n, 10), cells: [{ ...at(1, 10), tone: "done" }], note: `The numbers 1 to ${s.n}. Run the sieve to cross out every composite.` }),
  snapshot: (s) => s.n,
  ops: [
    {
      id: "sieve",
      label: "Run the sieve",
      params: [
        { id: "fromSquare", label: "Start at p²", kind: "toggle", default: true },
        { id: "cols", label: "Row length", kind: "choice", options: TEN, default: "10" },
      ],
      code: (p) => (p.fromSquare ? "sieve" : "sieve-2p"),
      run(s, p) {
        const { frames, primes, crossings } = sieveFrames(s.n, p.fromSquare === true, Number(p.cols));
        return { frames, state: s, result: `${primes.length} primes, ${crossings} crossings` };
      },
    },
    {
      id: "trial",
      label: "Trial division",
      params: [{ id: "x", label: "Number", kind: "number", min: 2, max: 400, default: 91 }],
      run(s, p) {
        const x = p.x as number;
        const { frames, factor } = trialFrames(x);
        return { frames, state: s, result: factor === x ? `${x} is prime` : `${x} = ${factor} × ${x / factor}` };
      },
    },
  ],
  code: {
    sieve: [
      "cross out 1; leave 2..n unmarked",
      "for p = 2, 3, ... while p * p <= n:",
      "  if p is crossed out: skip it",
      "  p is prime",
      "  for m = p * p, p * p + p, ... up to n:",
      "    cross out m",
      "every unmarked number is prime",
    ],
    "sieve-2p": [
      "cross out 1; leave 2..n unmarked",
      "for p = 2, 3, ... while p * p <= n:",
      "  if p is crossed out: skip it",
      "  p is prime",
      "  for m = 2 * p, 3 * p, ... up to n:",
      "    cross out m",
      "every unmarked number is prime",
    ],
    trial: ["for d = 2, 3, ... while d * d <= x:", "  if x mod d == 0: x is not prime", "x is prime: nothing up to √x divides it"],
  },
  practice: [
    {
      id: "count-primes",
      label: "How many primes",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? rng.int(10, 30) : difficulty === 2 ? rng.int(31, 60) : rng.int(61, 120);
        const { primes } = sievePlain(n);
        return {
          kind: "number",
          prompt: `How many primes are there from 2 to ${n}?`,
          answer: primes.length,
          explanation: `Sieve with ${sievePlain(n)
            .primes.filter((q) => q * q <= n)
            .join(", ")}: what survives is ${primes.join(", ")}. That is ${primes.length} primes.`,
          frame: { grid: grid(n, 10), cells: [{ ...at(1, 10), tone: "done" }], note: `1 to ${n}.` },
          data: { n },
        };
      },
    },
    {
      id: "crossed-by",
      label: "Which prime crosses it out",
      generate(rng, difficulty): VizQuestion {
        const hi = difficulty === 1 ? 50 : difficulty === 2 ? 100 : MAX_N;
        const ok = (x: number) => smallestFactor(x) !== x && (difficulty === 1 || x % 2 === 1) && (difficulty < 3 || smallestFactor(x) >= 5);
        const pool = Array.from({ length: hi - 3 }, (_, k) => k + 4).filter(ok);
        const x = rng.pick(pool);
        const f = smallestFactor(x);
        return {
          kind: "number",
          prompt: `The sieve runs up to ${hi}. Which prime is the first to cross out **${x}**?`,
          answer: f,
          explanation: `Primes cross out in increasing order, so ${x} falls to its smallest prime factor. ${Array.from({ length: f - 2 }, (_, k) => k + 2)
            .filter((d) => smallestFactor(d) === d)
            .map((d) => `${d} does not divide ${x}`)
            .join(", ")}${f > 2 ? ", but " : ""}${x} = ${f} × ${x / f}: ${f}.`,
          data: { x },
        };
      },
    },
    {
      id: "crossings",
      label: "Counting crossings",
      generate(rng, difficulty): VizQuestion {
        if (difficulty === 3) {
          const n = rng.int(20, 60);
          const { crossings } = sievePlain(n, true);
          const used = sievePlain(n).primes.filter((q) => q * q <= n);
          return {
            kind: "number",
            prompt: `The sieve runs up to ${n}, each prime starting at its square. How many crossings does it make in total, repeats included?`,
            answer: crossings,
            explanation: `Only primes with p² ≤ ${n} cross anything: ${used.join(", ")}. Prime p crosses p², p² + p, … up to ${n}: ${used.map((q) => `${Math.floor((n - q * q) / q) + 1}`).join(" + ")} = ${crossings}.`,
            data: { n, p: 0 },
          };
        }
        const p = difficulty === 1 ? rng.pick([2, 3]) : rng.pick([3, 5, 7]);
        const n = rng.int(p * p + p, difficulty === 1 ? 60 : 120);
        const count = Math.floor((n - p * p) / p) + 1;
        const crossed = Array.from({ length: count }, (_, k) => p * p + k * p);
        const last = crossed[count - 1];
        const shown = count <= 4 ? crossed.join(", ") : `${crossed.slice(0, 3).join(", ")}, … up to ${last}, the last multiple of ${p} at most ${n}`;
        return {
          kind: "number",
          prompt: `The sieve runs up to ${n} and each prime starts at its square. How many numbers does the prime **${p}** cross out (repeats included)?`,
          answer: count,
          explanation: `${p} crosses ${shown}: (${last} − ${p * p}) / ${p} + 1 = ${count}.`,
          data: { n, p },
        };
      },
    },
  ],
});
