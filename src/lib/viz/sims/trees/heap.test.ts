import type { VizTestKit } from "../../testkit.ts";

/**
 * Heap: after random op sequences the heap property holds, the items are the model's multiset, the root is the
 * min (or max), and the array equals an independent heap written here. Frames: the tree always draws the array, and
 * between frames only cells marked swap change (or one slot is added or dropped). Practice answers are recomputed.
 */

type Order = "min" | "max";
type S = { order: Order; a: number[]; source: number[] };

const better = (o: Order, x: number, y: number) => (o === "min" ? x < y : x > y);
const isHeap = (a: number[], o: Order) => a.every((v, i) => i === 0 || !better(o, v, a[Math.floor((i - 1) / 2)]));

/** Independent heap: recursive sift-down, iterative sift-up, Floyd build. Ties keep the parent; the left child wins ties. */
function down(a: number[], i: number, o: Order): number {
  const l = 2 * i + 1;
  const r = 2 * i + 2;
  let best = i;
  if (l < a.length && better(o, a[l], a[best])) best = l;
  if (r < a.length && better(o, a[r], a[best]) && better(o, a[r], a[l])) best = r;
  if (best === i) return 0;
  const tmp = a[i];
  a[i] = a[best];
  a[best] = tmp;
  return 1 + down(a, best, o);
}
function build(list: number[], o: Order) {
  const a = list.slice();
  let swaps = 0;
  for (let i = Math.floor(a.length / 2) - 1; i >= 0; i--) swaps += down(a, i, o);
  return { a, swaps };
}
function push(a0: number[], x: number, o: Order) {
  const a = [...a0, x];
  let i = a.length - 1;
  let swaps = 0;
  while (i > 0) {
    const p = Math.floor((i - 1) / 2);
    if (!better(o, a[i], a[p])) break;
    [a[i], a[p]] = [a[p], a[i]];
    i = p;
    swaps++;
  }
  return { a, swaps };
}
function pop(a0: number[], o: Order) {
  const a = a0.slice(0, -1);
  if (a.length) a[0] = a0[a0.length - 1];
  const swaps = down(a, 0, o);
  return { a, swaps, top: a0[0] };
}
const sorted = (a: number[]) => a.slice().sort((x, y) => x - y);

export default function test(t: VizTestKit) {
  // Build with an empty list makes an empty heap (an empty text param is a value, not "use the default")
  {
    const out = t.run(t.init("5, 3, 8"), "build", { list: "" });
    t.equal((out.state as { a: number[] }).a, [], "build from an empty list gives an empty heap");
  }
  for (const seed of t.seeds(140)) {
    const rng = t.rng(seed);
    const text = t.sim.input.random(rng);
    let state = t.init(text) as S;
    const input = text.split(/[\s,]+/).filter(Boolean).map(Number);
    let ref = build(input, "min").a;
    let order: Order = "min";
    t.equal(state.a, ref, `init of ${text} is the bottom-up min-heap`);
    for (let step = 0; step < 25; step++) {
      const op = rng.pick(["insert", "insert", "remove", "remove", "build", "flip"]);
      if (op === "remove" && !state.a.length) continue;
      let params: Record<string, unknown> = {};
      const before = state.a;
      if (op === "insert") {
        if (state.a.length >= 31) continue;
        params = { x: rng.int(0, 30) };
        const r = push(ref, params.x as number, order);
        ref = r.a;
      } else if (op === "remove") {
        const r = pop(ref, order);
        ref = r.a;
      } else if (op === "build") {
        const list = Array.from({ length: rng.int(1, 12) }, () => rng.int(0, 40));
        order = rng.pick(["min", "max"] as const);
        params = { list: list.join(", "), order };
        const r = build(list, order);
        ref = r.a;
      } else {
        order = order === "min" ? "max" : "min";
        ref = build(ref, order).a;
      }
      const out = t.run(state, op, params);
      const after = out.state as S;
      t.check(after.order === order, `${op}: order is ${order}`);
      t.check(isHeap(after.a, order), `after ${op} the ${order}-heap property holds: ${after.a}`);
      t.equal(after.a, ref, `after ${op} ${JSON.stringify(params)} the array equals the reference`);
      if (op === "remove") {
        t.check(out.result?.startsWith(`removed ${order === "min" ? Math.min(...before) : Math.max(...before)}`), `remove takes the ${order} (${out.result})`);
        t.equal(sorted(after.a), sorted(before).slice(order === "min" ? 1 : 0, order === "min" ? undefined : -1), "remove drops exactly the root's value");
      }
      if (op === "insert") t.equal(sorted(after.a), sorted([...before, params.x as number]), "insert adds exactly x");
      // frames: the tree draws the array; only swap-marked cells change; the swap count in the result is honest
      let prev: number[] = before;
      let swapFrames = 0;
      for (const f of out.frames) {
        const a = f.array as number[];
        t.equal(f.tree?.nodes?.map((n) => Number(n.label)), a, `${op}: the tree draws the array`);
        t.check(f.tree?.nodes?.every((n, i) => i === 0 || n.parent === `h${Math.floor((i - 1) / 2)}`), `${op}: node i hangs under (i - 1) // 2`);
        if (op === "build" || op === "flip") {
          // the first frame shows the list as given
          if (f === out.frames[0]) {
            t.equal(a, op === "build" ? (params.list as string).split(/[\s,]+/).filter(Boolean).map(Number) : before, `${op} starts from the list`);
            prev = a;
            continue;
          }
        }
        if (a.length === prev.length) {
          const diff = a.map((v, i) => (v !== prev[i] ? i : -1)).filter((i) => i >= 0);
          if (diff.length) {
            swapFrames++;
            t.check(diff.length === 2 && f.roles?.swap?.slice().sort((x, y) => x - y).join() === diff.join(), `${op}: only the marked pair changes (${diff} vs ${f.roles?.swap})`);
          }
        } else if (a.length === prev.length + 1) t.check(f.roles?.swap?.join() === String(a.length - 1) && a.slice(0, -1).join() === prev.join(), `${op}: append marks the new slot`);
        else if (a.length === prev.length - 1) t.check(a.length === 0 || (a[0] === prev[prev.length - 1] && a.slice(1).join() === prev.slice(1, -1).join() && f.roles?.swap?.join() === "0"), `${op}: the last item moves to the root`);
        else t.check(false, `${op}: the array changed size by more than one`);
        prev = a;
      }
      const m = out.result?.match(/(\d+) swaps?\)/);
      if (m) t.check(Number(m[1]) === swapFrames, `${op}: the swap count ${m[1]} matches the swap frames ${swapFrames}`);
      state = after;
    }
  }
  // fixed cases
  t.equal((t.init("1, 2, 3, 4, 5, 6, 7") as S).a, [1, 2, 3, 4, 5, 6, 7], "a sorted list is already a min-heap");
  const rev = t.run(t.init(""), "build", { list: "70, 60, 50, 40, 30, 20, 10", order: "min" });
  t.check(rev.result === "built a min-heap (4 swaps)", `reverse sorted 7 items: 4 swaps (${rev.result})`);
  t.equal((rev.state as S).a, [10, 30, 20, 40, 60, 70, 50], "reverse sorted build");
  const dup = t.run(t.init("5, 5, 5"), "insert", { x: 5 });
  t.check(dup.result === "inserted (0 swaps)", "equal keys never swap");
  const one = t.run(t.init("42"), "remove");
  t.equal((one.state as S).a, [], "removing the only item empties the heap");
  t.check(t.run(t.init(""), "build", { list: "1, x" }, true).error !== undefined, "build refuses junk");
  t.check(t.run(t.init(""), "build", { list: "1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16" }, true).error !== undefined, "build refuses more than 15 numbers");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("after-insert", d, 40)) {
      const { list, order, x } = q.data as { list: number[]; order: Order; x: number };
      t.equal(q.answer, [push(build(list, order).a, x, order).a.join(" ")], `after-insert ${list} + ${x}`);
      t.equal(q.frame?.array, build(list, order).a, "after-insert shows the heap");
    }
    for (const q of t.questions("after-remove", d, 40)) {
      const { list, order } = q.data as { list: number[]; order: Order };
      t.equal(q.answer, [pop(build(list, order).a, order).a.join(" ")], `after-remove ${list}`);
    }
    for (const q of t.questions("build-swaps", d, 40)) {
      const { list, order } = q.data as { list: number[]; order: Order };
      t.equal(q.answer, build(list, order).swaps, `build-swaps ${list} (${order})`);
    }
  }

  // a node that sank to a leaf leaves the loop at "while i has a child", in both listings
  const code = t.sim.code as Record<string, string[]>;
  for (const [listing, out] of [["remove", t.run(t.init("9, 5, 7, 3"), "remove")], ["build", t.run(t.init("35, 12, 48, 7"), "flip")]] as const) {
    const leaf = out.frames.filter((f) => f.note.includes("reached a leaf"));
    t.check(leaf.length > 0 && leaf.every((f) => code[listing][f.line! - 1].includes("while i has a child")), `${listing}: the leaf frame highlights the loop condition`);
  }
  for (const q of t.questions("after-remove", 1, 5)) t.check(q.prompt.includes("tie"), "after-remove states the tie rule");
}
