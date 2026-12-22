import type { Roles } from "../../../../learn/widgets/iv/model.ts";
import { numbersInput } from "../../input.ts";
import { defineSim, type VizFrame, type VizQuestion } from "../../types.ts";
import { MAX_NODES, NULL_ID, chainGraph, floatSpot, freshId, makeNodes, nextLinks, ptrValue, type LNode } from "./_linked.ts";

/**
 * Stack (last in, first out), built two ways. Array: items fill cells from index 0 and `top` is size - 1; a push
 * into a full array first copies everything into one twice as big. Linked: each push puts a new node in front, so
 * `top` is the head of a singly linked list. Every op touches only the top, so both are O(1) (the array amortised).
 * The panel beside the picture shows the stack itself, top first, whichever way it is built.
 */

export type Impl = "array" | "linked";
export interface StackState {
  impl: Impl;
  /** Bottom first. */
  items: LNode[];
  /** Array cells (the array variant's capacity). */
  cap: number;
}

const MAX = MAX_NODES;
const MAX_CAP = 16;
const capFor = (n: number) => {
  let c = 4;
  while (c < n) c *= 2;
  return c;
};

const CODE = {
  push: [
    "push(x):",
    "  if array:",
    "    if size == capacity: copy into a 2x bigger array",
    "    a[size] = x",
    "    size = size + 1",
    "  if linked:",
    "    node = new node holding x; node.next = top",
    "    top = node",
    "    size = size + 1",
  ],
  pop: [
    "pop():",
    "  if size == 0: error, the stack is empty",
    "  if array:",
    "    size = size - 1",
    "    x = a[size]; a[size] = empty",
    "  if linked:",
    "    x = top.value",
    "    top = top.next; size = size - 1",
    "  return x",
  ],
  peek: ["peek():", "  if size == 0: error, the stack is empty", "  if array: return a[size - 1]", "  if linked: return top.value"],
  use: ["switch(kind):", "  make an empty stack of that kind", "  push the old items again, bottom first"],
};

const vals = (items: LNode[]) => items.map((n) => n.value);
const panel = (items: (number | string)[]) => [{ label: "Stack", kind: "stack" as const, items }];

/** Array cells for these items in an array of `cap` cells. */
const cells = (items: LNode[], cap: number): (number | null)[] => Array.from({ length: cap }, (_, i) => items[i]?.value ?? null);

function arrFrame(slots: (number | null)[], size: number, note: string, o: { roles?: Roles<number>; line?: number; stack?: (number | string)[]; vars?: Record<string, string | number> } = {}): VizFrame {
  return {
    array: slots.slice(),
    pointers: { top: size - 1 },
    roles: o.roles ?? {},
    stacks: panel(o.stack ?? (slots.slice(0, size) as number[])),
    vars: { size, capacity: slots.length, ...o.vars },
    ...(o.line ? { line: o.line } : {}),
    note,
  };
}

function linkFrame(items: LNode[], note: string, o: { float?: LNode; links?: [string, string][]; ptrs?: Record<string, string | null | undefined>; roles?: Roles<string>; activeEdges?: [string, string][]; line?: number; stack?: (number | string)[]; size?: number } = {}): VizFrame {
  const order = items.slice().reverse();
  const float = o.float ? [{ node: o.float, ...floatSpot(order.length + 1, 0) }] : undefined;
  const ptrs: Record<string, string | null | undefined> = { top: order[0]?.id ?? null, ...o.ptrs };
  return {
    graph: chainGraph({ order, nullNode: true, float, links: o.links ?? nextLinks(order), ptrs, roles: o.roles, activeEdges: o.activeEdges }),
    stacks: panel(o.stack ?? vals(items)),
    vars: { size: o.size ?? items.length, top: ptrValue(ptrs.top) },
    ...(o.line ? { line: o.line } : {}),
    note,
  };
}

function view(s: StackState): VizFrame {
  const n = s.items.length;
  const note = n ? `${n} item${n === 1 ? "" : "s"}, ${s.items[n - 1].value} on top. ${s.impl === "array" ? `Built on an array of ${s.cap} cells.` : "Built on linked nodes, top first."}` : `An empty stack${s.impl === "array" ? ` with room for ${s.cap}` : ""}.`;
  return s.impl === "array" ? arrFrame(cells(s.items, s.cap), n, note) : linkFrame(s.items, note);
}

function pushPlain(s: StackState, x: number): StackState {
  const items = [...s.items, { id: freshId(x, s.items), value: x }];
  return { ...s, items, cap: s.impl === "array" && s.items.length === s.cap ? s.cap * 2 : s.cap };
}
const popPlain = (s: StackState): StackState => ({ ...s, items: s.items.slice(0, -1) });

function pushFrames(s: StackState, x: number): VizFrame[] {
  const n = s.items.length;
  const frames: VizFrame[] = [];
  const after = pushPlain(s, x);
  if (s.impl === "array") {
    let slots = cells(s.items, s.cap);
    if (n === s.cap) {
      frames.push(arrFrame(slots, n, `All ${s.cap} cells are in use, so there is nowhere to put ${x}. Copy everything into an array twice as big.`, { line: 3 }));
      const old = slots;
      slots = Array<number | null>(s.cap * 2).fill(null);
      frames.push(arrFrame(slots, n, `A new array of ${slots.length} cells.`, { line: 3, stack: vals(s.items), vars: { old: old.join(" ") } }));
      for (let i = 0; i < n; i++) {
        slots = slots.slice();
        slots[i] = old[i];
        frames.push(arrFrame(slots, n, `Copy ${old[i]} into cell ${i}.`, { roles: { swap: [i] }, line: 3, stack: vals(s.items), vars: { old: old.join(" ") } }));
      }
    }
    slots = slots.slice();
    slots[n] = x;
    frames.push(arrFrame(slots, n, `Write ${x} into cell ${n}, the first unused one.`, { roles: { swap: [n] }, line: 4, stack: vals(s.items) }));
    frames.push(arrFrame(slots, n + 1, `size is ${n + 1}, so top is index ${n}: ${x} is on top.${n === s.cap ? " The resize was O(n), but it buys room for as many pushes again." : " O(1)."}`, { roles: { swap: [n] }, line: 5 }));
    return frames;
  }
  const node: LNode = { id: freshId(x, s.items), value: x };
  const order = s.items.slice().reverse();
  const top = order[0];
  frames.push(linkFrame(s.items, `Make a new node holding ${x}.`, { float: node, ptrs: { node: node.id }, roles: { swap: [node.id] }, line: 7 }));
  const links: [string, string][] = [...nextLinks(order), [node.id, top?.id ?? NULL_ID]];
  frames.push(linkFrame(s.items, top ? `Point it at the current top, ${top.value}. The rest of the stack hangs below it.` : "The stack is empty, so its next is null.", { float: node, links, ptrs: { node: node.id }, roles: { swap: [node.id] }, activeEdges: [[node.id, top?.id ?? NULL_ID]], line: 7 }));
  frames.push(linkFrame(s.items, `Move top to the new node. Nothing else moves: O(1).`, { float: node, links, ptrs: { top: node.id }, roles: { swap: [node.id] }, line: 8, stack: vals(after.items) }));
  frames.push(linkFrame(after.items, `${x} is on top. Size ${n + 1}.`, { roles: { swap: [node.id] }, line: 9 }));
  return frames;
}

function popFrames(s: StackState): VizFrame[] {
  const n = s.items.length;
  const x = s.items[n - 1].value;
  const after = popPlain(s);
  const frames: VizFrame[] = [];
  if (s.impl === "array") {
    let slots = cells(s.items, s.cap);
    frames.push(arrFrame(slots, n - 1, `size goes down to ${n - 1}, so top moves to index ${n - 2}. ${x}, in cell ${n - 1}, is the value to return.`, { roles: { removed: [n - 1] }, line: 4, stack: vals(s.items) }));
    slots = slots.slice();
    slots[n - 1] = null;
    frames.push(arrFrame(slots, n - 1, `Take ${x} and clear cell ${n - 1}. The capacity stays ${s.cap}.`, { roles: { swap: [n - 1] }, line: 5 }));
    frames.push(arrFrame(slots, n - 1, `pop() returns ${x}: the last item pushed is the first out. O(1).`, { line: 9 }));
    return frames;
  }
  const order = s.items.slice().reverse();
  const top = order[0];
  const next = order[1];
  frames.push(linkFrame(s.items, `The top node holds ${x}: that is the value to return.`, { roles: { removed: [top.id] }, line: 7 }));
  frames.push(linkFrame(s.items, next ? `Move top to the next node, ${next.value}. Nothing points at ${x} any more.` : `${x} was the only node, so top becomes null.`, { ptrs: { top: next?.id ?? null }, roles: { removed: [top.id], ...(next ? { compare: [next.id] } : {}) }, activeEdges: [[top.id, next?.id ?? NULL_ID]], line: 8, stack: vals(after.items), size: n - 1 }));
  frames.push(linkFrame(after.items, `pop() returns ${x}: last in, first out. O(1).`, { line: 9 }));
  return frames;
}

const label = (impl: Impl) => (impl === "array" ? "array" : "linked list");

// ── practice ──

type Step = { op: "push"; x: number } | { op: "pop" };
/** A random push/pop sequence that never pops an empty stack. */
function sequence(rng: { int(a: number, b: number): number; chance(p: number): boolean }, len: number, start: number): Step[] {
  const steps: Step[] = [];
  let size = start;
  for (let k = 0; k < len; k++) {
    if (size > 0 && rng.chance(0.4)) {
      steps.push({ op: "pop" });
      size--;
    } else {
      steps.push({ op: "push", x: rng.int(1, 60) });
      size++;
    }
  }
  return steps;
}
const stepText = (st: Step) => (st.op === "push" ? `push(${st.x})` : "pop()");

export default defineSim<StackState, number[]>({
  slug: "stack",
  title: "Stack",
  category: "lists",
  summary: "Push and pop at the top, built on a growable array or on linked nodes: last in, first out.",
  intro:
    "A stack only lets you reach its **top**: `push` puts an item on, `pop` takes the top one off, and `peek` looks at it. The panel on the right shows the stack top first.\n\nSwitch between two ways to build it. On an **array**, items fill cells from index 0 and top is `size - 1`; when the array is full a push copies everything into one twice as big. As a **linked list**, each push adds a node in front and top is the head. Either way every op is O(1) (the array's resize is amortised).",
  kind: "structure",
  keywords: ["lifo", "push", "pop", "call stack", "undo"],
  complexity: [
    { label: "Push", value: "O(1)", note: "Array: O(1) amortised; a full array is copied once into one twice as big." },
    { label: "Pop, peek", value: "O(1)", note: "Only the top is touched." },
    { label: "Space", value: "O(n)", note: "The array never shrinks, so it is sized for the most items it has held (4 cells at least); nodes need a pointer each." },
  ],
  input: numbersInput({
    label: "Items to push, bottom first",
    minLen: 0,
    maxLen: MAX - 1,
    min: 0,
    max: 99,
    randomLen: [2, 6],
    default: "4, 17, 9, 25",
    presets: [
      { label: "Four items (array full)", text: "4, 17, 9, 25" },
      { label: "Room to spare", text: "8, 3, 12" },
      { label: "One item", text: "42" },
      { label: "Duplicates", text: "5, 5, 1, 5" },
      { label: "Empty stack", text: "" },
    ],
  }),
  init: (vs) => ({ impl: "array", items: makeNodes(vs), cap: capFor(vs.length) }),
  view,
  snapshot: (s) => vals(s.items),
  ops: [
    {
      id: "push",
      label: "Push",
      params: [{ id: "x", label: "Value", kind: "number", min: 0, max: 99, default: 30 }],
      run(s, p) {
        if (s.items.length >= MAX || (s.impl === "array" && s.items.length === s.cap && s.cap * 2 > MAX_CAP)) return { frames: [], state: s, error: `This lab holds at most ${MAX} items. Pop one first.` };
        const grew = s.impl === "array" && s.items.length === s.cap;
        return { frames: pushFrames(s, p.x as number), state: pushPlain(s, p.x as number), result: grew ? `pushed ${p.x}, grew to ${s.cap * 2}` : `pushed ${p.x}` };
      },
    },
    {
      id: "pop",
      label: "Pop",
      enabled: (s) => s.items.length > 0,
      run: (s) => ({ frames: popFrames(s), state: popPlain(s), result: `popped ${s.items[s.items.length - 1].value}` }),
    },
    {
      id: "peek",
      label: "Peek",
      enabled: (s) => s.items.length > 0,
      run(s) {
        const n = s.items.length;
        const x = s.items[n - 1].value;
        const note = `peek() returns ${x} and changes nothing.`;
        const frame = s.impl === "array" ? arrFrame(cells(s.items, s.cap), n, `${note} top is index ${n - 1}.`, { roles: { found: [n - 1] }, line: 3 }) : linkFrame(s.items, `${note} It is the head node.`, { roles: { found: [s.items[n - 1].id] }, line: 4 });
        return { frames: [frame], state: s, result: `top is ${x}` };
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
            { value: "array", label: "Array" },
            { value: "linked", label: "Linked list" },
          ],
          default: (s) => (s.impl === "array" ? "linked" : "array"),
        },
      ],
      run(s, p) {
        const impl = p.impl as Impl;
        if (impl === s.impl) return { frames: [{ ...view(s), note: `The stack is already built on ${impl === "array" ? "an array" : "a linked list"}.`, line: 1 }], state: s, result: "no change" };
        const next: StackState = { impl, items: s.items, cap: capFor(s.items.length) };
        const empty: StackState = { ...next, items: [] };
        return {
          frames: [
            { ...view(empty), stacks: panel([]), note: `Start an empty ${label(impl)}.`, line: 2 },
            { ...view(next), note: `Push the ${s.items.length} item${s.items.length === 1 ? "" : "s"} again, bottom first: the order and top stay the same. ${impl === "array" ? "Top is now the last used cell." : "Top is now the head node."}`, line: 3 },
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
      id: "pop-result",
      label: "What pop returns",
      generate(rng, difficulty): VizQuestion {
        const steps = sequence(rng, difficulty === 1 ? 4 : difficulty === 2 ? 6 : 9, 0);
        // make sure there is something to pop at the end
        const stack: number[] = [];
        for (const st of steps) if (st.op === "push") stack.push(st.x);
        else stack.pop();
        if (!stack.length) {
          steps.push({ op: "push", x: rng.int(61, 99) });
          stack.push((steps[steps.length - 1] as { x: number }).x);
        }
        const answer = stack[stack.length - 1];
        return {
          kind: "number",
          prompt: `An empty stack runs ${steps.map((st) => `**${stepText(st)}**`).join(", ")}. What does the next **pop()** return?`,
          answer,
          explanation: `Each pop takes away the most recent push still there, so track the stack: it ends as [${stack.join(", ")}] (bottom to top). The top, ${answer}, comes off next.`,
          data: { steps },
        };
      },
    },
    {
      id: "pop-order",
      label: "Order items come off",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 3 : difficulty === 2 ? 4 : 5;
        const pushes = rng.distinct(n, 1, 60);
        if (difficulty < 3) {
          const answer = pushes.slice().reverse().map(String);
          let options = rng.shuffle(answer);
          if (options.every((v, i) => v === answer[i])) options = [...options.slice(1), options[0]];
          return {
            kind: "order",
            prompt: `You push ${pushes.join(", ")} (in that order) onto an empty stack, then pop until it is empty. Put the values in the order they come off.`,
            options,
            answer,
            explanation: `Last in, first out: the pops return the pushes in reverse, ${answer.join(", ")}.`,
            data: { pushes },
          };
        }
        // hard: pops interleaved with the pushes
        const steps: Step[] = [];
        const out: number[] = [];
        const st: number[] = [];
        for (const x of pushes) {
          steps.push({ op: "push", x });
          st.push(x);
          if (rng.chance(0.5)) {
            steps.push({ op: "pop" });
            out.push(st.pop()!);
          }
        }
        while (st.length) {
          steps.push({ op: "pop" });
          out.push(st.pop()!);
        }
        return {
          kind: "text",
          prompt: `An empty stack runs ${steps.map((s) => `**${stepText(s)}**`).join(", ")}. Type the values the pops return, in order, separated by spaces.`,
          answer: [out.join(" ")],
          explanation: `Each pop returns whatever is on top at that moment, the most recent push not yet popped: ${out.join(" ")}.`,
          data: { steps },
        };
      },
    },
    {
      id: "array-cells",
      label: "Array after pushes and pops",
      generate(rng, difficulty): VizQuestion {
        const start = rng.distinct(rng.int(2, difficulty === 1 ? 3 : 4), 1, 40);
        const steps = sequence(rng, difficulty + 2, start.length);
        let s: StackState = { impl: "array", items: makeNodes(start), cap: capFor(start.length) };
        for (const st of steps) s = st.op === "push" ? pushPlain(s, st.x) : popPlain(s);
        const n = s.items.length;
        const ask = difficulty === 3 ? "capacity" : "top";
        const answer = ask === "capacity" ? s.cap : n - 1;
        return {
          kind: "number",
          prompt:
            ask === "capacity"
              ? `An array stack holds [${start.join(", ")}] (bottom first) in an array of ${capFor(start.length)} cells, doubling when full. After ${steps.map((st) => `**${stepText(st)}**`).join(", ")}, how many cells does the array have?`
              : `An array stack holds [${start.join(", ")}] (bottom first). After ${steps.map((st) => `**${stepText(st)}**`).join(", ")}, what index does top point at? (-1 means empty.)`,
          answer,
          explanation: ask === "capacity" ? `Pops never shrink the array; a push into a full array doubles it. Here it ends with ${s.cap} cells holding ${n} item${n === 1 ? "" : "s"}.` : `top is always size - 1. The stack ends with ${n} item${n === 1 ? "" : "s"}, so top = ${n - 1}.`,
          frame: arrFrame(cells(makeNodes(start), capFor(start.length)), start.length, "The stack before the ops."),
          data: { start, steps, ask },
        };
      },
    },
  ],
});
