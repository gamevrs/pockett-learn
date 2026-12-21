import type { CellTone } from "../../../../learn/widgets/iv/model.ts";
import { stringInput } from "../../input.ts";
import { defineSim, type VizFrame, type VizInput, type VizQuestion } from "../../types.ts";
import { plural, randomWord } from "./_match.ts";

/**
 * Suffix array by prefix doubling: rank the suffixes by their first letter, then by their first 2, 4, 8… letters,
 * each round sorting by the pair (rank of the suffix, rank of the suffix k places later). Then Kasai's algorithm
 * finds the LCP array (common prefix with the suffix just above in sorted order) in linear time, because moving
 * from suffix i to suffix i + 1 loses at most one letter of common prefix.
 */

type State = { s: string };

const CODE = {
  build: [
    "rank[i] = order of the letter s[i] (a first)",
    "k = 1",
    "while some ranks are tied:",
    "  pair[i] = (rank[i], rank[i + k], or -1 past the end)",
    "  sort the suffixes by pair",
    "  rank = position of the pair (equal pairs, equal rank)",
    "  k = 2 * k",
    "sa = the suffixes in rank order",
  ],
  lcp: [
    "rank[sa[r]] = r for every r",
    "h = 0",
    "for i = 0 to n - 1 (text order, not sorted order):",
    "  if rank[i] > 0:",
    "    j = sa[rank[i] - 1]  (the suffix just above i)",
    "    while s[i + h] == s[j + h] (both in range): h += 1",
    "    lcp[rank[i]] = h; if h > 0: h = h - 1",
    "  else: h = 0  (nothing above the first suffix)",
  ],
};

/** Dense ranks of the letters (a first). */
const letterRanks = (s: string) => {
  const letters = [...new Set(s)].sort();
  return s.split("").map((c) => letters.indexOf(c));
};

/** Prefix doubling without frames: the suffix array, the rank after each round, and the pairs of each round. */
export function buildSa(s: string) {
  const n = s.length;
  let rank = letterRanks(s);
  const rounds: { k: number; pairs: [number, number][]; order: number[]; rank: number[] }[] = [];
  let k = 1;
  const distinct = (r: number[]) => new Set(r).size === n;
  while (!distinct(rank)) {
    const r = rank;
    const pairs = r.map((v, i) => [v, i + k < n ? r[i + k] : -1] as [number, number]);
    const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => pairs[a][0] - pairs[b][0] || pairs[a][1] - pairs[b][1] || a - b);
    const next = new Array(n).fill(0);
    for (let t = 1; t < n; t++) {
      const [p, q] = [pairs[order[t - 1]], pairs[order[t]]];
      next[order[t]] = next[order[t - 1]] + (p[0] !== q[0] || p[1] !== q[1] ? 1 : 0);
    }
    rounds.push({ k, pairs, order, rank: next });
    rank = next;
    k *= 2;
  }
  const sa = Array.from({ length: n }, (_, i) => i).sort((a, b) => rank[a] - rank[b]);
  return { sa, rank, rounds, initial: letterRanks(s) };
}

/** Kasai: lcp[r] = common prefix of sa[r] and sa[r - 1] (lcp[0] = 0), and the letter comparisons. */
export function kasai(s: string, sa: number[]) {
  const n = s.length;
  const rank = new Array(n).fill(0);
  sa.forEach((i, r) => (rank[i] = r));
  const lcp = new Array(n).fill(0);
  let h = 0;
  let comparisons = 0;
  const starts: number[] = [];
  for (let i = 0; i < n; i++) {
    if (rank[i] === 0) {
      h = 0;
      starts.push(0);
      continue;
    }
    const j = sa[rank[i] - 1];
    starts.push(h);
    while (i + h < n && j + h < n) {
      comparisons++;
      if (s[i + h] !== s[j + h]) break;
      h++;
    }
    lcp[rank[i]] = h;
    if (h > 0) h--;
  }
  return { lcp, comparisons, starts };
}

// ── table frames ──

type Row = (number | string)[];
function table(header: string[], rows: Row[], tones: { r: number; c: number; tone: CellTone }[] = []): Pick<VizFrame, "grid" | "cells"> {
  return { grid: [header, ...rows], cells: [...header.map((_, c) => ({ r: 0, c, tone: "done" as CellTone })), ...tones.map((t) => ({ ...t, r: t.r + 1 }))] };
}

const groups = (rank: number[]) => {
  const count = new Map<number, number>();
  for (const r of rank) count.set(r, (count.get(r) ?? 0) + 1);
  return count;
};
/** How many suffixes share their rank with another suffix. */
const tiedCount = (rank: number[]) => {
  const g = groups(rank);
  return rank.filter((r) => (g.get(r) ?? 0) > 1).length;
};

function buildFrames(s: string): VizFrame[] {
  const n = s.length;
  const { sa, rounds, initial } = buildSa(s);
  const frames: VizFrame[] = [];
  const letters = [...new Set(s)].sort();
  const tiedTones = (order: number[], rank: number[], col: number) => {
    const g = groups(rank);
    return order.flatMap((i, row) => ((g.get(rank[i]) ?? 0) > 1 ? [{ r: row, c: col, tone: "path" as CellTone }] : []));
  };
  const textOrder = Array.from({ length: n }, (_, i) => i);
  const byRank = (rank: number[]) => textOrder.slice().sort((a, b) => rank[a] - rank[b] || a - b);
  const firstOrder = byRank(initial);
  frames.push({
    ...table(["i", "suffix", "rank"], firstOrder.map((i) => [i, s.slice(i), initial[i]]), tiedTones(firstOrder, initial, 2)),
    vars: { k: "–", tied: tiedCount(initial) },
    line: 1,
    note: `Rank each suffix by its first letter (${letters.map((c, r) => `${c} = ${r}`).join(", ")}). Outlined ranks are still tied with another suffix.`,
  });
  let prevOrder = firstOrder;
  let prevRank = initial;
  for (const round of rounds) {
    const { k, pairs, order, rank } = round;
    frames.push({
      ...table(["i", "suffix", "rank", `+${k}`], prevOrder.map((i) => [i, s.slice(i), prevRank[i], pairs[i][1]]), prevOrder.map((_, row) => ({ r: row, c: 3, tone: "path" as CellTone }))),
      vars: { k, tied: tiedCount(prevRank) },
      line: 4,
      note: `k = ${k}: pair each rank with the rank of the suffix ${k} later (-1 past the end). The pair orders the first ${2 * k} letters.`,
    });
    const ties = tiedCount(rank);
    frames.push({
      ...table(["i", "suffix", "pair", "rank"], order.map((i) => [i, s.slice(i), `${pairs[i][0]},${pairs[i][1]}`, rank[i]]), tiedTones(order, rank, 3)),
      vars: { k, tied: ties },
      line: 6,
      note: ties ? `Sorted by pair; equal pairs share a rank. ${plural(ties, "suffix", "suffixes")} still tied, so double k and go again.` : `Sorted by pair, and now every rank is different: the order is final.`,
    });
    prevOrder = order;
    prevRank = rank;
  }
  frames.push({
    ...table(["rank", "sa", "suffix"], sa.map((i, r) => [r, i, s.slice(i)]), sa.map((_, r) => ({ r, c: 1, tone: "active" as CellTone }))),
    vars: { k: "–", tied: 0 },
    line: 8,
    note: rounds.length ? `Suffix array: ${sa.join(" ")}, after ${plural(rounds.length, "doubling round")}.` : `Every letter is different, so the first letters already sort the suffixes: ${sa.join(" ")}.`,
  });
  return frames;
}

function lcpFrames(s: string): VizFrame[] {
  const n = s.length;
  const { sa } = buildSa(s);
  const rank = new Array(n).fill(0);
  sa.forEach((i, r) => (rank[i] = r));
  const lcp: (number | string)[] = sa.map((_, r) => (r === 0 ? "–" : ""));
  const frames: VizFrame[] = [];
  let comparisons = 0;
  const rows = () => sa.map((i, r) => [r, i, s.slice(i), lcp[r]] as Row);
  const head = ["rank", "sa", "suffix", "lcp"];
  frames.push({ ...table(head, rows()), vars: { i: "–", h: 0, comparisons }, line: 1, note: `The suffixes in sorted order. lcp[r] will be the common prefix of row r and the row above it.` });
  let h = 0;
  for (let i = 0; i < n; i++) {
    const r = rank[i];
    if (r === 0) {
      h = 0;
      frames.push({ ...table(head, rows(), [{ r, c: 2, tone: "active" }]), vars: { i, h, comparisons }, line: 8, note: `Suffix ${i} (${s.slice(i)}) comes first, so nothing is above it: h = 0.` });
      continue;
    }
    const j = sa[r - 1];
    const start = h;
    let here = 0;
    while (i + h < n && j + h < n) {
      here++;
      if (s[i + h] !== s[j + h]) break;
      h++;
    }
    comparisons += here;
    lcp[r] = h;
    const known = start ? `The first ${start} letter${start === 1 ? " is" : "s are"} known to match; ` : "";
    frames.push({
      ...table(head, rows(), [
        { r: r - 1, c: 2, tone: "path" },
        { r, c: 2, tone: "path" },
        { r, c: 3, tone: "active" },
      ]),
      vars: { i, h, comparisons },
      line: 7,
      note: `Suffix ${i} (${s.slice(i)}) vs ${j} (${s.slice(j)}) above it. ${known}${here ? `${plural(here, "comparison")} ${here === 1 ? "gives" : "give"}` : "nothing is left to compare:"} lcp = ${h}.`,
    });
    if (h > 0) h--;
  }
  frames.push({
    ...table(head, rows()),
    vars: { i: "–", h: "–", comparisons },
    note: `LCP = ${lcp.join(" ")} with ${plural(comparisons, "comparison")}. Each step keeps h - 1 letters, so the total stays under 2n.`,
  });
  return frames;
}

function saInput(): VizInput<string> {
  const base = stringInput({
    minLen: 1,
    maxLen: 12,
    default: "banana",
    presets: [
      { label: "banana", text: "banana" },
      { label: "mississippi", text: "mississippi" },
      { label: "All one letter", text: "aaaaaa" },
      { label: "Every letter different", text: "dbeac" },
      { label: "Repeating", text: "abababab" },
      { label: "One letter", text: "a" },
    ],
  });
  return { ...base, random: (rng) => randomWord(rng, rng.int(5, 10), rng.pick(["ab", "abc", "abn"])) };
}

const view = (st: State): VizFrame => ({
  ...table(["i", "suffix"], Array.from({ length: st.s.length }, (_, i) => [i, st.s.slice(i)])),
  note: `${plural(st.s.length, "suffix", "suffixes")}, in text order. Build sorts them; LCP compares each with its neighbour.`,
});

export default defineSim<State, string>({
  slug: "suffix-array",
  title: "Suffix array and LCP",
  category: "strings",
  summary: "Sort every suffix by prefix doubling, then get each neighbour's common prefix with Kasai.",
  intro:
    "A suffix array lists the starting index of every suffix in sorted order. **Build** ranks the suffixes by their first letter, then by their first 2, 4, 8… letters: each round sorts by a pair of ranks (this suffix's, and the one k places later), so a few rounds are enough. Outlined ranks are still tied.\n\n**LCP** runs Kasai's algorithm: visiting suffixes in text order, the common prefix with the row above shrinks by at most one letter each step, so most letters are known to match without comparing.",
  kind: "algorithm",
  keywords: ["suffix array", "prefix doubling", "lcp array", "kasai", "longest common prefix", "manber myers"],
  complexity: [
    { label: "Build", value: "O(n log² n)", note: "log n rounds, each a sort; O(n log n) with radix sort." },
    { label: "LCP (Kasai)", value: "O(n)", note: "h drops by at most 1 per step, so it can't rise more than 2n times." },
    { label: "Extra space", value: "O(n)" },
  ],
  input: saInput(),
  init: (s) => ({ s }),
  view,
  snapshot: (st) => st.s,
  ops: [
    {
      id: "build",
      label: "Build",
      run(st) {
        const { sa, rounds } = buildSa(st.s);
        return { frames: buildFrames(st.s), state: st, result: `sa = ${sa.join(" ")} (${plural(rounds.length, "round")})` };
      },
    },
    {
      id: "lcp",
      label: "LCP (Kasai)",
      run(st) {
        const { lcp, comparisons } = kasai(st.s, buildSa(st.s).sa);
        return { frames: lcpFrames(st.s), state: st, result: `lcp = ${["–", ...lcp.slice(1)].join(" ")} (${plural(comparisons, "comparison")})` };
      },
    },
  ],
  code: CODE,
  practice: [
    {
      id: "suffix-array",
      label: "The suffix array",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 5 : difficulty === 2 ? 6 : 8;
        const s = randomWord(rng, n, difficulty === 1 ? "ab" : difficulty === 2 ? "abn" : "abc");
        const { sa } = buildSa(s);
        return {
          kind: "text",
          prompt: `Type the suffix array of **${s}**: the start index of every suffix, in sorted order, separated by spaces. A prefix sorts before a longer string.`,
          answer: [sa.join(" ")],
          explanation: `Sorted, the suffixes are ${sa.map((i) => s.slice(i)).join(" < ")}, which start at ${sa.join(" ")}.`,
          frame: view({ s }),
          data: { s },
        };
      },
    },
    {
      id: "lcp-array",
      label: "The LCP array",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 5 : difficulty === 2 ? 6 : 8;
        const s = randomWord(rng, n, difficulty === 3 ? "abc" : "ab");
        const { sa } = buildSa(s);
        const { lcp } = kasai(s, sa);
        return {
          kind: "text",
          prompt: `The sorted suffixes of **${s}** are shown. Type lcp[1] to lcp[${n - 1}]: for each row, how many letters it shares with the row above. Separate with spaces.`,
          answer: [lcp.slice(1).join(" ")],
          explanation: `Compare each sorted suffix with the one above: ${sa.slice(1).map((i, r) => `${s.slice(sa[r])}/${s.slice(i)} share ${lcp[r + 1]}`).join(", ")}.`,
          frame: { ...table(["rank", "sa", "suffix"], sa.map((i, r) => [r, i, s.slice(i)])), note: "The suffixes in sorted order." },
          data: { s },
        };
      },
    },
    {
      id: "rank-pair",
      label: "A rank pair",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 6 : 8;
        let s = randomWord(rng, n, difficulty === 1 ? "ab" : "abc");
        let built = buildSa(s);
        const want = difficulty === 3 ? 2 : 1;
        for (let k = 0; k < 10 && built.rounds.length < want; k++) {
          s = randomWord(rng, n, "ab");
          built = buildSa(s);
        }
        if (built.rounds.length < want) {
          s = "abababab".slice(0, n);
          built = buildSa(s);
        }
        const round = built.rounds[want - 1];
        const before = want === 1 ? built.initial : built.rounds[0].rank;
        const i = rng.int(0, n - 1);
        const [a, b] = round.pairs[i];
        const letters = [...new Set(s)].sort();
        const given = want === 1 ? `The letter ranks are ${letters.map((c, r) => `${c} = ${r}`).join(", ")}.` : "The ranks after the k = 1 round are shown.";
        return {
          kind: "text",
          prompt: `Prefix doubling on **${s}**, round k = ${round.k}. ${given} Type the pair for suffix ${i} (${s.slice(i)}) as two numbers, using -1 past the end.`,
          answer: [`${a} ${b}`],
          explanation: `The pair is (rank of suffix ${i}, rank of suffix ${i} + ${round.k} = ${i + round.k}${i + round.k >= n ? ", which is past the end, so -1" : ""}) = (${a}, ${b}). Sorting by it orders the first ${2 * round.k} letters.`,
          frame: { ...table(["i", "suffix", "rank"], before.map((r, k) => [k, s.slice(k), r])), note: want === 1 ? "Ranks by first letter." : "Ranks after round k = 1." },
          data: { s, i, k: round.k },
        };
      },
    },
    {
      id: "distinct-substrings",
      label: "Distinct substrings",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 4 : difficulty === 2 ? 5 : 7;
        const s = randomWord(rng, n, "ab");
        const { sa } = buildSa(s);
        const { lcp } = kasai(s, sa);
        const total = (n * (n + 1)) / 2;
        const sum = lcp.reduce((x, y) => x + y, 0);
        return {
          kind: "number",
          prompt: `How many distinct non-empty substrings does **${s}** have? Hint: each sorted suffix adds its length minus its LCP with the suffix above.`,
          answer: total - sum,
          explanation: `There are n(n + 1) / 2 = ${total} substrings counted with repeats, and the LCP values (${lcp.slice(1).join(" + ")} = ${sum}) count exactly the repeats: ${total} - ${sum} = ${total - sum}.`,
          frame: { ...table(["rank", "suffix", "lcp"], sa.map((i, r) => [r, s.slice(i), r ? lcp[r] : "–"])), note: "Sorted suffixes with their LCP." },
          data: { s },
        };
      },
    },
  ],
});
