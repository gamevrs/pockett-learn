import type { Roles } from "../../../../learn/widgets/iv/model.ts";
import { numbersInput } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizQuestion } from "../../types.ts";
import { MAX_NODES, NULL_ID, chainGraph, floatSpot, freshId, makeNodes, nextLinks, ptrValue, type LNode } from "./_linked.ts";

/**
 * Queue (first in, first out), built two ways. Circular array: `front` is the index of the oldest item and `size`
 * says how many follow it; the back is (front + size - 1) mod capacity, so both ends move forward and wrap round
 * the end of the array instead of shifting anything. A full array is copied, in queue order, into one twice as big
 * (front becomes 0). Linked: a singly linked list with `front` at the head and `back` at the tail.
 */

export type Impl = "array" | "linked";
export interface QueueState {
  impl: Impl;
  /** Front (oldest) first. */
  items: LNode[];
  cap: number;
  /** Array index of the front item. */
  front: number;
}

const MAX = MAX_NODES;
const capFor = (n: number) => {
  let c = 4;
  while (c < n) c *= 2;
  return c;
};

const CODE = {
  enqueue: [
    "enqueue(x):",
    "  if array:",
    "    if size == capacity: grow, copying in order; front = 0",
    "    a[(front + size) mod capacity] = x",
    "    size = size + 1",
    "  if linked:",
    "    node = new node holding x, next = null",
    "    if back is null: front = node else: back.next = node",
    "    back = node; size = size + 1",
  ],
  dequeue: [
    "dequeue():",
    "  if size == 0: error, the queue is empty",
    "  if array:",
    "    x = a[front]; a[front] = empty",
    "    front = (front + 1) mod capacity; size = size - 1",
    "  if linked:",
    "    x = front.value; front = front.next",
    "    if front is null: back = null",
    "    size = size - 1",
    "  return x",
  ],
  peek: ["peek():", "  if size == 0: error, the queue is empty", "  if array: return a[front]", "  if linked: return front.value"],
  use: ["switch(kind):", "  make an empty queue of that kind", "  enqueue the old items again, front first"],
};

const vals = (items: LNode[]) => items.map((n) => n.value);
const panel = (items: (number | string)[]) => [{ label: "Queue", kind: "queue" as const, items }];

/** The physical array of a circular-array queue. */
export function cellsOf(items: { value: number }[], cap: number, front: number): (number | null)[] {
  const a: (number | null)[] = Array(cap).fill(null);
  items.forEach((n, k) => (a[(front + k) % cap] = n.value));
  return a;
}

function arrFrame(slots: (number | null)[], front: number, size: number, note: string, o: { roles?: Roles<number>; line?: number; queue?: (number | string)[]; vars?: Record<string, string | number> } = {}): VizFrame {
  const cap = slots.length;
  return {
    array: slots.slice(),
    pointers: size > 0 ? { front, back: (front + size - 1) % cap } : { front },
    roles: o.roles ?? {},
    stacks: panel(o.queue ?? Array.from({ length: size }, (_, k) => slots[(front + k) % cap] as number)),
    vars: { front, size, capacity: cap, ...o.vars },
    ...(o.line ? { line: o.line } : {}),
    note,
  };
}

function linkFrame(items: LNode[], note: string, o: { float?: LNode; links?: [string, string][]; ptrs?: Record<string, string | null | undefined>; roles?: Roles<string>; activeEdges?: [string, string][]; line?: number; queue?: (number | string)[] } = {}): VizFrame {
  const float = o.float ? [{ node: o.float, ...floatSpot(items.length + 1, items.length) }] : undefined;
  const ptrs: Record<string, string | null | undefined> = { front: items[0]?.id ?? null, back: items.at(-1)?.id ?? null, ...o.ptrs };
  return {
    graph: chainGraph({ order: items, nullNode: true, float, links: o.links ?? nextLinks(items), ptrs, roles: o.roles, activeEdges: o.activeEdges }),
    stacks: panel(o.queue ?? vals(items)),
    vars: { size: items.length, front: ptrValue(ptrs.front), back: ptrValue(ptrs.back) },
    ...(o.line ? { line: o.line } : {}),
    note,
  };
}

function view(s: QueueState): VizFrame {
  const n = s.items.length;
  const note = n ? `${n} item${n === 1 ? "" : "s"}: ${s.items[0].value} is at the front and leaves first. ${s.impl === "array" ? `Circular array of ${s.cap} cells, front at index ${s.front}.` : "Linked nodes, front first."}` : `An empty queue${s.impl === "array" ? ` with room for ${s.cap}` : ""}.`;
  return s.impl === "array" ? arrFrame(cellsOf(s.items, s.cap, s.front), s.front, n, note) : linkFrame(s.items, note);
}

export function enqueuePlain(s: QueueState, x: number): QueueState {
  const items = [...s.items, { id: freshId(x, s.items), value: x }];
  if (s.impl === "array" && s.items.length === s.cap) return { ...s, items, cap: s.cap * 2, front: 0 };
  return { ...s, items };
}
export const dequeuePlain = (s: QueueState): QueueState => ({ ...s, items: s.items.slice(1), front: s.impl === "array" ? (s.front + 1) % s.cap : s.front });

function enqueueFrames(s: QueueState, x: number): VizFrame[] {
  const n = s.items.length;
  const frames: VizFrame[] = [];
  const after = enqueuePlain(s, x);
  if (s.impl === "array") {
    let slots = cellsOf(s.items, s.cap, s.front);
    let front = s.front;
    if (n === s.cap) {
      frames.push(arrFrame(slots, front, n, `All ${s.cap} cells are in use. Copy the queue into an array twice as big, front item first.`, { line: 3 }));
      const old = slots;
      slots = Array<number | null>(s.cap * 2).fill(null);
      frames.push(arrFrame(slots, 0, 0, `A new array of ${slots.length} cells. Copying in queue order unwraps it: the front item goes to index 0.`, { line: 3, queue: vals(s.items), vars: { old: old.map((v) => v ?? "_").join(" ") } }));
      for (let k = 0; k < n; k++) {
        slots = slots.slice();
        slots[k] = old[(s.front + k) % s.cap];
        frames.push(arrFrame(slots, 0, k + 1, `Copy ${slots[k]} from old cell ${(s.front + k) % s.cap} to cell ${k}.`, { roles: { swap: [k] }, line: 3, queue: vals(s.items), vars: { old: old.map((v) => v ?? "_").join(" ") } }));
      }
      front = 0;
    }
    const cap = slots.length;
    const at = (front + n) % cap;
    slots = slots.slice();
    slots[at] = x;
    const wrapped = front + n >= cap;
    frames.push(arrFrame(slots, front, n, `Next cell: (front + size) mod ${cap} = (${front} + ${n}) mod ${cap} = ${at}${wrapped ? ", wrapping round into space dequeues freed" : ""}. Write ${x} there.`, { roles: { swap: [at] }, line: 4, queue: vals(s.items) }));
    frames.push(arrFrame(slots, front, n + 1, `size is ${n + 1}. Nothing shifted: O(1)${n === s.cap ? ", after an O(n) copy that buys room for as many enqueues again" : ""}.`, { roles: { swap: [at] }, line: 5 }));
    return frames;
  }
  const node: LNode = { id: freshId(x, s.items), value: x };
  const back = s.items.at(-1);
  const base: [string, string][] = [...nextLinks(s.items), [node.id, NULL_ID]];
  frames.push(linkFrame(s.items, `Make a new node holding ${x}. Its next is null: it will be last in line.`, { float: node, links: base, ptrs: { node: node.id }, roles: { swap: [node.id] }, line: 7 }));
  const links = back ? base.map(([a, b]): [string, string] => (a === back.id && b === NULL_ID ? [a, node.id] : [a, b])) : base;
  frames.push(
    linkFrame(s.items, back ? `Link the current back, ${back.value}, to the new node.` : "The queue is empty, so the new node is also the front.", { float: node, links, ptrs: back ? { node: node.id } : { node: node.id, front: node.id }, roles: { swap: [node.id], ...(back ? { compare: [back.id] } : {}) }, activeEdges: back ? [[back.id, node.id]] : [], line: 8 }),
  );
  frames.push(linkFrame(s.items, `Move back to the new node. The back pointer means no walk: O(1).`, { float: node, links, ptrs: { back: node.id, ...(back ? {} : { front: node.id }) }, roles: { swap: [node.id] }, line: 9, queue: vals(after.items) }));
  frames.push(linkFrame(after.items, `${x} joined at the back. Size ${n + 1}.`, { roles: { swap: [node.id] }, line: 9 }));
  return frames;
}

function dequeueFrames(s: QueueState): VizFrame[] {
  const n = s.items.length;
  const x = s.items[0].value;
  const after = dequeuePlain(s);
  const frames: VizFrame[] = [];
  if (s.impl === "array") {
    let slots = cellsOf(s.items, s.cap, s.front);
    const f = s.front;
    frames.push(arrFrame(slots, f, n, `The front item, in cell ${f}, is ${x}: the oldest one, so it leaves first.`, { roles: { removed: [f] }, line: 4 }));
    slots = slots.slice();
    slots[f] = null;
    frames.push(arrFrame(slots, f, n, `Take ${x} and clear cell ${f}.`, { roles: { swap: [f] }, line: 4, queue: vals(s.items) }));
    const nf = (f + 1) % s.cap;
    frames.push(arrFrame(slots, nf, n - 1, `front = (${f} + 1) mod ${s.cap} = ${nf}${nf === 0 && f === s.cap - 1 ? ": it wraps back to the start" : ""}. Nothing shifts: the freed cell will be reused when the back wraps round.`, { line: 5 }));
    frames.push(arrFrame(slots, nf, n - 1, `dequeue() returns ${x}: first in, first out. O(1).`, { line: 10 }));
    return frames;
  }
  const head = s.items[0];
  const next = s.items[1];
  frames.push(linkFrame(s.items, `${x} is at the front, so it leaves first. Move front to ${next ? next.value : "null"}.`, { ptrs: { front: next?.id ?? null }, roles: { removed: [head.id], ...(next ? { compare: [next.id] } : {}) }, activeEdges: [[head.id, next?.id ?? NULL_ID]], line: 7, queue: vals(after.items) }));
  if (!next) frames.push(linkFrame(s.items, `The queue is empty now, so back becomes null too.`, { ptrs: { front: null, back: null }, roles: { removed: [head.id] }, line: 8, queue: [] }));
  frames.push(linkFrame(after.items, `dequeue() returns ${x}: first in, first out. O(1).`, { line: 10 }));
  return frames;
}

const label = (impl: Impl) => (impl === "array" ? "circular array" : "linked list");

// ── practice ──

type Step = { op: "enqueue"; x: number } | { op: "dequeue" };
const stepText = (st: Step) => (st.op === "enqueue" ? `enqueue(${st.x})` : "dequeue()");
function steps(rng: Rng, len: number, start: number, cap = Infinity): Step[] {
  const out: Step[] = [];
  let size = start;
  for (let k = 0; k < len; k++) {
    if (size > 0 && (size >= cap || rng.chance(0.45))) {
      out.push({ op: "dequeue" });
      size--;
    } else {
      out.push({ op: "enqueue", x: rng.int(1, 60) });
      size++;
    }
  }
  return out;
}

export default defineSim<QueueState, number[]>({
  slug: "queue",
  title: "Queue",
  category: "lists",
  summary: "Enqueue at the back, dequeue at the front, on a circular array or a linked list: first in, first out.",
  intro:
    "A queue serves items in arrival order: `enqueue` adds at the **back**, `dequeue` removes from the **front**. The panel on the right shows the queue, front on the left.\n\nOn a **circular array**, `front` is the index of the oldest item and the back is `(front + size - 1) mod capacity`. Both ends only move forward and wrap round the end of the array, so nothing ever shifts. When every cell is full, the queue is copied in order into an array twice as big. As a **linked list**, front is the head and back is the tail.",
  kind: "structure",
  keywords: ["fifo", "enqueue", "dequeue", "ring buffer", "circular buffer", "bfs"],
  complexity: [
    { label: "Enqueue", value: "O(1)", note: "Array: O(1) amortised, with an occasional O(n) copy into a bigger array." },
    { label: "Dequeue, peek", value: "O(1)", note: "Moving front forward replaces shifting every item left." },
    { label: "Space", value: "O(n)" },
  ],
  input: numbersInput({
    label: "Items to enqueue, front first",
    minLen: 0,
    maxLen: MAX - 1,
    min: 0,
    max: 99,
    randomLen: [2, 6],
    default: "14, 3, 27",
    presets: [
      { label: "Three items", text: "14, 3, 27" },
      { label: "Full (next enqueue grows)", text: "6, 11, 2, 19" },
      { label: "One item", text: "42" },
      { label: "Duplicates", text: "9, 9, 4" },
      { label: "Empty queue", text: "" },
    ],
  }),
  init: (vs) => ({ impl: "array", items: makeNodes(vs), cap: capFor(vs.length), front: 0 }),
  view,
  snapshot: (s) => vals(s.items),
  ops: [
    {
      id: "enqueue",
      label: "Enqueue",
      params: [{ id: "x", label: "Value", kind: "number", min: 0, max: 99, default: 30 }],
      run(s, p) {
        if (s.items.length >= MAX) return { frames: [], state: s, error: `This lab holds at most ${MAX} items. Dequeue one first.` };
        const grew = s.impl === "array" && s.items.length === s.cap;
        return { frames: enqueueFrames(s, p.x as number), state: enqueuePlain(s, p.x as number), result: grew ? `enqueued ${p.x}, grew to ${s.cap * 2}` : `enqueued ${p.x}` };
      },
    },
    {
      id: "dequeue",
      label: "Dequeue",
      enabled: (s) => s.items.length > 0,
      run: (s) => ({ frames: dequeueFrames(s), state: dequeuePlain(s), result: `dequeued ${s.items[0].value}` }),
    },
    {
      id: "peek",
      label: "Peek",
      enabled: (s) => s.items.length > 0,
      run(s) {
        const x = s.items[0].value;
        const frame = s.impl === "array" ? arrFrame(cellsOf(s.items, s.cap, s.front), s.front, s.items.length, `peek() returns ${x}, in cell ${s.front}, and changes nothing.`, { roles: { found: [s.front] }, line: 3 }) : linkFrame(s.items, `peek() returns ${x}, the front node, and changes nothing.`, { roles: { found: [s.items[0].id] }, line: 4 });
        return { frames: [frame], state: s, result: `front is ${x}` };
      },
    },
    {
      id: "use",
      label: "Build on",
      params: [
        {
          id: "impl",
          label: "Build on",
          kind: "choice",
          options: [
            { value: "array", label: "Circular array" },
            { value: "linked", label: "Linked list" },
          ],
          default: (s) => (s.impl === "array" ? "linked" : "array"),
        },
      ],
      run(s, p) {
        const impl = p.impl as Impl;
        if (impl === s.impl) return { frames: [{ ...view(s), note: `The queue is already built on a ${label(impl)}.`, line: 1 }], state: s, result: "no change" };
        const next: QueueState = { impl, items: s.items, cap: capFor(s.items.length), front: 0 };
        return {
          frames: [
            { ...view({ ...next, items: [] }), note: `Start an empty ${label(impl)}.`, line: 2 },
            { ...view(next), note: `Enqueue the ${s.items.length} item${s.items.length === 1 ? "" : "s"} again, front first, so the order is kept.${impl === "array" ? " front starts at index 0." : ""}`, line: 3 },
          ],
          state: next,
          result: `on ${label(impl)}`,
        };
      },
    },
  ],
  code: CODE,
  practice: [
    {
      id: "dequeue-order",
      label: "Order items leave",
      generate(rng, difficulty): VizQuestion {
        if (difficulty < 3) {
          const xs = rng.distinct(difficulty === 1 ? 3 : 5, 1, 60);
          const answer = xs.map(String);
          let options = rng.shuffle(answer);
          if (options.every((v, i) => v === answer[i])) options = [...options.slice(1), options[0]];
          return {
            kind: "order",
            prompt: `You enqueue ${xs.join(", ")} into an empty queue (in that order), then dequeue until it is empty. Put the values in the order they leave.`,
            options,
            answer,
            explanation: `First in, first out: items leave in the order they arrived, ${answer.join(", ")}. (A stack would reverse them.)`,
            data: { steps: xs.map((x) => ({ op: "enqueue", x })), drain: true },
          };
        }
        const st = steps(rng, 8, 0);
        const out: number[] = [];
        const q: number[] = [];
        for (const s of st) if (s.op === "enqueue") q.push(s.x);
        else out.push(q.shift()!);
        while (q.length) {
          st.push({ op: "dequeue" });
          out.push(q.shift()!);
        }
        return {
          kind: "text",
          prompt: `An empty queue runs ${st.map((s) => `**${stepText(s)}**`).join(", ")}. Type the values the dequeues return, in order, separated by spaces.`,
          answer: [out.join(" ")],
          explanation: `Each dequeue returns the oldest item still waiting. Tracking the queue gives ${out.join(" ")}: the same order they went in.`,
          data: { steps: st, drain: false },
        };
      },
    },
    {
      id: "next-slot",
      label: "Which cell the next enqueue writes",
      generate(rng, difficulty): VizQuestion {
        const cap = difficulty === 1 ? 6 : 8;
        // a queue that has wrapped (or is about to): front near the end of the array
        const front = difficulty === 1 ? rng.int(0, 2) : rng.int(cap - 3, cap - 1);
        const size = rng.int(2, cap - 1);
        const items = makeNodes(rng.distinct(size, 1, 60));
        const at = (front + size) % cap;
        return {
          kind: "pick",
          prompt: `This circular-array queue has front = ${front} and size = ${size} in ${cap} cells. Which cell does the next **enqueue** write? Tap it.`,
          answer: at,
          explanation: `The back item is at (front + size - 1) mod ${cap}, so the next free cell is (front + size) mod ${cap} = (${front} + ${size}) mod ${cap} = ${at}.${front + size >= cap ? " It wraps round to the start, into a cell a dequeue freed." : ""}`,
          frame: arrFrame(cellsOf(items, cap, front), front, size, "A circular-array queue."),
          data: { cap, front, size },
        };
      },
    },
    {
      id: "front-after",
      label: "front index after some ops",
      generate(rng, difficulty): VizQuestion {
        const cap = 4 * (difficulty === 1 ? 1 : 2);
        const start = rng.distinct(rng.int(1, cap - 1), 1, 40);
        const front0 = difficulty === 3 ? rng.int(0, cap - 1) : 0;
        // stay within the capacity, so no resize resets front
        const st = steps(rng, 3 + difficulty * 2, start.length, cap);
        let s: QueueState = { impl: "array", items: makeNodes(start), cap, front: front0 };
        for (const x of st) s = x.op === "enqueue" ? enqueuePlain(s, x.x) : dequeuePlain(s);
        const dq = st.filter((x) => x.op === "dequeue").length;
        return {
          kind: "number",
          prompt: `A circular-array queue of ${cap} cells has front = ${front0} and holds [${start.join(", ")}] (front first). After ${st.map((x) => `**${stepText(x)}**`).join(", ")}, what is front?`,
          answer: s.front,
          explanation: `Only dequeues move front, one cell each, wrapping mod ${cap}; enqueues move the back. ${dq} dequeue${dq === 1 ? "" : "s"}: (${front0} + ${dq}) mod ${cap} = ${s.front}.`,
          frame: arrFrame(cellsOf(makeNodes(start), cap, front0), front0, start.length, "The queue before the ops."),
          data: { cap, front: front0, start, steps: st },
        };
      },
    },
  ],
});
