import type { VizFrame } from "../../types.ts";
import type { VizTestKit } from "../../testkit.ts";
import { checkVarsMatchBadges } from "./_vars-check.ts";

/**
 * Circular linked list: after random op sequences the values read from the head equal a plain array model; the last
 * frame draws one ring (every node has exactly one next, and following next from the head visits every node once
 * and returns); the tail badge sits on the node whose next is the head; rotate and eliminate match a model written
 * here (the Josephus game simulated on an array); practice answers are recomputed independently.
 */

type N = { id: string; value: number };
type S = { ring: N[]; tail: number };
/** What a drawn node shows: its label (ids of repeated values differ, labels repeat). */
const shownAs = (f: VizFrame | undefined, id: string) => f?.graph?.nodes?.find((nd) => nd.id === id)?.label ?? id;
const FULL: Record<string, string> = { hd: "head", tl: "tail", h: "head", t: "tail" };
const names = (b?: string) => (b ? b.split(",").map((x) => FULL[x] ?? x) : []);
const badged = (f: VizFrame, name: string) => Object.entries(f.graph?.badges ?? {}).filter(([, b]) => names(b).includes(name)).map(([id]) => id);

/** Values seen following next from the head badge, until the walk returns to the head (or breaks). */
function ringWalk(f: VizFrame): { values: string[]; closed: boolean; oneNext: boolean } {
  const next = new Map<string, string>();
  let oneNext = true;
  for (const [a, b] of f.graph?.edges ?? []) {
    if (next.has(a)) oneNext = false;
    next.set(a, b);
  }
  const head = badged(f, "head")[0];
  const values: string[] = [];
  if (!head) return { values, closed: (f.graph?.edges ?? []).length === 0, oneNext };
  let at: string | undefined = head;
  const seen = new Set<string>();
  while (at !== undefined && !seen.has(at)) {
    seen.add(at);
    values.push(shownAs(f, at));
    at = next.get(at);
  }
  return { values, closed: at === head && seen.size === (f.graph?.nodes?.length ?? 0), oneNext };
}

/** Josephus on a plain array of values, counting from index 0. */
function josephus(vs: number[], k: number): { out: number[]; survivor: number } {
  const a = vs.slice();
  const out: number[] = [];
  let i = 0;
  while (a.length > 1) {
    i = (i + k - 1) % a.length;
    out.push(a.splice(i, 1)[0]);
    if (i === a.length) i = 0;
  }
  return { out, survivor: a[0] };
}

export default function test(t: VizTestKit) {
  for (const seed of t.seeds(140)) {
    const rng = t.rng(seed);
    let state = t.init(t.sim.input.random(rng)) as S;
    let model = state.ring.map((n) => n.value);
    for (let step = 0; step < 22; step++) {
      const op = rng.pick(["add-front", "add-back", "add-back", "remove-front", "rotate", "rotate", "find", "eliminate"]);
      const n = model.length;
      if (["remove-front", "rotate", "find"].includes(op) && !n) continue;
      if (op === "eliminate" && (n < 2 || rng.chance(0.7))) continue;
      if (op.startsWith("add") && n >= 10) continue;
      const x = rng.int(0, 12);
      const params: Record<string, unknown> = op === "rotate" ? { k: rng.int(1, 9) } : op === "eliminate" ? { k: rng.int(1, 6) } : op === "remove-front" ? {} : { x };
      const out = t.run(state, op, params);
      const after = out.state as S;
      const where = `${op} ${JSON.stringify(params)} on [${model}]`;
      if (op === "add-front") model = [x, ...model];
      if (op === "add-back") model = [...model, x];
      if (op === "remove-front") {
        t.check(out.result === `removed ${model[0]}`, `${where}: result ${out.result}`);
        model = model.slice(1);
      }
      if (op === "rotate") {
        const k = (params.k as number) % n;
        model = [...model.slice(k), ...model.slice(0, k)];
        t.check(out.result === `head is now ${model[0]}`, `${where}: result ${out.result}`);
      }
      if (op === "find") {
        const at = model.indexOf(x);
        t.check(out.result === (at < 0 ? "not found" : `found at ${at}`), `${where}: result ${out.result}`);
      }
      if (op === "eliminate") {
        const { out: gone, survivor } = josephus(model, params.k as number);
        t.check(out.result === `survivor ${survivor}, out ${gone.join(" ")}`, `${where}: result ${out.result}, expected survivor ${survivor}, out ${gone}`);
        model = [survivor];
      }
      const read = after.ring.map((_, k) => after.ring[(after.tail + 1 + k) % after.ring.length].value);
      t.equal(read, model, `${where}: values from the head match the model`);
      t.check(after.ring.length === 0 ? after.tail === -1 : after.tail >= 0 && after.tail < after.ring.length, `${where}: tail index valid`);
      t.check(new Set(after.ring.map((m) => m.id)).size === after.ring.length, `${where}: ids unique`);
      const last = out.frames[out.frames.length - 1];
      const walk = ringWalk(last);
      t.check(walk.oneNext, `${where}: one next pointer per node in the last frame`);
      t.check(walk.closed, `${where}: the last frame is one closed ring`);
      t.equal(walk.values, model.map(String), `${where}: the drawn ring from head`);
      if (model.length) {
        const tailId = badged(last, "tail")[0];
        const headId = badged(last, "head")[0];
        t.check((last.graph?.edges ?? []).some(([a, b]) => a === tailId && b === headId), `${where}: tail.next is head`);
      }
      for (const f of out.frames) {
        const deg = new Map<string, number>();
        for (const [a] of f.graph?.edges ?? []) deg.set(a, (deg.get(a) ?? 0) + 1);
        t.check([...deg.values()].every((c) => c <= 1), `${where}: frame "${f.note}" has one next per node`);
      }
      if (op === "rotate") t.check(out.frames.filter((f) => f.line === 3).length === params.k, `${where}: one frame per rotate step`);
      state = after;
    }
  }

  // fixed cases
  const solo = t.run(t.init(""), "add-back", { x: 4 });
  t.equal(solo.frames.at(-1)!.graph!.edges, [["4", "4"]], "a one-node ring points at itself");
  t.check(t.run(t.init("1, 2, 3, 4, 5, 6, 7"), "eliminate", { k: 3 }).result === "survivor 4, out 3 6 2 7 5 1", "Josephus n=7, k=3 leaves 4");
  t.check(t.run(t.init("1, 2, 3"), "rotate", { k: 3 }).result === "head is now 1", "rotating by the size changes nothing");
  t.equal(t.sim.snapshot!(t.init("3, 3, 8")), [3, 3, 8], "snapshot keeps duplicates");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("survivor", d, 40)) {
      const { values, k } = q.data as { values: number[]; k: number };
      const label = q.frame?.graph?.nodes?.find((nd) => nd.id === q.answer)?.label;
      t.equal(label, String(josephus(values, k).survivor), `survivor of ${values} k=${k}`);
    }
    for (const q of t.questions("head-after", d, 40)) {
      const { values, k } = q.data as { values: number[]; k: number };
      const label = q.frame?.graph?.nodes?.find((nd) => nd.id === q.answer)?.label;
      t.equal(label, String(values[k % values.length]), `head after rotate(${k}) of ${values}`);
    }
    for (const q of t.questions("after-ops", d, 40)) {
      const { values, ops } = q.data as { values: number[]; ops: { op: string; x?: number; k?: number }[] };
      let a = values.slice();
      for (const o of ops) {
        if (o.op === "addFront") a = [o.x!, ...a];
        else if (o.op === "addBack") a = [...a, o.x!];
        else if (o.op === "removeFront") a = a.slice(1);
        else {
          const k = o.k! % a.length;
          a = [...a.slice(k), ...a.slice(0, k)];
        }
      }
      t.equal(q.answer, [a.join(" ")], `after-ops from ${values}`);
    }
  }

  for (const text of ["", "5", "5, 8", "5, 8, 5"]) {
    const s0 = t.init(text);
    const runs = [t.run(s0, "add-front", { x: 9 }), t.run(s0, "add-back", { x: 9 }), ...(text ? [t.run(s0, "remove-front"), t.run(s0, "rotate", { k: 2 }), ...(text.includes(",") ? [t.run(s0, "eliminate", { k: 1 }), t.run(s0, "eliminate", { k: 2 })] : [])] : [])];
    for (const out of runs) {
      checkVarsMatchBadges(t, out.frames, ["head", "tail"], `"${text}" ${out.result ?? ""}`);
      // head is always tail.next: the drawn link out of the tail ends on the node vars calls the head
      out.frames.forEach((f, i) => {
        const tail = Object.entries(f.graph!.badges ?? {}).find(([, b]) => b.split(",").some((x) => x === "tail" || x === "tl"))?.[0];
        const next = f.graph!.edges?.find(([a]) => a === tail)?.[1];
        if (next) t.equal(String(f.vars!.head), `${f.graph!.nodes!.find((nd) => nd.id === next)!.label} (tail.next)`, `"${text}" ${out.result ?? ""}, frame ${i}: vars head is tail.next`);
      });
    }
    t.check(!runs.some((r) => r.frames.some((f) => f.note.includes("1th"))), "no 1th");
    if (!text) t.check(!runs[0].frames[0].note.includes("after the tail"), "an empty ring has no tail to insert after");
  }
}
