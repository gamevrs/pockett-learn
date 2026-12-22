import type { VizTestKit } from "../../testkit.ts";

/**
 * Open addressing: after random op sequences (inserts, finds, deletes, mode and load changes) the table equals an
 * independent model slot for slot, every live key is findable, nothing is stored twice, the load stays within the max;
 * only cells marked as written gain a key between frames; a find looks at as many slots as the model's probe path;
 * practice answers are recomputed here.
 */

type Slot = number | "DEL" | null;
type Mode = "linear" | "quadratic" | "double";
type S = { m: number; table: Slot[]; mode: Mode; maxLoad: number };

const Q: Record<number, number> = { 7: 5, 17: 13 };
const seq = (x: number, m: number, mode: Mode): number[] => {
  const out: number[] = [];
  const step = Q[m] - (x % Q[m]);
  for (let i = 0; i < m; i++) out.push((x + (mode === "linear" ? i : mode === "quadratic" ? i * i : i * step)) % m);
  return out;
};

/** The slots a search for x looks at: until x or an empty slot, at most m. */
const searchPath = (t: Slot[], m: number, mode: Mode, x: number) => {
  const seen: number[] = [];
  for (const j of seq(x, m, mode)) {
    seen.push(j);
    if (t[j] === null || t[j] === x) break;
  }
  return seen;
};

/** Where a new x goes in t: first DEL on its search path, else the empty slot that ended it; -1 for nowhere, -2 if present. */
const target = (t: Slot[], m: number, mode: Mode, x: number) => {
  const path = searchPath(t, m, mode, x);
  if (t[path[path.length - 1]] === x) return -2;
  const del = path.find((j) => t[j] === "DEL");
  if (del !== undefined) return del;
  return t[path[path.length - 1]] === null ? path[path.length - 1] : -1;
};

const fill = (keys: number[], m: number, mode: Mode): Slot[] | null => {
  const t: Slot[] = new Array(m).fill(null);
  for (const k of keys) {
    const j = target(t, m, mode, k);
    if (j < 0) return null;
    t[j] = k;
  }
  return t;
};

const live = (t: Slot[]) => t.filter((v) => typeof v === "number") as number[];
const within = (n: number, m: number, load: number) => n <= load * m + 1e-9;

class Model {
  s: S;
  constructor(s: S) {
    this.s = { ...s, table: s.table.slice() };
  }
  insert(x: number): string {
    const { m, table, mode, maxLoad } = this.s;
    const j = target(table, m, mode, x);
    if (j === -2) return "already there";
    const n = live(table).length;
    if (within(n + 1, m, maxLoad) && j >= 0) {
      table[j] = x;
      return `inserted at ${j}`;
    }
    if (m === 7 && within(n + 1, 17, maxLoad)) {
      const t = fill([...live(table), x], 17, mode);
      if (t) {
        this.s = { ...this.s, m: 17, table: t };
        return `inserted at ${t.indexOf(x)} (grew to 17)`;
      }
    }
    return "refused";
  }
  remove(x: number): string {
    const path = searchPath(this.s.table, this.s.m, this.s.mode, x);
    const last = path[path.length - 1];
    if (this.s.table[last] !== x) return "not found";
    this.s.table[last] = "DEL";
    return `deleted from ${last}`;
  }
  setMode(mode: Mode): string {
    const keys = live(this.s.table);
    for (const m of [7, 17]) {
      if (m < this.s.m || !within(keys.length, m, this.s.maxLoad)) continue;
      const t = fill(keys, m, mode);
      if (t) {
        const grew = m !== this.s.m;
        this.s = { ...this.s, m, mode, table: t };
        return grew ? `${mode}, grew to ${m}` : mode;
      }
    }
    return "refused";
  }
  setLoad(load: number): string {
    const keys = live(this.s.table);
    if (within(keys.length, this.s.m, load)) {
      this.s.maxLoad = load;
      return `max load ${load}`;
    }
    if (this.s.m === 7 && within(keys.length, 17, load)) {
      const t = fill(keys, 17, this.s.mode);
      if (t) {
        this.s = { ...this.s, m: 17, table: t, maxLoad: load };
        return `max load ${load}, grew to 17`;
      }
    }
    return "refused";
  }
}

export default function test(t: VizTestKit) {
  for (const seed of t.seeds(150)) {
    const rng = t.rng(seed);
    const text = t.sim.input.random(rng);
    let state = t.init(text) as S;
    const model = new Model({ m: 7, table: new Array(7).fill(null), mode: "linear", maxLoad: 0.7 });
    for (const k of text.split(/[\s,]+/).filter(Boolean)) model.insert(Number(k));
    t.equal(state, model.s, `init of ${text}`);
    for (let step = 0; step < 30; step++) {
      const op = rng.pick(["insert", "insert", "insert", "find", "delete", "delete", "set-mode", "set-load"]);
      const x = rng.int(0, 40);
      let want: string;
      let params: Record<string, unknown>;
      if (op === "insert") [want, params] = [model.insert(x), { x }];
      else if (op === "delete") {
        if (!live(state.table).length) continue;
        [want, params] = [model.remove(x), { x }];
      } else if (op === "set-mode") {
        const mode = rng.pick(["linear", "quadratic", "double"] as const);
        [want, params] = [model.setMode(mode), { mode }];
      } else if (op === "set-load") {
        const load = rng.pick(["0.5", "0.7", "0.9"]);
        [want, params] = [model.setLoad(Number(load)), { load }];
      } else {
        const path = searchPath(state.table, state.m, state.mode, x);
        const hit = state.table[path[path.length - 1]] === x;
        want = `${hit ? `found at ${path[path.length - 1]}` : "not found"} (${path.length} probe${path.length === 1 ? "" : "s"})`;
        params = { x };
      }
      const out = t.run(state, op, params, want === "refused");
      t.check(want === "refused" ? Boolean(out.error) : out.result === want, `${op} ${JSON.stringify(params)}: ${out.result ?? out.error}, expected ${want}`);
      if (op === "find") {
        const probes = out.frames.filter((f) => f.pointers?.j !== undefined).length;
        t.equal(probes, searchPath(state.table, state.m, state.mode, x).length, `find ${x}: one frame per slot looked at`);
      }
      // only cells marked as written gain a key between frames
      let prev = state.table as Slot[];
      for (const f of out.frames) {
        const now = f.array as Slot[];
        if (now.length === prev.length) {
          now.forEach((v, i) => {
            if (v !== prev[i] && v !== null) t.check(f.roles?.swap?.includes(i), `${op} ${JSON.stringify(params)}: slot ${i} changed to ${v} without being marked`);
          });
        }
        prev = now;
      }
      state = out.state as S;
      t.equal(state, model.s, `after ${op} ${JSON.stringify(params)} the table matches the model`);
      const keys = live(state.table);
      t.check(new Set(keys).size === keys.length, "no key is stored twice");
      t.check(within(keys.length, state.m, state.maxLoad), `load ${keys.length}/${state.m} within ${state.maxLoad}`);
      for (const k of keys) {
        const path = searchPath(state.table, state.m, state.mode, k);
        t.check(state.table[path[path.length - 1]] === k, `live key ${k} is reachable on its probe path`);
      }
    }
  }

  // fixed cases
  const cluster = t.init("7, 14, 21, 28") as S;
  t.equal(cluster.table, [7, 14, 21, 28, null, null, null], "linear: same home slot makes a run");
  const quad = t.run(cluster, "set-mode", { mode: "quadratic" }).state as S;
  t.equal(quad.table, [7, 14, 28, null, 21, null, null], "quadratic: 0, 1, 4, then 28 tries 0, 1, 4, 2");
  const dbl = t.run(cluster, "set-mode", { mode: "double" }).state as S;
  // h2(14) = 5 - 4 = 1, h2(21) = 5 - 1 = 4, h2(28) = 5 - 3 = 2
  t.equal(dbl.table, [7, 14, 28, null, 21, null, null], "double hashing steps by 5 - (k mod 5)");
  const del = t.run(cluster, "delete", { x: 14 }).state as S;
  t.equal(del.table, [7, "DEL", 21, 28, null, null, null], "delete leaves a tombstone");
  t.check(t.run(del, "find", { x: 28 }).result === "found at 3 (4 probes)", "find passes over the tombstone");
  const reuse = t.run(del, "insert", { x: 35 });
  t.check(reuse.result === "inserted at 1", `insert reuses the first tombstone (${reuse.result})`);
  t.check(t.run(del, "insert", { x: 21 }).result === "already there", "insert keeps probing past a tombstone to find a duplicate");
  const grow = t.run(t.init("1, 2, 3, 4") as S, "insert", { x: 5 });
  t.check(grow.result === "inserted at 5 (grew to 17)", `5 keys in 7 slots at 0.7 grows (${grow.result})`);
  t.check((t.init("") as S).table.length === 7 && (t.init("") as S).table.every((v) => v === null), "empty input: 7 empty slots");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("landing-slot", d, 40)) {
      const { table, x, mode } = q.data as { table: Slot[]; x: number; mode: Mode };
      t.equal(q.answer, target(table, 7, mode, x), `landing slot of ${x} (${mode}) in ${JSON.stringify(table)}`);
      t.check(table[x % 7] !== null, "the key's home slot is taken, so it has to probe");
    }
    for (const q of t.questions("probe-count", d, 40)) {
      const { table, x, mode } = q.data as { table: Slot[]; x: number; mode: Mode };
      t.equal(q.answer, searchPath(table, 7, mode, x).length, `probes to find ${x} (${mode})`);
    }
    for (const q of t.questions("table-after", d, 40)) {
      const { ops, mode } = q.data as { ops: string[]; mode: Mode };
      const tbl: Slot[] = new Array(7).fill(null);
      for (const o of ops) {
        const [w, k] = o.split(" ");
        const x = Number(k);
        if (w === "insert") {
          const j = target(tbl, 7, mode, x);
          t.check(j !== -1, `table-after: ${x} has a slot`);
          if (j >= 0) tbl[j] = x;
        } else {
          const path = searchPath(tbl, 7, mode, x);
          if (tbl[path[path.length - 1]] === x) tbl[path[path.length - 1]] = "DEL";
        }
      }
      t.equal(q.answer, [tbl.map((v) => (v === null ? "_" : String(v))).join(" ")], `table after ${ops.join(", ")} (${mode})`);
    }
  }

  // a quadratic path that never meets an empty slot has no clear number of slots to count, so it is never asked
  for (const q of t.questions("probe-count", 2, 400)) {
    const { table, x, mode } = q.data as { table: Slot[]; x: number; mode: Mode };
    const end = table[searchPath(table, 7, mode, x).at(-1)!];
    t.check(end === null || end === x, `probe-count for ${x} (${mode}) ends at ${x} or an empty slot`);
  }
  // an insert that makes the table grow must not promise the old slot
  const grew = t.run(t.init("10, 3, 17, 24"), "insert", { x: 31 });
  t.check(grew.result === "inserted at 14 (grew to 17)", "31 makes the default table grow");
  t.check(!grew.frames.some((f) => f.array?.length === 7 && /where it goes|reuse the tombstone/.test(f.note)), "no slot of the old table is promised before growing");
}
