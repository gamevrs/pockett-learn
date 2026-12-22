import type { GraphNode, Roles, TraceGraph } from "../../../../learn/widgets/iv/model.ts";

/**
 * Drawing helpers shared by the linked sims in this folder (singly, doubly and circular lists, stack, queue, deque).
 * Not a sim: the leading "_" keeps it out of the registry (scripts/gen-viz-index.mjs skips it).
 *
 * A chain is drawn as a directed graph. Node ids are unique and stable: a value's first node is the value ("5"), a
 * second node holding the same value gets a suffix ("5#2"). Every node carries a label, so the graph shows the value
 * whatever the id. The two null ends are nodes too: "null" on the right and "null-l" on the left (head.prev of a
 * doubly linked list), both labelled "null".
 */

export interface LNode {
  /** Unique within the list: the value, or the value plus "#k" for a repeated value. */
  id: string;
  value: number;
}

export const NULL_ID = "null";
/** The null on the left of a doubly linked list (head.prev). Labelled "null" like the right one. */
export const NULL_L = "null-l";

/** An id for a new node holding `value` that no node in `nodes` uses: "5", then "5#2", "5#3"... */
export function freshId(value: number, nodes: readonly LNode[]): string {
  const taken = new Set(nodes.map((n) => n.id));
  let id = String(value);
  for (let k = 2; taken.has(id); k++) id = `${value}#${k}`;
  return id;
}

/** What a node id shows: its value, or "null" for either null end. */
export const labelOf = (id: string) => (id === NULL_ID || id === NULL_L ? "null" : id.split("#")[0]);

/** What a pointer variable reads as in the vars table: the value of the node it is on, or "null". */
export const ptrValue = (id: string | null | undefined): number | string => (id === null || id === undefined || id === NULL_ID || id === NULL_L ? "null" : Number(labelOf(id)));

/** Nodes for a list of values, ids made unique as above. */
export function makeNodes(values: number[]): LNode[] {
  const out: LNode[] = [];
  for (const v of values) out.push({ id: freshId(v, out), value: v });
  return out;
}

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
  const nodes: GraphNode[] = ids.map((id, i) => ({ id, label: labelOf(id), ...(v.at?.[id] ?? pos[i]) }));
  for (const f of v.float ?? []) nodes.push({ id: f.node.id, label: String(f.node.value), x: f.x, y: f.y });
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
