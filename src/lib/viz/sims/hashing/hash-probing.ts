import { numbersInput } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizQuestion } from "../../types.ts";

/**
 * Open addressing: one key per slot, and a collision moves on to the next slot of the key's probe sequence. Probe i is
 * (h1 + f(i)) mod m with f(i) = i (linear), i² (quadratic) or i·h2 (double hashing), where h1 = k mod m and
 * h2 = q - (k mod q) for q the largest prime below m (so the step is never 0). Deleting leaves a tombstone ("DEL"):
 * an empty slot would end later searches too early. Inserts reuse the first tombstone on the path, but only after
 * reaching an empty slot shows the key is not already further on. The table grows from 7 to 17 slots when a new key
 * would push the load (live keys / slots) over the max, or when a key's probe path has no free slot at all.
 */

export type Slot = number | "DEL" | null;
export type Mode = "linear" | "quadratic" | "double";

export interface ProbeState {
  m: number;
  table: Slot[];
  mode: Mode;
  maxLoad: number;
}

const CAPS = [7, 17];
const LOADS = ["0.5", "0.7", "0.9"];
const MODE_NAMES: Record<Mode, string> = { linear: "Linear probing", quadratic: "Quadratic probing", double: "Double hashing" };

const isPrime = (n: number) => {
  if (n < 2) return false;
  for (let d = 2; d * d <= n; d++) if (n % d === 0) return false;
  return true;
};
/** The largest prime below m (the second hash's modulus). */
export const primeBelow = (m: number) => {
  let q = m - 1;
  while (!isPrime(q)) q--;
  return q;
};
export const h2Of = (k: number, m: number) => primeBelow(m) - (k % primeBelow(m));
export function probeAt(k: number, i: number, m: number, mode: Mode): number {
  const f = mode === "linear" ? i : mode === "quadratic" ? i * i : i * h2Of(k, m);
  return (k % m + f) % m;
}

const liveKeys = (t: Slot[]) => t.filter((v): v is number => typeof v === "number");
const tombs = (t: Slot[]) => t.filter((v) => v === "DEL").length;
const loadText = (n: number, m: number) => (n / m).toFixed(2);
/** n keys fit m slots at this max load (compared in tenths, so 0.7 × 7 has no rounding trouble). */
const fits = (n: number, m: number, maxLoad: number) => n * 10 <= Math.round(maxLoad * 10) * m;

/** Walk x's probe sequence: up to m probes, stopping at an empty slot or at x. */
export function probePath(t: Slot[], m: number, mode: Mode, x: number) {
  const path: number[] = [];
  let firstDel: number | null = null;
  for (let i = 0; i < m; i++) {
    const j = probeAt(x, i, m, mode);
    path.push(j);
    if (t[j] === null) return { path, hit: null, firstDel, empty: j };
    if (t[j] === x) return { path, hit: j, firstDel, empty: null };
    if (t[j] === "DEL" && firstDel === null) firstDel = j;
  }
  return { path, hit: null, firstDel, empty: null };
}

/** Where x would go (no growing): the first tombstone on its path, else the empty slot that ended it, else nowhere. */
function spotFor(t: Slot[], m: number, mode: Mode, x: number): number | null {
  const p = probePath(t, m, mode, x);
  if (p.hit !== null) return null;
  return p.firstDel ?? p.empty;
}

/** Keys inserted in order into a fresh table of m slots; null if some key finds no slot. */
function rebuild(keys: number[], m: number, mode: Mode): Slot[] | null {
  const t: Slot[] = Array.from({ length: m }, () => null);
  for (const k of keys) {
    const j = spotFor(t, m, mode, k);
    if (j === null) return null;
    t[j] = k;
  }
  return t;
}

/** Insert without frames (init, the op's final state and practice). */
function insertPlain(s: ProbeState, x: number): { state: ProbeState; status: "added" | "there" | "full"; grew: boolean } {
  const p = probePath(s.table, s.m, s.mode, x);
  if (p.hit !== null) return { state: s, status: "there", grew: false };
  const n = liveKeys(s.table).length;
  const spot = p.firstDel ?? p.empty;
  if (fits(n + 1, s.m, s.maxLoad) && spot !== null) {
    const table = s.table.slice();
    table[spot] = x;
    return { state: { ...s, table }, status: "added", grew: false };
  }
  for (const c of CAPS) {
    if (c <= s.m || !fits(n + 1, c, s.maxLoad)) continue;
    const t = rebuild([...liveKeys(s.table), x], c, s.mode);
    if (t) return { state: { ...s, m: c, table: t }, status: "added", grew: true };
  }
  return { state: s, status: "full", grew: false };
}

export function buildProbe(keys: number[], mode: Mode = "linear", maxLoad = 0.7): ProbeState {
  let s: ProbeState = { m: CAPS[0], table: Array.from({ length: CAPS[0] }, () => null), mode, maxLoad };
  for (const k of keys) s = insertPlain(s, k).state;
  return s;
}

// ── frames ──

type Marks = { compare?: number[]; found?: number[]; removed?: number[]; swap?: number[]; pivot?: number[] };

function frame(s: { m: number; table: Slot[]; mode: Mode; maxLoad: number }, note: string, line: number | undefined, marks: Marks = {}, pointers?: Record<string, number>): VizFrame {
  const n = liveKeys(s.table).length;
  return {
    array: s.table.slice(),
    roles: marks,
    ...(pointers ? { pointers } : {}),
    vars: { mode: s.mode, m: s.m, size: n, tombstones: tombs(s.table), load: loadText(n, s.m) },
    note,
    ...(line ? { line } : {}),
  };
}

/** How probe i of x is computed, in words for a note. */
function probeExpr(x: number, i: number, m: number, mode: Mode): string {
  const h = x % m;
  const j = probeAt(x, i, m, mode);
  if (i === 0) return `home slot ${x} mod ${m} = ${h}`;
  if (mode === "linear") return `(${h} + ${i}) mod ${m} = ${j}`;
  if (mode === "quadratic") return `(${h} + ${i}²) mod ${m} = ${j}`;
  return `(${h} + ${i} × ${h2Of(x, m)}) mod ${m} = ${j}`;
}

const stepNote = (x: number, m: number, mode: Mode) => (mode === "double" ? ` Step h2 = ${primeBelow(m)} - (${x} mod ${primeBelow(m)}) = ${h2Of(x, m)}.` : "");

/**
 * Frames walking x's probe path, one per slot looked at. `kind` changes what a match or an empty slot means.
 * Lines: probe, empty, match, tombstone. `grows` is set for an insert the table must grow for: the free slot this walk
 * finds is then not where x ends up.
 */
function walkFrames(s: ProbeState, x: number, kind: "insert" | "find" | "delete", lines: { probe: number; empty: number; hit: number; del: number }, grows = false) {
  const frames: VizFrame[] = [];
  const p = probePath(s.table, s.m, s.mode, x);
  const h = x % s.m;
  let seenDel: number | null = null;
  p.path.forEach((j, i) => {
    const head = `Probe ${i}: ${probeExpr(x, i, s.m, s.mode)}.${i === 0 ? stepNote(x, s.m, s.mode) : ""}`;
    const v = s.table[j];
    const ptr = { h, j };
    const pivot = seenDel !== null && kind === "insert" ? [seenDel] : [];
    if (v === null) {
      const tail =
        kind === "insert"
          ? grows
            ? ` Slot ${j} is empty, so ${x} is not in the table. ${seenDel !== null ? `The tombstone at ${seenDel}` : "This slot"} is free for it, but first check the load.`
            : seenDel !== null
              ? ` Slot ${j} is empty, so ${x} is not further on: reuse the tombstone at ${seenDel}.`
              : ` Slot ${j} is empty: ${x} is not in the table, and this is where it goes.`
          : ` Slot ${j} is empty, so ${x} is not in the table${i ? ": an insert would have stopped here" : ""}.`;
      frames.push(frame(s, head + tail, lines.empty, { compare: [j], pivot }, ptr));
    } else if (v === x) {
      frames.push(frame(s, `${head} Slot ${j} holds ${x}: found it.`, lines.hit, { found: [j] }, ptr));
    } else if (v === "DEL") {
      const first = seenDel === null;
      if (first) seenDel = j;
      const tail = kind === "insert" ? (first ? ` A tombstone: remember it as a free spot, but keep going in case ${x} is further on.` : " Another tombstone: keep going.") : ` A tombstone: a deleted key may have been in the way when ${x} went in, so keep looking.`;
      frames.push(frame(s, head + tail, lines.del, { compare: [j], pivot: kind === "insert" && !first ? pivot : [] }, ptr));
    } else {
      frames.push(frame(s, `${head} Slot ${j} holds ${v}, not ${x}, so probe again.`, lines.probe, { compare: [j], pivot }, ptr));
    }
  });
  if (p.hit === null && p.empty === null) frames.push(frame(s, `${p.path.length} probes and no empty slot: every slot ${x} can reach has been checked.`, lines.empty, {}, { h }));
  return { frames, p };
}

/** Frames for re-inserting `keys` into a fresh table: one per key placed. */
function refillFrames(s: ProbeState, m: number, keys: number[], line: number, why: string): VizFrame[] {
  const t: Slot[] = Array.from({ length: m }, () => null);
  const base = { ...s, m, table: t };
  const frames: VizFrame[] = [frame(base, why, line)];
  for (const k of keys) {
    const p = probePath(t, m, s.mode, k);
    const j = (p.firstDel ?? p.empty)!;
    t[j] = k;
    frames.push(frame({ ...base, table: t.slice() }, `Re-insert ${k}: ${p.path.length === 1 ? `its home slot ${j} is free` : `slot ${j}, after ${p.path.length} probes`}.`, line, { swap: [j] }));
  }
  return frames;
}

const CODE = {
  insert: [
    "h = x mod m; spot = none",
    "for i = 0 to m - 1:",
    "  j = (h + step(i)) mod m",
    "  if t[j] is empty: spot = spot or j; stop looking",
    "  if t[j] == x: stop, x is already there",
    "  if t[j] is DEL and spot is none: spot = j",
    "if (size + 1) / m > maxLoad or spot is none:",
    "  grow m, re-insert the live keys, start again",
    "t[spot] = x; size = size + 1",
  ],
  find: ["h = x mod m", "for i = 0 to m - 1:", "  j = (h + step(i)) mod m", "  if t[j] is empty: stop, x is not here", "  if t[j] == x: found", "  (a DEL slot is passed over)", "not found: every reachable slot checked"],
  delete: ["h = x mod m", "for i = 0 to m - 1:", "  j = (h + step(i)) mod m", "  if t[j] is empty: stop, x is not here", "  if t[j] == x: t[j] = DEL; size = size - 1", "  (a DEL slot is passed over)", "not found: nothing to delete"],
  "set-mode": ["keys = the live keys, in slot order", "empty every slot (tombstones go too)", "for each k in keys:", "  insert k with the new step(i)"],
  "set-load": ["maxLoad = the new value", "if size / m > maxLoad:", "  grow m, re-insert the live keys"],
};

const view = (s: ProbeState): VizFrame => {
  const n = liveKeys(s.table).length;
  return frame(s, n || tombs(s.table) ? `${n} keys in ${s.m} slots (load ${loadText(n, s.m)}), ${tombs(s.table)} tombstones. ${MODE_NAMES[s.mode]}.` : `An empty table of ${s.m} slots. ${MODE_NAMES[s.mode]}: insert a key to start.`, undefined);
};

export default defineSim<ProbeState, number[]>({
  slug: "hash-probing",
  title: "Hash table: open addressing",
  category: "hashing",
  summary: "Linear, quadratic and double-hash probing, with tombstones on delete and growing when full.",
  intro:
    "Every key lives in the table itself, one per slot. A key starts at its home slot, `key mod m`; if that is taken it tries the next slot of its **probe sequence**: `(home + i) mod m` for linear probing, `(home + i²) mod m` for quadratic, and `(home + i·h2) mod m` for double hashing, where h2 depends on the key.\n\nA blank cell is empty and **DEL** is a tombstone left by a delete, so searches know to keep going. Outlined cells are being probed, dark cells are a tombstone an insert can reuse, and filled cells were just written. The table grows from 7 to 17 slots when a new key would push the load over the max.",
  kind: "structure",
  keywords: ["open addressing", "linear probing", "quadratic probing", "double hashing", "tombstone", "collision", "load factor", "hash table"],
  complexity: [
    { label: "Find, insert, delete", value: "O(1) average", note: "While the load stays well under 1." },
    { label: "Worst case", value: "O(n)", note: "A long cluster: every probe hits a taken slot." },
    { label: "Expected probes (miss)", value: "about 1 / (1 - load)", note: "For uniform hashing: 2 at half full, 10 at 90%." },
    { label: "Space", value: "O(m)", note: "No chains: just the slots." },
  ],
  input: numbersInput({
    label: "Keys to insert",
    minLen: 0,
    maxLen: 8,
    min: 0,
    max: 999,
    distinct: true,
    randomLen: [3, 6],
    default: "10, 3, 17, 24",
    presets: [
      { label: "A cluster forms", text: "10, 3, 17, 24" },
      { label: "Same home slot", text: "7, 14, 21, 28" },
      { label: "Grows to 17 slots", text: "1, 2, 3, 4, 5, 6" },
      { label: "One key", text: "5" },
      { label: "Empty table", text: "" },
    ],
  }),
  init: (keys) => buildProbe(keys),
  view,
  snapshot: (s) => s.table,
  ops: [
    {
      id: "insert",
      label: "Insert",
      params: [{ id: "x", label: "Key", kind: "number", min: 0, max: 999, default: 31 }],
      run(s, p) {
        const x = p.x as number;
        const out = insertPlain(s, x);
        const n = liveKeys(s.table).length;
        if (out.status === "full")
          return {
            frames: [],
            state: s,
            error:
              s.m === CAPS[CAPS.length - 1]
                ? fits(n + 1, s.m, s.maxLoad)
                  ? `${x}'s probe path has no free slot, and this lab stops at ${s.m} slots. Try another probing mode or delete a key.`
                  : `This lab stops at ${s.m} slots, and ${n + 1} keys would go over the max load ${s.maxLoad}. Delete a key or raise the max load first.`
                : `${x} can't be placed even after growing. Try another probing mode.`,
          };
        const { frames, p: path } = walkFrames(s, x, "insert", { probe: 3, empty: 4, hit: 5, del: 6 }, out.grew);
        if (out.status === "there") return { frames, state: s, result: "already there" };
        if (out.grew) {
          const spot = path.firstDel ?? path.empty;
          const why = spot === null ? `No free slot on ${x}'s probe path, so grow to ${out.state.m} slots.` : `Adding ${x} would make the load ${n + 1}/${s.m} = ${loadText(n + 1, s.m)}, over ${s.maxLoad}, so grow to ${out.state.m} slots.`;
          frames.push(frame(s, why, 7));
          const keys = liveKeys(s.table);
          frames.push(...refillFrames(s, out.state.m, keys, 8, `A fresh table of ${out.state.m} slots. Homes depend on m, so every live key is re-inserted; tombstones are dropped, since nothing is behind them now.`));
          const grown: ProbeState = { ...s, m: out.state.m, table: rebuild(keys, out.state.m, s.mode)! };
          frames.push(...walkFrames(grown, x, "insert", { probe: 3, empty: 4, hit: 5, del: 6 }).frames);
          const j = out.state.table.indexOf(x);
          frames.push(frame(out.state, `Put ${x} in slot ${j}. Load is now ${n + 1}/${out.state.m} = ${loadText(n + 1, out.state.m)}.`, 9, { swap: [j] }));
          return { frames, state: out.state, result: `inserted at ${j} (grew to ${out.state.m})` };
        }
        const j = out.state.table.indexOf(x);
        frames.push(frame(out.state, `Put ${x} in slot ${j}${s.table[j] === "DEL" ? ", over the tombstone" : ""}. Load is now ${n + 1}/${s.m} = ${loadText(n + 1, s.m)}.`, 9, { swap: [j] }));
        return { frames, state: out.state, result: `inserted at ${j}` };
      },
    },
    {
      id: "find",
      label: "Find",
      params: [{ id: "x", label: "Key", kind: "number", min: 0, max: 999, default: (s) => liveKeys(s.table)[0] ?? 31 }],
      run(s, p) {
        const x = p.x as number;
        const { frames, p: path } = walkFrames(s, x, "find", { probe: 3, empty: 4, hit: 5, del: 6 });
        if (path.hit !== null) return { frames, state: s, result: `found at ${path.hit} (${path.path.length} probe${path.path.length === 1 ? "" : "s"})` };
        if (path.empty === null) frames[frames.length - 1] = { ...frames[frames.length - 1], line: 7 };
        return { frames, state: s, result: `not found (${path.path.length} probe${path.path.length === 1 ? "" : "s"})` };
      },
    },
    {
      id: "delete",
      label: "Delete",
      params: [{ id: "x", label: "Key", kind: "number", min: 0, max: 999, default: (s) => liveKeys(s.table)[0] ?? 31 }],
      enabled: (s) => liveKeys(s.table).length > 0,
      run(s, p) {
        const x = p.x as number;
        const { frames, p: path } = walkFrames(s, x, "delete", { probe: 3, empty: 4, hit: 5, del: 6 });
        if (path.hit === null) {
          if (path.empty === null) frames[frames.length - 1] = { ...frames[frames.length - 1], line: 7 };
          frames.push(frame(s, `${x} is not in the table, so there is nothing to delete.`, 7));
          return { frames, state: s, result: "not found" };
        }
        const j = path.hit;
        frames.push(frame(s, `Remove ${x} from slot ${j}.`, 5, { removed: [j] }, { j }));
        const table = s.table.slice();
        table[j] = "DEL";
        const next = { ...s, table };
        frames.push(frame(next, `Slot ${j} becomes DEL, not empty: an empty slot would stop later searches here and hide keys that probed past it.`, 5, { swap: [j] }, { j }));
        return { frames, state: next, result: `deleted from ${j}` };
      },
    },
    {
      id: "set-mode",
      label: "Probing",
      params: [{ id: "mode", label: "Mode", kind: "choice", options: (Object.keys(MODE_NAMES) as Mode[]).map((value) => ({ value, label: MODE_NAMES[value] })), default: (s) => s.mode }],
      run(s, p) {
        const mode = p.mode as Mode;
        const keys = liveKeys(s.table);
        const sizes = CAPS.filter((c) => c >= s.m && fits(keys.length, c, s.maxLoad));
        const m = sizes.find((c) => rebuild(keys, c, mode) !== null);
        if (m === undefined) return { frames: [], state: s, error: `${MODE_NAMES[mode]} can't place all ${keys.length} keys in ${s.m} slots. Delete a key first.` };
        const next: ProbeState = { ...s, m, mode, table: rebuild(keys, m, mode)! };
        const frames: VizFrame[] = [frame(s, `Switch to ${MODE_NAMES[mode].toLowerCase()}. Every key's probe path changes, so the table is rebuilt from its ${keys.length} live key${keys.length === 1 ? "" : "s"}${keys.length && keys.length <= 6 ? `: ${keys.join(", ")}` : ""}.`, 1)];
        frames.push(...refillFrames({ ...s, mode }, m, keys, 4, m === s.m ? "Empty every slot. Tombstones go too: they only mattered for the old paths." : `${MODE_NAMES[mode]} could not place every key in ${s.m} slots, so the new table has ${m}.`));
        frames.push({ ...view(next), line: 4, note: `Rebuilt with ${MODE_NAMES[mode].toLowerCase()}: ${keys.length} keys, no tombstones.` });
        return { frames, state: next, result: m === s.m ? mode : `${mode}, grew to ${m}` };
      },
    },
    {
      id: "set-load",
      label: "Set max load",
      params: [{ id: "load", label: "Max load", kind: "choice", options: LOADS.map((v) => ({ value: v, label: v })), default: (s) => String(s.maxLoad) }],
      run(s, p) {
        const maxLoad = Number(p.load);
        const keys = liveKeys(s.table);
        const next0 = { ...s, maxLoad };
        const frames: VizFrame[] = [frame(next0, `The max load is now ${maxLoad}: at most ${Math.round(maxLoad * 100)}% of the slots may hold keys.`, 1)];
        if (fits(keys.length, s.m, maxLoad)) {
          frames.push(frame(next0, `The load ${keys.length}/${s.m} = ${loadText(keys.length, s.m)} is within ${maxLoad}, so nothing moves.`, 2));
          return { frames, state: next0, result: `max load ${maxLoad}` };
        }
        const m = CAPS.find((c) => c > s.m && fits(keys.length, c, maxLoad) && rebuild(keys, c, s.mode) !== null);
        if (m === undefined) return { frames: [], state: s, error: `${keys.length} keys don't fit ${CAPS[CAPS.length - 1]} slots at max load ${maxLoad}. Delete some keys first.` };
        frames.push(frame(next0, `The load ${keys.length}/${s.m} = ${loadText(keys.length, s.m)} is over ${maxLoad}, so grow to ${m} slots.`, 2));
        frames.push(...refillFrames(next0, m, keys, 3, `A fresh table of ${m} slots; every live key is re-inserted and tombstones are dropped.`));
        const next = { ...next0, m, table: rebuild(keys, m, s.mode)! };
        frames.push({ ...view(next), line: 3, note: `Done: ${keys.length} keys in ${m} slots, load ${loadText(keys.length, m)}.` });
        return { frames, state: next, result: `max load ${maxLoad}, grew to ${m}` };
      },
    },
  ],
  code: CODE,
  practice: [
    {
      id: "landing-slot",
      label: "Where the key lands",
      generate(rng, difficulty): VizQuestion {
        const mode: Mode = difficulty === 1 ? "linear" : difficulty === 2 ? "quadratic" : "double";
        const { table, x } = collidingCase(rng, mode, difficulty === 3 ? 1 : 0);
        const j = spotFor(table, 7, mode, x)!;
        const path = probePath(table, 7, mode, x).path;
        const s: ProbeState = { m: 7, table, mode, maxLoad: 0.9 };
        return {
          kind: "pick",
          prompt: `${MODE_NAMES[mode]} in 7 slots${mode === "double" ? " (h2 = 5 - (k mod 5))" : ""}. Where does **${x}** go? Tap the slot.`,
          answer: j,
          explanation: `${x}'s probe path is ${path.join(" → ")}${table[j] === "DEL" ? `. Slot ${j} is the first tombstone on it, reused once the path reaches an empty slot` : `, stopping at the first empty slot, ${j}`}.`,
          frame: { ...view(s), note: `Insert ${x}: home slot ${x} mod 7 = ${x % 7}.` },
          data: { table, x, mode },
        };
      },
    },
    {
      id: "probe-count",
      label: "Slots a search looks at",
      generate(rng, difficulty): VizQuestion {
        const mode: Mode = difficulty === 1 ? "linear" : difficulty === 2 ? rng.pick(["linear", "quadratic"] as const) : "double";
        const draw = () => {
          const { table, x: absent } = collidingCase(rng, mode, difficulty === 1 ? 0 : 1);
          // look for a key in the table half the time (one that needed extra probes when possible), else the absent key
          const keys = liveKeys(table).filter((k) => probePath(table, 7, mode, k).path.length >= 2);
          const x = keys.length && rng.chance(0.5) ? rng.pick(keys) : absent;
          return { table, x, p: probePath(table, 7, mode, x) };
        };
        // a quadratic path can miss every empty slot and revisit taken ones: the search has no clear end to count to
        let q = draw();
        while (q.p.hit === null && q.p.empty === null) q = draw();
        const { table, x, p } = q;
        const s: ProbeState = { m: 7, table, mode, maxLoad: 0.9 };
        return {
          kind: "number",
          prompt: `${MODE_NAMES[mode]} in 7 slots${mode === "double" ? " (h2 = 5 - (k mod 5))" : ""}. How many slots does find(**${x}**) look at, counting the last one?`,
          answer: p.path.length,
          explanation: `Follow the probe path ${p.path.join(" → ")}${p.hit !== null ? `: ${x} is in slot ${p.hit}` : `: slot ${p.path[p.path.length - 1]} is empty, so ${x} is not there`}. Tombstones are passed over, not stopped at. That is ${p.path.length} slot${p.path.length === 1 ? "" : "s"}.`,
          frame: { ...view(s), note: `find(${x}): home slot ${x} mod 7 = ${x % 7}.` },
          data: { table, x, mode },
        };
      },
    },
    {
      id: "table-after",
      label: "Table after inserts and a delete",
      generate(rng, difficulty): VizQuestion {
        const mode: Mode = difficulty === 1 ? "linear" : difficulty === 2 ? "quadratic" : "double";
        for (let tries = 0; ; tries++) {
          const inserts = rng.distinct(4, 0, 40);
          const del = rng.pick(inserts);
          const extra = difficulty === 1 ? [] : [rng.int(0, 40)].filter((k) => !inserts.includes(k));
          const ops: string[] = [...inserts.map((k) => `insert ${k}`), `delete ${del}`, ...extra.map((k) => `insert ${k}`)];
          const t = applyOps(ops, mode);
          const collided = inserts.some((k, i) => inserts.slice(0, i).some((q) => q % 7 === k % 7));
          if ((!t || !collided) && tries < 40) continue;
          const table = t ?? applyOps(["insert 7", "insert 14", "insert 3", "delete 7", "insert 21"], mode)!;
          const used = t ? ops : ["insert 7", "insert 14", "insert 3", "delete 7", "insert 21"];
          const text = table.map((v) => (v === null ? "_" : String(v))).join(" ");
          return {
            kind: "text",
            prompt: `Start with 7 empty slots and ${MODE_NAMES[mode].toLowerCase()}${mode === "double" ? " (h2 = 5 - (k mod 5))" : ""}; the table does not grow. Run: ${used.join(", ")}. Type the slots 0 to 6, with _ for empty and DEL for a tombstone.`,
            answer: [text],
            explanation: `Each key takes the first free slot on its probe path; the delete leaves DEL so the keys behind it stay findable${used.length > 5 ? ", and the last insert reuses a tombstone only if it meets one before an empty slot" : ""}. Result: ${text}.`,
            data: { ops: used, mode },
          };
        }
      },
    },
  ],
});

/** Run insert/delete steps on 7 slots without growing; null if a key finds no slot. */
function applyOps(ops: string[], mode: Mode): Slot[] | null {
  const t: Slot[] = Array.from({ length: 7 }, () => null);
  for (const op of ops) {
    const [what, k] = op.split(" ");
    const x = Number(k);
    if (what === "insert") {
      const p = probePath(t, 7, mode, x);
      if (p.hit !== null) continue;
      const j = p.firstDel ?? p.empty;
      if (j === null) return null;
      t[j] = x;
    } else {
      const p = probePath(t, 7, mode, x);
      if (p.hit !== null) t[p.hit] = "DEL";
    }
  }
  return t;
}

/** A 7-slot table of 3-4 keys (and `dels` tombstones) plus a new key whose home slot is taken, so it has to probe. */
function collidingCase(rng: Rng, mode: Mode, dels: number): { table: Slot[]; x: number } {
  for (let tries = 0; tries < 60; tries++) {
    const keys = rng.distinct(rng.int(3, 4) + dels, 0, 60);
    const t = rebuild(keys, 7, mode);
    if (!t) continue;
    for (const k of rng.shuffle(keys).slice(0, dels)) t[t.indexOf(k)] = "DEL";
    const candidates = Array.from({ length: 61 }, (_, i) => i).filter((x) => !keys.includes(x) && t[x % 7] !== null && spotFor(t, 7, mode, x) !== null);
    if (candidates.length) return { table: t, x: rng.pick(candidates) };
  }
  return { table: [7, null, null, 3, 10, null, null], x: 17 };
}
