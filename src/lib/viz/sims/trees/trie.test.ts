import type { VizTestKit } from "../../testkit.ts";

/**
 * Trie: after random op sequences the stored words equal a Set model, the last frame draws exactly one node per
 * prefix (under the right parent, labelled with its last letter) with "end" badges exactly on the stored words, and
 * search, starts-with, insert and delete report what an independent node-based trie written here reports.
 */

type S = { words: string[] };

/** Independent trie with real child maps. */
type T = { kids: Map<string, T>; end: boolean };
const make = (): T => ({ kids: new Map(), end: false });
function add(root: T, w: string): number {
  let n = root;
  let made = 0;
  for (const c of w) {
    if (!n.kids.has(c)) {
      n.kids.set(c, make());
      made++;
    }
    n = n.kids.get(c)!;
  }
  n.end = true;
  return made;
}
function walk(root: T, w: string): T | null {
  let n: T | undefined = root;
  for (const c of w) {
    n = n.kids.get(c);
    if (!n) return null;
  }
  return n;
}
/** Remove w (if stored) and prune; returns the number of nodes removed, or -1 if w was not stored. */
function remove(root: T, w: string): number {
  const path: T[] = [root];
  for (const c of w) {
    const nx = path[path.length - 1].kids.get(c);
    if (!nx) return -1;
    path.push(nx);
  }
  const last = path[path.length - 1];
  if (!last.end) return -1;
  last.end = false;
  let removed = 0;
  for (let i = w.length; i > 0; i--) {
    const n = path[i];
    if (n.end || n.kids.size) break;
    path[i - 1].kids.delete(w[i - 1]);
    removed++;
  }
  return removed;
}
const count = (n: T): number => [...n.kids.values()].reduce((a, k) => a + 1 + count(k), 0);
const wordsOf = (n: T, p = ""): string[] => [...(n.end ? [p] : []), ...[...n.kids.entries()].flatMap(([c, k]) => wordsOf(k, p + c))];
const build = (ws: string[]) => {
  const r = make();
  for (const w of ws) add(r, w);
  return r;
};
const prefixList = (n: T, p = ""): string[] => [...n.kids.entries()].flatMap(([c, k]) => [p + c, ...prefixList(k, p + c)]);

export default function test(t: VizTestKit) {
  const letters = "abc";
  for (const seed of t.seeds(150)) {
    const rng = t.rng(seed);
    const text = t.sim.input.random(rng);
    let state = t.init(text) as S;
    const ref = build(text.split(/[\s,]+/).filter(Boolean));
    t.equal(state.words, wordsOf(ref).sort(), `init of ${text}`);
    for (let step = 0; step < 30; step++) {
      const op = rng.pick(["insert", "insert", "search", "starts-with", "delete"]);
      const fresh = Array.from({ length: rng.int(1, 4) }, () => rng.pick(letters.split(""))).join("");
      // deletes and searches often target stored words (or their prefixes), so pruning is exercised
      const w = op !== "insert" && state.words.length && rng.chance(0.6) ? rng.pick(state.words).slice(0, rng.chance(0.7) ? undefined : 2) : fresh;
      if (op === "delete" && !state.words.length) continue;
      const out = t.run(state, op, { word: w }, true);
      if (out.error) {
        t.check(op === "insert" && /full/.test(out.error), `only a full trie refuses (${op} ${w}: ${out.error})`);
        t.check(count(build([...state.words, w])) > 40 || new Set([...state.words, w]).size > 10, "the refusal is real");
        continue;
      }
      const node = walk(ref, w);
      if (op === "insert") {
        const had = node?.end === true;
        const made = add(ref, w);
        t.check(out.result === (had ? "already there" : `inserted (${made} new node${made === 1 ? "" : "s"})`), `insert ${w}: ${out.result} vs ${made}`);
      }
      if (op === "search") t.check(out.result === (!node ? "not found" : node.end ? "found" : "prefix only"), `search ${w}: ${out.result}`);
      if (op === "starts-with") {
        const n = node ? wordsOf(node).length : 0;
        t.check(out.result === (node ? `yes (${n} word${n === 1 ? "" : "s"})` : "no"), `starts-with ${w}: ${out.result}`);
      }
      if (op === "delete") {
        const r = remove(ref, w);
        t.check(out.result === (r < 0 ? (node ? "not found (prefix only)" : "not found") : `deleted (${r} node${r === 1 ? "" : "s"} removed)`), `delete ${w}: ${out.result} vs ${r}`);
      }
      const after = out.state as S;
      t.equal(after.words, wordsOf(ref).sort(), `after ${op} ${w} the words match the reference`);
      // the last frame draws the trie exactly
      const last = out.frames[out.frames.length - 1].tree!;
      const nodes = last.nodes!;
      const want = prefixList(ref).sort();
      t.equal(nodes.filter((n) => n.parent).map((n) => n.id.slice(2)).sort(), want, `after ${op} ${w} one node per prefix`);
      t.check(nodes.every((n) => !n.parent || (n.parent === `t-${n.id.slice(2, -1)}` && n.label === n.id.slice(-1))), "each node hangs under its prefix and shows its last letter");
      t.equal(Object.keys(last.badges ?? {}).map((id) => id.slice(2)).sort(), wordsOf(ref).sort(), `after ${op} ${w} end badges sit exactly on the words`);
      // every frame: a tree with one root
      for (const f of out.frames) t.check(f.tree!.nodes!.filter((n) => !n.parent).length === 1, "one root per frame");
      state = after;
    }
  }
  // fixed cases
  const s = t.init("car, cart, cat");
  t.check(t.run(s, "search", { word: "ca" }).result === "prefix only", "a path without an end mark is only a prefix");
  t.check(t.run(s, "starts-with", { word: "ca" }).result === "yes (3 words)", "prefix count");
  t.check(t.run(s, "delete", { word: "cart" }).result === "deleted (1 node removed)", "pruning stops at car's end mark");
  t.check(t.run(s, "delete", { word: "car" }).result === "deleted (0 nodes removed)", "car's node has a child");
  t.check(t.run(s, "insert", { word: "ca" }).result === "inserted (0 new nodes)", "a prefix only needs an end mark");
  t.check(t.run(s, "insert", { word: "Car1" }, true).error !== undefined, "non-letters are refused");
  t.check(t.run(t.init("team"), "delete", { word: "team" }).result === "deleted (4 nodes removed)", "deleting the only word empties the trie");
  t.check(!t.sim.input.parse("abcdefghi").ok && !t.sim.input.parse("Cat").ok && t.sim.input.parse("").ok, "input limits");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("new-nodes", d, 40)) {
      const { words, w } = q.data as { words: string[]; w: string };
      t.equal(q.answer, add(build(words), w), `new-nodes ${words} + ${w}`);
    }
    for (const q of t.questions("search-result", d, 40)) {
      const { words, w } = q.data as { words: string[]; w: string };
      const n = walk(build(words), w);
      t.equal(q.answer, !n ? 2 : n.end ? 0 : 1, `search-result ${words} ? ${w}`);
    }
    for (const q of t.questions("delete-removes", d, 40)) {
      const { words, w } = q.data as { words: string[]; w: string };
      t.check(words.includes(w), "delete-removes deletes a stored word");
      t.equal(q.answer, remove(build(words), w), `delete-removes ${words} - ${w}`);
    }
  }
}
