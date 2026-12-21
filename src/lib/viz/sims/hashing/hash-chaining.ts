import { numbersInput } from "../../input.ts";
import { defineSim, type VizFrame, type VizQuestion } from "../../types.ts";

/**
 * Separate chaining: a hash set of keys where each bucket holds a chain (a list) of the keys that hash there. Keys are
 * whole numbers 0-999 (h(k) = k) or lowercase words of up to 6 letters (Horner's rule, base 31, a = 1). The bucket is
 * h(k) mod m. New keys go at the end of their chain. Before a new key would push the load (keys / buckets) over the
 * max load, the table grows to the next capacity (5, 11, 23) and every key is rehashed, since its bucket depends on m.
 */

type Key = string;

export interface ChainState {
  /** Number of buckets, one of CAPS. */
  m: number;
  buckets: Key[][];
  maxLoad: number;
}

const CAPS = [5, 11, 23];
const LOADS = ["0.5", "0.75", "1", "2"];
const DEFAULT_LOAD = 0.75;

/** h(k): the number itself, or Horner's rule over the letters (a = 1 ... z = 26) with base 31. */
export function hashOf(k: Key): number {
  if (/^\d+$/.test(k)) return Number(k);
  let h = 0;
  for (const ch of k) h = h * 31 + (ch.charCodeAt(0) - 96);
  return h;
}

const isWord = (k: Key) => !/^\d+$/.test(k);
const show = (k: Key) => (isWord(k) ? `"${k}"` : k);
const count = (b: Key[][]) => b.reduce((n, c) => n + c.length, 0);
const fits = (n: number, m: number, maxLoad: number) => n <= maxLoad * m;
const loadText = (n: number, m: number) => (n / m).toFixed(2);

/** The arithmetic that picks a key's bucket, for notes. */
function hashNote(k: Key, m: number): string {
  const h = hashOf(k);
  return isWord(k) ? `h(${show(k)}) = ${h}, ${h} mod ${m} = ${h % m}` : `${k} mod ${m} = ${h % m}`;
}

/** Read a typed key: a whole number 0-999 (leading zeros dropped) or a word of 1-6 letters. */
function parseKey(text: string): { ok: true; key: Key } | { ok: false; error: string } {
  const t = text.trim().toLowerCase();
  if (/^\d{1,3}$/.test(t)) return { ok: true, key: String(Number(t)) };
  if (/^[a-z]{1,6}$/.test(t)) return { ok: true, key: t };
  if (!t) return { ok: false, error: "Type a key first: a whole number from 0 to 999 or a word of 1 to 6 lowercase letters." };
  return { ok: false, error: `“${text.trim()}” can't be a key here: use a whole number from 0 to 999 or a word of 1 to 6 lowercase letters.` };
}

/** Every key moved into `m` fresh buckets, old buckets in order and each chain front to back. */
function rehash(buckets: Key[][], m: number): Key[][] {
  const out: Key[][] = Array.from({ length: m }, () => []);
  for (const chain of buckets) for (const k of chain) out[hashOf(k) % m].push(k);
  return out;
}

/** The smallest capacity from `m` up that holds n keys at this max load, or null if even the largest doesn't. */
function capacityFor(n: number, m: number, maxLoad: number): number | null {
  for (const c of CAPS) if (c >= m && fits(n, c, maxLoad)) return c;
  return null;
}

/** Insert without frames (init and practice). */
function insertPlain(s: ChainState, k: Key): { state: ChainState; status: "added" | "there" | "full" } {
  const i = hashOf(k) % s.m;
  if (s.buckets[i].includes(k)) return { state: s, status: "there" };
  const n = count(s.buckets);
  let { m, buckets } = s;
  if (!fits(n + 1, m, s.maxLoad)) {
    const c = capacityFor(n + 1, m, s.maxLoad);
    if (c === null) return { state: s, status: "full" };
    m = c;
    buckets = rehash(buckets, m);
  }
  buckets = buckets.map((b, j) => (j === hashOf(k) % m ? [...b, k] : b));
  return { state: { ...s, m, buckets }, status: "added" };
}

export function buildChain(keys: Key[], maxLoad = DEFAULT_LOAD): ChainState {
  let s: ChainState = { m: CAPS[0], buckets: Array.from({ length: CAPS[0] }, () => []), maxLoad };
  for (const k of keys) s = insertPlain(s, k).state;
  return s;
}

// ── frames ──

type Tone = "active" | "done" | "path" | "wall";
type Mark = [row: number, col: number, tone: Tone];

/** The table as a grid: one row per bucket, the bucket number first, then its chain (rows padded to the same width). */
function frame(m: number, buckets: Key[][], maxLoad: number, note: string, line: number | undefined, marks: Mark[] = []): VizFrame {
  const width = Math.max(2, 1 + Math.max(0, ...buckets.map((b) => b.length)));
  const grid = buckets.map((b, i) => [`[${i}]`, ...b, ...Array.from({ length: width - 1 - b.length }, () => "")]);
  const n = count(buckets);
  return {
    grid,
    cells: marks.map(([r, c, tone]) => ({ r, c, tone })),
    vars: { size: n, buckets: m, load: loadText(n, m), maxLoad },
    note,
    ...(line ? { line } : {}),
  };
}

/** Frames scanning bucket i for k: one per key looked at. Returns where k was found (-1 if not). */
function scan(s: ChainState, k: Key, lines: { scan: number; hit: number }): { frames: VizFrame[]; at: number; i: number } {
  const i = hashOf(k) % s.m;
  const chain = s.buckets[i];
  const frames: VizFrame[] = [];
  for (let j = 0; j < chain.length; j++) {
    const marks: Mark[] = [[i, 0, "path"], ...chain.slice(0, j).map((_, p): Mark => [i, p + 1, "done"])];
    if (chain[j] === k) {
      frames.push(frame(s.m, s.buckets, s.maxLoad, `${show(chain[j])} matches: ${show(k)} is in bucket ${i}${j ? ` after ${j + 1} comparisons` : ", first in its chain"}.`, lines.hit, [...marks, [i, j + 1, "active"]]));
      return { frames, at: j, i };
    }
    frames.push(frame(s.m, s.buckets, s.maxLoad, `${show(chain[j])} is not ${show(k)}, so move to the next key in the chain.`, lines.scan, [...marks, [i, j + 1, "path"]]));
  }
  return { frames, at: -1, i };
}

/** Frames for growing to capacity `c`: the empty table, then each key moved in, old order. */
function growFrames(s: ChainState, c: number, line: number): { frames: VizFrame[]; buckets: Key[][] } {
  const frames: VizFrame[] = [];
  const out: Key[][] = Array.from({ length: c }, () => []);
  frames.push(frame(c, out, s.maxLoad, `A new table with ${c} buckets. Every key has to move, because its bucket depends on the number of buckets.`, line));
  for (const chain of s.buckets) {
    for (const k of chain) {
      const j = hashOf(k) % c;
      out[j].push(k);
      frames.push(frame(c, out.map((b) => b.slice()), s.maxLoad, `Rehash ${show(k)}: ${hashNote(k, c)}.`, line, [[j, out[j].length, "active"]]));
    }
  }
  return { frames, buckets: out };
}

const CODE = {
  insert: [
    "i = hash(x) mod m",
    "for each key k in bucket i:",
    "  if k == x: stop, x is already there",
    "if (size + 1) / m > maxLoad:",
    "  grow m, then move every key to hash(k) mod m",
    "  i = hash(x) mod m",
    "append x to bucket i; size = size + 1",
  ],
  find: ["i = hash(x) mod m", "for each key k in bucket i:", "  if k == x: found", "not found: x is not in the table"],
  delete: ["i = hash(x) mod m", "for each key k in bucket i:", "  if k == x: unlink k from the chain", "    size = size - 1; stop", "not found: nothing to delete"],
  "set-load": ["maxLoad = the new value", "if size / m > maxLoad:", "  grow m, then move every key to hash(k) mod m"],
};

const view = (s: ChainState): VizFrame => {
  const n = count(s.buckets);
  const longest = Math.max(0, ...s.buckets.map((b) => b.length));
  return frame(s.m, s.buckets, s.maxLoad, n ? `${n} keys in ${s.m} buckets: load ${loadText(n, s.m)} (max ${s.maxLoad}). Longest chain: ${longest}.` : `The table is empty: ${s.m} buckets, no keys. Insert a number or a word.`, undefined);
};

const present = (s: ChainState) => s.buckets.flat();
const keyDefault = (s: ChainState) => present(s)[0] ?? "17";
const newKeyDefault = (s: ChainState) => ["17", "cab", "50", "99", "bee", "300"].find((k) => !present(s).includes(k)) ?? "17";

export default defineSim<ChainState, number[]>({
  slug: "hash-chaining",
  title: "Hash table: separate chaining",
  category: "hashing",
  summary: "Hash numbers or words into buckets, chain the collisions, and watch the table grow and rehash.",
  intro:
    "Each row is a bucket. A key goes in bucket `hash(key) mod m`, where m is the number of buckets; keys that land in the same bucket share a chain, and a new key goes at the **end** of its chain. A number hashes to itself; a word uses Horner's rule (`h = 31·h + letter`, with a = 1).\n\nThe **load** is keys per bucket. Before a new key would push it over the max load, the table grows to the next size (5, 11, 23) and every key is rehashed. Outlined cells are being scanned, filled cells are found or just written, and dark cells are being removed.",
  kind: "structure",
  keywords: ["hash table", "hash map", "hash set", "chaining", "collision", "load factor", "rehash", "bucket"],
  complexity: [
    { label: "Find, insert, delete", value: "O(1) average", note: "With a bounded load, chains stay short on average." },
    { label: "Worst case", value: "O(n)", note: "Every key in one bucket: a single long chain." },
    { label: "Resize", value: "O(n)", note: "Every key is rehashed, but it happens rarely, so inserts are O(1) amortised." },
    { label: "Space", value: "O(n + m)" },
  ],
  input: numbersInput({
    label: "Keys to insert",
    minLen: 0,
    maxLen: 10,
    min: 0,
    max: 999,
    distinct: true,
    default: "12, 7, 33, 18, 25, 41",
    presets: [
      { label: "A few collisions", text: "12, 7, 33, 18, 25, 41" },
      { label: "One long chain (multiples of 11)", text: "11, 22, 33, 44, 55, 66, 77" },
      { label: "Sequential keys", text: "1, 2, 3, 4, 5, 6, 7, 8" },
      { label: "Grows to 23 buckets", text: "3, 14, 25, 36, 47, 58, 69, 80, 91, 102" },
      { label: "One key", text: "42" },
      { label: "Empty table", text: "" },
    ],
  }),
  init: (keys) => buildChain(keys.map(String)),
  view,
  snapshot: (s) => s.buckets,
  ops: [
    {
      id: "insert",
      label: "Insert",
      params: [{ id: "x", label: "Key", kind: "text", maxLength: 6, default: newKeyDefault }],
      run(s, p) {
        const parsed = parseKey(String(p.x));
        if (!parsed.ok) return { frames: [], state: s, error: parsed.error };
        const x = parsed.key;
        const n = count(s.buckets);
        const i = hashOf(x) % s.m;
        const isNew = !s.buckets[i].includes(x);
        const grow = isNew && !fits(n + 1, s.m, s.maxLoad);
        const c = grow ? capacityFor(n + 1, s.m, s.maxLoad) : s.m;
        if (c === null) return { frames: [], state: s, error: `This lab stops at ${CAPS[CAPS.length - 1]} buckets, and ${n + 1} keys would go over the max load ${s.maxLoad}. Delete a key or raise the max load first.` };
        const frames: VizFrame[] = [frame(s.m, s.buckets, s.maxLoad, `${hashNote(x, s.m)}, so ${show(x)} belongs in bucket ${i}.${s.buckets[i].length ? " Check its chain for a copy first." : ""}`, 1, [[i, 0, "path"]])];
        const found = scan(s, x, { scan: 2, hit: 3 });
        frames.push(...found.frames);
        if (!isNew) return { frames, state: s, result: "already there" };
        frames.push(frame(s.m, s.buckets, s.maxLoad, s.buckets[i].length ? `End of bucket ${i}'s chain and no ${show(x)}, so it is new.` : `Bucket ${i} is empty, so ${show(x)} is new.`, 2, [[i, 0, "path"]]));
        let m = s.m;
        let buckets = s.buckets;
        if (grow) {
          frames.push(frame(m, buckets, s.maxLoad, `Adding ${show(x)} would make the load ${n + 1}/${m} = ${loadText(n + 1, m)}, over the max of ${s.maxLoad}, so grow to ${c} buckets first.`, 4));
          const g = growFrames(s, c, 5);
          frames.push(...g.frames);
          m = c;
          buckets = g.buckets;
          frames.push(frame(m, buckets, s.maxLoad, `Hash ${show(x)} again for the bigger table: ${hashNote(x, m)}.`, 6, [[hashOf(x) % m, 0, "path"]]));
        }
        const j = hashOf(x) % m;
        const next = buckets.map((b, r) => (r === j ? [...b, x] : b));
        frames.push(frame(m, next, s.maxLoad, `Append ${show(x)} to the end of bucket ${j}. Load is now ${n + 1}/${m} = ${loadText(n + 1, m)}.`, 7, [[j, next[j].length, "active"]]));
        return { frames, state: { ...s, m, buckets: next }, result: grow ? `inserted (grew to ${m})` : "inserted" };
      },
    },
    {
      id: "find",
      label: "Find",
      params: [{ id: "x", label: "Key", kind: "text", maxLength: 6, default: keyDefault }],
      run(s, p) {
        const parsed = parseKey(String(p.x));
        if (!parsed.ok) return { frames: [], state: s, error: parsed.error };
        const x = parsed.key;
        const i = hashOf(x) % s.m;
        const frames: VizFrame[] = [frame(s.m, s.buckets, s.maxLoad, `${hashNote(x, s.m)}: if ${show(x)} is anywhere, it is in bucket ${i}. No other bucket needs looking at.`, 1, [[i, 0, "path"]])];
        const found = scan(s, x, { scan: 2, hit: 3 });
        frames.push(...found.frames);
        if (found.at >= 0) return { frames, state: s, result: "found" };
        const len = s.buckets[i].length;
        frames.push(frame(s.m, s.buckets, s.maxLoad, len ? `End of the chain after ${len} comparison${len === 1 ? "" : "s"}: ${show(x)} is not in the table.` : `Bucket ${i} is empty, so ${show(x)} is not in the table.`, 4, [[i, 0, "path"]]));
        return { frames, state: s, result: "not found" };
      },
    },
    {
      id: "delete",
      label: "Delete",
      params: [{ id: "x", label: "Key", kind: "text", maxLength: 6, default: keyDefault }],
      enabled: (s) => count(s.buckets) > 0,
      run(s, p) {
        const parsed = parseKey(String(p.x));
        if (!parsed.ok) return { frames: [], state: s, error: parsed.error };
        const x = parsed.key;
        const i = hashOf(x) % s.m;
        const frames: VizFrame[] = [frame(s.m, s.buckets, s.maxLoad, `${hashNote(x, s.m)}, so look for ${show(x)} in bucket ${i}.`, 1, [[i, 0, "path"]])];
        const found = scan(s, x, { scan: 2, hit: 3 });
        frames.push(...found.frames);
        if (found.at < 0) {
          frames.push(frame(s.m, s.buckets, s.maxLoad, `${show(x)} is not in bucket ${i}, so there is nothing to delete.`, 5, [[i, 0, "path"]]));
          return { frames, state: s, result: "not found" };
        }
        const after = s.buckets[i].length - found.at - 1;
        frames.push(frame(s.m, s.buckets, s.maxLoad, `Unlink ${show(x)} from the chain${after ? `: the ${after === 1 ? "key" : `${after} keys`} after it move${after === 1 ? "s" : ""} up one place` : ""}. No other bucket is touched.`, 3, [[i, 0, "path"], [i, found.at + 1, "wall"]]));
        const buckets = s.buckets.map((b, r) => (r === i ? b.filter((k) => k !== x) : b));
        const n = count(buckets);
        frames.push(frame(s.m, buckets, s.maxLoad, `Deleted ${show(x)}. Load is now ${n}/${s.m} = ${loadText(n, s.m)}. The table never shrinks here.`, 4, [[i, 0, "path"]]));
        return { frames, state: { ...s, buckets }, result: "deleted" };
      },
    },
    {
      id: "set-load",
      label: "Set max load",
      params: [{ id: "load", label: "Max load", kind: "choice", options: LOADS.map((v) => ({ value: v, label: v })), default: (s) => String(s.maxLoad) }],
      run(s, p) {
        const maxLoad = Number(p.load);
        const n = count(s.buckets);
        const c = capacityFor(n, s.m, maxLoad);
        if (c === null) return { frames: [], state: s, error: `${n} keys need more than ${CAPS[CAPS.length - 1]} buckets at max load ${maxLoad}. Delete some keys first.` };
        const frames: VizFrame[] = [frame(s.m, s.buckets, maxLoad, `The max load is now ${maxLoad}: at most ${maxLoad} key${maxLoad === 1 ? "" : "s"} per bucket on average.`, 1)];
        if (c === s.m) {
          frames.push(frame(s.m, s.buckets, maxLoad, `The load ${n}/${s.m} = ${loadText(n, s.m)} is within ${maxLoad}, so nothing moves.`, 2));
          return { frames, state: { ...s, maxLoad }, result: `max load ${maxLoad}` };
        }
        frames.push(frame(s.m, s.buckets, maxLoad, `The load ${n}/${s.m} = ${loadText(n, s.m)} is over ${maxLoad}, so grow to ${c} buckets right away.`, 2));
        const g = growFrames({ ...s, maxLoad }, c, 3);
        frames.push(...g.frames);
        frames.push(frame(c, g.buckets, maxLoad, `Done: ${n} keys in ${c} buckets, load ${loadText(n, c)}.`, 3));
        return { frames, state: { m: c, buckets: g.buckets, maxLoad }, result: `max load ${maxLoad}, grew to ${c}` };
      },
    },
  ],
  code: CODE,
  practice: [
    {
      id: "bucket",
      label: "Which bucket",
      generate(rng, difficulty): VizQuestion {
        const m = difficulty === 1 ? rng.pick([5, 11]) : rng.pick([11, 23]);
        let key: Key;
        if (difficulty === 3) {
          const letters = "abcdefghij".split("");
          key = Array.from({ length: rng.int(2, 3) }, () => rng.pick(letters)).join("");
        } else key = String(difficulty === 1 ? rng.int(10, 99) : rng.int(100, 999));
        const h = hashOf(key);
        const word = isWord(key);
        return {
          kind: "number",
          prompt: word
            ? `A table has **${m}** buckets. Words hash with \`h = 31·h + letter\` (a = 1, b = 2, ...), starting from h = 0. Which bucket does **"${key}"** go in?`
            : `A table has **${m}** buckets and a number hashes to itself. Which bucket does **${key}** go in?`,
          answer: h % m,
          explanation: word ? `Horner's rule gives h("${key}") = ${h}, and ${h} mod ${m} = ${h % m}.` : `The bucket is the remainder after dividing by the number of buckets: ${key} mod ${m} = ${h % m}.`,
          data: { key, m },
        };
      },
    },
    {
      id: "longest-chain",
      label: "Longest chain",
      generate(rng, difficulty): VizQuestion {
        const m = difficulty === 1 ? 5 : 7;
        const n = difficulty === 1 ? 5 : difficulty === 2 ? 7 : 9;
        // bias towards collisions: keys from a small range
        const keys = rng.distinct(n, 0, difficulty === 3 ? 60 : 40);
        const lens = Array.from({ length: m }, () => 0);
        for (const k of keys) lens[k % m]++;
        const longest = Math.max(...lens);
        const where = lens.map((l, i) => (l === longest ? i : -1)).filter((i) => i >= 0);
        return {
          kind: "number",
          prompt: `Insert ${keys.join(", ")} into a chained table with **${m}** buckets that never grows (a number hashes to itself). How many keys are in the longest chain?`,
          answer: longest,
          explanation: `Group the keys by key mod ${m}: bucket${where.length > 1 ? "s" : ""} ${where.join(" and ")} ${where.length > 1 ? "get" : "gets"} ${longest}, the most. Bucket sizes: ${lens.join(", ")}.`,
          data: { keys, m },
        };
      },
    },
    {
      id: "capacity-after",
      label: "Buckets after growing",
      generate(rng, difficulty): VizQuestion {
        const maxLoad = difficulty === 1 ? 1 : difficulty === 2 ? 0.75 : rng.pick([0.5, 2]);
        const most = Math.floor(maxLoad * 23);
        const n = rng.int(3, Math.min(most, 20));
        let m = CAPS[0];
        const grewAt: number[] = [];
        for (let size = 0; size < n; size++) {
          while (size + 1 > maxLoad * m) {
            m = CAPS[CAPS.indexOf(m) + 1];
            grewAt.push(size + 1);
          }
        }
        const options = CAPS.map(String);
        return {
          kind: "choice",
          prompt: `A chained table starts with 5 buckets and grows to 11, then 23, whenever a new key would push the load over **${maxLoad}**. How many buckets does it have after **${n}** distinct keys go in?`,
          options,
          answer: options.indexOf(String(m)),
          explanation: `The table can hold max load × buckets keys: ${CAPS.map((c) => `${Math.floor(maxLoad * c)} in ${c}`).join(", ")}. ${grewAt.length ? `It grows on key ${grewAt.join(" and key ")}, so ${n} keys end up in ${m} buckets.` : `${n} keys fit in 5 buckets, so it never grows.`}`,
          data: { n, maxLoad },
        };
      },
    },
    {
      id: "find-compares",
      label: "Comparisons to find a key",
      generate(rng, difficulty): VizQuestion {
        const m = 5;
        const n = difficulty === 1 ? 6 : difficulty === 2 ? 8 : 10;
        const keys = rng.distinct(n, 0, 49);
        const chains: number[][] = Array.from({ length: m }, () => []);
        for (const k of keys) chains[k % m].push(k);
        // on hard, half the time look for a key that is missing
        let x = rng.pick(keys);
        if (difficulty === 3 && rng.chance(0.5)) {
          const missing = Array.from({ length: 50 }, (_, i) => i).filter((k) => !keys.includes(k) && chains[k % m].length > 0);
          if (missing.length) x = rng.pick(missing);
        }
        const chain = chains[x % m];
        const at = chain.indexOf(x);
        const compares = at >= 0 ? at + 1 : chain.length;
        const s: ChainState = { m, buckets: chains.map((c) => c.map(String)), maxLoad: 2 };
        return {
          kind: "number",
          prompt: `Keys ${keys.join(", ")} were inserted in that order into this table (5 buckets, new keys at the end of their chain). How many keys does find(**${x}**) compare ${x} with?`,
          answer: compares,
          explanation:
            at >= 0
              ? `${x} mod 5 = ${x % m}, so only bucket ${x % m} is scanned, front to back: ${chain.slice(0, at + 1).join(", ")}. ${x} is comparison ${compares}.`
              : `${x} mod 5 = ${x % m}, so only bucket ${x % m} is scanned. ${x} is not there, so every key in it is compared: ${compares}.`,
          frame: { ...frame(m, s.buckets, 2, "The table after the inserts.", undefined), vars: undefined },
          data: { keys, x },
        };
      },
    },
  ],
});
