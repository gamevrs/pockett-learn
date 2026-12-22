import type { VizTestKit } from "../../testkit.ts";

/**
 * 2-4 tree: after random op sequences every node holds 1 to 3 sorted keys, internal nodes have keys + 1 children,
 * all leaves are at the same depth, keys respect the separators, and the keys equal a Set model. The shape and the
 * repairs named (splits, successor, transfer, fusion) equal an independent recursive 2-4 tree written here with the
 * same conventions (promote the third key; successor; left sibling first). Every frame draws a valid n-ary tree
 * whose in-order is sorted. Practice answers are recomputed with the independent tree.
 */

interface N {
  id: string;
  keys: number[];
  kids: N[];
}
type S = { root: N | null; nextId: number };

/** Independent recursive 2-4 tree on plain nodes. */
type R = { k: number[]; c: R[] };
type Split = { left: R; key: number; right: R };
function rins(n: R, x: number, log: { splits: number }): R | Split {
  if (n.k.includes(x)) return n;
  let k = n.k.slice();
  const c = n.c.slice();
  if (!c.length) k = [...k, x].sort((a, b) => a - b);
  else {
    const i = k.filter((v) => v < x).length;
    const r = rins(c[i], x, log);
    if ("key" in r) {
      k.splice(i, 0, r.key);
      c.splice(i, 1, r.left, r.right);
    } else c[i] = r;
  }
  if (k.length < 4) return { k, c };
  log.splits++;
  return { left: { k: k.slice(0, 2), c: c.slice(0, 3) }, key: k[2], right: { k: [k[3]], c: c.slice(3) } };
}
function rinsert(t: R | null, x: number, log: { splits: number }): R {
  if (!t) return { k: [x], c: [] };
  const r = rins(t, x, log);
  return "key" in r ? { k: [r.key], c: [r.left, r.right] } : r;
}
const rmin = (n: R): number => (n.c.length ? rmin(n.c[0]) : n.k[0]);
/** Fix child i of n if it has no keys; pushes "transfer" or "fusion". */
function fixChild(n: R, i: number, log: string[]) {
  const ch = n.c[i];
  if (ch.k.length) return;
  const L = n.c[i - 1];
  const Rt = n.c[i + 1];
  if (L && L.k.length >= 2) {
    log.push("transfer");
    ch.k = [n.k[i - 1]];
    n.k[i - 1] = L.k.pop()!;
    if (L.c.length) ch.c.unshift(L.c.pop()!);
  } else if (Rt && Rt.k.length >= 2) {
    log.push("transfer");
    ch.k = [n.k[i]];
    n.k[i] = Rt.k.shift()!;
    if (Rt.c.length) ch.c.push(Rt.c.shift()!);
  } else if (L) {
    log.push("fusion");
    L.k.push(n.k[i - 1]);
    L.c.push(...ch.c);
    n.k.splice(i - 1, 1);
    n.c.splice(i, 1);
  } else {
    log.push("fusion");
    ch.k = [n.k[i], ...Rt.k];
    ch.c = [...ch.c, ...Rt.c];
    n.k.splice(i, 1);
    n.c.splice(i + 1, 1);
  }
}
/** Delete x from the subtree n (mutates a copy made by the caller). */
function rdel(n: R, x: number, log: string[], info: { succ?: number }) {
  const at = n.k.indexOf(x);
  if (at >= 0 && !n.c.length) {
    n.k.splice(at, 1);
    return;
  }
  if (at >= 0) {
    const s = rmin(n.c[at + 1]);
    info.succ = s;
    n.k[at] = s;
    rdel(n.c[at + 1], s, log, info);
    fixChild(n, at + 1, log);
    return;
  }
  if (!n.c.length) return; // not in the tree
  const i = n.k.filter((v) => v < x).length;
  rdel(n.c[i], x, log, info);
  fixChild(n, i, log);
}
const rcopy = (n: R): R => ({ k: n.k.slice(), c: n.c.map(rcopy) });
function rdelete(t: R | null, x: number) {
  const log: string[] = [];
  const info: { succ?: number } = {};
  if (!t) return { t, log, info };
  const c = rcopy(t);
  rdel(c, x, log, info);
  const root = c.k.length ? c : (c.c[0] ?? null);
  return { t: root, log, info };
}
const rshape = (n: R | null): unknown => (!n ? null : n.c.length ? [n.k, n.c.map(rshape)] : n.k);
const rhas = (n: R | null, x: number): boolean => !!n && (n.k.includes(x) || n.c.some((c) => rhas(c, x)));
const rbuild = (keys: number[]) => keys.reduce((t, k) => rinsert(t, k, { splits: 0 }), null as R | null);

/** Checks the 2-4 invariants of the sim's tree; returns its keys in order. */
function check24(t: VizTestKit, root: N | null, where: string): number[] {
  if (!root) return [];
  const depths = new Set<number>();
  const out: number[] = [];
  const walk = (n: N, d: number, lo: number, hi: number) => {
    t.check(n.keys.length >= 1 && n.keys.length <= 3, `${where}: node ${n.keys} has 1 to 3 keys`);
    t.check(n.keys.every((k, i) => k > lo && k < hi && (i === 0 || n.keys[i - 1] < k)), `${where}: node ${n.keys} is sorted and within (${lo}, ${hi})`);
    if (!n.kids.length) {
      depths.add(d);
      out.push(...n.keys);
      return;
    }
    t.check(n.kids.length === n.keys.length + 1, `${where}: node ${n.keys} has keys + 1 children`);
    n.kids.forEach((c, i) => {
      walk(c, d + 1, i === 0 ? lo : n.keys[i - 1], i === n.keys.length ? hi : n.keys[i]);
      if (i < n.keys.length) out.push(n.keys[i]);
    });
  };
  walk(root, 0, -Infinity, Infinity);
  t.check(depths.size === 1, `${where}: all leaves at the same depth (${[...depths]})`);
  return out;
}

/** In-order of a frame's n-ary tree from its labels ("10 | 20"), skipping empty nodes. */
function frameInorder(nodes: { id: string; label: string; parent?: string }[]): number[] {
  const kids = new Map<string, string[]>();
  for (const n of nodes) if (n.parent) kids.set(n.parent, [...(kids.get(n.parent) ?? []), n.id]);
  const lab = new Map(nodes.map((n) => [n.id, n.label === "∅" ? [] : n.label.split(" | ").map(Number)]));
  const out: number[] = [];
  const walk = (id: string) => {
    const ks = lab.get(id)!;
    const cs = kids.get(id) ?? [];
    if (!cs.length) {
      out.push(...ks);
      return;
    }
    cs.forEach((c, i) => {
      walk(c);
      if (i < ks.length) out.push(ks[i]);
    });
    // a node caught mid-repair can have more keys than children allow; keep the rest
    for (let i = cs.length; i < ks.length; i++) out.push(ks[i]);
  };
  for (const r of nodes.filter((n) => !n.parent)) walk(r.id);
  return out;
}

export default function test(t: VizTestKit) {
  for (const seed of t.seeds(150)) {
    const rng = t.rng(seed);
    const text = t.sim.input.random(rng);
    let state = t.init(text) as S;
    let ref = rbuild(text.split(/[\s,]+/).filter(Boolean).map(Number));
    t.equal(t.sim.snapshot!(state), rshape(ref), `init of ${text} equals the reference`);
    const model = new Set(text.split(/[\s,]+/).filter(Boolean).map(Number));
    for (let step = 0; step < 40; step++) {
      const op = rng.pick(["insert", "insert", "delete", "delete", "find"]);
      // deletes mostly hit stored keys, so transfers and fusions (and cascades) happen often
      const x = op === "delete" && model.size && rng.chance(0.75) ? rng.pick([...model]) : rng.int(0, 40);
      if ((op === "delete" || op === "find") && !state.root) continue;
      const out = t.run(state, op, { x }, true);
      if (out.error) {
        t.check(op === "insert" && model.size >= 20 && !model.has(x), `only a full tree refuses (${out.error})`);
        continue;
      }
      if (op === "insert") {
        const had = model.has(x);
        const log = { splits: 0 };
        ref = rinsert(ref, x, log);
        t.check(out.result === (had ? "already there" : `inserted (${log.splits} split${log.splits === 1 ? "" : "s"})`), `insert ${x}: ${out.result} vs ${log.splits} splits`);
        model.add(x);
      }
      if (op === "delete") {
        const had = rhas(ref, x);
        const r = rdelete(ref, x);
        if (had) {
          const parts = [...(r.info.succ !== undefined ? [`successor ${r.info.succ}`] : []), r.log.length ? r.log.join(", ") : "no underflow"];
          t.check(out.result === `deleted (${parts.join("; ")})`, `delete ${x}: ${out.result} vs ${parts}`);
          ref = r.t;
        } else t.check(out.result === "not found", `delete missing ${x}`);
        model.delete(x);
      }
      if (op === "find") t.check(out.result === (model.has(x) ? "found" : "not found"), `find ${x}: ${out.result}`);
      const after = out.state as S;
      const keys = check24(t, after.root, `after ${op} ${x}`);
      t.equal(keys, [...model].sort((a, b) => a - b), `after ${op} ${x} the keys match the model`);
      t.equal(t.sim.snapshot!(after), rshape(ref), `after ${op} ${x} the shape equals the reference`);
      for (const f of out.frames) {
        const order = frameInorder(f.tree!.nodes!);
        t.check(order.every((v, i) => i === 0 || order[i - 1] < v), `frame in-order stays sorted during ${op} ${x}: ${order}`);
        t.check(f.tree!.nodes!.filter((n) => !n.parent).length <= 1, "one tree per frame");
      }
      t.equal(frameInorder(out.frames[out.frames.length - 1].tree!.nodes!), keys, "the last frame draws the final tree");
      state = after;
    }
  }
  // fixed cases
  const res = (keys: string, op: string, x: number) => t.run(t.init(keys), op, { x }).result;
  t.equal(t.sim.snapshot!(t.init("10, 20, 30, 40")), [[30], [[10, 20], [40]]], "a 4-key overflow promotes its third key");
  t.check(res("20, 40, 60", "insert", 50) === "inserted (1 split)", "a full root splits");
  t.equal(t.sim.snapshot!(t.init("10, 20, 30, 40, 50, 60, 70, 80")), [[30, 60], [[10, 20], [40, 50], [70, 80]]], "sorted inserts");
  t.check(res("10, 20, 30, 40, 5", "delete", 40) === "deleted (transfer)", `transfer from the left (${res("10, 20, 30, 40, 5", "delete", 40)})`);
  const tr = t.run(t.init("10, 20, 30, 40"), "delete", { x: 40 });
  t.check(tr.result === "deleted (transfer)", `transfer (${tr.result})`);
  t.equal(t.sim.snapshot!(tr.state), [[20], [[10], [30]]], "transfer shape");
  const fu = t.run(tr.state, "delete", { x: 30 });
  t.check(fu.result === "deleted (fusion)", `fusion (${fu.result})`);
  t.equal(t.sim.snapshot!(fu.state), [10, 20], "fusion, then the empty root drops away");
  const sf = t.run(tr.state, "delete", { x: 20 });
  t.check(sf.result === "deleted (successor 30; fusion)", `internal key uses the successor (${sf.result})`);
  t.equal(t.sim.snapshot!(sf.state), [10, 30], "successor then fusion");
  t.check(res("10, 20, 30, 40", "delete", 30) === "deleted (successor 40; transfer)", "successor then transfer");
  let st = t.init("10, 20, 30, 40, 50, 60, 70, 80");
  for (const k of [10, 40]) st = t.run(st, "delete", { x: k }).state;
  const rt = t.run(st, "delete", { x: 50 });
  t.check(rt.result === "deleted (transfer)", `transfer from the right when the left sibling has one key (${rt.result})`);
  t.equal(t.sim.snapshot!(rt.state), [[30, 70], [[20], [60], [80]]], "right transfer shape");
  const gone = t.run(t.init("42"), "delete", { x: 42 });
  t.check((gone.state as S).root === null, "deleting the only key empties the tree");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("insert-leaf", d, 40)) {
      const { keys, x } = q.data as { keys: number[]; x: number };
      let n = rbuild(keys)!;
      while (n.c.length) n = n.c[n.k.filter((v) => v < x).length];
      t.equal(q.frame?.tree?.nodes?.find((m) => m.id === q.answer)?.label, n.k.join(" | "), `insert-leaf ${keys} + ${x}`);
    }
    for (const q of t.questions("split-count", d, 40)) {
      const { keys, x } = q.data as { keys: number[]; x: number };
      const log = { splits: 0 };
      rinsert(rbuild(keys), x, log);
      t.equal(q.answer, log.splits, `split-count ${keys} + ${x}`);
    }
    for (const q of t.questions("delete-fix", d, 40)) {
      const { keys, x } = q.data as { keys: number[]; x: number };
      const first = rdelete(rbuild(keys), x).log[0];
      t.equal(q.answer, first === "transfer" ? 1 : first === "fusion" ? 2 : 0, `delete-fix ${keys} - ${x}`);
    }
  }

  for (const q of t.questions("delete-fix", 3, 40)) {
    const { x } = q.data as { x: number };
    const nodes = q.frame!.tree!.nodes!;
    const inner = nodes.some((n) => String(n.label).split(" | ").includes(String(x)) && nodes.some((m) => m.parent === n.id));
    t.equal(q.prompt.includes("successor"), inner, `delete-fix states the successor rule for an internal key (${x})`);
  }
}
