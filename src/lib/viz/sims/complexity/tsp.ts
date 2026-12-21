import { pointsInput } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizPoint, type VizQuestion } from "../../types.ts";

/**
 * The travelling salesperson problem on up to 8 cities: visit every city once and come back, as cheaply as possible.
 * Distances are straight-line lengths rounded to whole numbers. Brute force tries all (n - 1)! orders with city 1
 * fixed; Held-Karp's dynamic programme stores, for each set S and end city j, the cheapest path from city 1 through
 * S ending at j, in O(2^n · n²) time; nearest neighbour plus 2-opt is a fast heuristic with no guarantee. Compare runs
 * all three and puts the tour lengths side by side.
 */

type Pt = VizPoint;
type State = { points: Pt[] };

const MAX_CITIES = 8;

export const distance = (a: Pt, b: Pt) => Math.round(Math.hypot(a.x - b.x, a.y - b.y));
const matrix = (pts: Pt[]) => pts.map((a) => pts.map((b) => distance(a, b)));
export const tourLength = (d: number[][], tour: number[]) => tour.reduce((s, c, i) => s + d[c][tour[(i + 1) % tour.length]], 0);
const names = (pts: Pt[], tour: number[]) => tour.map((i) => pts[i].id).join(" ");

/** All orders of `rest`, in lexicographic order. */
function* orders(rest: number[]): Generator<number[]> {
  if (rest.length <= 1) {
    yield rest.slice();
    return;
  }
  for (let i = 0; i < rest.length; i++) for (const tail of orders([...rest.slice(0, i), ...rest.slice(i + 1)])) yield [rest[i], ...tail];
}

/** Brute force without frames: the first best tour in lexicographic order, its length and how many tours were tried. */
export function bruteForce(pts: Pt[]): { tour: number[]; length: number; tried: number } {
  const d = matrix(pts);
  if (pts.length <= 1) return { tour: pts.map((_, i) => i), length: 0, tried: 1 };
  let best: number[] = [];
  let bestLen = Infinity;
  let tried = 0;
  for (const o of orders(pts.slice(1).map((_, i) => i + 1))) {
    tried++;
    const tour = [0, ...o];
    const len = tourLength(d, tour);
    if (len < bestLen) [best, bestLen] = [tour, len];
  }
  return { tour: best, length: bestLen, tried };
}

const bitsOf = (mask: number, n: number) => Array.from({ length: n - 1 }, (_, i) => i + 1).filter((c) => mask & (1 << (c - 1)));
const popcount = (m: number) =>
  m
    .toString(2)
    .split("")
    .filter((c) => c === "1").length;

/** Held-Karp: table D[mask][j] (cheapest path from city 0 through the cities of mask, ending at j) and the tour. */
export function heldKarp(pts: Pt[]): { tour: number[]; length: number; D: Map<number, Map<number, number>>; parent: Map<number, Map<number, number>>; entries: number } {
  const n = pts.length;
  const d = matrix(pts);
  const D = new Map<number, Map<number, number>>();
  const parent = new Map<number, Map<number, number>>();
  if (n <= 1) return { tour: pts.map((_, i) => i), length: 0, D, parent, entries: 0 };
  const full = (1 << (n - 1)) - 1;
  let entries = 0;
  const masks = Array.from({ length: full }, (_, m) => m + 1).sort((a, b) => popcount(a) - popcount(b) || a - b);
  for (const mask of masks) {
    const row = new Map<number, number>();
    const par = new Map<number, number>();
    for (const j of bitsOf(mask, n)) {
      const without = mask & ~(1 << (j - 1));
      entries++;
      if (without === 0) {
        row.set(j, d[0][j]);
        par.set(j, 0);
        continue;
      }
      let best = Infinity;
      let arg = -1;
      for (const k of bitsOf(without, n)) {
        const v = D.get(without)!.get(k)! + d[k][j];
        if (v < best) [best, arg] = [v, k];
      }
      row.set(j, best);
      par.set(j, arg);
    }
    D.set(mask, row);
    parent.set(mask, par);
  }
  let length = Infinity;
  let end = -1;
  for (const j of bitsOf(full, n)) {
    const v = D.get(full)!.get(j)! + d[j][0];
    if (v < length) [length, end] = [v, j];
  }
  return { tour: walkBack(full, end, parent), length, D, parent, entries };
}

/** The path the parent pointers describe, from city 0 to `end` through `mask`. */
function walkBack(mask: number, end: number, parent: Map<number, Map<number, number>>): number[] {
  const path: number[] = [];
  let [m, j] = [mask, end];
  while (j !== 0) {
    path.push(j);
    const p = parent.get(m)!.get(j)!;
    m &= ~(1 << (j - 1));
    j = p;
  }
  return [0, ...path.reverse()];
}

/** Nearest neighbour from `start` (ties go to the lower city number). */
export function nearestNeighbour(pts: Pt[], start: number): number[] {
  const d = matrix(pts);
  const tour = [start];
  const left = new Set(pts.map((_, i) => i).filter((i) => i !== start));
  while (left.size) {
    const u = tour[tour.length - 1];
    let best = -1;
    for (const v of left) if (best < 0 || d[u][v] < d[u][best] || (d[u][v] === d[u][best] && v < best)) best = v;
    tour.push(best);
    left.delete(best);
  }
  return tour;
}

/** One 2-opt move (the first improving pair of edges, scanning i then j), or null at a local optimum. */
function improvingMove(d: number[][], t: number[]): { i: number; j: number; gain: number } | null {
  const n = t.length;
  for (let i = 0; i < n - 1; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const [a, b, c, e] = [t[i], t[i + 1], t[j], t[(j + 1) % n]];
      const gain = d[a][b] + d[c][e] - d[a][c] - d[b][e];
      if (gain > 0) return { i, j, gain };
    }
  }
  return null;
}

const reverseBetween = (t: number[], i: number, j: number) => [...t.slice(0, i + 1), ...t.slice(i + 1, j + 1).reverse(), ...t.slice(j + 1)];

export function twoOpt(pts: Pt[], tour: number[]): number[] {
  const d = matrix(pts);
  let t = tour.slice();
  for (let guard = 0; guard < 500; guard++) {
    const mv = improvingMove(d, t);
    if (!mv) break;
    t = reverseBetween(t, mv.i, mv.j);
  }
  return t;
}

// ── frames ──

const nodesOf = (pts: Pt[]) => pts.map((p) => ({ id: p.id, x: p.x, y: 100 - p.y }));

function tourEdges(pts: Pt[], d: number[][], tour: number[], closed = true): [string, string, number][] {
  if (tour.length < 2) return [];
  const out: [string, string, number][] = [];
  const m = closed ? tour.length : tour.length - 1;
  for (let i = 0; i < m; i++) {
    const [a, b] = [tour[i], tour[(i + 1) % tour.length]];
    if (closed && tour.length === 2 && i === 1) break; // a 2-city tour is one edge, used both ways
    out.push([pts[a].id, pts[b].id, d[a][b]]);
  }
  return out;
}

function tourFrame(
  pts: Pt[],
  d: number[][],
  tour: number[],
  note: string,
  extra: Omit<Partial<VizFrame>, "roles" | "done"> & { lit?: [string, string][]; roles?: Record<string, string[]>; badges?: Record<string, string>; closed?: boolean } = {},
): VizFrame {
  const { lit, roles, badges, closed = true, ...rest } = extra;
  const edges = tourEdges(pts, d, tour, closed);
  return { graph: { nodes: nodesOf(pts), edges, directed: false, roles: roles ?? {}, badges, activeEdges: lit ?? [] }, note, ...rest };
}

function bruteFrames(pts: Pt[]): { frames: VizFrame[]; tour: number[]; length: number; tried: number } {
  const d = matrix(pts);
  const n = pts.length;
  const frames: VizFrame[] = [];
  const total = n <= 1 ? 1 : factorial(n - 1);
  frames.push(
    tourFrame(pts, d, [], `Fix ${pts[0].id} as the start and try every order of the other ${n - 1} cit${n === 2 ? "y" : "ies"}: ${n - 1}! = ${total} tours.`, {
      roles: { pivot: [pts[0].id] },
      line: 1,
      vars: { tried: 0, best: "∞" },
    }),
  );
  if (n <= 1) {
    frames.push(tourFrame(pts, d, [0], `One city: the tour stays put, length 0.`, { roles: { found: [pts[0].id] }, line: 6, vars: { tried: 1, best: 0, tour: pts[0].id, length: 0 } }));
    return { frames, tour: [0], length: 0, tried: 1 };
  }
  let best: number[] = [];
  let bestLen = Infinity;
  let tried = 0;
  const marks = new Set([Math.floor(total / 4), Math.floor(total / 2), Math.floor((3 * total) / 4)].filter((k) => k > 0 && total >= 24));
  for (const o of orders(pts.slice(1).map((_, i) => i + 1))) {
    tried++;
    const tour = [0, ...o];
    const len = tourLength(d, tour);
    if (len < bestLen) {
      [best, bestLen] = [tour, len];
      frames.push(
        tourFrame(pts, d, tour, `Tour ${tried} of ${total}: ${names(pts, tour)} has length ${len}, the shortest so far.`, {
          roles: { swap: pts.map((p) => p.id) },
          line: 5,
          vars: { tried, best: bestLen },
        }),
      );
    } else if (marks.has(tried)) {
      frames.push(
        tourFrame(pts, d, tour, `Tour ${tried} of ${total}: ${names(pts, tour)} has length ${len}, no better than ${bestLen}. Keep going.`, {
          roles: { compare: pts.map((p) => p.id) },
          line: 4,
          vars: { tried, best: bestLen },
        }),
      );
    }
  }
  frames.push(
    tourFrame(pts, d, best, `All ${tried} orders tried: the shortest tour is ${names(pts, best)}, length ${bestLen}.${n >= 3 ? " Each round trip was tried twice, once in each direction." : ""}`, {
      roles: { found: pts.map((p) => p.id) },
      lit: tourEdges(pts, d, best).map(([a, b]) => [a, b]),
      line: 6,
      vars: { tried, best: bestLen, tour: names(pts, best), length: bestLen },
    }),
  );
  return { frames, tour: best, length: bestLen, tried };
}

function heldKarpFrames(pts: Pt[]): { frames: VizFrame[]; tour: number[]; length: number; entries: number } {
  const d = matrix(pts);
  const n = pts.length;
  const hk = heldKarp(pts);
  const frames: VizFrame[] = [];
  const start = pts[0].id;
  if (n <= 1) {
    frames.push(tourFrame(pts, d, [0], `One city: nothing to visit, length 0.`, { roles: { found: [start] }, line: 6, vars: { tour: start, length: 0 } }));
    return { frames, tour: [0], length: 0, entries: 0 };
  }
  const label = (mask: number) =>
    bitsOf(mask, n)
      .map((c) => pts[c].id)
      .join(" ");
  const singles = bitsOf((1 << (n - 1)) - 1, n);
  let entries = singles.length;
  frames.push({
    graph: {
      nodes: nodesOf(pts),
      edges: singles.map((j) => [start, pts[j].id, d[0][j]] as [string, string, number]),
      directed: false,
      roles: { pivot: [start] },
      badges: Object.fromEntries(singles.map((j) => [pts[j].id, String(d[0][j])])),
    },
    vars: { S: "one city", entries },
    line: 1,
    note: `Start at ${start}. Going straight to one city j costs d(${start}, j); each tag is D[{j}][j], the cheapest path from ${start} ending at j.`,
  });
  const masks = [...hk.D.keys()].filter((m) => popcount(m) >= 2);
  for (const mask of masks) {
    const row = hk.D.get(mask)!;
    entries += row.size;
    let bestJ = -1;
    for (const [j, v] of row) if (bestJ < 0 || v < row.get(bestJ)!) bestJ = j;
    const path = walkBack(mask, bestJ, hk.parent);
    const members = bitsOf(mask, n).map((c) => pts[c].id);
    frames.push({
      graph: {
        nodes: nodesOf(pts),
        edges: tourEdges(pts, d, path, false),
        directed: false,
        roles: { pivot: [start], compare: members },
        badges: Object.fromEntries([...row].map(([j, v]) => [pts[j].id, String(v)])),
        activeEdges: [],
      },
      vars: { S: label(mask), entries },
      line: 4,
      note:
        mask === masks[0]
          ? `S = {${members.join(", ")}}: a tag is the cheapest path from ${start} through all of S ending at that city. Best: ${row.get(bestJ)}, at ${pts[bestJ].id}.`
          : `S = {${members.join(", ")}}: best ${row.get(bestJ)}, ending at ${pts[bestJ].id} (drawn). Each tag reuses the entries for S minus that city.`,
    });
  }
  const t = hk.tour;
  frames.push(
    tourFrame(pts, d, t, `Close the loop: add d(j, ${start}) to each full-set entry and take the smallest. Following the stored choices back gives ${names(pts, t)}, length ${hk.length}.`, {
      roles: { found: pts.map((p) => p.id) },
      lit: tourEdges(pts, d, t).map(([a, b]) => [a, b]),
      line: 6,
      vars: { entries, tour: names(pts, t), length: hk.length },
    }),
  );
  return { frames, tour: t, length: hk.length, entries: hk.entries };
}

function heuristicFrames(pts: Pt[], start: number, improve: boolean): { frames: VizFrame[]; nn: number[]; final: number[] } {
  const d = matrix(pts);
  const n = pts.length;
  const frames: VizFrame[] = [];
  const tour = [start];
  const left = new Set(pts.map((_, i) => i).filter((i) => i !== start));
  frames.push(
    tourFrame(pts, d, tour, `Nearest neighbour: start at ${pts[start].id} and always go to the closest city not yet visited.`, {
      closed: false,
      roles: { pivot: [pts[start].id] },
      line: 1,
      vars: { at: pts[start].id, length: 0 },
    }),
  );
  while (left.size) {
    const u = tour[tour.length - 1];
    let best = -1;
    for (const v of left) if (best < 0 || d[u][v] < d[u][best] || (d[u][v] === d[u][best] && v < best)) best = v;
    const options = [...left].map((v) => [pts[u].id, pts[v].id, d[u][v]] as [string, string, number]);
    const tie = [...left].find((v) => v !== best && d[u][v] === d[u][best]);
    const why = left.size === 1 ? ": the only one left" : tie !== undefined ? ` (tied with ${pts[tie].id}; the lower number wins)` : "";
    const frame = tourFrame(pts, d, tour, `From ${pts[u].id}, the nearest unvisited city is ${pts[best].id}, ${d[u][best]} away${why}.`, {
      closed: false,
      roles: { pivot: [pts[u].id], compare: [pts[best].id], sorted: tour.filter((c) => c !== u).map((c) => pts[c].id) },
      line: 3,
      vars: { at: pts[u].id, length: tourLength(d, tour) - (tour.length > 1 ? d[tour[tour.length - 1]][tour[0]] : 0) },
    });
    frame.graph!.edges = [...frame.graph!.edges!, ...options];
    frame.graph!.activeEdges = [[pts[u].id, pts[best].id]];
    frames.push(frame);
    tour.push(best);
    left.delete(best);
  }
  const nnLen = tourLength(d, tour);
  frames.push(
    tourFrame(pts, d, tour, `Every city visited: return to ${pts[start].id}. The nearest-neighbour tour has length ${nnLen}.`, {
      roles: { sorted: pts.map((p) => p.id) },
      line: 4,
      vars: { tour: names(pts, tour), length: nnLen },
    }),
  );
  if (!improve || n < 4) {
    if (improve)
      frames.push(
        tourFrame(pts, d, tour, `With fewer than 4 cities there are no two separate edges to swap, so 2-opt has nothing to do.`, {
          roles: { found: pts.map((p) => p.id) },
          line: 8,
          vars: { tour: names(pts, tour), length: nnLen },
        }),
      );
    return { frames, nn: tour, final: tour };
  }
  let t = tour.slice();
  for (let guard = 0; guard < 500; guard++) {
    const mv = improvingMove(d, t);
    if (!mv) break;
    const [a, b, c, e] = [t[mv.i], t[mv.i + 1], t[mv.j], t[(mv.j + 1) % n]];
    const [A, B, C, E] = [a, b, c, e].map((k) => pts[k].id);
    frames.push(
      tourFrame(
        pts,
        d,
        t,
        `Edges ${A}–${B} and ${C}–${E} cost ${d[a][b]} + ${d[c][e]} = ${d[a][b] + d[c][e]}. Reconnecting as ${A}–${C} and ${B}–${E} costs ${d[a][c] + d[b][e]}: better by ${mv.gain}.`,
        {
          lit: [
            [A, B],
            [C, E],
          ],
          roles: { removed: [A, B, C, E] },
          line: 6,
          vars: { gain: mv.gain, length: tourLength(d, t) },
        },
      ),
    );
    t = reverseBetween(t, mv.i, mv.j);
    frames.push(
      tourFrame(pts, d, t, `Swapped: the stretch from ${B} to ${C} now runs the other way. Length ${tourLength(d, t)}.`, {
        lit: [
          [A, C],
          [B, E],
        ],
        roles: { swap: [A, B, C, E] },
        line: 7,
        vars: { gain: mv.gain, length: tourLength(d, t) },
      }),
    );
  }
  const final = tourLength(d, t);
  frames.push(
    tourFrame(
      pts,
      d,
      t,
      `No swap of two edges shortens the tour: 2-opt stops at ${final}${final < nnLen ? `, down from ${nnLen}` : `, the same as nearest neighbour`}. This is a local optimum, not always the best tour.`,
      {
        roles: { found: pts.map((p) => p.id) },
        line: 8,
        vars: { tour: names(pts, t), length: final },
      },
    ),
  );
  return { frames, nn: tour, final: t };
}

function factorial(k: number): number {
  return k <= 1 ? 1 : k * factorial(k - 1);
}

// ── practice helpers ──

function spreadCities(rng: Rng, n: number): Pt[] {
  const pts: Pt[] = [];
  for (let tries = 0; pts.length < n && tries < 5000; tries++) {
    const x = rng.int(8, 92);
    const y = rng.int(8, 92);
    if (pts.some((p) => Math.hypot(p.x - x, (p.y - y) * 0.62) < 16)) continue;
    pts.push({ id: `P${pts.length + 1}`, x, y });
  }
  return pts;
}

function completeFrame(pts: Pt[], note: string, roles: Record<string, string[]> = {}): VizFrame {
  const d = matrix(pts);
  const edges: [string, string, number][] = [];
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) edges.push([pts[i].id, pts[j].id, d[i][j]]);
  return { graph: { nodes: nodesOf(pts), edges, directed: false, roles }, note };
}

const plain = (pts: Pt[]) => pts.map((p) => [p.x, p.y]);

export default defineSim<State, VizPoint[]>({
  slug: "tsp",
  title: "Travelling salesperson",
  category: "complexity",
  summary: "Brute force, Held-Karp DP and nearest neighbour with 2-opt on up to 8 cities, with tour lengths compared.",
  intro:
    "Find the shortest round trip that visits every city once. Distances are straight-line lengths rounded to whole numbers. No known algorithm is fast on every input, which is why TSP is NP-hard.\n\n**Brute force** tries all (n − 1)! orders. **Held-Karp** reuses work: the best path through a set of cities ending at j depends only on the set and j, not on the order inside, so a table over all 2^n sets is enough. **Nearest neighbour** with **2-opt** is quick but can miss the best tour; Compare shows how close it gets.",
  kind: "algorithm",
  keywords: ["traveling salesman", "travelling salesman", "held-karp", "bitmask dp", "2-opt", "nearest neighbor", "np-hard", "heuristic", "hamiltonian cycle"],
  complexity: [
    { label: "Brute force", value: "O(n!)", note: "(n − 1)! orders, n additions each." },
    { label: "Held-Karp", value: "O(2^n · n²) time, O(2^n · n) space", note: "Exponential, but far below n! once n passes about 6." },
    { label: "Nearest neighbour", value: "O(n²)", note: "No guarantee on how long the tour is." },
    { label: "2-opt pass", value: "O(n²) per pass", note: "Repeats until no swap of two edges helps." },
  ],
  input: {
    ...pointsInput({
      label: "Cities",
      minPoints: 1,
      maxPoints: MAX_CITIES,
      randomPoints: [5, 7],
      default: "15 20, 50 10, 85 25, 80 70, 45 90, 15 65, 50 50",
      presets: [
        { label: "Seven cities", text: "15 20, 50 10, 85 25, 80 70, 45 90, 15 65, 50 50" },
        { label: "Eight cities (largest)", text: "10 50, 25 15, 50 8, 75 15, 90 50, 75 85, 50 92, 25 85" },
        { label: "Nearest neighbour goes wrong", text: "10 50, 30 50, 50 50, 70 50, 90 50, 50 90" },
        { label: "Two cities", text: "20 30, 80 70" },
        { label: "One city", text: "50 50" },
      ],
    }),
    random: (rng: Rng) =>
      spreadCities(rng, rng.int(5, 7))
        .map((p) => `${p.x} ${p.y}`)
        .join(", "),
  },
  init: (points) => ({ points }),
  view: (s) => ({
    graph: { nodes: nodesOf(s.points), edges: [], directed: false, roles: { pivot: [s.points[0].id] } },
    note: `${s.points.length} cit${s.points.length === 1 ? "y" : "ies"}; tours start and end at ${s.points[0].id}. Pick a method.`,
  }),
  snapshot: (s) => plain(s.points),
  ops: [
    {
      id: "brute",
      label: "Brute force",
      run(s) {
        const { frames, length, tried } = bruteFrames(s.points);
        return { frames, state: s, result: `best ${length} of ${tried} tours` };
      },
    },
    {
      id: "held-karp",
      label: "Held-Karp",
      run(s) {
        const { frames, length, entries } = heldKarpFrames(s.points);
        return { frames, state: s, result: `best ${length}, ${entries} table entries` };
      },
    },
    {
      id: "heuristic",
      label: "Nearest neighbour",
      params: [
        { id: "start", label: "Start", kind: "choice", options: (s) => s.points.map((p) => ({ value: p.id, label: p.id })), default: (s) => s.points[0].id },
        { id: "twoOpt", label: "Then 2-opt", kind: "toggle", default: true },
      ],
      run(s, p) {
        const start = Math.max(
          0,
          s.points.findIndex((q) => q.id === p.start),
        );
        const { frames, nn, final } = heuristicFrames(s.points, start, p.twoOpt === true);
        const d = matrix(s.points);
        return { frames, state: s, result: p.twoOpt ? `NN ${tourLength(d, nn)}, after 2-opt ${tourLength(d, final)}` : `NN ${tourLength(d, nn)}` };
      },
    },
    {
      id: "compare",
      label: "Compare",
      run(s) {
        const pts = s.points;
        const d = matrix(pts);
        const best = heldKarp(pts);
        const nn = nearestNeighbour(pts, 0);
        const opt = twoOpt(pts, nn);
        const [o, a, b] = [best.length, tourLength(d, nn), tourLength(d, opt)];
        const pct = (v: number) => (o === 0 ? "+0%" : `+${Math.round(((v - o) / o) * 100)}%`);
        const vars = { optimal: o, "nearest nb.": `${a} (${pct(a)})`, "2-opt": `${b} (${pct(b)})` };
        const all = pts.map((p) => p.id);
        const frames: VizFrame[] = [
          tourFrame(pts, d, best.tour, `Optimal (Held-Karp, same as brute force): ${names(pts, best.tour)}, length ${o}.`, { roles: { found: all }, line: 1, vars }),
          tourFrame(pts, d, nn, `Nearest neighbour from ${pts[0].id}: ${names(pts, nn)}, length ${a}, ${a === o ? "optimal this time" : `${a - o} longer than optimal`}.`, {
            roles: { sorted: all },
            line: 2,
            vars,
          }),
          tourFrame(pts, d, opt, `After 2-opt: length ${b}${b === o ? ", optimal here" : `, still ${b - o} above optimal: a local optimum`}.`, { roles: { swap: all }, line: 3, vars }),
          tourFrame(pts, d, best.tour, `Exact methods cost exponential time; the heuristic costs O(n²) per pass and here lands within ${pct(b).slice(1)} of the best.`, {
            roles: { found: all },
            line: 4,
            vars,
          }),
        ];
        return { frames, state: s, result: `optimal ${o}, NN ${a}, 2-opt ${b}` };
      },
    },
  ],
  code: {
    brute: [
      "best = infinity",
      "for each order of cities 2..n:",
      "  tour = city 1, the order, back to city 1",
      "  if length(tour) >= best: skip it",
      "  best = length(tour); keep this tour",
      "return best   ((n - 1)! orders tried)",
    ],
    "held-karp": [
      "for each city j: D[{j}][j] = d(1, j)",
      "for each set S of cities 2..n, smallest first:",
      "  for each j in S:",
      "    D[S][j] = min over k in S - {j} of",
      "      D[S - {j}][k] + d(k, j)",
      "best = min over j of D[all][j] + d(j, 1)",
      "follow the stored k's back to get the tour",
    ],
    heuristic: [
      "tour = [start]",
      "while some city is unvisited:",
      "  go to the nearest unvisited city",
      "return to start",
      "repeat until nothing improves:",
      "  if edges (a,b), (c,e) cost more than (a,c), (b,e):",
      "    reverse the path from b to c",
      "return tour (a local optimum)",
    ],
    compare: ["optimal = Held-Karp(cities)", "greedy = nearest neighbour from city 1", "local = 2-opt(greedy)", "compare the three lengths"],
  },
  practice: [
    {
      id: "best-tour",
      label: "Shortest tour length",
      generate(rng, difficulty): VizQuestion {
        const pts = spreadCities(rng, difficulty === 1 ? 4 : 5);
        const { length, tour } = bruteForce(pts);
        return {
          kind: "number",
          prompt: `What is the length of the shortest tour that visits every city once and returns to the start? Edge labels are distances.`,
          answer: length,
          explanation: `With ${pts.length} cities there are ${factorial(pts.length - 1) / 2} different round trips. The shortest is ${names(pts, tour)} and back: ${tour.map((c, i) => matrix(pts)[c][tour[(i + 1) % tour.length]]).join(" + ")} = ${length}.`,
          frame: completeFrame(pts, "Every pair of cities, with its distance."),
          data: { points: plain(pts) },
        };
      },
    },
    {
      id: "nn-order",
      label: "Nearest neighbour order",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty + 3;
        let pts = spreadCities(rng, n);
        // no ties, so "nearest" is never in doubt
        for (let k = 0; k < 60; k++) {
          const d = matrix(pts);
          const t = nearestNeighbour(pts, 0);
          const clear = t.slice(0, -1).every((u, i) => {
            const rest = t.slice(i + 1);
            return rest.every((v) => v === t[i + 1] || d[u][v] > d[u][t[i + 1]]);
          });
          if (clear && pts.length === n) break;
          pts = spreadCities(rng, n);
        }
        const t = nearestNeighbour(pts, 0);
        const answer = t.slice(1).map((i) => pts[i].id);
        let options = rng.shuffle(answer);
        if (options.every((v, i) => v === answer[i])) options = [...options.slice(1), options[0]];
        return {
          kind: "order",
          prompt: `Nearest neighbour starts at **${pts[0].id}**. Put the other cities in the order it visits them.`,
          options,
          answer,
          explanation: `Each step goes to the closest city not yet visited: ${t.map((i) => pts[i].id).join(" → ")}, then back to ${pts[0].id}.`,
          frame: completeFrame(pts, `Start at ${pts[0].id}.`, { pivot: [pts[0].id] }),
          data: { points: plain(pts) },
        };
      },
    },
    {
      id: "count",
      label: "How much work",
      generate(rng, difficulty): VizQuestion {
        if (difficulty === 3) {
          const n = rng.int(4, 10);
          const entries = (n - 1) * 2 ** (n - 2);
          return {
            kind: "number",
            prompt: `Held-Karp on ${n} cities fills D[S][j] for every non-empty set S of the ${n - 1} cities other than the start and every j in S. How many entries is that?`,
            answer: entries,
            explanation: `Count by j: each of the ${n - 1} cities j is in half of the 2^${n - 1} sets, so (${n} − 1) · 2^${n - 2} = ${entries}.`,
            data: { n, kind: "held-karp" },
          };
        }
        const n = rng.int(4, difficulty === 1 ? 6 : 9);
        if (difficulty === 1) {
          return {
            kind: "number",
            prompt: `Brute force fixes the start city and tries every order of the rest. How many orders is that for ${n} cities?`,
            answer: factorial(n - 1),
            explanation: `The other ${n - 1} cities can go in (${n} − 1)! = ${factorial(n - 1)} orders.`,
            data: { n, kind: "orders" },
          };
        }
        return {
          kind: "number",
          prompt: `How many different round trips are there through ${n} cities, if a trip and the same trip run backwards count once?`,
          answer: factorial(n - 1) / 2,
          explanation: `Fixing the start leaves (${n} − 1)! = ${factorial(n - 1)} orders, and each trip shows up twice, once per direction: ${factorial(n - 1) / 2}.`,
          data: { n, kind: "tours" },
        };
      },
    },
  ],
});
