import { pointsInput } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizPoint, type VizQuestion } from "../../types.ts";

/**
 * Convex hull of up to 16 points, by Andrew's monotone chain (sort by x, build the lower chain left to right and the
 * upper chain right to left) or, with the toggle on, by Graham scan (sort by angle around the lowest point). Both keep
 * a stack and pop its top while the last two stack points and the new point do not make a strict left turn, judged by
 * the sign of a cross product. Collinear points on an edge are left out, so the hull lists only true corners.
 *
 * Coordinates are maths-style (y grows upwards); the picture flips y so that up on screen is up in the input.
 */

type State = { points: VizPoint[] };
type Pt = VizPoint;

/** > 0: a → b → c turns left (counter-clockwise); < 0: right; 0: straight. */
export const cross = (a: Pt, b: Pt, c: Pt) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
const byXY = (a: Pt, b: Pt) => a.x - b.x || a.y - b.y;

/** Monotone chain without frames: the hull corners, counter-clockwise from the leftmost (lowest) point. */
export function monotoneHull(points: Pt[]): Pt[] {
  const s = points.slice().sort(byXY);
  if (s.length <= 1) return s;
  const half = (order: Pt[]) => {
    const chain: Pt[] = [];
    for (const p of order) {
      while (chain.length >= 2 && cross(chain[chain.length - 2], chain[chain.length - 1], p) <= 0) chain.pop();
      chain.push(p);
    }
    return chain;
  };
  const lower = half(s);
  const upper = half(s.slice().reverse());
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

const lowestPoint = (points: Pt[]) => points.reduce((m, p) => (p.y < m.y || (p.y === m.y && p.x < m.x) ? p : m));
const dist2 = (a: Pt, b: Pt) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

/** The other points in Graham's order: by angle around the pivot, counter-clockwise from the right; nearer first on a tie. */
export function grahamOrder(points: Pt[], pivot: Pt): Pt[] {
  return points.filter((p) => p !== pivot).sort((a, b) => -cross(pivot, a, b) || dist2(pivot, a) - dist2(pivot, b));
}

const nodesOf = (points: Pt[]) => points.map((p) => ({ id: p.id, x: p.x, y: 100 - p.y }));
const chainEdges = (chain: Pt[]): [string, string][] => chain.slice(1).map((p, i) => [chain[i].id, p.id]);
const ids = (pts: Pt[]) => pts.map((p) => p.id);
const xy = (p: Pt) => `(${p.x}, ${p.y})`;

interface Marks {
  chain: Pt[];
  /** Finished edges drawn as well (the lower chain while the upper one is built). */
  fixed?: [string, string][];
  test?: { a: Pt; b: Pt; p: Pt; c: number };
  popped: Set<string>;
  badges: Record<string, string>;
}

function hullFrame(points: Pt[], m: Marks, note: string, line: number, stackLabel: string, extra: { removed?: boolean } = {}): VizFrame {
  const t = m.test;
  const edges: [string, string][] = [...(m.fixed ?? []), ...chainEdges(m.chain)];
  if (t) edges.push([t.b.id, t.p.id]);
  const chainIds = ids(m.chain).filter((id) => !t || (id !== t.b.id && id !== t.p.id));
  return {
    graph: {
      nodes: nodesOf(points),
      edges,
      directed: false,
      roles: t
        ? {
            ...(extra.removed ? { removed: [t.b.id] } : { pivot: [t.b.id] }),
            compare: [t.p.id],
            sorted: chainIds,
          }
        : { sorted: chainIds },
      done: [...m.popped].filter((id) => !t || (id !== t.b.id && id !== t.p.id)),
      activeEdges: t
        ? [
            [t.a.id, t.b.id],
            [t.b.id, t.p.id],
          ]
        : [],
      badges: m.badges,
    },
    stacks: [{ label: stackLabel, kind: "stack", items: ids(m.chain) }],
    vars: t ? { a: t.a.id, b: t.b.id, p: t.p.id, cross: t.c } : { a: "–", b: "–", p: "–", cross: "–" },
    line,
    note,
  };
}

/** One stack pass shared by both methods: for each point, pop while the turn is not strictly left, then push. */
function scan(points: Pt[], order: Pt[], start: Pt[], m: Omit<Marks, "chain">, label: string, lines: { keep: number; pop: number; push: number }, frames: VizFrame[]): Pt[] {
  const chain = start.slice();
  for (const p of order) {
    let kept: string | null = null;
    let popped = false;
    while (chain.length >= 2) {
      const a = chain[chain.length - 2];
      const b = chain[chain.length - 1];
      const c = cross(a, b, p);
      const test = { a, b, p, c };
      if (c > 0) {
        frames.push(hullFrame(points, { ...m, chain: chain.slice(), test }, `${a.id} → ${b.id} → ${p.id}: cross = ${c} > 0, a left turn, so ${b.id} stays a corner.`, lines.keep, label));
        kept = b.id;
        break;
      }
      frames.push(
        hullFrame(
          points,
          { ...m, chain: chain.slice(), test },
          `${a.id} → ${b.id} → ${p.id}: cross = ${c}, ${c < 0 ? "a right turn" : "a straight line"}. ${b.id} lies inside ${a.id}–${p.id}, so pop it.`,
          lines.pop,
          label,
          { removed: true },
        ),
      );
      m.popped.add(b.id);
      chain.pop();
      popped = true;
    }
    const under = chain[chain.length - 1];
    chain.push(p);
    m.popped.delete(p.id);
    frames.push(
      hullFrame(
        points,
        { ...m, chain: chain.slice() },
        kept
          ? `Push ${p.id} on top of ${kept}.`
          : popped
            ? `Push ${p.id} on top of ${under.id}: with only ${under.id} left there, no turn was left to test.`
            : `Push ${p.id}: a turn needs three points, so nothing to test yet.`,
        lines.push,
        label,
      ),
    );
  }
  return chain;
}

function monotoneFrames(points: Pt[]): { frames: VizFrame[]; hull: Pt[] } {
  const sorted = points.slice().sort(byXY);
  const badges = Object.fromEntries(sorted.map((p, i) => [p.id, `#${i + 1}`]));
  const frames: VizFrame[] = [];
  const base = { popped: new Set<string>(), badges };
  frames.push(
    hullFrame(points, { ...base, chain: [] }, `Sort the ${points.length} point${points.length === 1 ? "" : "s"} left to right, lower first on a tie. The tags show the order.`, 1, "Lower chain"),
  );
  if (points.length <= 1) {
    frames.push(finalFrame(points, sorted, 8, "A single point is its own hull."));
    return { frames, hull: sorted };
  }
  frames.push(hullFrame(points, { ...base, chain: [] }, "Lower chain: walk left to right, keeping only left turns. It bends upwards like a bowl.", 2, "Lower chain"));
  const lower = scan(points, sorted, [], base, "Lower chain", { keep: 5, pop: 6, push: 7 }, frames);
  const fixed = chainEdges(lower);
  const up = { ...base, fixed, popped: new Set<string>() };
  frames.push(hullFrame(points, { ...up, chain: [] }, "Upper chain: walk back right to left with the same rule. It bends the other way and closes the hull.", 2, "Upper chain"));
  const upper = scan(points, sorted.slice().reverse(), [], up, "Upper chain", { keep: 5, pop: 6, push: 7 }, frames);
  const hull = [...lower.slice(0, -1), ...upper.slice(0, -1)];
  frames.push(finalFrame(points, hull, 8, "Join the two chains."));
  return { frames, hull };
}

function grahamFrames(points: Pt[]): { frames: VizFrame[]; hull: Pt[] } {
  const frames: VizFrame[] = [];
  if (points.length <= 1) {
    frames.push(finalFrame(points, points.slice(), 9, "A single point is its own hull."));
    return { frames, hull: points.slice() };
  }
  const pivot = lowestPoint(points);
  const order = grahamOrder(points, pivot);
  const badges = Object.fromEntries(order.map((p, i) => [p.id, `#${i + 1}`]));
  const m = { popped: new Set<string>(), badges: {} as Record<string, string> };
  frames.push({
    ...hullFrame(points, { ...m, chain: [] }, `${pivot.id} ${xy(pivot)} is the lowest point (leftmost on a tie), so it must be a corner: start there.`, 1, "Stack"),
    graph: {
      nodes: nodesOf(points),
      edges: [],
      directed: false,
      roles: { pivot: [pivot.id] },
    },
  });
  frames.push({
    ...hullFrame(points, { ...m, chain: [], badges }, `Sort the rest by the angle they make at ${pivot.id}, counter-clockwise from the right, nearer first on a tie. Tags show the order.`, 2, "Stack"),
    graph: {
      nodes: nodesOf(points),
      edges: order.map((p) => [pivot.id, p.id] as [string, string]),
      directed: false,
      roles: { pivot: [pivot.id] },
      badges,
    },
  });
  const chain = scan(points, order, [pivot], { ...m, badges }, "Stack", { keep: 6, pop: 7, push: 8 }, frames);
  frames.push(finalFrame(points, chain, 9, "The stack is the hull."));
  return { frames, hull: chain };
}

function finalFrame(points: Pt[], hull: Pt[], line: number, lead: string): VizFrame {
  const inside = points.filter((p) => !hull.includes(p)).map((p) => p.id);
  const edges: [string, string][] = hull.length >= 2 ? hull.map((p, i) => [p.id, hull[(i + 1) % hull.length].id] as [string, string]) : [];
  if (hull.length === 2) edges.pop();
  return {
    graph: {
      nodes: nodesOf(points),
      edges,
      directed: false,
      roles: { found: ids(hull) },
      done: inside,
      activeEdges: edges,
      badges: Object.fromEntries(hull.map((p, i) => [p.id, `#${i + 1}`])),
    },
    stacks: [{ label: "Hull", kind: "stack", items: ids(hull) }],
    vars: { corners: hull.length, inside: inside.length },
    line,
    note: `${lead} ${hull.length} corner${hull.length === 1 ? "" : "s"}, counter-clockwise: ${ids(hull).join(" ")}.${inside.length ? ` ${inside.length} point${inside.length === 1 ? " is" : "s are"} inside or on an edge.` : ""}`,
  };
}

/** Random distinct points that stay apart on screen (so practice pictures never overlap). */
function spreadPoints(rng: Rng, n: number, lo = 6, hi = 94): Pt[] {
  const pts: Pt[] = [];
  for (let tries = 0; pts.length < n && tries < 4000; tries++) {
    const x = rng.int(lo, hi);
    const y = rng.int(lo, hi);
    if (pts.some((p) => Math.hypot(p.x - x, (p.y - y) * 0.62) < 12)) continue;
    pts.push({ id: `P${pts.length + 1}`, x, y });
  }
  return pts;
}

/** Some point that is not a corner lies exactly on an edge of the hull. */
function onAnEdge(points: Pt[]): boolean {
  const hull = monotoneHull(points);
  if (hull.length < 3) return true;
  return points.some(
    (p) =>
      !hull.includes(p) &&
      hull.some((a, i) => {
        const b = hull[(i + 1) % hull.length];
        return cross(a, b, p) === 0 && Math.min(a.x, b.x) <= p.x && p.x <= Math.max(a.x, b.x) && Math.min(a.y, b.y) <= p.y && p.y <= Math.max(a.y, b.y);
      }),
  );
}

const pointsFrame = (points: Pt[], note: string, roles: Record<string, string[]> = {}): VizFrame => ({
  graph: { nodes: nodesOf(points), edges: [], directed: false, roles },
  note,
});
const plain = (pts: Pt[]) => pts.map((p) => [p.x, p.y]);

export default defineSim<State, VizPoint[]>({
  slug: "convex-hull",
  title: "Convex hull",
  category: "geometry-math",
  summary: "Wrap a rubber band around points with the monotone chain or Graham scan, one turn test at a time.",
  intro:
    "The convex hull is the smallest convex polygon holding every point: stretch a rubber band around them and let go. Both methods keep a stack of corners and test each new point with a **cross product**: positive means the path turns left, so the top corner stays; zero or negative means it is not a corner, so it is popped.\n\nThe tested corner is dark, the new point is outlined, kept corners are green and popped points grey. The monotone chain sorts by x and builds a lower and an upper chain; Graham scan sorts by angle around the lowest point. Points sitting exactly on an edge are not counted as corners.",
  kind: "algorithm",
  keywords: ["graham scan", "monotone chain", "andrew", "cross product", "orientation", "computational geometry", "gift wrapping"],
  complexity: [
    {
      label: "Time",
      value: "O(n log n)",
      note: "The sort; the scan itself is O(n) because each point is pushed once and popped at most once.",
    },
    { label: "Extra space", value: "O(n)", note: "The stack." },
    {
      label: "Turn test",
      value: "O(1)",
      note: "One cross product, exact on whole numbers.",
    },
  ],
  input: pointsInput({
    minPoints: 1,
    maxPoints: 16,
    randomPoints: [6, 12],
    default: "15 20, 40 10, 70 15, 85 40, 60 45, 45 35, 30 55, 75 80, 50 90, 20 75, 55 65",
    presets: [
      {
        label: "Scattered",
        text: "15 20, 40 10, 70 15, 85 40, 60 45, 45 35, 30 55, 75 80, 50 90, 20 75, 55 65",
      },
      {
        label: "Square with inside points",
        text: "10 10, 90 10, 90 90, 10 90, 50 50, 30 40, 65 70",
      },
      {
        label: "Points on the edges",
        text: "10 10, 50 10, 90 10, 90 50, 90 90, 50 90, 10 90, 10 50",
      },
      { label: "All on one line", text: "10 20, 30 35, 50 50, 70 65, 90 80" },
      {
        label: "Circle (all corners)",
        text: "50 10, 78 22, 90 50, 78 78, 50 90, 22 78, 10 50, 22 22",
      },
      { label: "One point", text: "50 50" },
    ],
  }),
  init: (points) => ({ points }),
  view: (s) => pointsFrame(s.points, `${s.points.length} point${s.points.length === 1 ? "" : "s"}. Run a hull method to wrap them.`),
  snapshot: (s) => ids(monotoneHull(s.points)),
  ops: [
    {
      id: "hull",
      label: "Build hull",
      params: [{ id: "graham", label: "Graham scan", kind: "toggle", default: false }],
      code: (p) => (p.graham ? "graham" : "hull"),
      run(s, p) {
        const { frames, hull } = p.graham ? grahamFrames(s.points) : monotoneFrames(s.points);
        return {
          frames,
          state: s,
          result: `${hull.length} corners: ${ids(hull).join(" ")}`,
        };
      },
    },
  ],
  code: {
    hull: [
      "sort points by x, then by y",
      "for p in points, then again in reverse:",
      "  while chain has 2 or more points:",
      "    a, b = the last two points of chain",
      "    if cross(a, b, p) > 0: stop (left turn)",
      "    pop b (right turn or straight)",
      "  push p onto chain",
      "hull = lower chain + upper chain, ends shared",
    ],
    graham: [
      "pivot = lowest point (leftmost on a tie)",
      "sort the rest by angle around pivot",
      "  (ties: nearer first)",
      "stack = [pivot]",
      "for p in sorted order:",
      "  while stack has 2+ and cross(a, b, p) <= 0:",
      "    pop b   (a, b = the top two points)",
      "  push p",
      "the stack is the hull, counter-clockwise",
    ],
  },
  practice: [
    {
      id: "hull-size",
      label: "Corners of the hull",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 6 : difficulty === 2 ? 8 : 10;
        let points = spreadPoints(rng, n);
        // no point exactly on an edge of the hull, where "corner or not" is hard to see
        for (let k = 0; k < 30 && onAnEdge(points); k++) points = spreadPoints(rng, n);
        const hull = monotoneHull(points);
        return {
          kind: "number",
          prompt: "How many of these points are corners of the convex hull?",
          answer: hull.length,
          explanation: `A point is a corner if a rubber band around all the points touches it. Here that is ${ids(hull).join(", ")}: ${hull.length} corners; the other ${points.length - hull.length} are inside.`,
          frame: pointsFrame(points, `${points.length} points.`),
          data: { points: plain(points) },
        };
      },
    },
    {
      id: "turn",
      label: "Which way it turns",
      generate(rng, difficulty): VizQuestion {
        let a: Pt, b: Pt, c: Pt;
        const pt = (id: string) => ({
          id,
          x: rng.int(0, 12),
          y: rng.int(0, 12),
        });
        for (let k = 0; ; k++) {
          a = pt("A");
          b = pt("B");
          if (difficulty === 2 && rng.chance(0.3)) {
            // on the line through A and B, beyond B
            const t = rng.int(1, 2);
            c = { id: "C", x: b.x + t * (b.x - a.x), y: b.y + t * (b.y - a.y) };
          } else c = pt("C");
          const pts = [a, b, c];
          const distinct = new Set(pts.map((p) => `${p.x} ${p.y}`)).size === 3;
          const inRange = pts.every((p) => p.x >= 0 && p.x <= 24 && p.y >= 0 && p.y <= 24);
          const apart = pts.every((p, i) => pts.every((q, j) => i === j || Math.hypot((p.x - q.x) * 3.5, (p.y - q.y) * 3.5 * 0.62) >= 11));
          // on one line but doubling back at B: neither a turn nor "straight on"
          const back = cross(a, b, c) === 0 && (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y) < 0;
          if (distinct && inRange && apart && (difficulty !== 1 || cross(a, b, c) !== 0) && (difficulty === 3 || !back)) break;
          if (k > 200) {
            [a, b, c] = [
              { id: "A", x: 1, y: 1 },
              { id: "B", x: 6, y: 2 },
              { id: "C", x: 4, y: 7 },
            ];
            break;
          }
        }
        const v = cross(a, b, c);
        const show = [a, b, c].map((p) => ({
          ...p,
          x: 8 + p.x * 3.5,
          y: 8 + p.y * 3.5,
        }));
        const frame: VizFrame = {
          graph: {
            nodes: show.map((p) => ({ id: p.id, x: p.x, y: 100 - p.y })),
            edges: [
              ["A", "B"],
              ["B", "C"],
            ],
            directed: true,
          },
          note: `A${xy(a)}, B${xy(b)}, C${xy(c)}.`,
        };
        const formula = `cross = (B.x − A.x)(C.y − A.y) − (B.y − A.y)(C.x − A.x) = (${b.x - a.x})(${c.y - a.y}) − (${b.y - a.y})(${c.x - a.x}) = ${v}`;
        if (difficulty === 3) {
          return {
            kind: "number",
            prompt: `A = ${xy(a)}, B = ${xy(b)}, C = ${xy(c)}. What is cross(A, B, C) = (B − A) × (C − A)?`,
            answer: v,
            explanation: `${formula}. ${v > 0 ? "Positive: a left turn." : v < 0 ? "Negative: a right turn." : "Zero: the points are on one line."}`,
            frame,
            data: { a: [a.x, a.y], b: [b.x, b.y], c: [c.x, c.y] },
          };
        }
        const options = ["Left (counter-clockwise)", "Right (clockwise)", "Straight on (collinear)"];
        return {
          kind: "choice",
          prompt: `Walking A = ${xy(a)} → B = ${xy(b)} → C = ${xy(c)}, which way does the path turn at B?`,
          options,
          answer: v > 0 ? 0 : v < 0 ? 1 : 2,
          explanation: `${formula}. Positive means left, negative right, zero straight.`,
          frame,
          data: { a: [a.x, a.y], b: [b.x, b.y], c: [c.x, c.y] },
        };
      },
    },
    {
      id: "graham-order",
      label: "Graham's sort order",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty + 4;
        let points = spreadPoints(rng, n);
        let pivot = lowestPoint(points);
        // no two points at the same angle from the pivot, so the order is clear by eye
        for (let k = 0; k < 50; k++) {
          const others = points.filter((p) => p !== pivot);
          if (points.length === n && others.every((p, i) => others.every((q, j) => i === j || cross(pivot, p, q) !== 0))) break;
          points = spreadPoints(rng, n);
          pivot = lowestPoint(points);
        }
        const order = ids(grahamOrder(points, pivot));
        let options = rng.shuffle(order);
        if (options.every((v, i) => v === order[i])) options = [...options.slice(1), options[0]];
        return {
          kind: "order",
          prompt: `Graham scan starts from the lowest point, **${pivot.id}**. Put the other points in the order it sorts them: by angle, counter-clockwise from straight right.`,
          options,
          answer: order,
          explanation: `Picture a ray from ${pivot.id} pointing right and sweeping counter-clockwise; it meets the points in the order ${order.join(", ")}. In code, cross(${pivot.id}, p, q) > 0 means p comes before q.`,
          frame: pointsFrame(points, `The pivot ${pivot.id} is dark.`, {
            pivot: [pivot.id],
          }),
          data: { points: plain(points) },
        };
      },
    },
    {
      id: "next-corner",
      label: "Next corner",
      generate(rng, difficulty): VizQuestion {
        let points = spreadPoints(rng, difficulty === 1 ? 6 : difficulty === 2 ? 8 : 10);
        for (let k = 0; k < 30 && monotoneHull(points).length < 4; k++) points = spreadPoints(rng, points.length);
        const hull = monotoneHull(points);
        const i = rng.int(0, hull.length - 1);
        const from = hull[i];
        const next = hull[(i + 1) % hull.length];
        return {
          kind: "pick",
          prompt: `Walk around the convex hull counter-clockwise. Which corner comes right after **${from.id}**? Tap it.`,
          answer: next.id,
          explanation: `The hull, counter-clockwise, is ${ids(hull).join(" → ")} → ${hull[0].id}. After ${from.id} comes ${next.id}: every other point lies to the left of the edge ${from.id} → ${next.id}.`,
          frame: pointsFrame(points, `${from.id} is dark.`, {
            pivot: [from.id],
          }),
          data: { points: plain(points), from: from.id },
        };
      },
    },
  ],
});
