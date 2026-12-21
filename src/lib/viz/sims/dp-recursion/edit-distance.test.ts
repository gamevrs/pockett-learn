import type { VizFrame } from "../../types.ts";
import type { VizTestKit } from "../../testkit.ts";

/**
 * Edit distance: the distance equals a breadth-first search over single edits (small words) and a separate recursion,
 * every filled cell is right, only the cell being worked out changes, the edit script turns a into b with exactly
 * `distance` non-keep edits, and every practice answer is recomputed here.
 */

/** Distance by plain recursion with a cache (all three edits tried every time, even on a match). */
function rec(a: string, b: string): (i: number, j: number) => number {
  const memo = new Map<number, number>();
  const f = (i: number, j: number): number => {
    if (i <= 0) return Math.max(0, j);
    if (j <= 0) return i;
    const k = i * 100 + j;
    if (memo.has(k)) return memo.get(k)!;
    const v = Math.min(f(i - 1, j) + 1, f(i, j - 1) + 1, f(i - 1, j - 1) + (a[i - 1] === b[j - 1] ? 0 : 1));
    memo.set(k, v);
    return v;
  };
  return f;
}

/** Brute force: breadth-first search from a over every single edit using b's letters, until b turns up. */
function bfs(a: string, b: string): number {
  const letters = [...new Set((a + b).split(""))];
  const maxLen = Math.max(a.length, b.length);
  const seen = new Set([a]);
  let frontier = [a];
  for (let d = 0; ; d++) {
    if (frontier.includes(b)) return d;
    const next: string[] = [];
    for (const w of frontier) {
      const cands: string[] = [];
      for (let k = 0; k < w.length; k++) cands.push(w.slice(0, k) + w.slice(k + 1));
      for (let k = 0; k <= w.length; k++) if (w.length < maxLen) for (const ch of letters) cands.push(w.slice(0, k) + ch + w.slice(k));
      for (let k = 0; k < w.length; k++) for (const ch of letters) cands.push(w.slice(0, k) + ch + w.slice(k + 1));
      for (const c of cands) if (!seen.has(c)) {
        seen.add(c);
        next.push(c);
      }
    }
    frontier = next;
  }
}

/** Apply an edit script (as the sim writes it) to a, left to right. */
function apply(a: string, script: string[]): { out: string; cost: number; ok: boolean } {
  let k = 0;
  let out = "";
  let cost = 0;
  let ok = true;
  for (const e of script) {
    if (e.startsWith("+")) {
      out += e.slice(1);
      cost++;
    } else if (e.startsWith("−")) {
      ok &&= a[k] === e.slice(1);
      k++;
      cost++;
    } else if (e.includes("→")) {
      const [from, to] = e.split("→");
      ok &&= a[k] === from && from !== to;
      out += to;
      k++;
      cost++;
    } else {
      ok &&= a[k] === e;
      out += e;
      k++;
    }
  }
  return { out, cost, ok: ok && k === a.length };
}

const diffCells = (g1: (number | string)[][], g2: (number | string)[][]) => {
  const out: string[] = [];
  g2.forEach((row, r) => row.forEach((v, c) => g1[r]?.[c] !== v && out.push(`${r},${c}`)));
  return out;
};

export default function test(t: VizTestKit) {
  const texts = [t.sim.input.default, ...t.sim.input.presets.map((p) => p.text), ...t.seeds(150).map((s) => t.sim.input.random(t.rng(s)))];
  for (const [n, text] of texts.entries()) {
    const state = t.init(text) as { a: string; b: string };
    const { a, b } = state;
    const out = t.run(state, "edit");
    const f = rec(a, b);
    const want = f(a.length, b.length);
    const m = /^distance (\d+): (.*)$/.exec(out.result ?? "");
    t.check(m !== null, `result line for ${text}: ${out.result}`);
    if (m) t.equal(Number(m[1]), want, `distance ${a} → ${b}`);
    if (n < 40 && a.length + b.length <= 9) t.equal(want, bfs(a, b), `recursion agrees with brute-force search for ${a} → ${b}`);
    // the script turns a into b, and costs the distance
    const last = out.frames[out.frames.length - 1];
    const script = ((last.array ?? []) as string[]).map(String);
    const applied = apply(a, script);
    t.check(applied.ok && applied.out === b && applied.cost === want, `script ${script.join(" ")} turns ${a} into ${b} with ${want} edits (got ${applied.out}, ${applied.cost})`);
    if (m) t.equal(m[2] === "nothing to do" ? [] : m[2].split(" "), script, "result line lists the script");
    // the fill
    const fills = out.frames.filter((fr) => fr.line === 5 || fr.line === 7);
    t.equal(fills.length, a.length * b.length, `one fill frame per cell for ${text}`);
    t.equal(out.frames[0].grid!.slice(1).map((r) => r[1]), Array.from({ length: a.length + 1 }, (_, i) => i), "column 0 counts deletes");
    t.equal(out.frames[0].grid![1].slice(1), Array.from({ length: b.length + 1 }, (_, j) => j), "row 0 counts inserts");
    let prev = out.frames[0].grid!;
    for (const fr of fills) {
      const g = fr.grid!;
      const changed = diffCells(prev, g);
      const active = (fr.cells ?? []).filter((c) => c.tone === "active" && c.r > 0 && c.c > 0);
      t.check(changed.length === 1 && active.length === 1 && changed[0] === `${active[0].r},${active[0].c}`, `only the active cell changes (${text})`);
      if (active.length === 1) t.equal(g[active[0].r][active[0].c], f(active[0].r - 1, active[0].c - 1), `D[${active[0].r - 1}][${active[0].c - 1}] for ${a} → ${b}`);
      prev = g;
    }
    // the walk back grows the script one edit at a time, at the front
    const walk = out.frames.filter((fr) => fr.line === 9 || fr.line === 10);
    t.equal(walk.length, script.length, "one walk-back frame per edit");
    walk.forEach((fr, k) => t.equal(((fr.array ?? []) as string[]).map(String), script.slice(script.length - k - 1), `walk-back frame ${k + 1} shows the end of the script`));
  }
  t.equal(t.run(t.init("kitten, sitting"), "edit").result, "distance 3: k→s i t t e→i n +g", "kitten → sitting");
  t.equal(t.run(t.init("-, -"), "edit").result, "distance 0: nothing to do", "two empty words");
  t.equal(t.run(t.init("-, code"), "edit").result, "distance 4: +c +o +d +e", "from nothing");
  t.equal(t.run(t.init("level, level"), "edit").result, "distance 0: l e v e l", "same word");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("distance", d, 40)) {
      const { a, b } = q.data as { a: string; b: string };
      t.equal(q.answer, rec(a, b)(a.length, b.length), `distance question ${a} → ${b}`);
      if (a.length + b.length <= 9) t.equal(q.answer, bfs(a, b), `distance question by search ${a} → ${b}`);
    }
    for (const q of t.questions("cell", d, 40)) {
      const { a, b, i, j } = q.data as { a: string; b: string; i: number; j: number };
      t.equal(q.answer, rec(a, b)(i, j), `cell question ${a} → ${b} at ${i},${j}`);
      t.equal((q.frame as VizFrame).grid![i + 1][j + 1], "?", "the asked cell shows ?");
    }
    for (const q of t.questions("row", d, 40)) {
      const { a, b, i } = q.data as { a: string; b: string; i: number };
      const f = rec(a, b);
      t.equal((q.answer as string[])[0], Array.from({ length: b.length + 1 }, (_, j) => f(i, j)).join(" "), `row question ${a} → ${b} row ${i}`);
    }
  }
}
