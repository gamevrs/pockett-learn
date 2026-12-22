import type { VizTestKit } from "../../testkit.ts";

/**
 * Polygon: the shoelace area matches a triangle fan from the first corner and, for simple polygons, Pick's theorem
 * (lattice points counted with an angle-sum test); the perimeter matches a plain sum; the convexity verdict matches a
 * supporting-line test; point-in-polygon matches a second method (float crossing count for even-odd, angle summation
 * for the winding number, a separate on-segment test for the boundary); practice answers are rebuilt from data.
 */

type P = { id: string; x: number; y: number };
type XY = { x: number; y: number };
const turn = (a: XY, b: XY, c: XY) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
const gcd = (a: number, b: number): number => (b === 0 ? Math.abs(a) : gcd(b, a % b));
const onEdge = (q: XY, a: XY, b: XY) => turn(a, b, q) === 0 && q.x >= Math.min(a.x, b.x) && q.x <= Math.max(a.x, b.x) && q.y >= Math.min(a.y, b.y) && q.y <= Math.max(a.y, b.y);
const onBoundary = (pts: XY[], q: XY) => pts.some((a, i) => onEdge(q, a, pts[(i + 1) % pts.length]));

/** Winding number by adding up the angle each edge sweeps as seen from q. */
function windingByAngles(pts: XY[], q: XY): number {
  let total = 0;
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length];
    let d = Math.atan2(b.y - q.y, b.x - q.x) - Math.atan2(a.y - q.y, a.x - q.x);
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    total += d;
  });
  return Math.round(total / (2 * Math.PI));
}

/** Even-odd crossings by computing where each edge meets the horizontal line through q. */
function crossingsFloat(pts: XY[], q: XY): number {
  let n = 0;
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length];
    if (a.y > q.y === b.y > q.y) return;
    const x = a.x + ((q.y - a.y) * (b.x - a.x)) / (b.y - a.y);
    if (x > q.x) n++;
  });
  return n;
}

const fanArea2 = (pts: XY[]) => pts.slice(1, -1).reduce((s, p, i) => s + turn(pts[0], p, pts[i + 2]), 0);

/** Simple (no two edges meet except neighbours at their shared corner), checked with a separate float routine. */
function isSimple(pts: XY[]): boolean {
  const n = pts.length;
  const seg = (i: number) => [pts[i], pts[(i + 1) % n]] as const;
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      const [a, b] = seg(i);
      const [c, d] = seg(j);
      const adjacent = j === i + 1 || (i === 0 && j === n - 1);
      if (adjacent) {
        const [p, s, r] = j === i + 1 ? [a, b, d] : [c, d, b];
        if (turn(p, s, r) === 0 && (s.x - p.x) * (r.x - s.x) + (s.y - p.y) * (r.y - s.y) < 0) return false;
        continue;
      }
      if (onEdge(c, a, b) || onEdge(d, a, b) || onEdge(a, c, d) || onEdge(b, c, d)) return false;
      if (Math.sign(turn(a, b, c)) * Math.sign(turn(a, b, d)) < 0 && Math.sign(turn(c, d, a)) * Math.sign(turn(c, d, b)) < 0) return false;
    }
  return true;
}

/** Convex: a real area, and every edge's line has all corners on one side of it. */
function isConvex(pts: XY[]): boolean {
  if (fanArea2(pts) === 0) return false;
  return pts.every((a, i) => {
    const b = pts[(i + 1) % pts.length];
    const s = pts.map((c) => Math.sign(turn(a, b, c)));
    return !(s.includes(1) && s.includes(-1));
  });
}

/** A simple polygon from random lattice points sorted by angle around their centre. */
function randomSimple(t: VizTestKit, seed: number): XY[] {
  const r = t.rng(seed);
  for (;;) {
    const n = r.int(3, 10);
    const seen = new Set<string>();
    const pts: XY[] = [];
    while (pts.length < n) {
      const p = { x: r.int(0, 40), y: r.int(0, 40) };
      if (seen.has(`${p.x} ${p.y}`)) continue;
      seen.add(`${p.x} ${p.y}`);
      pts.push(p);
    }
    const cx = pts.reduce((s, p) => s + p.x, 0) / n + 0.01;
    const cy = pts.reduce((s, p) => s + p.y, 0) / n + 0.013;
    pts.sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
    if (isSimple(pts) && fanArea2(pts) !== 0) return pts;
  }
}

const text = (pts: XY[]) => pts.map((p) => `${p.x} ${p.y}`).join(", ");
const fromPlain = (pts: number[][]): P[] => pts.map(([x, y], i) => ({ id: `P${i + 1}`, x, y }));

export default function test(t: VizTestKit) {
  const texts = [t.sim.input.default, ...t.sim.input.presets.map((p) => p.text), ...t.seeds(120).map((s) => t.sim.input.random(t.rng(s)))];
  const simple = t.seeds(80).map((s) => text(randomSimple(t, 900 + s)));
  for (const [k, txt] of [...texts, ...simple].entries()) {
    const pts = (t.init(txt) as { points: P[] }).points;
    // area
    const twice = Math.abs(fanArea2(pts));
    const area = t.run({ points: pts }, "area");
    t.check(Number(area.result?.split(" ")[1]) === twice / 2, `area of ${txt}: ${area.result}, fan gives ${twice / 2}`);
    // the frames' running sum ends at the same area
    const sumFrame = area.frames.find((f) => f.vars && "area" in f.vars);
    t.check(Number(sumFrame?.vars?.area) === twice / 2 && Math.abs(Number(sumFrame?.vars?.sum)) === twice, `the area frames of ${txt} add up to ${twice}`);
    if (k >= texts.length || isSimple(pts)) {
      t.check(isSimple(pts), `generated polygon ${txt} is simple`);
      // Pick's theorem: A = I + B/2 - 1
      const B = pts.reduce((s, a, i) => s + gcd(pts[(i + 1) % pts.length].x - a.x, pts[(i + 1) % pts.length].y - a.y), 0);
      let I = 0;
      const xs = pts.map((p) => p.x);
      const ys = pts.map((p) => p.y);
      for (let x = Math.min(...xs); x <= Math.max(...xs); x++) for (let y = Math.min(...ys); y <= Math.max(...ys); y++) if (!onBoundary(pts, { x, y }) && windingByAngles(pts, { x, y }) !== 0) I++;
      t.check(I + B / 2 - 1 === twice / 2, `Pick's theorem for ${txt}: I = ${I}, B = ${B}, shoelace ${twice / 2}`);
    }
    // perimeter
    const per = pts.reduce((s, a, i) => s + Math.sqrt((pts[(i + 1) % pts.length].x - a.x) ** 2 + (pts[(i + 1) % pts.length].y - a.y) ** 2), 0);
    const perim = t.run({ points: pts }, "perimeter");
    t.check(perim.result === `perimeter ${per.toFixed(2)}` && perim.frames[perim.frames.length - 1].vars?.total === per.toFixed(2), `perimeter of ${txt}`);
    // convexity
    const conv = t.run({ points: pts }, "convex");
    t.check(conv.result === (isConvex(pts) && isSimple(pts) ? "convex" : "not convex"), `convex verdict of ${txt}: ${conv.result}`);
    if (fanArea2(pts) === 0) t.check(conv.frames.every((f) => !f.note?.includes("same way as the polygon")), `with zero area no corner turns "the same way as the polygon" (${txt})`);
    t.check(!isSimple(pts) || isConvex(pts) === (conv.result === "convex"), `for simple polygons the supporting-line test agrees (${txt})`);
    // point in polygon: random points, the corners, edge midpoints and points level with corners
    const r = t.rng(3000 + k);
    const queries: XY[] = [
      ...pts,
      ...pts.map((a, i) => ({ x: Math.round((a.x + pts[(i + 1) % pts.length].x) / 2), y: Math.round((a.y + pts[(i + 1) % pts.length].y) / 2) })),
      ...Array.from({ length: 12 }, () => ({ x: r.int(0, 100), y: r.pick(pts).y })),
      ...Array.from({ length: 12 }, () => ({ x: r.int(0, 100), y: r.int(0, 100) })),
    ];
    for (const q of queries) {
      const ray = t.run({ points: pts }, "inside", { x: q.x, y: q.y, method: "ray" }).result;
      const wind = t.run({ points: pts }, "inside", { x: q.x, y: q.y, method: "winding" }).result;
      if (onBoundary(pts, q)) {
        t.check(ray === "on the boundary" && wind === "on the boundary", `(${q.x}, ${q.y}) is on the boundary of ${txt}: ${ray} / ${wind}`);
        continue;
      }
      t.check(ray === (crossingsFloat(pts, q) % 2 ? "inside" : "outside"), `even-odd for (${q.x}, ${q.y}) in ${txt}: ${ray}`);
      const w = windingByAngles(pts, q);
      t.check(wind === `${w !== 0 ? "inside" : "outside"} (w = ${w})`, `winding for (${q.x}, ${q.y}) in ${txt}: ${wind}, angles say ${w}`);
    }
  }
  t.check(t.run(t.init("10 10, 90 90, 90 10, 10 90"), "convex").result === "not convex", "the bow tie is not convex");
  t.check(!t.run(t.init("0 100, 50 100, 100 99"), "inside").error, "the default Q stays on the grid for a polygon along the top edge");
  for (const x of [50, 99, 100]) {
    const ray = t.run(t.init("10 10, 100 10, 100 90, 10 90"), "inside", { x, y: 95 }).frames[0].graph!.nodes!;
    const end = ray.find((p) => p.id === "∞");
    t.check(x === 100 ? !end : end!.x === 100, `the ray from x = ${x} runs right to the edge of the grid, or isn't drawn`);
  }
  t.check(t.run(t.init("50 95, 22 10, 95 63, 5 63, 78 10"), "convex").result === "not convex", "the star (all turns one way) is not convex");
  t.check(t.run(t.init("30 10, 70 10, 90 50, 70 90, 30 90, 10 50"), "convex").result === "convex", "the hexagon is convex");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("area", d, 40)) {
      const pts = fromPlain((q.data as { points: number[][] }).points);
      t.check(isSimple(pts), "area questions use simple polygons");
      t.equal(q.answer, Math.abs(fanArea2(pts)) / 2, `area of ${text(pts)}`);
    }
    for (const q of t.questions("inside", d, 40)) {
      const { points, q: at } = q.data as { points: number[][]; q: number[] };
      const pts = fromPlain(points);
      const pt = { x: at[0], y: at[1] };
      t.check(isSimple(pts) && !onBoundary(pts, pt), "inside questions: simple polygon, Q off the boundary");
      const c = crossingsFloat(pts, pt);
      if (q.kind === "choice") t.equal(q.options?.[q.answer as number], windingByAngles(pts, pt) !== 0 ? "Inside" : "Outside", `inside? ${text(pts)} q ${at}`);
      else t.equal(q.answer, c, `crossings ${text(pts)} q ${at}`);
    }
    for (const q of t.questions("dent", d, 40)) {
      const pts = fromPlain((q.data as { points: number[][] }).points);
      const o = Math.sign(fanArea2(pts));
      const dents = pts.filter((b, i) => Math.sign(turn(pts[(i - 1 + pts.length) % pts.length], b, pts[(i + 1) % pts.length])) === -o).map((p) => p.id);
      t.check(isSimple(pts), "dent questions use simple polygons");
      t.equal([q.answer], dents, `the one dent of ${text(pts)}`);
    }
  }
}
