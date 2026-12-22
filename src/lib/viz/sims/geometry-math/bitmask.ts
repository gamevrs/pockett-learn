import { numbersInput } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizInput, type VizQuestion } from "../../types.ts";

/**
 * An 8-bit mask S as a row of bits. Cell j of the array is bit j (worth 2^j), so bit 0 sits on the left and the row
 * reads the other way round from written binary; the variables table shows the usual written form. Set, clear, toggle
 * and check change or read one bit; lowbit isolates the lowest 1 with S & -S; subsets lists every submask of S from
 * largest to smallest with sub = (sub - 1) & S; popcount drops the lowest 1 until nothing is left.
 */

type State = { mask: number };

const W = 8;
const FULL = (1 << W) - 1;

const bin = (x: number) => (x & FULL).toString(2).padStart(W, "0");
const bitsOf = (x: number) => Array.from({ length: W }, (_, j) => (x >> j) & 1);
const onesOf = (x: number) => bitsOf(x).flatMap((b, j) => (b ? [j] : []));
const popcount = (x: number) => onesOf(x).length;
const lowIndex = (x: number) => onesOf(x)[0] ?? -1;
const upTo = (k: number) => Array.from({ length: k + 1 }, (_, i) => i);
const describe = (x: number) => `${x} (${bin(x)})`;

const CODE: Record<string, string[]> = {
  set: ["m = 1 << j        (only bit j is 1)", "S = S | m         (OR turns bit j on)", "return S"],
  check: ["m = 1 << j", "if S & m != 0: bit j is on", "else: bit j is off"],
  clear: ["m = 1 << j", "keep = ~m         (every bit but j is 1)", "S = S & keep      (AND turns bit j off)", "return S"],
  toggle: ["m = 1 << j", "S = S ^ m         (XOR flips bit j)", "return S"],
  lowbit: ["if S == 0: return 0", "flipped = ~S", "neg = flipped + 1   (two's complement: -S)", "low = S & neg", "return low"],
  subsets: ["sub = S", "loop:", "  visit sub", "  if sub == 0: stop", "  sub = (sub - 1) & S"],
  popcount: ["x = S; count = 0   (x is a working copy)", "while x != 0:", "  x = x & (x - 1)   (drops the lowest 1)", "  count = count + 1", "return count"],
};

function bitsFrame(x: number, note: string, extra: Partial<VizFrame> = {}): VizFrame {
  return { array: bitsOf(x), note, ...extra };
}

type OneBit = "set" | "clear" | "toggle";

/** The new mask after one single-bit op (also what practice answers use). */
export function applyBitOp(mask: number, op: OneBit, j: number): number {
  const m = 1 << j;
  if (op === "set") return mask | m;
  if (op === "clear") return mask & ~m & FULL;
  return (mask ^ m) & FULL;
}

function oneBitFrames(mask: number, op: OneBit, j: number): { frames: VizFrame[]; next: number } {
  const m = 1 << j;
  const was = (mask >> j) & 1;
  const next = applyBitOp(mask, op, j);
  const vars = (s: number, extra: Record<string, string | number> = {}) => ({ S: s, binary: bin(s), ...extra });
  const frames: VizFrame[] = [
    bitsFrame(mask, `1 << ${j} is ${m}: a mask whose only 1 is bit ${j} (${bin(m)}). Bit ${j} of S is ${was} now.`, { pointers: { j }, roles: { compare: [j] }, line: 1, vars: vars(mask, { m }) }),
  ];
  if (op === "set") {
    frames.push(
      bitsFrame(
        next,
        was ? `Bit ${j} was already 1, and x | 1 is 1, so OR changes nothing: S stays ${mask}.` : `x | 0 = x keeps every other bit, and bit ${j} becomes 1: S is now ${describe(next)}.`,
        {
          pointers: { j },
          roles: was ? { found: [j] } : { swap: [j] },
          line: 2,
          vars: vars(next, { m }),
        },
      ),
    );
  } else if (op === "clear") {
    const keep = ~m & FULL;
    frames.push(bitsFrame(keep, `~m flips the mask: now every bit is 1 except bit ${j} (${bin(keep)}).`, { pointers: { j }, roles: { compare: [j] }, line: 2, vars: vars(mask, { keep }) }));
    frames.push(
      bitsFrame(next, was ? `x & 1 = x keeps every other bit, and x & 0 = 0 turns bit ${j} off: S is now ${describe(next)}.` : `Bit ${j} was already 0, so AND changes nothing: S stays ${mask}.`, {
        pointers: { j },
        roles: was ? { swap: [j] } : { found: [j] },
        line: 3,
        vars: vars(next, { keep }),
      }),
    );
  } else {
    frames.push(
      bitsFrame(next, `x ^ 0 = x keeps every other bit, and x ^ 1 flips bit ${j} from ${was} to ${1 - was}: S is now ${describe(next)}.`, {
        pointers: { j },
        roles: { swap: [j] },
        line: 2,
        vars: vars(next, { m }),
      }),
    );
  }
  return { frames, next };
}

/** Submasks of S from largest to smallest, the order sub = (sub - 1) & S visits them. */
export function submasks(mask: number): number[] {
  const out: number[] = [];
  let sub = mask;
  for (;;) {
    out.push(sub);
    if (sub === 0) break;
    sub = (sub - 1) & mask;
  }
  return out;
}

function subsetFrames(mask: number): VizFrame[] {
  const outside = upTo(W - 1).filter((j) => !((mask >> j) & 1));
  const all = submasks(mask);
  const frames: VizFrame[] = [];
  all.forEach((sub, k) => {
    const vars = { S: mask, sub, binary: bin(sub), listed: `${k + 1} of ${all.length}` };
    const marks = { roles: { found: onesOf(sub) }, done: outside, vars };
    if (k === 0) {
      frames.push(bitsFrame(sub, `Start with sub = S = ${mask}. Grey bits are 0 in S, so no subset may use them. Green bits are in this subset.`, { ...marks, line: 1 }));
      return;
    }
    const prev = all[k - 1];
    const minus = prev - 1;
    frames.push(
      bitsFrame(
        sub,
        sub === 0
          ? `${prev} − 1 = ${minus}, and & S leaves 0: the empty set, the last subset. All ${all.length} = 2^${popcount(mask)} subsets are listed.`
          : `${prev} − 1 = ${bin(minus)}: the lowest 1 goes off and the bits below it turn on. & S drops bits S lacks: ${sub}.`,
        { ...marks, line: sub === 0 ? 4 : 5 },
      ),
    );
  });
  if (mask === 0) frames.push(bitsFrame(0, "S is 0, the empty set, so its only subset is itself: 1 subset.", { done: outside, line: 4, vars: { S: 0, sub: 0, binary: bin(0), listed: "1 of 1" } }));
  return frames;
}

function lowbitFrames(mask: number): VizFrame[] {
  if (mask === 0) return [bitsFrame(0, "S is 0: it has no 1 bits, so S & -S is 0.", { line: 1, vars: { S: 0, low: 0 } })];
  const k = lowIndex(mask);
  const flipped = ~mask & FULL;
  const neg = (flipped + 1) & FULL;
  const low = mask & neg;
  return [
    bitsFrame(mask, `S = ${describe(mask)}. Its lowest 1 is bit ${k}; S & -S finds it without a loop.`, { pointers: { low: k }, line: 1, vars: { S: mask, binary: bin(mask) } }),
    bitsFrame(flipped, `~S flips every bit. The 0s of S below bit ${k} become 1s, and bit ${k} itself becomes 0.`, {
      pointers: { low: k },
      roles: { compare: upTo(k) },
      line: 2,
      vars: { S: mask, "~S": flipped, binary: bin(flipped) },
    }),
    bitsFrame(neg, `Adding 1 carries through those 1s, turning them back to 0, and stops at bit ${k}, which becomes 1. Above it, -S is still ~S.`, {
      pointers: { low: k },
      roles: { swap: upTo(k) },
      line: 3,
      vars: { S: mask, "-S": neg, binary: bin(neg) },
    }),
    bitsFrame(low, `Above bit ${k}, S and -S are opposite; below it both are 0. Only bit ${k} is 1 in both: S & -S = ${low}.`, {
      pointers: { low: k },
      roles: { found: [k] },
      line: 4,
      vars: { S: mask, low, binary: bin(low) },
    }),
  ];
}

function popcountFrames(mask: number): { frames: VizFrame[]; count: number } {
  const frames: VizFrame[] = [bitsFrame(mask, `Count the 1 bits of S = ${mask}. Copy it to x, so S stays as it is; each round removes exactly one 1 from x, so the loop runs once per 1.`, { line: 1, vars: { S: mask, x: mask, count: 0 } })];
  let s = mask;
  let count = 0;
  while (s !== 0) {
    const k = lowIndex(s);
    frames.push(
      bitsFrame(s, `x − 1 turns bit ${k}, the lowest 1, into 0 and the bits below it into 1s; & x then clears all of those.`, {
        pointers: { low: k },
        roles: { removed: [k] },
        line: 3,
        vars: { S: mask, x: s, count },
      }),
    );
    s = s & (s - 1);
    count++;
    frames.push(bitsFrame(s, `Bit ${k} is gone: x = ${s}, count = ${count}.`, { pointers: { low: k }, roles: { swap: [k] }, line: 4, vars: { S: mask, x: s, count } }));
  }
  frames.push(bitsFrame(s, `x is 0, so S = ${mask} had ${count} set bit${count === 1 ? "" : "s"}.`, { line: 5, vars: { S: mask, x: 0, count } }));
  return { frames, count };
}

// ── input: one number, or binary written 0b... ──

const base = numbersInput({
  label: "Mask S",
  minLen: 1,
  maxLen: 1,
  min: 0,
  max: FULL,
  default: "178",
  presets: [
    { label: "178 = 10110010", text: "178" },
    { label: "Empty set (0)", text: "0" },
    { label: "One bit (16)", text: "16" },
    { label: "All 8 bits (255)", text: "255" },
    { label: "Written in binary", text: "0b01101100" },
  ],
});

const input: VizInput<number[]> = {
  ...base,
  help: `One whole number from 0 to ${FULL} (8 bits), or binary written like 0b10110010.`,
  placeholder: "178 or 0b10110010",
  parse(text: string) {
    const t = text.trim();
    if (/^0b/i.test(t)) {
      if (!/^0b[01]{1,8}$/i.test(t)) return { ok: false, error: "Binary needs 1 to 8 digits that are 0 or 1 after 0b, like 0b1011." };
      return base.parse(String(parseInt(t.slice(2), 2)));
    }
    return base.parse(text);
  },
};

const jParam = (fallback: (s: State) => number) => ({ id: "j", label: "Bit j", kind: "number" as const, min: 0, max: W - 1, default: fallback });

/** A random mask with between lo and hi bits set. */
function maskWith(rng: Rng, lo: number, hi: number): number {
  const ones = rng.distinct(rng.int(lo, hi), 0, W - 1);
  return ones.reduce((m, j) => m | (1 << j), 0);
}

const OP_TEXT: Record<OneBit, string> = { set: "set bit", clear: "clear bit", toggle: "toggle bit" };

export default defineSim<State, number[]>({
  slug: "bitmask",
  title: "Bitmask tricks",
  category: "geometry-math",
  summary: "Set, clear, toggle and test bits, isolate the lowest 1 with S & -S, and list every subset of a mask.",
  intro:
    "A mask uses the bits of one number as a set: bit j is 1 when item j is in the set. Cell j of the row is bit j, worth 2^j, so the row runs from bit 0 on the left; the table shows S written the usual way, highest bit first.\n\nOutlined cells are being **looked at**, filled cells just **changed**, green cells are the **answer**. Setting, clearing, toggling or testing a bit and finding the lowest 1 take only a few machine instructions, which is why masks make set problems so fast. Listing subsets and counting bits are short loops.",
  kind: "structure",
  keywords: ["bit manipulation", "bitwise", "lowbit", "submask", "subset enumeration", "popcount", "two's complement", "and or xor"],
  complexity: [
    { label: "Set, clear, toggle, check", value: "O(1)", note: "One shift and one AND, OR or XOR." },
    { label: "Lowest set bit", value: "O(1)", note: "S & -S, used by Fenwick trees." },
    { label: "All submasks of S", value: "O(2^k)", note: "k is the number of 1s in S; each step costs O(1)." },
    { label: "Popcount by x & (x - 1)", value: "O(k)", note: "One round per 1 bit of S, on a working copy x." },
  ],
  input,
  init: ([mask]) => ({ mask }),
  view: (s) =>
    bitsFrame(s.mask, `S = ${describe(s.mask)} holds ${popcount(s.mask)} item${popcount(s.mask) === 1 ? "" : "s"}: bits ${onesOf(s.mask).join(", ") || "none"}.`, {
      vars: { S: s.mask, binary: bin(s.mask) },
      roles: { found: onesOf(s.mask) },
    }),
  snapshot: (s) => s.mask,
  ops: [
    {
      id: "set",
      label: "Set bit",
      params: [jParam((s) => Math.max(0, bitsOf(s.mask).indexOf(0)))],
      run(s, p) {
        const { frames, next } = oneBitFrames(s.mask, "set", p.j as number);
        return { frames, state: { mask: next }, result: `S = ${next}` };
      },
    },
    {
      id: "clear",
      label: "Clear bit",
      params: [jParam((s) => Math.max(0, lowIndex(s.mask)))],
      run(s, p) {
        const { frames, next } = oneBitFrames(s.mask, "clear", p.j as number);
        return { frames, state: { mask: next }, result: `S = ${next}` };
      },
    },
    {
      id: "toggle",
      label: "Toggle bit",
      params: [jParam(() => 3)],
      run(s, p) {
        const { frames, next } = oneBitFrames(s.mask, "toggle", p.j as number);
        return { frames, state: { mask: next }, result: `S = ${next}` };
      },
    },
    {
      id: "check",
      label: "Check bit",
      params: [jParam(() => 4)],
      run(s, p) {
        const j = p.j as number;
        const m = 1 << j;
        const on = (s.mask & m) !== 0;
        const frames: VizFrame[] = [
          bitsFrame(s.mask, `1 << ${j} is ${m}, a mask with only bit ${j} on. AND with it hides every other bit.`, { pointers: { j }, roles: { compare: [j] }, line: 1, vars: { S: s.mask, m } }),
          bitsFrame(m & s.mask, on ? `S & ${m} = ${m}, not 0: bit ${j} is on, so item ${j} is in the set.` : `S & ${m} = 0: bit ${j} is off, so item ${j} is not in the set.`, {
            pointers: { j },
            roles: on ? { found: [j] } : { compare: [j] },
            line: on ? 2 : 3,
            vars: { S: s.mask, "S & m": s.mask & m },
          }),
        ];
        return { frames, state: s, result: `bit ${j} is ${on ? 1 : 0}` };
      },
    },
    {
      id: "lowbit",
      label: "Lowest bit (S & -S)",
      run(s) {
        return { frames: lowbitFrames(s.mask), state: s, result: `S & -S = ${s.mask & -s.mask & FULL}` };
      },
    },
    {
      id: "subsets",
      label: "List subsets",
      run(s) {
        return { frames: subsetFrames(s.mask), state: s, result: `${submasks(s.mask).length} subsets` };
      },
    },
    {
      id: "popcount",
      label: "Count bits",
      run(s) {
        const { frames, count } = popcountFrames(s.mask);
        return { frames, state: s, result: `${count} bits` };
      },
    },
  ],
  code: CODE,
  practice: [
    {
      id: "after-ops",
      label: "S after bit operations",
      generate(rng, difficulty): VizQuestion {
        const mask = maskWith(rng, 2, 6);
        const count = difficulty === 3 ? 2 : 1;
        const kinds: OneBit[] = difficulty === 1 ? ["set", "clear"] : ["set", "clear", "toggle"];
        const ops: { op: OneBit; j: number }[] = [];
        let cur = mask;
        for (let k = 0; k < count; k++) {
          const op = rng.pick(kinds);
          // easy questions always change S; harder ones may hit a bit that is already right
          const want = op === "set" ? 0 : 1;
          const pool = upTo(W - 1).filter((j) => difficulty > 1 || op === "toggle" || ((cur >> j) & 1) === want);
          const j = rng.pick(pool.length ? pool : upTo(W - 1));
          ops.push({ op, j });
          cur = applyBitOp(cur, op, j);
        }
        const steps = ops.map((o) => `**${OP_TEXT[o.op]} ${o.j}**`).join(", then ");
        return {
          kind: "number",
          prompt: `S = ${mask} (binary ${bin(mask)}). What is S, as a whole number, after ${steps}?`,
          answer: cur,
          explanation: `Set is S | (1 << j), clear is S & ~(1 << j), toggle is S ^ (1 << j); each touches bit j only. ${ops.map((o, i) => `${OP_TEXT[o.op]} ${o.j} gives ${bin(applyAll(mask, ops.slice(0, i + 1)))}`).join(", ")}, which is ${cur}.`,
          frame: bitsFrame(mask, `S = ${mask}. Cell j is bit j.`),
          data: { mask, ops },
        };
      },
    },
    {
      id: "lowbit",
      label: "Lowest set bit",
      generate(rng, difficulty): VizQuestion {
        const mask = maskWith(rng, difficulty === 1 ? 2 : 3, 6);
        const k = lowIndex(mask);
        if (difficulty === 1) {
          return {
            kind: "pick",
            prompt: `S = ${mask} (binary ${bin(mask)}). Tap the one bit that S & -S keeps.`,
            answer: k,
            explanation: `-S is ~S + 1: the +1 carries up to the lowest 1 of S and stops there, so S and -S share only that bit. Here it is bit ${k}.`,
            frame: bitsFrame(mask, `S = ${mask}. Cell j is bit j.`),
            data: { mask, expr: "pick" },
          };
        }
        if (difficulty === 2) {
          return {
            kind: "number",
            prompt: `S = ${mask} (binary ${bin(mask)}). What is S & -S?`,
            answer: 1 << k,
            explanation: `S & -S keeps only the lowest 1 of S. That is bit ${k}, worth 2^${k} = ${1 << k}.`,
            data: { mask, expr: "S & -S" },
          };
        }
        const drop = mask & (mask - 1);
        return {
          kind: "number",
          prompt: `S = ${mask} (binary ${bin(mask)}). What is S & (S - 1)?`,
          answer: drop,
          explanation: `S − 1 turns the lowest 1 (bit ${k}) off and the 0s below it on, so the AND clears exactly bit ${k}: ${mask} − ${1 << k} = ${drop}.`,
          data: { mask, expr: "S & (S - 1)" },
        };
      },
    },
    {
      id: "submask-count",
      label: "How many subsets",
      generate(rng, difficulty): VizQuestion {
        const mask = maskWith(rng, difficulty === 1 ? 2 : 3, difficulty === 1 ? 4 : 6);
        const c = popcount(mask);
        if (difficulty === 1) {
          return {
            kind: "number",
            prompt: `S = ${bin(mask)}. How many submasks does S have, counting 0 and S itself?`,
            answer: 2 ** c,
            explanation: `Each of the ${c} ones of S can be kept or dropped on its own, and the zeros must stay 0: 2^${c} = ${2 ** c} submasks.`,
            data: { mask, k: -1 },
          };
        }
        if (difficulty === 2) {
          const k = rng.int(1, c - 1);
          return {
            kind: "number",
            prompt: `S = ${bin(mask)}. How many submasks of S have exactly ${k} bit${k === 1 ? "" : "s"} set?`,
            answer: choose(c, k),
            explanation: `A submask with ${k} bits picks ${k} of the ${c} ones of S: C(${c}, ${k}) = ${choose(c, k)}.`,
            data: { mask, k },
          };
        }
        return {
          kind: "number",
          prompt: `S = ${bin(mask)}. The loop sub = (sub − 1) & S starts at S. How many submasks does it visit before it reaches 0 (not counting 0)?`,
          answer: 2 ** c - 1,
          explanation: `It visits all 2^${c} = ${2 ** c} submasks from largest to smallest and 0 is the last, so ${2 ** c - 1} come before it.`,
          data: { mask, k: -2 },
        };
      },
    },
    {
      id: "next-submask",
      label: "Next submask",
      generate(rng, difficulty): VizQuestion {
        const mask = maskWith(rng, difficulty + 1, difficulty + 2);
        const all = submasks(mask).filter((x) => x !== 0 && x !== mask);
        const sub = rng.pick(all.length ? all : [mask]);
        const next = (sub - 1) & mask;
        return {
          kind: "number",
          prompt: `S = ${mask} (${bin(mask)}) and sub = ${sub} (${bin(sub)}). What is the next value of sub = (sub − 1) & S?`,
          answer: next,
          explanation: `${sub} − 1 = ${sub - 1} (${bin(sub - 1)}): the lowest 1 of sub turns off and the bits under it turn on. & S keeps the ones S allows: ${bin(next)} = ${next}.`,
          data: { mask, sub },
        };
      },
    },
  ],
});

function applyAll(mask: number, ops: { op: OneBit; j: number }[]): number {
  return ops.reduce((m, o) => applyBitOp(m, o.op, o.j), mask);
}

function choose(n: number, k: number): number {
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return Math.round(r);
}
