import type { VizFrame } from "../../types.ts";
import type { VizTestKit } from "../../testkit.ts";

/**
 * Recursion trees, for every allowed argument of every function:
 *  - plain: the tree has exactly the calls of a separate recursion, in call order with the right parents; every badge
 *    is the call's value; the dashed calls are exactly the repeats; nodes are only ever added and badges never change;
 *    the call stack's top is the running call.
 *  - memo: calls, hits and calls saved equal a separate memoised count (saved = plain calls - memo calls); the DAG has
 *    one node per different subproblem; its layout keeps nodes apart and arrows clear of the nodes they pass.
 *  - values: checked against closed forms (Fibonacci by iteration, n!, C(n, k) by the product formula, x^e, and the
 *    merge-sort recurrence bottom-up).
 *  - master theorem: every a, b, d against a separate classification by logarithms.
 * Then every practice answer is recomputed here.
 */

type Def = { label: string; base: number | null; kids: number[][]; combine: (v: number[]) => number };

function def(fn: string, a: number[]): Def {
  switch (fn) {
    case "fib": {
      const [n] = a;
      return { label: `F(${n})`, base: n <= 1 ? n : null, kids: [[n - 1], [n - 2]], combine: (v) => v[0] + v[1] };
    }
    case "factorial": {
      const [n] = a;
      return { label: `${n}!`, base: n <= 1 ? 1 : null, kids: [[n - 1]], combine: (v) => n * v[0] };
    }
    case "binomial": {
      const [n, k] = a;
      return { label: `C(${n},${k})`, base: k === 0 || k === n ? 1 : null, kids: [[n - 1, k - 1], [n - 1, k]], combine: (v) => v[0] + v[1] };
    }
    case "power": {
      const [x, e] = a;
      return { label: `${x}^${e}`, base: e === 0 ? 1 : null, kids: [[x, e >> 1]], combine: (v) => (e & 1 ? v[0] * v[0] * x : v[0] * v[0]) };
    }
    default: {
      const [n] = a;
      return { label: `T(${n})`, base: n === 1 ? 1 : null, kids: [[n - (n >> 1)], [n >> 1]], combine: (v) => v[0] + v[1] + n };
    }
  }
}

/** The plain call tree in pre-order: label, parent index (-1 for the root) and value. */
function preorder(fn: string, args: number[]) {
  const out: { label: string; parent: number; value: number }[] = [];
  const walk = (a: number[], parent: number): number => {
    const d = def(fn, a);
    const me = out.push({ label: d.label, parent, value: 0 }) - 1;
    out[me].value = d.base ?? d.combine(d.kids.map((k) => walk(k, me)));
    return out[me].value;
  };
  walk(args, -1);
  return out;
}

/** Memoised: calls (hits included), hits, distinct labels. */
function memoCount(fn: string, args: number[]) {
  const memo = new Map<string, number>();
  let calls = 0;
  let hits = 0;
  const walk = (a: number[]): number => {
    calls++;
    const d = def(fn, a);
    if (memo.has(d.label)) {
      hits++;
      return memo.get(d.label)!;
    }
    const v = d.base ?? d.combine(d.kids.map(walk));
    memo.set(d.label, v);
    return v;
  };
  const value = walk(args);
  return { value, calls, hits, distinct: [...memo.keys()] };
}

function closedForm(fn: string, args: number[]): number {
  if (fn === "fib") {
    let [p, q] = [0, 1];
    for (let i = 0; i < args[0]; i++) [p, q] = [q, p + q];
    return p;
  }
  if (fn === "factorial") return Array.from({ length: args[0] }, (_, i) => i + 1).reduce((s, x) => s * x, 1);
  if (fn === "binomial") {
    const [n, k] = args;
    let c = 1;
    for (let i = 1; i <= k; i++) c = (c * (n - k + i)) / i;
    return c;
  }
  if (fn === "power") return args[0] ** args[1];
  const T = [0, 1];
  for (let n = 2; n <= args[0]; n++) T[n] = T[Math.ceil(n / 2)] + T[Math.floor(n / 2)] + n;
  return T[args[0]];
}

/** Master theorem by logarithms, written separately from the sim's integer comparison. */
function master(a: number, b: number, d: number): string {
  const crit = Math.log(a) / Math.log(b);
  const p = (e: number) => (e === 0 ? "1" : e === 1 ? "n" : `n^${e}`);
  if (Math.abs(crit - d) < 1e-9) return d === 0 ? "Θ(log n)" : `Θ(${p(d)} log n)`;
  if (crit < d) return `Θ(${p(d)})`;
  const r = Math.round(crit);
  return Math.abs(crit - r) < 1e-9 ? `Θ(${p(r)})` : `Θ(n^${crit.toFixed(2)})`;
}

const CASES: { fn: string; params: Record<string, number>; args: number[] }[] = [
  ...Array.from({ length: 8 }, (_, n) => ({ fn: "fib", params: { n }, args: [n] })),
  ...Array.from({ length: 9 }, (_, n) => ({ fn: "factorial", params: { n }, args: [n] })),
  ...Array.from({ length: 7 }, (_, n) => Array.from({ length: n + 1 }, (_, k) => ({ fn: "binomial", params: { n, k }, args: [n, k] }))).flat(),
  ...[2, 3].flatMap((x) => Array.from({ length: 17 }, (_, e) => ({ fn: "power", params: { x, e }, args: [x, e] }))),
  ...Array.from({ length: 16 }, (_, i) => ({ fn: "merge-sort", params: { n: i + 1 }, args: [i + 1] })),
];

const halfWidth = (label: string) => (label.length > 3 ? (label.length * 0.62 * 2.8 + 2.6) / 2 : 4.4);

function segDist(px: number, py: number, x1: number, y1: number, x2: number, y2: number) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy || 1;
  const s = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len2));
  return Math.hypot(px - (x1 + s * dx), py - (y1 + s * dy));
}

export default function test(t: VizTestKit) {
  const state = t.init("");
  for (const c of CASES) {
    const name = `${c.fn} ${JSON.stringify(c.params)}`;
    const tree = preorder(c.fn, c.args);
    const root = tree[0];
    t.equal(root.value, closedForm(c.fn, c.args), `${name}: value`);

    // plain call tree
    const plain = t.run(state, c.fn, { ...c.params, memo: false });
    t.equal(plain.result, `${root.label} = ${root.value}, ${tree.length} calls`, `${name}: plain result`);
    const last = plain.frames[plain.frames.length - 1].tree!;
    t.equal(last.nodes!.map((n) => [n.id, n.label, n.parent ?? null]), tree.map((n, i) => [`c${i + 1}`, n.label, n.parent < 0 ? null : `c${n.parent + 1}`]), `${name}: the tree is the call tree in call order`);
    t.equal(last.badges, Object.fromEntries(tree.map((n, i) => [`c${i + 1}`, String(n.value)])), `${name}: every badge is the call's value`);
    const seen = new Set<string>();
    const repeats = tree.flatMap((n, i) => {
      const again = seen.has(n.label);
      seen.add(n.label);
      return again ? [`c${i + 1}`] : [];
    });
    t.equal(last.roles?.removed ?? [], repeats, `${name}: dashed calls are exactly the repeats`);
    let prevNodes: unknown[] = [];
    let prevBadges: Record<string, string> = {};
    for (const f of plain.frames) {
      const nodes = f.tree?.nodes ?? [];
      t.equal(nodes.slice(0, prevNodes.length), prevNodes, `${name}: nodes are only added`);
      t.check(nodes.length - prevNodes.length <= 1, `${name}: at most one call per frame`);
      const badges = f.tree?.badges ?? {};
      t.check(Object.entries(prevBadges).every(([k, v]) => badges[k] === v), `${name}: a badge never changes`);
      const active = f.tree?.active?.[0];
      const items = f.stacks?.[0].items ?? [];
      if (active) t.equal(items[items.length - 1], nodes.find((n) => n.id === active)?.label, `${name}: the stack's top is the running call`);
      prevNodes = nodes;
      prevBadges = badges;
    }
    t.equal(plain.frames.filter((f) => f.line === 3).length, tree.filter((n, i) => !tree.some((m) => m.parent === i)).length, `${name}: one base-case frame per leaf`);

    // memo DAG
    const m = memoCount(c.fn, c.args);
    const memo = t.run(state, c.fn, { ...c.params, memo: true });
    t.equal(memo.result, `${root.label} = ${m.value}, ${m.calls} calls, ${tree.length - m.calls} saved`, `${name}: memo result`);
    const end = memo.frames[memo.frames.length - 1];
    t.equal(end.vars, { calls: m.calls, "memo hits": m.hits, "calls saved": tree.length - m.calls }, `${name}: final counters`);
    t.check(m.hits === 0 || !end.note?.includes("No subproblem repeats"), `${name}: with memo hits, the summary doesn't deny repeats (${end.note})`);
    t.equal(m.distinct.length, new Set(tree.map((n) => n.label)).size, `${name}: memo work = different subproblems`);
    const g = end.graph!;
    t.equal(g.nodes!.map((n) => n.id).sort(), [...m.distinct].sort(), `${name}: one DAG node per subproblem`);
    t.equal(g.badges, Object.fromEntries(tree.map((n) => [n.label, String(n.value)])), `${name}: memo badges`);
    t.equal(memo.frames.filter((f) => (f.graph?.roles?.found ?? []).length > 0).length, m.hits, `${name}: one frame per memo hit`);
    // counters never go down, and saved only grows on hits
    let prev = { calls: 0, hits: 0, saved: 0 };
    for (const f of memo.frames) {
      const v = f.vars as Record<string, number>;
      const now = { calls: v.calls, hits: v["memo hits"], saved: v["calls saved"] };
      t.check(now.calls >= prev.calls && now.hits >= prev.hits && now.saved >= prev.saved && (now.saved === prev.saved || now.hits === prev.hits + 1), `${name}: counters grow, saved only on a hit`);
      prev = now;
    }
    // layout: inside the box, nodes apart, arrows clear of the nodes they pass
    const R = 4.6;
    const P = g.nodes!.map((n) => ({ id: n.id, x: n.x, y: n.y * 0.62, hw: halfWidth(n.id) }));
    for (const p of P) t.check(p.x - p.hw >= 0 && p.x + p.hw <= 100 && p.y - R >= 0 && p.y + R + 3 <= 62, `${name}: ${p.id} fits in the picture`);
    for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
      const [p, q] = [P[i], P[j]];
      t.check(Math.abs(p.x - q.x) >= p.hw + q.hw + 1 || Math.abs(p.y - q.y) >= 2 * R + 1, `${name}: ${p.id} and ${q.id} don't overlap`);
    }
    for (const [a, b] of g.edges!) {
      const pa = P.find((p) => p.id === a)!;
      const pb = P.find((p) => p.id === b)!;
      for (const v of P) {
        if (v.id === a || v.id === b) continue;
        const near = Math.min(...[-1, 0, 1].map((s) => segDist(v.x + s * (v.hw - R), v.y, pa.x, pa.y, pb.x, pb.y)));
        t.check(near > R + 0.5, `${name}: arrow ${a}→${b} passes clear of ${v.id} (${near.toFixed(1)})`);
      }
    }
  }
  t.check(t.run(state, "binomial", { n: 3, k: 5 }, true).error !== undefined, "C(3, 5) is refused");

  for (let a = 1; a <= 8; a++) for (let b = 2; b <= 4; b++) for (let d = 0; d <= 3; d++) {
    t.equal(t.run(state, "master", { a, b, d }).result, master(a, b, d), `master theorem a=${a} b=${b} d=${d}`);
  }
  t.equal(t.run(state, "master", { a: 2, b: 2, d: 1 }).result, "Θ(n log n)", "merge sort");
  t.equal(t.run(state, "master", { a: 1, b: 2, d: 0 }).result, "Θ(log n)", "binary search");
  t.equal(t.run(state, "master", { a: 3, b: 2, d: 1 }).result, "Θ(n^1.58)", "Karatsuba");
  t.equal(t.run(state, "master", { a: 4, b: 2, d: 1 }).result, "Θ(n^2)", "exact log");

  for (const dl of [1, 2, 3] as const) {
    for (const q of t.questions("calls", dl, 40)) {
      const { fn, args } = q.data as { fn: string; args: number[] };
      t.equal(q.answer, preorder(fn, args).length, `calls question ${fn} ${args}`);
    }
    for (const q of t.questions("memo-calls", dl, 40)) {
      const { fn, args } = q.data as { fn: string; args: number[] };
      t.equal(q.answer, memoCount(fn, args).calls, `memo-calls question ${fn} ${args}`);
      t.check(memoCount(fn, args).hits > 0, "memo-calls questions have repeats");
    }
    for (const q of t.questions("first-repeat", dl, 40)) {
      const { fn, args } = q.data as { fn: string; args: number[] };
      const tree = preorder(fn, args);
      const first = tree.findIndex((n, i) => tree.slice(0, i).some((m) => m.label === n.label));
      t.equal(q.answer, `c${first + 1}`, `first-repeat question ${fn} ${args}`);
      t.equal((q.frame as VizFrame).tree!.nodes!.find((n) => n.id === q.answer)?.label, tree[first].label, "the picked node shows the repeated subproblem");
    }
    for (const q of t.questions("master", dl, 40)) {
      const { a, b, d } = q.data as { a: number; b: number; d: number };
      t.equal(q.options![q.answer as number], master(a, b, d), `master question a=${a} b=${b} d=${d}`);
    }
  }
}
