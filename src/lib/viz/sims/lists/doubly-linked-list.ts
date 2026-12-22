import type { Roles } from "../../../../learn/widgets/iv/model.ts";
import { numbersInput } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizQuestion } from "../../types.ts";
import { MAX_NODES, NULL_ID, NULL_L, chainGraph, dllLinks, floatSpot, freshId, makeNodes, ptrValue, values, type LNode } from "./_linked.ts";

/**
 * Doubly linked list: every node has `next` and `prev`, and the list keeps both `head` and `tail`. Both ends are O(1)
 * for adds and removes, and reaching index i walks from whichever end is nearer. Each link is drawn as two arrows on
 * one line (next one way, prev the other); head.prev and tail.next point at the two null nodes.
 */

export interface DllState {
  nodes: LNode[];
}

const CODE = {
  "add-front": ["addFront(x):", "  node = new node holding x", "  node.next = head; node.prev = null", "  if head is null: tail = node", "  else: head.prev = node", "  head = node", "  size = size + 1"],
  "add-back": ["addBack(x):", "  node = new node holding x", "  node.prev = tail; node.next = null", "  if tail is null: head = node", "  else: tail.next = node", "  tail = node", "  size = size + 1"],
  "add-at": [
    "addAt(i, x):",
    "  if i == 0: addFront(x); stop",
    "  if i == size: addBack(x); stop",
    "  cur = node i, walking from the nearer end",
    "  node = new node holding x",
    "  node.prev = cur.prev; node.next = cur",
    "  cur.prev.next = node",
    "  cur.prev = node",
    "  size = size + 1",
  ],
  "remove-front": ["removeFront():", "  x = head.value", "  head = head.next", "  if head is null: tail = null", "  else: head.prev = null", "  size = size - 1", "  return x"],
  "remove-back": ["removeBack():", "  x = tail.value", "  tail = tail.prev", "  if tail is null: head = null", "  else: tail.next = null", "  size = size - 1", "  return x"],
  "remove-at": [
    "removeAt(i):",
    "  if i == 0: removeFront(); stop",
    "  if i == size - 1: removeBack(); stop",
    "  cur = node i, walking from the nearer end",
    "  cur.prev.next = cur.next",
    "  cur.next.prev = cur.prev",
    "  size = size - 1",
    "  return cur.value",
  ],
  find: ["find(x):", "  cur = head; i = 0", "  while cur is not null:", "    if cur.value == x: return i", "    cur = cur.next; i = i + 1", "  return -1"],
};

type Ptrs = Record<string, string | null | undefined>;
interface Look {
  float?: LNode;
  /** Where the floating node goes: before index i of the current order. */
  at?: number;
  links?: [string, string][];
  ptrs?: Ptrs;
  roles?: Roles<string>;
  activeEdges?: [string, string][];
  line?: number;
}

/** One frame of the list. The left null is drawn whenever there is a node (or one is waiting to be linked). */
function dFrame(order: LNode[], note: string, o: Look = {}): VizFrame {
  const lead = order.length > 0 || Boolean(o.float);
  const count = (lead ? 1 : 0) + order.length + 1;
  const float = o.float ? [{ node: o.float, ...floatSpot(count, (lead ? 1 : 0) + (o.at ?? 0)) }] : undefined;
  const ptrs: Ptrs = { head: order[0]?.id ?? (lead ? NULL_L : null), tail: order.at(-1)?.id ?? null, ...o.ptrs };
  return {
    graph: chainGraph({ order, nullNode: true, leadNull: lead, float, links: o.links ?? dllLinks(order), ptrs, roles: o.roles, activeEdges: o.activeEdges }),
    vars: { size: order.length, head: ptrValue(ptrs.head), tail: ptrValue(ptrs.tail) },
    ...(o.line ? { line: o.line } : {}),
    note,
  };
}

const arrows = (vs: number[]) => (vs.length ? `null ← ${vs.join(" ⇄ ")} → null` : "empty");
/** Replace the link a>b by a>c in a link list. */
const relink = (links: [string, string][], a: string, b: string, c: string): [string, string][] => links.map(([x, y]) => (x === a && y === b ? [a, c] : [x, y]));

export function dllAdd(nodes: LNode[], i: number, x: number): LNode[] {
  const out = nodes.slice();
  out.splice(i, 0, { id: freshId(x, nodes), value: x });
  return out;
}
export function dllRemove(nodes: LNode[], i: number): LNode[] {
  const out = nodes.slice();
  out.splice(i, 1);
  return out;
}

/** Walk `cur` to index i from the nearer end; one frame per node it stands on. Ties walk from head. */
function walkTo(order: LNode[], i: number, line: number, extra: Look = {}): VizFrame[] {
  const n = order.length;
  const fromHead = i <= n - 1 - i;
  const steps = fromHead ? i : n - 1 - i;
  const frames: VizFrame[] = [];
  for (let k = 0; k <= steps; k++) {
    const idx = fromHead ? k : n - 1 - k;
    const node = order[idx];
    const prior = fromHead ? order.slice(0, k) : order.slice(n - k);
    const note =
      k === 0
        ? steps === 0
          ? `Index ${i} is the ${fromHead ? "head" : "tail"} itself, so cur starts there with no walking.`
          : fromHead
            ? `Index ${i} is nearer the head (${i} step${i === 1 ? "" : "s"} forward vs ${n - 1 - i} back), so start cur at head, ${node.value}.`
            : `Index ${i} is nearer the tail (${n - 1 - i} step${n - 1 - i === 1 ? "" : "s"} back vs ${i} forward), so start cur at tail, ${node.value}, and follow prev pointers.`
        : k === steps
          ? `cur reaches ${node.value}, at index ${i}, after ${steps} step${steps === 1 ? "" : "s"}.`
          : `Step ${k}: cur moves ${fromHead ? "forward" : "back"} to ${node.value}.`;
    const fromId = k === 0 ? null : fromHead ? order[idx - 1].id : order[idx + 1].id;
    frames.push(dFrame(order, note, { ...extra, ptrs: { ...extra.ptrs, cur: node.id }, roles: { ...extra.roles, compare: [node.id], sorted: prior.map((m) => m.id) }, activeEdges: fromId ? [[fromId, node.id]] : [], line }));
  }
  return frames;
}

/** Frames for adding x at the front, with the line numbers of whichever listing is running. */
function frontFrames(order: LNode[], x: number, L: { make: number; link: number; tail: number; back: number; head: number; size: number }): VizFrame[] {
  const node: LNode = { id: freshId(x, order), value: x };
  const old = order[0];
  const frames: VizFrame[] = [];
  const base = dllLinks(order);
  frames.push(dFrame(order, `Make a new node holding ${x}.`, { float: node, at: 0, ptrs: { node: node.id }, roles: { swap: [node.id] }, line: L.make }));
  const linked: [string, string][] = [...base, [node.id, old?.id ?? NULL_ID], [node.id, NULL_L]];
  frames.push(dFrame(order, old ? `Its next is the current head, ${old.value}; its prev is null because nothing comes before it.` : "The list is empty: both its pointers are null.", { float: node, at: 0, links: linked, ptrs: { node: node.id }, roles: { swap: [node.id] }, activeEdges: [[node.id, old?.id ?? NULL_ID]], line: L.link }));
  let links = linked;
  if (!old) {
    frames.push(dFrame(order, "It is the only node, so tail points at it too.", { float: node, at: 0, links, ptrs: { node: node.id, tail: node.id }, roles: { swap: [node.id] }, line: L.tail }));
  } else {
    links = relink(links, old.id, NULL_L, node.id);
    frames.push(dFrame(order, `${old.value}'s prev was null; point it back at the new node.`, { float: node, at: 0, links, ptrs: { node: node.id }, roles: { swap: [node.id], compare: [old.id] }, activeEdges: [[old.id, node.id]], line: L.back }));
  }
  frames.push(dFrame(order, `Move head to the new node. A fixed few pointer writes and no walk: O(1).`, { float: node, at: 0, links, ptrs: { head: node.id, ...(old ? {} : { tail: node.id }) }, roles: { swap: [node.id] }, line: L.head }));
  const after = [node, ...order];
  frames.push(dFrame(after, `${x} is the new head. List: ${arrows(values(after))}.`, { roles: { swap: [node.id] }, line: L.size }));
  return frames;
}

function backFrames(order: LNode[], x: number, L: { make: number; link: number; head: number; fwd: number; tail: number; size: number }): VizFrame[] {
  const node: LNode = { id: freshId(x, order), value: x };
  const old = order.at(-1);
  const n = order.length;
  const frames: VizFrame[] = [];
  const base = dllLinks(order);
  frames.push(dFrame(order, `Make a new node holding ${x}.`, { float: node, at: n, ptrs: { node: node.id }, roles: { swap: [node.id] }, line: L.make }));
  const linked: [string, string][] = [...base, [node.id, old?.id ?? NULL_L], [node.id, NULL_ID]];
  frames.push(dFrame(order, old ? `Its prev is the current tail, ${old.value}; its next is null because it will be last.` : "The list is empty: both its pointers are null.", { float: node, at: n, links: linked, ptrs: { node: node.id }, roles: { swap: [node.id] }, activeEdges: [[node.id, old?.id ?? NULL_L]], line: L.link }));
  let links = linked;
  if (!old) {
    frames.push(dFrame(order, "It is the only node, so head points at it too.", { float: node, at: n, links, ptrs: { node: node.id, head: node.id }, roles: { swap: [node.id] }, line: L.head }));
  } else {
    links = relink(links, old.id, NULL_ID, node.id);
    frames.push(dFrame(order, `${old.value}'s next was null; point it at the new node.`, { float: node, at: n, links, ptrs: { node: node.id }, roles: { swap: [node.id], compare: [old.id] }, activeEdges: [[old.id, node.id]], line: L.fwd }));
  }
  frames.push(dFrame(order, `Move tail to the new node. The tail pointer means no walk: O(1).`, { float: node, at: n, links, ptrs: { tail: node.id, ...(old ? {} : { head: node.id }) }, roles: { swap: [node.id] }, line: L.tail }));
  const after = [...order, node];
  frames.push(dFrame(after, `${x} is the new tail. List: ${arrows(values(after))}.`, { roles: { swap: [node.id] }, line: L.size }));
  return frames;
}

function middleAddFrames(order: LNode[], i: number, x: number): VizFrame[] {
  const node: LNode = { id: freshId(x, order), value: x };
  const cur = order[i];
  const p = order[i - 1];
  const frames = walkTo(order, i, 4);
  const look = (links: [string, string][], note: string, line: number, active: [string, string][], roles: Roles<string> = {}) => dFrame(order, note, { float: node, at: i, links, ptrs: { cur: cur.id, node: node.id }, roles: { swap: [node.id], compare: [cur.id], ...roles }, activeEdges: active, line });
  let links = dllLinks(order);
  frames.push(look(links, `Make a new node holding ${x}. It goes between ${p.value} and ${cur.value}.`, 5, []));
  links = [...links, [node.id, p.id], [node.id, cur.id]];
  frames.push(look(links, `Point the new node's prev at ${p.value} and its next at ${cur.value}. The list itself is unchanged so far.`, 6, [[node.id, p.id], [node.id, cur.id]]));
  links = relink(links, p.id, cur.id, node.id);
  frames.push(look(links, `${p.value}'s next now points at the new node.`, 7, [[p.id, node.id]], { pivot: [p.id] }));
  links = relink(links, cur.id, p.id, node.id);
  frames.push(look(links, `${cur.value}'s prev now points at the new node. Four pointers changed in all.`, 8, [[cur.id, node.id]]));
  const after = dllAdd(order, i, x);
  frames.push(dFrame(after, `${x} is at index ${i}. List: ${arrows(values(after))}.`, { roles: { swap: [after[i].id] }, line: 9 }));
  return frames;
}

function frontRemoveFrames(order: LNode[], L: { take: number; head: number; tail: number; back: number; size: number }): VizFrame[] {
  const gone = order[0];
  const nx = order[1];
  const frames: VizFrame[] = [];
  frames.push(dFrame(order, `Remove the head, ${gone.value}.`, { roles: { removed: [gone.id] }, line: L.take }));
  let links = dllLinks(order);
  frames.push(dFrame(order, nx ? `Move head to ${nx.value}.` : `${gone.value} was the only node, so head becomes null.`, { links, ptrs: { head: nx?.id ?? null }, roles: { removed: [gone.id], ...(nx ? { compare: [nx.id] } : {}) }, activeEdges: [[gone.id, nx?.id ?? NULL_ID]], line: L.head }));
  if (!nx) frames.push(dFrame(order, "The list is now empty, so tail becomes null too.", { links, ptrs: { head: null, tail: null }, roles: { removed: [gone.id] }, line: L.tail }));
  else {
    links = relink(links, nx.id, gone.id, NULL_L);
    frames.push(dFrame(order, `${nx.value}'s prev pointed back at ${gone.value}; set it to null. Nothing reaches ${gone.value} now: O(1).`, { links, ptrs: { head: nx.id }, roles: { removed: [gone.id], swap: [nx.id] }, activeEdges: [[nx.id, NULL_L]], line: L.back }));
  }
  const after = order.slice(1);
  frames.push(dFrame(after, `Removed ${gone.value}. List: ${arrows(values(after))}.`, { line: L.size }));
  return frames;
}

function backRemoveFrames(order: LNode[], L: { take: number; tail: number; head: number; fwd: number; size: number }): VizFrame[] {
  const gone = order[order.length - 1];
  const pv = order[order.length - 2];
  const frames: VizFrame[] = [];
  frames.push(dFrame(order, `Remove the tail, ${gone.value}. Its prev pointer leads straight to the new last node, so there is no walk.`, { roles: { removed: [gone.id] }, line: L.take }));
  let links = dllLinks(order);
  frames.push(dFrame(order, pv ? `Move tail back to ${pv.value}, using ${gone.value}'s prev.` : `${gone.value} was the only node, so tail becomes null.`, { links, ptrs: { tail: pv?.id ?? null }, roles: { removed: [gone.id], ...(pv ? { compare: [pv.id] } : {}) }, activeEdges: [[gone.id, pv?.id ?? NULL_L]], line: L.tail }));
  if (!pv) frames.push(dFrame(order, "The list is now empty, so head becomes null too.", { links, ptrs: { head: null, tail: null }, roles: { removed: [gone.id] }, line: L.head }));
  else {
    links = relink(links, pv.id, gone.id, NULL_ID);
    frames.push(dFrame(order, `${pv.value}'s next pointed at ${gone.value}; set it to null. O(1), unlike a singly linked list.`, { links, ptrs: { tail: pv.id }, roles: { removed: [gone.id], swap: [pv.id] }, activeEdges: [[pv.id, NULL_ID]], line: L.fwd }));
  }
  const after = order.slice(0, -1);
  frames.push(dFrame(after, `Removed ${gone.value}. List: ${arrows(values(after))}.`, { line: L.size }));
  return frames;
}

function middleRemoveFrames(order: LNode[], i: number): VizFrame[] {
  const cur = order[i];
  const p = order[i - 1];
  const nx = order[i + 1];
  const frames = walkTo(order, i, 4, { roles: { removed: [cur.id] } }).map((f, k, all) => (k === all.length - 1 ? f : { ...f, graph: { ...f.graph!, roles: { ...f.graph!.roles, removed: [] } } }));
  let links = dllLinks(order);
  links = relink(links, p.id, cur.id, nx.id);
  frames.push(dFrame(order, `Point ${p.value}'s next past ${cur.value}, to ${nx.value}.`, { links, ptrs: { cur: cur.id }, roles: { removed: [cur.id], swap: [p.id] }, activeEdges: [[p.id, nx.id]], line: 5 }));
  links = relink(links, nx.id, cur.id, p.id);
  frames.push(dFrame(order, `Point ${nx.value}'s prev back past ${cur.value}, to ${p.value}. Now neither direction reaches ${cur.value}.`, { links, ptrs: { cur: cur.id }, roles: { removed: [cur.id], swap: [nx.id] }, activeEdges: [[nx.id, p.id]], line: 6 }));
  const after = dllRemove(order, i);
  frames.push(dFrame(after, `Removed ${cur.value}. List: ${arrows(values(after))}.`, { line: 7 }));
  return frames;
}

const FRONT_ADD = { make: 2, link: 3, tail: 4, back: 5, head: 6, size: 7 };
const BACK_ADD = { make: 2, link: 3, head: 4, fwd: 5, tail: 6, size: 7 };
const FRONT_REMOVE = { take: 2, head: 3, tail: 4, back: 5, size: 6 };
const BACK_REMOVE = { take: 2, tail: 3, head: 4, fwd: 5, size: 6 };
const all = (n: number) => ({ make: n, link: n, tail: n, back: n, head: n, size: n, fwd: n, take: n });

const view = (s: DllState): VizFrame => dFrame(s.nodes, s.nodes.length ? `${s.nodes.length} node${s.nodes.length === 1 ? "" : "s"}: ${arrows(values(s.nodes))}. Every link goes both ways.` : "An empty list: head and tail are both null.");
const tooMany = (s: DllState) => (s.nodes.length >= MAX_NODES ? `This lab draws at most ${MAX_NODES} nodes. Remove one first.` : null);
const nearSteps = (n: number, i: number) => Math.min(i, n - 1 - i);

// ── practice ──

type PlainOp = { op: "addFront" | "addBack"; x: number } | { op: "removeFront" | "removeBack" } | { op: "addAt"; i: number; x: number } | { op: "removeAt"; i: number };
const opText = (o: PlainOp) => ("i" in o ? `${o.op}(${o.i}${"x" in o ? `, ${o.x}` : ""})` : "x" in o ? `${o.op}(${o.x})` : `${o.op}()`);
function randomOps(rng: Rng, start: number, count: number): PlainOp[] {
  const ops: PlainOp[] = [];
  let n = start;
  for (let k = 0; k < count; k++) {
    const op = rng.pick(n > 1 ? ["addFront", "addBack", "addAt", "removeFront", "removeBack", "removeAt"] : ["addFront", "addBack", "addAt"]);
    const x = rng.int(50, 99);
    if (op === "addFront" || op === "addBack") ops.push({ op, x });
    else if (op === "addAt") ops.push({ op, i: rng.int(1, n), x });
    else if (op === "removeAt") ops.push({ op, i: rng.int(1, n - 1) });
    else ops.push({ op: op as "removeFront" | "removeBack" });
    n += op.startsWith("add") ? 1 : -1;
  }
  return ops;
}
function applyOps(start: number[], ops: PlainOp[]): number[] {
  const a = start.slice();
  for (const o of ops) {
    if (o.op === "addFront") a.unshift(o.x);
    else if (o.op === "addBack") a.push(o.x);
    else if (o.op === "removeFront") a.shift();
    else if (o.op === "removeBack") a.pop();
    else if (o.op === "addAt") a.splice(o.i, 0, o.x);
    else if (o.op === "removeAt") a.splice(o.i, 1);
  }
  return a;
}

export default defineSim<DllState, number[]>({
  slug: "doubly-linked-list",
  title: "Doubly linked list",
  category: "lists",
  summary: "Nodes linked both ways: O(1) at either end, and walks start from whichever end is nearer.",
  intro:
    "Every node points to the **next** node and back to the **previous** one, and the list keeps both `head` and `tail`. Each link is drawn as one line with an arrow at each end; `head.prev` and `tail.next` point at null.\n\nBecause the node before the tail is one `prev` away, removing at the back is O(1), and reaching index i walks from whichever end is nearer. The filled node was just **linked in**, the dashed one is being **removed**, and the outlined one is where `cur` stands.",
  kind: "structure",
  keywords: ["doubly linked", "prev pointer", "deque", "bidirectional"],
  complexity: [
    { label: "Add / remove at either end", value: "O(1)", note: "head and tail are both kept, and prev reaches backwards." },
    { label: "Reach index i", value: "O(min(i, n - i))", note: "Walk from the nearer end." },
    { label: "Add / remove next to a known node", value: "O(1)", note: "Four pointer writes to add, two to remove." },
    { label: "Find a value", value: "O(n)" },
    { label: "Space", value: "O(n)", note: "Two pointers per node instead of one." },
  ],
  input: numbersInput({
    label: "Values, head first",
    minLen: 0,
    maxLen: MAX_NODES - 1,
    min: 0,
    max: 99,
    randomLen: [3, 6],
    default: "11, 6, 27, 3, 18",
    presets: [
      { label: "Five nodes", text: "11, 6, 27, 3, 18" },
      { label: "One node", text: "42" },
      { label: "Two nodes", text: "5, 9" },
      { label: "Duplicates", text: "4, 4, 9, 4" },
      { label: "Empty list", text: "" },
    ],
  }),
  init: (vs) => ({ nodes: makeNodes(vs) }),
  view,
  snapshot: (s) => values(s.nodes),
  ops: [
    {
      id: "add-front",
      label: "Add at front",
      params: [{ id: "x", label: "Value", kind: "number", min: 0, max: 99, default: 50 }],
      run(s, p) {
        const full = tooMany(s);
        if (full) return { frames: [], state: s, error: full };
        return { frames: frontFrames(s.nodes, p.x as number, FRONT_ADD), state: { nodes: dllAdd(s.nodes, 0, p.x as number) }, result: "added at front" };
      },
    },
    {
      id: "add-back",
      label: "Add at back",
      params: [{ id: "x", label: "Value", kind: "number", min: 0, max: 99, default: 50 }],
      run(s, p) {
        const full = tooMany(s);
        if (full) return { frames: [], state: s, error: full };
        return { frames: backFrames(s.nodes, p.x as number, BACK_ADD), state: { nodes: dllAdd(s.nodes, s.nodes.length, p.x as number) }, result: "added at back" };
      },
    },
    {
      id: "add-at",
      label: "Add at index",
      params: [
        { id: "i", label: "Index", kind: "number", min: 0, max: MAX_NODES, default: (s) => Math.min(2, s.nodes.length) },
        { id: "x", label: "Value", kind: "number", min: 0, max: 99, default: 50 },
      ],
      run(s, p) {
        const i = p.i as number;
        const n = s.nodes.length;
        if (i > n) return { frames: [], state: s, error: `Index ${i} is past the end: use 0 to ${n}.` };
        const full = tooMany(s);
        if (full) return { frames: [], state: s, error: full };
        const x = p.x as number;
        const frames = i === 0 ? frontFrames(s.nodes, x, all(2)) : i === n ? backFrames(s.nodes, x, all(3)) : middleAddFrames(s.nodes, i, x);
        const result = i === 0 ? "added at front" : i === n ? "added at back" : `added at ${i}, walked ${nearSteps(n, i)} from the ${i <= n - 1 - i ? "head" : "tail"}`;
        return { frames, state: { nodes: dllAdd(s.nodes, i, x) }, result };
      },
    },
    {
      id: "remove-front",
      label: "Remove at front",
      enabled: (s) => s.nodes.length > 0,
      run: (s) => ({ frames: frontRemoveFrames(s.nodes, FRONT_REMOVE), state: { nodes: dllRemove(s.nodes, 0) }, result: `removed ${s.nodes[0].value}` }),
    },
    {
      id: "remove-back",
      label: "Remove at back",
      enabled: (s) => s.nodes.length > 0,
      run: (s) => ({ frames: backRemoveFrames(s.nodes, BACK_REMOVE), state: { nodes: dllRemove(s.nodes, s.nodes.length - 1) }, result: `removed ${s.nodes.at(-1)!.value}` }),
    },
    {
      id: "remove-at",
      label: "Remove at index",
      params: [{ id: "i", label: "Index", kind: "number", min: 0, max: MAX_NODES - 1, default: (s) => Math.min(1, Math.max(0, s.nodes.length - 1)) }],
      enabled: (s) => s.nodes.length > 0,
      run(s, p) {
        const i = p.i as number;
        const n = s.nodes.length;
        if (i >= n) return { frames: [], state: s, error: `There is no node at index ${i}: use 0 to ${n - 1}.` };
        const frames = i === 0 ? frontRemoveFrames(s.nodes, all(2)) : i === n - 1 ? backRemoveFrames(s.nodes, all(3)) : middleRemoveFrames(s.nodes, i);
        const result = i === 0 || i === n - 1 ? `removed ${s.nodes[i].value}` : `removed ${s.nodes[i].value}, walked ${nearSteps(n, i)} from the ${i <= n - 1 - i ? "head" : "tail"}`;
        return { frames, state: { nodes: dllRemove(s.nodes, i) }, result };
      },
    },
    {
      id: "find",
      label: "Find",
      params: [{ id: "x", label: "Value", kind: "number", min: 0, max: 99, default: (s) => s.nodes.at(-1)?.value ?? 4 }],
      enabled: (s) => s.nodes.length > 0,
      run(s, p) {
        const x = p.x as number;
        const order = s.nodes;
        const frames: VizFrame[] = [dFrame(order, `Look for ${x} from the head. Values are in no order, so it is a scan either way.`, { ptrs: { cur: order[0].id }, line: 2 })];
        for (let i = 0; i < order.length; i++) {
          const seen = order.slice(0, i).map((m) => m.id);
          if (order[i].value === x) {
            frames.push(dFrame(order, `${x} found at index ${i}.`, { ptrs: { cur: order[i].id }, roles: { found: [order[i].id], sorted: seen }, line: 4 }));
            return { frames, state: s, result: `found at ${i}` };
          }
          frames.push(dFrame(order, `${order[i].value} is not ${x}: follow next.`, { ptrs: { cur: order[i].id }, roles: { compare: [order[i].id], sorted: seen }, activeEdges: [[order[i].id, order[i + 1]?.id ?? NULL_ID]], line: 5 }));
        }
        frames.push(dFrame(order, `cur reached null: ${x} is not in the list.`, { ptrs: { cur: null }, roles: { sorted: order.map((m) => m.id) }, line: 6 }));
        return { frames, state: s, result: "not found" };
      },
    },
  ],
  code: CODE,
  practice: [
    {
      id: "walk-steps",
      label: "Steps from the nearer end",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? rng.int(5, 6) : difficulty === 2 ? rng.int(7, 8) : 9;
        const vs = rng.distinct(n, 1, 60);
        const i = rng.int(1, n - 2);
        const add = rng.chance(0.5);
        const op = add ? `addAt(${i}, 50)` : `removeAt(${i})`;
        const steps = nearSteps(n, i);
        const fromHead = i <= n - 1 - i;
        if (difficulty === 3) {
          // compare with a singly linked list, which must walk from head to the node before i
          const single = i - 1;
          return {
            kind: "number",
            prompt: `The list holds ${n} values. **${op}** walks ${steps} steps in a doubly linked list. How many steps does a singly linked list need for the same op (it walks from head to the node before index ${i})?`,
            answer: single,
            explanation: `A singly linked list can only go forward, and it needs the node before index ${i}: ${single} step${single === 1 ? "" : "s"} from head. The doubly linked list walks to index ${i} itself from the nearer end: ${steps}.`,
            frame: dFrame(makeNodes(vs), `${n} nodes.`),
            data: { n, i, ask: "singly" },
          };
        }
        return {
          kind: "number",
          prompt: `This doubly linked list has ${n} nodes. How many pointer steps does **${op}** take to put cur on index ${i}, walking from the nearer end?`,
          answer: steps,
          explanation: `From head it is ${i} step${i === 1 ? "" : "s"}; from tail it is ${n} - 1 - ${i} = ${n - 1 - i}. The walk starts at the ${fromHead ? "head" : "tail"}, so ${steps}.`,
          frame: dFrame(makeNodes(vs), `${n} nodes.`),
          data: { n, i, ask: "doubly" },
        };
      },
    },
    {
      id: "rewired",
      label: "Which node's pointer changes",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 5 : 7;
        const vs = rng.distinct(n, 1, 60);
        const nodes = makeNodes(vs);
        let prompt: string;
        let answer: string;
        let why: string;
        let ask: string;
        let i: number;
        if (difficulty === 1) {
          i = rng.int(1, n - 2);
          ask = "remove-prev";
          answer = nodes[i + 1].id;
          prompt = `**removeAt(${i})** removes ${vs[i]}. Which node's **prev** pointer has to change? Tap it.`;
          why = `The node after ${vs[i]} pointed back at it; its prev must skip to ${vs[i - 1]}. That is ${vs[i + 1]}.`;
        } else if (difficulty === 2) {
          i = rng.int(1, n - 2);
          ask = "remove-next";
          answer = nodes[i - 1].id;
          prompt = `**removeAt(${i})** removes ${vs[i]}. Which node's **next** pointer has to change? Tap it.`;
          why = `The node before ${vs[i]} pointed forward to it; its next must skip to ${vs[i + 1]}. That is ${vs[i - 1]}.`;
        } else {
          i = rng.int(1, n - 1);
          const which = rng.pick(["next", "prev"] as const);
          ask = `add-${which}`;
          answer = which === "next" ? nodes[i - 1].id : nodes[i].id;
          prompt = `**addAt(${i}, 50)** puts a new node between ${vs[i - 1]} and ${vs[i]}. Apart from the new node, which node's **${which}** pointer changes? Tap it.`;
          why = which === "next" ? `The node before the gap, ${vs[i - 1]}, must point forward to the new node.` : `The node after the gap, ${vs[i]}, must point back to the new node.`;
        }
        return { kind: "pick", prompt, answer, explanation: why, frame: dFrame(nodes, `${n} nodes, head on the left.`), data: { values: vs, i, ask } };
      },
    },
    {
      id: "after-ops",
      label: "List after a few ops",
      generate(rng, difficulty): VizQuestion {
        const start = rng.distinct(rng.int(3, 4), 1, 40);
        const ops = randomOps(rng, start.length, difficulty + 1);
        const after = applyOps(start, ops);
        // hard: read it back from the tail, following prev pointers
        const backwards = difficulty === 3;
        const shown = backwards ? after.slice().reverse() : after;
        return {
          kind: "text",
          prompt: `Start with ${start.join(" ⇄ ")} and run ${ops.map((o) => `**${opText(o)}**`).join(", then ")}. Type the values ${backwards ? "from **tail to head** (following prev pointers)" : "from head to tail"}, separated by spaces.`,
          answer: [shown.join(" ")],
          explanation: `Indexes count from head = 0 and refer to the list when the op runs. The list ends as ${after.join(" ⇄ ")}${backwards ? `, so from the tail: ${shown.join(" ")}` : ""}.`,
          data: { values: start, ops, backwards },
        };
      },
    },
  ],
});
