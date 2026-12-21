import type { VizTestKit } from "../../testkit.ts";

/**
 * Splay tree: after random op sequences the tree is a valid BST with the Set model's keys; the accessed node is at
 * the root (the key itself after find or insert, the last node reached after a failed find, the left part's largest
 * key after a delete); the shape and the step names equal an independent bottom-up splay written here with parent
 * pointers; and every frame's in-order (both parts, left first, during a delete) stays sorted.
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
const valid = (n: N | null, lo = -Infinity, hi = Infinity): boolean => !n || (n.key > lo && n.key < hi && valid(n.left, lo, n.key) && valid(n.right, n.key, hi));

/** Independent splay tree with parent pointers. */
type Q = { k: number; l: Q | null; r: Q | null; p: Q | null };
class Ref {
  root: Q | null = null;
  rotate(x: Q) {
    const p = x.p!;
    const g = p.p;
    if (p.l === x) {
      p.l = x.r;
      if (x.r) x.r.p = p;
      x.r = p;
    } else {
      p.r = x.l;
      if (x.l) x.l.p = p;
      x.l = p;
    }
    p.p = x;
    x.p = g;
    if (!g) this.root = x;
    else if (g.l === p) g.l = x;
    else g.r = x;
  }
  splay(x: Q): string[] {
    const steps: string[] = [];
    while (x.p) {
      const p = x.p;
      const g = p.p;
      if (!g) {
        steps.push("zig");
        this.rotate(x);
      } else if ((g.l === p) === (p.l === x)) {
        steps.push("zig-zig");
        this.rotate(p);
        this.rotate(x);
      } else {
        steps.push("zig-zag");
        this.rotate(x);
        this.rotate(x);
      }
    }
    return steps;
  }
  /** The node with k, or the last node on the search path. */
  search(k: number): { node: Q | null; hit: boolean } {
    let n = this.root;
    let last: Q | null = null;
    while (n) {
      last = n;
      if (n.k === k) return { node: n, hit: true };
      n = k < n.k ? n.l : n.r;
    }
    return { node: last, hit: false };
  }
  find(k: number): string {
    const { node, hit } = this.search(k);
    const steps = this.splay(node!);
    const t = steps.length ? steps.join(", ") : "no steps";
    return hit ? `found (${t})` : `not found, splayed ${node!.k} (${t})`;
  }
  insert(k: number): string {
    const { node, hit } = this.search(k);
    if (hit) {
      const steps = this.splay(node!);
      return `already there (${steps.join(", ") || "no steps"})`;
    }
    const leaf: Q = { k, l: null, r: null, p: node };
    if (!node) this.root = leaf;
    else if (k < node.k) node.l = leaf;
    else node.r = leaf;
    const steps = this.splay(leaf);
    return `inserted (${steps.join(", ") || "no steps"})`;
  }
  delete(k: number): string {
    const { node, hit } = this.search(k);
    const steps = this.splay(node!);
    const t = steps.join(", ") || "no steps";
    if (!hit) return `not found, splayed ${node!.k} (${t})`;
    const L = this.root!.l;
    const R = this.root!.r;
    if (!L) {
      this.root = R;
      if (R) R.p = null;
      return `deleted (${t}; no left part)`;
    }
    L.p = null;
    this.root = L;
    let m = L;
    while (m.r) m = m.r;
    const join = this.splay(m);
    m.r = R;
    if (R) R.p = m;
    return `deleted (${t}; join ${join.join(", ") || "no steps"})`;
  }
  pre(): number[] {
    const out: number[] = [];
    const w = (n: Q | null) => {
      if (!n) return;
      out.push(n.k);
      w(n.l);
      w(n.r);
    };
    w(this.root);
    return out;
  }
}

/** In-order of every tree a frame draws (roots in drawing order). */
function frameInorder(nodes: { id: string; label: string; parent?: string; side?: "L" | "R" }[]): number[] {
  const kids = new Map<string, { L?: string; R?: string }>();
  for (const n of nodes) if (n.parent) kids.set(n.parent, { ...(kids.get(n.parent) ?? {}), [n.side!]: n.id });
  const label = new Map(nodes.map((n) => [n.id, Number(n.label)]));
  const out: number[] = [];
  const walk = (id?: string) => {
    if (!id) return;
    walk(kids.get(id)?.L);
    out.push(label.get(id)!);
    walk(kids.get(id)?.R);
  };
  for (const r of nodes.filter((n) => !n.parent)) walk(r.id);
  return out;
}

export default function test(t: VizTestKit) {
  for (const seed of t.seeds(140)) {
    const rng = t.rng(seed);
    const text = t.sim.input.random(rng);
    let state = t.init(text) as S;
    const ref = new Ref();
    for (const k of text.split(/[\s,]+/).filter(Boolean).map(Number)) ref.insert(k);
    t.equal(preorder(state.root), ref.pre(), `init of ${text} equals the reference splay inserts`);
    const model = new Set(inorder(state.root));
    for (let step = 0; step < 30; step++) {
      const x = rng.int(0, 40);
      const op = rng.pick(["insert", "find", "find", "delete"]);
      if ((op === "find" || op === "delete") && !state.root) continue;
      const before = state.root;
      const out = t.run(state, op, { x });
      const after = out.state as S;
      const want = op === "insert" ? ref.insert(x) : op === "find" ? ref.find(x) : ref.delete(x);
      t.check(out.result === want, `${op} ${x}: result "${out.result}" vs reference "${want}"`);
      if (op === "insert") model.add(x);
      if (op === "delete") model.delete(x);
      const keys = inorder(after.root);
      t.check(valid(after.root), `after ${op} ${x} the tree is a valid BST`);
      t.equal(keys, [...model].sort((a, b) => a - b), `after ${op} ${x} the keys match the model`);
      t.equal(preorder(after.root), ref.pre(), `after ${op} ${x} the shape equals the reference`);
      // the accessed node is at the root
      const old = inorder(before);
      if (op === "insert" || (op === "find" && old.includes(x))) t.check(after.root?.key === x, `${op} ${x} leaves ${x} at the root`);
      if (op === "find" && !old.includes(x)) {
        let last: N | null = null;
        for (let n = before; n; n = x < n.key ? n.left : n.right) last = n;
        t.check(after.root?.key === last!.key, `failed find ${x} splays the last node reached, ${last!.key}`);
      }
      if (op === "delete" && old.includes(x)) {
        const smaller = old.filter((k) => k < x);
        const larger = old.filter((k) => k > x);
        const top = smaller.length ? smaller[smaller.length - 1] : larger.length ? undefined : null;
        if (top !== undefined) t.check((after.root?.key ?? null) === top, `delete ${x}: the predecessor ${top} is the new root`);
        else t.check(after.root?.key !== undefined && larger.includes(after.root.key), `delete ${x} with nothing smaller: the right part's root is the root`);
      }
      for (const f of out.frames) {
        const nodes = f.tree?.nodes;
        if (!nodes) continue;
        const order = frameInorder(nodes);
        t.check(order.every((v, i) => i === 0 || order[i - 1] < v), `frame in-order stays sorted during ${op} ${x}: ${order}`);
      }
      t.equal(frameInorder(out.frames[out.frames.length - 1].tree?.nodes ?? []), keys, "the last frame draws the final tree");
      state = after;
    }
  }
  // fixed cases: one of each step
  const res = (keys: string, op: string, x: number) => t.run(t.init(keys), op, { x }).result;
  // inserts 30, 20, 10 leave 10 at the root with 20 then 30 down its right side
  t.check(res("30, 20, 10", "find", 30) === "found (zig-zig)", `zig-zig (${res("30, 20, 10", "find", 30)})`);
  t.check(res("30, 20, 10", "find", 20) === "found (zig-zag)" || res("30, 20, 10", "find", 20) === "found (zig)", "a depth-1 or bend find");
  t.check(res("10, 20", "find", 10) === "found (zig)", `zig (${res("10, 20", "find", 10)})`);
  t.check(res("42", "find", 42) === "found (no steps)", "the root needs no steps");
  t.check(res("42", "delete", 42) === "deleted (no steps; no left part)", "deleting the only key");

  // independent BST builder for practice data (any BST is a valid splay tree)
  type P = { k: number; l: P; r: P } | null;
  const ins = (tr: P, k: number): P => (!tr ? { k, l: null, r: null } : k < tr.k ? { ...tr, l: ins(tr.l, k) } : { ...tr, r: ins(tr.r, k) });
  const refFrom = (keys: number[]) => {
    const r = new Ref();
    const conv = (n: P, parent: Q | null): Q | null => {
      if (!n) return null;
      const q: Q = { k: n.k, l: null, r: null, p: parent };
      q.l = conv(n.l, q);
      q.r = conv(n.r, q);
      return q;
    };
    r.root = conv(keys.reduce(ins, null as P), null);
    return r;
  };
  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("first-step", d, 40)) {
      const { keys, x } = q.data as { keys: number[]; x: number };
      const r = refFrom(keys);
      const first = r.splay(r.search(x).node!)[0];
      t.equal(q.options![q.answer as number], first, `first-step for ${keys} find ${x}`);
    }
    for (const q of t.questions("missing-root", d, 40)) {
      const { keys, x } = q.data as { keys: number[]; x: number };
      t.check(!keys.includes(x), "missing-root asks about a missing key");
      const r = refFrom(keys);
      r.find(x);
      const label = q.frame?.tree?.nodes?.find((n) => n.id === q.answer)?.label;
      t.equal(Number(label), r.root!.k, `missing-root for ${keys} find ${x}`);
    }
    for (const q of t.questions("preorder-after", d, 40)) {
      const { keys, x } = q.data as { keys: number[]; x: number };
      const r = refFrom(keys);
      r.find(x);
      t.equal(q.answer, [r.pre().join(" ")], `preorder-after for ${keys} find ${x}`);
    }
  }
}
