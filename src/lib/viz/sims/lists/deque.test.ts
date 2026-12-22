import type { VizFrame } from "../../types.ts";
import type { VizTestKit } from "../../testkit.ts";
import { checkVarsMatchBadges } from "./_vars-check.ts";

/**
 * Deque: after random op sequences (switching between circular array and doubly linked list) the items equal a plain
 * array model and each remove returns the right end. On the array, the cells equal a ring-buffer model kept here
 * (addFirst steps front back with wrap-around, removeLast shrinks size, growth copies in order to front = 0), and
 * array frames change only marked cells; on the linked list, the last frame draws exactly the next and prev links;
 * the panel shows the model; practice answers are recomputed independently.
 */

type N = { id: string; value: number };
type S = { impl: "array" | "linked"; items: N[]; cap: number; front: number };
const FULL: Record<string, string> = { frt: "front", bk: "back", f: "front", b: "back" };
const names = (b?: string) => (b ? b.split(",").map((x) => FULL[x] ?? x) : []);
const badged = (f: VizFrame, name: string) => Object.entries(f.graph?.badges ?? {}).filter(([, b]) => names(b).includes(name)).map(([id]) => id);

class Ring {
  cells: (number | null)[];
  front = 0;
  size = 0;
  constructor(values: number[]) {
    let cap = 4;
    while (cap < values.length) cap *= 2;
    this.cells = Array(cap).fill(null);
    for (const v of values) this.addLast(v);
  }
  private grow() {
    if (this.size < this.cells.length) return;
    const bigger: (number | null)[] = Array(this.cells.length * 2).fill(null);
    for (let k = 0; k < this.size; k++) bigger[k] = this.cells[(this.front + k) % this.cells.length];
    this.cells = bigger;
    this.front = 0;
  }
  addLast(v: number) {
    this.grow();
    this.cells[(this.front + this.size) % this.cells.length] = v;
    this.size++;
  }
  addFirst(v: number) {
    this.grow();
    this.front = (this.front + this.cells.length - 1) % this.cells.length;
    this.cells[this.front] = v;
    this.size++;
  }
  removeFirst() {
    this.cells[this.front] = null;
    this.front = (this.front + 1) % this.cells.length;
    this.size--;
  }
  removeLast() {
    this.cells[(this.front + this.size - 1) % this.cells.length] = null;
    this.size--;
  }
}

function expectedLinks(nodes: N[]): string[] {
  const out: string[] = [];
  for (let i = 0; i + 1 < nodes.length; i++) out.push(`${nodes[i].id}>${nodes[i + 1].id}`, `${nodes[i + 1].id}>${nodes[i].id}`);
  if (nodes.length) out.push(`${nodes[0].id}>null-l`, `${nodes[nodes.length - 1].id}>null`);
  return out.sort();
}

export default function test(t: VizTestKit) {
  for (const seed of t.seeds(150)) {
    const rng = t.rng(seed);
    let state = t.init(t.sim.input.random(rng)) as S;
    let model = state.items.map((n) => n.value);
    let ring = new Ring(model);
    let impl: S["impl"] = "array";
    for (let step = 0; step < 30; step++) {
      const op = rng.pick(["add-first", "add-last", "add-first", "add-last", "remove-first", "remove-last", "peek", "use"]);
      if ((op.startsWith("remove") || op === "peek") && !model.length) continue;
      if (op.startsWith("add") && model.length >= 10) continue;
      const x = rng.int(0, 15);
      const params: Record<string, unknown> = op.startsWith("add") ? { x } : op === "use" ? { impl: rng.pick(["array", "array", "linked"]) } : op === "peek" ? { end: rng.pick(["first", "last"]) } : {};
      const before = state;
      const out = t.run(state, op, params);
      const after = out.state as S;
      const where = `${op} ${JSON.stringify(params)} (${impl}) on [${model}]`;
      if (op === "add-first") {
        model = [x, ...model];
        ring.addFirst(x);
      }
      if (op === "add-last") {
        model = [...model, x];
        ring.addLast(x);
      }
      if (op === "remove-first") {
        t.check(out.result === `removed ${model[0]}`, `${where}: result ${out.result}`);
        model = model.slice(1);
        ring.removeFirst();
      }
      if (op === "remove-last") {
        t.check(out.result === `removed ${model[model.length - 1]}`, `${where}: result ${out.result}`);
        model = model.slice(0, -1);
        ring.removeLast();
      }
      if (op === "peek") t.check(out.result === `${params.end} is ${params.end === "first" ? model[0] : model[model.length - 1]}`, `${where}: peek ${out.result}`);
      if (op === "use") {
        if (params.impl !== impl) ring = new Ring(model);
        impl = params.impl as S["impl"];
      }
      t.equal(after.items.map((n) => n.value), model, `${where}: items match the model`);
      const last = out.frames[out.frames.length - 1];
      t.equal(last.stacks?.[0]?.items, model, `${where}: the panel shows the deque`);
      if (impl === "array") {
        t.check(after.cap === ring.cells.length && after.front === ring.front, `${where}: cap ${after.cap} front ${after.front} vs ring ${ring.cells.length} ${ring.front}`);
        t.equal(last.array, ring.cells, `${where}: cells match the ring model`);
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
        t.equal((last.graph?.edges ?? []).map(([a, b]) => `${a}>${b}`).sort(), expectedLinks(after.items), `${where}: exact next and prev links`);
        t.equal(badged(last, "front"), [after.items[0]?.id ?? "null"], `${where}: front badge`);
        t.equal(badged(last, "back"), [after.items.at(-1)?.id ?? "null"], `${where}: back badge`);
      }
      state = after;
    }
  }

  // fixed cases
  const wrapped = t.run(t.init("20, 8, 35"), "add-first", { x: 1 });
  t.check((wrapped.state as S).front === 3, "addFirst from front 0 wraps to the last cell");
  t.equal(wrapped.frames.at(-1)!.array, [20, 8, 35, 1], "the new front sits in cell 3");
  const grown = t.run(wrapped.state, "add-last", { x: 9 });
  t.equal(grown.frames.at(-1)!.array, [1, 20, 8, 35, 9, null, null, null], "growing unwraps the deque in order");

  const apply = (start: number[], steps: { op: string; x?: number }[]) => {
    let a = start.slice();
    for (const s of steps) {
      if (s.op === "addFirst") a.unshift(s.x!);
      else if (s.op === "addLast") a.push(s.x!);
      else if (s.op === "removeFirst") a.shift();
      else a.pop();
      a = a.slice();
    }
    return a;
  };
  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("after-ops", d, 40)) {
      const { start, steps } = q.data as { start: number[]; steps: { op: string; x?: number }[] };
      const a = apply(start, steps);
      t.equal(q.answer, [a.length ? a.join(" ") : "none"], `after-ops from ${start}`);
    }
    for (const q of t.questions("write-cell", d, 40)) {
      const { cap, front, size, first } = q.data as { cap: number; front: number; size: number; first: boolean };
      t.equal(q.answer, first ? (front + cap - 1) % cap : (front + size) % cap, `write-cell first=${first}`);
      t.check((q.frame!.array as unknown[])[q.answer as number] === null, "write-cell answer is an empty cell");
    }
    for (const q of t.questions("as-stack-or-queue", d, 40)) {
      const data = q.data as { as?: string; add?: string; start?: number[]; steps?: { op: string; x?: number }[]; end?: string };
      if (data.steps) {
        const a = apply(data.start!, data.steps);
        t.equal(q.answer, data.end === "removeFirst" ? a[0] : a[a.length - 1], "as-stack-or-queue: the remove's value");
      } else {
        const same = data.add === "addFirst" ? "removeFirst" : "removeLast";
        const other = data.add === "addFirst" ? "removeLast" : "removeFirst";
        t.equal(q.options?.[q.answer as number], data.as === "stack" ? same : other, `as ${data.as} with ${data.add}`);
      }
    }
  }

  for (const text of ["", "5", "5, 8", "5, 8, 5"]) {
    const linked = t.run(t.init(text), "use", { impl: "linked" }).state;
    for (const [op, params] of [["add-first", { x: 9 }], ["add-last", { x: 9 }], ["remove-first", {}], ["remove-last", {}]] as const)
      if (text || op.startsWith("add")) checkVarsMatchBadges(t, t.run(linked, op, params).frames, ["front", "back"], `${op} on "${text}"`);
  }
  // the back arrow stays on the back item while front steps back (index 2, not one before it)
  const step = t.run(t.init("20, 8, 35"), "add-first", { x: 1 }).frames.find((f) => f.note.includes("steps back"))!;
  t.equal(step.pointers, { front: 3, back: 2 }, "add-first: only front moves");
}
