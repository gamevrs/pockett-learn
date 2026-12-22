import type { VizTestKit } from "../../testkit.ts";

/**
 * BST: after random op sequences the tree is a valid BST holding exactly the keys a plain Set model holds, in-order is
 * sorted, deletes pick the right replacement, and traversals and practice answers match code written here.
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
const postorder = (n: N | null): number[] => (n ? [...postorder(n.left), ...postorder(n.right), n.key] : []);
const levelorder = (n: N | null): number[] => {
  const out: number[] = [];
  const q = n ? [n] : [];
  for (let i = 0; i < q.length; i++) {
    out.push(q[i].key);
    if (q[i].left) q.push(q[i].left!);
    if (q[i].right) q.push(q[i].right!);
  }
  return out;
};
const valid = (n: N | null, lo = -Infinity, hi = Infinity): boolean => !n || (n.key > lo && n.key < hi && valid(n.left, lo, n.key) && valid(n.right, n.key, hi));

/** A separate plain BST, for the practice questions. */
type P = { k: number; l: P | null; r: P | null } | null;
const ins = (t: P, k: number): P => (!t ? { k, l: null, r: null } : k < t.k ? { ...t, l: ins(t.l, k) } : k > t.k ? { ...t, r: ins(t.r, k) } : t);
const find = (t: P, k: number): P => (!t || t.k === k ? t : find(k < t.k ? t.l : t.r, k));
const pathTo = (t: P, k: number): number[] => (!t ? [] : t.k === k ? [k] : [t.k, ...pathTo(k < t.k ? t.l : t.r, k)]);
const walk = (t: P, order: string): number[] => {
  if (!t) return [];
  if (order === "inorder") return [...walk(t.l, order), t.k, ...walk(t.r, order)];
  if (order === "preorder") return [t.k, ...walk(t.l, order), ...walk(t.r, order)];
  if (order === "postorder") return [...walk(t.l, order), ...walk(t.r, order), t.k];
  const out: number[] = [];
  const q: NonNullable<P>[] = [t];
  for (let i = 0; i < q.length; i++) {
    out.push(q[i].k);
    if (q[i].l) q.push(q[i].l!);
    if (q[i].r) q.push(q[i].r!);
  }
  return out;
};

export default function test(t: VizTestKit) {
  for (const seed of t.seeds(120)) {
    const rng = t.rng(seed);
    let state = t.init(t.sim.input.random(rng)) as S;
    const model = new Set(inorder(state.root));
    for (let step = 0; step < 30; step++) {
      const x = rng.int(0, 30);
      const op = rng.pick(["insert", "insert", "delete", "find", "traverse"]);
      if ((op === "delete" || op === "find" || op === "traverse") && !state.root) continue;
      const params = op === "traverse" ? { order: rng.pick(["inorder", "preorder", "postorder", "levelorder"]) } : { x };
      const out = t.run(state, op, params);
      const after = out.state as S;
      if (op === "insert") model.add(x);
      if (op === "delete") {
        if (model.has(x)) {
          const before = inorder(state.root);
          const node = (function f(n: N | null): N | null {
            return !n || n.key === x ? n : f(x < n.key ? n.left : n.right);
          })(state.root)!;
          if (node.left && node.right) {
            const succ = before.find((k) => k > x)!;
            t.check(out.result === `deleted (replaced by ${succ})`, `delete ${x} with two children is replaced by its successor ${succ} (${out.result})`);
          } else t.check(out.result === (node.left || node.right ? "deleted (one child)" : "deleted (leaf)"), `delete ${x}: case named right (${out.result})`);
        } else t.check(out.result === "not found", `delete of missing ${x} says not found`);
        model.delete(x);
      }
      if (op === "find") t.check(out.result === (model.has(x) ? "found" : "not found"), `find ${x}: ${out.result}`);
      if (op === "traverse") {
        const fn = { inorder, preorder, postorder, levelorder }[params.order as string]!;
        t.check(out.result === fn(state.root).join(" "), `${params.order} output ${out.result}`);
      }
      const keys = inorder(after.root);
      t.check(valid(after.root), `after ${op} ${JSON.stringify(params)} the tree is a valid BST`);
      t.equal(keys, [...model].sort((a, b) => a - b), `after ${op} ${JSON.stringify(params)} in-order is sorted and holds the model's keys`);
      const last = out.frames[out.frames.length - 1];
      t.check((last.tree?.nodes?.length ?? 0) === keys.length, "the last frame draws every key");
      state = after;
    }
  }
  t.equal(t.sim.snapshot!(t.init("5, 3, 8, 4")), [5, 3, 4, 8], "snapshot is the pre-order keys");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("delete-replace", d, 40)) {
      const { keys, x } = q.data as { keys: number[]; x: number };
      const tree = keys.reduce(ins, null as P);
      const z = find(tree, x)!;
      let want: number;
      if (z.l && z.r) {
        let s = z.r;
        while (s.l) s = s.l;
        want = s.k;
      } else want = (z.l ?? z.r)!.k;
      const label = q.frame?.tree?.nodes?.find((n) => n.id === q.answer)?.label;
      t.equal(Number(label), want, `delete-replace for ${keys} deleting ${x}`);
    }
    for (const q of t.questions("traversal-output", d, 40)) {
      const { keys, order } = q.data as { keys: number[]; order: string };
      t.equal(q.answer, [walk(keys.reduce(ins, null as P), order).join(" ")], `${order} of ${keys}`);
    }
    for (const q of t.questions("find-path", d, 40)) {
      const { keys, x } = q.data as { keys: number[]; x: number };
      const tree = keys.reduce(ins, null as P);
      let path = pathTo(tree, x);
      if (!find(tree, x)) {
        // a missing key: the path is every node passed before falling off
        path = [];
        for (let n = tree; n; n = x < n.k ? n.l : n.r) path.push(n.k);
      }
      t.equal(q.answer, path.map(String), `find-path for ${x} in ${keys}`);
    }
  }

  for (const q of t.questions("delete-replace", 2, 5)) t.check(q.prompt.includes("successor"), "delete-replace names the successor rule");
  // the root has no parent to talk about
  const rootGone = t.run(t.init("10, 20, 30"), "delete", { x: 10 });
  t.check(!rootGone.frames.some((f) => f.note.includes("10's parent")), "deleting the root does not mention its parent");
  t.check(t.run(t.init("20, 10, 30, 25"), "delete", { x: 30 }).frames.some((f) => f.note.includes("30's parent")), "deleting below the root still explains the side of the parent");
}
