import type { TreeNode } from "../../../../learn/widgets/iv/model.ts";
import { stringInput } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizInput, type VizQuestion } from "../../types.ts";

/**
 * Trie (prefix tree) of lowercase words. Each node stands for a prefix, each edge adds one letter, and a node that
 * ends a stored word carries an "end" badge. The trie for a set of words is unique, so the state is just the sorted
 * word list and the tree is derived from it: node ids are "t-" + prefix (the root is "t-"), so they stay stable.
 *
 * Search follows one edge per letter and needs an end mark at the last node ("ca" can be a prefix of "car" without
 * being stored). Delete removes the end mark, then prunes nodes upwards while they end no word and have no children.
 */

export interface TrieState {
  /** Stored words, sorted, no repeats. */
  words: string[];
}

const MAX_WORD = 8;
const MAX_WORDS = 10;
/** Most nodes (not counting the root), so the tree still fits a phone. */
const MAX_NODES = 40;

const LETTERS = /^[a-z]+$/;

/** Every non-empty prefix of the words: the trie's nodes other than the root. */
function prefixes(words: string[]): Set<string> {
  const out = new Set<string>();
  for (const w of words) for (let i = 1; i <= w.length; i++) out.add(w.slice(0, i));
  return out;
}

const idOf = (prefix: string) => `t-${prefix}`;

/** Children of `prefix`, alphabetical. */
function children(nodes: Set<string>, prefix: string): string[] {
  return [...nodes].filter((p) => p.length === prefix.length + 1 && p.startsWith(prefix)).sort();
}

function treeNodes(words: string[], extra: string[] = []): TreeNode[] {
  const nodes = prefixes(words);
  for (const p of extra) nodes.add(p);
  const out: TreeNode[] = [{ id: idOf(""), label: "·" }];
  const walk = (p: string) => {
    for (const c of children(nodes, p)) {
      out.push({ id: idOf(c), label: c[c.length - 1], parent: idOf(p) });
      walk(c);
    }
  };
  walk("");
  return out;
}

type Marks = { done?: string[]; compare?: string[]; found?: string[]; removed?: string[]; swap?: string[]; pivot?: string[]; sorted?: string[] };

/** A frame of the trie for `words` (plus nodes `extra` that exist but end no word yet), with the word as an array. */
function trieFrame(words: string[], note: string, marks: Marks = {}, opts: { line?: number; word?: string; i?: number; extra?: string[]; ends?: string[] } = {}): VizFrame {
  const { done, ...roles } = marks;
  const nodes = treeNodes(words, opts.extra);
  const ids = new Set(nodes.map((n) => n.id));
  const keep = (l?: string[]) => l?.map(idOf).filter((id) => ids.has(id));
  const ends = opts.ends ?? words;
  const frame: VizFrame = {
    tree: {
      nodes,
      done: keep(done),
      roles: Object.fromEntries(Object.entries(roles).map(([k, v]) => [k, keep(v)])),
      badges: Object.fromEntries(ends.filter((w) => ids.has(idOf(w))).map((w) => [idOf(w), "end"])),
    },
    note,
  };
  if (opts.word !== undefined) {
    frame.array = opts.word.split("");
    frame.pointers = opts.i !== undefined ? { i: opts.i } : {};
  }
  if (opts.line !== undefined) frame.line = opts.line;
  return frame;
}

/** Path prefixes from the root down to (not including) `prefix`. */
const above = (prefix: string) => Array.from({ length: prefix.length }, (_, k) => prefix.slice(0, k));

function cleanWord(raw: string): { ok: true; w: string } | { ok: false; error: string } {
  const w = raw.trim().toLowerCase();
  if (!w) return { ok: false, error: "Type a word first." };
  if (!LETTERS.test(w)) return { ok: false, error: "Use the letters a to z only." };
  if (w.length > MAX_WORD) return { ok: false, error: `Use words of at most ${MAX_WORD} letters.` };
  return { ok: true, w };
}

const sortedUnique = (ws: string[]) => [...new Set(ws)].sort();

/** The walk down for `w`: frames per letter. Returns how far it got (the longest prefix of w in the trie). */
function walkFrames(words: string[], w: string, frames: VizFrame[], L: { follow: number; missing: number }, missingNote: (prefix: string, c: string) => string) {
  const nodes = prefixes(words);
  let prefix = "";
  for (let i = 0; i < w.length; i++) {
    const c = w[i];
    const next = prefix + c;
    if (!nodes.has(next)) {
      frames.push(trieFrame(words, missingNote(prefix, c), { done: above(prefix), compare: [prefix] }, { line: L.missing, word: w, i }));
      return { prefix, complete: false };
    }
    frames.push(trieFrame(words, `${prefix ? `“${prefix}”` : "The root"} has a child ${c}: follow it.`, { done: above(next), compare: [next] }, { line: L.follow, word: w, i }));
    prefix = next;
  }
  return { prefix, complete: true };
}

const CODE = {
  insert: ["node = root", "for each letter c of the word:", "  if node has no child c: create it", "  node = node.child[c]", "mark node as the end of a word"],
  search: ["node = root", "for each letter c of the word:", "  if node has no child c: return not found", "  node = node.child[c]", "found if node ends a word, else only a prefix"],
  "starts-with": ["node = root", "for each letter c of the prefix:", "  if node has no child c: return no", "  node = node.child[c]", "return yes: every word below node has the prefix"],
  delete: [
    "find the word's node as in search",
    "if it is missing or ends no word: stop",
    "unmark the end of the word",
    "while node is not the root:",
    "  if node has children or ends a word: stop",
    "  remove node from its parent; node = parent",
  ],
};

const BANK = ["car", "cart", "care", "cat", "cab", "do", "dog", "dot", "door", "tea", "ten", "team", "to", "toy", "an", "ant", "and", "app", "apple", "ape", "bat", "bad", "ban", "band"];

const view = (s: TrieState): VizFrame => {
  const n = prefixes(s.words).size;
  return trieFrame(s.words, s.words.length ? `${s.words.length} word${s.words.length === 1 ? "" : "s"} in ${n} node${n === 1 ? "" : "s"} below the root. Words that share a prefix share its nodes.` : "The trie is empty: just the root. Insert a word to start.");
};

/** The input: words separated by spaces or commas. Parsing reuses stringInput's checks; random picks real words. */
function wordsInput(): VizInput<string> {
  const base = stringInput({ label: "Words", minLen: 0, maxLen: 80, alphabet: "abcdefghijklmnopqrstuvwxyz ,", default: "car, cart, cat, do, dog, dot" });
  return {
    ...base,
    label: "Words",
    help: `Up to ${MAX_WORDS} words of lowercase letters (at most ${MAX_WORD} each), separated by commas or spaces.`,
    placeholder: "e.g. car, cart, cat",
    presets: [
      { label: "Shared prefixes", text: "car, cart, cat, do, dog, dot" },
      { label: "A word inside a word", text: "an, ant, and, app, apple" },
      { label: "No sharing", text: "dog, cat, tea" },
      { label: "One word", text: "team" },
      { label: "Empty trie", text: "" },
    ],
    random(rng: Rng) {
      const start = rng.int(0, BANK.length - 1);
      const n = rng.int(3, 6);
      const picks = rng.chance(0.6) ? Array.from({ length: n }, (_, k) => BANK[(start + k) % BANK.length]) : rng.shuffle(BANK).slice(0, n);
      return rng.shuffle(picks).join(", ");
    },
    parse(text: string) {
      if (/[^a-z,\s]/.test(text)) return { ok: false, error: "Use lowercase letters a to z, with words separated by commas or spaces." };
      const r = base.parse(text);
      if (!r.ok) return text.trim() === "" ? { ok: true, value: "" } : r;
      const words = r.value.split(/[\s,]+/).filter(Boolean);
      if (words.length > MAX_WORDS) return { ok: false, error: `Use at most ${MAX_WORDS} words (you have ${words.length}).` };
      const long = words.find((w) => w.length > MAX_WORD);
      if (long) return { ok: false, error: `“${long}” is too long: use at most ${MAX_WORD} letters per word.` };
      if (prefixes(words).size > MAX_NODES) return { ok: false, error: `These words need more than ${MAX_NODES} nodes. Use fewer or shorter words.` };
      return { ok: true, value: r.value };
    },
  };
}

// ── plain answers (no frames), used by practice ──

const newNodes = (words: string[], w: string) => {
  const have = prefixes(words);
  return [...prefixes([w])].filter((p) => !have.has(p)).length;
};
const removedBy = (words: string[], w: string) => prefixes(words).size - prefixes(words.filter((x) => x !== w)).size;

/** A practice word list: a few bank words from one stretch of the bank (so they share prefixes). */
function practiceWords(rng: Rng, n: number): string[] {
  const start = rng.int(0, BANK.length - 1);
  return sortedUnique(Array.from({ length: n }, (_, k) => BANK[(start + k * rng.int(1, 2)) % BANK.length]));
}

const SEARCH_OPTIONS = ["Found: it is a stored word", "Only a prefix of stored words", "Not in the trie"];

export default defineSim<TrieState, string>({
  slug: "trie",
  title: "Trie (prefix tree)",
  category: "trees",
  summary: "Insert, search and delete words letter by letter, and test prefixes, in a prefix tree.",
  intro:
    "A trie stores words along paths: each edge is one letter, so a node stands for the prefix spelled from the root, and words with a common start share those nodes. An **end** badge marks a node where a stored word stops.\n\nSearch and insert follow one edge per letter, so they cost O(length of the word) however many words are stored. \"ca\" can be on a path without being a word: only the end mark says it is. Delete removes the mark, then prunes nodes that no longer lead anywhere.",
  kind: "structure",
  keywords: ["trie", "prefix tree", "autocomplete", "starts with", "dictionary", "strings"],
  complexity: [
    { label: "Insert, search, delete", value: "O(L)", note: "L is the word's length: one edge per letter." },
    { label: "Starts-with", value: "O(L)", note: "Listing the k matching words adds their total length." },
    { label: "Space", value: "O(total letters)", note: "Shared prefixes are stored once." },
  ],
  input: wordsInput(),
  init: (text) => ({ words: sortedUnique(text.split(/[\s,]+/).filter(Boolean)) }),
  view,
  snapshot: (s) => s.words,
  ops: [
    {
      id: "insert",
      label: "Insert",
      params: [{ id: "word", label: "Word", kind: "text", maxLength: MAX_WORD, default: (s) => BANK.find((w) => !s.words.includes(w) && prefixes([...s.words, w]).size <= MAX_NODES) ?? "car" }],
      run(s, p) {
        const c = cleanWord(String(p.word));
        if (!c.ok) return { frames: [], state: s, error: c.error };
        const w = c.w;
        const after = sortedUnique([...s.words, w]);
        if (!s.words.includes(w) && (prefixes(after).size > MAX_NODES || after.length > MAX_WORDS)) return { frames: [], state: s, error: `The trie is full (${MAX_WORDS} words or ${MAX_NODES} nodes). Delete a word first.` };
        const frames: VizFrame[] = [trieFrame(s.words, `Insert “${w}”: start at the root and follow or create one node per letter.`, { compare: [""] }, { line: 1, word: w })];
        const have = prefixes(s.words);
        let created = 0;
        const made: string[] = [];
        for (let i = 0; i < w.length; i++) {
          const next = w.slice(0, i + 1);
          const prev = w.slice(0, i);
          if (have.has(next)) {
            frames.push(trieFrame(s.words, `${prev ? `“${prev}”` : "The root"} already has a child ${w[i]}: follow it, sharing the nodes of words that start the same way.`, { done: above(next), compare: [next] }, { line: 4, word: w, i, extra: made }));
          } else {
            made.push(next);
            created++;
            frames.push(trieFrame(s.words, `${prev ? `“${prev}”` : "The root"} has no child ${w[i]}: create it.`, { done: above(next), swap: [next] }, { line: 3, word: w, i, extra: made, ends: s.words }));
          }
        }
        if (s.words.includes(w)) {
          frames.push(trieFrame(s.words, `“${w}” already ends here, so it is stored already. Nothing changes.`, { done: above(w), found: [w] }, { line: 5, word: w }));
          return { frames, state: s, result: "already there" };
        }
        frames.push(trieFrame(after, `Mark “${w}” as the end of a word. ${created ? `${created} new node${created === 1 ? "" : "s"}` : "No new nodes: it was a prefix already"}.`, { done: above(w), swap: [w] }, { line: 5, word: w }));
        return { frames, state: { words: after }, result: `inserted (${created} new node${created === 1 ? "" : "s"})` };
      },
    },
    {
      id: "search",
      label: "Search",
      params: [{ id: "word", label: "Word", kind: "text", maxLength: MAX_WORD, default: (s) => s.words[0] ?? "car" }],
      run(s, p) {
        const c = cleanWord(String(p.word));
        if (!c.ok) return { frames: [], state: s, error: c.error };
        const w = c.w;
        const frames: VizFrame[] = [trieFrame(s.words, `Search for “${w}”: follow one edge per letter from the root.`, { compare: [""] }, { line: 1, word: w })];
        const r = walkFrames(s.words, w, frames, { follow: 4, missing: 3 }, (prefix, ch) => `${prefix ? `“${prefix}”` : "The root"} has no child ${ch}, so no stored word starts with “${prefix + ch}”. Not found.`);
        if (!r.complete) return { frames, state: s, result: "not found" };
        const stored = s.words.includes(w);
        frames.push(trieFrame(s.words, stored ? `The path exists and its last node has an end mark: “${w}” is stored.` : `The path exists, but its last node has no end mark: “${w}” is only a prefix of ${s.words.filter((x) => x.startsWith(w)).join(", ")}.`, { done: above(w), [stored ? "found" : "pivot"]: [w] }, { line: 5, word: w }));
        return { frames, state: s, result: stored ? "found" : "prefix only" };
      },
    },
    {
      id: "starts-with",
      label: "Starts with",
      params: [{ id: "word", label: "Prefix", kind: "text", maxLength: MAX_WORD, default: (s) => (s.words[0] ?? "car").slice(0, 2) }],
      run(s, p) {
        const c = cleanWord(String(p.word));
        if (!c.ok) return { frames: [], state: s, error: c.error };
        const w = c.w;
        const frames: VizFrame[] = [trieFrame(s.words, `Does any word start with “${w}”? Follow its letters from the root.`, { compare: [""] }, { line: 1, word: w })];
        const r = walkFrames(s.words, w, frames, { follow: 4, missing: 3 }, (prefix, ch) => `${prefix ? `“${prefix}”` : "The root"} has no child ${ch}: no word starts with “${w}”.`);
        if (!r.complete) return { frames, state: s, result: "no" };
        const matches = s.words.filter((x) => x.startsWith(w));
        const below = [...prefixes(matches)].filter((x) => x.length > w.length && x.startsWith(w));
        frames.push(trieFrame(s.words, `Yes: every word below this node starts with “${w}”: ${matches.join(", ")} (${matches.length}).`, { done: above(w), found: [w], sorted: below }, { line: 5, word: w }));
        return { frames, state: s, result: `yes (${matches.length} word${matches.length === 1 ? "" : "s"})` };
      },
    },
    {
      id: "delete",
      label: "Delete",
      params: [{ id: "word", label: "Word", kind: "text", maxLength: MAX_WORD, default: (s) => s.words[0] ?? "car" }],
      enabled: (s) => s.words.length > 0,
      run(s, p) {
        const c = cleanWord(String(p.word));
        if (!c.ok) return { frames: [], state: s, error: c.error };
        const w = c.w;
        const frames: VizFrame[] = [trieFrame(s.words, `Delete “${w}”: first find its node, as in search.`, { compare: [""] }, { line: 1, word: w })];
        const r = walkFrames(s.words, w, frames, { follow: 1, missing: 2 }, (prefix, ch) => `${prefix ? `“${prefix}”` : "The root"} has no child ${ch}, so “${w}” is not stored. Nothing to delete.`);
        if (!r.complete) return { frames, state: s, result: "not found" };
        if (!s.words.includes(w)) {
          frames.push(trieFrame(s.words, `“${w}” has no end mark: it is only a prefix, not a stored word. Nothing to delete.`, { done: above(w), pivot: [w] }, { line: 2, word: w }));
          return { frames, state: s, result: "not found (prefix only)" };
        }
        const words = s.words.filter((x) => x !== w);
        // the node itself and every prefix stay drawn (as `extra`) until they are pruned
        let kept = w.length;
        frames.push(trieFrame(words, `Remove the end mark from “${w}”.`, { done: above(w), pivot: [w] }, { line: 3, word: w, extra: [...prefixes([w])] }));
        let removed = 0;
        while (kept > 0) {
          const node = w.slice(0, kept);
          const liveKids = children(prefixes(words), node);
          const extra = [...prefixes([w.slice(0, kept)])];
          if (liveKids.length || words.includes(node)) {
            frames.push(trieFrame(words, words.includes(node) ? `“${node}” ends another word, so it stays. Stop.` : `“${node}” still has ${liveKids.length === 1 ? "a child" : "children"} (${liveKids.map((k) => k[k.length - 1]).join(", ")}), so it stays. Stop.`, { done: above(node), sorted: [node] }, { line: 5, word: w, extra }));
            break;
          }
          frames.push(trieFrame(words, `“${node}” ends no word and has no children: remove it.`, { done: above(node), removed: [node] }, { line: 6, word: w, i: kept - 1, extra }));
          kept--;
          removed++;
        }
        if (kept === 0) frames.push(trieFrame(words, `Back at the root: every node of “${w}” was removed (${removed}).`, { compare: [""] }, { line: 4, word: w }));
        else frames.push(trieFrame(words, `Deleted “${w}”: ${removed} node${removed === 1 ? "" : "s"} removed.`, { done: above(w.slice(0, kept)) }, { word: w }));
        return { frames, state: { words }, result: `deleted (${removed} node${removed === 1 ? "" : "s"} removed)` };
      },
    },
  ],
  code: CODE,
  practice: [
    {
      id: "new-nodes",
      label: "New nodes on insert",
      generate(rng, difficulty): VizQuestion {
        const words = practiceWords(rng, difficulty === 1 ? 3 : difficulty === 2 ? 4 : 6);
        const others = BANK.filter((w) => !words.includes(w));
        // on hard, sometimes a word that is already a path (0 new nodes, just an end mark)
        const inner = [...prefixes(words)].filter((p) => !words.includes(p) && p.length >= 2);
        const w = difficulty === 3 && inner.length && rng.chance(0.35) ? rng.pick(inner) : rng.pick(others);
        const k = newNodes(words, w);
        const shared = [...prefixes([w])].filter((p) => prefixes(words).has(p)).sort((a, b) => b.length - a.length)[0] ?? "";
        return {
          kind: "number",
          prompt: `You insert **${w}** into this trie. How many new nodes does it create?`,
          answer: k,
          explanation: shared ? `The path for “${shared}” already exists, so ${w.length} letters minus ${shared.length} shared: ${k} new node${k === 1 ? "" : "s"}${k === 0 ? "; only the end mark is added" : ""}.` : `No prefix of “${w}” is in the trie yet, so every letter needs a node: ${k}.`,
          frame: view({ words }),
          data: { words, w },
        };
      },
    },
    {
      id: "search-result",
      label: "What search finds",
      generate(rng, difficulty): VizQuestion {
        const words = practiceWords(rng, difficulty === 1 ? 3 : difficulty === 2 ? 5 : 6);
        const inner = [...prefixes(words)].filter((p) => !words.includes(p));
        const missing = BANK.filter((w) => !prefixes(words).has(w));
        const want = rng.int(0, 2);
        const w = want === 0 || (want === 1 && !inner.length) ? rng.pick(words) : want === 1 ? rng.pick(inner) : missing.length ? rng.pick(missing) : "zq";
        const answer = words.includes(w) ? 0 : prefixes(words).has(w) ? 1 : 2;
        const why = [
          `Every letter of “${w}” has an edge, and its last node has an end mark, so it is a stored word.`,
          `Every letter of “${w}” has an edge, but its last node has no end mark: it is only the start of ${words.filter((x) => x.startsWith(w)).join(", ")}.`,
          `The path breaks before “${w}” is spelled out, so no stored word starts with it.`,
        ][answer];
        return {
          kind: "choice",
          prompt: `What does search(**${w}**) find in this trie?`,
          options: SEARCH_OPTIONS,
          answer,
          explanation: why,
          frame: view({ words }),
          data: { words, w },
        };
      },
    },
    {
      id: "delete-removes",
      label: "Nodes removed by delete",
      generate(rng, difficulty): VizQuestion {
        const words = practiceWords(rng, difficulty === 1 ? 3 : difficulty === 2 ? 5 : 6);
        const w = rng.pick(words);
        const k = removedBy(words, w);
        return {
          kind: "number",
          prompt: `You delete **${w}** from this trie. How many nodes are removed?`,
          answer: k,
          explanation: `Unmark “${w}”, then walk up removing nodes that end no word and have no children. ${k === 0 ? `Its last node still has children or ends another word, so nothing is removed.` : `${k} node${k === 1 ? "" : "s"} no longer lead to any word and go.`}`,
          frame: view({ words }),
          data: { words, w },
        };
      },
    },
  ],
});
