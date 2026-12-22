import type { VizFrame } from "../../types.ts";
import type { VizTestKit } from "../../testkit.ts";
import { checkVarsMatchBadges } from "./_vars-check.ts";

/**
 * Queue: after random op sequences (switching between circular array and linked list) the items equal a plain array
 * model and dequeue always returns the oldest item (FIFO). On the array, the physical cells equal a ring-buffer model
 * kept here (front index, wrap-around, doubling exactly when full, copying in order to front = 0), and array frames
 * change only marked cells; the linked variant's last frame chains front -> ... -> back -> null; the panel shows the
 * model; practice answers are recomputed independently.
 */

type N = { id: string; value: number };
type S = { impl: "array" | "linked"; items: N[]; cap: number; front: number };
/** What a drawn node shows: its label (ids of repeated values differ, labels repeat). */
const shownAs = (f: VizFrame | undefined, id: string) => f?.graph?.nodes?.find((nd) => nd.id === id)?.label ?? id;
const FULL: Record<string, string> = { frt: "front", bk: "back", f: "front", b: "back" };
const names = (b?: string) => (b ? b.split(",").map((x) => FULL[x] ?? x) : []);

function chainFromFront(f: VizFrame): string[] {
  const g = f.graph!;
  const front = Object.entries(g.badges ?? {}).find(([, b]) => names(b).includes("front"))?.[0];
  const next = new Map((g.edges ?? []).map(([a, b]) => [a, b] as const));
  const out: string[] = [];
  for (let at = front, k = 0; at !== undefined && k < 20; at = next.get(at), k++) {
    out.push(shownAs(f, at));
    if (at === "null") break;
  }
  return out;
}

/** A ring buffer written independently: cells, front, size, capacity. */
class Ring {
  cells: (number | null)[];
  front = 0;
  size = 0;
  constructor(values: number[]) {
    let cap = 4;
    while (cap < values.length) cap *= 2;
    this.cells = Array(cap).fill(null);
    for (const v of values) this.push(v);
  }
  push(v: number) {
    if (this.size === this.cells.length) {
      const bigger: (number | null)[] = Array(this.cells.length * 2).fill(null);
      for (let k = 0; k < this.size; k++) bigger[k] = this.cells[(this.front + k) % this.cells.length];
      this.cells = bigger;
      this.front = 0;
    }
    this.cells[(this.front + this.size) % this.cells.length] = v;
    this.size++;
  }
  shift() {
    const v = this.cells[this.front];
    this.cells[this.front] = null;
    this.front = (this.front + 1) % this.cells.length;
    this.size--;
    return v;
  }
}

export default function test(t: VizTestKit) {
  for (const seed of t.seeds(150)) {
    const rng = t.rng(seed);
    let state = t.init(t.sim.input.random(rng)) as S;
    const model = state.items.map((n) => n.value);
    let ring = new Ring(model);
    let impl: S["impl"] = "array";
    for (let step = 0; step < 30; step++) {
      const op = rng.pick(["enqueue", "enqueue", "enqueue", "dequeue", "dequeue", "peek", "use"]);
      if ((op === "dequeue" || op === "peek") && !model.length) continue;
      if (op === "enqueue" && model.length >= 10) continue;
      const x = rng.int(0, 15);
      const params: Record<string, unknown> = op === "enqueue" ? { x } : op === "use" ? { impl: rng.pick(["array", "array", "linked"]) } : {};
      const before = state;
      const out = t.run(state, op, params);
      const after = out.state as S;
      const where = `${op} ${JSON.stringify(params)} (${impl}) on [${model}]`;
      if (op === "enqueue") {
        model.push(x);
        ring.push(x);
      }
      if (op === "dequeue") {
        const v = model.shift();
        ring.shift();
        t.check(out.result === `dequeued ${v}`, `${where}: dequeue returns the oldest (${out.result})`);
      }
      if (op === "peek") t.check(out.result === `front is ${model[0]}`, `${where}: peek (${out.result})`);
      if (op === "use") {
        if (params.impl !== impl) ring = new Ring(model);
        impl = params.impl as S["impl"];
      }
      t.equal(after.items.map((n) => n.value), model, `${where}: items match the model`);
      const last = out.frames[out.frames.length - 1];
      t.equal(last.stacks?.[0]?.items, model, `${where}: the panel shows the queue`);
      if (impl === "array") {
        t.check(after.cap === ring.cells.length && after.front === ring.front, `${where}: cap ${after.cap} front ${after.front}, ring model cap ${ring.cells.length} front ${ring.front}`);
        t.equal(last.array, ring.cells, `${where}: the cells match the ring-buffer model`);
        t.check(last.pointers?.front === ring.front && (model.length ? last.pointers?.back === (ring.front + ring.size - 1) % ring.cells.length : last.pointers?.back === undefined), `${where}: front and back pointers`);
        if (before.impl === "array" && op !== "use") {
          let prev = out.frames[0].array as unknown[];
          for (const f of out.frames.slice(1)) {
            const now = f.array as unknown[];
            if (now.length === prev.length) {
              const diff = now.map((v, i) => (v !== prev[i] ? i : -1)).filter((i) => i >= 0);
              const marked = new Set([...(f.roles?.swap ?? []), ...(f.roles?.removed ?? [])]);
              t.check(diff.every((i) => marked.has(i)), `${where}: frame "${f.note}" only changes marked cells`);
            }
            prev = now;
          }
        }
      } else {
        t.equal(chainFromFront(last), [...model.map(String), "null"], `${where}: front -> ... -> null`);
        const back = Object.entries(last.graph!.badges ?? {}).find(([, b]) => names(b).includes("back"))?.[0];
        t.check(back === (after.items.at(-1)?.id ?? "null"), `${where}: back badge on the last node`);
      }
      state = after;
    }
  }

  // fixed cases: wrap-around and growth
  let s = t.init("1, 2, 3") as S;
  for (const op of ["dequeue", "dequeue"]) s = t.run(s, op).state as S;
  for (const x of [4, 5, 6]) s = t.run(s, "enqueue", { x }).state as S;
  t.check(s.front === 2 && s.cap === 4, "after two dequeues and three enqueues the 4-cell queue has wrapped");
  const grown = t.run(s, "enqueue", { x: 7 });
  t.check((grown.state as S).cap === 8 && (grown.state as S).front === 0, "a full wrapped queue grows to 8 with front 0");
  t.equal(grown.frames.at(-1)!.array, [3, 4, 5, 6, 7, null, null, null], "growing copies the queue in order");
  t.check(t.run(t.init(""), "dequeue", {}, true).error !== undefined, "dequeue on an empty queue is refused");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("dequeue-order", d, 40)) {
      const { steps } = q.data as { steps: { op: string; x?: number }[] };
      const line: number[] = [];
      const out: number[] = [];
      for (const st of steps) if (st.op === "enqueue") line.push(st.x!);
      else out.push(line.shift()!);
      out.push(...line);
      if (q.kind === "order") t.equal(q.answer, out.map(String), "dequeue-order (order)");
      else t.equal(q.answer, [out.join(" ")], "dequeue-order (text)");
    }
    for (const q of t.questions("next-slot", d, 40)) {
      const { cap, front, size } = q.data as { cap: number; front: number; size: number };
      t.equal(q.answer, (front + size) % cap, `next-slot cap=${cap} front=${front} size=${size}`);
      t.check((q.frame!.array as unknown[])[q.answer as number] === null, "next-slot answer is an empty cell");
    }
    for (const q of t.questions("front-after", d, 40)) {
      const { cap, front, start, steps } = q.data as { cap: number; front: number; start: number[]; steps: { op: string }[] };
      let f = front;
      let size = start.length;
      for (const st of steps) {
        if (st.op === "dequeue") {
          f = (f + 1) % cap;
          size--;
        } else size++;
        t.check(size >= 0 && size <= cap, "front-after never overflows or underflows");
      }
      t.equal(q.answer, f, `front-after cap=${cap}`);
    }
  }

  for (const text of ["", "5", "5, 8", "5, 8, 5"]) {
    const linked = t.run(t.init(text), "use", { impl: "linked" }).state;
    checkVarsMatchBadges(t, t.run(linked, "enqueue", { x: 9 }).frames, ["front", "back"], `enqueue on "${text}"`);
    if (text) checkVarsMatchBadges(t, t.run(linked, "dequeue").frames, ["front", "back"], `dequeue on "${text}"`);
  }
}
