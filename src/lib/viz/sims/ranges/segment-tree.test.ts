import type { VizTestKit } from "../../testkit.ts";

/**
 * Segment tree: after random sequences of queries, point sets, lazy range adds and rebuilds, the true array matches a
 * plain array model, every query equals a brute-force fold, and every node equals the fold over its range once the
 * pending tags of its ancestors are applied (so the lazy tree is never wrong, only behind). The nodes a query uses
 * and the tags a range add leaves equal the "inside, parent not inside" nodes found by enumeration.
 */

type Mode = "sum" | "min" | "max";
type State = { values: number[]; mode: Mode; val: number[]; tag: number[] };

/** Every node as { k, l, r, parent }, by a breadth-first walk (independent of the sim's recursion). */
function allNodes(n: number) {
  const out: { k: number; l: number; r: number; parent: number }[] = [];
  const queue: [number, number, number, number][] = [[1, 0, n - 1, 0]];
  while (queue.length) {
    const [k, l, r, parent] = queue.shift()!;
    out.push({ k, l, r, parent });
    if (l < r) {
      const m = (l + r) >> 1;
      queue.push([2 * k, l, m, k], [2 * k + 1, m + 1, r, k]);
    }
  }
  return out;
}
const fold = (mode: Mode, xs: number[]) => (mode === "sum" ? xs.reduce((a, b) => a + b, 0) : mode === "min" ? Math.min(...xs) : Math.max(...xs));
/** Nodes inside [l, r] whose parent is not inside. */
function cover(n: number, l: number, r: number) {
  const nodes = allNodes(n);
  const inside = (x: { l: number; r: number }) => l <= x.l && x.r <= r;
  const byK = new Map(nodes.map((x) => [x.k, x]));
  return nodes.filter((x) => inside(x) && !(x.parent && inside(byK.get(x.parent)!)));
}

/** Partly inside [l, r], so an add or query looks at both children. */
const overlapsPartly = (x: { l: number; r: number }, l: number, r: number) => x.l <= r && l <= x.r && !(l <= x.l && x.r <= r);

function consistent(t: VizTestKit, s: State, model: number[], where: string) {
  const nodes = allNodes(model.length);
  const byK = new Map(nodes.map((x) => [x.k, x]));
  for (const x of nodes) {
    let pending = 0;
    for (let p = x.parent; p; p = byK.get(p)!.parent) pending += s.tag[p];
    const value = s.val[x.k] + (s.mode === "sum" ? pending * (x.r - x.l + 1) : pending);
    t.check(value === fold(s.mode, model.slice(x.l, x.r + 1)), `${where}: node ${x.l}-${x.r} is ${value} after pending tags, should be ${fold(s.mode, model.slice(x.l, x.r + 1))}`);
    if (x.l === x.r) t.check(s.tag[x.k] === 0, `${where}: leaf ${x.l} holds no tag`);
  }
}

export default function test(t: VizTestKit) {
  for (const seed of t.seeds(140)) {
    const rng = t.rng(seed);
    const text = t.sim.input.random(rng);
    let state = t.init(text) as State;
    const model = state.values.slice();
    let mode: Mode = "sum";
    const n = model.length;
    consistent(t, state, model, `init ${text}`);
    for (let step = 0; step < 35; step++) {
      const kind = rng.pick(["query", "query", "update", "add", "add", "build"]);
      const l = rng.int(0, n - 1);
      const r = rng.int(l, n - 1);
      const where = `${text} step ${step} ${kind}`;
      if (kind === "query") {
        const out = t.run(state, "query", { l: String(l), r: String(r) });
        t.equal(out.result, `${mode} [${l}, ${r}] = ${fold(mode, model.slice(l, r + 1))}`, `${where}: query [${l}, ${r}]`);
        const used = (out.frames.at(-1)!.tree?.roles?.found ?? []).map((id) => Number(id.slice(1))).sort((a, b) => a - b);
        t.equal(used, cover(n, l, r).map((x) => x.k).sort((a, b) => a - b), `${where}: nodes used by query [${l}, ${r}]`);
        state = out.state as State;
      } else if (kind === "update") {
        const v = rng.int(0, 99);
        const out = t.run(state, "update", { i: String(l), v });
        model[l] = v;
        const before = state;
        state = out.state as State;
        // the last note names exactly the off-path nodes that changed (they took a pushed tag)
        const offPath = allNodes(n).filter((x) => (l < x.l || x.r < l) && before.val[x.k] !== state.val[x.k]);
        const said = /Off the path, only nodes? (.+) changed/.exec(out.frames.at(-1)!.note ?? "")?.[1].split(", ") ?? [];
        t.equal(said.sort(), offPath.map((x) => (x.l === x.r ? `${x.l}` : `${x.l}-${x.r}`)).sort(), `${where}: off-path nodes that changed`);
      } else if (kind === "add") {
        const d = rng.pick([-3, -2, -1, 1, 2, 3, 5]);
        if (model.slice(l, r + 1).some((x) => Math.abs(x + d) > 999)) continue;
        const out = t.run(state, "add", { l: String(l), r: String(r), d });
        const tags = (out.state as State).tag.filter((x) => x !== 0).length;
        t.equal(out.result, `${d > 0 ? `+${d}` : d} on [${l}, ${r}], ${tags} tag${tags === 1 ? "" : "s"} left`, `${where}: add`);
        const visited = allNodes(n).filter((x) => !x.parent || (x.parent && overlapsPartly(allNodes(n).find((p) => p.k === x.parent)!, l, r))).length;
        t.check(out.frames.at(-1)!.note?.includes(`visiting ${visited} of the tree's ${allNodes(n).length} node`), `${where}: ${visited} nodes visited (${out.frames.at(-1)!.note})`);
        for (let x = l; x <= r; x++) model[x] += d;
        state = out.state as State;
      } else {
        mode = rng.pick(["sum", "min", "max"] as Mode[]);
        const out = t.run(state, "build", { mode });
        state = out.state as State;
        t.check(state.tag.every((x) => x === 0), `${where}: a rebuild clears every tag`);
        t.equal(out.frames.filter((f) => f.line === 2).length, n, `${where}: one leaf frame per element`);
      }
      t.equal(state.values, model, `${where}: the array`);
      t.equal(state.mode, mode, `${where}: the mode`);
      consistent(t, state, model, where);
    }
  }
  // fixed cases
  const one = t.init("42") as State;
  t.equal(t.run(one, "query", { l: "0", r: "0" }).result, "sum [0, 0] = 42", "a single value");
  t.equal(t.run(one, "add", { l: "0", r: "0", d: 3 }).result, "+3 on [0, 0], 0 tags left", "adding to a single leaf leaves no tag");
  const eight = t.init("5, 8, 6, 3, 2, 7, 2, 6") as State;
  t.equal(t.run(eight, "add", { l: "0", r: "7", d: 1 }).result, "+1 on [0, 7], 1 tag left", "a whole-array add tags only the root");
  const plus = t.run(eight, "add", { l: "0", r: "7", d: 2 }).state;
  t.equal(t.run(plus, "add", { l: "0", r: "7", d: -2 }).result, "-2 on [0, 7], 0 tags left", "opposite adds cancel the tag");
  const left = t.run(eight, "add", { l: "0", r: "3", d: 2 }).state;
  t.equal(t.run(left, "add", { l: "4", r: "7", d: 3 }).result, "+3 on [4, 7], 2 tags left", "an older tag still counts");
  t.check(t.run(eight, "query", { l: "3", r: "1" }, true).error, "From > To is refused");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("query-nodes", d, 40)) {
      const { values, l, r } = q.data as { values: number[]; l: number; r: number };
      t.equal(q.answer, cover(values.length, l, r).length, `query-nodes for [${l}, ${r}] on ${values.length}`);
    }
    for (const q of t.questions("update-path", d, 40)) {
      const { values, i } = q.data as { values: number[]; i: number };
      const path = allNodes(values.length)
        .filter((x) => x.l <= i && i <= x.r)
        .reverse()
        .map((x) => (x.l === x.r ? `${x.l}` : `${x.l}-${x.r}`));
      t.equal(q.answer, path, `update-path for ${i} on ${values.length}`);
    }
    for (const q of t.questions("lazy-tags", d, 40)) {
      const { values, l, r } = q.data as { values: number[]; l: number; r: number };
      t.equal(q.answer, cover(values.length, l, r).filter((x) => x.l !== x.r).length, `lazy-tags for [${l}, ${r}] on ${values.length}`);
    }
    for (const q of t.questions("query-value", d, 40)) {
      const { values, l, r, mode } = q.data as { values: number[]; l: number; r: number; mode: Mode };
      t.equal(q.answer, fold(mode, values.slice(l, r + 1)), `query-value ${mode} [${l}, ${r}] of ${values}`);
    }
  }
}
