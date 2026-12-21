import type { VizTestKit } from "../../testkit.ts";

/**
 * Separate chaining: after random op sequences the table holds exactly the keys a plain model holds, in the same
 * buckets and chain order, with the load never over the max; growth happens exactly when the rules say; find scans
 * one comparison per key; the last frame draws the final table; practice answers are recomputed here.
 */

type S = { m: number; buckets: string[][]; maxLoad: number };
const SIZES = [5, 11, 23];

/** Independent hash: a number is itself; a word is sum of letter * 31^(power), a = 1. */
const h = (k: string): number => {
  if (/^[0-9]+$/.test(k)) return parseInt(k, 10);
  let total = 0;
  const L = k.length;
  for (let i = 0; i < L; i++) total += (k.charCodeAt(i) - 96) * 31 ** (L - 1 - i);
  return total;
};

class Model {
  m = 5;
  maxLoad = 0.75;
  rows: string[][] = [[], [], [], [], []];
  get n() {
    let c = 0;
    for (const r of this.rows) c += r.length;
    return c;
  }
  regrow(target: number) {
    const old = this.rows;
    this.m = target;
    this.rows = Array.from({ length: target }, () => []);
    for (const r of old) for (const k of r) this.rows[h(k) % target].push(k);
  }
  smallestFit(n: number, load: number): number | undefined {
    return SIZES.find((c) => c >= this.m && n <= load * c);
  }
  insert(k: string): string {
    if (this.rows[h(k) % this.m].includes(k)) return "already there";
    if (this.n + 1 > this.maxLoad * this.m) {
      const c = this.smallestFit(this.n + 1, this.maxLoad);
      if (c === undefined) return "refused";
      this.regrow(c);
      this.rows[h(k) % this.m].push(k);
      return `inserted (grew to ${c})`;
    }
    this.rows[h(k) % this.m].push(k);
    return "inserted";
  }
  remove(k: string): string {
    const r = this.rows[h(k) % this.m];
    const i = r.indexOf(k);
    if (i < 0) return "not found";
    r.splice(i, 1);
    return "deleted";
  }
  setLoad(load: number): string {
    const c = this.smallestFit(this.n, load);
    if (c === undefined) return "refused";
    this.maxLoad = load;
    if (c !== this.m) {
      this.regrow(c);
      return `max load ${load}, grew to ${c}`;
    }
    return `max load ${load}`;
  }
}

const WORDS = ["cab", "bee", "dog", "a", "zz", "hello", "abc", "cat"];

export default function test(t: VizTestKit) {
  // init matches inserting one by one into the model
  for (const seed of t.seeds(60)) {
    const text = t.sim.input.random(t.rng(seed));
    const s = t.init(text) as S;
    const model = new Model();
    for (const k of text.split(/[\s,]+/).filter(Boolean)) model.insert(String(Number(k)));
    t.equal([s.m, s.buckets], [model.m, model.rows], `init of ${text}`);
  }

  for (const seed of t.seeds(140)) {
    const rng = t.rng(seed);
    let state = t.init(t.sim.input.random(rng)) as S;
    const model = new Model();
    // init was checked against the model above; continue from the table it built
    model.m = state.m;
    model.rows = state.buckets.map((b) => b.slice());
    for (let step = 0; step < 25; step++) {
      const op = rng.pick(["insert", "insert", "insert", "find", "delete", "set-load"]);
      const key = rng.chance(0.25) ? rng.pick(WORDS) : String(rng.int(0, 70));
      if (op === "set-load") {
        const load = rng.pick(["0.5", "0.75", "1", "2"]);
        const want = model.setLoad(Number(load));
        const out = t.run(state, op, { load }, want === "refused");
        t.check(want === "refused" ? Boolean(out.error) : out.result === want, `set-load ${load}: ${out.result ?? out.error} vs ${want}`);
        state = out.state as S;
      } else if (op === "insert") {
        const want = model.insert(key);
        const out = t.run(state, op, { x: key }, want === "refused");
        t.check(want === "refused" ? Boolean(out.error) : out.result === want, `insert ${key}: ${out.result ?? out.error} vs ${want}`);
        state = out.state as S;
      } else if (op === "delete") {
        if (!model.n) continue;
        const want = model.remove(key);
        const out = t.run(state, op, { x: key });
        t.check(out.result === want, `delete ${key}: ${out.result} vs ${want}`);
        state = out.state as S;
      } else {
        const row = model.rows[h(key) % model.m];
        const at = row.indexOf(key);
        const out = t.run(state, op, { x: key });
        t.check(out.result === (at >= 0 ? "found" : "not found"), `find ${key}: ${out.result}`);
        // one frame per key compared: frames that mark a chain cell (column 1 or more) as scanned or found
        const compares = out.frames.filter((f) => (f.cells ?? []).some((c) => c.c >= 1 && (c.tone === "path" || c.tone === "active"))).length;
        t.equal(compares, at >= 0 ? at + 1 : row.length, `find ${key}: one comparison frame per key looked at`);
      }
      t.equal([state.m, state.buckets, state.maxLoad], [model.m, model.rows, model.maxLoad], `after ${op} ${key}: table matches the model`);
      let n = 0;
      state.buckets.forEach((b, i) => {
        n += b.length;
        for (const k of b) t.check(h(k) % state.m === i, `${k} sits in bucket ${i} = h mod ${state.m}`);
      });
      t.check(n <= state.maxLoad * state.m, `load ${n}/${state.m} is within ${state.maxLoad}`);
      t.check(new Set(state.buckets.flat()).size === n, "no key appears twice");
    }
  }

  // the last frame of an insert draws the final table
  for (const seed of t.seeds(40)) {
    const rng = t.rng(seed);
    const s = t.init(t.sim.input.random(rng)) as S;
    const key = String(rng.int(0, 999));
    const out = t.run(s, "insert", { x: key }, true);
    if (out.error) continue;
    const after = out.state as S;
    const grid = out.frames[out.frames.length - 1].grid as string[][];
    t.equal(grid.map((row) => row.slice(1).filter((c) => c !== "")), after.buckets, `insert ${key}: the last frame shows the table`);
  }

  // fixed cases
  const empty = t.init("") as S;
  t.equal([empty.m, empty.buckets], [5, [[], [], [], [], []]], "empty input: 5 empty buckets");
  const cab = t.run(empty, "insert", { x: "cab" });
  t.equal((cab.state as S).buckets[2916 % 5], ["cab"], 'h("cab") = 2916 lands in bucket 1');
  t.check(t.run(empty, "insert", { x: "12a" }, true).error, "a mixed key is refused");
  t.check(t.run(empty, "insert", { x: "1000" }, true).error, "a number over 999 is refused");
  const grown = t.init("1, 2, 3") as S;
  t.check(t.run(grown, "insert", { x: "4" }).result === "inserted (grew to 11)", "the 4th key grows 5 buckets at max load 0.75");
  t.equal((t.init("11, 22, 33, 44, 55, 66, 77") as S).buckets[0], ["11", "22", "33", "44", "55", "66", "77"], "multiples of 11 share bucket 0");
  const leading = t.run(t.init("7") as S, "find", { x: "007" });
  t.check(leading.result === "found", "007 is the key 7");
  // a full lab refuses
  let full = t.run(t.init("") as S, "set-load", { load: "0.5" }).state as S;
  for (let k = 0; k < 11; k++) full = t.run(full, "insert", { x: String(k) }).state as S;
  t.check(full.m === 23, "11 keys at max load 0.5 need 23 buckets");
  t.check(t.run(full, "insert", { x: "50" }, true).error, "the 12th key at max load 0.5 is refused (23 × 0.5 = 11.5)");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("bucket", d, 40)) {
      const { key, m } = q.data as { key: string; m: number };
      t.equal(q.answer, h(key) % m, `bucket of ${key} mod ${m}`);
    }
    for (const q of t.questions("longest-chain", d, 40)) {
      const { keys, m } = q.data as { keys: number[]; m: number };
      const counts = new Map<number, number>();
      for (const k of keys) counts.set(k % m, (counts.get(k % m) ?? 0) + 1);
      t.equal(q.answer, Math.max(...counts.values()), `longest chain of ${keys} in ${m}`);
    }
    for (const q of t.questions("capacity-after", d, 40)) {
      const { n, maxLoad } = q.data as { n: number; maxLoad: number };
      const model = new Model();
      model.maxLoad = maxLoad;
      for (let k = 0; k < n; k++) model.insert(String(k * 7 + 1));
      t.equal(q.options?.[q.answer as number], String(model.m), `capacity after ${n} keys at ${maxLoad}`);
    }
    for (const q of t.questions("find-compares", d, 40)) {
      const { keys, x } = q.data as { keys: number[]; x: number };
      const chain = keys.filter((k) => k % 5 === x % 5);
      const i = chain.indexOf(x);
      t.equal(q.answer, i >= 0 ? i + 1 : chain.length, `compares to find ${x} in ${keys}`);
    }
  }
}
