import type { Roles } from "../../../../learn/widgets/iv/model.ts";
import { numbersInput } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizQuestion } from "../../types.ts";
import { MAX_NODES, NULL_ID, NULL_L, chainGraph, dllLinks, floatSpot, freshId, makeNodes, ptrValue, type LNode } from "./_linked.ts";

/**
 * Deque (double-ended queue): add and remove at both ends, built two ways. Circular array: like a queue's ring
 * buffer, but addFirst steps `front` back one cell (wrapping from 0 to the last cell) and removeLast shrinks `size`.
 * A full array is copied in order into one twice as big. Linked: a doubly linked list, so both ends are O(1).
 */

export type Impl = "array" | "linked";
export interface DequeState {
  impl: Impl;
  /** Front first. */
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

const GROW = "    if size == capacity: grow, copying in order; front = 0";
const CODE = {
  "add-first": [
    "addFirst(x):",
    "  if array:",
    GROW,
    "    front = (front - 1 + capacity) mod capacity",
    "    a[front] = x; size = size + 1",
    "  if linked:",
    "    node = new node holding x; node.next = front",
    "    if front is null: back = node else: front.prev = node",
    "    front = node; size = size + 1",
  ],
  "add-last": [
    "addLast(x):",
    "  if array:",
    GROW,
    "    a[(front + size) mod capacity] = x",
    "    size = size + 1",
    "  if linked:",
    "    node = new node holding x; node.prev = back",
    "    if back is null: front = node else: back.next = node",
    "    back = node; size = size + 1",
  ],
  "remove-first": [
    "removeFirst():",
    "  if size == 0: error, the deque is empty",
    "  if array:",
    "    x = a[front]; a[front] = empty",
    "    front = (front + 1) mod capacity; size = size - 1",
    "  if linked:",
    "    x = front.value; front = front.next",
    "    if front is null: back = null else: front.prev = null",
    "    size = size - 1",
    "  return x",
  ],
  "remove-last": [
    "removeLast():",
    "  if size == 0: error, the deque is empty",
    "  if array:",
    "    i = (front + size - 1) mod capacity",
    "    x = a[i]; a[i] = empty; size = size - 1",
    "  if linked:",
    "    x = back.value; back = back.prev",
    "    if back is null: front = null else: back.next = null",
    "    size = size - 1",
    "  return x",
  ],
  peek: ["peek(end):", "  if size == 0: error, the deque is empty", "  if array: a[front] or a[(front + size - 1) mod capacity]", "  if linked: front.value or back.value"],
  use: ["switch(kind):", "  make an empty deque of that kind", "  addLast the old items again, front first"],
};

const vals = (items: LNode[]) => items.map((n) => n.value);
const panel = (items: (number | string)[]) => [{ label: "Deque", kind: "queue" as const, items }];

export function cellsOf(items: { value: number }[], cap: number, front: number): (number | null)[] {
  const a: (number | null)[] = Array(cap).fill(null);
  items.forEach((n, k) => (a[(front + k) % cap] = n.value));
  return a;
}

/** `back` is the cell of the back item when that is not front + size - 1 (front has moved, size has not). */
function arrFrame(slots: (number | null)[], front: number, size: number, note: string, o: { roles?: Roles<number>; line?: number; deque?: (number | string)[]; vars?: Record<string, string | number>; back?: number } = {}): VizFrame {
  const cap = slots.length;
  return {
    array: slots.slice(),
    pointers: size > 0 ? { front, back: o.back ?? (front + size - 1) % cap } : { front },
    roles: o.roles ?? {},
    stacks: panel(o.deque ?? Array.from({ length: size }, (_, k) => slots[(front + k) % cap] as number)),
    vars: { front, size, capacity: cap, ...o.vars },
    ...(o.line ? { line: o.line } : {}),
    note,
  };
}

interface Look {
  float?: LNode;
  /** The floating node waits before index `at` of the items. */
  at?: number;
  links?: [string, string][];
  ptrs?: Record<string, string | null | undefined>;
  roles?: Roles<string>;
  activeEdges?: [string, string][];
  line?: number;
  deque?: (number | string)[];
}

function linkFrame(items: LNode[], note: string, o: Look = {}): VizFrame {
  const lead = items.length > 0 || Boolean(o.float);
  const count = (lead ? 1 : 0) + items.length + 1;
  const float = o.float ? [{ node: o.float, ...floatSpot(count, (lead ? 1 : 0) + (o.at ?? 0)) }] : undefined;
  const ptrs: Record<string, string | null | undefined> = { front: items[0]?.id ?? (lead ? NULL_L : null), back: items.at(-1)?.id ?? null, ...o.ptrs };
  return {
    graph: chainGraph({ order: items, nullNode: true, leadNull: lead, float, links: o.links ?? dllLinks(items), ptrs, roles: o.roles, activeEdges: o.activeEdges }),
    stacks: panel(o.deque ?? vals(items)),
    vars: { size: items.length, front: ptrValue(ptrs.front), back: ptrValue(ptrs.back) },
    ...(o.line ? { line: o.line } : {}),
    note,
  };
}

const relink = (links: [string, string][], a: string, b: string, c: string): [string, string][] => links.map(([x, y]) => (x === a && y === b ? [a, c] : [x, y]));

function view(s: DequeState): VizFrame {
  const n = s.items.length;
  const note = n ? `${n} item${n === 1 ? "" : "s"}, ${s.items[0].value} at the front and ${s.items[n - 1].value} at the back. ${s.impl === "array" ? `Circular array of ${s.cap} cells, front at index ${s.front}.` : "Doubly linked nodes."}` : `An empty deque${s.impl === "array" ? ` with room for ${s.cap}` : ""}.`;
  return s.impl === "array" ? arrFrame(cellsOf(s.items, s.cap, s.front), s.front, n, note) : linkFrame(s.items, note);
}

// ── plain ops ──

export function addPlain(s: DequeState, x: number, first: boolean): DequeState {
  const node = { id: freshId(x, s.items), value: x };
  const items = first ? [node, ...s.items] : [...s.items, node];
  if (s.impl === "linked") return { ...s, items };
  const grow = s.items.length === s.cap;
  const cap = grow ? s.cap * 2 : s.cap;
  const front0 = grow ? 0 : s.front;
  return { ...s, items, cap, front: first ? (front0 - 1 + cap) % cap : front0 };
}
export function removePlain(s: DequeState, first: boolean): DequeState {
  const items = first ? s.items.slice(1) : s.items.slice(0, -1);
  return { ...s, items, front: s.impl === "array" && first ? (s.front + 1) % s.cap : s.front };
}

// ── frames ──

/** Grow frames for a full array (copy in order, front = 0); returns the frames and the new cells. */
function growFrames(s: DequeState): { frames: VizFrame[]; slots: (number | null)[] } {
  const n = s.items.length;
  const old = cellsOf(s.items, s.cap, s.front);
  const frames: VizFrame[] = [arrFrame(old, s.front, n, `All ${s.cap} cells are in use. Copy the deque, front first, into an array twice as big.`, { line: 3 })];
  let slots: (number | null)[] = Array(s.cap * 2).fill(null);
  const oldText = old.map((v) => v ?? "_").join(" ");
  frames.push(arrFrame(slots, 0, 0, `A new array of ${slots.length} cells. The copy unwraps the deque so its front lands at index 0.`, { line: 3, deque: vals(s.items), vars: { old: oldText } }));
  for (let k = 0; k < n; k++) {
    slots = slots.slice();
    slots[k] = old[(s.front + k) % s.cap];
    frames.push(arrFrame(slots, 0, k + 1, `Copy ${slots[k]} from old cell ${(s.front + k) % s.cap} to cell ${k}.`, { roles: { swap: [k] }, line: 3, deque: vals(s.items), vars: { old: oldText } }));
  }
  return { frames, slots };
}

function addFrames(s: DequeState, x: number, first: boolean): VizFrame[] {
  const n = s.items.length;
  const after = addPlain(s, x, first);
  if (s.impl === "array") {
    const grown = n === s.cap ? growFrames(s) : null;
    const frames = grown?.frames ?? [];
    let slots = grown?.slots ?? cellsOf(s.items, s.cap, s.front);
    const front = grown ? 0 : s.front;
    const cap = slots.length;
    slots = slots.slice();
    if (first) {
      const nf = (front - 1 + cap) % cap;
      frames.push(arrFrame(slots, nf, n, `front steps back one cell: (${front} - 1 + ${cap}) mod ${cap} = ${nf}${front === 0 ? ", wrapping from 0 round to the last cell" : ""}.`, { line: 4, deque: vals(s.items), back: (front + n - 1 + cap) % cap }));
      slots[nf] = x;
      frames.push(arrFrame(slots, nf, n + 1, `Write ${x} into cell ${nf}. It is the new front, and nothing shifted: O(1).`, { roles: { swap: [nf] }, line: 5 }));
    } else {
      const at = (front + n) % cap;
      slots[at] = x;
      frames.push(arrFrame(slots, front, n, `The cell after the back is (front + size) mod ${cap} = (${front} + ${n}) mod ${cap} = ${at}. Write ${x} there.`, { roles: { swap: [at] }, line: 4, deque: vals(s.items) }));
      frames.push(arrFrame(slots, front, n + 1, `size is ${n + 1}: ${x} is the new back. O(1).`, { roles: { swap: [at] }, line: 5 }));
    }
    return frames;
  }
  const node: LNode = { id: freshId(x, s.items), value: x };
  const frames: VizFrame[] = [];
  const base = dllLinks(s.items);
  const end = first ? s.items[0] : s.items.at(-1);
  const at = first ? 0 : n;
  const side = first ? "front" : "back";
  const near = first ? NULL_L : NULL_ID;
  const far = first ? NULL_ID : NULL_L;
  frames.push(linkFrame(s.items, `Make a new node holding ${x}.`, { float: node, at, ptrs: { node: node.id }, roles: { swap: [node.id] }, line: 7 }));
  // the new node points inwards at the old end (or at null) and outwards at null
  let links: [string, string][] = [...base, [node.id, end?.id ?? far], [node.id, near]];
  frames.push(linkFrame(s.items, end ? `Its ${first ? "next" : "prev"} is the current ${side}, ${end.value}; its ${first ? "prev" : "next"} is null.` : "The deque is empty: both its pointers are null.", { float: node, at, links, ptrs: { node: node.id }, roles: { swap: [node.id] }, activeEdges: [[node.id, end?.id ?? far]], line: 7 }));
  if (end) {
    links = relink(links, end.id, near, node.id);
    frames.push(linkFrame(s.items, `${end.value}'s ${first ? "prev" : "next"} was null; point it at the new node.`, { float: node, at, links, ptrs: { node: node.id }, roles: { swap: [node.id], compare: [end.id] }, activeEdges: [[end.id, node.id]], line: 8 }));
  } else {
    frames.push(linkFrame(s.items, `It is the only node, so ${first ? "back" : "front"} points at it too.`, { float: node, at, links, ptrs: { node: node.id, [first ? "back" : "front"]: node.id }, roles: { swap: [node.id] }, line: 8 }));
  }
  frames.push(linkFrame(s.items, `Move ${side} to the new node. O(1) at either end.`, { float: node, at, links, ptrs: { [side]: node.id, ...(end ? {} : { [first ? "back" : "front"]: node.id }) }, roles: { swap: [node.id] }, line: 9, deque: vals(after.items) }));
  frames.push(linkFrame(after.items, `${x} is the new ${side}. Size ${n + 1}.`, { roles: { swap: [node.id] }, line: 9 }));
  return frames;
}

function removeFrames(s: DequeState, first: boolean): VizFrame[] {
  const n = s.items.length;
  const after = removePlain(s, first);
  const frames: VizFrame[] = [];
  if (s.impl === "array") {
    let slots = cellsOf(s.items, s.cap, s.front);
    const f = s.front;
    const i = first ? f : (f + n - 1) % s.cap;
    const x = slots[i] as number;
    if (!first) frames.push(arrFrame(slots, f, n, `The back item is at (front + size - 1) mod ${s.cap} = (${f} + ${n - 1}) mod ${s.cap} = ${i}: ${x}.`, { roles: { removed: [i] }, line: 4 }));
    else frames.push(arrFrame(slots, f, n, `The front item, in cell ${f}, is ${x}.`, { roles: { removed: [i] }, line: 4 }));
    slots = slots.slice();
    slots[i] = null;
    if (first) {
      frames.push(arrFrame(slots, f, n, `Take ${x} and clear cell ${f}.`, { roles: { swap: [i] }, line: 4, deque: vals(s.items) }));
      const nf = (f + 1) % s.cap;
      frames.push(arrFrame(slots, nf, n - 1, `front = (${f} + 1) mod ${s.cap} = ${nf}. Nothing shifts.`, { line: 5 }));
    } else {
      frames.push(arrFrame(slots, f, n - 1, `Take ${x}, clear cell ${i} and shrink size to ${n - 1}. front does not move.`, { roles: { swap: [i] }, line: 5 }));
    }
    frames.push(arrFrame(slots, after.front, n - 1, `${first ? "removeFirst" : "removeLast"}() returns ${x}. O(1).`, { line: 10 }));
    return frames;
  }
  const gone = first ? s.items[0] : s.items[n - 1];
  const nb = first ? s.items[1] : s.items[n - 2];
  const side = first ? "front" : "back";
  let links = dllLinks(s.items);
  frames.push(
    linkFrame(s.items, nb ? `Take ${gone.value} from the ${side}, and move ${side} to ${nb.value}${first ? "" : " using its prev pointer"}.` : `${gone.value} is the only node, so ${side} becomes null.`, {
      ptrs: { [side]: nb?.id ?? null },
      roles: { removed: [gone.id], ...(nb ? { compare: [nb.id] } : {}) },
      activeEdges: [[gone.id, nb?.id ?? (first ? NULL_ID : NULL_L)]],
      line: 7,
      deque: vals(after.items),
    }),
  );
  if (nb) {
    links = relink(links, nb.id, gone.id, first ? NULL_L : NULL_ID);
    frames.push(linkFrame(s.items, `Set ${nb.value}'s ${first ? "prev" : "next"} to null. Nothing reaches ${gone.value} now.`, { links, ptrs: { [side]: nb.id }, roles: { removed: [gone.id], swap: [nb.id] }, activeEdges: [[nb.id, first ? NULL_L : NULL_ID]], line: 8, deque: vals(after.items) }));
  } else {
    frames.push(linkFrame(s.items, `The deque is empty, so ${first ? "back" : "front"} becomes null too.`, { ptrs: { front: null, back: null }, roles: { removed: [gone.id] }, line: 8, deque: [] }));
  }
  frames.push(linkFrame(after.items, `${first ? "removeFirst" : "removeLast"}() returns ${gone.value}. O(1).`, { line: 10 }));
  return frames;
}

const label = (impl: Impl) => (impl === "array" ? "circular array" : "doubly linked list");

// ── practice ──

type Step = { op: "addFirst" | "addLast"; x: number } | { op: "removeFirst" | "removeLast" };
const stepText = (st: Step) => ("x" in st ? `${st.op}(${st.x})` : `${st.op}()`);
function randomSteps(rng: Rng, len: number, start: number): Step[] {
  const out: Step[] = [];
  let size = start;
  for (let k = 0; k < len; k++) {
    if (size > 0 && rng.chance(0.4)) {
      out.push({ op: rng.pick(["removeFirst", "removeLast"] as const) });
      size--;
    } else {
      out.push({ op: rng.pick(["addFirst", "addLast"] as const), x: rng.int(50, 99) });
      size++;
    }
  }
  return out;
}

export default defineSim<DequeState, number[]>({
  slug: "deque",
  title: "Deque",
  category: "lists",
  summary: "Add and remove at both ends in O(1), on a circular array or a doubly linked list.",
  intro:
    "A deque (double-ended queue) lets you add and remove at the **front** and the **back**, so it can act as a stack or a queue. The panel on the right shows it front first.\n\nOn a **circular array**, `addFirst` steps `front` back one cell, wrapping from index 0 round to the last cell, and `addLast` writes after the back, wrapping the other way. Nothing ever shifts; a full array is copied in order into one twice as big. As a **doubly linked list**, each end is one pointer away.",
  kind: "structure",
  keywords: ["double-ended queue", "deque", "addfirst", "addlast", "sliding window", "ring buffer"],
  complexity: [
    { label: "Add at either end", value: "O(1)", note: "Array: amortised, with an occasional O(n) copy into a bigger array." },
    { label: "Remove or peek at either end", value: "O(1)" },
    { label: "Space", value: "O(n)" },
  ],
  input: numbersInput({
    label: "Items, front first",
    minLen: 0,
    maxLen: MAX - 1,
    min: 0,
    max: 99,
    randomLen: [2, 6],
    default: "20, 8, 35",
    presets: [
      { label: "Three items", text: "20, 8, 35" },
      { label: "Full (next add grows)", text: "2, 4, 6, 8" },
      { label: "One item", text: "42" },
      { label: "Duplicates", text: "7, 1, 7" },
      { label: "Empty deque", text: "" },
    ],
  }),
  init: (vs) => ({ impl: "array", items: makeNodes(vs), cap: capFor(vs.length), front: 0 }),
  view,
  snapshot: (s) => vals(s.items),
  ops: [
    ...([true, false] as const).map((first) => ({
      id: first ? "add-first" : "add-last",
      label: first ? "Add first" : "Add last",
      params: [{ id: "x", label: "Value", kind: "number" as const, min: 0, max: 99, default: 30 }],
      run(s: DequeState, p: Record<string, number | string | boolean>) {
        if (s.items.length >= MAX) return { frames: [], state: s, error: `This lab holds at most ${MAX} items. Remove one first.` };
        const grew = s.impl === "array" && s.items.length === s.cap;
        return { frames: addFrames(s, p.x as number, first), state: addPlain(s, p.x as number, first), result: `added ${p.x} ${first ? "first" : "last"}${grew ? `, grew to ${s.cap * 2}` : ""}` };
      },
    })),
    ...([true, false] as const).map((first) => ({
      id: first ? "remove-first" : "remove-last",
      label: first ? "Remove first" : "Remove last",
      enabled: (s: DequeState) => s.items.length > 0,
      run: (s: DequeState) => ({ frames: removeFrames(s, first), state: removePlain(s, first), result: `removed ${(first ? s.items[0] : s.items[s.items.length - 1]).value}` }),
    })),
    {
      id: "peek",
      label: "Peek",
      params: [
        {
          id: "end",
          label: "End",
          kind: "choice",
          options: [
            { value: "first", label: "First" },
            { value: "last", label: "Last" },
          ],
          default: "first",
        },
      ],
      enabled: (s) => s.items.length > 0,
      run(s, p) {
        const first = p.end === "first";
        const n = s.items.length;
        const node = first ? s.items[0] : s.items[n - 1];
        const i = (s.front + (first ? 0 : n - 1)) % s.cap;
        const frame = s.impl === "array" ? arrFrame(cellsOf(s.items, s.cap, s.front), s.front, n, `peek(${p.end}) returns ${node.value}, in cell ${i}, and changes nothing.`, { roles: { found: [i] }, line: 3 }) : linkFrame(s.items, `peek(${p.end}) returns ${node.value} and changes nothing.`, { roles: { found: [node.id] }, line: 4 });
        return { frames: [frame], state: s, result: `${p.end} is ${node.value}` };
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
            { value: "linked", label: "Doubly linked list" },
          ],
          default: (s) => (s.impl === "array" ? "linked" : "array"),
        },
      ],
      run(s, p) {
        const impl = p.impl as Impl;
        if (impl === s.impl) return { frames: [{ ...view(s), note: `The deque is already built on a ${label(impl)}.`, line: 1 }], state: s, result: "no change" };
        const next: DequeState = { impl, items: s.items, cap: capFor(s.items.length), front: 0 };
        return {
          frames: [
            { ...view({ ...next, items: [] }), note: `Start an empty ${label(impl)}.`, line: 2 },
            { ...view(next), note: `Add the ${s.items.length} item${s.items.length === 1 ? "" : "s"} again at the back, front first, so the order is kept.`, line: 3 },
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
      id: "after-ops",
      label: "Deque after a few ops",
      generate(rng, difficulty): VizQuestion {
        const start = rng.distinct(rng.int(2, 3), 1, 40);
        const st = randomSteps(rng, difficulty + 2, start.length);
        let a = start.slice();
        for (const x of st) a = x.op === "addFirst" ? [x.x, ...a] : x.op === "addLast" ? [...a, x.x] : x.op === "removeFirst" ? a.slice(1) : a.slice(0, -1);
        if (!a.length) a = [];
        return {
          kind: "text",
          prompt: `Start with [${start.join(", ")}] (front first) and run ${st.map((x) => `**${stepText(x)}**`).join(", ")}. Type the deque front to back, separated by spaces${a.length ? "" : " (type none if it is empty)"}.`,
          answer: [a.length ? a.join(" ") : "none"],
          explanation: `First means the front (left) end and last the back (right) end. Result: ${a.length ? a.join(" ") : "empty"}.`,
          data: { start, steps: st },
        };
      },
    },
    {
      id: "write-cell",
      label: "Which cell an add writes",
      generate(rng, difficulty): VizQuestion {
        const cap = 8;
        const first = difficulty === 1 ? false : difficulty === 2 ? true : rng.chance(0.5);
        // front at 0 or near the end makes the wrap-around matter
        const front = difficulty === 1 ? rng.int(2, 5) : rng.pick([0, 1, cap - 2, cap - 1]);
        const size = rng.int(2, cap - 2);
        const items = makeNodes(rng.distinct(size, 1, 60));
        const at = first ? (front - 1 + cap) % cap : (front + size) % cap;
        return {
          kind: "pick",
          prompt: `This circular-array deque has front = ${front} and size = ${size} in ${cap} cells. Which cell does **${first ? "addFirst" : "addLast"}(50)** write? Tap it.`,
          answer: at,
          explanation: first
            ? `addFirst steps front back one cell: (${front} - 1 + ${cap}) mod ${cap} = ${at}.${front === 0 ? " From 0 that wraps round to the last cell." : ""}`
            : `addLast writes just after the back item: (front + size) mod ${cap} = (${front} + ${size}) mod ${cap} = ${at}.`,
          frame: arrFrame(cellsOf(items, cap, front), front, size, "A circular-array deque."),
          data: { cap, front, size, first },
        };
      },
    },
    {
      id: "as-stack-or-queue",
      label: "Using a deque as a stack or queue",
      generate(rng, difficulty): VizQuestion {
        const ops = ["addFirst", "addLast", "removeFirst", "removeLast"];
        if (difficulty === 3) {
          const start = rng.distinct(3, 1, 40);
          const st = randomSteps(rng, 4, start.length);
          let a = start.slice();
          for (const x of st) a = x.op === "addFirst" ? [x.x, ...a] : x.op === "addLast" ? [...a, x.x] : x.op === "removeFirst" ? a.slice(1) : a.slice(0, -1);
          if (!a.length) {
            st.push({ op: "addLast", x: 77 });
            a = [77];
          }
          const end = rng.pick(["removeFirst", "removeLast"] as const);
          const answer = end === "removeFirst" ? a[0] : a[a.length - 1];
          return {
            kind: "number",
            prompt: `Start with [${start.join(", ")}] (front first) and run ${st.map((x) => `**${stepText(x)}**`).join(", ")}. What does the next **${end}()** return?`,
            answer,
            explanation: `The deque ends as [${a.join(", ")}], so ${end} takes ${end === "removeFirst" ? "the front" : "the back"} item: ${answer}.`,
            data: { start, steps: st, end },
          };
        }
        const as = difficulty === 1 ? "queue" : "stack";
        const add = rng.pick(["addFirst", "addLast"] as const);
        // a queue removes at the other end from where it adds; a stack removes at the same end
        const want = as === "queue" ? (add === "addLast" ? "removeFirst" : "removeLast") : add === "addLast" ? "removeLast" : "removeFirst";
        const options = rng.shuffle(ops);
        return {
          kind: "choice",
          prompt: `You use a deque as a **${as}**, adding items with **${add}**. Which op should take items out?`,
          options,
          answer: options.indexOf(want),
          explanation: as === "queue" ? `A queue is first in, first out: the oldest item is at the far end from where items go in, so ${add} pairs with ${want}.` : `A stack is last in, first out: the newest item is at the same end it went in, so ${add} pairs with ${want}.`,
          data: { as, add },
        };
      },
    },
  ],
});
