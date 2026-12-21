import { numbersInput } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizInput, type VizQuestion } from "../../types.ts";

/**
 * Floyd's tortoise and hare on x0, f(x0), f(f(x0)), ... with f(x) = (A·x² + B·x + C) mod M. Every such sequence
 * runs down a tail of μ values into a loop of λ values (the shape of the Greek letter rho). Phase 1 moves the
 * tortoise 1 step and the hare 2 until they meet; phase 2 restarts the tortoise at x0 and moves both 1 step until
 * they meet again, at the first value on the loop (μ steps); phase 3 walks the hare once around the loop (λ steps).
 * The "table" op finds the same μ and λ the obvious way, by remembering where each value first appeared.
 */

type Params = { A: number; B: number; C: number; M: number; x0: number };
type State = Params;

const MAX_M = 16;

export const step = (p: Params, x: number) => (p.A * x * x + p.B * x + p.C) % p.M;

/** The values up to (not including) the first repeat, μ and λ, by remembering first positions. */
export function rho(p: Params): { values: number[]; mu: number; lam: number } {
  const first = new Map<number, number>();
  const values: number[] = [];
  let x = p.x0;
  while (!first.has(x)) {
    first.set(x, values.length);
    values.push(x);
    x = step(p, x);
  }
  const mu = first.get(x)!;
  return { values, mu, lam: values.length - mu };
}

/** Floyd without frames: ν (phase-1 steps, where they meet), μ and λ. */
/** Floyd's phase 1 without frames: the rounds until the tortoise and the hare meet, and where. */
export function floyd(p: Params): { nu: number; meet: number } {
  let t = step(p, p.x0);
  let h = step(p, step(p, p.x0));
  let nu = 1;
  while (t !== h) {
    t = step(p, t);
    h = step(p, step(p, h));
    nu++;
  }
  return { nu, meet: t };
}

export function fText(p: Params): string {
  const terms: string[] = [];
  if (p.A) terms.push(p.A === 1 ? "x²" : `${p.A}x²`);
  if (p.B) terms.push(p.B === 1 ? "x" : `${p.B}x`);
  if (p.C || !terms.length) terms.push(String(p.C));
  return `(${terms.join(" + ")}) mod ${p.M}`;
}

/** Places the rho: the tail left to right (zig-zagging if it is long), the loop as a circle on the right. */
function rhoNodes(values: number[], mu: number, lam: number): { id: string; x: number; y: number }[] {
  const GY = 0.62; // the renderer's height / width
  const cy = 31;
  const r = lam === 1 ? 0 : Math.min(27, Math.max(7, (lam * 10.8) / (2 * Math.PI)));
  const cx = mu === 0 ? 50 : 100 - r - 7;
  const pos: { x: number; y: number }[] = [];
  const xe = cx - r;
  const d = mu ? (xe - 6) / mu : 0;
  const amp = d >= 10 ? 0 : Math.sqrt(Math.max(0, 100 - d * d)) / 2 + 0.5;
  for (let k = 0; k < mu; k++) pos.push({ x: 6 + k * d, y: cy + (amp ? (k % 2 === (mu - 1) % 2 ? amp : -amp) : 0) });
  for (let k = 0; k < lam; k++) {
    const a = Math.PI + (2 * Math.PI * k) / lam;
    pos.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
  }
  return values.map((v, i) => ({ id: String(v), x: round(pos[i].x), y: round(Math.min(61, Math.max(1, pos[i].y)) / GY) }));
}

const round = (v: number) => Math.round(v * 10) / 10;

function rhoEdges(values: number[], mu: number, lam: number): [string, string][] {
  const out: [string, string][] = [];
  for (let i = 0; i + 1 < values.length; i++) out.push([String(values[i]), String(values[i + 1])]);
  // the edge that closes the loop (a fixed point would be a loop on itself, which is not drawn)
  if (lam > 1) out.push([String(values[values.length - 1]), String(values[mu])]);
  return out;
}

/** A still picture of the rho, used by the view and by practice. */
function rhoFrame(p: Params, note: string): VizFrame {
  const { values, mu, lam } = rho(p);
  return { graph: { nodes: rhoNodes(values, mu, lam), edges: rhoEdges(values, mu, lam), directed: true, roles: { pivot: [String(p.x0)] }, badges: { [String(p.x0)]: "x0" } }, note };
}

function floydFrames(p: Params): { frames: VizFrame[]; mu: number; lam: number } {
  // the rho only places the drawing; the pointers move by applying f, and μ and λ come from Floyd's own counters
  const layout = rho(p);
  const { values } = layout;
  const nodes = rhoNodes(values, layout.mu, layout.lam);
  const edges = rhoEdges(values, layout.mu, layout.lam);
  const f = (x: number) => step(p, x);
  const frames: VizFrame[] = [];
  const snap = (
    t: number,
    h: number,
    note: string,
    line: number,
    vars: Record<string, string | number>,
    extra: { lit?: [number, number][]; loop?: { start: number; mu: number; lam: number } } = {},
  ): VizFrame => {
    const [ts, hs] = [String(t), String(h)];
    const loop = extra.loop;
    return {
      graph: {
        nodes,
        edges,
        directed: true,
        roles: loop ? { found: [String(loop.start)], sorted: values.slice(loop.mu, loop.mu + loop.lam).map(String) } : t === h ? { found: [ts] } : { compare: [ts], pivot: [hs] },
        badges: t === h ? { [ts]: "T,H" } : { [ts]: "T", [hs]: "H" },
        activeEdges: (extra.lit ?? []).map(([a, b]) => [String(a), String(b)] as [string, string]),
      },
      array: values.slice(),
      pointers: { T: values.indexOf(t), H: values.indexOf(h) },
      range: loop ? [loop.mu, loop.mu + loop.lam - 1] : undefined,
      vars,
      line,
      note,
    };
  };
  let t = p.x0;
  let h = p.x0;
  frames.push(snap(t, h, `The tortoise T and the hare H both start at x0 = ${p.x0}. Each round T takes 1 step of f and H takes 2.`, 1, { round: 0, t, h }));
  // phase 1: T one step, H two, until they meet
  let nu = 0;
  do {
    nu++;
    const [t0, h0, h1] = [t, h, f(h)];
    t = f(t);
    h = f(h1);
    const lit: [number, number][] = [
      [t0, t],
      [h0, h1],
      [h1, h],
    ];
    frames.push(
      snap(
        t,
        h,
        t !== h
          ? `T steps to ${t}, H jumps two steps to ${h}. They differ, so go again.`
          : `They meet at ${t} after ${nu} round${nu === 1 ? "" : "s"}. H has gone ${nu} steps further than T, all of it laps of the loop, so ${nu} is a multiple of λ.`,
        t !== h ? 2 : 3,
        { round: nu, t, h },
        { lit },
      ),
    );
  } while (t !== h);
  // phase 2: T back to x0, both one step, until they meet at the start of the loop
  t = p.x0;
  frames.push(snap(t, h, `Send T back to x0 = ${p.x0}; H stays at the meeting point. From now on both take 1 step at a time.`, 4, { mu: 0, t, h }));
  let mu = 0;
  while (t !== h) {
    const [t0, h0] = [t, h];
    t = f(t);
    h = f(h);
    mu++;
    frames.push(
      snap(
        t,
        h,
        t === h
          ? `Both reach ${t}: T took ${mu} step${mu === 1 ? "" : "s"} from x0, so the loop starts at index μ = ${mu}.`
          : `T steps to ${t}, H to ${h}. Not equal yet, so μ is more than ${mu - 1}.`,
        6,
        { mu, t, h },
        {
          lit: [
            [t0, t],
            [h0, h],
          ],
        },
      ),
    );
  }
  if (mu === 0) frames.push(snap(t, h, `T and H are already equal: x0 itself is on the loop, so μ = 0.`, 5, { mu: 0, t, h }));
  else frames.push(snap(t, h, `Why it works: H is ${nu} steps ahead, a whole number of laps, so once T reaches the loop after μ steps they stand on the same value.`, 5, { mu, t, h }));
  // phase 3: hold T, walk H once around the loop
  const start = t;
  let lam = 1;
  h = f(t);
  frames.push(snap(t, h, `Hold T at ${t}, the first value on the loop, and walk H around once, counting steps.`, 7, { mu, lam, h }, { lit: [[t, h]] }));
  while (t !== h) {
    const h0 = h;
    h = f(h);
    lam++;
    frames.push(snap(t, h, h === t ? `H is back at ${t} after ${lam} steps: the loop has length λ = ${lam}.` : `H steps to ${h}: λ is at least ${lam}.`, 9, { mu, lam, h }, { lit: [[h0, h]] }));
  }
  if (lam === 1) frames.push(snap(t, h, `f(${t}) = ${t}: one step lands H back on T, a fixed point, so λ = 1.`, 8, { mu, lam: 1, h }));
  frames.push(
    snap(
      start,
      start,
      `μ = ${mu}, λ = ${lam}: ${mu} value${mu === 1 ? "" : "s"} before the loop, then a loop of ${lam}. Floyd needed two pointers and no table.`,
      10,
      { mu, lam },
      { loop: { start, mu, lam } },
    ),
  );
  return { frames, mu, lam };
}

function tableFrames(p: Params): VizFrame[] {
  const { values, mu, lam } = rho(p);
  const nodes = rhoNodes(values, mu, lam);
  const edges = rhoEdges(values, mu, lam);
  const frames: VizFrame[] = [];
  const snap = (i: number, note: string, line: number, extra: { hit?: boolean } = {}): VizFrame => {
    const seen = values.slice(0, i).map(String);
    const cur = String(i < values.length ? values[i] : values[mu]);
    return {
      graph: {
        nodes,
        edges,
        directed: true,
        roles: extra.hit ? { found: [cur], sorted: seen } : { compare: i < values.length ? [cur] : [], sorted: seen },
        badges: Object.fromEntries(values.slice(0, i).map((v, k) => [String(v), `#${k}`])),
      },
      array: values.slice(),
      pointers: { x: i < values.length ? i : mu },
      stacks: [{ label: "Seen", kind: "queue", items: values.slice(0, i) }],
      vars: { i, x: i < values.length ? values[i] : values[mu] },
      line,
      note,
    };
  };
  frames.push(snap(0, `Walk the sequence from x0 = ${p.x0}, writing down the index where each value first shows up.`, 1));
  for (let i = 0; i < values.length; i++) {
    frames.push(snap(i, `${values[i]} is new: remember it as index ${i}, then step to f(${values[i]}) = ${step(p, values[i])}.`, 3));
  }
  frames.push(snap(values.length, `${values[mu]} was seen before, at index ${mu}. So the loop starts at μ = ${mu} and is ${values.length} − ${mu} = ${lam} long.`, 5, { hit: true }));
  frames.push({ ...snap(values.length, `μ = ${mu}, λ = ${lam}, the same as Floyd, but this table holds ${values.length} values; Floyd keeps only two.`, 5, { hit: true }), range: [mu, mu + lam - 1] });
  return frames;
}

// ── input ──

const base = numbersInput({ label: "A, B, C, M, x0", minLen: 5, maxLen: 5, min: 0, max: 99, randomLen: [5, 5], default: "1, 0, 3, 13, 5" });

const input: VizInput<number[]> = {
  ...base,
  help: `Five whole numbers A, B, C, M, x0 for f(x) = (A·x² + B·x + C) mod M: A, B, C from 0 to 99, M from 2 to ${MAX_M}, and x0 below M.`,
  placeholder: "1, 0, 3, 13, 5",
  presets: [
    { label: "x² + 3 mod 13 (tail 3, loop 5)", text: "1, 0, 3, 13, 5" },
    { label: "Long tail, fixed point", text: "1, 0, 9, 13, 2" },
    { label: "Short loop of 2", text: "1, 0, 1, 6, 0" },
    { label: "x + 3 mod 10 (no tail)", text: "0, 1, 3, 10, 0" },
    { label: "x0 maps to itself", text: "1, 0, 0, 10, 1" },
  ],
  random(rng: Rng) {
    let best = [1, 0, 3, 13, 5];
    for (let k = 0; k < 20; k++) {
      const M = rng.int(6, MAX_M);
      const cand = [rng.pick([0, 1, 1, 2]), rng.int(0, M - 1), rng.int(0, M - 1), M, rng.int(0, M - 1)];
      const r = rho({ A: cand[0], B: cand[1], C: cand[2], M, x0: cand[4] });
      best = cand;
      if (r.values.length >= 4) break;
    }
    return best.join(", ");
  },
  parse(text: string) {
    const r = base.parse(text);
    if (!r.ok) return r;
    const [, , , M, x0] = r.value;
    if (M < 2 || M > MAX_M) return { ok: false, error: `Keep the modulus M (the 4th number) between 2 and ${MAX_M}, so the loop fits on screen.` };
    if (x0 >= M) return { ok: false, error: `The start x0 (the 5th number) must be below M = ${M}.` };
    return r;
  },
};

const toParams = ([A, B, C, M, x0]: number[]): Params => ({ A, B, C, M, x0 });

/** Random parameters whose rho satisfies `ok`, with a fixed fallback. */
function randomParams(rng: Rng, mLo: number, mHi: number, ok: (r: { mu: number; lam: number }) => boolean): Params {
  for (let k = 0; k < 60; k++) {
    const M = rng.int(mLo, mHi);
    const p = { A: rng.pick([0, 1, 1, 2]), B: rng.int(0, M - 1), C: rng.int(0, M - 1), M, x0: rng.int(0, M - 1) };
    if (ok(rho(p))) return p;
  }
  return { A: 1, B: 0, C: 3, M: 13, x0: 5 };
}

export default defineSim<State, number[]>({
  slug: "cycle-finding",
  title: "Cycle finding (Floyd)",
  category: "geometry-math",
  summary: "Tortoise and hare on x → (A·x² + B·x + C) mod M: find where the loop starts (μ) and its length (λ).",
  intro:
    "Apply f again and again from x0. There are only M possible values, so a value must repeat, and from then on the sequence loops forever: a tail of **μ** values, then a loop of **λ**. Each arrow goes from x to f(x).\n\nFloyd's method finds μ and λ with two pointers and no memory: the tortoise **T** (outlined) moves one step at a time, the hare **H** (dark) two. Once both are on the loop the hare gains one step per round, so it must land on the tortoise. The same idea finds a cycle in a linked list.",
  kind: "algorithm",
  keywords: ["tortoise and hare", "floyd", "rho", "linked list cycle", "functional graph", "pollard", "mu lambda"],
  complexity: [
    { label: "Time", value: "O(μ + λ)", note: "Phase 1 takes at most μ + λ rounds, phases 2 and 3 take μ and λ steps." },
    { label: "Extra space", value: "O(1)", note: "Two values. The table method needs O(μ + λ)." },
  ],
  input,
  init: toParams,
  view: (s) => {
    const { values } = rho(s);
    return { ...rhoFrame(s, `f(x) = ${fText(s)} from x0 = ${s.x0}: ${values.length} different values before the sequence repeats. Run Floyd to find μ and λ.`), array: values.slice() };
  },
  snapshot: (s) => [s.A, s.B, s.C, s.M, s.x0],
  ops: [
    {
      id: "floyd",
      label: "Tortoise and hare",
      run(s) {
        const { frames, mu, lam } = floydFrames(s);
        return { frames, state: s, result: `μ = ${mu}, λ = ${lam}` };
      },
    },
    {
      id: "table",
      label: "Table of first visits",
      run(s) {
        const { mu, lam } = rho(s);
        return { frames: tableFrames(s), state: s, result: `μ = ${mu}, λ = ${lam}` };
      },
    },
  ],
  code: {
    floyd: [
      "t = x0; h = x0",
      "repeat: t = f(t); h = f(f(h))",
      "until t == h",
      "t = x0; mu = 0",
      "while t != h:",
      "  t = f(t); h = f(h); mu = mu + 1",
      "lam = 1; h = f(t)",
      "while t != h:",
      "  h = f(h); lam = lam + 1",
      "return mu, lam",
    ],
    table: ["first = empty map; x = x0; i = 0", "while x is not in first:", "  first[x] = i", "  x = f(x); i = i + 1", "mu = first[x]; lam = i - mu"],
  },
  practice: [
    {
      id: "mu-lambda",
      label: "Tail and loop length",
      generate(rng, difficulty): VizQuestion {
        const p = randomParams(rng, 5, difficulty === 3 ? 13 : 10, (r) => r.mu >= 1 && r.lam >= 2);
        const { values, mu, lam } = rho(p);
        const seq = [...values, values[mu]].join(", ");
        const why = `The values are ${seq}, … The first repeat is ${values[mu]}, first seen at index ${mu}: so μ = ${mu}, and the loop ${values.slice(mu).join(" → ")} has λ = ${lam}.`;
        const data = { ...p };
        if (difficulty === 1) return { kind: "number", prompt: `A sequence goes ${seq}, … and repeats from there. How long is the loop (λ)?`, answer: lam, explanation: why, data };
        if (difficulty === 2) return { kind: "number", prompt: `x0 = ${p.x0} and f(x) = ${fText(p)}. How many values come before the loop starts (μ)?`, answer: mu, explanation: why, data };
        return { kind: "text", prompt: `x0 = ${p.x0} and f(x) = ${fText(p)}. Type μ and λ, separated by a space.`, answer: [`${mu} ${lam}`], explanation: why, data };
      },
    },
    {
      id: "meet",
      label: "Where they meet",
      generate(rng, difficulty): VizQuestion {
        const p = randomParams(rng, 6, difficulty === 1 ? 9 : difficulty === 2 ? 12 : MAX_M, (r) => r.mu + r.lam >= 4 && r.lam >= 2 && (difficulty === 1 || r.mu >= 1));
        const { nu, meet } = floyd(p);
        return {
          kind: "pick",
          prompt: `The tortoise moves 1 step and the hare 2, both from x0 = ${p.x0}. Tap the value where they first meet.`,
          answer: String(meet),
          explanation: `Follow the arrows: after round ${nu} the tortoise has taken ${nu} steps and the hare ${2 * nu}, and both stand on ${meet}. That is the first round where ${2 * nu} − ${nu} = ${nu} is a whole number of laps with the tortoise already on the loop.`,
          frame: rhoFrame(p, `Arrows go from x to f(x) = ${fText(p)}.`),
          data: { ...p },
        };
      },
    },
    {
      id: "phase-one",
      label: "Rounds in phase 1",
      generate(rng, difficulty): VizQuestion {
        const p = randomParams(rng, 6, difficulty === 1 ? 9 : MAX_M, (r) => r.mu + r.lam >= 4);
        const { nu } = floyd(p);
        const { mu, lam } = rho(p);
        return {
          kind: "number",
          prompt: `x0 = ${p.x0}, f(x) = ${fText(p)}. How many rounds (tortoise 1 step, hare 2) until they first stand on the same value?`,
          answer: nu,
          explanation: `They meet in the first round i where the tortoise is on the loop (i ≥ μ = ${mu}) and the hare's lead of i steps is a multiple of λ = ${lam}: the smallest such i ≥ 1 is ${nu}.`,
          frame: rhoFrame(p, `Arrows go from x to f(x).`),
          data: { ...p },
        };
      },
    },
  ],
});
