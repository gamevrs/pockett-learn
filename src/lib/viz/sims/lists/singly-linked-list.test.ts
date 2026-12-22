import type { VizFrame } from "../../types.ts";
import type { VizTestKit } from "../../testkit.ts";
import { checkVarsMatchBadges } from "./_vars-check.ts";

/**
 * Singly linked list: after random op sequences the list equals a plain array model, node ids are unique and read as
 * their values, every frame draws at most one next pointer per node, the last frame's chain from head spells the
 * model and ends at null, head/tail badges sit on the right nodes, walk lengths match the pointer steps the op needs,
 * and practice answers match code written here.
 */

type N = { id: string; value: number };
type S = { nodes: N[]; useTail: boolean };
/** What a drawn node shows: its label (ids of repeated values differ, labels repeat). */
const shownAs = (f: VizFrame | undefined, id: string) => f?.graph?.nodes?.find((nd) => nd.id === id)?.label ?? id;
const FULL: Record<string, string> = { hd: "head", tl: "tail", h: "head", t: "tail" };

const badgeNames = (b: string | undefined) => (b ? b.split(",").map((x) => FULL[x] ?? x) : []);

/** Follow next pointers from the node badged head; returns the labels seen, ending with "null" if reached. */
function walkFromHead(f: VizFrame): string[] {
  const g = f.graph!;
  const head = Object.entries(g.badges ?? {}).find(([, b]) => badgeNames(b).includes("head"))?.[0];
  if (!head) return ["(no head)"];
  const out: string[] = [];
  const next = new Map<string, string>();
  for (const [a, b] of g.edges ?? []) next.set(a, b);
  let at: string | undefined = head;
  const seen = new Set<string>();
  while (at !== undefined && !seen.has(at)) {
    seen.add(at);
    out.push(shownAs(f, at));
    if (at === "null") break;
    at = next.get(at);
  }
  return out;
}

const outDegreeOk = (f: VizFrame) => {
  const count = new Map<string, number>();
  for (const [a] of f.graph?.edges ?? []) count.set(a, (count.get(a) ?? 0) + 1);
  return [...count].every(([id, c]) => id !== "null" && c <= 1);
};

export default function test(t: VizTestKit) {
  for (const seed of t.seeds(140)) {
    const rng = t.rng(seed);
    let state = t.init(t.sim.input.random(rng)) as S;
    const model = state.nodes.map((n) => n.value);
    let useTail = true;
    for (let step = 0; step < 25; step++) {
      const op = rng.pick(["add-front", "add-back", "add-at", "add-at", "remove-front", "remove-back", "remove-at", "remove-at", "find", "reverse", "tail-pointer"]);
      const n = model.length;
      if (["remove-front", "remove-back", "remove-at", "find", "reverse"].includes(op) && !n) continue;
      if (op.startsWith("add") && n >= 10) continue;
      const x = rng.int(0, 12); // small values, so duplicates happen
      const params: Record<string, unknown> =
        op === "add-at" ? { i: rng.int(0, n), x } : op === "remove-at" ? { i: rng.int(0, n - 1) } : op === "find" ? { x } : op === "tail-pointer" ? { on: rng.chance(0.5) } : op.startsWith("add") ? { x } : {};
      const out = t.run(state, op, params);
      const after = out.state as S;
      const where = `${op} ${JSON.stringify(params)} on [${model}]`;
      let steps = -1;
      if (op === "add-front") model.unshift(x);
      if (op === "add-back") {
        steps = useTail || n === 0 ? 0 : n - 1;
        t.check(out.result === (steps === 0 ? "added at back, no walk" : `added at back after ${steps} steps`), `${where}: result ${out.result}`);
        model.push(x);
      }
      if (op === "add-at") {
        steps = Math.max(0, (params.i as number) - 1);
        model.splice(params.i as number, 0, x);
      }
      if (op === "remove-front") t.check(out.result === `removed ${model.shift()}`, `${where}: result ${out.result}`);
      if (op === "remove-back") {
        steps = Math.max(0, n - 2);
        t.check(out.result === `removed ${model.pop()} after ${steps} steps`, `${where}: result ${out.result}`);
      }
      if (op === "remove-at") {
        steps = Math.max(0, (params.i as number) - 1);
        t.check(out.result === `removed ${model.splice(params.i as number, 1)[0]}`, `${where}: result ${out.result}`);
      }
      if (op === "find") {
        const at = model.indexOf(x);
        t.check(out.result === (at < 0 ? "not found" : `found at ${at}`), `${where}: result ${out.result}`);
      }
      if (op === "reverse") model.reverse();
      if (op === "tail-pointer") useTail = params.on as boolean;

      t.equal(after.nodes.map((m) => m.value), model, `${where}: values match the model`);
      t.check(after.useTail === useTail, `${where}: tail flag kept`);
      t.check(new Set(after.nodes.map((m) => m.id)).size === after.nodes.length, `${where}: node ids are unique`);
      t.check(after.nodes.every((m) => m.id.split("#")[0] === String(m.value)), `${where}: ids start with their values`);
      t.check(out.frames.every(outDegreeOk), `${where}: every frame has at most one next pointer per node`);
      const last = out.frames[out.frames.length - 1];
      t.equal(walkFromHead(last), [...model.map(String), "null"], `${where}: the last frame's chain from head`);
      const tailBadge = Object.entries(last.graph!.badges ?? {}).find(([, b]) => badgeNames(b).includes("tail"))?.[0];
      t.check(useTail ? tailBadge === (after.nodes.at(-1)?.id ?? "null") : tailBadge === undefined, `${where}: tail badge ${tailBadge}`);
      // the walk: frames that move a walking pointer (an edge lit into a compare node) = pointer steps the op needs
      if (steps >= 0 && op !== "add-front") {
        const walked = out.frames.filter((f) => (f.graph?.activeEdges?.length ?? 0) > 0 && (f.graph?.roles?.compare?.length ?? 0) > 0 && f.graph!.activeEdges!.some(([, b]) => f.graph!.roles!.compare!.includes(b))).length;
        t.check(walked === steps, `${where}: ${walked} walking frames, ${steps} steps expected`);
      }
      state = after;
    }
  }

  // fixed cases
  const dup = t.init("7, 2, 7, 7") as S;
  t.check(new Set(dup.nodes.map((n) => n.id)).size === 4, "duplicate values get distinct ids");
  const empty = t.init("") as S;
  const one = t.run(empty, "add-back", { x: 5 });
  t.equal(walkFromHead(one.frames.at(-1)!), ["5", "null"], "add-back on an empty list makes a one-node list");
  const gone = t.run(t.init("9"), "remove-back");
  t.equal(walkFromHead(gone.frames.at(-1)!), ["null"], "removing the only node leaves head at null");
  t.check(t.run(t.init("1, 2"), "add-at", { i: 3, x: 5 }, true).error !== undefined, "add past the end is refused");
  t.equal(t.sim.snapshot!(t.run(t.init("1, 2, 3"), "reverse").state), [3, 2, 1], "reverse snapshot");

  // practice, recomputed
  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("steps", d, 40)) {
      const { values, op, useTail } = q.data as { values: number[]; op: string; useTail: boolean };
      const n = values.length;
      const m = /^(\w+)\((\d*)/.exec(op)!;
      const arg = Number(m[2]);
      const want = m[1] === "addBack" ? (useTail ? 0 : n - 1) : m[1] === "addAt" || m[1] === "removeAt" ? arg - 1 : m[1] === "removeBack" ? n - 2 : values.indexOf(arg);
      t.equal(q.answer, want, `steps for ${op} on ${values} (tail ${useTail})`);
    }
    for (const q of t.questions("after-ops", d, 40)) {
      const { values, ops } = q.data as { values: number[]; ops: { op: string; i?: number; x?: number }[] };
      const a = values.slice();
      for (const o of ops) {
        if (o.op === "addFront") a.splice(0, 0, o.x!);
        else if (o.op === "addBack") a.splice(a.length, 0, o.x!);
        else if (o.op === "removeFront") a.splice(0, 1);
        else if (o.op === "removeBack") a.splice(a.length - 1, 1);
        else if (o.op === "addAt") a.splice(o.i!, 0, o.x!);
        else a.splice(o.i!, 1);
      }
      t.equal(q.answer, [a.join(" ")], `after-ops from ${values}`);
    }
    for (const q of t.questions("reverse-pointers", d, 40)) {
      const { values, k, which } = q.data as { values: number[]; k: number; which: string };
      // run the reverse loop k times on index-based "pointers"
      const next = values.map((_, i) => (i + 1 < values.length ? i + 1 : -1));
      let prev = -1;
      let cur = 0;
      for (let r = 0; r < k; r++) {
        const nx = next[cur];
        next[cur] = prev;
        prev = cur;
        cur = nx;
      }
      const at = which === "prev" ? prev : cur;
      const label = q.frame?.graph?.nodes?.find((nd) => nd.id === q.answer)?.label;
      t.equal(label, at < 0 ? "null" : String(values[at]), `reverse-pointers ${which} after ${k} on ${values}`);
    }
  }

  for (const text of ["", "5", "5, 8", "5, 8, 5"]) {
    const n = text ? text.split(", ").length : 0;
    const s0 = t.init(text);
    for (const [op, params] of [["add-front", { x: 9 }], ["add-back", { x: 9 }], ["add-at", { i: n, x: 9 }]] as const) checkVarsMatchBadges(t, t.run(s0, op, params).frames, ["head", "tail"], `${op} on "${text}"`);
    if (n) for (const [op, params] of [["remove-front", {}], ["remove-back", {}], ["remove-at", { i: n - 1 }]] as const) checkVarsMatchBadges(t, t.run(s0, op, params).frames, ["head", "tail"], `${op} on "${text}"`);
  }
  const noTail = t.run(t.init("5"), "tail-pointer", { on: false }).state;
  t.check(!t.run(noTail, "remove-back").frames.some((f) => f.note.includes("tail both")), "without a tail pointer, removing the last node doesn't set tail");
}
