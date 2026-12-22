import type { VizTestKit } from "../../testkit.ts";

/**
 * Shell sort: sorted output that is a permutation of the input for every gap sequence, comparisons and shifts against
 * an independent chain-by-chain implementation, only marked cells (or the gap) change, the tags row follows the real
 * moves, and every practice answer recomputed here.
 */

type Frame = { array?: (number | string | null)[]; roles?: Record<string, number[]>; grid?: (number | string)[][] };
type Scheme = "shell" | "knuth" | "hibbard";

const ascending = (a: number[]) => a.slice().sort((x, y) => x - y);
function letters(values: number[]): string[] {
  const counts: Record<number, number> = {};
  values.forEach((v) => (counts[v] = (counts[v] ?? 0) + 1));
  const used: Record<number, number> = {};
  return values.map((v) => (counts[v] > 1 ? v + "abcdefghijklmnop"[(used[v] = (used[v] ?? -1) + 1)] : String(v)));
}

function gapsFor(scheme: Scheme, n: number): number[] {
  if (n < 2) return [];
  const gs: number[] = [];
  if (scheme === "shell") {
    let g = n >> 1;
    while (g > 0) {
      gs.push(g);
      g >>= 1;
    }
    return gs;
  }
  let k = 1;
  for (;;) {
    const g = scheme === "knuth" ? (3 ** k - 1) / 2 : 2 ** k - 1;
    if (g >= n) break;
    gs.push(g);
    k++;
  }
  return gs.reverse();
}

/** Independent: for each gap, pull out every chain, insertion-sort it with neighbour swaps, and put it back. */
function reference(input: number[], scheme: Scheme) {
  const items = input.map((v, i) => ({ v, tag: letters(input)[i] }));
  let cmp = 0;
  let moves = 0;
  const passes: number[][] = [];
  const passMoves: number[] = [];
  for (const g of gapsFor(scheme, input.length)) {
    let m = 0;
    for (let r = 0; r < g; r++) {
      const idx: number[] = [];
      for (let i = r; i < items.length; i += g) idx.push(i);
      const chain = idx.map((i) => items[i]);
      for (let i = 1; i < chain.length; i++) {
        for (let k = i; k > 0; k--) {
          cmp++;
          if (chain[k - 1].v <= chain[k].v) break;
          const t = chain[k];
          chain[k] = chain[k - 1];
          chain[k - 1] = t;
          m++;
        }
      }
      idx.forEach((i, c) => (items[i] = chain[c]));
    }
    moves += m;
    passMoves.push(m);
    passes.push(items.map((x) => x.v));
  }
  return { values: items.map((x) => x.v), tags: items.map((x) => x.tag), cmp, moves, passes, passMoves };
}

export default function test(t: VizTestKit) {
  const texts: string[] = [];
  for (const seed of t.seeds(120)) texts.push(t.sim.input.random(t.rng(seed)));
  for (const seed of t.seeds(50)) {
    const r = t.rng(500 + seed);
    texts.push(Array.from({ length: r.int(2, 16) }, () => r.int(1, 6)).join(", "));
  }
  for (const text of texts) {
    const state = t.init(text) as { values: number[] };
    const input = state.values;
    for (const scheme of ["shell", "knuth", "hibbard"] as const) {
      const out = t.run(state, "sort", { gaps: scheme });
      const frames = out.frames as Frame[];
      const ref = reference(input, scheme);
      t.equal(frames.at(-1)!.array, ascending(input), `${scheme} sort of ${text} ends sorted and is a permutation of the input`);
      t.equal(frames.filter((f) => f.roles?.compare).length, ref.cmp, `compare frames of ${text} (${scheme}) = independent comparisons`);
      t.equal(frames.filter((f) => f.roles?.swap && f.array!.includes(null)).length, ref.moves, `shift frames of ${text} (${scheme}) = independent shifts`);
      t.check(out.result === `gaps ${gapsFor(scheme, input.length).join(" ") || "none"}: ${ref.cmp} comparison${ref.cmp === 1 ? "" : "s"}, ${ref.moves} shift${ref.moves === 1 ? "" : "s"}`, `result line of ${text} (${scheme}): ${out.result}`);
      let prev = input as (number | string | null)[];
      for (const f of frames) {
        const now = f.array!;
        t.check(now.filter((v) => v === null).length <= 1, `at most one gap at a time (${text})`);
        const diff = now.map((v, i) => (v !== prev[i] ? i : -1)).filter((i) => i >= 0);
        t.check(diff.every((i) => now[i] === null || f.roles?.swap?.includes(i)), `only the marked cell and the gap change (${text})`);
        prev = now;
      }
      if (new Set(input).size < input.length) t.equal(frames.at(-1)!.grid?.[0].slice(1), ref.tags, `tags row follows the real moves on ${text} (${scheme})`);
    }
  }
  t.equal(gapsFor("knuth", 41), [40, 13, 4, 1], "knuth gaps below 41");
  t.check(t.run(t.init("1, 2, 3, 4, 5, 6, 7, 8"), "sort", { gaps: "shell" }).result === "gaps 4 2 1: 17 comparisons, 0 shifts", "sorted input: one comparison per value per gap");
  t.equal(t.run(t.init(""), "sort").frames.length, 1, "empty input: one frame");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("after-gap-pass", d, 40)) {
      const { array, scheme, k } = q.data as { array: number[]; scheme: Scheme; k: number };
      t.equal((q.answer as string[])[0].split(", ").map(Number), reference(array, scheme).passes[k - 1], `after-gap-pass answer for ${array} ${scheme} k=${k}`);
    }
    for (const q of t.questions("gaps", d, 40)) {
      const { scheme, n } = q.data as { scheme: Scheme; n: number };
      t.equal((q.answer as string[])[0].split(", ").map(Number), gapsFor(scheme, n), `gaps answer for ${scheme} n=${n}`);
    }
    for (const q of t.questions("first-pass-shifts", d, 40)) t.equal(q.answer, reference((q.data as { array: number[] }).array, "shell").passMoves[0], "first-pass shifts answer");
  }

  for (const q of t.questions("gaps", 3, 10)) t.check(q.prompt.includes("every term below n"), "gaps states where Knuth's and Hibbard's sequences stop");
  // the preset must do what its label says, whichever gaps are picked
  const swapPreset = t.sim.input.presets!.find((p) => p.label === "Equal values swap order")!;
  for (const scheme of ["shell", "knuth", "hibbard"] as const) {
    const tags = t.run(t.init(swapPreset.text), "sort", { gaps: scheme }).frames.at(-1)!.grid![0];
    t.check(tags.indexOf("4b") < tags.indexOf("4a"), `the equal 4s change order (${scheme})`);
  }
  // pass notes: no "earlier passes" on a first pass, and only indexes the array has
  t.check(!t.run(t.init("4, 9, 4"), "sort").frames.some((f) => f.note.includes("earlier passes")), "a single gap-1 pass has no earlier passes");
  for (const n of [5, 8, 10, 13]) {
    const text = Array.from({ length: n }, (_, i) => n - i).join(", ");
    for (const scheme of ["shell", "knuth", "hibbard"] as const)
      for (const f of t.run(t.init(text), "sort", { gaps: scheme }).frames) {
        const listed = /\(indexes ([^)]*)\)/.exec(f.note)?.[1];
        if (listed) t.check(listed.match(/\d+/g)!.every((i) => Number(i) < n), `gap note lists real indexes (${scheme}, n = ${n}): ${listed}`);
      }
  }
}
