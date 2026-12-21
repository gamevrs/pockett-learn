import type { VizTestKit } from "../../testkit.ts";

/**
 * Z-function: the Z row equals a naive longest-common-prefix scan; the comparison count equals the letters the box
 * could not vouch for (computed from the naive Z values alone); the head start never overshoots; with a pattern the
 * reported matches equal a naive search of the text.
 */

type State = { s: string; text?: string; pattern?: string };

function naiveZ(s: string): number[] {
  return s.split("").map((_, i) => {
    if (i === 0) return 0;
    let k = 0;
    while (i + k < s.length && s[k] === s[i + k]) k++;
    return k;
  });
}

/** Head starts and comparisons implied by the true Z values and the rightmost-box rule. */
function costFromZ(Z: number[]) {
  const n = Z.length;
  let l = 0;
  let r = 0;
  let comparisons = 0;
  const starts: number[] = [0];
  for (let i = 1; i < n; i++) {
    const start = i < r ? Math.min(r - i, Z[i - l]) : 0;
    starts.push(start);
    comparisons += Z[i] - start + (i + Z[i] < n ? 1 : 0);
    if (i + Z[i] > r) {
      l = i;
      r = i + Z[i];
    }
  }
  return { comparisons, starts };
}

function naivePositions(text: string, pattern: string): number[] {
  const out: number[] = [];
  for (let s = 0; s + pattern.length <= text.length; s++) if (text.slice(s, s + pattern.length) === pattern) out.push(s);
  return out;
}

const s_ = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;

export default function test(t: VizTestKit) {
  const texts = [t.sim.input.default, ...t.sim.input.presets.map((p) => p.text), ...t.seeds(250).map((s) => t.sim.input.random(t.rng(s)))];
  let paired = 0;
  for (const text of texts) {
    const st = t.init(text) as State;
    const Z = naiveZ(st.s);
    const { comparisons, starts } = costFromZ(Z);
    const out = t.run(st, "run");
    const last = out.frames.at(-1)!;
    t.equal(last.grid![2].slice(2), Z.slice(1), `Z row for ${st.s}`);
    t.equal(last.vars?.comparisons, comparisons, `comparisons for ${st.s}`);
    t.check(comparisons <= 2 * st.s.length, `at most 2n comparisons for ${st.s}`);
    t.equal(out.frames.filter((f) => f.line === 4).length, comparisons, `one frame per comparison for ${st.s}`);
    for (let i = 1; i < Z.length; i++) t.check(starts[i] <= Z[i], `head start at ${i} never overshoots for ${st.s}`);
    // head-start frames show the same start as the box rule
    for (const f of out.frames.filter((f) => f.line === 3)) t.equal(f.vars?.z, starts[f.vars!.i as number], `head start frame at i=${f.vars?.i} for ${st.s}`);
    // every compare frame shows the two letters it names, with the right tone
    for (const f of out.frames.filter((f) => f.line === 4)) {
      const i = f.vars!.i as number;
      const z = f.vars!.z as number;
      const tone = f.cells?.find((c) => c.r === 1 && c.c === i + z + 1)?.role;
      t.check(tone === (st.s[z] === st.s[i + z] ? "found" : "removed"), `compare frame tone at i=${i} z=${z} for ${st.s}`);
    }
    if (st.pattern && st.text) {
      paired++;
      const pos = naivePositions(st.text, st.pattern);
      const tail = pos.length ? `, ${s_(pos.length, "match", "matches")} (at ${pos.join(", ")})` : ", no match";
      t.equal(out.result, `Z = ${["–", ...Z.slice(1)].join(" ")}${tail}, ${s_(comparisons, "comparison")}`, `result for ${text}`);
      t.check(Z.every((v) => v <= st.pattern!.length || v === 0), `the $ caps Z at m for ${text}`);
    } else t.equal(out.result, `Z = ${["–", ...Z.slice(1)].join(" ")}, ${s_(comparisons, "comparison")}`, `result for ${text}`);
  }
  t.check(paired > 30, `random inputs include text and pattern pairs (${paired})`);
  t.equal(t.run(t.init("aaaaaaa"), "run").result, "Z = – 6 5 4 3 2 1, 6 comparisons", "all one letter");
  t.equal(t.run(t.init("a"), "run").result, "Z = –, 0 comparisons", "one letter");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("z-array", d, 40)) {
      const { s } = q.data as { s: string };
      t.equal((q.answer as string[])[0], naiveZ(s).slice(1).join(" "), `Z array of ${s}`);
    }
    for (const q of t.questions("z-at", d, 40)) {
      const { s, i } = q.data as { s: string; i: number };
      t.equal(q.answer, naiveZ(s)[i], `Z[${i}] of ${s}`);
    }
    for (const q of t.questions("head-start", d, 40)) {
      const { s, i } = q.data as { s: string; i: number };
      const { starts } = costFromZ(naiveZ(s));
      t.equal(q.answer, starts[i], `head start at ${i} for ${s}`);
      t.check(starts[i] > 0 || /box \[/.test(q.prompt), `head-start question is about a real box for ${s}`);
    }
  }
}
