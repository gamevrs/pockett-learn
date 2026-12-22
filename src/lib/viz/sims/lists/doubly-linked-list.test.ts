import type { VizFrame } from "../../types.ts";
import type { VizTestKit } from "../../testkit.ts";
import { checkVarsMatchBadges } from "./_vars-check.ts";

/**
 * Doubly linked list: after random op sequences the list equals a plain array model; the last frame draws exactly
 * the expected next and prev links (with head.prev and tail.next at the two nulls) and head/tail badges on the ends;
 * no frame gives a node more than two outgoing pointers; walks start at the nearer end and take min(i, n - 1 - i)
 * steps; practice answers match code written here.
 */

type N = { id: string; value: number };
type S = { nodes: N[] };
const FULL: Record<string, string> = { hd: "head", tl: "tail", h: "head", t: "tail" };
const names = (b?: string) => (b ? b.split(",").map((x) => FULL[x] ?? x) : []);

function expectedLinks(nodes: N[]): string[] {
  const out: string[] = [];
  for (let i = 0; i + 1 < nodes.length; i++) out.push(`${nodes[i].id}>${nodes[i + 1].id}`, `${nodes[i + 1].id}>${nodes[i].id}`);
  if (nodes.length) out.push(`${nodes[0].id}>null-l`, `${nodes[nodes.length - 1].id}>null`);
  return out.sort();
}
const drawnLinks = (f: VizFrame) => (f.graph?.edges ?? []).map(([a, b]) => `${a}>${b}`).sort();
const badged = (f: VizFrame, name: string) => Object.entries(f.graph?.badges ?? {}).filter(([, b]) => names(b).includes(name)).map(([id]) => id);

export default function test(t: VizTestKit) {
  for (const seed of t.seeds(140)) {
    const rng = t.rng(seed);
    let state = t.init(t.sim.input.random(rng)) as S;
    const model = state.nodes.map((n) => n.value);
    for (let step = 0; step < 25; step++) {
      const op = rng.pick(["add-front", "add-back", "add-at", "add-at", "add-at", "remove-front", "remove-back", "remove-at", "remove-at", "remove-at", "find"]);
      const n = model.length;
      if ((op.startsWith("remove") || op === "find") && !n) continue;
      if (op.startsWith("add") && n >= 10) continue;
      const x = rng.int(0, 12);
      const params: Record<string, unknown> = op === "add-at" ? { i: rng.int(0, n), x } : op === "remove-at" ? { i: rng.int(0, n - 1) } : op === "remove-front" || op === "remove-back" ? {} : { x };
      const out = t.run(state, op, params);
      const after = out.state as S;
      const where = `${op} ${JSON.stringify(params)} on [${model}]`;
      const i = params.i as number;
      let steps = -1;
      if (op === "add-front") model.unshift(x);
      if (op === "add-back") model.push(x);
      if (op === "add-at") {
        if (i > 0 && i < n) steps = Math.min(i, n - 1 - i);
        t.check(out.result === (i === 0 ? "added at front" : i === n ? "added at back" : `added at ${i}, walked ${steps} from the ${i <= n - 1 - i ? "head" : "tail"}`), `${where}: result ${out.result}`);
        model.splice(i, 0, x);
      }
      if (op === "remove-front") t.check(out.result === `removed ${model.shift()}`, `${where}: result ${out.result}`);
      if (op === "remove-back") t.check(out.result === `removed ${model.pop()}`, `${where}: result ${out.result}`);
      if (op === "remove-at") {
        if (i > 0 && i < n - 1) steps = Math.min(i, n - 1 - i);
        const v = model.splice(i, 1)[0];
        t.check(out.result === (steps < 0 ? `removed ${v}` : `removed ${v}, walked ${steps} from the ${i <= n - 1 - i ? "head" : "tail"}`), `${where}: result ${out.result}`);
      }
      if (op === "find") {
        const at = model.indexOf(x);
        t.check(out.result === (at < 0 ? "not found" : `found at ${at}`), `${where}: result ${out.result}`);
      }
      t.equal(after.nodes.map((m) => m.value), model, `${where}: values match the model`);
      t.check(new Set(after.nodes.map((m) => m.id)).size === after.nodes.length && after.nodes.every((m) => m.id.split("#")[0] === String(m.value)), `${where}: ids unique and start with their values`);
      const last = out.frames[out.frames.length - 1];
      t.equal(drawnLinks(last), expectedLinks(after.nodes), `${where}: the last frame draws exactly the next and prev links`);
      t.equal(badged(last, "head"), [after.nodes[0]?.id ?? "null"], `${where}: head badge`);
      t.equal(badged(last, "tail"), [after.nodes.at(-1)?.id ?? "null"], `${where}: tail badge`);
      for (const f of out.frames) {
        const deg = new Map<string, number>();
        for (const [a] of f.graph?.edges ?? []) deg.set(a, (deg.get(a) ?? 0) + 1);
        t.check([...deg].every(([id, c]) => !id.startsWith("null") && c <= 2), `${where}: frame "${f.note}" gives no node more than next and prev`);
      }
      if (steps >= 0) {
        const walk = out.frames.filter((f) => f.line === 4);
        t.check(walk.length === steps + 1, `${where}: ${walk.length - 1} walk steps, expected ${steps}`);
        const startId = (walk[0]?.graph?.roles?.compare ?? [])[0];
        const fromHead = i <= n - 1 - i;
        t.check(startId === state.nodes[fromHead ? 0 : n - 1].id, `${where}: the walk starts at the ${fromHead ? "head" : "tail"}`);
        t.check((walk.at(-1)?.graph?.roles?.compare ?? [])[0] === state.nodes[i].id, `${where}: the walk ends on index ${i}`);
      }
      state = after;
    }
  }

  // fixed cases
  const one = t.run(t.init(""), "add-front", { x: 5 });
  t.equal(drawnLinks(one.frames.at(-1)!), ["5>null", "5>null-l"], "a one-node list points both ways at null");
  const cleared = t.run(t.init("9"), "remove-back");
  t.equal(drawnLinks(cleared.frames.at(-1)!), [], "an empty list draws no links");
  const back = t.run(t.init("1, 2, 3, 4, 5, 6, 7"), "remove-at", { i: 5 });
  t.check(back.result === "removed 6, walked 1 from the tail", `index 5 of 7 walks from the tail (${back.result})`);
  t.equal(t.sim.snapshot!(t.init("4, 4, 9")), [4, 4, 9], "snapshot keeps duplicates");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("walk-steps", d, 40)) {
      const { n, i, ask } = q.data as { n: number; i: number; ask: string };
      const fromHead = i;
      const fromTail = n - 1 - i;
      t.equal(q.answer, ask === "singly" ? i - 1 : fromHead < fromTail ? fromHead : fromTail, `walk-steps ${ask} n=${n} i=${i}`);
    }
    for (const q of t.questions("rewired", d, 40)) {
      const { values, i, ask } = q.data as { values: number[]; i: number; ask: string };
      // the node whose pointer changes, by position
      const pos = ask === "remove-prev" ? i + 1 : ask === "remove-next" ? i - 1 : ask === "add-next" ? i - 1 : i;
      const label = q.frame?.graph?.nodes?.find((nd) => nd.id === q.answer)?.label;
      t.equal(label, String(values[pos]), `rewired ${ask} i=${i} on ${values}`);
    }
    for (const q of t.questions("after-ops", d, 40)) {
      const { values, ops, backwards } = q.data as { values: number[]; ops: { op: string; i?: number; x?: number }[]; backwards: boolean };
      let a = values.slice();
      for (const o of ops) {
        if (o.op === "addFront") a = [o.x!, ...a];
        else if (o.op === "addBack") a = [...a, o.x!];
        else if (o.op === "removeFront") a = a.slice(1);
        else if (o.op === "removeBack") a = a.slice(0, -1);
        else if (o.op === "addAt") a = [...a.slice(0, o.i), o.x!, ...a.slice(o.i)];
        else a = [...a.slice(0, o.i), ...a.slice(o.i! + 1)];
      }
      t.equal(q.answer, [(backwards ? a.reverse() : a).join(" ")], `after-ops from ${values}`);
    }
  }

  for (const text of ["", "5", "5, 8", "5, 8, 5"]) {
    const n = text ? text.split(", ").length : 0;
    const s0 = t.init(text);
    for (const [op, params] of [["add-front", { x: 9 }], ["add-back", { x: 9 }], ["add-at", { i: n, x: 9 }]] as const) checkVarsMatchBadges(t, t.run(s0, op, params).frames, ["head", "tail"], `${op} on "${text}"`);
    if (n) for (const [op, params] of [["remove-front", {}], ["remove-back", {}], ["remove-at", { i: n - 1 }]] as const) checkVarsMatchBadges(t, t.run(s0, op, params).frames, ["head", "tail"], `${op} on "${text}"`);
  }
}
