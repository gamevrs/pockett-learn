import type { TreeNode } from "../../../../learn/widgets/iv/model.ts";
import { noInput } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizOp, type VizQuestion } from "../../types.ts";

/**
 * Recursion trees for a fixed menu of functions (no user code): Fibonacci, factorial, binomial C(n, k), fast power and
 * the merge-sort cost recurrence T(n) = T(⌈n/2⌉) + T(⌊n/2⌋) + n.
 *
 * Without a memo the run draws the call tree as it grows: one node per call (ids c1, c2, ... in call order), its
 * return value as a badge, and every call to a subproblem that was already worked out dashed, because a memo would
 * have skipped it. With the memo on, each subproblem is one node of a DAG (the graph view): a repeated call becomes a
 * memo hit that returns at once, and a running counter shows the calls it saves.
 *
 * Calls saved: in the plain tree, every memo hit stands for a whole subtree of the same subproblem, so
 * plain calls = memo calls + sum over hits of (that subproblem's plain tree size - 1). The counter adds those up.
 *
 * A separate op applies the master theorem to T(n) = a T(n / b) + n^d.
 */

type State = null;
type FnId = "fib" | "factorial" | "binomial" | "power" | "merge-sort";
type Args = number[];

interface Spec {
  key(args: Args): string;
  base(args: Args): number | null;
  kids(args: Args): Args[];
  combine(args: Args, vals: number[]): number;
  /** "F(4) = F(3) + F(2) = 2 + 1 = 3" */
  explain(args: Args, vals: number[], v: number): string;
  /** Lines of the plain listing: the first recursive call, the base return, the combine. */
  plain: { call: number; base: number; combine: (args: Args) => number };
  /** Lines of the memo listing. */
  memo: { hit: number; base: number; call: number; store: number };
}

const SPECS: Record<FnId, Spec> = {
  fib: {
    key: ([n]) => `F(${n})`,
    base: ([n]) => (n < 2 ? n : null),
    kids: ([n]) => [[n - 1], [n - 2]],
    combine: (_, [a, b]) => a + b,
    explain: ([n], [a, b], v) => `F(${n}) = F(${n - 1}) + F(${n - 2}) = ${a} + ${b} = ${v}`,
    plain: { call: 4, base: 3, combine: () => 6 },
    memo: { hit: 2, base: 3, call: 4, store: 5 },
  },
  factorial: {
    key: ([n]) => `${n}!`,
    base: ([n]) => (n <= 1 ? 1 : null),
    kids: ([n]) => [[n - 1]],
    combine: ([n], [r]) => n * r,
    explain: ([n], [r], v) => `${n}! = ${n} × ${n - 1}! = ${n} × ${r} = ${v}`,
    plain: { call: 4, base: 3, combine: () => 5 },
    memo: { hit: 2, base: 3, call: 4, store: 5 },
  },
  binomial: {
    key: ([n, k]) => `C(${n},${k})`,
    base: ([n, k]) => (k === 0 || k === n ? 1 : null),
    kids: ([n, k]) => [
      [n - 1, k - 1],
      [n - 1, k],
    ],
    combine: (_, [a, b]) => a + b,
    explain: ([n, k], [a, b], v) => `C(${n},${k}) = C(${n - 1},${k - 1}) + C(${n - 1},${k}) = ${a} + ${b} = ${v}`,
    plain: { call: 4, base: 3, combine: () => 6 },
    memo: { hit: 2, base: 3, call: 4, store: 5 },
  },
  power: {
    key: ([x, e]) => `${x}^${e}`,
    base: ([, e]) => (e === 0 ? 1 : null),
    kids: ([x, e]) => [[x, Math.floor(e / 2)]],
    combine: ([x, e], [h]) => h * h * (e % 2 ? x : 1),
    explain: ([x, e], [h], v) => (e % 2 ? `${x}^${e} = ${x}^${Math.floor(e / 2)} squared, times ${x} = ${h} × ${h} × ${x} = ${v}` : `${x}^${e} = ${x}^${e / 2} squared = ${h} × ${h} = ${v}`),
    plain: { call: 4, base: 3, combine: ([, e]) => (e % 2 ? 6 : 5) },
    memo: { hit: 2, base: 3, call: 4, store: 6 },
  },
  "merge-sort": {
    key: ([n]) => `T(${n})`,
    base: ([n]) => (n === 1 ? 1 : null),
    kids: ([n]) => [[Math.ceil(n / 2)], [Math.floor(n / 2)]],
    combine: ([n], [a, b]) => a + b + n,
    explain: ([n], [a, b], v) => `T(${n}) = T(${Math.ceil(n / 2)}) + T(${Math.floor(n / 2)}) + ${n} = ${a} + ${b} + ${n} = ${v}`,
    plain: { call: 4, base: 3, combine: () => 6 },
    memo: { hit: 2, base: 3, call: 4, store: 5 },
  },
};

const CODE: Record<string, string[]> = {
  fib: ["fib(n):", "  if n < 2:", "    return n", "  a = fib(n - 1)", "  b = fib(n - 2)", "  return a + b"],
  "fib-memo": ["fib(n):", "  if n in memo: return memo[n]", "  if n < 2: result = n", "  else: result = fib(n - 1) + fib(n - 2)", "  memo[n] = result", "  return result"],
  factorial: ["fact(n):", "  if n <= 1:", "    return 1", "  r = fact(n - 1)", "  return n * r"],
  "factorial-memo": ["fact(n):", "  if n in memo: return memo[n]", "  if n <= 1: result = 1", "  else: result = n * fact(n - 1)", "  memo[n] = result", "  return result"],
  binomial: ["C(n, k):", "  if k == 0 or k == n:", "    return 1", "  a = C(n - 1, k - 1)   (the last item is in)", "  b = C(n - 1, k)   (the last item is out)", "  return a + b"],
  "binomial-memo": ["C(n, k):", "  if (n, k) in memo: return memo[(n, k)]", "  if k == 0 or k == n: result = 1", "  else: result = C(n - 1, k - 1) + C(n - 1, k)", "  memo[(n, k)] = result", "  return result"],
  power: ["pow(x, e):", "  if e == 0:", "    return 1", "  h = pow(x, e // 2)", "  if e is even: return h * h", "  else: return h * h * x"],
  "power-memo": ["pow(x, e):", "  if e in memo: return memo[e]", "  if e == 0: result = 1", "  else: h = pow(x, e // 2); result = h * h", "    if e is odd: result = result * x", "  memo[e] = result", "  return result"],
  "merge-sort": ["T(n):   (the work to merge sort n items)", "  if n == 1:", "    return 1", "  a = T(ceil(n / 2))", "  b = T(floor(n / 2))", "  return a + b + n   (n to merge the halves)"],
  "merge-sort-memo": ["T(n):", "  if n in memo: return memo[n]", "  if n == 1: result = 1", "  else: result = T(ceil(n / 2)) + T(floor(n / 2)) + n", "  memo[n] = result", "  return result"],
  master: [
    "T(n) = a · T(n / b) + n^d",
    "level i: a^i pieces, each of size n / b^i",
    "  so level i does n^d · (a / b^d)^i work",
    "if a < b^d: levels shrink, the top wins: Θ(n^d)",
    "if a == b^d: every level equal: Θ(n^d log n)",
    "if a > b^d: levels grow, leaves win: Θ(n^(log_b a))",
  ],
};

// ── plain helpers, no frames ──

/** The full call tree in call order (pre-order): key, parent index, value. */
export function callTree(fn: FnId, args: Args): { key: string; parent: number; value: number }[] {
  const spec = SPECS[fn];
  const out: { key: string; parent: number; value: number }[] = [];
  const go = (a: Args, parent: number): number => {
    const me = out.length;
    out.push({ key: spec.key(a), parent, value: 0 });
    const b = spec.base(a);
    const v = b !== null ? b : spec.combine(a, spec.kids(a).map((k) => go(k, me)));
    out[me].value = v;
    return v;
  };
  go(args, -1);
  return out;
}

/** With a memo: calls made (hits included), hits, the distinct subproblems in discovery order and the DAG's edges. */
export function memoRun(fn: FnId, args: Args): { value: number; calls: number; hits: number; order: string[]; edges: [string, string][]; kids: Map<string, string[]> } {
  const spec = SPECS[fn];
  const memo = new Map<string, number>();
  const order: string[] = [];
  const edges: [string, string][] = [];
  const kids = new Map<string, string[]>();
  let calls = 0;
  let hits = 0;
  const go = (a: Args, parent: string | null): number => {
    calls++;
    const key = spec.key(a);
    if (parent && !edges.some(([p, c]) => p === parent && c === key)) {
      edges.push([parent, key]);
      kids.set(parent, [...(kids.get(parent) ?? []), key]);
    }
    const hit = memo.get(key);
    if (hit !== undefined) {
      hits++;
      return hit;
    }
    order.push(key);
    const b = spec.base(a);
    const v = b !== null ? b : spec.combine(a, spec.kids(a).map((k) => go(k, key)));
    memo.set(key, v);
    return v;
  };
  const value = go(args, null);
  return { value, calls, hits, order, edges, kids };
}

/** Plain-tree size of every subproblem reachable from `args` (how many calls it makes without a memo). */
function treeSizes(fn: FnId, args: Args): Map<string, number> {
  const spec = SPECS[fn];
  const sizes = new Map<string, number>();
  const go = (a: Args): number => {
    const key = spec.key(a);
    const known = sizes.get(key);
    if (known !== undefined) return known;
    const s = spec.base(a) !== null ? 1 : 1 + spec.kids(a).reduce((t, k) => t + go(k), 0);
    sizes.set(key, s);
    return s;
  };
  go(args);
  return sizes;
}

/**
 * Positions for the memo DAG: columns by longest path from the root (so every arrow points right), nodes in a column
 * in discovery order. A lone node sits in the middle unless some arrow skips a column, in which case lone nodes
 * alternate high and low so a skipping arrow never runs through the node it jumps over.
 */
export function layoutDag(order: string[], edges: [string, string][], kids: Map<string, string[]>): Map<string, { x: number; y: number }> {
  const post: string[] = [];
  const seen = new Set<string>();
  const dfs = (v: string) => {
    seen.add(v);
    for (const c of kids.get(v) ?? []) if (!seen.has(c)) dfs(c);
    post.push(v);
  };
  if (order.length) dfs(order[0]);
  const level = new Map<string, number>(order.map((k) => [k, 0]));
  for (const v of post.reverse()) for (const c of kids.get(v) ?? []) level.set(c, Math.max(level.get(c)!, level.get(v)! + 1));
  const depth = Math.max(0, ...level.values()) + 1;
  const skips = edges.some(([p, c]) => level.get(c)! - level.get(p)! > 1);
  const pos = new Map<string, { x: number; y: number }>();
  for (let l = 0; l < depth; l++) {
    const col = order.filter((k) => level.get(k) === l);
    const x = depth === 1 ? 50 : Math.round(8 + (l * 84) / (depth - 1));
    col.forEach((k, i) => pos.set(k, { x, y: col.length === 1 ? (skips ? (l % 2 ? 70 : 30) : 50) : Math.round(20 + (i * 60) / (col.length - 1)) }));
  }
  return pos;
}

// ── frames ──

type CallLabel = string;

function plainFrames(fn: FnId, args: Args): { frames: VizFrame[]; value: number; calls: number; distinct: number } {
  const spec = SPECS[fn];
  const nodes: TreeNode[] = [];
  const badges: Record<string, string> = {};
  const repeats: string[] = [];
  const returned: string[] = [];
  const called = new Set<string>();
  const stack: { id: string; label: CallLabel }[] = [];
  const frames: VizFrame[] = [];
  let calls = 0;
  const snap = (note: string, line: number | undefined, current: string | null): VizFrame => ({
    tree: {
      nodes: nodes.slice(),
      active: current ? [current] : [],
      roles: { removed: repeats.filter((id) => id !== current), sorted: returned.filter((id) => id !== current && !repeats.includes(id)) },
      badges: { ...badges },
    },
    stacks: [{ label: "Call stack", kind: "stack", items: stack.map((s) => s.label) }],
    vars: { calls, repeated: repeats.length, different: called.size },
    ...(line !== undefined ? { line } : {}),
    note,
  });
  const go = (a: Args, parent: string | null): number => {
    calls++;
    const id = `c${calls}`;
    const key = spec.key(a);
    const again = called.has(key);
    called.add(key);
    if (again) repeats.push(id);
    nodes.push({ id, label: key, ...(parent ? { parent } : {}) });
    stack.push({ id, label: key });
    const b = spec.base(a);
    let v: number;
    if (b !== null) {
      v = b;
      badges[id] = String(v);
      frames.push(snap(`${key} is a base case: return ${v}${again ? ", again" : ""}.`, spec.plain.base, id));
    } else {
      const ks = spec.kids(a);
      const first = spec.key(ks[0]);
      frames.push(
        snap(
          again
            ? `${key} again: it was worked out before, but without a memo the whole subtree runs again. It calls ${first}.`
            : `${calls === 1 ? "Start: " : ""}${key} is not a base case, so it calls ${first}${ks.length > 1 ? ` first, then ${spec.key(ks[1])}` : ""}.`,
          spec.plain.call,
          id,
        ),
      );
      const vals = ks.map((k) => go(k, id));
      v = spec.combine(a, vals);
      badges[id] = String(v);
      const up = stack.length > 1 ? stack[stack.length - 2].label : null;
      frames.push(snap(`${spec.explain(a, vals, v)}. Return it${up ? ` to ${up}` : ""}.`, spec.plain.combine(a), id));
    }
    returned.push(id);
    stack.pop();
    return v;
  };
  const value = go(args, null);
  const rootKey = spec.key(args);
  frames.push(
    snap(
      repeats.length
        ? `${rootKey} = ${value} after ${calls} calls, but only ${called.size} different subproblems. The ${repeats.length} dashed calls redo earlier work: a memo would skip them.`
        : `${rootKey} = ${value} after ${calls} call${calls === 1 ? "" : "s"}. No call repeats another, so a memo would not help here.`,
      undefined,
      null,
    ),
  );
  return { frames, value, calls, distinct: called.size };
}

function memoFrames(fn: FnId, args: Args): { frames: VizFrame[]; value: number; calls: number; saved: number } {
  const spec = SPECS[fn];
  const plan = memoRun(fn, args);
  const pos = layoutDag(plan.order, plan.edges, plan.kids);
  const sizes = treeSizes(fn, args);
  const memo = new Map<string, number>();
  const shown: string[] = [];
  const edges: [string, string][] = [];
  const stack: string[] = [];
  const frames: VizFrame[] = [];
  let calls = 0;
  let hits = 0;
  let saved = 0;
  const snap = (note: string, line: number | undefined, current: string | null, extra: { hit?: string; edge?: [string, string] } = {}): VizFrame => ({
    graph: {
      nodes: shown.map((k) => ({ id: k, ...pos.get(k)! })),
      edges: edges.slice(),
      directed: true,
      active: current ? [current] : [],
      activeEdges: extra.edge ? [extra.edge] : [],
      roles: { found: extra.hit ? [extra.hit] : [], sorted: [...memo.keys()].filter((k) => k !== current && k !== extra.hit) },
      badges: Object.fromEntries([...memo].map(([k, v]) => [k, String(v)])),
    },
    stacks: [{ label: "Call stack", kind: "stack", items: stack.slice() }],
    vars: { calls, "memo hits": hits, "calls saved": saved },
    ...(line !== undefined ? { line } : {}),
    note,
  });
  const go = (a: Args, parent: string | null): number => {
    calls++;
    const key = spec.key(a);
    const edge: [string, string] | undefined = parent ? [parent, key] : undefined;
    if (edge && !edges.some(([p, c]) => p === edge[0] && c === edge[1])) edges.push(edge);
    const hit = memo.get(key);
    if (hit !== undefined) {
      hits++;
      const s = sizes.get(key)! - 1;
      saved += s;
      frames.push(snap(`${key} is already in the memo (${hit}): return it at once${s ? `, skipping the ${s} call${s === 1 ? "" : "s"} below it` : ""}.`, spec.memo.hit, parent, { hit: key, edge }));
      return hit;
    }
    shown.push(key);
    stack.push(key);
    const b = spec.base(a);
    let v: number;
    if (b !== null) {
      v = b;
      memo.set(key, v);
      frames.push(snap(`${key} is not in the memo yet. It is a base case: store ${v}.`, spec.memo.base, key, { edge }));
    } else {
      const ks = spec.kids(a);
      frames.push(snap(`${calls === 1 ? "Start: " : ""}${key} is not in the memo yet, so work it out: it calls ${spec.key(ks[0])}${ks.length > 1 ? ` and ${spec.key(ks[1])}` : ""}.`, spec.memo.call, key, { edge }));
      const vals = ks.map((k) => go(k, key));
      v = spec.combine(a, vals);
      memo.set(key, v);
      frames.push(snap(`${spec.explain(a, vals, v)}. Store it in the memo.`, spec.memo.store, key));
    }
    stack.pop();
    return v;
  };
  const value = go(args, null);
  const rootKey = spec.key(args);
  const plainCalls = sizes.get(rootKey)!;
  frames.push(
    snap(
      saved
        ? `${rootKey} = ${value} with ${calls} calls instead of ${plainCalls}: the memo saved ${saved}. Each of the ${plan.order.length} subproblems was worked out once.`
        : hits
          ? `${rootKey} = ${value}. Only base cases repeat, and looking one up takes a call just like working it out, so the memo saves no calls: ${calls} either way.`
          : `${rootKey} = ${value}. No subproblem repeats, so the memo saves nothing: ${calls} call${calls === 1 ? "" : "s"} either way.`,
      undefined,
      null,
    ),
  );
  return { frames, value, calls, saved };
}

// ── master theorem ──

const poly = (d: number) => (d === 0 ? "1" : d === 1 ? "n" : `n^${d}`);

/** log_b a as a whole number when a is an exact power of b, else null. */
function exactLog(a: number, b: number): number | null {
  for (let k = 0, p = 1; p <= a; k++, p *= b) if (p === a) return k;
  return null;
}

/** Θ(n^(log_b a)), the leaves' share, written as simply as possible. */
function leafText(a: number, b: number): string {
  const k = exactLog(a, b);
  return k !== null ? `Θ(${poly(k)})` : `Θ(n^${(Math.log(a) / Math.log(b)).toFixed(2)})`;
}

export function masterResult(a: number, b: number, d: number): { case: 1 | 2 | 3; text: string } {
  const bd = b ** d;
  if (a < bd) return { case: 1, text: `Θ(${poly(d)})` };
  if (a === bd) return { case: 2, text: d === 0 ? "Θ(log n)" : `Θ(${poly(d)} log n)` };
  return { case: 3, text: leafText(a, b) };
}

function masterFrames(a: number, b: number, d: number): { frames: VizFrame[]; result: string } {
  const bd = b ** d;
  const r = a / bd;
  const res = masterResult(a, b, d);
  const levels = Array.from({ length: 5 }, (_, i) => Math.round(r ** i * 100) / 100);
  const ratio = Number.isInteger(r) ? String(r) : `${a}/${bd}${r < 10 ? ` ≈ ${r.toFixed(2)}` : ""}`;
  const vars = { a, b, d, "b^d": bd };
  const frames: VizFrame[] = [];
  frames.push({
    vars,
    line: 1,
    note: `T(n) = ${a === 1 ? "" : a}T(n/${b}) + ${poly(d)}: ${a} subproblem${a === 1 ? "" : "s"} of size n/${b}, plus ${d === 0 ? "constant" : poly(d)} work to split and combine.`,
  });
  frames.push({ vars, line: 2, note: `Each level has ${a} times as many pieces as the one above, each ${b} times smaller, so it costs ${bd} times less per piece.` });
  frames.push({
    array: levels,
    bars: true,
    roles: res.case === 1 ? { found: [0] } : res.case === 3 ? { found: [4] } : { found: [0, 1, 2, 3, 4] },
    vars: { ...vars, ratio },
    line: 3,
    note: `Work per level, relative to the top: each level is the one above times a / b^d = ${ratio}. Levels 0 to 4 shown.`,
  });
  const why =
    res.case === 1
      ? `${a} < ${bd}: the work shrinks level by level, so the top level's ${poly(d)} dominates. T(n) = ${res.text}.`
      : res.case === 2
        ? `${a} = ${bd}: every level does the same ${poly(d)} work, and there are about log n levels. T(n) = ${res.text}.`
        : `${a} > ${bd}: the work grows towards the leaves, and there are n^(log_${b} ${a}) of them. T(n) = ${res.text}.`;
  frames.push({ array: levels, roles: res.case === 1 ? { found: [0] } : res.case === 3 ? { found: [4] } : { found: [0, 1, 2, 3, 4] }, vars: { ...vars, result: res.text }, line: 3 + res.case, note: why });
  return { frames, result: res.text };
}

// ── ops ──

const memoParam = { id: "memo", label: "Memo", kind: "toggle" as const, default: false };

function recursionOp(fn: FnId, label: string, params: VizOp<State>["params"], argsOf: (p: Record<string, unknown>) => Args, check?: (args: Args) => string | null): VizOp<State> {
  return {
    id: fn,
    label,
    params: [...(params ?? []), memoParam],
    code: (p) => (p.memo ? `${fn}-memo` : fn),
    run(s, p) {
      const args = argsOf(p);
      const error = check?.(args);
      if (error) return { frames: [], state: s, error };
      const key = SPECS[fn].key(args);
      if (p.memo) {
        const { frames, value, calls, saved } = memoFrames(fn, args);
        return { frames, state: s, result: `${key} = ${value}, ${calls} calls, ${saved} saved` };
      }
      const { frames, value, calls } = plainFrames(fn, args);
      return { frames, state: s, result: `${key} = ${value}, ${calls} calls` };
    },
  };
}

/** The picture before anything runs: the whole plain call tree of fib(5), with values and repeats marked. */
function view(): VizFrame {
  const tree = callTree("fib", [5]);
  const seen = new Set<string>();
  const repeats: string[] = [];
  tree.forEach((n, i) => {
    if (seen.has(n.key)) repeats.push(`c${i + 1}`);
    seen.add(n.key);
  });
  return {
    tree: {
      nodes: tree.map((n, i) => ({ id: `c${i + 1}`, label: n.key, ...(n.parent >= 0 ? { parent: `c${n.parent + 1}` } : {}) })),
      roles: { removed: repeats },
      badges: Object.fromEntries(tree.map((n, i) => [`c${i + 1}`, String(n.value)])),
    },
    note: `fib(5) makes ${tree.length} calls for ${seen.size} different subproblems; the dashed ones repeat work. Pick a function and press its button.`,
  };
}

function treeFrameOf(fn: FnId, args: Args, note: string): VizFrame {
  const tree = callTree(fn, args);
  return { tree: { nodes: tree.map((n, i) => ({ id: `c${i + 1}`, label: n.key, ...(n.parent >= 0 ? { parent: `c${n.parent + 1}` } : {}) })) }, note };
}

/** A practice case: a function and its arguments, by difficulty, with at least one repeated call when `repeats`. */
function pickCase(rng: Rng, difficulty: 1 | 2 | 3, repeats: boolean): { fn: FnId; args: Args } {
  for (let t = 0; t < 40; t++) {
    let c: { fn: FnId; args: Args };
    if (difficulty === 1) c = { fn: "fib", args: [rng.int(3, 5)] };
    else if (difficulty === 2 && rng.chance(0.5)) c = { fn: "fib", args: [rng.int(5, 6)] };
    else if (difficulty === 2) {
      const n = rng.int(4, 5);
      c = { fn: "binomial", args: [n, rng.int(1, n - 1)] };
    } else c = rng.chance(0.5) ? { fn: "merge-sort", args: [rng.int(5, 13)] } : { fn: "binomial", args: [6, rng.int(2, 4)] };
    const m = memoRun(c.fn, c.args);
    if (!repeats || m.hits > 0) return c;
  }
  return { fn: "fib", args: [5] };
}

const callName = (fn: FnId, args: Args) => (fn === "fib" ? `fib(${args[0]})` : fn === "binomial" ? `C(${args[0]}, ${args[1]})` : fn === "merge-sort" ? `T(${args[0]}) (the merge-sort recurrence)` : SPECS[fn].key(args));

/** What the call-counting questions assume, since the count depends on where the recursion stops. */
const BASE_CASES: Record<FnId, string> = {
  fib: "The base cases are fib(0) and fib(1).",
  factorial: "The base cases are 0! and 1!.",
  binomial: "C(n, k) calls C(n − 1, k − 1) and C(n − 1, k); the base cases are k = 0 and k = n.",
  power: "The base case is exponent 0.",
  "merge-sort": "T(n) calls T(⌈n/2⌉) and T(⌊n/2⌋); the base case is T(1).",
};

const NAMED: { a: number; b: number; d: number; name: string }[] = [
  { a: 1, b: 2, d: 0, name: "binary search" },
  { a: 2, b: 2, d: 1, name: "merge sort" },
  { a: 3, b: 2, d: 1, name: "Karatsuba multiplication" },
  { a: 7, b: 2, d: 2, name: "Strassen's matrix multiplication" },
  { a: 2, b: 2, d: 0, name: "a tree traversal that halves" },
  { a: 1, b: 2, d: 1, name: "quickselect with perfect pivots" },
  { a: 4, b: 2, d: 1, name: "schoolbook divide-and-conquer multiplication" },
  { a: 8, b: 2, d: 2, name: "blockwise matrix multiplication" },
];

export default defineSim<State, null>({
  slug: "recursion-tree",
  title: "Recursion trees and memoization",
  category: "dp-recursion",
  summary: "Watch the call tree of a recursive function grow, then add a memo and count the calls it saves.",
  intro:
    "Each node is one call, labelled with its arguments; its badge is the value it returns. The filled node is running now, green nodes have returned and the call stack shows who is waiting. A **dashed** node repeats a subproblem that was already worked out: that is wasted work.\n\nTurn on **Memo** and each subproblem becomes one node of a graph instead: a repeated call is a memo hit (filled green) that returns at once, and the counter adds up the calls it saved. The **Master theorem** button works out the growth of T(n) = a·T(n/b) + n^d.",
  kind: "algorithm",
  keywords: ["recursion", "call tree", "memoization", "memo", "top-down dynamic programming", "fibonacci", "master theorem", "recurrence", "divide and conquer"],
  complexity: [
    { label: "fib without memo", value: "O(φⁿ) ≈ O(1.62ⁿ)", note: "Adding 1 to n makes about 1.62 times as many calls." },
    { label: "fib with memo", value: "O(n)", note: "n + 1 subproblems, each worked out once." },
    { label: "C(n, k) with memo", value: "O(n · k)", note: "Each (n, k) pair is worked out at most once; repeats are single look-ups." },
    { label: "Fast power", value: "O(log e)", note: "One call per halving; nothing repeats, so a memo can't help." },
    { label: "Merge sort", value: "Θ(n log n)", note: "a = 2, b = 2, d = 1: every level does n work." },
  ],
  input: noInput(),
  init: () => null,
  view,
  ops: [
    recursionOp("fib", "Fibonacci", [{ id: "n", label: "n", kind: "number", min: 0, max: 7, default: 5 }], (p) => [p.n as number]),
    recursionOp("factorial", "Factorial", [{ id: "n", label: "n", kind: "number", min: 0, max: 8, default: 5 }], (p) => [p.n as number]),
    recursionOp(
      "binomial",
      "C(n, k)",
      [
        { id: "n", label: "n", kind: "number", min: 0, max: 6, default: 5 },
        { id: "k", label: "k", kind: "number", min: 0, max: 6, default: 2 },
      ],
      (p) => [p.n as number, p.k as number],
      ([n, k]) => (k > n ? `k must be at most n (${k} > ${n}): there is no way to choose ${k} of ${n}.` : null),
    ),
    recursionOp(
      "power",
      "Fast power",
      [
        { id: "x", label: "Base x", kind: "number", min: 2, max: 3, default: 2 },
        { id: "e", label: "Exponent e", kind: "number", min: 0, max: 16, default: 13 },
      ],
      (p) => [p.x as number, p.e as number],
    ),
    recursionOp("merge-sort", "Merge sort T(n)", [{ id: "n", label: "n", kind: "number", min: 1, max: 16, default: 8 }], (p) => [p.n as number]),
    {
      id: "master",
      label: "Master theorem",
      params: [
        { id: "a", label: "a (subproblems)", kind: "number", min: 1, max: 8, default: 2 },
        { id: "b", label: "b (size shrinks by)", kind: "number", min: 2, max: 4, default: 2 },
        { id: "d", label: "d (work n^d)", kind: "number", min: 0, max: 3, default: 1 },
      ],
      run(s, p) {
        const { frames, result } = masterFrames(p.a as number, p.b as number, p.d as number);
        return { frames, state: s, result };
      },
    },
  ],
  code: CODE,
  practice: [
    {
      id: "calls",
      label: "Calls without a memo",
      generate(rng, difficulty): VizQuestion {
        const { fn, args } = pickCase(rng, difficulty, false);
        const tree = callTree(fn, args);
        const top = tree.filter((n) => n.parent === 0).map((n) => n.key);
        const sizes = treeSizes(fn, args);
        return {
          kind: "number",
          prompt: `Without a memo, how many calls does **${callName(fn, args)}** make in total, counting the first call? ${BASE_CASES[fn]}`,
          answer: tree.length,
          explanation: `A call counts itself plus every call below it. ${SPECS[fn].key(args)} calls ${top.join(" and ")}, which make ${top.map((k) => sizes.get(k)).join(" and ")} calls, so 1 + ${top.map((k) => sizes.get(k)).join(" + ")} = ${tree.length}.`,
          data: { fn, args },
        };
      },
    },
    {
      id: "memo-calls",
      label: "Calls with a memo",
      generate(rng, difficulty): VizQuestion {
        const { fn, args } = pickCase(rng, difficulty, true);
        const m = memoRun(fn, args);
        const plain = callTree(fn, args).length;
        return {
          kind: "number",
          prompt: `With a memo, how many calls does **${callName(fn, args)}** make? Count every call, including the ones the memo answers at once. ${BASE_CASES[fn]}`,
          answer: m.calls,
          explanation: `Each of the ${m.order.length} different subproblems is worked out once, and every repeated call is a memo hit (${m.hits} of them): ${m.order.length} + ${m.hits} = ${m.calls}, instead of ${plain} without the memo.`,
          data: { fn, args },
        };
      },
    },
    {
      id: "first-repeat",
      label: "First repeated call",
      generate(rng, difficulty): VizQuestion {
        const { fn, args } = pickCase(rng, difficulty, true);
        const tree = callTree(fn, args);
        const seen = new Set<string>();
        let first = 0;
        for (let i = 0; i < tree.length; i++) {
          if (seen.has(tree[i].key)) {
            first = i;
            break;
          }
          seen.add(tree[i].key);
        }
        const key = tree[first].key;
        const parent = tree[tree[first].parent].key;
        return {
          kind: "pick",
          prompt: `This is the call tree of ${callName(fn, args)}, calls made left to right and top down. Which call is the **first** one to redo a subproblem already worked out? Tap it.`,
          answer: `c${first + 1}`,
          explanation: `The calls run depth first, leftmost child first. ${key} was first worked out further left; the next time it is called, from ${parent}, is the first repeat, and a memo would answer it at once.`,
          frame: treeFrameOf(fn, args, `The call tree of ${callName(fn, args)}.`),
          data: { fn, args },
        };
      },
    },
    {
      id: "master",
      label: "Master theorem",
      generate(rng, difficulty): VizQuestion {
        const named = difficulty === 1 ? rng.pick(NAMED) : null;
        const a = named ? named.a : rng.int(1, 8);
        const b = named ? named.b : rng.int(2, difficulty === 2 ? 3 : 4);
        const d = named ? named.d : rng.int(0, difficulty === 2 ? 2 : 3);
        const res = masterResult(a, b, d);
        const pool = [res.text, `Θ(${poly(d)})`, d === 0 ? "Θ(log n)" : `Θ(${poly(d)} log n)`, leafText(a, b), `Θ(${poly(d + 1)})`, "Θ(n log n)", "Θ(n)", "Θ(n^2)", "Θ(2^n)"];
        const options = rng.shuffle([...new Set(pool)].slice(0, 4));
        const bd = b ** d;
        return {
          kind: "choice",
          prompt: `T(n) = ${a === 1 ? "" : a}T(n/${b}) + ${poly(d)}${named ? ` (${named.name})` : ""}. What does T(n) grow like?`,
          options,
          answer: options.indexOf(res.text),
          explanation: `Compare a = ${a} with b^d = ${b}^${d} = ${bd}. ${res.case === 1 ? `${a} < ${bd}: the top level dominates` : res.case === 2 ? `${a} = ${bd}: all levels do equal work, times log n levels` : `${a} > ${bd}: the leaves dominate, n^(log_${b} ${a})`}. So ${res.text}.`,
          data: { a, b, d },
        };
      },
    },
  ],
});
