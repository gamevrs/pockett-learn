import type { VizTestKit } from "../../testkit.ts";

/**
 * Skip list: after random op sequences the keys equal a Set model; in every frame's grid each level is sorted and a
 * subset of the level below, and every column is filled from the bottom up (a key on level k is on all levels below);
 * a fixed "levels" setting gives exactly that height; get reports the level and the moves an independent search
 * written here finds; and the coin flips are fair-ish and deterministic. Practice answers are recomputed.
 */

type Item = { key: number; h: number };
type S = { items: Item[]; seed: number };

/** Independent get: walk the levels as linked lists built from the items. */
function refGet(items: Item[], x: number) {
  const top = Math.max(1, ...items.map((i) => i.h)) - 1;
  const lanes: number[][] = [];
  for (let l = 0; l <= top; l++) lanes.push(items.filter((i) => i.h > l).map((i) => i.key));
  let at = -Infinity; // the head
  let right = 0;
  let down = 0;
  for (let l = top; ; ) {
    const nxt = lanes[l].find((k) => k > at);
    if (nxt === x) return { level: l, right, down };
    if (nxt !== undefined && nxt < x) {
      at = nxt;
      right++;
      continue;
    }
    if (l === 0) return { level: -1, right, down };
    l--;
    down++;
  }
}
function steppedOnto(items: Item[], x: number): number[] {
  const top = Math.max(1, ...items.map((i) => i.h)) - 1;
  const out: number[] = [];
  let at = -Infinity;
  for (let l = top; l >= 0; ) {
    const nxt = items.filter((i) => i.h > l).map((i) => i.key).find((k) => k > at);
    if (nxt === x) return out;
    if (nxt !== undefined && nxt < x) {
      at = nxt;
      out.push(nxt);
    } else l--;
  }
  return out;
}

/** The grid as levels (bottom first): lists of keys, and per column the filled rows. */
function checkGrid(t: VizTestKit, g: (number | string)[][], where: string) {
  const rows = g.slice().reverse(); // level 0 first
  const lanes = rows.map((r) => r.slice(1).filter((v) => typeof v === "number") as number[]);
  rows.forEach((r, l) => t.check(r[0] === `L${l}`, `${where}: row label L${l}`));
  for (let l = 0; l < lanes.length; l++) {
    t.check(lanes[l].every((v, i) => i === 0 || lanes[l][i - 1] < v), `${where}: level ${l} is sorted (${lanes[l]})`);
    if (l > 0) t.check(lanes[l].every((v) => lanes[l - 1].includes(v)), `${where}: level ${l} is a subset of level ${l - 1}`);
  }
  const cols = rows[0].length;
  for (let c = 1; c < cols; c++) {
    const filled = rows.map((r) => typeof r[c] === "number");
    t.check(filled.every((f, l) => !f || l === 0 || filled[l - 1]), `${where}: column ${c} is filled from the bottom up`);
    t.check(rows.every((r) => r[c] === "·" || r[c] === rows[0][c]), `${where}: a column shows one key`);
  }
  if (lanes.length > 1) t.check(lanes[lanes.length - 1].length > 0, `${where}: the top level is not empty`);
  return lanes;
}

export default function test(t: VizTestKit) {
  let tall = 0;
  let flipped = 0;
  for (const seed of t.seeds(150)) {
    const rng = t.rng(seed);
    const text = t.sim.input.random(rng);
    // a different coin seed per case, so the flip statistics below sample independent sequences
    let state = { ...(t.init(text) as S), seed: seed * 7919 + 13 };
    const model = new Set(text.split(/[\s,]+/).filter(Boolean).map(Number));
    for (let step = 0; step < 25; step++) {
      const x = rng.int(0, 30);
      const op = rng.pick(["add", "add", "get", "get", "remove"]);
      if (op === "remove" && !state.items.length) continue;
      const levels = rng.chance(0.4) ? rng.int(1, 4) : 0;
      const params = op === "add" ? { x, levels } : { x };
      const out = t.run(state, op, params, true);
      if (out.error) {
        t.check(op === "add" && state.items.length >= 12 && !model.has(x), `only a full list refuses (${out.error})`);
        continue;
      }
      const after = out.state as S;
      if (op === "add") {
        if (model.has(x)) t.check(out.result === "already there", `add existing ${x}`);
        else {
          const h = after.items.find((i) => i.key === x)!.h;
          t.check(out.result === `added on ${h} level${h === 1 ? "" : "s"}`, `add ${x} result ${out.result}`);
          if (levels) t.check(h === levels, `levels ${levels} gives height ${levels} (got ${h})`);
          else {
            flipped++;
            if (h >= 2) tall++;
            t.check(after.seed !== state.seed, "coin flips advance the seed");
          }
          t.check(h >= 1 && h <= 4, "height within 1..4");
          t.check(after.items.filter((i) => i.key !== x).every((i) => state.items.some((j) => j.key === i.key && j.h === i.h)), "add leaves other heights alone");
        }
        model.add(x);
      }
      if (op === "get") {
        const r = refGet(state.items, x);
        const steps = `${r.right} right, ${r.down} down`;
        t.check(out.result === (r.level >= 0 ? `found on level ${r.level} (${steps})` : `not found (${steps})`), `get ${x}: ${out.result} vs level ${r.level} (${steps})`);
        if (r.level >= 0) t.check(r.level === state.items.find((i) => i.key === x)!.h - 1, "get finds x on its top level");
      }
      if (op === "remove") {
        const had = state.items.find((i) => i.key === x);
        t.check(out.result === (had ? `removed from ${had.h} level${had.h === 1 ? "" : "s"}` : "not found"), `remove ${x}: ${out.result}`);
        model.delete(x);
      }
      t.equal(after.items.map((i) => i.key), [...model].sort((a, b) => a - b), `after ${op} ${x} the keys match the model`);
      for (const f of out.frames) if (f.grid) checkGrid(t, f.grid, `${op} ${x}`);
      const lanes = checkGrid(t, out.frames[out.frames.length - 1].grid!, `${op} ${x} (last frame)`);
      t.equal(lanes[0], [...model].sort((a, b) => a - b), "the last frame's level 0 holds every key");
      state = after;
    }
  }
  t.check(flipped > 200 && tall / flipped > 0.35 && tall / flipped < 0.65, `about half the coin-flip heights reach level 1 (${tall}/${flipped})`);
  // fixed cases
  const s = t.init("") as S;
  const a = t.run(s, "add", { x: 30, levels: 3 });
  const b = t.run(a.state, "add", { x: 10, levels: 1 });
  const c = t.run(b.state, "add", { x: 20, levels: 2 });
  t.equal((c.state as S).items, [{ key: 10, h: 1 }, { key: 20, h: 2 }, { key: 30, h: 3 }], "fixed levels build the expected list");
  t.check(t.run(c.state, "get", { x: 10 }).result === "found on level 0 (0 right, 2 down)", `get 10 (${t.run(c.state, "get", { x: 10 }).result})`);
  t.check(t.run(c.state, "get", { x: 30 }).result === "found on level 2 (0 right, 0 down)", "get 30 on the top lane");
  t.check(t.run(c.state, "get", { x: 25 }).result === "not found (1 right, 2 down)", `get 25 (${t.run(c.state, "get", { x: 25 }).result})`);
  const r = t.run(c.state, "remove", { x: 30 });
  t.check(r.result === "removed from 3 levels" && r.frames[r.frames.length - 1].grid!.length === 2, "removing the only tall key lowers the list");
  t.equal(t.init("5, 9"), t.init("5, 9"), "init is deterministic");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("search-path", d, 40)) {
      const { items, x } = q.data as { items: [number, number][]; x: number };
      const its = items.map(([key, h]) => ({ key, h }));
      t.equal(q.answer, steppedOnto(its, x).map(String), `search-path ${JSON.stringify(items)} get ${x}`);
    }
    for (const q of t.questions("drops", d, 40)) {
      const { items, x } = q.data as { items: [number, number][]; x: number };
      t.equal(q.answer, refGet(items.map(([key, h]) => ({ key, h })), x).down, `drops ${JSON.stringify(items)} get ${x}`);
    }
    for (const q of t.questions("level-after", d, 40)) {
      const { items, x, h, level } = q.data as { items: [number, number][]; x: number; h: number; level: number };
      const keys = [...items, [x, h]].filter(([, hh]) => hh > level).map(([k]) => k).sort((p, q2) => p - q2);
      t.equal(q.answer, [keys.join(" ")], `level-after ${JSON.stringify(items)} + ${x}:${h}, level ${level}`);
    }
  }
}
