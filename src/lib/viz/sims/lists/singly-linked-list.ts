import type { Roles, TraceGraph } from "../../../../learn/widgets/iv/model.ts";
import { numbersInput } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizQuestion } from "../../types.ts";

/**
 * Singly linked list with an optional tail pointer. Each node holds a value and a `next` pointer; `head` is the first
 * node and the last node points at null. Front ops are O(1). Reaching index i follows i pointers. With a tail pointer
 * add-at-back is O(1) too, but remove-at-back still walks: the node before the tail can't be reached backwards.
 *
 * Drawn as a directed graph. Graph nodes are labelled by their id, so a node's id is its value; a second node with
 * the same value gets the value plus an invisible zero-width space (U+200B), which keeps ids unique while the label
 * still reads as the value. The other linked sims in this folder import the drawing helpers below.
 */

// ── shared drawing helpers (also used by the doubly and circular lists, stack, queue and deque) ──

export interface LNode {
  /** Unique, and what the graph draws: the value, plus zero-width spaces for a repeated value. */
  id: string;
  value: number;
}

export const NULL_ID = "null";
const ZW = "\u200b";
/** The null on the left of a doubly linked list (head.prev). Graph labels are ids, so it is "null" plus a zero-width space. */
export const NULL_L = "null\u200b";

/** An id for a new node holding `value` that no node in `nodes` uses. */
export function freshId(value: number, nodes: readonly LNode[]): string {
  const taken = new Set(nodes.map((n) => n.id));
  let id = String(value);
  while (taken.has(id)) id += ZW;
  return id;
}

/** Nodes for a list of values, ids made unique as above. */
export function makeNodes(values: number[]): LNode[] {
  const out: LNode[] = [];
  for (const v of values) out.push({ id: freshId(v, out), value: v });
  return out;
}

/** Strip the zero-width spaces: what a node id reads as. */
export const shown = (id: string) => id.replaceAll(ZW, "");

/** Most nodes a chain is drawn with (two rows of six, with the null node). */
export const MAX_NODES = 10;

/** Row positions for `count` slots: one row up to 6, else a snake of two rows (the second runs right to left). */
export function slots(count: number): { x: number; y: number }[] {
  if (count <= 6) {
    const gap = count > 1 ? Math.min(15, 80 / (count - 1)) : 0;
    return Array.from({ length: count }, (_, i) => ({ x: Math.round(50 + (i - (count - 1) / 2) * gap), y: 35 }));
  }
  const per = Math.ceil(count / 2);
  const gap = 80 / (per - 1);
  return Array.from({ length: count }, (_, i) => (i < per ? { x: Math.round(10 + i * gap), y: 30 } : { x: Math.round(90 - (i - per) * gap), y: 80 }));
}

/** Where a node waiting to be linked is drawn: below the gap it will go into (before `index` of `count` slots). */
export function floatSpot(count: number, index: number): { x: number; y: number } {
  const s = slots(count);
  const y = count <= 6 ? 75 : 55;
  const a = s[index - 1];
  const b = s[index];
  if (a && b) return { x: Math.round(a.x === b.x ? a.x - 9 : (a.x + b.x) / 2), y };
  const one = (a ?? b)!;
  const gap = count > 1 ? Math.abs(s[1].x - s[0].x) || 15 : 15;
  const x = a ? one.x + gap / 2 : one.x - gap / 2;
  return { x: Math.round(Math.max(5, Math.min(95, x))), y };
}

const SHORT: Record<string, string> = { head: "hd", tail: "tl", prev: "prv", next: "nxt", front: "frt", back: "bk", last: "lst", node: "new", gone: "old" };

/** One badge for several pointer names on a node: full names when they fit 8 characters, else short ones. */
export function badgeText(names: string[]): string {
  const full = names.join(",");
  if (full.length <= 8) return full;
  const short = names.map((n) => SHORT[n] ?? n).join(",");
  if (short.length <= 8) return short;
  return names.map((n) => n[0]).join(",").slice(0, 8);
}

export interface ChainView {
  /** The chain, laid out left to right (snaking onto a second row when long). */
  order: LNode[];
  /** Draw a null node after the last one (singly and doubly linked lists). */
  nullNode?: boolean;
  /** Draw a second null node before the first one (doubly linked lists: head.prev). */
  leadNull?: boolean;
  /** Nodes drawn off the row, e.g. one about to be linked in. */
  float?: { node: LNode; x: number; y: number }[];
  /** Directed links. */
  links: [string, string][];
  /** Pointer variables: name -> node id, or null for the null node (or nothing, when there is no null node). */
  ptrs?: Record<string, string | null | undefined>;
  roles?: Roles<string>;
  activeEdges?: [string, string][];
  /** Positions to use instead of the row layout (circular lists). */
  at?: Record<string, { x: number; y: number }>;
}

export function chainGraph(v: ChainView): TraceGraph {
  const ids = [...(v.leadNull ? [NULL_L] : []), ...v.order.map((n) => n.id), ...(v.nullNode ? [NULL_ID] : [])];
  const pos = slots(ids.length);
  const nodes = ids.map((id, i) => ({ id, ...(v.at?.[id] ?? pos[i]) }));
  for (const f of v.float ?? []) nodes.push({ id: f.node.id, x: f.x, y: f.y });
  const names = new Map<string, string[]>();
  for (const [name, id] of Object.entries(v.ptrs ?? {})) {
    const target = id === null ? (v.nullNode ? NULL_ID : undefined) : id;
    if (target === undefined || !nodes.some((n) => n.id === target)) continue;
    names.set(target, [...(names.get(target) ?? []), name]);
  }
  const badges = Object.fromEntries([...names].map(([id, ns]) => [id, badgeText(ns)]));
  return { nodes, edges: v.links.map(([a, b]) => [a, b]), directed: true, roles: v.roles ?? {}, activeEdges: v.activeEdges ?? [], badges };
}

/** Links of a singly linked chain: each node to the next, the last to null. */
export function nextLinks(order: LNode[], toNull = true): [string, string][] {
  const out: [string, string][] = [];
  for (let i = 0; i + 1 < order.length; i++) out.push([order[i].id, order[i + 1].id]);
  if (toNull && order.length) out.push([order[order.length - 1].id, NULL_ID]);
  return out;
}

/** Links of a doubly linked chain: next pointers, prev pointers, head.prev to the left null and tail.next to the right one. */
export function dllLinks(order: LNode[]): [string, string][] {
  const out: [string, string][] = [];
  for (let i = 0; i + 1 < order.length; i++) out.push([order[i].id, order[i + 1].id], [order[i + 1].id, order[i].id]);
  if (order.length) out.push([order[0].id, NULL_L], [order[order.length - 1].id, NULL_ID]);
  return out;
}

export const values = (order: LNode[]) => order.map((n) => n.value);
export const arrow = (vs: number[]) => (vs.length ? `${vs.join(" → ")} → null` : "null");

// ── the singly linked list ──

export interface SllState {
  nodes: LNode[];
  useTail: boolean;
}

const CODE = {
  "add-front": ["addFront(x):", "  node = new node holding x", "  node.next = head", "  head = node", "  if tail is null: tail = node", "  size = size + 1"],
  "add-back": [
    "addBack(x):",
    "  node = new node holding x, next = null",
    "  if head is null: head = node",
    "  else:",
    "    if keeping a tail: last = tail",
    "    else: last = head; step until last.next is null",
    "    last.next = node",
    "  tail = node",
    "  size = size + 1",
  ],
  "add-at": [
    "addAt(i, x):",
    "  node = new node holding x",
    "  if i == 0: node.next = head; head = node",
    "  else:",
    "    prev = head, then step i - 1 times",
    "    node.next = prev.next",
    "    prev.next = node",
    "  if node.next is null: tail = node",
    "  size = size + 1",
  ],
  "remove-front": ["removeFront():", "  x = head.value", "  head = head.next", "  if head is null: tail = null", "  size = size - 1", "  return x"],
  "remove-back": [
    "removeBack():",
    "  if head.next is null: head = null; tail = null",
    "  else:",
    "    prev = head",
    "    while prev.next.next is not null:",
    "      prev = prev.next",
    "    prev.next = null",
    "    tail = prev",
    "  size = size - 1",
  ],
  "remove-at": [
    "removeAt(i):",
    "  if i == 0: head = head.next",
    "  else:",
    "    prev = head, then step i - 1 times",
    "    gone = prev.next",
    "    prev.next = gone.next",
    "    if prev.next is null: tail = prev",
    "  if head is null: tail = null",
    "  size = size - 1",
  ],
  find: ["find(x):", "  cur = head; i = 0", "  while cur is not null:", "    if cur.value == x: return i", "    cur = cur.next; i = i + 1", "  return -1"],
  reverse: ["reverse():", "  prev = null; cur = head; tail = head", "  while cur is not null:", "    next = cur.next", "    cur.next = prev", "    prev = cur", "    cur = next", "  head = prev"],
  "tail-pointer": ["setTail(on):", "  if on: tail = head", "    step tail until tail.next is null", "  else: tail = null (addBack walks again)"],
};

const tailOf = (s: SllState) => (s.useTail ? (s.nodes.at(-1)?.id ?? null) : undefined);

function sllVars(s: { nodes: LNode[]; useTail: boolean }, extra: Record<string, string | number> = {}) {
  return { size: s.nodes.length, head: s.nodes[0]?.value ?? "null", tail: s.useTail ? (s.nodes.at(-1)?.value ?? "null") : "(not kept)", ...extra };
}

/** A frame of the list as it stands (the usual case): the chain, head/tail badges, plus extra pointers and marks. */
function listFrame(s: SllState, note: string, o: { ptrs?: Record<string, string | null | undefined>; roles?: Roles<string>; activeEdges?: [string, string][]; line?: number; vars?: Record<string, string | number> } = {}): VizFrame {
  return {
    graph: chainGraph({ order: s.nodes, nullNode: true, links: nextLinks(s.nodes), ptrs: { head: s.nodes[0]?.id ?? null, tail: tailOf(s), ...o.ptrs }, roles: o.roles, activeEdges: o.activeEdges }),
    vars: sllVars(s, o.vars),
    ...(o.line ? { line: o.line } : {}),
    note,
  };
}

/** Frames of `prev` (or `last`, `cur`) walking from head to index `to`, one per step; returns the frames. */
function walkFrames(s: SllState, to: number, name: string, line: number, why: (i: number) => string): VizFrame[] {
  const frames: VizFrame[] = [];
  for (let i = 0; i <= to; i++) {
    const n = s.nodes[i];
    frames.push(listFrame(s, why(i), { ptrs: { [name]: n.id }, roles: { compare: [n.id], sorted: s.nodes.slice(0, i).map((m) => m.id) }, activeEdges: i ? [[s.nodes[i - 1].id, n.id]] : [], line }));
  }
  return frames;
}

/** Plain list ops without frames (practice answers and op results). */
export function sllAdd(nodes: LNode[], i: number, x: number): LNode[] {
  const out = nodes.slice();
  out.splice(i, 0, { id: freshId(x, nodes), value: x });
  return out;
}
export function sllRemove(nodes: LNode[], i: number): LNode[] {
  const out = nodes.slice();
  out.splice(i, 1);
  return out;
}

/** Frames for inserting `x` at index i (0..n), for the three add listings. */
function addFrames(s: SllState, i: number, x: number, kind: "add-front" | "add-back" | "add-at"): VizFrame[] {
  const n = s.nodes.length;
  const node: LNode = { id: freshId(x, s.nodes), value: x };
  const next = s.nodes[i] ?? null;
  const prev = i > 0 ? s.nodes[i - 1] : null;
  const frames: VizFrame[] = [];
  const spot = floatSpot(n + 1, i);
  const after = sllAdd(s.nodes, i, x);
  const final = { nodes: after, useTail: s.useTail };
  const base = { head: s.nodes[0]?.id ?? null, tail: tailOf(s) };
  const L = kind === "add-front" ? { make: 2, link: 3, head: 4, tail: 5, size: 6 } : kind === "add-back" ? { make: 2, link: 7, head: 3, tail: 8, size: 9 } : { make: 2, link: 6, head: 3, tail: 8, size: 9, prevLink: 7 };
  // draw the new node off the row; its next is null until it is linked (add-back keeps it null)
  const pic = (links: [string, string][], note: string, line: number, ptrs: Record<string, string | null | undefined>, roles: Roles<string>, activeEdges: [string, string][] = []): VizFrame => ({
    graph: chainGraph({ order: s.nodes, nullNode: true, float: [{ node, ...spot }], links, ptrs, roles, activeEdges }),
    vars: sllVars(s),
    line,
    note,
  });
  const chain = nextLinks(s.nodes);
  frames.push(pic(kind === "add-back" ? [...chain, [node.id, NULL_ID]] : chain, `Make a new node holding ${x}.${kind === "add-back" ? " Its next is null: it will be the last node." : " Nothing points to it yet."}`, L.make, { ...base, node: node.id }, { swap: [node.id] }));

  if (i === 0) {
    // front: the new node points at the old head, then head moves
    const linked: [string, string][] = [...chain, [node.id, next?.id ?? NULL_ID]];
    if (kind === "add-back") {
      frames.push(pic(linked, `The list is empty, so the new node becomes the head.`, L.head, { ...base, head: node.id, node: node.id }, { swap: [node.id] }));
    } else {
      frames.push(pic(linked, next ? `Point the new node at the current head, ${next.value}, so the whole list hangs off it.` : "The list is empty, so the new node's next is null.", kind === "add-front" ? L.link : L.head, { ...base, node: node.id }, { swap: [node.id] }, [[node.id, next?.id ?? NULL_ID]]));
      frames.push(pic(linked, `Move head to the new node. No walking was needed: O(1).`, L.head, { ...base, head: node.id }, { swap: [node.id] }));
    }
  } else {
    // walk to the node before index i (with a tail pointer, add-back jumps there)
    const jump = kind === "add-back" && s.useTail;
    const who = kind === "add-back" ? "last" : "prev";
    if (jump) {
      frames.push(pic([...chain, [node.id, NULL_ID]], `The tail pointer already marks the last node, ${prev!.value}, so there is no walk: O(1).`, 5, { ...base, last: prev!.id, node: node.id }, { swap: [node.id], compare: [prev!.id] }));
    } else {
      for (let k = 0; k < i; k++) {
        const at = s.nodes[k];
        const note =
          k === 0
            ? kind === "add-back"
              ? `No tail pointer: start at head, ${at.value}, and step until next is null.`
              : i === 1
                ? `${who} starts at head, ${at.value}: already the node before the gap.`
                : `Start ${who} at head, ${at.value}. It must stop at index ${i - 1}, the node before the gap.`
            : k === i - 1
              ? kind === "add-back"
                ? `${at.value}'s next is null: this is the last node, after ${k} step${k === 1 ? "" : "s"}.`
                : `Step ${k}: ${who} reaches index ${k}, the node before the gap.`
              : `Step ${k}: ${who} moves to ${at.value}.`;
        frames.push(pic(kind === "add-back" ? [...chain, [node.id, NULL_ID]] : chain, note, kind === "add-back" ? 6 : 5, { ...base, [who]: at.id, node: node.id }, { swap: [node.id], compare: [at.id], sorted: s.nodes.slice(0, k).map((m) => m.id) }, k ? [[s.nodes[k - 1].id, at.id]] : []));
      }
    }
    const nextId = next?.id ?? NULL_ID;
    if (kind === "add-at") {
      const half: [string, string][] = [...chain, [node.id, nextId]];
      frames.push(pic(half, `First point the new node at ${next ? next.value : "null"}, ${prev!.value}'s current next. Doing this first means nothing gets lost.`, 6, { ...base, prev: prev!.id, node: node.id }, { swap: [node.id], compare: [prev!.id] }, [[node.id, nextId]]));
    }
    const rewired: [string, string][] = [...chain.filter(([a]) => a !== prev!.id), [prev!.id, node.id], [node.id, nextId]];
    frames.push(
      pic(
        rewired,
        kind === "add-back" ? `Link ${prev!.value}'s next to the new node.` : `Now ${prev!.value}'s next can switch to the new node. Two pointers changed; nothing moved in memory.`,
        L.link + (kind === "add-at" ? 1 : 0),
        { ...base, [kind === "add-back" ? "last" : "prev"]: prev!.id, node: node.id },
        { swap: [node.id], compare: [prev!.id] },
        [[prev!.id, node.id]],
      ),
    );
  }
  if (s.useTail && i === n) {
    frames.push({ ...listFrame(final, `The new node is last, so tail moves to it.`, { roles: { swap: [node.id] }, line: L.tail }) });
  }
  frames.push(listFrame(final, `${x} is in at index ${i}. List: ${arrow(values(after))}.`, { roles: { swap: [node.id] }, line: L.size }));
  return frames;
}

function removeFrames(s: SllState, i: number, kind: "remove-front" | "remove-back" | "remove-at"): VizFrame[] {
  const n = s.nodes.length;
  const gone = s.nodes[i];
  const frames: VizFrame[] = [];
  const after = sllRemove(s.nodes, i);
  const final = { nodes: after, useTail: s.useTail };
  const chain = nextLinks(s.nodes);
  const base = { head: s.nodes[0].id, tail: tailOf(s) };
  const g = (links: [string, string][], ptrs: Record<string, string | null | undefined>, roles: Roles<string>, activeEdges: [string, string][] = []) => chainGraph({ order: s.nodes, nullNode: true, links, ptrs: { ...base, ...ptrs }, roles, activeEdges });
  if (i === 0) {
    const L = kind === "remove-back" ? { head: 2 } : { head: kind === "remove-front" ? 3 : 2 };
    if (kind === "remove-front") frames.push({ graph: g(chain, {}, { removed: [gone.id] }), vars: sllVars(s), line: 2, note: `Remove the head, ${gone.value}. Keep its value to return.` });
    const newHead = s.nodes[1]?.id ?? null;
    frames.push({
      graph: g(chain, { head: newHead, ...(kind === "remove-back" && s.useTail ? { tail: null } : {}) }, { removed: [gone.id], ...(newHead ? { swap: [newHead] } : {}) }, [[gone.id, newHead ?? NULL_ID]]),
      vars: sllVars(s),
      line: L.head,
      note: kind === "remove-back" ? `${gone.value} is the only node: head and tail both become null.` : newHead ? `Move head to ${gone.value}'s next, ${s.nodes[1].value}. Nothing points at ${gone.value} now, so it is gone: O(1).` : `${gone.value} was the only node, so head becomes null.`,
    });
    if (n === 1 && s.useTail && kind !== "remove-back") frames.push({ graph: g(chain, { head: null, tail: null }, { removed: [gone.id] }), vars: sllVars(s), line: kind === "remove-front" ? 4 : 8, note: "The list is empty, so tail becomes null too." });
  } else {
    const L = kind === "remove-back" ? { start: 4, step: 6, link: 7, tail: 8 } : { start: 4, step: 4, link: 6, tail: 7 };
    for (let k = 0; k < i; k++) {
      const at = s.nodes[k];
      const stop = k === i - 1;
      let note: string;
      if (kind === "remove-back") {
        const lead = k === 0 ? (s.useTail ? "tail can't step backwards, so walk prev from head. " : "Walk prev from head. ") : "";
        note = stop ? `${lead}${at.value}.next.next is null, so ${at.value} is second to last: stop here.` : `${lead}${at.value}.next.next is not null yet, so step on.`;
      } else if (k === 0) note = i === 1 ? `prev starts at head, ${at.value}, already just before the node to remove.` : `Start prev at head, ${at.value}. It must stop at index ${i - 1}, just before the node to remove.`;
      else note = `Step ${k}: prev moves to ${at.value}.`;
      frames.push({ graph: g(chain, { prev: at.id }, { compare: [at.id], removed: k === i - 1 ? [gone.id] : [], sorted: s.nodes.slice(0, k).map((m) => m.id) }, k ? [[s.nodes[k - 1].id, at.id]] : []), vars: sllVars(s), line: k === 0 ? L.start : L.step, note });
    }
    const prev = s.nodes[i - 1];
    const nextId = s.nodes[i + 1]?.id ?? NULL_ID;
    if (kind === "remove-at") frames.push({ graph: g(chain, { prev: prev.id, gone: gone.id }, { compare: [prev.id], removed: [gone.id] }), vars: sllVars(s), line: 5, note: `gone is ${gone.value}, the node after prev.` });
    const bypass: [string, string][] = [...chain.filter(([a]) => a !== prev.id), [prev.id, nextId]];
    frames.push({
      graph: g(bypass, { prev: prev.id }, { compare: [prev.id], removed: [gone.id] }, [[prev.id, nextId]]),
      vars: sllVars(s),
      line: L.link,
      note: nextId === NULL_ID ? `Set ${prev.value}'s next to null. ${gone.value} is cut off.` : `Point ${prev.value}'s next past ${gone.value}, straight to ${s.nodes[i + 1].value}. Nothing reaches ${gone.value} now.`,
    });
    if (i === n - 1 && s.useTail) frames.push({ graph: g(bypass, { prev: prev.id, tail: prev.id }, { swap: [prev.id], removed: [gone.id] }), vars: sllVars(s), line: L.tail, note: `${prev.value} is the last node now, so tail moves back to it.` });
  }
  const sizeLine = kind === "remove-front" ? 5 : 9;
  frames.push(listFrame(final, `Removed ${gone.value}. List: ${arrow(values(after))}.`, { line: sizeLine }));
  return frames;
}

function findFrames(s: SllState, x: number): { frames: VizFrame[]; at: number } {
  const frames: VizFrame[] = [];
  frames.push(listFrame(s, `Look for ${x}, starting at head. A linked list can only be read in order.`, { ptrs: { cur: s.nodes[0]?.id ?? null }, line: 2 }));
  for (let i = 0; i < s.nodes.length; i++) {
    const n = s.nodes[i];
    const seen = s.nodes.slice(0, i).map((m) => m.id);
    if (n.value === x) {
      frames.push(listFrame(s, `${n.value} == ${x}: found at index ${i}, after following ${i} next pointer${i === 1 ? "" : "s"}.`, { ptrs: { cur: n.id }, roles: { found: [n.id], sorted: seen }, line: 4, vars: { i } }));
      return { frames, at: i };
    }
    frames.push(listFrame(s, `${n.value} is not ${x}: move cur to the next node.`, { ptrs: { cur: n.id }, roles: { compare: [n.id], sorted: seen }, activeEdges: [[n.id, s.nodes[i + 1]?.id ?? NULL_ID]], line: 5, vars: { i } }));
  }
  frames.push(listFrame(s, `cur reached null: ${x} is not in the list.`, { ptrs: { cur: null }, roles: { sorted: s.nodes.map((m) => m.id) }, line: 6 }));
  return { frames, at: -1 };
}

function reverseFrames(s: SllState): VizFrame[] {
  const order = s.nodes;
  const n = order.length;
  const frames: VizFrame[] = [];
  // links[i] = where node i points now; reversing flips them one at a time
  const link: string[] = order.map((_, i) => order[i + 1]?.id ?? NULL_ID);
  const g = (ptrs: Record<string, string | null | undefined>, roles: Roles<string>, active: [string, string][] = []) =>
    chainGraph({ order, nullNode: true, links: order.map((m, i) => [m.id, link[i]] as [string, string]), ptrs: { head: order[0]?.id ?? null, ...(s.useTail ? { tail: order[0]?.id ?? null } : {}), ...ptrs }, roles, activeEdges: active });
  const vars = (prev: number | string, cur: number | string) => ({ size: n, prev, cur });
  frames.push({ graph: g({ prev: null, cur: order[0]?.id ?? null }, {}), vars: vars("null", order[0]?.value ?? "null"), line: 2, note: `Walk the list once, turning each next pointer around. prev starts at null; tail will be the old head.` });
  for (let i = 0; i < n; i++) {
    const cur = order[i];
    const nxt = order[i + 1]?.id ?? null;
    const prevId = i > 0 ? order[i - 1].id : null;
    const done = order.slice(0, i).map((m) => m.id);
    frames.push({ graph: g({ prev: prevId, cur: cur.id, next: nxt }, { compare: [cur.id], sorted: done }), vars: vars(order[i - 1]?.value ?? "null", cur.value), line: 4, note: `Save next = ${nxt ? order[i + 1].value : "null"} first: once ${cur.value}'s pointer turns, the rest of the list would be lost.` });
    link[i] = prevId ?? NULL_ID;
    frames.push({ graph: g({ prev: prevId, cur: cur.id, next: nxt }, { swap: [cur.id], sorted: done }, [[cur.id, link[i]]]), vars: vars(order[i - 1]?.value ?? "null", cur.value), line: 5, note: `Turn ${cur.value}'s next around to ${prevId ? order[i - 1].value : "null"}.` });
    frames.push({ graph: g({ prev: cur.id, cur: nxt }, { sorted: [...done, cur.id] }), vars: vars(cur.value, nxt ? order[i + 1].value : "null"), line: 7, note: nxt ? `Move prev to ${cur.value} and cur to ${order[i + 1].value}.` : `Move prev to ${cur.value}; cur is now null, so every pointer has turned.` });
  }
  const after = order.slice().reverse();
  frames.push(listFrame({ nodes: after, useTail: s.useTail }, n ? `head = prev = ${after[0].value}. Reversed in one pass with O(1) extra space: ${arrow(values(after))}.` : "The list is empty: nothing to reverse.", { line: 8 }));
  return frames;
}

const view = (s: SllState): VizFrame => listFrame(s, s.nodes.length ? `${s.nodes.length} node${s.nodes.length === 1 ? "" : "s"}: ${arrow(values(s.nodes))}. ${s.useTail ? "head and tail are both kept." : "Only head is kept."}` : "An empty list: head is null.");

const tooMany = (s: SllState) => (s.nodes.length >= MAX_NODES ? `This lab draws at most ${MAX_NODES} nodes. Remove one first.` : null);

// ── practice ──

type PlainOp = { op: "addFront" | "addBack"; x: number } | { op: "removeFront" | "removeBack" } | { op: "addAt"; i: number; x: number } | { op: "removeAt"; i: number };
const opText = (o: PlainOp) => ("i" in o ? `${o.op}(${o.i}${"x" in o ? `, ${o.x}` : ""})` : "x" in o ? `${o.op}(${o.x})` : `${o.op}()`);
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
function randomOps(rng: Rng, start: number, count: number): PlainOp[] {
  const ops: PlainOp[] = [];
  let n = start;
  for (let k = 0; k < count; k++) {
    const kinds = n > 1 ? ["addFront", "addBack", "addAt", "removeFront", "removeBack", "removeAt"] : ["addFront", "addBack", "addAt"];
    const op = rng.pick(kinds);
    const x = rng.int(50, 99);
    if (op === "addFront" || op === "addBack") ops.push({ op, x });
    else if (op === "addAt") ops.push({ op, i: rng.int(1, n), x });
    else if (op === "removeAt") ops.push({ op, i: rng.int(1, n - 1) });
    else ops.push({ op: op as "removeFront" | "removeBack" });
    n += op.startsWith("add") ? 1 : -1;
  }
  return ops;
}

const plainFrame = (vs: number[], useTail: boolean, note: string): VizFrame => listFrame({ nodes: makeNodes(vs), useTail }, note);

export default defineSim<SllState, number[]>({
  slug: "singly-linked-list",
  title: "Singly linked list",
  category: "lists",
  summary: "Nodes joined by next pointers: O(1) at the head, a walk to reach anywhere else.",
  intro:
    "Each node holds a value and a pointer to the next node; the last one points at **null**. The list only knows its `head` (and, if you keep one, its `tail`), so reaching index i means following i pointers.\n\nAdding or removing is just re-pointing one or two `next` fields. The filled node was just **linked in**, the dashed one is being **removed**, and the outlined one is where the walking pointer is now. Turn the tail pointer off to see add-at-back become a walk, and note that remove-at-back walks either way.",
  kind: "structure",
  keywords: ["linked list", "node", "next pointer", "head", "tail", "reverse"],
  complexity: [
    { label: "Add / remove at front", value: "O(1)", note: "Re-point head." },
    { label: "Add at back", value: "O(1) with tail, O(n) without", note: "Without a tail pointer, walk to the last node first." },
    { label: "Remove at back", value: "O(n)", note: "Even with a tail: the node before it is only reachable from head." },
    { label: "Get / add / remove at index i", value: "O(i)", note: "Follow i pointers from head." },
    { label: "Find, reverse", value: "O(n)", note: "Reverse needs only O(1) extra space." },
  ],
  input: numbersInput({
    label: "Values, head first",
    minLen: 0,
    maxLen: MAX_NODES - 1,
    min: 0,
    max: 99,
    randomLen: [3, 6],
    default: "8, 23, 4, 15",
    presets: [
      { label: "Four nodes", text: "8, 23, 4, 15" },
      { label: "One node", text: "42" },
      { label: "Sorted", text: "3, 9, 14, 20, 31, 46" },
      { label: "Duplicates", text: "7, 2, 7, 7" },
      { label: "Empty list", text: "" },
    ],
  }),
  init: (vs) => ({ nodes: makeNodes(vs), useTail: true }),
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
        return { frames: addFrames(s, 0, p.x as number, "add-front"), state: { ...s, nodes: sllAdd(s.nodes, 0, p.x as number) }, result: "added at front" };
      },
    },
    {
      id: "add-back",
      label: "Add at back",
      params: [{ id: "x", label: "Value", kind: "number", min: 0, max: 99, default: 50 }],
      run(s, p) {
        const full = tooMany(s);
        if (full) return { frames: [], state: s, error: full };
        const n = s.nodes.length;
        return { frames: addFrames(s, n, p.x as number, "add-back"), state: { ...s, nodes: sllAdd(s.nodes, n, p.x as number) }, result: s.useTail || n <= 1 ? "added at back, no walk" : `added at back after ${n - 1} steps` };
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
        if (i > s.nodes.length) return { frames: [], state: s, error: `Index ${i} is past the end: use 0 to ${s.nodes.length}.` };
        const full = tooMany(s);
        if (full) return { frames: [], state: s, error: full };
        return { frames: addFrames(s, i, p.x as number, "add-at"), state: { ...s, nodes: sllAdd(s.nodes, i, p.x as number) }, result: `added at ${i}` };
      },
    },
    {
      id: "remove-front",
      label: "Remove at front",
      enabled: (s) => s.nodes.length > 0,
      run: (s) => ({ frames: removeFrames(s, 0, "remove-front"), state: { ...s, nodes: sllRemove(s.nodes, 0) }, result: `removed ${s.nodes[0].value}` }),
    },
    {
      id: "remove-back",
      label: "Remove at back",
      enabled: (s) => s.nodes.length > 0,
      run: (s) => ({ frames: removeFrames(s, s.nodes.length - 1, "remove-back"), state: { ...s, nodes: sllRemove(s.nodes, s.nodes.length - 1) }, result: `removed ${s.nodes.at(-1)!.value} after ${Math.max(0, s.nodes.length - 2)} steps` }),
    },
    {
      id: "remove-at",
      label: "Remove at index",
      params: [{ id: "i", label: "Index", kind: "number", min: 0, max: MAX_NODES - 1, default: (s) => Math.min(1, Math.max(0, s.nodes.length - 1)) }],
      enabled: (s) => s.nodes.length > 0,
      run(s, p) {
        const i = p.i as number;
        if (i >= s.nodes.length) return { frames: [], state: s, error: `There is no node at index ${i}: use 0 to ${s.nodes.length - 1}.` };
        return { frames: removeFrames(s, i, "remove-at"), state: { ...s, nodes: sllRemove(s.nodes, i) }, result: `removed ${s.nodes[i].value}` };
      },
    },
    {
      id: "find",
      label: "Find",
      params: [{ id: "x", label: "Value", kind: "number", min: 0, max: 99, default: (s) => s.nodes.at(-1)?.value ?? 4 }],
      enabled: (s) => s.nodes.length > 0,
      run(s, p) {
        const { frames, at } = findFrames(s, p.x as number);
        return { frames, state: s, result: at < 0 ? "not found" : `found at ${at}` };
      },
    },
    {
      id: "reverse",
      label: "Reverse",
      enabled: (s) => s.nodes.length > 0,
      run: (s) => ({ frames: reverseFrames(s), state: { ...s, nodes: s.nodes.slice().reverse() }, result: "reversed" }),
    },
    {
      id: "tail-pointer",
      label: "Tail pointer",
      params: [{ id: "on", label: "Keep a tail pointer", kind: "toggle", default: true }],
      run(s, p) {
        const on = p.on === true;
        const next = { ...s, useTail: on };
        if (on === s.useTail) return { frames: [listFrame(s, `The tail pointer is already ${on ? "on" : "off"}.`, { line: on ? 2 : 4 })], state: s, result: "no change" };
        if (!on) return { frames: [listFrame(next, "Forget the tail. add-at-back now has to walk from head to find the last node.", { line: 4 })], state: next, result: "tail off" };
        const frames = s.nodes.length ? walkFrames(s, s.nodes.length - 1, "tail", 3, (i) => (i === s.nodes.length - 1 ? `${s.nodes[i].value}'s next is null: tail points here from now on.` : i === 0 ? `Find the last node once: start at head, ${s.nodes[0].value}.` : `Step to ${s.nodes[i].value}.`)) : [];
        if (frames.length) frames[0] = { ...frames[0], line: 2 };
        frames.push(listFrame(next, s.nodes.length ? "Tail is kept up to date from now on, so add-at-back needs no walk." : "The list is empty, so tail is null for now. It will follow every add at the back.", { line: s.nodes.length ? 3 : 2 }));
        return { frames, state: next, result: "tail on" };
      },
    },
  ],
  code: CODE,
  practice: [
    {
      id: "steps",
      label: "Pointer steps an op takes",
      generate(rng, difficulty): VizQuestion {
        const n = rng.int(4, difficulty === 1 ? 6 : 9);
        const vs = rng.distinct(n, 1, 60);
        let op: string;
        let useTail = true;
        let answer: number;
        let why: string;
        if (difficulty === 1) {
          useTail = rng.chance(0.5);
          op = "addBack(50)";
          answer = useTail ? 0 : n - 1;
          why = useTail ? "The tail pointer already marks the last node, so no step is needed." : `Without a tail pointer, walk from head to the last node: index ${n - 1}, so ${n - 1} steps.`;
        } else if (difficulty === 2) {
          const i = rng.int(1, n - 1);
          const add = rng.chance(0.5);
          op = add ? `addAt(${i}, 50)` : `removeAt(${i})`;
          answer = i - 1;
          why = `Both stop prev at index ${i - 1}, the node before the change. Starting from head (index 0), that is ${i - 1} step${i === 2 ? "" : "s"}.`;
        } else {
          useTail = true;
          if (rng.chance(0.5)) {
            op = "removeBack()";
            answer = n - 2;
            why = `Even with a tail pointer, removeBack needs the second-to-last node, at index ${n - 2}, and can only reach it from head: ${n - 2} steps.`;
          } else {
            const k = rng.int(1, n - 1);
            op = `find(${vs[k]})`;
            answer = k;
            why = `${vs[k]} is at index ${k}, and each step moves cur one node from head: ${k} steps.`;
          }
        }
        return {
          kind: "number",
          prompt: `The list is ${arrow(vs)}${useTail ? ", with a tail pointer" : ", **without** a tail pointer"}. How many times does **${op}** step a pointer to the next node?`,
          answer,
          explanation: why,
          frame: plainFrame(vs, useTail, `${n} nodes.`),
          data: { values: vs, op, useTail },
        };
      },
    },
    {
      id: "after-ops",
      label: "List after a few ops",
      generate(rng, difficulty): VizQuestion {
        const start = rng.distinct(rng.int(3, 4), 1, 40);
        const ops = randomOps(rng, start.length, difficulty + 1);
        const after = applyOps(start, ops);
        return {
          kind: "text",
          prompt: `Start with ${arrow(start)} and run ${ops.map((o) => `**${opText(o)}**`).join(", then ")}. Type the values from head to tail, separated by spaces.`,
          answer: [after.join(" ")],
          explanation: `Indexes count from head = 0 and refer to the list as it is when the op runs. Result: ${arrow(after)}.`,
          frame: plainFrame(start, true, "The list before the ops."),
          data: { values: start, ops },
        };
      },
    },
    {
      id: "reverse-pointers",
      label: "Where reverse's pointers are",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 4 : difficulty === 2 ? 5 : 7;
        const vs = rng.distinct(n, 1, 60);
        const k = rng.int(1, difficulty === 1 ? 2 : n - 1);
        const which = difficulty === 1 ? "prev" : rng.pick(["prev", "cur"] as const);
        // after k full loop iterations: prev is the node at index k - 1, cur the node at index k (or null)
        const nodes = makeNodes(vs);
        const answer = which === "prev" ? nodes[k - 1].id : (nodes[k]?.id ?? NULL_ID);
        return {
          kind: "pick",
          prompt: `reverse() runs on this list. After the loop body has run **${k}** time${k === 1 ? "" : "s"}, which node does **${which}** point at? Tap it.`,
          answer,
          explanation: `Each pass turns one pointer around and moves both prev and cur one node along the original list. After ${k} pass${k === 1 ? "" : "es"} prev is at index ${k - 1} (${vs[k - 1]}) and cur at index ${k} (${vs[k] ?? "null"}).`,
          frame: listFrame({ nodes, useTail: false }, "The list before reverse() starts."),
          data: { values: vs, k, which },
        };
      },
    },
  ],
});
