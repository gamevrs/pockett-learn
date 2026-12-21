import { numbersInput } from "../../input.ts";
import { defineSim, type VizFrame, type VizQuestion } from "../../types.ts";

/**
 * LRU cache: a hash map from key to node plus a doubly linked list ordered by use, most recent at the front. get and
 * put find the node through the map in O(1), then unlink it and link it in at the front, which changes a fixed number
 * of pointers. When a new key arrives and the cache is full, the node at the back (the least recently used) is evicted
 * from both the list and the map. The list is drawn left (most recent) to right (least recent).
 */

export interface Entry {
  key: number;
  value: number;
}

export interface LruState {
  capacity: number;
  /** Most recently used first. */
  order: Entry[];
}

const START_CAPACITY = 4;

// ── plain operations (init, practice and every op's final state) ──

function toFront(order: Entry[], e: Entry): Entry[] {
  return [e, ...order.filter((x) => x.key !== e.key)];
}

export function getPlain(s: LruState, key: number): { state: LruState; value: number } {
  const e = s.order.find((x) => x.key === key);
  if (!e) return { state: s, value: -1 };
  return { state: { ...s, order: toFront(s.order, e) }, value: e.value };
}

export function putPlain(s: LruState, key: number, value: number): { state: LruState; evicted: number | null } {
  if (s.order.some((x) => x.key === key)) return { state: { ...s, order: toFront(s.order, { key, value }) }, evicted: null };
  const full = s.order.length >= s.capacity;
  const kept = full ? s.order.slice(0, -1) : s.order;
  return { state: { ...s, order: [{ key, value }, ...kept] }, evicted: full ? s.order[s.order.length - 1].key : null };
}

// ── frames ──

type Tone = "active" | "path" | "wall";
interface Look {
  /** The list order to draw (defaults to the state's). */
  order?: Entry[];
  /** A node drawn lifted above the list, unlinked. */
  lifted?: Entry;
  roles?: { found?: number[]; removed?: number[]; swap?: number[]; compare?: number[]; pivot?: number[] };
  /** Map entries drawn (defaults to the state's), and a tone for one row. */
  map?: Entry[];
  row?: [number, Tone];
  /** Links to light up, as key pairs. */
  edges?: [number, number][];
  result?: string;
}

const xs = (n: number) => (n === 1 ? [50] : Array.from({ length: n }, (_, i) => Math.round(10 + (80 * i) / (n - 1))));

function frame(s: LruState, note: string, line: number | undefined, look: Look = {}): VizFrame {
  const order = look.order ?? s.order;
  const x = xs(order.length);
  const nodes = order.map((e, i) => ({ id: String(e.key), x: x[i], y: 40 }));
  if (look.lifted) {
    // keep the lifted node where it was in the state's list, drawn above the row
    const at = s.order.findIndex((e) => e.key === look.lifted!.key);
    const old = xs(s.order.length);
    nodes.push({ id: String(look.lifted.key), x: old[Math.max(0, at)] ?? 50, y: 8 });
  }
  const edges: [string, string][] = [];
  for (let i = 0; i + 1 < order.length; i++) {
    edges.push([String(order[i].key), String(order[i + 1].key)], [String(order[i + 1].key), String(order[i].key)]);
  }
  const badges: Record<string, string> = {};
  if (order.length) {
    badges[String(order[0].key)] = "MRU";
    const last = String(order[order.length - 1].key);
    badges[last] = order.length === 1 ? "MRU,LRU" : "LRU";
  }
  const roles = Object.fromEntries(Object.entries(look.roles ?? {}).map(([r, keys]) => [r, (keys ?? []).map(String)]));
  const map = (look.map ?? s.order).slice().sort((a, b) => a.key - b.key);
  const grid = [["key", "value"], ...map.map((e) => [e.key, e.value])];
  const r = look.row ? map.findIndex((e) => e.key === look.row![0]) : -1;
  return {
    graph: {
      nodes,
      edges,
      directed: true,
      roles,
      badges,
      activeEdges: (look.edges ?? []).flatMap(([a, b]): [string, string][] => [
        [String(a), String(b)],
        [String(b), String(a)],
      ]),
    },
    grid,
    cells: r >= 0 ? [0, 1].map((c) => ({ r: r + 1, c, tone: look.row![1] })) : [],
    vars: { size: map.length, capacity: s.capacity, result: look.result ?? "–" },
    note,
    ...(line ? { line } : {}),
  };
}

/** Frames moving an existing entry to the front: unlink (if it isn't already first), then link at the front. */
function moveFrames(s: LruState, e: Entry, lines: { unlink: number; link: number }, result?: string): VizFrame[] {
  const i = s.order.findIndex((x) => x.key === e.key);
  if (i === 0) return [frame({ ...s, order: toFront(s.order, e) }, `${e.key} is already at the front, the most recently used, so no pointers change.`, lines.link, { roles: { swap: [e.key] }, row: [e.key, "path"], result })];
  const prev = s.order[i - 1];
  const next = s.order[i + 1];
  const rest = s.order.filter((x) => x.key !== e.key);
  const unlinkNote = next ? `Unlink ${e.key}: ${prev.key} and ${next.key} now point at each other. Only those two nodes' pointers change.` : `Unlink ${e.key} from the back: ${prev.key} becomes the last node.`;
  return [
    frame(s, unlinkNote, lines.unlink, { order: rest, lifted: e, roles: { compare: [e.key], pivot: next ? [prev.key, next.key] : [prev.key] }, edges: next ? [[prev.key, next.key]] : [], result }),
    frame({ ...s, order: toFront(s.order, e) }, `Link ${e.key} in at the front, before ${s.order[0].key}: it is now the most recently used. Four pointers set, whatever the size.`, lines.link, { roles: { swap: [e.key] }, edges: [[e.key, s.order[0].key]], result }),
  ];
}

const CODE = {
  get: ["node = map.get(key)", "if node is missing: return -1 (a miss)", "unlink node from the list", "link node in at the front", "return node.value"],
  put: [
    "node = map.get(key)",
    "if node exists:",
    "  node.value = value; move node to the front",
    "else:",
    "  if size == capacity:",
    "    lru = the node at the back; unlink it",
    "    map.remove(lru.key)",
    "  node = new node(key, value) at the front",
    "  map.put(key, node)",
  ],
  "set-capacity": ["capacity = c", "while size > capacity:", "  lru = the node at the back; unlink it", "  map.remove(lru.key)"],
};

const view = (s: LruState): VizFrame =>
  frame(s, s.order.length ? `${s.order.length} of ${s.capacity} slots used. Most recent on the left: ${s.order.map((e) => e.key).join(", ")}.` : `An empty cache with room for ${s.capacity}. Put a key to start.`, undefined);

export function buildLru(keys: number[], capacity = START_CAPACITY): LruState {
  let s: LruState = { capacity, order: [] };
  for (const k of keys) s = putPlain(s, k, k * 10).state;
  return s;
}

export default defineSim<LruState, number[]>({
  slug: "lru-cache",
  title: "LRU cache",
  category: "complexity",
  summary: "A hash map plus a doubly linked list: get and put in O(1), evicting the least recently used key.",
  intro:
    "The top row is a doubly linked list ordered by use: the most recently used key (**MRU**) on the left, the least recently used (**LRU**) on the right. The table below is the hash map from each key to its list node.\n\nget and put find a node through the map in one step, then unlink it and link it in at the front, which touches the same few pointers however big the cache is. When a new key arrives and the cache is full, the node at the back is **evicted** from both. Outlined nodes are being looked at; the filled node was just moved or written.",
  kind: "structure",
  keywords: ["least recently used", "cache", "eviction", "doubly linked list", "hash map", "design"],
  complexity: [
    { label: "get, put", value: "O(1)", note: "One map lookup and a fixed number of pointer changes." },
    { label: "Evict", value: "O(1)", note: "The LRU entry is always the list's last node." },
    { label: "Space", value: "O(capacity)", note: "One map entry and one list node per key." },
    { label: "Without the list", value: "O(n) per evict", note: "You would have to scan for the oldest entry." },
  ],
  input: numbersInput({
    label: "Keys to put (value = key × 10)",
    minLen: 0,
    maxLen: 8,
    min: 0,
    max: 9,
    randomLen: [3, 7],
    default: "1, 2, 3, 4",
    presets: [
      { label: "Full", text: "1, 2, 3, 4" },
      { label: "Overflows (evicts 1 and 2)", text: "1, 2, 3, 4, 5, 6" },
      { label: "Repeated keys", text: "1, 2, 1, 3, 1, 4" },
      { label: "One key", text: "7" },
      { label: "Empty cache", text: "" },
    ],
  }),
  init: (keys) => buildLru(keys),
  view,
  snapshot: (s) => s.order.map((e) => [e.key, e.value]),
  ops: [
    {
      id: "get",
      label: "Get",
      params: [{ id: "key", label: "Key", kind: "number", min: 0, max: 9, default: (s) => s.order[s.order.length - 1]?.key ?? 1 }],
      run(s, p) {
        const key = p.key as number;
        const e = s.order.find((x) => x.key === key);
        if (!e) {
          const frames = [frame(s, `${key} is not in the map: a miss. get returns -1 and nothing moves.`, 2, { result: "-1" })];
          return { frames, state: s, result: "miss: -1" };
        }
        const frames: VizFrame[] = [frame(s, `Look up ${key} in the hash map: it points straight at ${key}'s list node, so there is no walking along the list.`, 1, { roles: { compare: [key] }, row: [key, "path"] })];
        frames.push(...moveFrames(s, e, { unlink: 3, link: 4 }));
        const next = getPlain(s, key).state;
        frames.push(frame(next, `Return ${e.value}. ${key} is now the last key that would be evicted.`, 5, { roles: { found: [key] }, row: [key, "active"], result: String(e.value) }));
        return { frames, state: next, result: `hit: ${e.value}` };
      },
    },
    {
      id: "put",
      label: "Put",
      params: [
        { id: "key", label: "Key", kind: "number", min: 0, max: 9, default: 7 },
        { id: "value", label: "Value", kind: "number", min: 0, max: 99, default: 70 },
      ],
      run(s, p) {
        const key = p.key as number;
        const value = p.value as number;
        const e = s.order.find((x) => x.key === key);
        const { state: next, evicted } = putPlain(s, key, value);
        if (e) {
          const updated: LruState = { ...s, order: s.order.map((x) => (x.key === key ? { key, value } : x)) };
          const frames: VizFrame[] = [
            frame(s, `Look up ${key}: it is already cached, so this put is an update, not a new entry.`, 1, { roles: { compare: [key] }, row: [key, "path"] }),
            frame(updated, `Set ${key}'s value to ${value}${value === e.value ? " (the same as before)" : `, was ${e.value}`}. Writing it counts as a use, so it moves to the front.`, 3, { roles: { compare: [key] }, row: [key, "active"] }),
          ];
          frames.push(...moveFrames(updated, { key, value }, { unlink: 3, link: 3 }, "updated"));
          return { frames, state: next, result: "updated" };
        }
        const frames: VizFrame[] = [frame(s, `Look up ${key}: not in the map, so it is a new entry.`, 1)];
        if (evicted !== null) {
          const lru = s.order[s.order.length - 1];
          const rest = s.order.slice(0, -1);
          frames.push(frame(s, `The cache is full (${s.capacity} of ${s.capacity}), so one key has to go: the least recently used, ${lru.key}, at the back.`, 5, { roles: { removed: [lru.key] } }));
          frames.push(frame(s, `Unlink ${lru.key}${rest.length ? `: ${rest[rest.length - 1].key} becomes the back of the list` : ""}.`, 6, { order: rest, lifted: lru, roles: { removed: [lru.key] }, map: s.order, row: [lru.key, "path"] }));
          frames.push(frame({ ...s, order: rest }, `Remove ${lru.key} from the map as well, so a later get(${lru.key}) is a miss.`, 7, { order: rest, map: s.order, row: [lru.key, "wall"] }));
        } else if (s.order.length) frames.push(frame(s, `There is room (${s.order.length} of ${s.capacity} used), so nothing is evicted.`, 5));
        const placed = next.order;
        frames.push(frame(next, `Add ${key} = ${value} as a new node at the front${placed.length > 1 ? `, before ${placed[1].key}` : ""}: it is the most recently used.`, 8, { roles: { swap: [key] }, map: placed.filter((x) => x.key !== key), edges: placed.length > 1 ? [[key, placed[1].key]] : [] }));
        frames.push(frame(next, `Point the map's entry for ${key} at the new node. ${placed.length} of ${s.capacity} slots used.`, 9, { roles: { swap: [key] }, row: [key, "active"], result: evicted !== null ? `evicted ${evicted}` : "added" }));
        return { frames, state: next, result: evicted !== null ? `added, evicted ${evicted}` : "added" };
      },
    },
    {
      id: "set-capacity",
      label: "Set capacity",
      params: [{ id: "c", label: "Capacity", kind: "number", min: 1, max: 6, default: (s) => s.capacity }],
      run(s, p) {
        const c = p.c as number;
        let cur: LruState = { ...s, capacity: c };
        const frames: VizFrame[] = [frame(cur, `The capacity is now ${c}.`, 1)];
        const gone: number[] = [];
        while (cur.order.length > c) {
          const lru = cur.order[cur.order.length - 1];
          const rest = cur.order.slice(0, -1);
          frames.push(frame(cur, `${cur.order.length} keys but room for ${c}: evict the least recently used, ${lru.key}.`, 3, { roles: { removed: [lru.key] }, row: [lru.key, "path"] }));
          frames.push(frame({ ...cur, order: rest }, `Removed ${lru.key} from the list and the map.`, 4, { order: rest, map: cur.order, row: [lru.key, "wall"] }));
          gone.push(lru.key);
          cur = { ...cur, order: rest };
        }
        if (!gone.length) frames.push(frame(cur, `${cur.order.length} key${cur.order.length === 1 ? "" : "s"} fit${cur.order.length === 1 ? "s" : ""} in ${c}, so nothing is evicted.`, 2));
        else frames.push(frame(cur, `Done: evicted ${gone.join(", ")}, oldest first. ${cur.order.length} keys remain.`, 2));
        return { frames, state: cur, result: gone.length ? `capacity ${c}, evicted ${gone.join(" ")}` : `capacity ${c}` };
      },
    },
  ],
  code: CODE,
  practice: [
    {
      id: "evicted",
      label: "Which key is evicted",
      generate(rng, difficulty): VizQuestion {
        const capacity = difficulty === 1 ? 3 : 4;
        const keys = rng.distinct(capacity, 0, 9);
        const start = buildLru(keys, capacity);
        const ops: string[] = [];
        const touches = difficulty === 1 ? 0 : difficulty === 2 ? rng.int(1, 2) : 3;
        // distinct cached keys, so every touch changes the order
        for (const k of rng.shuffle(keys).slice(0, touches)) ops.push(`${difficulty === 3 && rng.chance(0.4) ? "put" : "get"} ${k}`);
        const fresh = rng.pick(Array.from({ length: 10 }, (_, i) => i).filter((k) => !keys.includes(k)));
        ops.push(`put ${fresh}`);
        const evicted = runSequence(start, ops).evicted[0];
        const before = runSequence(start, ops.slice(0, -1)).state.order.map((e) => e.key);
        return {
          kind: "pick",
          prompt: `This cache holds ${capacity} keys, most recently used on the left. Run ${ops.join(", ")}. Which key is evicted? Tap it.`,
          answer: String(evicted),
          explanation: `${touches ? `Each get or put of a cached key moves it to the front, so before the last put the order is ${before.join(", ")}. ` : ""}The new key ${fresh} needs room, and the key at the back, the least recently used, goes: ${evicted}.`,
          frame: { ...view(start), grid: undefined, vars: undefined, note: `The cache before: ${start.order.map((e) => e.key).join(", ")}.` },
          data: { keys, capacity, ops },
        };
      },
    },
    {
      id: "contents-after",
      label: "Cache after a sequence",
      generate(rng, difficulty): VizQuestion {
        const capacity = difficulty === 1 ? 2 : 3;
        const len = difficulty === 1 ? 5 : difficulty === 2 ? 7 : 9;
        const pool = Array.from({ length: difficulty === 1 ? 4 : 5 }, (_, i) => i + 1);
        for (let tries = 0; ; tries++) {
          const ops = Array.from({ length: len }, (_, i) => `${i < 2 || difficulty === 1 || rng.chance(0.6) ? "put" : "get"} ${rng.pick(pool)}`);
          const out = runSequence({ capacity, order: [] }, ops);
          const keys = out.state.order.map((e) => e.key);
          if (keys.length < 2 && tries < 40) continue;
          const text = keys.join(" ");
          return {
            kind: "text",
            prompt: `An empty LRU cache with capacity ${capacity} runs ${ops.join(", ")}. Type the cached keys from most to least recently used, separated by spaces.`,
            answer: [text],
            explanation: `A hit (get or put of a cached key) moves the key to the front; a new key goes in front and, when full, pushes out the key at the back.${out.evicted.length ? ` Evicted along the way: ${out.evicted.join(", ")}.` : ""} The cache ends as ${text}.`,
            data: { capacity, ops },
          };
        }
      },
    },
    {
      id: "misses",
      label: "Count the misses",
      generate(rng, difficulty): VizQuestion {
        const capacity = difficulty === 1 ? 2 : 3;
        const len = difficulty === 1 ? 6 : difficulty === 2 ? 8 : 10;
        const requests = Array.from({ length: len }, () => rng.int(1, difficulty === 1 ? 3 : 5));
        let s: LruState = { capacity, order: [] };
        let misses = 0;
        const marks: string[] = [];
        for (const k of requests) {
          const hit = s.order.some((e) => e.key === k);
          if (hit) s = getPlain(s, k).state;
          else {
            misses++;
            s = putPlain(s, k, k * 10).state;
          }
          marks.push(`${k}${hit ? " hit" : " miss"}`);
        }
        return {
          kind: "number",
          prompt: `An empty LRU cache with capacity ${capacity} serves these reads: ${requests.join(", ")}. On a miss the key is loaded and put in the cache. How many misses?`,
          answer: misses,
          explanation: `Track the cache as you go; a read of a cached key is a hit and moves it to the front, anything else is a miss that may evict the back key. ${marks.join(", ")}: ${misses} misses.`,
          data: { capacity, requests },
        };
      },
    },
  ],
});

/** Run "get k" / "put k" steps (put value = k × 10). */
function runSequence(start: LruState, ops: string[]): { state: LruState; evicted: number[] } {
  let s = start;
  const evicted: number[] = [];
  for (const op of ops) {
    const [what, k] = op.split(" ");
    const key = Number(k);
    if (what === "get") s = getPlain(s, key).state;
    else {
      const out = putPlain(s, key, key * 10);
      if (out.evicted !== null) evicted.push(out.evicted);
      s = out.state;
    }
  }
  return { state: s, evicted };
}
