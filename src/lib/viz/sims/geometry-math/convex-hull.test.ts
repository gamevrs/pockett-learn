import type { VizTestKit } from "../../testkit.ts";

/**
 * Convex hull: both methods give exactly the brute-force hull (a point is a corner when no triangle or segment of the
 * other points contains it), listed counter-clockwise with strict left turns; every keep/pop frame's decision matches
 * the sign of a cross product computed here; practice answers are rebuilt the same brute-force way.
 */

type P = { id: string; x: number; y: number };
const turn = (a: P, b: P, c: P) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
const onSegment = (p: P, a: P, b: P) => turn(a, b, p) === 0 && Math.min(a.x, b.x) <= p.x && p.x <= Math.max(a.x, b.x) && Math.min(a.y, b.y) <= p.y && p.y <= Math.max(a.y, b.y);
const inTriangle = (p: P, a: P, b: P, c: P) => {
  const s1 = turn(a, b, p);
  const s2 = turn(b, c, p);
  const s3 = turn(c, a, p);
  return (s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0);
};

/** The corners: points not inside (or on) any triangle or segment made of other points. */
function corners(points: P[]): Set<string> {
  const out = new Set<string>();
  for (const p of points) {
    const o = points.filter((q) => q !== p);
    let covered = false;
    for (let i = 0; i < o.length && !covered; i++)
      for (let j = i + 1; j < o.length && !covered; j++) {
        if (onSegment(p, o[i], o[j])) covered = true;
        // flat triangles are covered by the segment test
        for (let k = j + 1; k < o.length && !covered; k++) if (turn(o[i], o[j], o[k]) !== 0 && inTriangle(p, o[i], o[j], o[k])) covered = true;
      }
    if (!covered) out.add(p.id);
  }
  return out;
}

const fromPlain = (pts: number[][]): P[] => pts.map(([x, y], i) => ({ id: `P${i + 1}`, x, y }));

export default function test(t: VizTestKit) {
  const texts = [t.sim.input.default, ...t.sim.input.presets.map((p) => p.text), ...t.seeds(150).map((s) => t.sim.input.random(t.rng(s)))];
  // crowded small grids make lots of collinear triples
  for (const s of t.seeds(60)) {
    const r = t.rng(500 + s);
    const n = r.int(2, 14);
    const seen = new Set<string>();
    const pts: string[] = [];
    while (pts.length < n) {
      const p = `${r.int(0, 4) * 20 + 10} ${r.int(0, 4) * 20 + 10}`;
      if (seen.has(p)) continue;
      seen.add(p);
      pts.push(p);
    }
    texts.push(pts.join(", "));
  }
  for (const text of texts) {
    const state = t.init(text) as { points: P[] };
    const pts = state.points;
    const want = corners(pts);
    for (const graham of [false, true]) {
      const out = t.run(state, "hull", { graham });
      const listed = (out.result ?? "").split(": ")[1]?.split(" ").filter(Boolean) ?? [];
      const byId = new Map(pts.map((p) => [p.id, p]));
      t.equal([...listed].sort(), [...want].sort(), `${graham ? "Graham" : "monotone"} hull of ${text}`);
      t.check(new Set(listed).size === listed.length, `no corner twice (${listed})`);
      if (listed.length >= 3) {
        const ok = listed.every((id, i) => turn(byId.get(id)!, byId.get(listed[(i + 1) % listed.length])!, byId.get(listed[(i + 2) % listed.length])!) > 0);
        t.check(ok, `${graham ? "Graham" : "monotone"} hull of ${text} is counter-clockwise with strict left turns: ${listed}`);
      }
      const last = out.frames[out.frames.length - 1];
      t.equal([...(last.graph?.roles?.found ?? [])].sort(), [...want].sort(), "the last frame marks the corners");
      // every turn test is decided by the sign of the cross product
      const keepLine = graham ? 6 : 5;
      const popLine = graham ? 7 : 6;
      for (const f of out.frames) {
        if (f.line !== keepLine && f.line !== popLine) continue;
        const [a, b, p] = [f.vars!.a, f.vars!.b, f.vars!.p].map((id) => byId.get(String(id))!);
        const c = turn(a, b, p);
        t.check(f.vars!.cross === c, `cross(${a.id}, ${b.id}, ${p.id}) shown as ${f.vars!.cross}, is ${c}`);
        t.check(f.line === (c > 0 ? keepLine : popLine), `cross ${c} must ${c > 0 ? "keep" : "pop"} ${b.id}`);
        if (f.line === popLine && graham) t.check(!want.has(b.id), `Graham never pops a corner (${b.id} in ${text})`);
      }
    }
  }
  // fixed cases
  const sq = t.run(t.init("10 10, 50 10, 90 10, 90 50, 90 90, 50 90, 10 90, 10 50"), "hull", {});
  t.check(sq.result === "4 corners: P1 P3 P5 P7", `edge midpoints are not corners (${sq.result})`);
  const one = t.run(t.init("50 50"), "hull", { graham: true });
  t.check(one.result === "1 corners: P1", `one point (${one.result})`);

  // "straight on" is never asked about a path that doubles back at B (rare by chance, so many seeds)
  for (const q of t.questions("turn", 2, 800)) {
    const { a, b, c } = q.data as { a: number[]; b: number[]; c: number[] };
    if (q.options?.[q.answer as number]?.startsWith("Straight")) t.check((b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) > 0, `${a} → ${b} → ${c} doubles back, so it isn't straight on`);
  }

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("hull-size", d, 40)) t.equal(q.answer, corners(fromPlain((q.data as { points: number[][] }).points)).size, "hull-size = brute-force corners");
    for (const q of t.questions("turn", d, 40)) {
      const { a, b, c } = q.data as { a: number[]; b: number[]; c: number[] };
      const v = turn({ id: "A", x: a[0], y: a[1] }, { id: "B", x: b[0], y: b[1] }, { id: "C", x: c[0], y: c[1] });
      if (q.kind === "number") t.equal(q.answer, v, "turn cross value");
      else t.equal(q.options?.[q.answer as number]?.split(" ")[0], v > 0 ? "Left" : v < 0 ? "Right" : "Straight", `turn of ${a} ${b} ${c}`);
    }
    for (const q of t.questions("graham-order", d, 40)) {
      const pts = fromPlain((q.data as { points: number[][] }).points);
      const pivot = pts.reduce((m, p) => (p.y < m.y || (p.y === m.y && p.x < m.x) ? p : m));
      // by actual angle, measured with atan2
      const order = pts
        .filter((p) => p !== pivot)
        .sort((p, r) => Math.atan2(p.y - pivot.y, p.x - pivot.x) - Math.atan2(r.y - pivot.y, r.x - pivot.x))
        .map((p) => p.id);
      t.equal(q.answer, order, "graham-order by angle");
    }
    for (const q of t.questions("next-corner", d, 40)) {
      const { points, from } = q.data as { points: number[][]; from: string };
      const pts = fromPlain(points);
      const want = corners(pts);
      const a = pts.find((p) => p.id === from)!;
      // the next corner counter-clockwise: every other point is on the left of a -> it
      const next = pts.filter((b) => b !== a && want.has(b.id) && pts.every((c) => c === a || c === b || turn(a, b, c) > 0 || onSegment(c, a, b)));
      t.equal(
        [q.answer],
        next.map((p) => p.id),
        `next corner after ${from}`,
      );
    }
  }
}
