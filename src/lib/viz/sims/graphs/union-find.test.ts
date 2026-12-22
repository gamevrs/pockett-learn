import type { VizGraph } from "../../types.ts";
import type { VizTestKit } from "../../testkit.ts";

/**
 * Union-find: after random op sequences the forest holds exactly the partition a plain list-of-sets model holds; roots
 * point at themselves, sizes are exact, ranks rise along every path and bound the height; each union links by the
 * stated rule; compression re-points the whole path; the listed unions connect exactly what BFS connects; and every
 * practice answer is recomputed with separate code.
 */

interface S {
  ids: string[];
  parent: Record<string, string>;
  rank: Record<string, number>;
  size: Record<string, number>;
  edges: [string, string][];
  next: number;
  by: "rank" | "size";
  compress: boolean;
}

const rootOf = (s: S, x: string) => {
  let r = x;
  for (let k = 0; s.parent[r] !== r; k++) {
    if (k > s.ids.length) return "CYCLE";
    r = s.parent[r];
  }
  return r;
};
const pathOf = (s: S, x: string) => {
  const p = [x];
  while (s.parent[p[p.length - 1]] !== p[p.length - 1]) p.push(s.parent[p[p.length - 1]]);
  return p;
};
const partition = (groups: string[][]) => groups.map((g) => [...g].sort().join("")).sort();

function bfsComponents(g: VizGraph): Map<string, number> {
  const comp = new Map<string, number>();
  let c = 0;
  for (const n of g.nodes) {
    if (comp.has(n.id)) continue;
    const q = [n.id];
    comp.set(n.id, c);
    for (let i = 0; i < q.length; i++) {
      for (const [a, b] of g.edges) {
        const other = a === q[i] ? b : b === q[i] ? a : null;
        if (other && !comp.has(other)) {
          comp.set(other, c);
          q.push(other);
        }
      }
    }
    c++;
  }
  return comp;
}

/** A separate union-find for the practice answers: plain parent map, linking by rank or size, ties keep a's root. */
function simulate(ids: string[], unions: [string, string][], by: "rank" | "size") {
  const parent = new Map(ids.map((x) => [x, x]));
  const rank = new Map(ids.map((x) => [x, 0]));
  const size = new Map(ids.map((x) => [x, 1]));
  const root = (x: string): string => (parent.get(x) === x ? x : root(parent.get(x)!));
  for (const [a, b] of unions) {
    const [ra, rb] = [root(a), root(b)];
    if (ra === rb) continue;
    const key = by === "rank" ? rank : size;
    const [w, l] = key.get(ra)! < key.get(rb)! ? [rb, ra] : [ra, rb];
    parent.set(l, w);
    size.set(w, size.get(w)! + size.get(l)!);
    if (rank.get(w) === rank.get(l)) rank.set(w, rank.get(w)! + 1);
  }
  return { root };
}

export default function test(t: VizTestKit) {
  for (const seed of t.seeds(120)) {
    const rng = t.rng(seed);
    const text = t.sim.input.random(rng);
    let s = t.init(text) as S;
    let groups: string[][] = s.ids.map((x) => [x]);
    const groupOf = (x: string) => groups.find((g) => g.includes(x))!;
    for (let step = 0; step < 25; step++) {
      const op = rng.pick(["union", "union", "find", "connected", "rules", "union-edges"]);
      const [a, b] = [rng.pick(s.ids), rng.pick(s.ids)];
      const where = `seed ${seed} step ${step} ${op}(${a}, ${b}) on ${JSON.stringify(text)}`;
      const before = s;
      if (op === "union-edges" && s.next >= s.edges.length) continue;
      const params = op === "union" || op === "connected" ? { a, b } : op === "find" ? { x: a } : op === "rules" ? { by: rng.pick(["rank", "size"]), compress: rng.pick(["on", "off"]) } : {};
      const out = t.run(s, op, params);
      s = out.state as S;
      if (op === "union") {
        const [ra, rb] = [rootOf(before, a), rootOf(before, b)];
        if (ra === rb) t.equal(out.result, "already joined", `${where}: same root`);
        else {
          const key = before.by === "rank" ? before.rank : before.size;
          const [w, l] = key[ra] < key[rb] ? [rb, ra] : [ra, rb];
          t.equal(out.result, `${l} under ${w}`, `${where}: link rule (${before.by})`);
          t.equal(s.parent[l], w, `${where}: loser points at winner`);
        }
        const [ga, gb] = [groupOf(a), groupOf(b)];
        if (ga !== gb) groups = [...groups.filter((g) => g !== ga && g !== gb), [...ga, ...gb]];
      }
      if (op === "union-edges") {
        for (const [x, y] of before.edges.slice(before.next)) {
          const [gx, gy] = [groupOf(x), groupOf(y)];
          if (gx !== gy) groups = [...groups.filter((g) => g !== gx && g !== gy), [...gx, ...gy]];
        }
        t.equal(s.next, s.edges.length, `${where}: every listed union ran`);
      }
      if (op === "find") {
        const path = pathOf(before, a);
        const r = path[path.length - 1];
        t.equal(out.result, `root ${r}`, `${where}: find result`);
        for (const y of path) t.equal(s.parent[y], before.compress ? r : before.parent[y], `${where}: ${y}'s parent after find`);
        for (const y of s.ids) if (!path.includes(y)) t.equal(s.parent[y], before.parent[y], `${where}: ${y} is off the path and keeps its parent`);
      }
      if (op === "connected") {
        const same = groupOf(a) === groupOf(b);
        t.check(out.result?.startsWith(same ? "same set" : "different sets"), `${where}: connected says ${out.result}`);
      }
      if (op === "rules") t.equal([s.by, s.compress], [params.by, params.compress === "on"], `${where}: rules set`);
      // the forest holds the model's partition, with honest roots, sizes and ranks
      const byRoot = new Map<string, string[]>();
      for (const x of s.ids) byRoot.set(rootOf(s, x), [...(byRoot.get(rootOf(s, x)) ?? []), x]);
      t.check(!byRoot.has("CYCLE"), `${where}: parent links have a cycle`);
      t.equal(partition([...byRoot.values()]), partition(groups), `${where}: partition`);
      for (const [r, members] of byRoot) {
        t.equal(s.size[r], members.length, `${where}: size of ${r}'s set`);
        const height = Math.max(...members.map((x) => pathOf(s, x).length - 1));
        t.check(height <= s.rank[r], `${where}: ${r}'s height ${height} is at most its rank ${s.rank[r]}`);
      }
      for (const x of s.ids) if (s.parent[x] !== x) t.check(s.rank[s.parent[x]] > s.rank[x], `${where}: rank rises from ${x} to its parent`);
      // what the last frame draws is the state
      const last = out.frames[out.frames.length - 1];
      t.equal(last.grid?.[1], ["parent", ...s.ids.map((x) => s.parent[x])], `${where}: parent row`);
      t.equal(Object.fromEntries((last.tree?.nodes ?? []).map((n) => [n.id, n.parent ?? n.id])), s.parent, `${where}: forest drawing`);
    }
  }

  // the listed unions connect exactly the pairs BFS connects
  const texts = [t.sim.input.default, ...t.sim.input.presets.map((p) => p.text), ...t.seeds(60).map((x) => t.sim.input.random(t.rng(500 + x)))];
  for (const text of texts) {
    const g = (t.sim.input.parse(text) as { ok: true; value: VizGraph }).value;
    let s = t.init(text) as S;
    if (s.edges.length) s = t.run(s, "union-edges").state as S;
    const comp = bfsComponents(g);
    for (const a of s.ids) {
      for (const b of s.ids) {
        const out = t.run(s, "connected", { a, b });
        t.check(out.result?.startsWith(comp.get(a) === comp.get(b) ? "same set" : "different sets"), `${JSON.stringify(text)}: connected(${a}, ${b}) vs BFS`);
      }
    }
    t.equal(new Set(comp.values()).size, s.ids.filter((x) => s.parent[x] === x).length, `${JSON.stringify(text)}: sets = BFS components`);
  }

  // fixed: a chain of unions by rank stays at height 1
  const chain = t.run(t.init("A-B, B-C, C-D, D-E, E-F, F-G"), "union-edges").state as S;
  t.check(chain.ids.every((x) => pathOf(chain, x).length <= 2), "chain unions by rank give a star");

  // after compression the rank is only a bound: this union makes A's tree taller, so the note must not deny it
  let tall = t.run(t.init("A-B, C-D, A-C, E-F"), "union-edges").state as S;
  tall = t.run(tall, "find", { x: "D" }).state as S;
  const heightOf = (s: S, r: string) => Math.max(...s.ids.filter((x) => rootOf(s, x) === r).map((x) => pathOf(s, x).length - 1));
  const grown = t.run(tall, "union", { a: "A", b: "E" });
  t.equal([heightOf(tall, "A"), heightOf(grown.state as S, "A")], [1, 2], "the tree gets taller though the lower rank went under");
  t.check(grown.frames.some((f) => f.line === 3 && f.note?.includes("A's rank stays 2")) && !grown.frames.some((f) => f.note?.includes("taller")), "the note claims only that the rank stays");
  t.equal((grown.state as S).rank.A, 2, "A's rank stays 2");

  // linking by size says nothing about ranks and never lights the rank line
  const sized = t.run(t.init("A-B, A-C, A-D, A-E, F-G, H-I, F-H"), "rules", { by: "size" }).state as S;
  const bySize = t.run(t.run(sized, "union-edges").state, "union", { a: "A", b: "F" });
  t.check(bySize.result === "F under A" && bySize.frames.every((f) => f.line !== 6 && !f.note?.includes("rank")), "a union by size does not talk about ranks");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("root-after", d, 40)) {
      const { ids, unions, by, x } = q.data as { ids: string[]; unions: [string, string][]; by: "rank" | "size"; x: string };
      t.equal(q.answer, simulate(ids, unions, by).root(x), `root-after ${x}`);
    }
    for (const q of t.questions("set-count", d, 40)) {
      const { ids, unions } = q.data as { ids: string[]; unions: [string, string][] };
      const comp = bfsComponents({ nodes: ids.map((id) => ({ id, x: 0, y: 0 })), edges: unions, directed: false, weighted: false });
      t.equal(q.answer, new Set(comp.values()).size, "set-count");
    }
    for (const q of t.questions("compress-count", d, 40)) {
      const { parent, x } = q.data as { parent: [string, string][]; x: string };
      const p = new Map(parent);
      const path = [x];
      while (p.get(path[path.length - 1]) !== path[path.length - 1]) path.push(p.get(path[path.length - 1])!);
      const root = path[path.length - 1];
      t.equal(q.answer, path.filter((y) => p.get(y) !== root && y !== root).length, `compress-count from ${x}`);
      t.check((q.answer as number) >= (d === 1 ? 1 : 2), `compress-count is not trivial at difficulty ${d}`);
    }
  }
}
