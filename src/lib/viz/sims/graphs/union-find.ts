import type { TreeNode } from "../../../../learn/widgets/iv/model.ts";
import { graphInput } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizGraph, type VizQuestion } from "../../types.ts";

/**
 * Union-find (disjoint sets) as a forest: every element points at a parent, and a root points at itself and names its
 * set. find(x) walks up to the root; union(a, b) puts one root under the other, by rank (a bound on the tree's height)
 * or by size, so trees stay shallow. Path compression re-points every node on a find's path straight at the root.
 * The input edges are a list of unions to run in order; ties put b's root under a's root.
 */

type By = "rank" | "size";
export interface UfState {
  ids: string[];
  parent: Record<string, string>;
  rank: Record<string, number>;
  size: Record<string, number>;
  /** The listed unions, in order, and how many have run. */
  edges: [string, string][];
  next: number;
  by: By;
  compress: boolean;
}

const CODE: Record<string, string[]> = {
  find: ["find(x): r = x", "while parent[r] != r: r = parent[r]", "if path compression is on:", "  for each node y on the path from x to r:", "    parent[y] = r", "return r"],
  union: [
    "ra = find(a); rb = find(b)",
    "if ra == rb: stop, a and b are already joined",
    "by rank: the lower rank goes under (a tie: rb)",
    "by size: the smaller set goes under (a tie: rb)",
    "parent[loser] = winner; add loser's size to winner",
    "rank grows by 1 only when two equal ranks meet",
  ],
  connected: ["ra = find(a)", "rb = find(b)", "return ra == rb"],
  "union-edges": ["for each listed edge a-b, in order:", "  ra = find(a); rb = find(b)", "  if ra != rb: union the two roots", "sets = the number of roots left"],
  rules: ["choose link by rank or by size", "choose path compression on or off", "later finds and unions use the new rules"],
};

const copy = (s: UfState): UfState => ({ ...s, parent: { ...s.parent }, rank: { ...s.rank }, size: { ...s.size } });
const roots = (s: UfState) => s.ids.filter((id) => s.parent[id] === id);

export function makeSets(ids: string[], edges: [string, string][] = [], by: By = "rank", compress = true): UfState {
  return {
    ids: ids.slice(),
    parent: Object.fromEntries(ids.map((id) => [id, id])),
    rank: Object.fromEntries(ids.map((id) => [id, 0])),
    size: Object.fromEntries(ids.map((id) => [id, 1])),
    edges: edges.map(([a, b]) => [a, b] as [string, string]),
    next: 0,
    by,
    compress,
  };
}

/** find without frames; compresses `s` in place when s.compress (call it on a copy). */
export function findPlain(s: UfState, x: string): string {
  let r = x;
  while (s.parent[r] !== r) r = s.parent[r];
  if (s.compress) {
    for (let y = x; s.parent[y] !== r && y !== r; ) {
      const up = s.parent[y];
      s.parent[y] = r;
      y = up;
    }
  }
  return r;
}

/** Which root goes under which, by the state's rule (a tie puts rb under ra). */
function pickWinner(s: UfState, ra: string, rb: string): { winner: string; loser: string } {
  const [ka, kb] = s.by === "rank" ? [s.rank[ra], s.rank[rb]] : [s.size[ra], s.size[rb]];
  return ka < kb ? { winner: rb, loser: ra } : { winner: ra, loser: rb };
}

function link(s: UfState, winner: string, loser: string) {
  s.parent[loser] = winner;
  s.size[winner] += s.size[loser];
  // the standard rank rule, written so it also stays a height bound when linking by size
  s.rank[winner] = Math.max(s.rank[winner], s.rank[loser] + 1);
}

/** union without frames, in place on `s` (a copy). Returns false when a and b were already joined. */
export function unionPlain(s: UfState, a: string, b: string): boolean {
  const ra = findPlain(s, a);
  const rb = findPlain(s, b);
  if (ra === rb) return false;
  const { winner, loser } = pickWinner(s, ra, rb);
  link(s, winner, loser);
  return true;
}

// ── frames ──

interface Marks {
  found?: string[];
  swap?: string[];
  compare?: string[];
  pivot?: string[];
  done?: string[];
  edge?: number;
}

const treeNodes = (s: UfState): TreeNode[] => s.ids.map((id) => (s.parent[id] === id ? { id, label: id } : { id, label: id, parent: s.parent[id] }));

function ufFrame(s: UfState, note: string, line: number | undefined, m: Marks = {}): VizFrame {
  const badge = (id: string) => (s.by === "rank" ? `r=${s.rank[id]}` : `s=${s.size[id]}`);
  const col = (id: string) => s.ids.indexOf(id) + 1;
  const cells = [...(m.swap ?? []).map((id) => ({ r: 1, c: col(id), tone: "active" as const })), ...(m.compare ?? []).map((id) => ({ r: 1, c: col(id), tone: "path" as const }))];
  const frame: VizFrame = {
    tree: {
      nodes: treeNodes(s),
      done: m.done ?? [],
      roles: { found: m.found ?? [], swap: m.swap ?? [], compare: m.compare ?? [], pivot: m.pivot ?? [] },
      badges: Object.fromEntries(roots(s).map((id) => [id, badge(id)])),
    },
    grid: [["x", ...s.ids], ["parent", ...s.ids.map((id) => s.parent[id])]],
    cells,
    vars: { sets: roots(s).length, "link by": s.by, compress: s.compress ? "on" : "off" },
    line,
    note,
  };
  if (s.edges.length) {
    frame.array = s.edges.map(([a, b]) => `${a}-${b}`);
    frame.done = Array.from({ length: s.next }, (_, i) => i).filter((i) => i !== m.edge);
    if (m.edge !== undefined) frame.roles = { compare: [m.edge] };
  }
  return frame;
}

/** find(x) on `s` in place, pushing frames: one per step up, the root, then the compression. */
function findFrames(s: UfState, x: string, frames: VizFrame[], line: number, extra: Marks = {}, compressLine = line): string {
  const path = [x];
  if (s.parent[x] === x) {
    frames.push(ufFrame(s, `${x} is its own parent, so it is a root: find(${x}) = ${x}.`, line, { ...extra, found: [x] }));
    return x;
  }
  frames.push(ufFrame(s, `find(${x}): follow parent links up from ${x} until a node points at itself.`, line, { ...extra, compare: [x] }));
  let r = x;
  while (s.parent[r] !== r) {
    const p = s.parent[r];
    path.push(p);
    const atRoot = s.parent[p] === p;
    const marks: Marks = atRoot ? { ...extra, done: path.slice(0, -1), found: [p] } : { ...extra, done: path.slice(0, -1), compare: [p] };
    frames.push(ufFrame(s, atRoot ? `${r}'s parent is ${p}, and ${p} points at itself: ${p} is the root, so find(${x}) = ${p}.` : `${r}'s parent is ${p}: step up.`, line, marks));
    r = p;
  }
  const change = path.slice(0, -2);
  if (s.compress && change.length) {
    for (const y of change) s.parent[y] = r;
    frames.push(ufFrame(s, `Path compression: ${change.join(", ")} now point${change.length === 1 ? "s" : ""} straight at ${r}, so the next find from ${change.length === 1 ? "it" : "them"} takes one step.`, compressLine, { ...extra, found: [r], swap: change }));
  }
  return r;
}

/** union(a, b) on `s` in place, pushing frames. Lines: finds, already joined, rule, link. */
function unionFrames(s: UfState, a: string, b: string, frames: VizFrame[], lines: { find: number; same: number; rule: number; link: number; grow?: number }, edge?: number): string {
  const ra = findFrames(s, a, frames, lines.find, { edge });
  const rb = findFrames(s, b, frames, lines.find, { edge, pivot: [ra] });
  if (ra === rb) {
    frames.push(ufFrame(s, `${a} and ${b} both lead to ${ra}: they are already in the same set, so nothing changes.`, lines.same, { edge, found: [ra] }));
    return "already joined";
  }
  const { winner, loser } = pickWinner(s, ra, rb);
  const [kw, kl] = s.by === "rank" ? [s.rank[winner], s.rank[loser]] : [s.size[winner], s.size[loser]];
  const tie = kw === kl;
  const what = s.by === "rank" ? "rank" : "size";
  const why = tie
    ? `${ra} and ${rb} have the same ${what} (${kw}), so by the tie rule ${loser} goes under ${winner}.`
    : `${winner} has ${what} ${kw}, ${loser} has ${kl}: the ${s.by === "rank" ? "lower rank" : "smaller set"} goes under, so ${loser} joins ${winner}${s.by === "rank" ? ` and ${winner}'s rank stays ${kw}` : ""}.`;
  frames.push(ufFrame(s, why, lines.rule, { edge, compare: [loser], pivot: [winner] }));
  const before = s.rank[winner];
  link(s, winner, loser);
  // sizes decide in size mode, so the rank kept behind the scenes isn't part of the story there
  const grew = s.by === "rank" && s.rank[winner] > before ? ` ${winner}'s rank grows to ${s.rank[winner]}.` : "";
  frames.push(ufFrame(s, `${loser} now points at ${winner}: one set of ${s.size[winner]}.${grew}`, grew && lines.grow ? lines.grow : lines.link, { edge, swap: [loser], pivot: [winner] }));
  return `${loser} under ${winner}`;
}

const idOptions = (s: UfState) => s.ids.map((id) => ({ value: id, label: id }));
const pending = (s: UfState) => s.edges[s.next];

function view(s: UfState): VizFrame {
  const n = roots(s).length;
  const left = s.edges.length - s.next;
  return ufFrame(s, `${s.ids.length} element${s.ids.length === 1 ? "" : "s"} in ${n} set${n === 1 ? "" : "s"}. ${left ? `${left} listed union${left === 1 ? "" : "s"} to run, or union any two.` : "Union two elements or find one."}`, undefined);
}

/** A random forest of n elements A, B, …: each element points at an earlier one or is a root. */
function randomForest(rng: Rng, n: number, rootsWanted: number): UfState {
  const ids = Array.from({ length: n }, (_, i) => String.fromCharCode(65 + i));
  const s = makeSets(ids);
  const order = rng.shuffle(ids);
  const top = new Set(order.slice(0, rootsWanted));
  for (const [i, id] of order.entries()) {
    if (top.has(id)) continue;
    // prefer the newest node above, which makes paths long enough to compress
    const above = order.slice(0, i);
    s.parent[id] = rng.chance(0.6) ? above[above.length - 1] : rng.pick(above);
  }
  for (const id of ids) if (s.parent[id] === id) s.size[id] = ids.filter((x) => findPlain({ ...s, compress: false }, x) === id).length;
  return s;
}

/** A random list of unions over n elements. */
function randomUnions(rng: Rng, n: number, k: number): { ids: string[]; unions: [string, string][] } {
  const ids = Array.from({ length: n }, (_, i) => String.fromCharCode(65 + i));
  const unions: [string, string][] = [];
  while (unions.length < k) {
    const [a, b] = [rng.pick(ids), rng.pick(ids)];
    if (a !== b) unions.push([a, b]);
  }
  return { ids, unions };
}

const singletons = (ids: string[], note: string): VizFrame => ({ tree: { nodes: ids.map((id) => ({ id, label: id })) }, note });

export default defineSim<UfState, VizGraph>({
  slug: "union-find",
  title: "Union-find",
  category: "graphs",
  summary: "Merge sets and ask who is together, with union by rank or size and path compression.",
  intro:
    "Union-find keeps elements in disjoint sets as a forest. Each element points at a parent; a root points at itself and stands for its whole set. `find(x)` walks up to the root, and two elements are in the same set when their roots match. `union(a, b)` hangs one root under the other.\n\nLinking **by rank** or **by size** keeps trees shallow, and **path compression** flattens every path a find walks. The table is the parent array; each root's tag is its rank (`r=`) or size (`s=`). Your edges are a list of unions to run in order.",
  kind: "structure",
  keywords: ["disjoint set", "dsu", "union by rank", "union by size", "path compression", "connected components", "inverse ackermann"],
  complexity: [
    { label: "Find, union", value: "O(α(n)) amortised", note: "With both rank (or size) and path compression; α grows so slowly it is at most 4 in practice." },
    { label: "Rank or size only", value: "O(log n)", note: "A root gains a level only when its set at least doubles." },
    { label: "Neither", value: "O(n)", note: "Unions in a bad order build one long path." },
    { label: "Space", value: "O(n)", note: "A parent and a rank or size per element." },
  ],
  input: graphInput({
    label: "Unions (as edges)",
    directed: false,
    weighted: false,
    maxNodes: 10,
    connected: false,
    randomNodes: [5, 9],
    default: "A-B, C-D, B-D, E-F, G-H, F-H, A-H, C-E",
    presets: [
      { label: "Two groups, then join", text: "A-B, C-D, B-D, E-F, G-H, F-H, A-H, C-E" },
      { label: "A chain of unions", text: "A-B, B-C, C-D, D-E, E-F, F-G" },
      { label: "Separate groups", text: "A-B, B-C, D-E, F, G-H" },
      { label: "Singletons", text: "A, B, C, D, E" },
      { label: "One element", text: "A" },
    ],
  }),
  init: (g) => makeSets(g.nodes.map((n) => n.id), g.edges.map(([a, b]) => [a, b])),
  view,
  snapshot: (s) => s.ids.map((id) => s.parent[id]),
  ops: [
    {
      id: "union-edges",
      label: "Union the listed edges",
      enabled: (s) => s.next < s.edges.length,
      run(s) {
        const st = copy(s);
        const frames: VizFrame[] = [ufFrame(st, `Run the ${st.edges.length - st.next} listed union${st.edges.length - st.next === 1 ? "" : "s"} in order, linking by ${st.by} with path compression ${st.compress ? "on" : "off"}.`, 1)];
        while (st.next < st.edges.length) {
          const i = st.next;
          const [a, b] = st.edges[i];
          frames.push(ufFrame(st, `Edge ${i + 1} of ${st.edges.length}: union(${a}, ${b}).`, 1, { edge: i }));
          unionFrames(st, a, b, frames, { find: 2, same: 3, rule: 3, link: 3 }, i);
          st.next = i + 1;
        }
        const n = roots(st).length;
        frames.push(ufFrame(st, `All listed unions done: ${n} set${n === 1 ? "" : "s"} left, one per root (${roots(st).join(", ")}).`, 4));
        return { frames, state: st, result: `${n} set${n === 1 ? "" : "s"}` };
      },
    },
    {
      id: "union",
      label: "Union",
      params: [
        { id: "a", label: "a", kind: "choice", options: idOptions, default: (s) => pending(s)?.[0] ?? s.ids[0] },
        { id: "b", label: "b", kind: "choice", options: idOptions, default: (s) => pending(s)?.[1] ?? s.ids[1] ?? s.ids[0] },
      ],
      run(s, p) {
        const st = copy(s);
        const frames: VizFrame[] = [];
        const result = unionFrames(st, String(p.a), String(p.b), frames, { find: 1, same: 2, rule: st.by === "rank" ? 3 : 4, link: 5, grow: 6 });
        return { frames, state: st, result };
      },
    },
    {
      id: "find",
      label: "Find",
      params: [{ id: "x", label: "x", kind: "choice", options: idOptions, default: (s) => s.ids.reduce((best, id) => (depth(s, id) > depth(s, best) ? id : best), s.ids[0]) }],
      run(s, p) {
        const st = copy(s);
        const frames: VizFrame[] = [];
        const r = findFrames(st, String(p.x), frames, 2, {}, 5);
        return { frames, state: st, result: `root ${r}` };
      },
    },
    {
      id: "connected",
      label: "Same set?",
      params: [
        { id: "a", label: "a", kind: "choice", options: idOptions, default: (s) => s.ids[0] },
        { id: "b", label: "b", kind: "choice", options: idOptions, default: (s) => s.ids[s.ids.length - 1] },
      ],
      run(s, p) {
        const st = copy(s);
        const [a, b] = [String(p.a), String(p.b)];
        const frames: VizFrame[] = [];
        const ra = findFrames(st, a, frames, 1);
        const rb = findFrames(st, b, frames, 2, { pivot: [ra] });
        const same = ra === rb;
        frames.push(ufFrame(st, same ? `Both roots are ${ra}, so ${a} and ${b} are in the same set.` : `The roots differ (${ra} and ${rb}), so ${a} and ${b} are in different sets.`, 3, same ? { found: [ra] } : { pivot: [ra, rb] }));
        return { frames, state: st, result: same ? `same set (root ${ra})` : `different sets (${ra}, ${rb})` };
      },
    },
    {
      id: "rules",
      label: "Rules",
      params: [
        { id: "by", label: "Link by", kind: "choice", options: [{ value: "rank", label: "Rank" }, { value: "size", label: "Size" }], default: (s) => s.by },
        { id: "compress", label: "Path compression", kind: "choice", options: [{ value: "on", label: "On" }, { value: "off", label: "Off" }], default: (s) => (s.compress ? "on" : "off") },
      ],
      run(s, p) {
        const st = { ...copy(s), by: p.by as By, compress: p.compress === "on" };
        const tag = st.by === "rank" ? "Each root's tag is now its rank, an upper bound on its tree's height." : "Each root's tag is now its set's size.";
        return { frames: [ufFrame(st, `Link by ${st.by}, path compression ${st.compress ? "on" : "off"}. ${tag}`, 3)], state: st, result: `by ${st.by}, compression ${st.compress ? "on" : "off"}` };
      },
    },
  ],
  code: CODE,
  practice: [
    {
      id: "root-after",
      label: "Root after unions",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 5 : difficulty === 2 ? 6 : 8;
        const by: By = difficulty === 3 && rng.chance(0.5) ? "size" : "rank";
        let best: { ids: string[]; unions: [string, string][]; x: string; root: string } | null = null;
        for (let tries = 0; tries < 30 && !best; tries++) {
          const { ids, unions } = randomUnions(rng, n, difficulty === 1 ? 3 : difficulty === 2 ? 4 : 6);
          const s = makeSets(ids, [], by, difficulty === 3);
          for (const [a, b] of unions) unionPlain(s, a, b);
          // ask about a node whose root is neither itself nor the first a of the list (that is too easy to guess)
          const xs = ids.filter((x) => findPlain({ ...copy(s), compress: false }, x) !== x && findPlain({ ...copy(s), compress: false }, x) !== unions[0][0]);
          if (xs.length) {
            const x = rng.pick(xs);
            best = { ids, unions, x, root: findPlain({ ...copy(s), compress: false }, x) };
          }
        }
        if (!best) {
          const ids = ["A", "B", "C", "D", "E"];
          const unions: [string, string][] = [["A", "B"], ["C", "D"], ["E", "C"], ["A", "E"]];
          const s = makeSets(ids, [], by, false);
          for (const [a, b] of unions) unionPlain(s, a, b);
          best = { ids, unions, x: "B", root: findPlain(s, "B") };
        }
        const list = best.unions.map(([a, b]) => `union(${a}, ${b})`).join(", ");
        const rule = by === "rank" ? "by rank" : "by size";
        return {
          kind: "pick",
          prompt: `Every element starts alone. Run ${list}, linking **${rule}** (a tie puts b's root under a's root)${difficulty === 3 ? " with path compression" : ""}. Which node is the root of **${best.x}**'s set? Tap it.`,
          answer: best.root,
          explanation: `Each union finds both roots and hangs the one with the ${by === "rank" ? "lower rank" : "smaller set"} under the other; a tie keeps a's root on top. Following that through, ${best.x}'s set ends up under ${best.root}.${difficulty === 3 ? " Path compression changes parents but never which node is the root." : ""}`,
          frame: singletons(best.ids, "The elements before any union."),
          data: { ids: best.ids, unions: best.unions, by, x: best.x },
        };
      },
    },
    {
      id: "set-count",
      label: "Number of sets",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 5 : difficulty === 2 ? 7 : 9;
        const { ids, unions } = randomUnions(rng, n, difficulty === 1 ? 3 : difficulty === 2 ? 5 : 7);
        const s = makeSets(ids);
        let merged = 0;
        for (const [a, b] of unions) if (unionPlain(s, a, b)) merged++;
        const sets = n - merged;
        return {
          kind: "number",
          prompt: `${n} elements start in their own sets. After ${unions.map(([a, b]) => `union(${a}, ${b})`).join(", ")}, how many sets are there?`,
          answer: sets,
          explanation: `Each union that joins two different sets cuts the count by one; a union inside one set changes nothing. ${merged} of the ${unions.length} unions merged sets, so ${n} - ${merged} = ${sets}.`,
          frame: singletons(ids, "The elements before any union."),
          data: { ids, unions },
        };
      },
    },
    {
      id: "compress-count",
      label: "Path compression",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 5 : difficulty === 2 ? 7 : 9;
        const minDepth = difficulty === 1 ? 2 : 3;
        let s = randomForest(rng, n, difficulty === 1 ? 1 : 2);
        let x = s.ids.find((id) => depth(s, id) >= minDepth);
        for (let tries = 0; tries < 30 && !x; tries++) {
          s = randomForest(rng, n, difficulty === 1 ? 1 : 2);
          x = s.ids.filter((id) => depth(s, id) >= minDepth).sort()[0];
        }
        if (!x) {
          // a fixed path A <- B <- C <- D
          s = makeSets(["A", "B", "C", "D"]);
          Object.assign(s.parent, { B: "A", C: "B", D: "C" });
          s.size.A = 4;
          x = "D";
        }
        const deep = s.ids.filter((id) => depth(s, id) >= minDepth);
        x = rng.pick(deep);
        const k = depth(s, x) - 1;
        const root = findPlain({ ...copy(s), compress: false }, x);
        return {
          kind: "number",
          prompt: `Run **find(${x})** with path compression on this forest. How many nodes get a new parent?`,
          answer: k,
          explanation: `The path from ${x} up to ${root} has ${depth(s, x) + 1} nodes. Compression points each of them at ${root}, but ${root} itself and the node just below it already do, so ${depth(s, x) + 1} - 2 = ${k} change.`,
          frame: { tree: { nodes: treeNodes(s) }, note: "Arrows point up: each node's parent is the one above it." },
          data: { parent: s.ids.map((id) => [id, s.parent[id]]), x },
        };
      },
    },
  ],
});

/** Edges from x up to its root. */
function depth(s: UfState, x: string): number {
  let d = 0;
  for (let r = x; s.parent[r] !== r; r = s.parent[r]) d++;
  return d;
}
