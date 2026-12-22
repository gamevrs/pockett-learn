import type { VizTestKit } from "../../testkit.ts";

/**
 * Array list: after random op sequences the live cells equal a plain JS array model, cells past size are empty,
 * capacity is a power of two from 4 that doubles exactly when an add finds the array full, frames only change cells
 * they mark, the number of shift frames is the number of values that had to move, and practice answers match code here.
 */

type S = { slots: (number | null)[]; size: number };

const capFor = (n: number) => {
  let c = 4;
  while (c < n) c *= 2;
  return c;
};

/** Changed cells between two arrays of the same length. */
const changed = (a: unknown[], b: unknown[]) => a.map((v, i) => (v !== b[i] ? i : -1)).filter((i) => i >= 0);

export default function test(t: VizTestKit) {
  for (const seed of t.seeds(140)) {
    const rng = t.rng(seed);
    let state = t.init(t.sim.input.random(rng)) as S;
    const model = state.slots.slice(0, state.size) as number[];
    t.equal(state.slots.length, capFor(model.length), "starting capacity is the smallest power of two from 4 that fits");
    for (let step = 0; step < 25; step++) {
      const op = rng.pick(["add-back", "add-front", "add-at", "add-at", "remove-back", "remove-front", "remove-at", "remove-at", "get", "find"]);
      if (op.startsWith("remove") || op === "get" || op === "find") {
        if (!model.length) continue;
      } else if (model.length >= 16) continue;
      const x = rng.int(0, 99);
      const i = op === "add-at" ? rng.int(0, model.length) : rng.int(0, Math.max(0, model.length - 1));
      const params = op === "add-at" ? { i, x } : op === "remove-at" || op === "get" ? { i } : op === "find" ? { x: rng.chance(0.6) ? model[rng.int(0, model.length - 1)] : x } : op.startsWith("add") ? { x } : {};
      const before = state;
      const out = t.run(state, op, params);
      const after = out.state as S;
      const capBefore = before.slots.length;
      let moved = 0;
      if (op === "add-back") {
        model.push(x);
      } else if (op === "add-front") {
        moved = model.length;
        model.unshift(x);
      } else if (op === "add-at") {
        moved = model.length - i;
        model.splice(i, 0, x);
      } else if (op === "remove-back") {
        t.check(out.result === `removed ${model.at(-1)}`, `remove-back result ${out.result}`);
        model.pop();
      } else if (op === "remove-front") {
        moved = model.length - 1;
        model.shift();
      } else if (op === "remove-at") {
        moved = model.length - 1 - i;
        model.splice(i, 1);
      } else if (op === "get") {
        t.check(out.result === `get(${i}) = ${model[i]}`, `get(${i}) result ${out.result}`);
      } else if (op === "find") {
        const at = model.indexOf(params.x as number);
        t.check(out.result === (at < 0 ? "not found" : `found at ${at}`), `find ${params.x}: ${out.result}`);
      }
      const where = `${op} ${JSON.stringify(params)}`;
      t.equal(after.slots.slice(0, after.size), model, `${where}: live cells match the model`);
      t.check(after.size === model.length, `${where}: size is right`);
      t.check(after.slots.slice(after.size).every((v) => v === null), `${where}: cells past size are empty`);
      const grew = op.startsWith("add") && before.size === capBefore;
      t.check(after.slots.length === (grew ? capBefore * 2 : capBefore), `${where}: capacity ${capBefore} -> ${after.slots.length} (grow only when full)`);

      // frame invariants: between frames only marked cells change; shift frames = values moved; copy frames = size on a grow
      if (op.startsWith("add") || op.startsWith("remove")) {
        let prev = before.slots as unknown[];
        let shiftFrames = 0;
        let copyFrames = 0;
        for (const f of out.frames) {
          const now = f.array as unknown[];
          if (now.length !== prev.length) {
            t.check(now.length === prev.length * 2 && now.every((v) => v === null), `${where}: a resize starts from an empty array twice as big`);
            prev = now;
            continue;
          }
          const diff = changed(prev, now);
          const marked = new Set([...(f.roles?.swap ?? []), ...(f.roles?.removed ?? [])]);
          t.check(diff.every((k) => marked.has(k)) && diff.length <= 1, `${where}: frame "${f.note}" changes only the cell it marks`);
          if (f.line === 6 && op.startsWith("add")) shiftFrames++;
          if (f.line === 4 && op.startsWith("remove")) shiftFrames++;
          if (f.line === 4 && op.startsWith("add") && f.roles?.swap?.length) copyFrames++;
          prev = now;
        }
        t.check(shiftFrames === moved, `${where}: ${shiftFrames} shift frames, ${moved} values had to move`);
        t.check(copyFrames === (grew ? before.size : 0), `${where}: ${copyFrames} copy frames on a resize of ${before.size}`);
        t.equal((out.frames.at(-1)!.array as unknown[]).slice(), after.slots, `${where}: the last frame shows the final array`);
      }
      state = after;
    }
  }

  // fixed cases
  const full = t.init("12, 7, 30, 4") as S;
  t.check(full.slots.length === 4, "four values start full at capacity 4");
  const grown = t.run(full, "add-back", { x: 9 });
  t.check((grown.state as S).slots.length === 8 && grown.result === "added, grew to 8", `the fifth value doubles the capacity (${grown.result})`);
  const empty = t.init("") as S;
  t.check(empty.size === 0 && empty.slots.length === 4, "an empty list has capacity 4");
  t.check(t.run(empty, "remove-back", {}, true).error !== undefined, "remove on an empty list is refused");
  t.check(t.run(t.init("1, 2"), "add-at", { i: 3, x: 5 }, true).error !== undefined, "add past the end is refused");
  t.check(t.run(t.init("1, 2"), "get", { i: 2 }).result === "out of range", "get at size is out of range");
  t.equal(t.sim.snapshot!(t.init("8, 3, 8")), [8, 3, 8], "snapshot is the live values, duplicates kept");

  // practice, recomputed
  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("shifts", d, 40)) {
      const { values, op, i, countCopies } = q.data as { values: number[]; op: string; i: number; countCopies: boolean };
      const n = values.length;
      const full = n === capFor(n);
      const want = (op === "add" ? n - i : n - 1 - i) + (countCopies && full ? n : 0);
      t.equal(q.answer, want, `shifts for ${op} ${i} on ${values}`);
    }
    for (const q of t.questions("capacity", d, 40)) {
      const { n, ask } = q.data as { n: number; ask: string };
      let cap = 4;
      let copies = 0;
      for (let k = 1; k <= n; k++) {
        if (k - 1 === cap) {
          copies += cap;
          cap *= 2;
        }
      }
      if (ask === "copies") t.equal(q.answer, copies, `copies for ${n} appends`);
      else t.equal(q.options?.[q.answer as number], String(cap), `capacity after ${n} appends`);
    }
    for (const q of t.questions("after-ops", d, 40)) {
      const { values, ops } = q.data as { values: number[]; ops: { op: string; i: number; x?: number }[] };
      const a = values.slice();
      for (const o of ops) {
        if (o.op === "add") a.splice(o.i, 0, o.x!);
        else a.splice(o.i, 1);
      }
      t.equal(q.answer, [a.join(" ")], `after-ops on ${values}`);
    }
  }

  // the closing note counts the copies of a resize
  const grew = t.run(t.init("12, 7, 30, 4"), "add-back", { x: 25 }).frames.at(-1)!.note;
  t.check(grew.includes("copied all 4") && !grew.includes("so this add was O(1)"), `add-back into a full array is not called O(1): ${grew}`);
  t.check(t.run(t.init("12, 7, 30"), "add-back", { x: 25 }).frames.at(-1)!.note.includes("so this add was O(1)"), "add-back with room is O(1)");
}
