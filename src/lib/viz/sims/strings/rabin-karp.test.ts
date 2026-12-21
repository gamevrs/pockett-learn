import type { VizTestKit } from "../../testkit.ts";

/**
 * Rabin-Karp: matches equal a naive scan for every modulus; every window hash in the h row equals the hash computed
 * from scratch (sum of val * 10^k mod q, no rolling); spurious hits and letter comparisons equal an independent count.
 */

type TP = { text: string; pattern: string };

/** From scratch: the whole polynomial, then one mod (no Horner, no rolling). Exact: at most 26 × 111111 for 6 letters. */
function direct(w: string, q: number): number {
  let total = 0;
  for (let i = 0; i < w.length; i++) total += (w.charCodeAt(i) - 96) * 10 ** (w.length - 1 - i);
  return total % q;
}

function naivePositions(text: string, pattern: string): number[] {
  const out: number[] = [];
  for (let s = 0; s + pattern.length <= text.length; s++) if (text.slice(s, s + pattern.length) === pattern) out.push(s);
  return out;
}

function reference(text: string, p: string, q: number) {
  const m = p.length;
  const hp = direct(p, q);
  const hashes: number[] = [];
  const spurious: number[] = [];
  let comparisons = 0;
  for (let s = 0; s + m <= text.length; s++) {
    const w = text.slice(s, s + m);
    const h = direct(w, q);
    hashes.push(h);
    if (h !== hp) continue;
    let k = 0;
    while (k < m && w[k] === p[k]) k++;
    comparisons += Math.min(m, k + 1);
    if (w !== p) spurious.push(s);
  }
  return { hp, hashes, spurious, comparisons };
}

const s_ = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;

export default function test(t: VizTestKit) {
  const texts = [t.sim.input.default, ...t.sim.input.presets.map((p) => p.text), ...t.seeds(150).map((s) => t.sim.input.random(t.rng(s)))];
  let collisions = 0;
  for (const text of texts) {
    const state = t.init(text) as TP;
    const { text: T, pattern: P } = state;
    const pos = naivePositions(T, P);
    for (const q of [7, 11, 13, 101]) {
      const out = t.run(state, "search", { q: String(q) });
      const ref = reference(T, P, q);
      collisions += ref.spurious.length;
      t.equal(out.result, `${pos.length ? `${s_(pos.length, "match", "matches")} (at ${pos.join(", ")})` : "no match"}, ${s_(ref.spurious.length, "spurious hit")}, ${s_(ref.comparisons, "comparison")}`, `result for ${text} q=${q}`);
      const last = out.frames.at(-1)!;
      const hrow = last.grid!.find((r) => r[0] === "h")!;
      t.equal(hrow.slice(1, ref.hashes.length + 1), ref.hashes, `window hashes for ${text} q=${q}`);
      t.equal(last.vars?.["hash(P)"], P.length > T.length ? "–" : ref.hp, `pattern hash for ${text} q=${q}`);
      t.equal(last.vars?.spurious, ref.spurious.length, `spurious counter for ${text} q=${q}`);
      t.equal(out.frames.filter((f) => f.line === 5).length, ref.comparisons, `one frame per letter comparison for ${text} q=${q}`);
      // every roll frame's h is the from-scratch hash of the window it moved to
      for (const f of out.frames.filter((f) => f.line === 8)) {
        const s = f.vars!.s as number;
        t.equal(f.vars!.h, direct(T.slice(s, s + P.length), q), `rolled hash at ${s} for ${text} q=${q}`);
      }
    }
  }
  t.check(collisions > 50, `small moduli give plenty of spurious hits to look at (${collisions})`);

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("hash", d, 40)) {
      const { word, q: mod } = q.data as { word: string; q: number };
      t.equal(q.answer, direct(word, mod), `hash of ${word} mod ${mod}`);
    }
    for (const q of t.questions("roll", d, 40)) {
      const { text, q: mod } = q.data as { text: string; q: number };
      t.equal(q.answer, direct(text.slice(1), mod), `rolled hash of ${text} mod ${mod}`);
    }
    for (const q of t.questions("spurious", d, 40)) {
      const { text, pattern, q: mod } = q.data as TP & { q: number };
      t.equal(q.answer, reference(text, pattern, mod).spurious.length, `spurious hits of ${pattern} in ${text} mod ${mod}`);
    }
  }
}
