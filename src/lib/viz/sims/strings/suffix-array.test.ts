import type { VizTestKit } from "../../testkit.ts";

/**
 * Suffix array: the order equals sorting the suffix strings directly; every round's ranks equal the dense rank of the
 * first 2k letters; the round count is the fewest doublings that separate every suffix; the LCP array equals a naive
 * common-prefix scan of neighbours; Kasai's comparison count equals the count implied by the true LCP values.
 */

const naiveSa = (s: string) => Array.from({ length: s.length }, (_, i) => i).sort((a, b) => (s.slice(a) < s.slice(b) ? -1 : 1));
const commonPrefix = (a: string, b: string) => {
  let k = 0;
  while (k < a.length && k < b.length && a[k] === b[k]) k++;
  return k;
};
const naiveLcp = (s: string) => {
  const sa = naiveSa(s);
  return sa.map((i, r) => (r === 0 ? 0 : commonPrefix(s.slice(i), s.slice(sa[r - 1]))));
};
/** Dense rank of each suffix's first `len` letters (a shorter prefix sorts first). */
const denseRank = (s: string, len: number) => {
  const keys = s.split("").map((_, i) => s.slice(i, i + len));
  const sorted = [...new Set(keys)].sort();
  return keys.map((k) => sorted.indexOf(k));
};
const allDistinct = (xs: number[]) => new Set(xs).size === xs.length;

/** Kasai comparisons implied by the true LCP: per visited suffix, (lcp - carried) successes plus one failure if both continue. */
function kasaiCost(s: string): number {
  const sa = naiveSa(s);
  const lcp = naiveLcp(s);
  const rank: number[] = [];
  sa.forEach((i, r) => (rank[i] = r));
  let carried = 0;
  let c = 0;
  for (let i = 0; i < s.length; i++) {
    if (rank[i] === 0) {
      carried = 0;
      continue;
    }
    const j = sa[rank[i] - 1];
    const L = lcp[rank[i]];
    c += L - carried + (i + L < s.length && j + L < s.length ? 1 : 0);
    carried = Math.max(0, L - 1);
  }
  return c;
}

const s_ = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;

export default function test(t: VizTestKit) {
  const texts = [t.sim.input.default, ...t.sim.input.presets.map((p) => p.text), ...t.seeds(200).map((s) => t.sim.input.random(t.rng(s)))];
  for (const text of texts) {
    const { s } = t.init(text) as { s: string };
    const sa = naiveSa(s);
    // fewest rounds: the smallest r with distinct first-2^r-letter ranks
    let rounds = 0;
    while (!allDistinct(denseRank(s, 2 ** rounds))) rounds++;
    const build = t.run({ s }, "build");
    t.equal(build.result, `sa = ${sa.join(" ")} (${s_(rounds, "round")})`, `suffix array of ${s}`);
    const last = build.frames.at(-1)!;
    t.equal(last.grid!.slice(1).map((row) => row[1]), sa, `final table of ${s}`);
    t.equal(last.grid!.slice(1).map((row) => row[2]), sa.map((i) => s.slice(i)), `final table suffixes of ${s}`);
    // each round's sorted table: rows sorted by pair, ranks = dense rank of the first 2k letters
    const sortedFrames = build.frames.filter((f) => f.line === 6);
    t.equal(sortedFrames.length, rounds, `one sorted table per round for ${s}`);
    for (const f of sortedFrames) {
      const k = f.vars!.k as number;
      const want = denseRank(s, 2 * k);
      const rows = f.grid!.slice(1);
      for (const row of rows) t.equal(row[3], want[row[0] as number], `rank of suffix ${row[0]} after k = ${k} for ${s}`);
      const ranks = rows.map((row) => row[3] as number);
      t.check(ranks.every((r, x) => x === 0 || r >= ranks[x - 1]), `rows in rank order after k = ${k} for ${s}`);
      for (const row of rows) {
        const i = row[0] as number;
        const [a, b] = String(row[2]).split(",").map(Number);
        t.check(a === denseRank(s, k)[i] && b === (i + k < s.length ? denseRank(s, k)[i + k] : -1), `pair of ${i} at k = ${k} for ${s}`);
      }
    }
    const lcp = naiveLcp(s);
    const cost = kasaiCost(s);
    const out = t.run({ s }, "lcp");
    t.equal(out.result, `lcp = ${["–", ...lcp.slice(1)].join(" ")} (${s_(cost, "comparison")})`, `LCP of ${s}`);
    t.check(cost <= 2 * s.length, `Kasai stays under 2n for ${s}`);
    t.equal(out.frames.at(-1)!.grid!.slice(1).map((row) => row[3]), ["–", ...lcp.slice(1)], `LCP column of ${s}`);
  }
  t.equal(t.run(t.init("banana"), "build").result, "sa = 5 3 1 0 4 2 (2 rounds)", "banana");
  t.equal(t.run(t.init("dbeac"), "build").result, "sa = 3 1 4 0 2 (0 rounds)", "distinct letters need no doubling");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("suffix-array", d, 40)) {
      const { s } = q.data as { s: string };
      t.equal((q.answer as string[])[0], naiveSa(s).join(" "), `suffix array of ${s}`);
    }
    for (const q of t.questions("lcp-array", d, 40)) {
      const { s } = q.data as { s: string };
      t.equal((q.answer as string[])[0], naiveLcp(s).slice(1).join(" "), `LCP of ${s}`);
    }
    for (const q of t.questions("rank-pair", d, 40)) {
      const { s, i, k } = q.data as { s: string; i: number; k: number };
      const r = denseRank(s, k);
      t.equal((q.answer as string[])[0], `${r[i]} ${i + k < s.length ? r[i + k] : -1}`, `rank pair of ${i} at k = ${k} for ${s}`);
    }
    for (const q of t.questions("distinct-substrings", d, 40)) {
      const { s } = q.data as { s: string };
      const subs = new Set<string>();
      for (let a = 0; a < s.length; a++) for (let b = a + 1; b <= s.length; b++) subs.add(s.slice(a, b));
      t.equal(q.answer, subs.size, `distinct substrings of ${s}`);
    }
  }
}
