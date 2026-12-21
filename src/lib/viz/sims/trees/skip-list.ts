import type { CellTone } from "../../../../learn/widgets/iv/model.ts";
import { numbersInput } from "../../input.ts";
import { createRng } from "../../rng.ts";
import { defineSim, type Rng, type VizFrame, type VizQuestion } from "../../types.ts";

/**
 * Skip list: sorted keys on level 0, and each key also on the levels above it up to its height, so the upper levels
 * are express lanes. Drawn as a grid: one row per level (top level first), the first column is the head (labelled
 * with the level), then one column per key; a key's column is filled up to its height, "·" is a gap the link
 * jumps over.
 *
 * get walks right while the next key on the level is smaller than x and drops a level otherwise, stopping as soon
 * as the next key is x (which always happens on x's top level). add searches the same way, remembering the last
 * node before x on every level, then picks a height: from coin flips (1 + the number of heads in a row, at most 4)
 * or from the "levels" setting. The coin flips come from a seed kept in the state, so runs are deterministic.
 */

export interface SkipItem {
  key: number;
  /** How many levels the key is on (1 = level 0 only). */
  h: number;
}

export interface SkipState {
  /** Sorted by key, no repeats. */
  items: SkipItem[];
  /** Seed for the next coin flips. */
  seed: number;
}

const MAX_H = 4;
const MAX_KEYS = 12;
// chosen so the default keys get the textbook heights 1 2 1 3 1 2 1
const INIT_SEED = 622;

const topLevel = (items: SkipItem[]) => Math.max(1, ...items.map((i) => i.h)) - 1;
/** Keys on a level, in order. */
const levelKeys = (items: SkipItem[], level: number) => items.filter((i) => i.h > level).map((i) => i.key);

/** Coin flips from `seed`: the height and the flips' outcomes, plus the next seed. */
function flipHeight(seed: number): { h: number; flips: boolean[]; seed: number } {
  const rng = createRng(seed);
  const flips: boolean[] = [];
  let h = 1;
  while (h < MAX_H) {
    const heads = rng.chance(0.5);
    flips.push(heads);
    if (!heads) break;
    h++;
  }
  return { h, flips, seed: rng.int(1, 2 ** 31 - 2) };
}

function insertItem(items: SkipItem[], key: number, h: number): SkipItem[] {
  return [...items, { key, h }].sort((a, b) => a.key - b.key);
}

// ── frames ──

/** A cell to colour: a level and a position (-1 is the head, otherwise an index into items). */
type Spot = { level: number; pos: number };
type Marks = { active?: Spot[]; path?: Spot[]; done?: Spot[] };

function grid(items: SkipItem[], top: number): (number | string)[][] {
  const rows: (number | string)[][] = [];
  for (let level = top; level >= 0; level--) rows.push([`L${level}`, ...items.map((i) => (i.h > level ? i.key : "·"))]);
  return rows;
}

function skipFrame(items: SkipItem[], note: string, marks: Marks = {}, line?: number, vars?: Record<string, string | number>, top = topLevel(items)): VizFrame {
  const cells: { r: number; c: number; tone: CellTone }[] = [];
  const seen = new Set<string>();
  // active first, so a spot in two lists keeps the stronger tone
  for (const tone of ["active", "path", "done"] as const) {
    for (const s of marks[tone] ?? []) {
      const r = top - s.level;
      const c = s.pos + 1;
      const k = `${r},${c}`;
      if (seen.has(k) || r < 0 || r > top || c < 0 || c > items.length) continue;
      seen.add(k);
      cells.push({ r, c, tone });
    }
  }
  return { grid: grid(items, top), cells, vars: vars ?? { keys: items.length, levels: top + 1 }, note, ...(line !== undefined ? { line } : {}) };
}

const name = (items: SkipItem[], pos: number) => (pos < 0 ? "the head" : String(items[pos].key));

type SearchLines = { right: number; drop: number; found: number; end: number };

/**
 * Frames for the walk from the top of the head towards x. `stopAtX` stops the moment the next key is x (get, add);
 * otherwise (remove) it keeps dropping so every level's node-before-x is known. Returns the node before x on each
 * level, the level x was seen on (-1 if never), and the moves.
 */
function searchFrames(items: SkipItem[], x: number, stopAtX: boolean, frames: VizFrame[], L: SearchLines) {
  const top = topLevel(items);
  let level = top;
  let pos = -1;
  const update: number[] = new Array(top + 1).fill(-1);
  const trail: Spot[] = [];
  let moves = 0;
  let drops = 0;
  let seenAt = -1;
  const vars = () => ({ level, at: name(items, pos) });
  for (;;) {
    let nxt = pos + 1;
    while (nxt < items.length && items[nxt].h <= level) nxt++;
    const here = { level, pos };
    if (nxt < items.length && items[nxt].key === x) {
      seenAt = seenAt < 0 ? level : seenAt;
      if (stopAtX) {
        frames.push(skipFrame(items, `On level ${level}, the next key after ${name(items, pos)} is ${x} itself: found it.`, { done: trail, path: [here], active: [{ level, pos: nxt }] }, L.found, vars()));
        return { update, seenAt, moves, drops, pos };
      }
    }
    if (nxt < items.length && items[nxt].key < x) {
      frames.push(skipFrame(items, `On level ${level}, the next key after ${name(items, pos)} is ${items[nxt].key} < ${x}: move right to it.`, { done: trail, path: [{ level, pos: nxt }], active: [here] }, L.right, vars()));
      trail.push(here);
      pos = nxt;
      moves++;
      continue;
    }
    update[level] = pos;
    const what = nxt < items.length ? `the next key is ${items[nxt].key}${items[nxt].key === x ? "" : ` > ${x}`}` : `nothing comes after ${name(items, pos)}`;
    if (level === 0) {
      frames.push(skipFrame(items, `On level 0 ${what}${nxt < items.length ? `, after ${name(items, pos)}` : ""}. ${seenAt >= 0 || (nxt < items.length && items[nxt].key === x) ? `${x} comes right after ${name(items, pos)}.` : `So ${x} is not in the list: it would go right after ${name(items, pos)}.`}`, { done: trail, active: [here], ...(nxt < items.length ? { path: [{ level, pos: nxt }] } : {}) }, L.end, vars()));
      return { update, seenAt, moves, drops, pos };
    }
    const isX = nxt < items.length && items[nxt].key === x;
    frames.push(skipFrame(items, isX ? `On level ${level} the next key is ${x}: remember ${name(items, pos)} as the node before it and drop to level ${level - 1}.` : `On level ${level} ${what}${nxt < items.length ? `, so ${x} lies before it` : ""}: drop down from ${name(items, pos)} to level ${level - 1}.`, { done: trail, active: [here], ...(nxt < items.length ? { path: [{ level, pos: nxt }] } : {}) }, L.drop, vars()));
    trail.push(here);
    level--;
    drops++;
  }
}

const CODE = {
  get: [
    "node = head; level = top level",
    "loop:",
    "  nxt = node's next key on this level (end if none)",
    "  if nxt == x: found",
    "  if nxt < x: node = nxt   (move right)",
    "  else if level > 0: level = level - 1   (drop down)",
    "  else: not found",
  ],
  add: [
    "walk as in get; on each level remember the last",
    "  node before x as update[level]",
    "if x is already there: stop",
    "h = 1; while h < 4 and a coin flip is heads: h += 1",
    "(or h = the levels setting, if it is not 0)",
    "for level from 0 to h - 1:",
    "  link x in right after update[level]",
  ],
  remove: [
    "walk as in get; on each level remember the last",
    "  node before x as update[level]",
    "if x is not next on level 0: stop, not found",
    "for each level x is on:",
    "  update[level].next = x.next   (skip over x)",
    "drop levels that are now empty",
  ],
};

const view = (s: SkipState): VizFrame =>
  skipFrame(s.items, s.items.length ? `${s.items.length} key${s.items.length === 1 ? "" : "s"} on ${topLevel(s.items) + 1} level${topLevel(s.items) ? "s" : ""}. Each level up skips more keys, so a search can take big steps first.` : "The skip list is empty: just the head. Add a key to start.");

/** get without frames: the level x is found on (-1 if missing), and the moves right and drops down. */
function getPlain(items: SkipItem[], x: number) {
  let level = topLevel(items);
  let pos = -1;
  const stepped: number[] = [];
  let drops = 0;
  for (;;) {
    let nxt = pos + 1;
    while (nxt < items.length && items[nxt].h <= level) nxt++;
    if (nxt < items.length && items[nxt].key === x) return { level, stepped, drops };
    if (nxt < items.length && items[nxt].key < x) {
      pos = nxt;
      stepped.push(items[pos].key);
    } else if (level > 0) {
      level--;
      drops++;
    } else return { level: -1, stepped, drops };
  }
}

/** A random skip list for practice: n distinct keys with coin-flip heights. */
function randomList(rng: Rng, n: number): SkipItem[] {
  const keys = rng.distinct(n, 1, 60).sort((a, b) => a - b);
  return keys.map((key) => {
    let h = 1;
    while (h < MAX_H && rng.chance(0.5)) h++;
    return { key, h };
  });
}

const fmt = (items: SkipItem[]) => items.map((i) => `${i.key}:${i.h}`).join(" ");

export default defineSim<SkipState, number[]>({
  slug: "skip-list",
  title: "Skip list",
  category: "trees",
  summary: "Sorted keys with express lanes: add, remove and get, with levels from coin flips or set by hand.",
  intro:
    "A skip list keeps its keys in a sorted list on level 0. Each key is also copied onto the levels above, up to its **height**, so higher levels skip over more and more keys. Each row of the grid is a level, top first; the first column is the head and `·` is a gap a link jumps over.\n\nA search starts at the top of the head, moves right while the next key is smaller, and drops down a level otherwise. New keys get their height from coin flips (each heads adds a level, up to 4), which keeps the expected search at O(log n). Set **Levels** to pick the height yourself.",
  kind: "structure",
  keywords: ["skip list", "randomized", "coin flip", "express lane", "levels", "ordered set"],
  complexity: [
    { label: "Get, add, remove", value: "O(log n) expected", note: "About two steps per level, over about log2 n levels." },
    { label: "Worst case", value: "O(n)", note: "Unlucky flips can leave every key at height 1." },
    { label: "Space", value: "O(n) expected", note: "About two links per key on average." },
  ],
  input: numbersInput({
    label: "Keys to add",
    minLen: 0,
    maxLen: 8,
    min: 0,
    max: 99,
    distinct: true,
    randomLen: [4, 8],
    default: "12, 25, 31, 40, 52, 67, 78",
    presets: [
      { label: "Seven keys", text: "12, 25, 31, 40, 52, 67, 78" },
      { label: "Added in reverse", text: "78, 67, 52, 40, 31, 25, 12" },
      { label: "One key", text: "40" },
      { label: "Empty list", text: "" },
    ],
  }),
  init(keys) {
    let s: SkipState = { items: [], seed: INIT_SEED };
    for (const k of keys) {
      if (s.items.some((i) => i.key === k)) continue;
      const f = flipHeight(s.seed);
      s = { items: insertItem(s.items, k, f.h), seed: f.seed };
    }
    return s;
  },
  view,
  snapshot: (s) => s.items.map((i) => [i.key, i.h]),
  ops: [
    {
      id: "add",
      label: "Add",
      params: [
        { id: "x", label: "Key", kind: "number", min: 0, max: 99, default: 45 },
        { id: "levels", label: "Levels (0 = flip coins)", kind: "number", min: 0, max: MAX_H, default: 0 },
      ],
      run(s, p) {
        const x = p.x as number;
        const fixed = p.levels as number;
        const exists = s.items.some((i) => i.key === x);
        if (!exists && s.items.length >= MAX_KEYS) return { frames: [], state: s, error: `The list is full (${MAX_KEYS} keys). Remove one first.` };
        const frames: VizFrame[] = [skipFrame(s.items, `Add ${x}: search for it from the top of the head, remembering the last node before ${x} on every level.`, { active: [{ level: topLevel(s.items), pos: -1 }] }, 1)];
        const r = searchFrames(s.items, x, true, frames, { right: 1, drop: 2, found: 3, end: 2 });
        if (exists) return { frames, state: s, result: "already there" };
        let h: number;
        let seed = s.seed;
        if (fixed > 0) {
          h = fixed;
          frames.push(skipFrame(s.items, `Levels is set to ${h}, so ${x} goes on level${h === 1 ? " 0 only" : `s 0 to ${h - 1}`}, no coin flips.`, { active: [{ level: 0, pos: r.pos }] }, 5));
        } else {
          const f = flipHeight(s.seed);
          h = f.h;
          seed = f.seed;
          f.flips.forEach((heads, k) => {
            frames.push(skipFrame(s.items, heads ? `Flip ${k + 1}: heads, so ${x} also goes up to level ${k + 1}.` : `Flip ${k + 1}: tails, so stop: ${x} is on ${k + 1} level${k ? "s" : ""}.`, { active: [{ level: 0, pos: r.pos }] }, 4, { flips: f.flips.slice(0, k + 1).map((b) => (b ? "H" : "T")).join(" "), height: heads ? k + 2 : k + 1 }));
          });
          if (h === MAX_H && f.flips.every(Boolean)) frames.push(skipFrame(s.items, `${MAX_H} levels is the cap, so stop flipping.`, { active: [{ level: 0, pos: r.pos }] }, 4));
        }
        const items = insertItem(s.items, x, h);
        const at = items.findIndex((i) => i.key === x);
        const grew = h - 1 > topLevel(s.items);
        const linked: Spot[] = Array.from({ length: h }, (_, level) => ({ level, pos: at }));
        const before: Spot[] = Array.from({ length: h }, (_, level) => ({ level, pos: level < r.update.length ? (r.update[level] >= at ? r.update[level] + 1 : r.update[level]) : -1 }));
        frames.push(skipFrame(items, `Link ${x} in on ${h} level${h === 1 ? "" : "s"}, right after the node remembered on each (${before.map((b) => name(items, b.pos)).join(", ")}, from level 0 up).${grew ? " The list grew taller: the head gets the new levels too." : ""}`, { active: linked, path: before }, 7));
        return { frames, state: { items, seed }, result: `added on ${h} level${h === 1 ? "" : "s"}` };
      },
    },
    {
      id: "get",
      label: "Get",
      params: [{ id: "x", label: "Key", kind: "number", min: 0, max: 99, default: (s) => s.items[Math.floor(s.items.length / 2)]?.key ?? 40 }],
      run(s, p) {
        const x = p.x as number;
        const frames: VizFrame[] = [skipFrame(s.items, `Get ${x}: start at the top of the head, level ${topLevel(s.items)}.`, { active: [{ level: topLevel(s.items), pos: -1 }] }, 1)];
        const r = searchFrames(s.items, x, true, frames, { right: 5, drop: 6, found: 4, end: 7 });
        const found = r.seenAt >= 0;
        const steps = `${r.moves} right, ${r.drops} down`;
        frames.push(skipFrame(s.items, found ? `Found ${x} on level ${r.seenAt} after ${r.moves} move${r.moves === 1 ? "" : "s"} right and ${r.drops} drop${r.drops === 1 ? "" : "s"}. Level 0 alone would need ${s.items.findIndex((i) => i.key === x)} moves right.` : `Not found, after ${r.moves} move${r.moves === 1 ? "" : "s"} right and ${r.drops} drop${r.drops === 1 ? "" : "s"}.`, found ? { active: [{ level: r.seenAt, pos: s.items.findIndex((i) => i.key === x) }] } : {}, found ? 4 : 7));
        return { frames, state: s, result: found ? `found on level ${r.seenAt} (${steps})` : `not found (${steps})` };
      },
    },
    {
      id: "remove",
      label: "Remove",
      params: [{ id: "x", label: "Key", kind: "number", min: 0, max: 99, default: (s) => s.items[0]?.key ?? 40 }],
      enabled: (s) => s.items.length > 0,
      run(s, p) {
        const x = p.x as number;
        const frames: VizFrame[] = [skipFrame(s.items, `Remove ${x}: search for it, remembering the last node before ${x} on every level.`, { active: [{ level: topLevel(s.items), pos: -1 }] }, 1)];
        const r = searchFrames(s.items, x, false, frames, { right: 1, drop: 2, found: 2, end: 3 });
        const at = s.items.findIndex((i) => i.key === x);
        if (at < 0) {
          frames.push(skipFrame(s.items, `The next key on level 0 is not ${x}, so ${x} is not in the list. Nothing to remove.`, { active: [{ level: 0, pos: r.update[0] }] }, 3));
          return { frames, state: s, result: "not found" };
        }
        const h = s.items[at].h;
        for (let level = h - 1; level >= 0; level--) {
          let after = at + 1;
          while (after < s.items.length && s.items[after].h <= level) after++;
          frames.push(skipFrame(s.items, `Level ${level}: ${name(s.items, r.update[level])} now links straight to ${after < s.items.length ? s.items[after].key : "the end"}, skipping over ${x}.`, { active: [{ level, pos: at }], path: [{ level, pos: r.update[level] }] }, 5));
        }
        const items = s.items.filter((i) => i.key !== x);
        const shrank = topLevel(items) < topLevel(s.items);
        frames.push(skipFrame(items, `Removed ${x} from ${h} level${h === 1 ? "" : "s"}.${shrank ? " The top level is empty now, so the list gets shorter." : ""}`, {}, shrank ? 6 : 4));
        return { frames, state: { items, seed: s.seed }, result: `removed from ${h} level${h === 1 ? "" : "s"}` };
      },
    },
  ],
  code: CODE,
  practice: [
    {
      id: "search-path",
      label: "Keys get(x) steps onto",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 5 : difficulty === 2 ? 8 : 11;
        let items = randomList(rng, n);
        let x = items[items.length - 1].key;
        for (let tries = 0; tries < 50; tries++) {
          const cands = Array.from({ length: 62 }, (_, i) => i).filter((k) => getPlain(items, k).stepped.length >= (difficulty === 1 ? 2 : 3) && (difficulty < 3 || !items.some((i) => i.key === k) || rng.chance(0.5)));
          if (cands.length) {
            x = rng.pick(cands);
            break;
          }
          items = randomList(rng, n);
        }
        const r = getPlain(items, x);
        if (r.stepped.length < 2) {
          items = [{ key: 10, h: 2 }, { key: 20, h: 1 }, { key: 30, h: 3 }, { key: 40, h: 1 }, { key: 50, h: 2 }];
          x = 45;
        }
        const path = getPlain(items, x).stepped.map(String);
        let options = rng.shuffle(path);
        if (options.every((v, i) => v === path[i])) options = [...options.slice(1), options[0]];
        const found = getPlain(items, x).level >= 0;
        return {
          kind: "order",
          prompt: `get(**${x}**) moves right onto some keys before it ${found ? `finds ${x}` : "gives up"}. Put the keys it moves onto in order, first to last (not ${x} itself).`,
          options,
          answer: path,
          explanation: `From the top of the head, move right while the next key on the level is below ${x}, otherwise drop down. The walk stands on ${path.join(" → ")}${found ? `, then sees ${x} next` : `, and on level 0 the next key is past ${x}, so it is missing`}.`,
          frame: view({ items, seed: 1 }),
          data: { items: items.map((i) => [i.key, i.h]), x },
        };
      },
    },
    {
      id: "drops",
      label: "How many drops",
      generate(rng, difficulty): VizQuestion {
        const items = randomList(rng, difficulty === 1 ? 5 : difficulty === 2 ? 8 : 11);
        const present = rng.chance(difficulty === 3 ? 0.4 : 0.7);
        const missing = Array.from({ length: 62 }, (_, i) => i).filter((k) => !items.some((i) => i.key === k));
        const x = present ? rng.pick(items).key : rng.pick(missing);
        const r = getPlain(items, x);
        const top = topLevel(items);
        return {
          kind: "number",
          prompt: `The list has ${top + 1} level${top ? "s" : ""}. How many times does get(**${x}**) drop down a level before it stops?`,
          answer: r.drops,
          explanation: r.level >= 0 ? `A search sees x first on x's own top level. ${x} reaches level ${r.level}, so from level ${top} it drops ${top} - ${r.level} = ${r.drops} times.` : `${x} is not there, so the search must drop all the way to level 0 before giving up: ${top} drop${top === 1 ? "" : "s"}.`,
          frame: view({ items, seed: 1 }),
          data: { items: items.map((i) => [i.key, i.h]), x },
        };
      },
    },
    {
      id: "level-after",
      label: "A level after add",
      generate(rng, difficulty): VizQuestion {
        const items = randomList(rng, difficulty === 1 ? 4 : difficulty === 2 ? 6 : 8);
        const missing = Array.from({ length: 62 }, (_, i) => i).filter((k) => !items.some((i) => i.key === k));
        const x = rng.pick(missing);
        const h = rng.int(1, difficulty === 1 ? 2 : 3);
        const after = insertItem(items, x, h);
        const top = topLevel(after);
        // ask about a level that has at least two keys
        const levels = Array.from({ length: top + 1 }, (_, l) => l).filter((l) => levelKeys(after, l).length >= 2 && l > 0);
        const level = levels.length ? rng.pick(levels) : 0;
        const keys = levelKeys(after, level);
        return {
          kind: "text",
          prompt: `You add **${x}** with ${h} level${h === 1 ? "" : "s"} (so it is on level${h === 1 ? " 0" : `s 0 to ${h - 1}`}). Type the keys on **level ${level}** afterwards, in order, separated by spaces.`,
          answer: [keys.join(" ")],
          explanation: `Level ${level} holds every key whose height is more than ${level}. ${h > level ? `${x} is one of them` : `${x} is too short to reach it`}, so the level reads ${keys.join(" ")}.`,
          frame: view({ items, seed: 1 }),
          data: { items: items.map((i) => [i.key, i.h]), x, h, level, list: fmt(items) },
        };
      },
    },
  ],
});
