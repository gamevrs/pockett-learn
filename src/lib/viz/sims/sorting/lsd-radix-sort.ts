import { numbersInput } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizQuestion } from "../../types.ts";

/**
 * LSD radix sort, base 10, on bars. One pass per digit of the largest value, ones digit first. A pass deals the
 * values left to right into ten queues by the current digit, then collects the queues 0 to 9, each front first.
 * Because every pass is stable, ties on the current digit keep the order the earlier passes gave them, so after pass
 * p the values are in order by their last p digits.
 */

type State = { values: number[] };

const CODE = [
  "for d = ones, tens, hundreds (as many digits as max has):",
  "  empty the buckets 0 to 9",
  "  for x in a, from left to right:",
  "    put x at the back of bucket (digit d of x)",
  "  a = buckets 0 to 9 in turn, each emptied front first",
];

const PLACE = ["ones", "tens", "hundreds"];
const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);
const list = (a: (number | string)[]) => a.join(", ");
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : word.endsWith("s") ? "es" : "s"}`;
const digit = (x: number, pass: number) => Math.floor(x / 10 ** (pass - 1)) % 10;
const digitsOf = (x: number) => String(x).length;

/** Copies of a repeated value get letters in input order (5a, 5b); values that appear once keep their plain number. */
function tagValues(values: number[]): string[] {
  const total = new Map<number, number>();
  for (const v of values) total.set(v, (total.get(v) ?? 0) + 1);
  const seen = new Map<number, number>();
  return values.map((v) => {
    if ((total.get(v) ?? 0) < 2) return String(v);
    const k = seen.get(v) ?? 0;
    seen.set(v, k + 1);
    return `${v}${String.fromCharCode(97 + k)}`;
  });
}

/** The plain algorithm, no frames: the buckets of each pass and the array after it. */
export function radixTrace(input: number[]) {
  let a = input.slice();
  const passes = a.length ? digitsOf(Math.max(...a)) : 0;
  const buckets: number[][][] = [];
  const afterPass: number[][] = [];
  for (let p = 1; p <= passes; p++) {
    const b: number[][] = Array.from({ length: 10 }, () => []);
    for (const x of a) b[digit(x, p)].push(x);
    buckets.push(b);
    a = b.flat();
    afterPass.push(a.slice());
  }
  return { sorted: a, passes, buckets, afterPass };
}

function sortFrames(input: number[]) {
  const n = input.length;
  const frames: VizFrame[] = [];
  if (n === 0) {
    frames.push({ array: [], note: "Nothing to sort: the list is empty." });
    return { frames, passes: 0 };
  }
  let a = input.slice();
  let tags = tagValues(input);
  const dup = new Set(input).size < n;
  const passes = digitsOf(Math.max(...input));
  const lbl = (v: number, tag: string) => (dup ? tag : String(v));
  type Item = { v: number; tag: string };
  let buckets: Item[][] = Array.from({ length: 10 }, () => []);
  const stacks = () => buckets.map((b, d) => ({ b, d })).filter(({ b }) => b.length).map(({ b, d }) => ({ label: `Bucket ${d}`, kind: "queue" as const, items: b.map((x) => lbl(x.v, x.tag)) }));
  const push = (f: Omit<VizFrame, "array" | "stacks">) => frames.push({ array: a.slice(), ...(dup ? { grid: [["tags", ...tags]] } : {}), stacks: stacks(), ...f });

  push({ bars: true, line: 1, vars: { pass: "–", digit: "–" }, note: `Start: the largest value has ${plural(passes, "digit")}, so ${plural(passes, "pass")}, ones digit first. No two values are ever compared.` });
  for (let p = 1; p <= passes; p++) {
    const place = PLACE[p - 1];
    buckets = Array.from({ length: 10 }, () => []);
    push({ line: 2, vars: { pass: p, digit: place }, note: `Pass ${p}: deal the values into buckets by their ${place} digit. Buckets are queues, so values leave in the order they came in.` });
    a.forEach((x, i) => {
      const dg = digit(x, p);
      buckets[dg].push({ v: x, tag: tags[i] });
      const short = x < 10 ** (p - 1) ? ` (${x} has no ${place} digit, which counts as 0)` : "";
      push({ roles: { compare: [i] }, pointers: { i }, line: 4, vars: { pass: p, digit: place }, note: `${lbl(x, tags[i])} has ${place} digit ${dg}${short}: it joins the back of bucket ${dg}.` });
    });
    const next: number[] = a.slice();
    const nextTags = tags.slice();
    let pos = 0;
    for (let d = 0; d < 10; d++) {
      const b = buckets[d];
      if (!b.length) continue;
      const at = range(pos, pos + b.length);
      b.forEach((item, k) => {
        next[pos + k] = item.v;
        nextTags[pos + k] = item.tag;
      });
      const shown = list(b.map((x) => lbl(x.v, x.tag)));
      a = next.slice();
      tags = nextTags.slice();
      buckets[d] = [];
      push({ roles: { swap: at }, line: 5, vars: { pass: p, digit: place }, note: `Bucket ${d} empties front first: ${shown} ${b.length === 1 ? `goes to index ${pos}` : `go to indexes ${pos} to ${pos + b.length - 1}`}.` });
      pos += b.length;
    }
    push({
      vars: { pass: p, digit: place },
      note: p === passes ? `Pass ${p} done. Every digit has been used, so the values are fully in order.` : `Pass ${p} done: the values are in order by their last ${plural(p, "digit")}. Ties on the next digit will keep this order.`,
    });
  }
  push({ roles: { sorted: range(0, n) }, vars: { pass: "–", digit: "–" }, note: `Sorted in ${plural(passes, "pass")}, moving each of the ${plural(n, "value")} once per pass, with no comparisons.` });
  return { frames, passes };
}

/** Two values that share digit p but differ below it, so their order in pass p comes from the earlier passes. */
function tiePair(rng: Rng, digits: number, p: number, n: number) {
  for (let tries = 0; tries < 60; tries++) {
    const array = rng.distinct(n, 10 ** (digits - 1), 10 ** digits - 1);
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        const [x, y] = [array[i], array[j]];
        const low = (v: number) => v % 10 ** (p - 1);
        // same digit p; the one that comes later in the input has the smaller low part, so the input order would mislead
        if (digit(x, p) === digit(y, p) && low(x) !== low(y) && low(y) < low(x)) return { array, x, y };
      }
  }
  return digits === 2 ? { array: [35, 12, 31, 48, 27], x: 35, y: 31 } : { array: [425, 318, 421, 107, 239, 650], x: 425, y: 421 };
}

export default defineSim<State, number[]>({
  slug: "lsd-radix-sort",
  title: "LSD radix sort",
  category: "sorting",
  summary: "Sort whole numbers digit by digit, ones first, dealing them into ten queues on each pass.",
  intro:
    "Each pass looks at one digit, starting with the ones. Values are dealt from left to right into ten **buckets** (queues, one per digit 0 to 9), then the buckets are emptied in order 0 to 9, each from the front, back into the array.\n\nA bucket never reorders what it holds, so values that tie on this digit stay in the order the earlier passes put them. That is why after pass p the values are sorted by their last p digits, and after the last pass completely. Outlined bars are being **dealt**, filled bars were just **collected**. With repeated values the tags (5a, 5b) show the sort is **stable**.",
  kind: "algorithm",
  keywords: ["radix", "least significant digit", "buckets", "digits", "non-comparison sort", "stable"],
  complexity: [
    { label: "Time", value: "O(d(n + b))", note: "d digits, n values, b = 10 buckets." },
    { label: "Extra space", value: "O(n + b)", note: "The buckets." },
    { label: "Comparisons", value: "none", note: "Values only go into the bucket for their digit." },
    { label: "Stable", value: "Yes", note: "And it must be: each pass relies on the order the last one left." },
  ],
  input: numbersInput({
    minLen: 0,
    maxLen: 12,
    min: 0,
    max: 999,
    randomLen: [6, 10],
    default: "170, 45, 75, 90, 802, 24, 2, 66",
    presets: [
      { label: "Mixed lengths", text: "170, 45, 75, 90, 802, 24, 2, 66" },
      { label: "Two-digit values", text: "53, 18, 41, 37, 15, 92, 84, 26" },
      { label: "Ties on a digit", text: "321, 125, 323, 121, 225, 123" },
      { label: "With duplicates", text: "42, 7, 42, 19, 7, 30" },
      { label: "One value", text: "608" },
      { label: "Empty", text: "" },
    ],
  }),
  init: (values) => ({ values }),
  view: (s) =>
    s.values.length === 0
      ? { array: [], note: "The list is empty, so there is nothing to sort." }
      : {
          array: s.values.slice(),
          bars: true,
          ...(new Set(s.values).size < s.values.length ? { grid: [["tags", ...tagValues(s.values)]] } : {}),
          note: `${plural(s.values.length, "value")}, the largest with ${plural(digitsOf(Math.max(...s.values)), "digit")}. Press Sort to deal them into buckets.`,
        },
  snapshot: (s) => s.values,
  ops: [
    {
      id: "sort",
      label: "Sort",
      run(state) {
        const { frames, passes } = sortFrames(state.values);
        const n = state.values.length;
        return { frames, state: { values: [...state.values].sort((x, y) => x - y) }, result: `${plural(passes, "pass")}, ${plural(passes * n, "move")}, 0 comparisons` };
      },
    },
  ],
  code: { sort: CODE },
  practice: [
    {
      id: "after-pass",
      label: "Array after pass p",
      generate(rng, difficulty) {
        const digits = difficulty === 1 ? 2 : 3;
        const n = difficulty === 1 ? 5 : difficulty === 2 ? 6 : 8;
        const array = rng.distinct(n, digits === 2 ? 10 : 100, digits === 2 ? 99 : 999);
        const p = difficulty === 1 ? 1 : difficulty === 2 ? rng.int(1, 2) : 2;
        const after = radixTrace(array).afterPass[p - 1];
        return {
          kind: "text",
          prompt: `LSD radix sort (base 10) runs on [${list(array)}]. Type the array after pass ${p} (the ${PLACE[p - 1]} digit).`,
          answer: [list(after), after.join(" ")],
          explanation: `Pass ${p} deals the values, left to right, into buckets by their ${PLACE[p - 1]} digit and collects buckets 0 to 9. Values with the same ${PLACE[p - 1]} digit keep their earlier order. Result: [${list(after)}].`,
          frame: { array, bars: true, note: "The array before sorting." },
          data: { array, p },
        };
      },
    },
    {
      id: "bucket-contents",
      label: "What a bucket holds",
      generate(rng, difficulty): VizQuestion {
        const digits = difficulty === 1 ? 2 : 3;
        const n = difficulty === 1 ? 6 : difficulty === 2 ? 8 : 10;
        const p = difficulty === 1 ? 1 : difficulty === 2 ? 2 : rng.int(2, 3);
        let array = rng.distinct(n, digits === 2 ? 10 : 100, digits === 2 ? 99 : 999);
        let full = radixTrace(array).buckets[p - 1].map((b, d) => ({ b, d })).filter(({ b }) => b.length >= 2);
        for (let tries = 0; tries < 30 && !full.length; tries++) {
          array = rng.distinct(n, digits === 2 ? 10 : 100, digits === 2 ? 99 : 999);
          full = radixTrace(array).buckets[p - 1].map((b, d) => ({ b, d })).filter(({ b }) => b.length >= 2);
        }
        const all = radixTrace(array).buckets[p - 1].map((b, d) => ({ b, d })).filter(({ b }) => b.length);
        const { b, d } = full.length ? rng.pick(full) : all[0];
        const before = p === 1 ? array : radixTrace(array).afterPass[p - 2];
        return {
          kind: "text",
          prompt: `LSD radix sort (base 10) runs on [${list(array)}]. In pass ${p} (the ${PLACE[p - 1]} digit), what does bucket ${d} hold once every value is dealt? Type it front to back.`,
          answer: [list(b), b.join(" ")],
          explanation: `Pass ${p} deals the array as the previous pass left it${p === 1 ? "" : `, [${list(before)}]`}, from left to right. The values with ${PLACE[p - 1]} digit ${d} join bucket ${d} in that order: [${list(b)}].`,
          data: { array, p, d },
        };
      },
    },
    {
      id: "tie-order",
      label: "Which tied value leaves first",
      generate(rng, difficulty): VizQuestion {
        const digits = difficulty === 1 ? 2 : 3;
        const p = difficulty === 3 ? 3 : 2;
        const { array, x, y } = tiePair(rng, digits, Math.min(p, digits), difficulty === 1 ? 5 : 6);
        const pass = Math.min(p, digits);
        const t = radixTrace(array);
        const bucket = t.buckets[pass - 1][digit(x, pass)];
        const first = bucket.indexOf(x) < bucket.indexOf(y) ? x : y;
        const options = rng.chance(0.5) ? [String(x), String(y)] : [String(y), String(x)];
        return {
          kind: "choice",
          prompt: `LSD radix sort (base 10) runs on [${list(array)}]. In pass ${pass} (the ${PLACE[pass - 1]} digit), ${x} and ${y} both go into bucket ${digit(x, pass)}. Which one leaves the bucket first?`,
          options,
          answer: options.indexOf(String(first)),
          explanation: `The bucket is a queue, so the one dealt first leaves first, and pass ${pass} deals the array in the order the earlier ${pass === 2 ? "pass" : "passes"} left it. Those sorted by the last ${plural(pass - 1, "digit")}, where ${first} is smaller, so ${first} leaves first. That is the stability radix sort depends on.`,
          data: { array, x, y, pass },
        };
      },
    },
  ],
});
