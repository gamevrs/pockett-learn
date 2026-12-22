import type { VizTestKit } from "../../testkit.ts";

/**
 * AVL: after random op sequences the tree is a valid BST holding exactly the keys of a Set model, every node's balance
 * is within ±1, the shape and the rotations named equal an independent recursive AVL written here, every frame's
 * badges match heights recomputed from that frame's shape, and every frame's in-order stays sorted (a rotation
 * animation that broke the order would show). Practice answers are rebuilt with the same independent AVL.
 */

interface N {
  id: string;
  key: number;
  left: N | null;
  right: N | null;
}
type S = { root: N | null; nextId: number };

const inorder = (n: N | null): number[] => (n ? [...inorder(n.left), n.key, ...inorder(n.right)] : []);
const preorder = (n: N | null): number[] => (n ? [n.key, ...preorder(n.left), ...preorder(n.right)] : []);
const h = (n: N | null): number => (n ? 1 + Math.max(h(n.left), h(n.right)) : 0);
const valid = (n: N | null, lo = -Infinity, hi = Infinity): boolean => !n || (n.key > lo && n.key < hi && valid(n.left, lo, n.key) && valid(n.right, n.key, hi));
const balanced = (n: N | null): boolean => !n || (Math.abs(h(n.left) - h(n.right)) <= 1 && balanced(n.left) && balanced(n.right));

/** An independent recursive AVL on plain nodes, recording the rotation cases in the order they happen. */
type P = { k: number; l: P; r: P } | null;
const ph = (t: P): number => (t ? 1 + Math.max(ph(t.l), ph(t.r)) : 0);
const pb = (t: NonNullable<P>) => ph(t.l) - ph(t.r);
const rr = (t: NonNullable<P>): NonNullable<P> => {
  const y = t.l!;
  return { ...y, r: { ...t, l: y.r } };
};
const rl = (t: NonNullable<P>): NonNullable<P> => {
  const y = t.r!;
  return { ...y, l: { ...t, r: y.l } };
};
function fix(t: NonNullable<P>, log: string[]): NonNullable<P> {
  const b = pb(t);
  if (b === 2) {
    if (pb(t.l!) < 0) {
      log.push(`LR at ${t.k}`);
      return rr({ ...t, l: rl(t.l!) });
    }
    log.push(`LL at ${t.k}`);
    return rr(t);
  }
  if (b === -2) {
    if (pb(t.r!) > 0) {
      log.push(`RL at ${t.k}`);
      return rl({ ...t, r: rr(t.r!) });
    }
    log.push(`RR at ${t.k}`);
    return rl(t);
  }
  return t;
}
function pins(t: P, k: number, log: string[]): P {
  if (!t) return { k, l: null, r: null };
  if (k === t.k) return t;
  return fix(k < t.k ? { ...t, l: pins(t.l, k, log) } : { ...t, r: pins(t.r, k, log) }, log);
}
function pdel(t: P, k: number, log: string[]): P {
  if (!t) return null;
  let u: NonNullable<P>;
  if (k < t.k) u = { ...t, l: pdel(t.l, k, log) };
  else if (k > t.k) u = { ...t, r: pdel(t.r, k, log) };
  else {
    if (!t.l || !t.r) return t.l ?? t.r;
    let s = t.r;
    while (s.l) s = s.l;
    u = { ...t, k: s.k, r: pdel(t.r, s.k, log) };
  }
  return fix(u, log);
}
const ppre = (t: P): number[] => (t ? [t.k, ...ppre(t.l), ...ppre(t.r)] : []);
const pbuild = (keys: number[]) => keys.reduce((t, k) => pins(t, k, []), null as P);

/** Rebuild a frame's tree (labels, parents, sides) and return its in-order labels, plus each node's height. */
function frameTree(nodes: { id: string; label: string; parent?: string; side?: "L" | "R" }[]) {
  const kids = new Map<string, { L?: string; R?: string }>();
  for (const n of nodes) if (n.parent) kids.set(n.parent, { ...(kids.get(n.parent) ?? {}), [n.side!]: n.id });
  const label = new Map(nodes.map((n) => [n.id, Number(n.label)]));
  const height = (id?: string): number => (id ? 1 + Math.max(height(kids.get(id)?.L), height(kids.get(id)?.R)) : 0);
  const order: number[] = [];
  const walk = (id?: string) => {
    if (!id) return;
    walk(kids.get(id)?.L);
    order.push(label.get(id)!);
    walk(kids.get(id)?.R);
  };
  const roots = nodes.filter((n) => !n.parent);
  if (roots.length) walk(roots[0].id);
  return { order, roots: roots.length, badge: (id: string) => `h${height(id)} ${(() => { const b = height(kids.get(id)?.L) - height(kids.get(id)?.R); return b > 0 ? `+${b}` : String(b); })()}` };
}

export default function test(t: VizTestKit) {
  for (const seed of t.seeds(140)) {
    const rng = t.rng(seed);
    const text = t.sim.input.random(rng);
    let state = t.init(text) as S;
    let model = new Set(inorder(state.root));
    let ref = pbuild(text.split(/[\s,]+/).filter(Boolean).map(Number));
    t.equal(preorder(state.root), ppre(ref), `init of ${text} has the reference AVL shape`);
    for (let step = 0; step < 30; step++) {
      const x = rng.int(0, 40);
      const op = rng.pick(["insert", "insert", "delete", "delete", "find"]);
      if ((op === "delete" || op === "find") && !state.root) continue;
      const out = t.run(state, op, { x });
      const after = out.state as S;
      const log: string[] = [];
      if (op === "insert") {
        const had = model.has(x);
        ref = pins(ref, x, log);
        model.add(x);
        t.check(out.result === (had ? "already there" : log.length ? `inserted (${log.join(", ")})` : "inserted"), `insert ${x}: result ${out.result} vs ${log}`);
        t.check(log.length <= 1, "an insert needs at most one rotation fix");
      }
      if (op === "delete") {
        const had = model.has(x);
        const node = (function f(n: N | null): N | null {
          return !n || n.key === x ? n : f(x < n.key ? n.left : n.right);
        })(state.root);
        ref = pdel(ref, x, log);
        model.delete(x);
        if (!had) t.check(out.result === "not found", `delete missing ${x}`);
        else {
          const parts: string[] = [];
          if (node!.left && node!.right) parts.push(`replaced by ${inorder(state.root).find((k) => k > x)}`);
          if (log.length) parts.push(log.join(", "));
          t.check(out.result === `deleted${parts.length ? ` (${parts.join("; ")})` : ""}`, `delete ${x}: result ${out.result} vs ${parts}`);
        }
      }
      if (op === "find") t.check(out.result === (model.has(x) ? "found" : "not found"), `find ${x}: ${out.result}`);
      const keys = inorder(after.root);
      t.check(valid(after.root), `after ${op} ${x} the tree is a valid BST`);
      t.check(balanced(after.root), `after ${op} ${x} every balance is within ±1`);
      t.equal(keys, [...model].sort((a, b) => a - b), `after ${op} ${x} the tree holds the model's keys`);
      t.equal(preorder(after.root), ppre(ref), `after ${op} ${x} the shape equals the reference AVL`);
      t.check(h(after.root) <= 1.45 * Math.log2(keys.length + 2), "height within the AVL bound");
      // every frame: in-order non-decreasing (a copied successor may appear twice), one root, badges = true heights
      for (const f of out.frames) {
        const nodes = f.tree?.nodes;
        if (!nodes) continue;
        const ft = frameTree(nodes);
        t.check(ft.order.every((v, i) => i === 0 || ft.order[i - 1] <= v), `frame in-order stays sorted during ${op} ${x}: ${ft.order}`);
        t.check(nodes.length === 0 || ft.roots === 1, "each frame draws one tree");
        for (const n of nodes) t.check(f.tree?.badges?.[n.id] === ft.badge(n.id), `badge of ${n.label} during ${op} ${x}: ${f.tree?.badges?.[n.id]} vs ${ft.badge(n.id)}`);
      }
      const last = out.frames[out.frames.length - 1];
      t.check((last.tree?.nodes?.length ?? 0) === keys.length, "the last frame draws every key");
      state = after;
      model = new Set(keys);
    }
  }
  // fixed cases: each rotation case once
  const one = (keys: string, x: number) => t.run(t.init(keys), "insert", { x }).result;
  t.check(one("30, 20", 10) === "inserted (LL at 30)", "LL");
  t.check(one("10, 20", 30) === "inserted (RR at 10)", "RR");
  t.check(one("30, 10", 20) === "inserted (LR at 30)", "LR");
  t.check(one("10, 30", 20) === "inserted (RL at 10)", "RL");
  t.equal(t.sim.snapshot!(t.init("10, 20, 30, 40, 50, 60, 70")), [40, 20, 10, 30, 60, 50, 70], "sorted inserts make a perfect tree");
  const del = t.run(t.init("20, 10, 30, 40"), "delete", { x: 10 });
  t.check(del.result === "deleted (RR at 20)", `delete that triggers RR (${del.result})`);
  const lvl = t.run(t.init("20, 10, 30, 25, 40"), "delete", { x: 10 });
  t.check(lvl.result === "deleted (RR at 20)", `a level child on delete uses the single rotation (${lvl.result})`);
  t.equal(t.sim.snapshot!(lvl.state), [30, 20, 25, 40], "single rotation shape");
  const empty = t.run(t.init("42"), "delete", { x: 42 });
  t.check((empty.state as S).root === null, "deleting the only key empties the tree");

  const firstCase = (keys: number[], x: number) => {
    const log: string[] = [];
    pins(pbuild(keys), x, log);
    return log[0]?.slice(0, 2) ?? "";
  };
  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("rotation-case", d, 40)) {
      const { keys, x } = q.data as { keys: number[]; x: number };
      const c = firstCase(keys, x);
      t.equal(q.answer, ["", "LL", "RR", "LR", "RL"].indexOf(c), `rotation-case for ${keys} + ${x}`);
      t.check(q.options![q.answer as number].startsWith(c || "No"), "the option text names the case");
    }
    for (const q of t.questions("unbalanced-node", d, 40)) {
      const { keys, x } = q.data as { keys: number[]; x: number };
      // plain BST insert, then the deepest node on the path with |balance| 2
      const ins = (tr: P): P => (!tr ? { k: x, l: null, r: null } : x < tr.k ? { ...tr, l: ins(tr.l) } : { ...tr, r: ins(tr.r) });
      const tree = ins(pbuild(keys));
      let want: number | null = null;
      for (let n = tree; n && n.k !== x; n = x < n.k ? n.l : n.r) if (Math.abs(pb(n)) === 2) want = n.k;
      const label = q.frame?.tree?.nodes?.find((n) => n.id === q.answer)?.label;
      t.check(want !== null, `unbalanced-node for ${keys} + ${x} really needs a rotation`);
      t.equal(Number(label), want, `unbalanced-node for ${keys} + ${x}`);
    }
    for (const q of t.questions("preorder-after", d, 40)) {
      const { keys } = q.data as { keys: number[] };
      t.equal(q.answer, [ppre(pbuild(keys)).join(" ")], `preorder-after for ${keys}`);
    }
  }

  const last = t.run(t.init("42"), "delete", { x: 42 });
  t.check(!last.frames.some((f) => f.note.includes("walk back up")), "deleting the only key leaves nothing to walk back up");
  const atRoot = t.run(t.init("30, 20, 40, 10"), "delete", { x: 40 });
  t.check(!atRoot.frames.some((f) => f.note.includes("keep checking upwards")), "after a fix at the root there is nothing above to check");
}
