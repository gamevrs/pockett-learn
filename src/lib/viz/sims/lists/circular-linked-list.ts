import type { Roles } from "../../../../learn/widgets/iv/model.ts";
import { numbersInput } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizQuestion } from "../../types.ts";
import { chainGraph, freshId, makeNodes, ptrValue, type LNode } from "./_linked.ts";

/**
 * Circular singly linked list that stores only `tail`: the last node points back to the first, so head is always
 * tail.next. Adding at either end is "insert after tail" (add-at-back then also moves tail), rotating is moving tail
 * one step, and a scan has to count nodes because no pointer is ever null. Eliminate-every-k (the Josephus game)
 * shows why a ring is handy: counting simply wraps around.
 *
 * The ring is kept in drawing order (`ring`), with `tail` an index into it, so rotating moves the badges, not the
 * nodes. Nodes sit on an ellipse, clockwise from the top.
 */

export interface CllState {
  ring: LNode[];
  /** Index of the tail in `ring`; -1 when empty. */
  tail: number;
}

const MAX = 10;

const CODE = {
  "add-front": ["addFront(x):", "  node = new node holding x", "  if tail is null: node.next = node; tail = node", "  else:", "    node.next = tail.next", "    tail.next = node", "  size = size + 1"],
  "add-back": ["addBack(x):", "  node = new node holding x", "  if tail is null: node.next = node", "  else:", "    node.next = tail.next", "    tail.next = node", "  tail = node", "  size = size + 1"],
  "remove-front": ["removeFront():", "  head = tail.next", "  if head == tail: tail = null", "  else: tail.next = head.next", "  size = size - 1", "  return head.value"],
  rotate: ["rotate(k):", "  repeat k times:", "    tail = tail.next", "  head is always tail.next"],
  find: ["find(x):", "  cur = tail.next; i = 0", "  repeat size times:", "    if cur.value == x: return i", "    cur = cur.next; i = i + 1", "  return -1: back where it started"],
  eliminate: [
    "eliminate(k):",
    "  prev = tail",
    "  while size > 1:",
    "    repeat k - 1 times: prev = prev.next",
    "    gone = prev.next",
    "    prev.next = gone.next",
    "    if gone == tail: tail = prev",
    "    size = size - 1",
    "  the one node left survives",
  ],
};

const headIdx = (s: CllState) => (s.ring.length ? (s.tail + 1) % s.ring.length : -1);
/** Values from head round to tail. */
export const fromHead = (s: CllState) => s.ring.map((_, k) => s.ring[(s.tail + 1 + k) % s.ring.length].value);

/** Ellipse positions, clockwise from the top. */
function ringSpots(n: number): { x: number; y: number }[] {
  if (n === 1) return [{ x: 50, y: 14 }];
  return Array.from({ length: n }, (_, j) => {
    const a = (2 * Math.PI * j) / n;
    return { x: Math.round(50 + 36 * Math.sin(a)), y: Math.round(50 - 38 * Math.cos(a)) };
  });
}
const placeAll = (ring: LNode[]) => Object.fromEntries(ring.map((n, j) => [n.id, ringSpots(ring.length)[j]]));
const ringLinks = (ring: LNode[]): [string, string][] => ring.map((n, j) => [n.id, ring[(j + 1) % ring.length].id]);

interface Look {
  float?: LNode;
  links?: [string, string][];
  ptrs?: Record<string, string | null | undefined>;
  roles?: Roles<string>;
  activeEdges?: [string, string][];
  line?: number;
  /** Fixed positions (eliminate keeps survivors where they were). */
  at?: Record<string, { x: number; y: number }>;
  vars?: Record<string, string | number>;
}

function cFrame(s: CllState, note: string, o: Look = {}): VizFrame {
  const n = s.ring.length;
  const at = o.at ?? placeAll(s.ring);
  const float = o.float ? [{ node: o.float, ...(n === 0 ? { x: 50, y: 50 } : n <= 2 ? { x: 82, y: 50 } : { x: 50, y: 50 }) }] : undefined;
  const ptrs: Record<string, string | null | undefined> = { head: n ? s.ring[headIdx(s)].id : undefined, tail: n ? s.ring[s.tail].id : undefined, ...o.ptrs };
  return {
    graph: chainGraph({ order: s.ring, at, float, links: o.links ?? ringLinks(s.ring), ptrs, roles: o.roles, activeEdges: o.activeEdges }),
    vars: { size: n, tail: ptrValue(ptrs.tail), head: ptrs.head ? `${ptrValue(ptrs.head)} (tail.next)` : "null", ...o.vars },
    ...(o.line ? { line: o.line } : {}),
    note,
  };
}

const loop = (vs: number[]) => (vs.length ? `${vs.join(" → ")} → back to ${vs[0]}` : "empty");

/** Insert x right after tail (the front); `back` also moves tail onto it. Plain, no frames. */
export function cllAdd(s: CllState, x: number, back: boolean): CllState {
  const node = { id: freshId(x, s.ring), value: x };
  if (!s.ring.length) return { ring: [node], tail: 0 };
  const ring = s.ring.slice();
  ring.splice(s.tail + 1, 0, node);
  return { ring, tail: back ? s.tail + 1 : s.tail };
}
export function cllRemoveFront(s: CllState): CllState {
  if (s.ring.length <= 1) return { ring: [], tail: -1 };
  const h = headIdx(s);
  const ring = s.ring.slice();
  ring.splice(h, 1);
  return { ring, tail: s.tail > h ? s.tail - 1 : s.tail };
}

function addFrames(s: CllState, x: number, back: boolean): VizFrame[] {
  const L = back ? { make: 2, self: 3, link: 5, tail: 6, tailMove: 7, size: 8 } : { make: 2, self: 3, link: 5, tail: 6, tailMove: 0, size: 7 };
  const node: LNode = { id: freshId(x, s.ring), value: x };
  const frames: VizFrame[] = [cFrame(s, s.ring.length ? `Make a new node holding ${x}. It will go right after the tail, which is also right before the head.` : `Make a new node holding ${x}. The list is empty, so it will be the only node.`, { float: node, ptrs: { node: node.id }, roles: { swap: [node.id] }, line: L.make })];
  const after = cllAdd(s, x, back);
  if (!s.ring.length) {
    frames.push(cFrame(s, `The list is empty, so ${x} points at itself: it is both first and last.`, { float: node, links: [[node.id, node.id]], ptrs: { node: node.id, head: node.id, tail: node.id }, roles: { swap: [node.id] }, line: L.self }));
  } else {
    const tail = s.ring[s.tail];
    const head = s.ring[headIdx(s)];
    let links: [string, string][] = [...ringLinks(s.ring), [node.id, head.id]];
    frames.push(cFrame(s, `Point the new node at the head, ${head.value} (tail.next).`, { float: node, links, ptrs: { node: node.id }, roles: { swap: [node.id], compare: [head.id] }, activeEdges: [[node.id, head.id]], line: L.link }));
    links = links.map(([a, b]) => (a === tail.id && b === head.id ? [a, node.id] : [a, b]));
    frames.push(cFrame(s, `Point the tail, ${tail.value}, at the new node. It now sits between the last node and the first.`, { float: node, links, ptrs: { node: node.id, head: node.id }, roles: { swap: [node.id], compare: [tail.id] }, activeEdges: [[tail.id, node.id]], line: L.tail }));
    if (back) frames.push(cFrame(s, `For add-at-back, move tail onto the new node. That is the only difference from add-at-front.`, { float: node, links, ptrs: { tail: node.id, head: head.id }, roles: { swap: [node.id] }, line: L.tailMove }));
  }
  frames.push(cFrame(after, `${x} is in. From head: ${loop(fromHead(after))}.`, { roles: { swap: [node.id] }, line: L.size }));
  return frames;
}

function removeFrontFrames(s: CllState): VizFrame[] {
  const h = s.ring[headIdx(s)];
  const tail = s.ring[s.tail];
  const frames: VizFrame[] = [cFrame(s, `head is tail.next, ${h.value}: that is the node to remove.`, { roles: { removed: [h.id] }, line: 2 })];
  const after = cllRemoveFront(s);
  if (s.ring.length === 1) {
    frames.push(cFrame(s, `head == tail: ${h.value} is the only node, so the list becomes empty.`, { ptrs: { head: undefined, tail: undefined }, roles: { removed: [h.id] }, line: 3 }));
  } else {
    const nx = s.ring[(headIdx(s) + 1) % s.ring.length];
    const links = ringLinks(s.ring).map(([a, b]): [string, string] => (a === tail.id ? [a, nx.id] : [a, b]));
    frames.push(cFrame(s, `Point the tail, ${tail.value}, past ${h.value} to ${nx.value}. The ring closes up without it: O(1).`, { links, ptrs: { head: nx.id }, roles: { removed: [h.id], swap: [tail.id] }, activeEdges: [[tail.id, nx.id]], line: 4 }));
  }
  frames.push(cFrame(after, after.ring.length ? `Removed ${h.value}. From head: ${loop(fromHead(after))}.` : `Removed ${h.value}. The list is empty: tail is null.`, { line: 5 }));
  return frames;
}

function rotateFrames(s: CllState, k: number): VizFrame[] {
  const n = s.ring.length;
  const frames: VizFrame[] = [cFrame(s, `Rotate by ${k}: move tail forward ${k} time${k === 1 ? "" : "s"}. No node moves; only which one counts as first changes.`, { line: 2 })];
  let cur = s;
  for (let step = 1; step <= k; step++) {
    const from = cur.ring[cur.tail];
    cur = { ...cur, tail: (cur.tail + 1) % n };
    const t = cur.ring[cur.tail];
    frames.push(cFrame(cur, `Step ${step}: tail moves from ${from.value} to ${t.value}, so head is now ${cur.ring[headIdx(cur)].value}.`, { roles: { swap: [t.id] }, activeEdges: [[from.id, t.id]], line: 3 }));
  }
  frames.push(cFrame(cur, `From head: ${loop(fromHead(cur))}.${k % n === 0 ? ` ${k} is a multiple of the size, ${n}, so it is back where it started.` : ""}`, { line: 4 }));
  return frames;
}

function findFrames(s: CllState, x: number): { frames: VizFrame[]; at: number } {
  const n = s.ring.length;
  const frames: VizFrame[] = [cFrame(s, `Look for ${x} from the head. No next pointer is ever null, so count the nodes to know when to stop.`, { ptrs: { cur: s.ring[headIdx(s)].id }, line: 2 })];
  for (let i = 0; i < n; i++) {
    const node = s.ring[(s.tail + 1 + i) % n];
    const seen = Array.from({ length: i }, (_, k) => s.ring[(s.tail + 1 + k) % n].id);
    if (node.value === x) {
      frames.push(cFrame(s, `${x} found at position ${i} from the head.`, { ptrs: { cur: node.id }, roles: { found: [node.id], sorted: seen }, line: 4, vars: { i } }));
      return { frames, at: i };
    }
    frames.push(cFrame(s, `${node.value} is not ${x}. ${i + 1} of ${n} checked: move on.`, { ptrs: { cur: node.id }, roles: { compare: [node.id], sorted: seen }, activeEdges: [[node.id, s.ring[(s.tail + 2 + i) % n].id]], line: 5, vars: { i } }));
  }
  frames.push(cFrame(s, `All ${n} nodes checked and cur is back at the head: ${x} is not in the list.`, { roles: { sorted: s.ring.map((m) => m.id) }, line: 6 }));
  return { frames, at: -1 };
}

/** Eliminate every k-th node, counting from the head; plain. Returns the removal order and the survivor's index in the ring. */
export function josephus(s: CllState, k: number): { out: number[]; survivor: LNode | null } {
  const ring = s.ring.slice();
  let tail = s.tail;
  const out: number[] = [];
  let prev = tail;
  while (ring.length > 1) {
    for (let c = 0; c < k - 1; c++) prev = (prev + 1) % ring.length;
    const g = (prev + 1) % ring.length;
    out.push(ring[g].value);
    if (g === tail) tail = prev;
    ring.splice(g, 1);
    if (g < prev) prev--;
    if (g < tail) tail--;
  }
  return { out, survivor: ring[0] ?? null };
}

function eliminateFrames(s: CllState, k: number): { frames: VizFrame[]; state: CllState; out: number[] } {
  const at = placeAll(s.ring);
  let ring = s.ring.slice();
  let tail = s.tail;
  let prev = tail;
  const out: number[] = [];
  const st = () => ({ ring, tail });
  const frames: VizFrame[] = [cFrame(st(), `Count round the ring from the head; every ${k === 1 ? "" : `${ordinal(k)} `}node counted is removed, until one is left. prev starts at the tail.`, { at, ptrs: { prev: ring[prev].id }, line: 2, vars: { out: "-" } })];
  while (ring.length > 1) {
    for (let c = 1; c < k; c++) {
      const from = ring[prev];
      prev = (prev + 1) % ring.length;
      frames.push(cFrame(st(), `Count ${c}: prev steps to ${ring[prev].value}.`, { at, ptrs: { prev: ring[prev].id }, roles: { compare: [ring[prev].id] }, activeEdges: [[from.id, ring[prev].id]], line: 4, vars: { out: out.join(" ") || "-" } }));
    }
    const g = (prev + 1) % ring.length;
    const gone = ring[g];
    frames.push(cFrame(st(), `Count ${k} lands on ${gone.value}: it is out.`, { at, ptrs: { prev: ring[prev].id, gone: gone.id }, roles: { removed: [gone.id], compare: [ring[prev].id] }, line: 5, vars: { out: out.join(" ") || "-" } }));
    const nx = ring[(g + 1) % ring.length];
    const links = ringLinks(ring).map(([a, b]): [string, string] => (a === ring[prev].id ? [a, nx.id] : [a, b]));
    frames.push(cFrame(st(), nx.id === ring[prev].id ? `Point ${nx.value} past ${gone.value} back to itself: it is the last one left.` : `Point ${ring[prev].value} past ${gone.value} to ${nx.value}. Counting carries on from ${nx.value}.`, { at, links, ptrs: { prev: ring[prev].id, gone: gone.id, ...(prev === tail ? { head: nx.id } : {}) }, roles: { removed: [gone.id], swap: [ring[prev].id] }, activeEdges: [[ring[prev].id, nx.id]], line: 6, vars: { out: out.join(" ") || "-" } }));
    out.push(gone.value);
    const wasTail = g === tail;
    if (wasTail) tail = prev;
    ring = ring.slice();
    ring.splice(g, 1);
    if (g < prev) prev--;
    if (g < tail) tail--;
    if (wasTail) frames.push(cFrame(st(), `${gone.value} was the tail, so tail moves back to ${ring[tail].value}.`, { at, ptrs: { prev: ring[prev].id }, roles: { swap: [ring[tail].id] }, line: 7, vars: { out: out.join(" ") } }));
    frames.push(cFrame(st(), `${ring.length} left.`, { at, ptrs: { prev: ring[prev].id }, line: 8, vars: { out: out.join(" ") } }));
  }
  const last = { ring, tail: 0 };
  frames.push(cFrame(last, `${ring[0].value} survives. Removed in order: ${out.join(", ")}. Reset brings the whole list back.`, { roles: { found: [ring[0].id] }, line: 9, vars: { out: out.join(" ") } }));
  return { frames, state: last, out };
}

const view = (s: CllState): VizFrame => cFrame(s, s.ring.length ? `${s.ring.length} node${s.ring.length === 1 ? "" : "s"} in a ring: ${loop(fromHead(s))}. Only tail is stored; head is tail.next.` : "An empty ring: tail is null.");
const full = (s: CllState) => (s.ring.length >= MAX ? `This lab draws at most ${MAX} nodes. Remove one first.` : null);

// ── practice ──

const ordinal = (k: number) => `${k}${k === 2 ? "nd" : k === 3 ? "rd" : "th"}`;
type PlainOp = { op: "addFront" | "addBack"; x: number } | { op: "removeFront" } | { op: "rotate"; k: number };
const opText = (o: PlainOp) => (o.op === "rotate" ? `rotate(${o.k})` : o.op === "removeFront" ? "removeFront()" : `${o.op}(${o.x})`);
function randomOps(rng: Rng, n: number, count: number): PlainOp[] {
  const ops: PlainOp[] = [];
  for (let c = 0; c < count; c++) {
    const op = rng.pick(n > 1 ? (["addFront", "addBack", "removeFront", "rotate", "rotate"] as const) : (["addFront", "addBack"] as const));
    if (op === "rotate") ops.push({ op, k: rng.int(1, 3) });
    else if (op === "removeFront") ops.push({ op });
    else ops.push({ op, x: rng.int(50, 99) });
    n += op === "removeFront" ? -1 : op === "rotate" ? 0 : 1;
  }
  return ops;
}

export default defineSim<CllState, number[]>({
  slug: "circular-linked-list",
  title: "Circular linked list",
  category: "lists",
  summary: "The last node points back to the first: keep only a tail, rotate in O(1), count round the ring.",
  intro:
    "The last node's next points back to the first, so the nodes form a ring and no pointer is ever null. Storing just `tail` is enough: the head is always `tail.next`, so both ends are one step away.\n\nAdding at the front or the back both insert right after the tail; add-at-back then moves `tail` onto the new node. **Rotate** moves the tail along without moving any node, and **eliminate every k** counts round the ring removing nodes until one survives. The filled node was just **linked in**, and the dashed one is being **removed**.",
  kind: "structure",
  keywords: ["circular list", "ring", "round robin", "josephus", "rotate"],
  complexity: [
    { label: "Add at front or back", value: "O(1)", note: "Both insert after tail; only tail = node differs." },
    { label: "Remove at front", value: "O(1)", note: "tail.next skips the head." },
    { label: "Rotate by k", value: "O(k)", note: "Each step is one pointer move; no node is copied." },
    { label: "Find", value: "O(n)", note: "Count n nodes: there is no null to stop at." },
    { label: "Eliminate every k", value: "O(n·k)", note: "n - 1 removals, k steps each." },
  ],
  input: numbersInput({
    label: "Values, head first",
    minLen: 0,
    maxLen: MAX - 1,
    min: 0,
    max: 99,
    randomLen: [3, 7],
    default: "5, 12, 30, 7, 21",
    presets: [
      { label: "Five nodes", text: "5, 12, 30, 7, 21" },
      { label: "One node (points at itself)", text: "42" },
      { label: "Eight for counting games", text: "1, 2, 3, 4, 5, 6, 7, 8" },
      { label: "Duplicates", text: "3, 3, 8, 3" },
      { label: "Empty ring", text: "" },
    ],
  }),
  init: (vs) => ({ ring: makeNodes(vs), tail: vs.length - 1 }),
  view,
  snapshot: (s) => fromHead(s),
  ops: [
    {
      id: "add-front",
      label: "Add at front",
      params: [{ id: "x", label: "Value", kind: "number", min: 0, max: 99, default: 50 }],
      run(s, p) {
        const f = full(s);
        if (f) return { frames: [], state: s, error: f };
        return { frames: addFrames(s, p.x as number, false), state: cllAdd(s, p.x as number, false), result: "added at front" };
      },
    },
    {
      id: "add-back",
      label: "Add at back",
      params: [{ id: "x", label: "Value", kind: "number", min: 0, max: 99, default: 50 }],
      run(s, p) {
        const f = full(s);
        if (f) return { frames: [], state: s, error: f };
        return { frames: addFrames(s, p.x as number, true), state: cllAdd(s, p.x as number, true), result: "added at back" };
      },
    },
    {
      id: "remove-front",
      label: "Remove at front",
      enabled: (s) => s.ring.length > 0,
      run: (s) => ({ frames: removeFrontFrames(s), state: cllRemoveFront(s), result: `removed ${s.ring[headIdx(s)].value}` }),
    },
    {
      id: "rotate",
      label: "Rotate",
      params: [{ id: "k", label: "Steps", kind: "number", min: 1, max: 9, default: 1 }],
      enabled: (s) => s.ring.length > 0,
      run(s, p) {
        const k = p.k as number;
        const next = { ...s, tail: (s.tail + k) % s.ring.length };
        return { frames: rotateFrames(s, k), state: next, result: `head is now ${next.ring[headIdx(next)].value}` };
      },
    },
    {
      id: "find",
      label: "Find",
      params: [{ id: "x", label: "Value", kind: "number", min: 0, max: 99, default: (s) => s.ring[s.tail]?.value ?? 7 }],
      enabled: (s) => s.ring.length > 0,
      run(s, p) {
        const { frames, at } = findFrames(s, p.x as number);
        return { frames, state: s, result: at < 0 ? "not found" : `found at ${at}` };
      },
    },
    {
      id: "eliminate",
      label: "Eliminate every k",
      params: [{ id: "k", label: "k", kind: "number", min: 1, max: 6, default: 2 }],
      enabled: (s) => s.ring.length > 1,
      run(s, p) {
        const { frames, state, out } = eliminateFrames(s, p.k as number);
        return { frames, state, result: `survivor ${state.ring[0].value}, out ${out.join(" ")}` };
      },
    },
  ],
  code: CODE,
  practice: [
    {
      id: "survivor",
      label: "Who survives eliminate(k)",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 5 : difficulty === 2 ? 6 : 8;
        const k = difficulty === 1 ? 2 : rng.int(2, 3);
        const vs = rng.distinct(n, 1, 40);
        const s: CllState = { ring: makeNodes(vs), tail: n - 1 };
        const { out, survivor } = josephus(s, k);
        return {
          kind: "pick",
          prompt: `Starting from the head (${vs[0]}), count round the ring and remove every **${ordinal(k)}** node until one is left. Which node survives? Tap it.`,
          answer: survivor!.id,
          explanation: `Counting restarts from the node after each one removed. They go out in the order ${out.join(", ")}, leaving ${survivor!.value}.`,
          frame: view(s),
          data: { values: vs, k },
        };
      },
    },
    {
      id: "head-after",
      label: "Head after rotating",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 5 : 7;
        const vs = rng.distinct(n, 1, 60);
        const k = difficulty === 1 ? rng.int(1, 3) : difficulty === 2 ? rng.int(3, n - 1) : rng.int(n + 1, 2 * n - 1);
        const s: CllState = { ring: makeNodes(vs), tail: n - 1 };
        const after = { ...s, tail: (s.tail + k) % n };
        const head = after.ring[headIdx(after)];
        return {
          kind: "pick",
          prompt: `The head is ${vs[0]}. After **rotate(${k})** moves the tail forward ${k} times, which node is the head? Tap it.`,
          answer: head.id,
          explanation: `Each step moves tail (and so head, which is tail.next) one node along. ${k > n ? `${k} steps on a ring of ${n} is the same as ${k % n}. ` : ""}Head moves from index 0 to index ${k % n}: ${head.value}.`,
          frame: view(s),
          data: { values: vs, k },
        };
      },
    },
    {
      id: "after-ops",
      label: "Ring after a few ops",
      generate(rng, difficulty): VizQuestion {
        const start = rng.distinct(rng.int(3, 4), 1, 40);
        const ops = randomOps(rng, start.length, difficulty + 1);
        let s: CllState = { ring: makeNodes(start), tail: start.length - 1 };
        for (const o of ops) s = o.op === "rotate" ? { ...s, tail: (s.tail + o.k) % s.ring.length } : o.op === "removeFront" ? cllRemoveFront(s) : cllAdd(s, o.x, o.op === "addBack");
        const vs = fromHead(s);
        return {
          kind: "text",
          prompt: `Start with the ring ${loop(start)} and run ${ops.map((o) => `**${opText(o)}**`).join(", then ")}. Type the values from the head round to the tail, separated by spaces.`,
          answer: [vs.join(" ")],
          explanation: `addFront and addBack both insert after the tail (addBack then makes the new node the tail), removeFront removes tail.next, and rotate(k) moves the tail k steps. Result from the head: ${vs.join(" ")}.`,
          frame: view({ ring: makeNodes(start), tail: start.length - 1 }),
          data: { values: start, ops },
        };
      },
    },
  ],
});
