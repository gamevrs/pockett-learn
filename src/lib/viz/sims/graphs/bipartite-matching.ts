import type { Roles } from "../../../../learn/widgets/iv/model.ts";
import { formatGraph, graphInput } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizGraph, type VizInput, type VizQuestion } from "../../types.ts";

/**
 * Maximum bipartite matching with augmenting paths (Kuhn's algorithm). Left nodes are letters, right nodes digits.
 * For each left node in turn, a DFS looks for an augmenting path: it alternates unmatched and matched edges and ends
 * at a free right node. Flipping every edge on it grows the matching by one. Right neighbours are tried in order.
 */

type State = { graph: VizGraph };

const PER_SIDE = 6;

const CODE = [
  "for each left node u, in order:",
  "  visited = {}; if try(u): the matching grows by 1",
  "try(u): for each right neighbour v of u:",
  "  if v is visited: skip it, else mark it",
  "  if v is free: match v to u; return true",
  "  if try(match[v]) finds another partner for it:",
  "    match v to u; return true",
  "  no neighbour worked: return false",
];

const isLeft = (id: string) => /^[A-Za-z]/.test(id);
const byName = (a: string, b: string) => {
  const [x, y] = [Number(a), Number(b)];
  if (Number.isFinite(x) && Number.isFinite(y) && x !== y) return x - y;
  return a < b ? -1 : a > b ? 1 : 0;
};
const sides = (g: VizGraph) => {
  const all = g.nodes.map((n) => n.id);
  return { left: all.filter(isLeft).sort(byName), right: all.filter((v) => !isLeft(v)).sort(byName) };
};
const neighbours = (g: VizGraph, u: string) => g.edges.filter(([a]) => a === u).map(([, b]) => b).sort(byName);

/** Left nodes in a column on the left, right nodes on the right, both evenly spaced in name order. */
function twoColumns(g: VizGraph): VizGraph {
  const { left, right } = sides(g);
  const y = (i: number, n: number) => Math.round(((i + 1) * 100) / (n + 1));
  const nodes = [...left.map((id, i) => ({ id, x: 22, y: y(i, left.length) })), ...right.map((id, i) => ({ id, x: 78, y: y(i, right.length) }))];
  const edges = g.edges.map(([a, b]) => (isLeft(a) ? [a, b] : [b, a]) as [string, string]).sort((p, q) => byName(p[0], q[0]) || byName(p[1], q[1]));
  return { nodes, edges, directed: false, weighted: false };
}

/** Kuhn's algorithm without frames: the final partner of every right node, and the augmenting path found for each left node (or null). */
export function kuhnPlain(g: VizGraph) {
  const { left } = sides(g);
  const match: Record<string, string> = {};
  const paths: { u: string; path: string[] | null; before: Record<string, string> }[] = [];
  for (const u of left) {
    const before = { ...match };
    const seen = new Set<string>();
    const tryNode = (x: string): string[] | null => {
      for (const v of neighbours(g, x)) {
        if (seen.has(v)) continue;
        seen.add(v);
        if (match[v] === undefined) {
          match[v] = x;
          return [x, v];
        }
        const rest = tryNode(match[v]);
        if (rest) {
          match[v] = x;
          return [x, v, ...rest];
        }
      }
      return null;
    };
    paths.push({ u, path: tryNode(u), before });
  }
  const partner: Record<string, string> = {};
  for (const [v, u] of Object.entries(match)) {
    partner[v] = u;
    partner[u] = v;
  }
  return { match, partner, size: Object.keys(match).length, paths };
}

const pairsOf = (match: Record<string, string>) =>
  Object.entries(match)
    .map(([v, u]) => [u, v] as [string, string])
    .sort((p, q) => byName(p[0], q[0]));

function kuhnFrames(g: VizGraph): { frames: VizFrame[]; size: number; pairs: [string, string][] } {
  const { left } = sides(g);
  const match: Record<string, string> = {};
  const frames: VizFrame[] = [];
  let path: string[] = [];
  let seen = new Set<string>();
  const matchedEdges = () => pairsOf(match);
  const badges = () => {
    const out: Record<string, string> = {};
    for (const [u, v] of matchedEdges()) {
      out[u] = `↔ ${v}`;
      out[v] = `↔ ${u}`;
    }
    return out;
  };
  const pathEdges = (p: string[]) => p.slice(1).map((v, i) => [p[i], v] as [string, string]);
  const snap = (note: string, line: number | undefined, marks: { active?: string; compare?: string; found?: string[]; idle?: boolean } = {}): VizFrame => {
    const matchedNodes = Object.keys(badges());
    const roles: Roles<string> = marks.idle
      ? { found: marks.found ?? [], sorted: matchedNodes }
      : { found: marks.found ?? [], compare: marks.compare ? [marks.compare] : [], pivot: path.filter((x) => x !== marks.active && x !== marks.compare), sorted: matchedNodes.filter((x) => !path.includes(x)) };
    return {
      graph: {
        nodes: g.nodes,
        edges: g.edges,
        directed: false,
        active: marks.active ? [marks.active] : [],
        activeEdges: marks.idle ? matchedEdges() : pathEdges(path),
        roles,
        badges: badges(),
      },
      stacks: [{ label: "Path", kind: "queue", items: path.slice() }],
      vars: { size: Object.keys(match).length, visited: [...seen].sort(byName).join(" ") || "–" },
      line,
      note,
    };
  };
  frames.push(snap(`Nothing is matched yet. Each left node in turn looks for an augmenting path: unmatched edge, matched edge, unmatched edge… ending at a free right node.`, 1, { idle: true }));
  for (const u of left) {
    seen = new Set();
    path = [u];
    frames.push(snap(`Find a partner for ${u}. Lit edges are the path so far; tags show current partners.`, 2, { active: u }));
    const tryNode = (x: string): boolean => {
      const ns = neighbours(g, x);
      if (!ns.length) frames.push(snap(`${x} has no edges at all, so it can't be matched.`, 3, { active: x }));
      for (const v of ns) {
        if (seen.has(v)) {
          frames.push(snap(`${v} was already tried in this search: skip it, it leads nowhere new.`, 4, { active: x, compare: v }));
          continue;
        }
        seen.add(v);
        path.push(v);
        if (match[v] === undefined) {
          frames.push(snap(`${v} is free: the path ${path.join(" – ")} ends here. It is an augmenting path.`, 5, { active: x, compare: v }));
          match[v] = x;
          return true;
        }
        const owner = match[v];
        frames.push(snap(`${v} is taken by ${owner}. Follow the matched edge: can ${owner} move to another partner?`, 6, { active: x, compare: v }));
        path.push(owner);
        if (tryNode(owner)) {
          match[v] = x;
          return true;
        }
        path.splice(path.length - 2, 2);
        frames.push(snap(`${owner} can't move, so ${v} stays with ${owner}. Back at ${x}: try its next neighbour.`, 8, { active: x }));
      }
      return false;
    };
    const ok = tryNode(u);
    if (ok) {
      const flipped = path.slice();
      const flips = Math.floor(flipped.length / 2);
      path = [];
      frames.push(
        snap(
          flips === 1
            ? `Match ${flipped[0]} – ${flipped[1]}. The matching now has ${Object.keys(match).length} edge${Object.keys(match).length === 1 ? "" : "s"}.`
            : `Flip the path ${flipped.join(" – ")}: its ${flips} unmatched edges become matched and its ${flips - 1} matched edge${flips - 1 === 1 ? "" : "s"} unmatched. One more pair: ${Object.keys(match).length}.`,
          flips === 1 ? 5 : 7,
          { idle: true, found: flipped },
        ),
      );
    } else {
      path = [];
      const why = neighbours(g, u).length ? `No augmenting path starts at ${u}: every route ends at a taken node whose owner can't move.` : `With no edges, no augmenting path can start at ${u}.`;
      frames.push(snap(`${why} ${u} stays unmatched.`, 8, { idle: true }));
    }
  }
  seen = new Set();
  const pairs = pairsOf(match);
  frames.push(snap(pairs.length ? `Done: ${pairs.length} pair${pairs.length === 1 ? "" : "s"}, ${pairs.map(([a, b]) => `${a}–${b}`).join(", ")}. No augmenting path is left, so no matching is bigger.` : "Done: there are no edges, so nothing can be matched.", undefined, { idle: true }));
  return { frames, size: pairs.length, pairs };
}

// ── input ──

function randomBipartite(rng: Rng, nl: number, nr: number): VizGraph {
  const left = Array.from({ length: nl }, (_, i) => String.fromCharCode(65 + i));
  const right = Array.from({ length: nr }, (_, i) => String(i + 1));
  const edges: [string, string][] = [];
  for (const u of left) for (const v of rng.shuffle(right).slice(0, rng.int(1, Math.min(3, nr)))) edges.push([u, v]);
  return twoColumns({ nodes: [...left, ...right].map((id) => ({ id, x: 0, y: 0 })), edges, directed: false, weighted: false });
}

const base = graphInput({
  directed: false,
  weighted: false,
  maxNodes: PER_SIDE * 2,
  default: "A-1, A-2, B-1, C-2, C-3, D-3, D-4",
  presets: [
    { label: "Needs a reshuffle", text: "A-1, A-2, B-1, C-2, C-3, D-3, D-4" },
    { label: "Everyone wants 1", text: "A-1, B-1, C-1, C-2" },
    { label: "Long chain of moves", text: "A-1, A-2, B-2, B-3, C-3, C-4, D-1" },
    { label: "Perfect match exists", text: "A-1, A-2, B-2, B-3, C-1, C-3" },
    { label: "One edge", text: "A-1" },
  ],
});

const input: VizInput<VizGraph> = {
  ...base,
  label: "Edges (letters left, digits right)",
  help: `One edge per line or comma, like A-1: a letter node on the left, a digit node on the right. Up to ${PER_SIDE} nodes on each side.`,
  placeholder: "A-1, A-2, B-1, C-3",
  random: (rng) => formatGraph(randomBipartite(rng, rng.int(3, 5), rng.int(3, 5)), false),
  parse(text) {
    const r = base.parse(text);
    if (!r.ok) return r;
    const { left, right } = sides(r.value);
    if (left.length > PER_SIDE || right.length > PER_SIDE) return { ok: false, error: `Use at most ${PER_SIDE} nodes on each side (${left.length} letters, ${right.length} digits).` };
    for (const [a, b] of r.value.edges) if (isLeft(a) === isLeft(b)) return { ok: false, error: `${a}-${b} joins two ${isLeft(a) ? "letter" : "digit"} nodes. Every edge joins a letter (left) to a digit (right).` };
    return { ok: true, value: twoColumns(r.value) };
  },
};

const graphFrame = (g: VizGraph, note: string, matched: [string, string][] = []): VizFrame => {
  const badges: Record<string, string> = {};
  for (const [u, v] of matched) {
    badges[u] = `↔ ${v}`;
    badges[v] = `↔ ${u}`;
  }
  return { graph: { nodes: g.nodes, edges: g.edges, directed: false, activeEdges: matched, roles: { sorted: Object.keys(badges) }, badges }, note };
};

export default defineSim<State, VizGraph>({
  slug: "bipartite-matching",
  title: "Bipartite matching",
  category: "graphs",
  summary: "Pair left nodes with right nodes, growing the matching one augmenting path at a time.",
  intro:
    "Letters on the left, digits on the right; a **matching** picks edges so no node is used twice. Kuhn's algorithm takes each left node in turn and looks for an **augmenting path**: it starts there, alternates unmatched and matched edges, and ends at a free right node. Flipping every edge on it adds one pair.\n\nTags show each node's current partner. Between searches the lit edges are the matching; during a search they are the alternating path being explored, and the outlined node is the one being tried.",
  kind: "algorithm",
  keywords: ["maximum matching", "kuhn", "hungarian", "augmenting path", "alternating path", "bipartite", "assignment", "hopcroft karp"],
  complexity: [
    { label: "Time", value: "O(V · E)", note: "One DFS per left node, each touching every edge at most once." },
    { label: "Space", value: "O(V)", note: "Each right node's partner and the visited set." },
    { label: "Faster", value: "O(E √V)", note: "Hopcroft-Karp finds many shortest augmenting paths per phase." },
  ],
  input,
  init: (graph) => ({ graph }),
  view: (s) => {
    const { left, right } = sides(s.graph);
    return graphFrame(s.graph, `${left.length} on the left, ${right.length} on the right, ${s.graph.edges.length} possible pairs. Run Kuhn's algorithm to find the biggest matching.`);
  },
  snapshot: (s) => formatGraph(s.graph, false),
  ops: [
    {
      id: "run",
      label: "Find max matching",
      run(s) {
        const { frames, size, pairs } = kuhnFrames(s.graph);
        return { frames, state: s, result: `${size} pair${size === 1 ? "" : "s"}: ${pairs.map(([a, b]) => `${a}-${b}`).join(" ") || "none"}` };
      },
    },
  ],
  code: { run: CODE },
  practice: [
    {
      id: "max-matching",
      label: "Size of the max matching",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 3 : difficulty === 2 ? 4 : 5;
        const g = randomBipartite(rng, n, n);
        const { size, match } = kuhnPlain(g);
        const pairs = pairsOf(match);
        const { left } = sides(g);
        return {
          kind: "number",
          prompt: "What is the largest number of pairs you can make, using each node at most once?",
          answer: size,
          explanation: `For example ${pairs.map(([a, b]) => `${a}–${b}`).join(", ")}: ${size} pair${size === 1 ? "" : "s"}. ${size < left.length ? "No augmenting path is left for the unmatched letters, which proves nothing bigger exists." : "Every letter is matched, so it can't be bigger."}`,
          frame: graphFrame(g, "Pair letters with digits."),
          data: { graph: formatGraph(g, false) },
        };
      },
    },
    {
      id: "augmenting-path",
      label: "The augmenting path",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 3 : difficulty === 2 ? 4 : 5;
        const minLen = difficulty === 1 ? 4 : difficulty === 2 ? 4 : 6;
        let pick: { g: VizGraph; step: ReturnType<typeof kuhnPlain>["paths"][number] } | null = null;
        for (let tries = 0; tries < 60 && !pick; tries++) {
          const g = randomBipartite(rng, n, n);
          const long = kuhnPlain(g).paths.filter((p) => p.path && p.path.length >= minLen);
          if (long.length) pick = { g, step: rng.pick(long) };
        }
        if (!pick) {
          const g = twoColumns({ nodes: ["A", "B", "1", "2"].map((id) => ({ id, x: 0, y: 0 })), edges: [["A", "1"], ["A", "2"], ["B", "1"]], directed: false, weighted: false });
          pick = { g, step: kuhnPlain(g).paths[1] };
        }
        const { g, step } = pick;
        const answer = step.path!;
        let options = rng.shuffle(answer);
        if (options.every((v, i) => v === answer[i])) options = [...options.slice(1), options[0]];
        const matched = pairsOf(step.before);
        return {
          kind: "order",
          prompt: `The lit edges are the matching so far. Kuhn's algorithm now searches from **${step.u}**, trying right neighbours in order. Put the augmenting path it finds in order, from ${step.u} to the free node.`,
          options,
          answer,
          explanation: `When a right node is taken, the search follows its matched edge to the owner and asks the owner to move, backing up from dead ends. From ${step.u} the path it settles on is ${answer.join(" – ")}. It ends at ${answer[answer.length - 1]}, which is free; flipping the path adds one pair.`,
          frame: graphFrame(g, `Searching from ${step.u}.`, matched),
          data: { graph: formatGraph(g, false), u: step.u },
        };
      },
    },
    {
      id: "partner",
      label: "Who ends up with whom",
      generate(rng, difficulty): VizQuestion {
        const n = difficulty === 1 ? 3 : difficulty === 2 ? 4 : 5;
        const g = randomBipartite(rng, n, n);
        const { partner, paths } = kuhnPlain(g);
        const { left } = sides(g);
        // prefer a node that was moved by a later search: its final partner is not its first one
        const moved = left.filter((u) => partner[u] && paths.some((p) => p.before[partner[u]] !== u && Object.values(p.before).includes(u)));
        const pool = moved.length && difficulty > 1 ? moved : left.filter((u) => partner[u]);
        const x = rng.pick(pool);
        return {
          kind: "pick",
          prompt: `Run Kuhn's algorithm (left nodes in order, right neighbours in order). Which node is **${x}** matched with at the end? Tap it.`,
          answer: partner[x],
          explanation: `Searches run for ${left.join(", ")} in turn, and a later search can move ${x} along an augmenting path. At the end ${x} is paired with ${partner[x]}.`,
          frame: graphFrame(g, `Where does ${x} end up?`),
          data: { graph: formatGraph(g, false), node: x },
        };
      },
    },
  ],
});
