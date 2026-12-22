import { pointsInput } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizPoint, type VizQuestion } from "../../types.ts";

/**
 * A polygon given by its corners in order (the last joins back to the first). Area by the shoelace formula,
 * perimeter edge by edge, a convexity test from the sign of the turn at each corner, and point-in-polygon by casting
 * a ray to the right of the query point Q: even-odd counts the crossings, the winding number adds +1 for an edge that
 * crosses going up and -1 going down. A vertex exactly at Q's height counts as above only when it is strictly higher
 * (the half-open rule), so a ray through a corner is counted once. All tests use whole-number cross products.
 *
 * Coordinates are maths-style (y up); the picture flips y.
 */

type Pt = VizPoint;
type State = { points: Pt[] };

export const cross = (a: Pt | { x: number; y: number }, b: Pt | { x: number; y: number }, c: Pt | { x: number; y: number }) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
const next = <T>(a: T[], i: number) => a[(i + 1) % a.length];
const prev = <T>(a: T[], i: number) => a[(i - 1 + a.length) % a.length];
type XY = { x: number; y: number };
const onSegment = (p: XY, a: XY, b: XY) => cross(a, b, p) === 0 && Math.min(a.x, b.x) <= p.x && p.x <= Math.max(a.x, b.x) && Math.min(a.y, b.y) <= p.y && p.y <= Math.max(a.y, b.y);
const sgn = (v: number) => (v > 0 ? 1 : v < 0 ? -1 : 0);

function segmentsMeet(a: XY, b: XY, c: XY, d: XY): boolean {
  const d1 = sgn(cross(a, b, c));
  const d2 = sgn(cross(a, b, d));
  const d3 = sgn(cross(c, d, a));
  const d4 = sgn(cross(c, d, b));
  if (d1 * d2 < 0 && d3 * d4 < 0) return true;
  return onSegment(c, a, b) || onSegment(d, a, b) || onSegment(a, c, d) || onSegment(b, c, d);
}

/** The first pair of edges that touch where they should not (none for a simple polygon). Edge i runs from point i to i + 1. */
export function crossingEdges(points: Pt[]): [number, number] | null {
  const n = points.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const adjacent = j === i + 1 || (i === 0 && j === n - 1);
      if (adjacent) {
        // neighbours share a corner; they overlap only if the second doubles back along the first
        const [a, b, c] = j === i + 1 ? [points[i], points[j], next(points, j)] : [points[j], points[0], points[1]];
        if (cross(a, b, c) === 0 && (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y) < 0) return [i, j];
        continue;
      }
      if (segmentsMeet(points[i], next(points, i), points[j], next(points, j))) return [i, j];
    }
  }
  return null;
}

/** Twice the signed area (positive when the corners run counter-clockwise). */
export const shoelace2 = (points: Pt[]) => points.reduce((s, p, i) => s + p.x * next(points, i).y - next(points, i).x * p.y, 0);
export const perimeter = (points: Pt[]) => points.reduce((s, p, i) => s + Math.hypot(next(points, i).x - p.x, next(points, i).y - p.y), 0);

export type Where = "inside" | "outside" | "on the boundary";

/** Point in polygon without frames: the verdict, the even-odd crossing count and the winding number. */
export function locate(points: Pt[], q: XY): { evenOdd: Where; winding: Where; crossings: number; w: number } {
  if (points.some((p, i) => onSegment(q, p, next(points, i)))) return { evenOdd: "on the boundary", winding: "on the boundary", crossings: 0, w: 0 };
  let crossings = 0;
  let w = 0;
  points.forEach((a, i) => {
    const b = next(points, i);
    if (a.y > q.y === b.y > q.y) return;
    const t = cross(a, b, q);
    if (b.y > a.y && t > 0) {
      crossings++;
      w++;
    } else if (b.y < a.y && t < 0) {
      crossings++;
      w--;
    }
  });
  return { evenOdd: crossings % 2 ? "inside" : "outside", winding: w !== 0 ? "inside" : "outside", crossings, w };
}

const fmt = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(2));
const half = (twice: number) => (twice % 2 === 0 ? String(twice / 2) : (twice / 2).toFixed(1));
const xy = (p: XY) => `(${p.x}, ${p.y})`;
const nodesOf = (points: Pt[]) => points.map((p) => ({ id: p.id, x: p.x, y: 100 - p.y }));
const sides = (points: Pt[]): [string, string][] => (points.length < 2 ? [] : points.map((p, i) => [p.id, next(points, i).id] as [string, string]));
const edgeIds = (points: Pt[], i: number): [string, string] => [points[i].id, next(points, i).id];

function polyFrame(
  points: Pt[],
  note: string,
  extra: Omit<Partial<VizFrame>, "roles" | "done"> & {
    lit?: number[];
    roles?: Record<string, string[]>;
    badges?: Record<string, string>;
    more?: { nodes: { id: string; x: number; y: number }[]; edges: [string, string][]; lit: [string, string][] };
  } = {},
): VizFrame {
  const { lit = [], roles = {}, badges, more, ...rest } = extra;
  return {
    graph: {
      nodes: [...nodesOf(points), ...(more?.nodes ?? [])],
      edges: [...sides(points), ...(more?.edges ?? [])],
      directed: false,
      roles,
      badges,
      activeEdges: [...lit.map((i) => edgeIds(points, i)), ...(more?.lit ?? [])],
    },
    note,
    ...rest,
  };
}

function areaFrames(points: Pt[]): VizFrame[] {
  const frames: VizFrame[] = [
    polyFrame(points, `Walk the ${points.length} edges in order and add x₁·y₂ − x₂·y₁ for each: twice the signed area swept from the origin.`, { line: 1, vars: { term: "–", sum: 0 } }),
  ];
  let sum = 0;
  points.forEach((a, i) => {
    const b = next(points, i);
    const term = a.x * b.y - b.x * a.y;
    sum += term;
    frames.push(
      polyFrame(points, `${a.id}${xy(a)} → ${b.id}${xy(b)}: ${a.x}·${b.y} − ${b.x}·${a.y} = ${term}. Running sum ${sum}.`, {
        lit: [i],
        roles: { compare: [a.id, b.id] },
        line: 3,
        vars: { term, sum },
      }),
    );
  });
  const bad = crossingEdges(points);
  const area = half(Math.abs(sum));
  frames.push(
    polyFrame(
      points,
      `Area = |${sum}| / 2 = ${area}. ${sum > 0 ? "The sum is positive, so the corners run counter-clockwise." : sum < 0 ? "The sum is negative, so the corners run clockwise." : "The sum is 0."}`,
      {
        roles: { sorted: points.map((p) => p.id) },
        line: sum === 0 ? 4 : 5,
        vars: { sum, area },
      },
    ),
  );
  if (bad)
    frames.push(
      polyFrame(
        points,
        `Careful: edges ${edgeIds(points, bad[0]).join("–")} and ${edgeIds(points, bad[1]).join("–")} meet, so this is not a simple polygon. The shoelace gives a net area where loops of opposite direction cancel.`,
        {
          lit: bad,
          line: 4,
          vars: { sum, area },
        },
      ),
    );
  return frames;
}

function perimeterFrames(points: Pt[]): VizFrame[] {
  const frames: VizFrame[] = [polyFrame(points, `Add up the length of each of the ${points.length} edges, by Pythagoras.`, { line: 1, vars: { edge: "–", total: 0 } })];
  let total = 0;
  points.forEach((a, i) => {
    const b = next(points, i);
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    total += len;
    frames.push(
      polyFrame(points, `${a.id} → ${b.id}: √(${squared(b.x - a.x)} + ${squared(b.y - a.y)}) = ${fmt(len)}. Total so far ${fmt(total)}.`, {
        lit: [i],
        roles: { compare: [a.id, b.id] },
        line: 3,
        vars: { edge: fmt(len), total: fmt(total) },
      }),
    );
  });
  frames.push(polyFrame(points, `Perimeter ≈ ${total.toFixed(2)}.`, { roles: { sorted: points.map((p) => p.id) }, line: 4, vars: { total: total.toFixed(2) } }));
  return frames;
}

/** Corners whose turn goes against the polygon's direction (the dents), and the verdict. */
export function convexity(points: Pt[]): { convex: boolean; dents: string[]; crossing: [number, number] | null } {
  const o = sgn(shoelace2(points));
  const dents = points.filter((b, i) => sgn(cross(prev(points, i), b, next(points, i))) === -o && o !== 0).map((p) => p.id);
  const crossing = crossingEdges(points);
  return { convex: !crossing && o !== 0 && dents.length === 0, dents, crossing };
}

/** A square written out, with brackets round a negative number. */
const squared = (v: number) => (v < 0 ? `(${v})²` : `${v}²`);

function convexFrames(points: Pt[]): { frames: VizFrame[]; convex: boolean } {
  const sum = shoelace2(points);
  const o = sgn(sum);
  const dir = o > 0 ? "counter-clockwise, so an outward corner turns left" : o < 0 ? "clockwise, so an outward corner turns right" : "neither way (zero area)";
  const frames: VizFrame[] = [polyFrame(points, `The shoelace sum is ${sum}: the corners run ${dir}.`, { line: 1, vars: { o: o > 0 ? "+" : o < 0 ? "−" : "0" } })];
  const badges: Record<string, string> = {};
  const good: string[] = [];
  const dents: string[] = [];
  points.forEach((b, i) => {
    const a = prev(points, i);
    const c = next(points, i);
    const t = cross(a, b, c);
    const s = sgn(t);
    badges[b.id] = s > 0 ? "left" : s < 0 ? "right" : "flat";
    const dent = o !== 0 && s === -o;
    if (dent) dents.push(b.id);
    else if (o !== 0) good.push(b.id); // with no direction to compare to, no corner counts as good
    const lit = [(i - 1 + points.length) % points.length, i];
    const note = dent
      ? `At ${b.id} (${a.id} → ${b.id} → ${c.id}) cross = ${t}: it turns against the polygon's direction, so ${b.id} is a dent.`
      : `At ${b.id} (${a.id} → ${b.id} → ${c.id}) cross = ${t}: ${s === 0 ? "straight on, a flat corner, which is fine" : `a ${s > 0 ? "left" : "right"} turn${o === 0 ? ", with no overall direction to compare it to" : ", the same way as the polygon"}`}.`;
    frames.push(
      polyFrame(points, note, {
        lit,
        roles: { compare: [b.id], pivot: dents.filter((d) => d !== b.id), sorted: good.filter((g) => g !== b.id), ...(dent ? { removed: [b.id] } : {}) },
        badges: { ...badges },
        line: dent ? 4 : 3,
        vars: { corner: b.id, cross: t },
      }),
    );
  });
  const crossing = crossingEdges(points);
  if (crossing) {
    frames.push(
      polyFrame(
        points,
        `Edges ${edgeIds(points, crossing[0]).join("–")} and ${edgeIds(points, crossing[1]).join("–")} meet away from a shared corner: the polygon is not simple, so it is not convex.`,
        {
          lit: crossing,
          roles: { pivot: dents },
          badges: { ...badges },
          line: 5,
          vars: { dents: dents.length, simple: false },
        },
      ),
    );
    return { frames, convex: false };
  }
  const convex = o !== 0 && dents.length === 0;
  frames.push(
    polyFrame(
      points,
      convex
        ? `No dents and no crossing edges: the polygon is convex. Any segment between two points inside it stays inside.`
        : dents.length
          ? `${dents.length} dent${dents.length === 1 ? "" : "s"} (${dents.join(", ")}): not convex.`
          : "The area is 0, so this is not a real polygon: not convex.",
      {
        roles: convex ? { found: points.map((p) => p.id) } : { pivot: dents, sorted: good },
        badges: { ...badges },
        line: 6,
        vars: { dents: dents.length, simple: true },
      },
    ),
  );
  return { frames, convex };
}

function insideFrames(points: Pt[], q: XY, method: "ray" | "winding"): { frames: VizFrame[]; where: Where; w: number } {
  const Q = { id: "Q", x: q.x, y: 100 - q.y };
  const atEdge = q.x >= 100; // no room to draw a ray, and nothing lies further right
  const far = { id: "∞", x: 100, y: 100 - q.y };
  const ray: [string, string] = ["Q", "∞"];
  const withQ = (rayOn: boolean, rayLit: boolean) => ({ nodes: rayOn && !atEdge ? [Q, far] : [Q], edges: rayOn && !atEdge ? [ray] : [], lit: rayLit && !atEdge ? [ray] : [] });
  const frames: VizFrame[] = [];
  const hit = points.findIndex((p, i) => onSegment(q, p, next(points, i)));
  if (hit >= 0) {
    frames.push(
      polyFrame(points, `Q${xy(q)} lies on edge ${edgeIds(points, hit).join("–")}, so it is on the boundary: neither strictly inside nor outside.`, {
        more: withQ(false, false),
        lit: [hit],
        roles: { found: ["Q"] },
        line: 1,
        vars: { Q: xy(q) },
      }),
    );
    return { frames, where: "on the boundary", w: 0 };
  }
  frames.push(
    polyFrame(points, `Q${xy(q)} is on no edge. Send a ray from Q straight to the right${atEdge ? " (it leaves the grid at once, so it isn't drawn)" : ""} and look at each edge in turn.`, {
      more: withQ(true, true),
      roles: { pivot: ["Q"] },
      line: 2,
      vars: method === "ray" ? { crossings: 0 } : { w: 0 },
    }),
  );
  let crossings = 0;
  let w = 0;
  points.forEach((a, i) => {
    const b = next(points, i);
    const above = (p: XY) => p.y > q.y;
    const roles = { pivot: ["Q"], compare: [a.id, b.id] };
    const vars = (): Record<string, string | number> => (method === "ray" ? { edge: `${a.id}–${b.id}`, crossings } : { edge: `${a.id}–${b.id}`, w });
    if (above(a) === above(b)) {
      frames.push(
        polyFrame(points, `${a.id} → ${b.id}: both ends are ${above(a) ? "above" : "at or below"} Q's height ${q.y}, so the ray cannot cross it.`, {
          more: withQ(true, false),
          lit: [i],
          roles,
          line: method === "ray" ? 4 : 3,
          vars: vars(),
        }),
      );
      return;
    }
    const t = cross(a, b, q);
    const up = b.y > a.y;
    const right = up ? t > 0 : t < 0;
    if (!right) {
      frames.push(
        polyFrame(points, `${a.id} → ${b.id} passes Q's height ${q.y}, but to the left of Q, so the ray misses it.`, {
          more: withQ(true, false),
          lit: [i],
          roles,
          line: method === "ray" ? 5 : up ? 4 : 5,
          vars: vars(),
        }),
      );
      return;
    }
    crossings++;
    if (up) w++;
    else w--;
    frames.push(
      polyFrame(
        points,
        method === "ray"
          ? `${a.id} → ${b.id} crosses the ray to the right of Q: ${crossings} crossing${crossings === 1 ? "" : "s"} so far.`
          : `${a.id} → ${b.id} crosses the ray going ${up ? "up, with Q on its left: w + 1" : "down, with Q on its right: w − 1"} = ${w}.`,
        { more: withQ(true, true), lit: [i], roles, line: method === "ray" ? 6 : up ? 4 : 5, vars: vars() },
      ),
    );
  });
  const inside = method === "ray" ? crossings % 2 === 1 : w !== 0;
  const where: Where = inside ? "inside" : "outside";
  const other = method === "ray" ? w !== 0 : crossings % 2 === 1;
  const differ = other !== inside ? ` The ${method === "ray" ? "winding number" : "even-odd rule"} says ${other ? "inside" : "outside"} here, because the edges cross themselves.` : "";
  frames.push(
    polyFrame(
      points,
      method === "ray" ? `${crossings} crossing${crossings === 1 ? "" : "s"}, ${crossings % 2 ? "odd" : "even"}: Q is ${where}.${differ}` : `w = ${w}: Q is ${where} (inside means w ≠ 0).${differ}`,
      {
        more: withQ(true, false),
        roles: inside ? { found: ["Q"] } : { pivot: ["Q"] },
        line: method === "ray" ? 7 : 6,
        vars: method === "ray" ? { crossings, result: where } : { w, result: where },
      },
    ),
  );
  return { frames, where, w };
}

// ── practice helpers ──

/** A random simple polygon: corners at increasing angles around a centre, so the edges never cross. */
function starPolygon(rng: Rng, n: number, cx: number, cy: number, rLo: number, rHi: number, squash = 1): Pt[] {
  for (let tries = 0; tries < 200; tries++) {
    const angles = Array.from({ length: n }, (_, k) => ((k + 0.15 + rng.next() * 0.7) * 2 * Math.PI) / n);
    const pts = angles.map((a, k) => {
      const r = rLo + rng.next() * (rHi - rLo);
      return { id: `P${k + 1}`, x: Math.round(cx + r * Math.cos(a)), y: Math.round(cy + r * Math.sin(a) * squash) };
    });
    const distinct = new Set(pts.map((p) => `${p.x} ${p.y}`)).size === n;
    const flat = pts.some((p, i) => cross(prev(pts, i), p, next(pts, i)) === 0);
    if (distinct && !flat && !crossingEdges(pts) && shoelace2(pts) > 0) return pts;
  }
  return [
    { id: "P1", x: 2, y: 1 },
    { id: "P2", x: 8, y: 2 },
    { id: "P3", x: 6, y: 7 },
  ].slice(0, Math.max(3, Math.min(n, 3)));
}

/** A simple polygon whose corners stay apart on screen. */
function spreadPolygon(rng: Rng, n: number): Pt[] {
  let pts = starPolygon(rng, n, 50, 50, 15, 44);
  for (let k = 0; k < 50 && !pts.every((p, i) => pts.every((r, j) => i === j || Math.hypot(p.x - r.x, (p.y - r.y) * 0.62) >= 11)); k++) pts = starPolygon(rng, n, 50, 50, 15, 44);
  return pts;
}

const plain = (pts: Pt[]) => pts.map((p) => [p.x, p.y]);
const listing = (pts: Pt[]) => pts.map((p) => `${p.id} ${xy(p)}`).join(", ");

export default defineSim<State, VizPoint[]>({
  slug: "polygon",
  title: "Polygon area and point-in-polygon",
  category: "geometry-math",
  summary: "Shoelace area, perimeter, a convexity test and point-in-polygon by casting a ray, edge by edge.",
  intro:
    "Type the corners in order; the last one joins back to the first. Every test here comes down to the **cross product** of two edges, which is exact on whole numbers: its sign says which way a path turns, and its size is twice a triangle's area.\n\nThe edge being worked on is lit and its ends are outlined. For point-in-polygon, **Q** is the query point and the line to ∞ is the ray: an odd number of crossings means inside. The winding number counts crossings going up as +1 and going down as −1, and differs from even-odd only when edges cross each other.",
  kind: "algorithm",
  keywords: ["shoelace", "gauss area", "ray casting", "winding number", "point in polygon", "convex polygon", "computational geometry", "cross product"],
  complexity: [
    { label: "Area, perimeter", value: "O(n)", note: "One term per edge." },
    { label: "Point in polygon", value: "O(n)", note: "One test per edge; the boundary check is O(n) too." },
    { label: "Convexity", value: "O(n²) here", note: "The turns are O(n); checking that no two edges cross is the pairwise part." },
  ],
  input: {
    ...pointsInput({
      label: "Corners, in order",
      minPoints: 3,
      maxPoints: 12,
      randomPoints: [4, 8],
      default: "10 10, 60 10, 90 45, 55 40, 60 85, 15 70",
      presets: [
        { label: "Concave (one dent)", text: "10 10, 60 10, 90 45, 55 40, 60 85, 15 70" },
        { label: "Convex hexagon", text: "30 10, 70 10, 90 50, 70 90, 30 90, 10 50" },
        { label: "Triangle", text: "10 10, 90 20, 40 80" },
        { label: "Bow tie (edges cross)", text: "10 10, 90 90, 90 10, 10 90" },
        { label: "Five-point star", text: "50 95, 22 10, 95 63, 5 63, 78 10" },
        { label: "Clockwise square", text: "20 20, 20 80, 80 80, 80 20" },
      ],
    }),
    // a simple polygon with corners spread out, rather than random points joined in a tangle
    random: (rng: Rng) =>
      spreadPolygon(rng, rng.int(4, 8))
        .map((p) => `${p.x} ${p.y}`)
        .join(", "),
  },
  init: (points) => ({ points }),
  view: (s) => polyFrame(s.points, `${s.points.length} corners, joined in order and back to ${s.points[0].id}.`),
  snapshot: (s) => plain(s.points),
  ops: [
    {
      id: "area",
      label: "Area (shoelace)",
      run(s) {
        const twice = shoelace2(s.points);
        return { frames: areaFrames(s.points), state: s, result: `area ${half(Math.abs(twice))}` };
      },
    },
    {
      id: "perimeter",
      label: "Perimeter",
      run(s) {
        return { frames: perimeterFrames(s.points), state: s, result: `perimeter ${perimeter(s.points).toFixed(2)}` };
      },
    },
    {
      id: "convex",
      label: "Convex?",
      run(s) {
        const { frames, convex } = convexFrames(s.points);
        return { frames, state: s, result: convex ? "convex" : "not convex" };
      },
    },
    {
      id: "inside",
      label: "Is Q inside?",
      params: [
        { id: "x", label: "Q x", kind: "number", min: 0, max: 100, default: (s: State) => Math.max(0, Math.round(s.points.reduce((t, p) => t + p.x, 0) / s.points.length) - 5) },
        { id: "y", label: "Q y", kind: "number", min: 0, max: 100, default: (s: State) => Math.min(100, Math.round(s.points.reduce((t, p) => t + p.y, 0) / s.points.length) + 1) },
        {
          id: "method",
          label: "Rule",
          kind: "choice",
          options: [
            { value: "ray", label: "Even-odd (ray casting)" },
            { value: "winding", label: "Winding number" },
          ],
          default: "ray",
        },
      ],
      code: (p) => (p.method === "winding" ? "winding" : "inside"),
      run(s, p) {
        const { frames, where, w } = insideFrames(s.points, { x: p.x as number, y: p.y as number }, p.method === "winding" ? "winding" : "ray");
        return { frames, state: s, result: p.method === "winding" && where !== "on the boundary" ? `${where} (w = ${w})` : where };
      },
    },
  ],
  code: {
    area: ["sum = 0", "for each edge (a, b), wrapping around:", "  sum = sum + a.x * b.y - b.x * a.y", "area = |sum| / 2", "sum > 0: counter-clockwise; < 0: clockwise"],
    perimeter: ["total = 0", "for each edge (a, b), wrapping around:", "  total = total + sqrt((b.x-a.x)² + (b.y-a.y)²)", "return total"],
    convex: [
      "o = sign of the shoelace sum (+ ccw, - cw)",
      "for each corner b, with neighbours a and c:",
      "  t = cross(a, b, c)",
      "  if t and o have opposite signs: b is a dent",
      "if two edges cross: not simple, not convex",
      "convex if there are no dents and no crossings",
    ],
    inside: [
      "if Q lies on an edge: Q is on the boundary",
      "crossings = 0",
      "for each edge (a, b):",
      "  if (a.y > q.y) == (b.y > q.y): skip it",
      "  if the edge passes q.y left of Q: skip it",
      "  crossings = crossings + 1",
      "inside if crossings is odd",
    ],
    winding: [
      "if Q lies on an edge: Q is on the boundary",
      "w = 0",
      "for each edge (a, b), skipping ones not at q.y:",
      "  if going up and Q is left of a→b: w = w + 1",
      "  if going down and Q is right of a→b: w = w - 1",
      "inside if w != 0",
    ],
  },
  practice: [
    {
      id: "area",
      label: "Shoelace area",
      generate(rng, difficulty): VizQuestion {
        const pts = starPolygon(rng, difficulty + 2, 5, 5, 2.5, 5);
        const twice = Math.abs(shoelace2(pts));
        const area = twice / 2;
        const shown = pts.map((p) => ({ ...p, x: 10 + p.x * 8, y: 10 + p.y * 8 }));
        return {
          kind: "number",
          prompt: `What is the area of the polygon ${listing(pts)}? (A decimal like 12.5 is fine.)`,
          answer: area,
          explanation: `Shoelace: add x₁·y₂ − x₂·y₁ over the edges: ${pts.map((a, i) => `${a.x}·${next(pts, i).y} − ${next(pts, i).x}·${a.y}`).join(" + ")} = ${shoelace2(pts)}. Half its size is ${half(twice)}.`,
          frame: { ...polyFrame(shown, "Corners in order."), graph: { ...polyFrame(shown, "").graph!, badges: Object.fromEntries(pts.map((p) => [p.id, `(${p.x},${p.y})`])) } },
          data: { points: plain(pts) },
        };
      },
    },
    {
      id: "inside",
      label: "Inside or outside",
      generate(rng, difficulty): VizQuestion {
        const pts = starPolygon(rng, difficulty + 5, 50, 50, 15, 44, 1);
        let q = { x: 50, y: 50 };
        for (let k = 0; k < 200; k++) {
          q = { x: rng.int(8, 80), y: rng.int(8, 92) };
          const clear = pts.every((p) => p.y !== q.y && Math.hypot(p.x - q.x, (p.y - q.y) * 0.62) >= 11);
          if (clear && locate(pts, q).evenOdd !== "on the boundary") break;
        }
        const r = locate(pts, q);
        const frame = {
          ...polyFrame(pts, `Q${xy(q)} and its ray to the right.`, {
            more: {
              nodes: [
                { id: "Q", x: q.x, y: 100 - q.y },
                { id: "∞", x: 99, y: 100 - q.y },
              ],
              edges: [["Q", "∞"]],
              lit: [["Q", "∞"]],
            },
            roles: { pivot: ["Q"] },
          }),
        };
        const why = `The ray from Q to the right crosses ${r.crossings} edge${r.crossings === 1 ? "" : "s"}. Each crossing switches between outside and inside, and far away is outside, so ${r.crossings % 2 ? "an odd count means inside" : "an even count means outside"}.`;
        if (difficulty === 1) {
          return {
            kind: "choice",
            prompt: "Is Q inside the polygon?",
            options: ["Inside", "Outside"],
            answer: r.evenOdd === "inside" ? 0 : 1,
            explanation: why,
            frame,
            data: { points: plain(pts), q: [q.x, q.y] },
          };
        }
        return {
          kind: "number",
          prompt: "How many polygon edges does the ray from Q to the right cross?",
          answer: r.crossings,
          explanation: `${why} Q is ${r.evenOdd}.`,
          frame,
          data: { points: plain(pts), q: [q.x, q.y] },
        };
      },
    },
    {
      id: "dent",
      label: "Find the dent",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty + 4;
        let pts: Pt[] = [];
        let dent = "";
        for (let tries = 0; tries < 300 && !dent; tries++) {
          const base = starPolygon(rng, n, 50, 50, 36, 44);
          const k = rng.int(0, n - 1);
          const a = prev(base, k);
          const c = next(base, k);
          const mid = { x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 };
          const t = 0.25 + rng.next() * 0.4;
          const moved = base.map((p, i) => (i === k ? { ...p, x: Math.round(mid.x + (50 - mid.x) * t), y: Math.round(mid.y + (50 - mid.y) * t) } : p));
          const { dents, crossing } = convexity(moved);
          const apart = moved.every((p, i) => moved.every((r, j) => i === j || Math.hypot(p.x - r.x, (p.y - r.y) * 0.62) >= 11));
          if (!crossing && dents.length === 1 && dents[0] === base[k].id && apart) {
            pts = moved;
            dent = dents[0];
          }
        }
        if (!dent) {
          pts = [
            { id: "P1", x: 10, y: 10 },
            { id: "P2", x: 60, y: 10 },
            { id: "P3", x: 90, y: 45 },
            { id: "P4", x: 55, y: 40 },
            { id: "P5", x: 60, y: 85 },
            { id: "P6", x: 15, y: 70 },
          ];
          dent = "P4";
        }
        return {
          kind: "pick",
          prompt: "One corner of this polygon points inwards. Tap it.",
          answer: dent,
          explanation: `Walk the corners in order: the polygon runs counter-clockwise, so an outward corner turns left (cross product > 0). At ${dent} the path turns right (cross < 0): that corner is the dent, and it is why the polygon is not convex.`,
          frame: polyFrame(pts, "Corners in order, counter-clockwise."),
          data: { points: plain(pts) },
        };
      },
    },
  ],
});
