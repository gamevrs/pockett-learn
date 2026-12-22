import type { VizTestKit } from "../../testkit.ts";

/**
 * TSP: brute force and Held-Karp both give the optimum found by an independent permutation search (Heap's algorithm,
 * any start); the tours they show are real tours of that length; nearest neighbour matches a separate greedy walk;
 * 2-opt never makes a tour longer, never beats the optimum, and ends where no pair of edges can be swapped for a gain.
 */

type P = { id: string; x: number; y: number };
const dist = (a: P, b: P) => Math.round(Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2));
const len = (pts: P[], tour: P[]) => tour.reduce((s, p, i) => s + dist(p, tour[(i + 1) % tour.length]), 0);

/** Every permutation of all the cities (Heap's algorithm): the shortest closed tour. */
function optimum(pts: P[]): number {
  if (pts.length <= 1) return 0;
  const a = pts.slice();
  let best = len(pts, a);
  const c = new Array(a.length).fill(0);
  let i = 0;
  while (i < a.length) {
    if (c[i] < i) {
      const k = i % 2 === 0 ? 0 : c[i];
      [a[k], a[i]] = [a[i], a[k]];
      best = Math.min(best, len(pts, a));
      c[i]++;
      i = 0;
    } else {
      c[i] = 0;
      i++;
    }
  }
  return best;
}

function greedy(pts: P[], start: P): P[] {
  const tour = [start];
  const rest = pts.filter((p) => p !== start);
  while (rest.length) {
    const u = tour[tour.length - 1];
    // nearest, ties to the earlier city in input order
    rest.sort((p, q) => dist(u, p) - dist(u, q) || pts.indexOf(p) - pts.indexOf(q));
    tour.push(rest.shift()!);
  }
  return tour;
}

const fact = (n: number): number => (n <= 1 ? 1 : n * fact(n - 1));
const fromPlain = (pts: number[][]): P[] => pts.map(([x, y], i) => ({ id: `P${i + 1}`, x, y }));

export default function test(t: VizTestKit) {
  const texts = [t.sim.input.default, ...t.sim.input.presets.map((p) => p.text), ...t.seeds(60).map((s) => t.sim.input.random(t.rng(s)))];
  // random 1..8 cities, unspaced
  for (const s of t.seeds(40)) {
    const r = t.rng(400 + s);
    const n = r.int(1, 8);
    const seen = new Set<string>();
    const pts: string[] = [];
    while (pts.length < n) {
      const p = `${r.int(0, 100)} ${r.int(0, 100)}`;
      if (seen.has(p)) continue;
      seen.add(p);
      pts.push(p);
    }
    texts.push(pts.join(", "));
  }
  for (const text of texts) {
    const state = t.init(text) as { points: P[] };
    const pts = state.points;
    const n = pts.length;
    const opt = optimum(pts);
    const byId = new Map(pts.map((p) => [p.id, p]));
    const shown = (f: { vars?: Record<string, unknown> | null }) =>
      String(f.vars?.tour ?? "")
        .split(" ")
        .filter(Boolean)
        .map((id) => byId.get(id)!);
    const isTour = (tour: P[]) => tour.length === n && new Set(tour).size === n && tour[0] === pts[0];

    const brute = t.run(state, "brute");
    t.check(brute.result === `best ${opt} of ${n <= 1 ? 1 : fact(n - 1)} tours`, `brute force on ${text}: ${brute.result}, optimum ${opt}`);
    const bt = shown(brute.frames[brute.frames.length - 1]);
    t.check(isTour(bt) && len(pts, bt) === opt, `brute force shows a real tour of length ${opt} (${bt.map((p) => p.id)})`);

    const hk = t.run(state, "held-karp");
    t.check(hk.result?.startsWith(`best ${opt},`), `Held-Karp on ${text}: ${hk.result}, optimum ${opt}`);
    const entries = n <= 1 ? 0 : (n - 1) * 2 ** (n - 2);
    t.check(hk.result?.endsWith(`, ${entries} table entries`), `Held-Karp fills (n-1)·2^(n-2) entries (${hk.result})`);
    const ht = shown(hk.frames[hk.frames.length - 1]);
    t.check(isTour(ht) && len(pts, ht) === opt, `Held-Karp shows a real tour of length ${opt} (${ht.map((p) => p.id)})`);

    for (const start of [pts[0], pts[n - 1]]) {
      const plainNN = t.run(state, "heuristic", { start: start.id, twoOpt: false });
      const g = greedy(pts, start);
      t.check(plainNN.result === `NN ${len(pts, g)}`, `nearest neighbour from ${start.id} on ${text}: ${plainNN.result}, greedy ${len(pts, g)}`);
      t.equal(
        shown(plainNN.frames[plainNN.frames.length - 1]).map((p) => p.id),
        g.map((p) => p.id),
        "nearest neighbour visits in greedy order",
      );
      const improved = t.run(state, "heuristic", { start: start.id, twoOpt: true });
      const ft = shown(improved.frames[improved.frames.length - 1]);
      const fl = len(pts, ft);
      t.check(new Set(ft).size === n && ft.length === n, "2-opt keeps a tour");
      t.check(improved.result === `NN ${len(pts, g)}, after 2-opt ${fl}` && fl <= len(pts, g) && fl >= opt, `2-opt on ${text}: ${improved.result}, optimum ${opt}`);
      // no pair of non-neighbouring edges can be swapped for a gain
      for (let i = 0; i < n && n >= 4; i++)
        for (let j = i + 2; j < n; j++) {
          if (i === 0 && j === n - 1) continue;
          const [a, b, c, e] = [ft[i], ft[i + 1], ft[j], ft[(j + 1) % n]];
          t.check(dist(a, b) + dist(c, e) <= dist(a, c) + dist(b, e), `2-opt result on ${text} still has an improving swap at ${i}, ${j}`);
        }
      // every swap frame really gains what it says
      for (const f of improved.frames) if (f.line === 7) t.check((f.vars?.gain as number) > 0, "a 2-opt swap gains something");
    }
    const cmp = t.run(state, "compare");
    t.check(cmp.result?.startsWith(`optimal ${opt}, NN ${len(pts, greedy(pts, pts[0]))},`), `compare on ${text}: ${cmp.result}`);
    // "within N%" is a true bound, and only a tour equal to the best is said to match it
    const [, , twoOpt] = /NN (\d+), 2-opt (\d+)$/.exec(cmp.result ?? "")!.map(Number);
    const said = /lands within (\d+)%/.exec(cmp.frames.at(-1)!.note ?? "");
    t.check(said ? twoOpt > opt && twoOpt <= opt * (1 + Number(said[1]) / 100) + 1e-9 : twoOpt === opt && cmp.frames.at(-1)!.note?.includes("matches the best"), `compare's bound on ${text}: ${cmp.frames.at(-1)!.note}`);
  }

  // the preset where nearest neighbour goes wrong: its tour crosses itself, and 2-opt undoes the crossing
  const wrong = t.init(t.sim.input.presets.find((p) => p.label === "Nearest neighbour goes wrong")!.text) as { points: P[] };
  const side = (a: P, b: P, c: P) => Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
  const crossings = (tour: P[]) => {
    let k = 0;
    const at = (i: number) => tour[i % tour.length];
    for (let i = 0; i < tour.length; i++)
      for (let j = i + 2; j < tour.length; j++) if (side(at(i), at(i + 1), at(j)) * side(at(i), at(i + 1), at(j + 1)) < 0 && side(at(j), at(j + 1), at(i)) * side(at(j), at(j + 1), at(i + 1)) < 0) k++;
    return k;
  };
  const fix = t.run(wrong, "heuristic");
  const tourAt = (line: number) => String(fix.frames.filter((f) => f.line === line).at(-1)!.vars!.tour).split(" ").map((id) => wrong.points.find((p) => p.id === id)!);
  t.equal([crossings(tourAt(4)), crossings(tourAt(8))], [1, 0], "2-opt removes the crossing in the preset");
  t.equal(t.run(wrong, "compare").result, "optimal 258, NN 328, 2-opt 258", "nearest neighbour is worse than the best in the preset");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("best-tour", d, 40)) t.equal(q.answer, optimum(fromPlain((q.data as { points: number[][] }).points)), "best-tour = permutation optimum");
    for (const q of t.questions("nn-order", d, 40)) {
      const pts = fromPlain((q.data as { points: number[][] }).points);
      t.equal(
        q.answer,
        greedy(pts, pts[0])
          .slice(1)
          .map((p) => p.id),
        "nn-order = greedy walk",
      );
    }
    for (const q of t.questions("count", d, 40)) {
      const { n, kind } = q.data as { n: number; kind: string };
      if (kind === "orders") t.equal(q.answer, fact(n - 1), `orders for ${n}`);
      if (kind === "tours") t.equal(q.answer, fact(n - 1) / 2, `tours for ${n}`);
      if (kind === "held-karp") {
        let c = 0;
        for (let mask = 1; mask < 2 ** (n - 1); mask++)
          c += mask
            .toString(2)
            .split("")
            .filter((ch) => ch === "1").length;
        t.equal(q.answer, c, `Held-Karp entries for ${n}`);
      }
    }
  }
}
