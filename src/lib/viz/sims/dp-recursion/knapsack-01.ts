import type { CellTone } from "../../../../learn/widgets/iv/model.ts";
import { defineSim, type Parsed, type Rng, type VizFrame, type VizInput, type VizQuestion } from "../../types.ts";

/**
 * 0/1 knapsack: each item is taken once or not at all, and the total weight must stay within the capacity.
 * best[i][c] is the most value from the first i items with capacity c. A row is filled from the row above: skip item i
 * (copy straight down) or take it (its value plus the best for the capacity left over, from the row above). Ties skip.
 * A walk back from the bottom-right cell then names the items taken.
 *
 * Grid layout: row 0 holds the capacities, column 0 the items, so table cell (i, c) is grid cell (i + 1, c + 1).
 */

export type Item = { w: number; v: number };
type State = { capacity: number; items: Item[] };
type Cell = { r: number; c: number; tone: CellTone };

const MAX_ITEMS = 6;
const MAX_CAP = 10;
const MAX_W = 10;
const MAX_V = 99;

const CODE = {
  knapsack: [
    "best[0][c] = 0 for every c   (no items, no value)",
    "for each item i, weight w, value v:",
    "  for c = 0 to capacity:",
    "    skip = best[i-1][c]",
    "    if w > c: best[i][c] = skip   (it can't fit)",
    "    else: best[i][c] = max(skip, v + best[i-1][c-w])",
    "walk back from best[n][capacity]:",
    "  if best[i][c] != best[i-1][c]: take i; c = c - w",
  ],
};

const fail = <V>(error: string): Parsed<V> => ({ ok: false, error });

const formatInput = (capacity: number, items: Item[]) => `${capacity} | ${items.map((it) => `${it.w}:${it.v}`).join(", ")}`;

/** "capacity | w:v, w:v, ..." — no input helper covers a capacity plus pairs, so this one is written here. */
function knapsackInput(o: { default: string; presets: { label: string; text: string }[] }): VizInput<State> {
  return {
    kind: "numbers",
    label: "Capacity | items",
    help: `The capacity (1 to ${MAX_CAP}), a bar, then 1 to ${MAX_ITEMS} items as weight:value, e.g. 7 | 1:1, 3:4, 4:5. Weights 1 to ${MAX_W}, values 1 to ${MAX_V}.`,
    placeholder: o.default,
    default: o.default,
    presets: o.presets,
    random(rng: Rng) {
      const n = rng.int(3, 5);
      const capacity = rng.int(5, MAX_CAP);
      const items = Array.from({ length: n }, () => ({ w: rng.int(1, 6), v: rng.int(1, 30) }));
      return formatInput(capacity, items);
    },
    parse(text: string) {
      const bar = text.split("|");
      if (bar.length !== 2) return fail("Write the capacity, a bar |, then the items: 7 | 1:1, 3:4.");
      const capText = bar[0].trim();
      if (!/^\d+$/.test(capText)) return fail(`The capacity “${capText}” must be a whole number.`);
      const capacity = Number(capText);
      if (capacity < 1 || capacity > MAX_CAP) return fail(`Keep the capacity between 1 and ${MAX_CAP}.`);
      const tokens = bar[1].split(/[\s,;]+/).filter(Boolean);
      if (!tokens.length) return fail("Add at least one item after the bar, like 3:4 (weight 3, value 4).");
      if (tokens.length > MAX_ITEMS) return fail(`Use at most ${MAX_ITEMS} items (you have ${tokens.length}).`);
      const items: Item[] = [];
      for (const tk of tokens) {
        const m = /^(\d+):(\d+)$/.exec(tk);
        if (!m) return fail(`“${tk}” is not an item. Write weight:value, like 3:4.`);
        const [w, v] = [Number(m[1]), Number(m[2])];
        if (w < 1 || w > MAX_W) return fail(`“${tk}”: weights go from 1 to ${MAX_W}.`);
        if (v < 1 || v > MAX_V) return fail(`“${tk}”: values go from 1 to ${MAX_V}.`);
        items.push({ w, v });
      }
      return { ok: true, value: { capacity, items } };
    },
  };
}

/** The table, no frames. Ties skip the item. */
export function knapsackTable(capacity: number, items: Item[]): number[][] {
  const B = [new Array<number>(capacity + 1).fill(0)];
  items.forEach(({ w, v }, k) => {
    const up = B[k];
    B.push(up.map((skip, c) => (w > c ? skip : Math.max(skip, v + up[c - w]))));
  });
  return B;
}

/** The items taken (1-based), found by walking back from the corner. */
function takenItems(capacity: number, items: Item[], B: number[][]): number[] {
  const out: number[] = [];
  let c = capacity;
  for (let i = items.length; i >= 1; i--) {
    if (B[i][c] !== B[i - 1][c]) {
      out.unshift(i);
      c -= items[i - 1].w;
    }
  }
  return out;
}

const itemLabel = (it: Item) => `w${it.w} v${it.v}`;

function grid(capacity: number, items: Item[], B: (number | null)[][], ask?: { i: number; c: number }): (number | string)[][] {
  const g: (number | string)[][] = [["cap", ...Array.from({ length: capacity + 1 }, (_, c) => String(c))]];
  for (let i = 0; i <= items.length; i++) g.push([i === 0 ? "none" : itemLabel(items[i - 1]), ...B[i].map((v, c) => (ask && ask.i === i && ask.c === c ? "?" : (v ?? "")))]);
  return g;
}

const blank = (capacity: number, n: number): (number | null)[][] => Array.from({ length: n + 1 }, (_, i) => new Array<number | null>(capacity + 1).fill(i === 0 ? 0 : null));
const at = (i: number, c: number, tone: CellTone): Cell => ({ r: i + 1, c: c + 1, tone });
const names = (ids: number[]) => (ids.length === 1 ? `item ${ids[0]}` : `items ${ids.slice(0, -1).join(", ")} and ${ids[ids.length - 1]}`);

function knapsackFrames(capacity: number, items: Item[]): { frames: VizFrame[]; best: number; taken: number[] } {
  const n = items.length;
  const B = blank(capacity, n);
  const frames: VizFrame[] = [];
  frames.push({ grid: grid(capacity, items, B), line: 1, vars: { items: n, capacity }, note: `Row "none": with no items allowed, every capacity is worth 0. Each later row allows one more item.` });
  for (let i = 1; i <= n; i++) {
    const { w, v } = items[i - 1];
    for (let c = 0; c <= capacity; c++) {
      const skip = B[i - 1][c] as number;
      const vars = { item: i, w, v, c };
      const head: Cell = { r: i + 1, c: 0, tone: "active" };
      if (w > c) {
        B[i][c] = skip;
        frames.push({ grid: grid(capacity, items, B), cells: [at(i, c, "active"), at(i - 1, c, "path"), head], vars, line: 5, note: `Item ${i} weighs ${w}, more than capacity ${c}: it can't go in, so copy ${skip} from above.` });
        continue;
      }
      const rest = B[i - 1][c - w] as number;
      const take = v + rest;
      B[i][c] = Math.max(skip, take);
      frames.push({
        grid: grid(capacity, items, B),
        cells: [at(i, c, "active"), at(i - 1, c, "path"), at(i - 1, c - w, "path"), head],
        vars,
        line: 6,
        note:
          take > skip
            ? `Take item ${i}: value ${v} + the best for the ${c - w} left over (${rest}) = ${take}, more than skipping it (${skip}).`
            : `Taking item ${i} gives ${v} + ${rest} = ${take}, no more than skipping it (${skip}): skip it, keep ${skip}.`,
      });
    }
  }
  const full = B as number[][];
  const best = full[n][capacity];
  const taken = takenItems(capacity, items, full);
  const path: Cell[] = [];
  const heads: Cell[] = [];
  let c = capacity;
  frames.push({ grid: grid(capacity, items, B), cells: [at(n, capacity, "active")], vars: { best, taken: "–" }, line: 7, note: `The corner holds ${best}, the most value that fits in ${capacity}. Walk back up to see which items give it.` });
  const chosen: number[] = [];
  for (let i = n; i >= 1; i--) {
    const { w } = items[i - 1];
    const took = full[i][c] !== full[i - 1][c];
    if (took) {
      chosen.unshift(i);
      heads.push({ r: i + 1, c: 0, tone: "path" });
    }
    frames.push({
      grid: grid(capacity, items, B),
      cells: [at(i, c, "active"), ...path, ...heads],
      vars: { best, taken: chosen.join(" ") || "–" },
      line: 8,
      note: took ? `${full[i][c]} differs from the ${full[i - 1][c]} above, so item ${i} was taken. Its weight ${w} leaves capacity ${c - w}.` : `${full[i][c]} equals the cell above, so item ${i} was not needed here. Move up.`,
    });
    path.push(at(i, c, "path"));
    if (took) c -= w;
  }
  const weight = taken.reduce((s, i) => s + items[i - 1].w, 0);
  frames.push({
    grid: grid(capacity, items, B),
    cells: [...path, at(0, c, "path"), ...heads],
    vars: { best, taken: taken.join(" ") || "–" },
    note: taken.length ? `Best value ${best}: take ${names(taken)}, weight ${weight} of ${capacity}.` : `No item fits in capacity ${capacity}, so the best value is 0.`,
  });
  return { frames, best, taken };
}

function randomItems(rng: Rng, n: number, maxW: number): Item[] {
  return Array.from({ length: n }, () => ({ w: rng.int(1, maxW), v: rng.int(1, 20) }));
}

const view = (s: State): VizFrame => ({
  grid: grid(s.capacity, s.items, blank(s.capacity, s.items.length)),
  note: `${s.items.length} item${s.items.length === 1 ? "" : "s"}, capacity ${s.capacity}. Each row allows one more item; each column is a capacity. Press Run.`,
});

export default defineSim<State, State>({
  slug: "knapsack-01",
  title: "0/1 knapsack",
  category: "dp-recursion",
  summary: "Fill the items × capacity table, then walk back to see which items make the best value.",
  intro:
    "Each item has a weight and a value and can be packed at most once. Cell (row i, column c) is the most value you can get from the first i items with room for weight c.\n\nThe filled cell is being worked out from the outlined cells: skip the item (the cell straight above) or take it (its value plus the best for the room left, up and to the left). After the fill, the walk back goes up from the corner; a cell that differs from the one above means that item was taken.",
  kind: "algorithm",
  keywords: ["knapsack", "0-1 knapsack", "subset", "dynamic programming", "pseudo-polynomial", "take or skip"],
  complexity: [
    { label: "Time", value: "O(n · W)", note: "One step per item and capacity. W is a number, not a size, so this is pseudo-polynomial." },
    { label: "Space", value: "O(n · W)", note: "The whole table, for the walk back. One row is enough for the value alone, filled from the right." },
    { label: "Brute force", value: "O(2ⁿ)", note: "Try every subset of items." },
  ],
  input: knapsackInput({
    default: "7 | 1:1, 3:4, 4:5, 5:7",
    presets: [
      { label: "Classic", text: "7 | 1:1, 3:4, 4:5, 5:7" },
      { label: "Greedy by ratio fails", text: "10 | 6:30, 5:20, 5:20" },
      { label: "Everything fits", text: "10 | 2:3, 3:4, 4:5" },
      { label: "Nothing fits", text: "3 | 4:10, 5:12" },
      { label: "One item", text: "5 | 3:8" },
      { label: "Equal items", text: "6 | 2:5, 2:5, 2:5, 2:5" },
    ],
  }),
  init: (s) => ({ capacity: s.capacity, items: s.items.map((it) => ({ ...it })) }),
  view,
  snapshot: (s) => formatInput(s.capacity, s.items),
  ops: [
    {
      id: "knapsack",
      label: "Run",
      run(s) {
        const { frames, best, taken } = knapsackFrames(s.capacity, s.items);
        return { frames, state: s, result: `best value ${best}, items ${taken.join(" ") || "none"}` };
      },
    },
  ],
  code: CODE,
  practice: [
    {
      id: "best",
      label: "Best value",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 3 : difficulty === 2 ? 4 : 5;
        const capacity = difficulty === 1 ? rng.int(4, 6) : difficulty === 2 ? rng.int(6, 8) : rng.int(8, 10);
        const items = randomItems(rng, n, difficulty === 1 ? 4 : 6);
        const B = knapsackTable(capacity, items);
        const taken = takenItems(capacity, items, B);
        const best = B[n][capacity];
        return {
          kind: "number",
          prompt: `Capacity **${capacity}**. Items (weight:value): ${items.map((it, k) => `#${k + 1} ${it.w}:${it.v}`).join(", ")}. Each item can be taken once. What is the most total value that fits?`,
          answer: best,
          explanation: taken.length
            ? `Fill the table row by row (skip or take each item). The corner is ${best}: ${names(taken)}, weight ${taken.reduce((s, i) => s + items[i - 1].w, 0)} of ${capacity}.`
            : `No item fits in capacity ${capacity}, so the best is 0.`,
          frame: { grid: grid(capacity, items, blank(capacity, n)), note: "The empty table." },
          data: { capacity, items },
        };
      },
    },
    {
      id: "cell",
      label: "Fill one cell",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 3 : 4;
        const capacity = difficulty === 1 ? 5 : difficulty === 2 ? 7 : 9;
        const items = randomItems(rng, n, difficulty === 1 ? 3 : 5);
        const full = knapsackTable(capacity, items);
        const i = rng.int(2, n);
        // a capacity where the item fits, so the take-or-skip choice is real (difficulty 1 may also ask a no-fit cell)
        const w = items[i - 1].w;
        const c = difficulty === 1 && rng.chance(0.3) ? rng.int(0, capacity) : rng.int(Math.min(w, capacity), capacity);
        const B = blank(capacity, n);
        for (let p = 1; p <= n; p++) for (let q = 0; q <= capacity; q++) if (p < i || (p === i && q < c)) B[p][q] = full[p][q];
        const { v } = items[i - 1];
        const why =
          w > c
            ? `Item ${i} weighs ${w}, more than ${c}, so it can't go in: copy ${full[i - 1][c]} from above.`
            : `Skip: ${full[i - 1][c]} (above). Take: ${v} + ${full[i - 1][c - w]} (row above, capacity ${c - w}) = ${v + full[i - 1][c - w]}. The larger is ${full[i][c]}.`;
        return {
          kind: "number",
          prompt: `Capacity ${capacity}, items ${items.map((it) => `${it.w}:${it.v}`).join(", ")} (weight:value). The table is filled up to the highlighted cell: item ${i} (w${w} v${v}), capacity ${c}. What goes there?`,
          answer: full[i][c],
          explanation: why,
          frame: { grid: grid(capacity, items, B, { i, c }), cells: [at(i, c, "active")], note: "Fill the highlighted cell." },
          data: { capacity, items, i, c },
        };
      },
    },
    {
      id: "take-or-skip",
      label: "Take or skip",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 3 : difficulty === 2 ? 4 : 5;
        const capacity = difficulty === 1 ? 6 : difficulty === 2 ? 8 : 10;
        const items = randomItems(rng, n, difficulty === 1 ? 4 : 6);
        const full = knapsackTable(capacity, items);
        const i = rng.int(2, n);
        const { w, v } = items[i - 1];
        const c = rng.int(Math.max(0, w - 2), capacity);
        const options = [`Take item ${i}`, "Skip it: taking it is not better", "Skip it: it does not fit"];
        const answer = w > c ? 2 : v + full[i - 1][c - w] > full[i - 1][c] ? 0 : 1;
        const why = w > c ? `Item ${i} weighs ${w}, more than the ${c} available.` : `Skip gives ${full[i - 1][c]}; take gives ${v} + ${full[i - 1][c - w]} = ${v + full[i - 1][c - w]}. ${answer === 0 ? "Taking is strictly better." : "Taking is not better, and ties skip."}`;
        const B = blank(capacity, n);
        for (let p = 1; p < i; p++) B[p] = full[p].slice();
        return {
          kind: "choice",
          prompt: `Rows above are filled. At item ${i} (weight ${w}, value ${v}) and capacity **${c}**, does the best answer take item ${i}?`,
          options,
          answer,
          explanation: why,
          frame: { grid: grid(capacity, items, B), cells: [at(i, c, "active")], note: `Item ${i}, capacity ${c}.` },
          data: { capacity, items, i, c },
        };
      },
    },
  ],
});
