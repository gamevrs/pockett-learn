import type { VizFrame } from "../../types.ts";
import type { VizTestKit } from "../../testkit.ts";
import { checkVarsMatchBadges } from "./_vars-check.ts";

/**
 * Stack: after random op sequences (switching between array and linked) the items equal a plain array model and pop
 * always returns the model's last push (LIFO); the array variant keeps items in cells 0..size-1, top = size - 1, and a
 * power-of-two capacity that doubles exactly when a push finds it full, with array frames changing only marked cells;
 * the linked variant's last frame chains from top through every item to null; the side panel always shows the
 * model; practice answers are recomputed with code written here.
 */

type N = { id: string; value: number };
type S = { impl: "array" | "linked"; items: N[]; cap: number };
/** What a drawn node shows: its label (ids of repeated values differ, labels repeat). */
const shownAs = (f: VizFrame | undefined, id: string) => f?.graph?.nodes?.find((nd) => nd.id === id)?.label ?? id;

function chainFromTop(f: VizFrame): string[] {
  const g = f.graph!;
  const top = Object.entries(g.badges ?? {}).find(([, b]) => b.split(",").includes("top"))?.[0];
  const next = new Map((g.edges ?? []).map(([a, b]) => [a, b] as const));
  const out: string[] = [];
  for (let at = top, k = 0; at !== undefined && k < 20; at = next.get(at), k++) {
    out.push(shownAs(f, at));
    if (at === "null") break;
  }
  return out;
}

export default function test(t: VizTestKit) {
  for (const seed of t.seeds(150)) {
    const rng = t.rng(seed);
    let state = t.init(t.sim.input.random(rng)) as S;
    const model = state.items.map((n) => n.value);
    let impl: S["impl"] = "array";
    for (let step = 0; step < 25; step++) {
      const op = rng.pick(["push", "push", "push", "pop", "pop", "peek", "use"]);
      if ((op === "pop" || op === "peek") && !model.length) continue;
      if (op === "push" && model.length >= 10) continue;
      const x = rng.int(0, 15);
      const params: Record<string, unknown> = op === "push" ? { x } : op === "use" ? { impl: rng.pick(["array", "linked"]) } : {};
      const before = state;
      const out = t.run(state, op, params);
      const after = out.state as S;
      const where = `${op} ${JSON.stringify(params)} (${impl}) on [${model}]`;
      if (op === "push") model.push(x);
      if (op === "pop") t.check(out.result === `popped ${model.pop()}`, `${where}: pop returns the last push (${out.result})`);
      if (op === "peek") t.check(out.result === `top is ${model[model.length - 1]}`, `${where}: peek (${out.result})`);
      if (op === "use") impl = params.impl as S["impl"];
      t.equal(after.items.map((n) => n.value), model, `${where}: items match the model`);
      t.check(after.impl === impl, `${where}: implementation kept`);
      const last = out.frames[out.frames.length - 1];
      t.equal(last.stacks?.[0]?.items, model, `${where}: the panel shows the stack`);
      if (impl === "array") {
        const pow2 = after.cap >= 4 && (after.cap & (after.cap - 1)) === 0 && after.cap >= model.length;
        t.check(pow2, `${where}: capacity ${after.cap} is a power of two from 4 that fits`);
        if (op === "push" && before.impl === "array") t.check(after.cap === (before.items.length === before.cap ? before.cap * 2 : before.cap), `${where}: grows only when full`);
        if (op === "pop" || op === "peek") t.check(after.cap === before.cap, `${where}: pop never shrinks`);
        const arr = last.array as (number | null)[];
        t.equal(arr, [...model, ...Array(after.cap - model.length).fill(null)], `${where}: cells 0..size-1 hold the items, the rest are empty`);
        t.check(last.pointers?.top === model.length - 1, `${where}: top = size - 1`);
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
        t.equal(chainFromTop(last), [...model.slice().reverse().map(String), "null"], `${where}: top -> ... -> null`);
      }
      state = after;
    }
  }

  // fixed cases
  const grown = t.run(t.init("4, 17, 9, 25"), "push", { x: 1 });
  t.check(grown.result === "pushed 1, grew to 8" && (grown.state as S).cap === 8, `a full 4-cell array doubles (${grown.result})`);
  const linked = t.run(t.init(""), "use", { impl: "linked" });
  const pushed = t.run(linked.state, "push", { x: 7 });
  t.equal(chainFromTop(pushed.frames.at(-1)!), ["7", "null"], "a linked push onto empty makes top -> 7 -> null");
  t.check(t.run(t.init(""), "pop", {}, true).error !== undefined, "pop on an empty stack is refused");

  const simulate = (steps: { op: string; x?: number }[], start: number[] = []) => {
    const a = start.slice();
    const out: number[] = [];
    let cap = 4;
    while (cap < a.length) cap *= 2;
    for (const s of steps) {
      if (s.op === "push") {
        if (a.length === cap) cap *= 2;
        a.push(s.x!);
      } else out.push(a.pop()!);
    }
    return { a, out, cap };
  };
  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("pop-result", d, 40)) {
      const { a } = simulate((q.data as { steps: { op: string; x?: number }[] }).steps);
      t.equal(q.answer, a[a.length - 1], "pop-result is the top after the steps");
    }
    for (const q of t.questions("pop-order", d, 40)) {
      const data = q.data as { pushes?: number[]; steps?: { op: string; x?: number }[] };
      if (data.steps) t.equal(q.answer, [simulate(data.steps).out.join(" ")], "pop-order with interleaved pops");
      else t.equal(q.answer, data.pushes!.slice().reverse().map(String), "pop-order is the reverse of the pushes");
    }
    for (const q of t.questions("array-cells", d, 40)) {
      const { start, steps, ask } = q.data as { start: number[]; steps: { op: string; x?: number }[]; ask: string };
      const { a, cap } = simulate(steps, start);
      t.equal(q.answer, ask === "capacity" ? cap : a.length - 1, `array-cells ${ask}`);
    }
  }

  for (const text of ["", "5", "5, 8", "5, 8, 5"]) {
    const linked = t.run(t.init(text), "use", { impl: "linked" }).state;
    checkVarsMatchBadges(t, t.run(linked, "push", { x: 9 }).frames, ["top"], `push on "${text}"`);
    if (text) checkVarsMatchBadges(t, t.run(linked, "pop").frames, ["top"], `pop on "${text}"`);
  }
}
