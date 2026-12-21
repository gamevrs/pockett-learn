import type { VizTestKit } from "../../testkit.ts";

/**
 * LRU cache: after random op sequences the cache equals a JS Map model (insertion order = recency, so the first key is
 * the least recently used), results and evictions match, the size never passes the capacity, every frame draws the
 * list as one left-to-right row linked both ways with MRU on the left, the last frame draws the final list and map,
 * an op takes a constant number of frames whatever the size, and practice answers are recomputed here.
 */

type Entry = { key: number; value: number };
type S = { capacity: number; order: Entry[] };

class Model {
  map = new Map<number, number>();
  capacity: number;
  constructor(capacity: number) {
    this.capacity = capacity;
  }
  /** Most recent first, like the sim's order. */
  order(): Entry[] {
    return [...this.map.entries()].reverse().map(([key, value]) => ({ key, value }));
  }
  get(k: number): string {
    if (!this.map.has(k)) return "miss: -1";
    const v = this.map.get(k)!;
    this.map.delete(k);
    this.map.set(k, v);
    return `hit: ${v}`;
  }
  put(k: number, v: number): string {
    if (this.map.has(k)) {
      this.map.delete(k);
      this.map.set(k, v);
      return "updated";
    }
    let out = "added";
    if (this.map.size >= this.capacity) {
      const oldest = this.map.keys().next().value as number;
      this.map.delete(oldest);
      out = `added, evicted ${oldest}`;
    }
    this.map.set(k, v);
    return out;
  }
  resize(c: number): string {
    this.capacity = c;
    const gone: number[] = [];
    while (this.map.size > c) {
      const oldest = this.map.keys().next().value as number;
      this.map.delete(oldest);
      gone.push(oldest);
    }
    return gone.length ? `capacity ${c}, evicted ${gone.join(" ")}` : `capacity ${c}`;
  }
}

/** Requests as "get k" / "put k" (put value k × 10) on a fresh model. */
const replay = (m: Model, ops: string[]) => {
  const evicted: number[] = [];
  for (const op of ops) {
    const [w, k] = op.split(" ");
    if (w === "get") m.get(Number(k));
    else {
      const r = m.put(Number(k), Number(k) * 10);
      const hit = /evicted (\d+)/.exec(r);
      if (hit) evicted.push(Number(hit[1]));
    }
  }
  return evicted;
};

export default function test(t: VizTestKit) {
  for (const seed of t.seeds(150)) {
    const rng = t.rng(seed);
    const text = t.sim.input.random(rng);
    let state = t.init(text) as S;
    const model = new Model(4);
    for (const k of text.split(/[\s,]+/).filter(Boolean)) model.put(Number(k), Number(k) * 10);
    t.equal(state.order, model.order(), `init of ${text}`);
    for (let step = 0; step < 30; step++) {
      const op = rng.pick(["get", "get", "put", "put", "put", "set-capacity"]);
      const key = rng.int(0, 9);
      let want: string;
      let params: Record<string, unknown>;
      if (op === "get") [want, params] = [model.get(key), { key }];
      else if (op === "put") {
        const value = rng.int(0, 99);
        [want, params] = [model.put(key, value), { key, value }];
      } else {
        const c = rng.int(1, 6);
        [want, params] = [model.resize(c), { c }];
      }
      const out = t.run(state, op, params);
      t.check(out.result === want, `${op} ${JSON.stringify(params)}: ${out.result}, expected ${want}`);
      if (op !== "set-capacity") t.check(out.frames.length <= 7, `${op} takes a constant number of steps (${out.frames.length})`);
      state = out.state as S;
      t.equal(state.order, model.order(), `after ${op} ${JSON.stringify(params)} the cache matches the model`);
      t.check(state.order.length <= state.capacity && state.capacity === model.capacity, "size within capacity");
      for (const f of out.frames) {
        const g = f.graph!;
        const row = g.nodes!.filter((n) => n.y === 40).sort((a, b) => a.x - b.x);
        const pos = new Map(row.map((n, i) => [n.id, i]));
        for (const [a, b] of g.edges!) {
          t.check(pos.has(a) && pos.has(b) && Math.abs(pos.get(a)! - pos.get(b)!) === 1, `${op}: links join neighbours in the row (${a}-${b})`);
          t.check(g.edges!.some(([c, d]) => c === b && d === a), `${op}: link ${a}>${b} has its way back`);
        }
        t.check(g.edges!.length === Math.max(0, 2 * (row.length - 1)), `${op}: the row is one linked list`);
        if (row.length) t.check(g.badges?.[row[0].id]?.startsWith("MRU"), `${op}: the leftmost node is the MRU`);
      }
      const last = out.frames[out.frames.length - 1];
      t.equal(
        last.graph!.nodes!.slice().sort((a, b) => a.x - b.x).map((n) => Number(n.id)),
        model.order().map((e) => e.key),
        `${op}: the last frame draws the final list`,
      );
      t.equal((last.grid as (string | number)[][]).slice(1), [...model.map.entries()].sort((a, b) => a[0] - b[0]), `${op}: the last frame draws the final map`);
    }
  }

  // fixed cases
  const full = t.init("1, 2, 3, 4") as S;
  t.equal(t.sim.snapshot!(full), [[4, 40], [3, 30], [2, 20], [1, 10]], "snapshot: MRU to LRU with values");
  t.check(t.run(full, "put", { key: 5, value: 50 }).result === "added, evicted 1", "a full cache evicts the oldest");
  const touched = t.run(full, "get", { key: 1 }).state as S;
  t.check(t.run(touched, "put", { key: 5, value: 50 }).result === "added, evicted 2", "a get saves a key from eviction");
  t.check(t.run(t.init("") as S, "get", { key: 3 }).result === "miss: -1", "an empty cache misses");
  t.equal((t.init("1, 2, 1, 3, 1, 4") as S).order.map((e) => e.key), [4, 1, 3, 2], "repeated puts move a key to the front");
  t.check(t.run(full, "set-capacity", { c: 2 }).result === "capacity 2, evicted 1 2", "shrinking evicts oldest first");
  t.equal((t.init("1, 2, 3, 4, 5, 6") as S).order.map((e) => e.key), [6, 5, 4, 3], "overflow keeps the 4 most recent");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("evicted", d, 40)) {
      const { keys, capacity, ops } = q.data as { keys: number[]; capacity: number; ops: string[] };
      const m = new Model(capacity);
      for (const k of keys) m.put(k, k * 10);
      const ev = replay(m, ops);
      t.check(ev.length === 1, "exactly one key is evicted");
      t.equal(q.answer, String(ev[0]), `evicted after ${ops.join(", ")}`);
      t.check(q.frame?.graph?.nodes?.some((n) => n.id === q.answer), "the evicted key is on the picture");
    }
    for (const q of t.questions("contents-after", d, 40)) {
      const { capacity, ops } = q.data as { capacity: number; ops: string[] };
      const m = new Model(capacity);
      replay(m, ops);
      t.equal(q.answer, [m.order().map((e) => e.key).join(" ")], `contents after ${ops.join(", ")}`);
    }
    for (const q of t.questions("misses", d, 40)) {
      const { capacity, requests } = q.data as { capacity: number; requests: number[] };
      const m = new Model(capacity);
      let misses = 0;
      for (const k of requests) {
        if (m.get(k).startsWith("miss")) {
          misses++;
          m.put(k, k * 10);
        }
      }
      t.equal(q.answer, misses, `misses for ${requests} with capacity ${capacity}`);
    }
  }
}
