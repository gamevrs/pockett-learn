import type { Roles } from "../../../../learn/widgets/iv/model.ts";
import { adjacency, formatGraph, graphInput, layoutNodes } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizGraph, type VizInput, type VizQuestion } from "../../types.ts";

/**
 * Strongly connected components of a directed graph: groups of nodes that can all reach each other. Tarjan's
 * algorithm does it in one DFS with an index and a low-link per node and a stack of open nodes; Kosaraju's does a DFS
 * for finish order, reverses every edge, then a second DFS in reverse finish order. Nodes are started in alphabetical
 * order and neighbours are tried alphabetically, so every run is deterministic.
 */

type State = { graph: VizGraph };
type Method = "tarjan" | "kosaraju";

const MAX_NODES = 10;

const CODE: Record<string, string[]> = {
  tarjan: [
    "for each node v with no index yet: visit(v)",
    "visit(v): index[v] = low[v] = next number; push v",
    "  for each edge v → w:",
    "    if w has no index: visit(w)",
    "      low[v] = min(low[v], low[w])",
    "    else if w is on the stack:",
    "      low[v] = min(low[v], index[w])",
    "  if low[v] == index[v]:",
    "    pop nodes down to v: they form one SCC",
  ],
  kosaraju: [
    "pass 1: DFS from each unvisited node, in order",
    "  when v finishes, push v onto order",
    "reverse every edge",
    "pass 2: take nodes from the top of order:",
    "  if v is already in an SCC: skip it",
    "  DFS from v on reversed edges, skipping SCC nodes",
    "  everything that DFS reaches is one SCC",
  ],
};

const ids = (g: VizGraph) => g.nodes.map((n) => n.id).sort();
const listOf = (comps: string[][]) => comps.map((c) => `{${c.join(" ")}}`).join(" ");

/** Tarjan without frames: the SCCs in the order found (each sorted), plus every node's index and final low-link. */
export function tarjanPlain(g: VizGraph) {
  const adj = adjacency(g);
  const index: Record<string, number> = {};
  const low: Record<string, number> = {};
  const stack: string[] = [];
  const comps: string[][] = [];
  let counter = 1;
  const visit = (v: string) => {
    index[v] = low[v] = counter++;
    stack.push(v);
    for (const { to: w } of adj.get(v) ?? []) {
      if (index[w] === undefined) {
        visit(w);
        low[v] = Math.min(low[v], low[w]);
      } else if (stack.includes(w)) low[v] = Math.min(low[v], index[w]);
    }
    if (low[v] === index[v]) {
      const at = stack.indexOf(v);
      comps.push(stack.splice(at).sort());
    }
  };
  for (const v of ids(g)) if (index[v] === undefined) visit(v);
  return { comps, index, low };
}

/** Kosaraju without frames: the first pass's finish order, and the SCCs in the order the second pass finds them. */
export function kosarajuPlain(g: VizGraph) {
  const adj = adjacency(g);
  const seen = new Set<string>();
  const order: string[] = [];
  const dfs1 = (v: string) => {
    seen.add(v);
    for (const { to } of adj.get(v) ?? []) if (!seen.has(to)) dfs1(to);
    order.push(v);
  };
  for (const v of ids(g)) if (!seen.has(v)) dfs1(v);
  const radj = adjacency({ ...g, edges: g.edges.map(([a, b]) => [b, a] as [string, string]) });
  const owner: Record<string, number> = {};
  const comps: string[][] = [];
  const dfs2 = (v: string, c: number, into: string[]) => {
    owner[v] = c;
    into.push(v);
    for (const { to } of radj.get(v) ?? []) if (owner[to] === undefined) dfs2(to, c, into);
  };
  for (const v of order.slice().reverse()) {
    if (owner[v] !== undefined) continue;
    const comp: string[] = [];
    dfs2(v, comps.length, comp);
    comps.push(comp.sort());
  }
  return { order, comps };
}

// ── frames ──

function tarjanFrames(g: VizGraph): { frames: VizFrame[]; comps: string[][] } {
  const adj = adjacency(g);
  const index: Record<string, number> = {};
  const low: Record<string, number> = {};
  const stack: string[] = [];
  const calls: string[] = [];
  const comps: string[][] = [];
  const settled = new Set<string>();
  const frames: VizFrame[] = [];
  let counter = 1;
  const badges = () => Object.fromEntries(Object.keys(index).map((v) => [v, `${index[v]}/${low[v]}`]));
  const snap = (note: string, line: number, v: string | null, extra: { w?: string; found?: string[] } = {}): VizFrame => {
    const roles: Roles<string> = {
      found: extra.found ?? [],
      compare: extra.w ? [extra.w] : [],
      pivot: stack.filter((x) => x !== v && x !== extra.w),
      sorted: [...settled].filter((x) => !(extra.found ?? []).includes(x)),
    };
    return {
      graph: { nodes: g.nodes, edges: g.edges, directed: true, active: v && !(extra.found ?? []).includes(v) ? [v] : [], activeEdges: v && extra.w ? [[v, extra.w]] : [], roles, badges: badges() },
      stacks: [
        { label: "Stack", kind: "stack", items: stack.slice() },
        { label: "Calls", kind: "stack", items: calls.slice() },
      ],
      vars: { v: v ?? "–", SCCs: comps.length ? listOf(comps) : "–" },
      line,
      note,
    };
  };
  frames.push(snap("Tarjan's algorithm: one DFS. Each node gets an index (its visit number) and a low-link: the smallest index it can get back to.", 1, null));
  const visit = (v: string) => {
    index[v] = low[v] = counter++;
    stack.push(v);
    calls.push(v);
    frames.push(snap(`Visit ${v}: index ${index[v]}, low ${low[v]}. Push it on the stack: it stays there until its SCC is complete.`, 2, v));
    const out = adj.get(v) ?? [];
    if (!out.length) frames.push(snap(`${v} has no outgoing edges.`, 3, v));
    for (const { to: w } of out) {
      if (index[w] === undefined) {
        frames.push(snap(`${w} has no index yet: follow ${v} → ${w} and visit it.`, 4, v, { w }));
        visit(w);
        const before = low[v];
        low[v] = Math.min(low[v], low[w]);
        frames.push(snap(low[v] < before ? `Back at ${v}: ${w} can reach index ${low[w]}, so ${v} can too. low[${v}] drops to ${low[v]}.` : `Back at ${v}: ${w}'s low ${low[w]} is no better than ${v}'s ${before}, so low[${v}] stays ${low[v]}.`, 5, v, { w }));
      } else if (stack.includes(w)) {
        const before = low[v];
        low[v] = Math.min(low[v], index[w]);
        frames.push(snap(low[v] < before ? `${w} is still on the stack, so ${v} reaches back into an open group: low[${v}] drops to ${index[w]}.` : `${w} is on the stack, but its index ${index[w]} is not below low[${v}] = ${before}: no change.`, 7, v, { w }));
      } else {
        frames.push(snap(`${w} already belongs to a finished SCC, so it can't lead back here: ignore the edge.`, 6, v, { w }));
      }
    }
    if (low[v] === index[v]) {
      const comp = stack.splice(stack.indexOf(v)).sort();
      comps.push(comp);
      for (const x of comp) settled.add(x);
      calls.pop();
      frames.push(snap(comp.length === 1 ? `low[${v}] = index[${v}]: nothing reachable from ${v} leads back above it, so ${v} is an SCC on its own.` : `low[${v}] = index[${v}]: ${v} is the first node of its group. Pop ${comp.join(", ")}: one SCC.`, 9, v, { found: comp }));
    } else {
      calls.pop();
      frames.push(snap(`low[${v}] = ${low[v]} is below index ${index[v]}: ${v} can reach an earlier open node, so it stays on the stack for that node's SCC.`, 8, v));
    }
  };
  for (const v of ids(g)) {
    if (index[v] !== undefined) continue;
    if (Object.keys(index).length) frames.push(snap(`${v} has no index yet: start a new DFS from it.`, 1, null, { w: v }));
    visit(v);
  }
  frames.push(snap(`Done: ${comps.length} SCC${comps.length === 1 ? "" : "s"}. Tarjan finds them in reverse topological order: sinks first.`, 9, null));
  frames[frames.length - 1].line = undefined;
  return { frames, comps };
}

function kosarajuFrames(g: VizGraph): { frames: VizFrame[]; comps: string[][] } {
  const adj = adjacency(g);
  const reversed = g.edges.map(([a, b]) => [b, a] as [string, string]);
  const radj = adjacency({ ...g, edges: reversed });
  const seen = new Set<string>();
  const order: string[] = [];
  const calls: string[] = [];
  const owner: Record<string, number> = {};
  const comps: string[][] = [];
  const frames: VizFrame[] = [];
  let pass = 1;
  const badges = () =>
    pass === 1 ? Object.fromEntries(order.map((v, i) => [v, `f=${i + 1}`])) : Object.fromEntries(Object.entries(owner).map(([v, c]) => [v, `SCC ${c + 1}`]));
  const snap = (note: string, line: number, v: string | null, extra: { w?: string; found?: string[]; current?: string[] } = {}): VizFrame => {
    const edges = pass === 1 ? g.edges : reversed;
    const found = extra.found ?? [];
    const roles: Roles<string> =
      pass === 1
        ? { compare: extra.w ? [extra.w] : [], pivot: calls.filter((x) => x !== v), sorted: order.filter((x) => x !== v) }
        : { found, compare: extra.w ? [extra.w] : [], swap: (extra.current ?? []).filter((x) => x !== v), sorted: Object.keys(owner).filter((x) => !found.includes(x) && !(extra.current ?? []).includes(x)) };
    return {
      graph: { nodes: g.nodes, edges, directed: true, active: v && !found.includes(v) ? [v] : [], activeEdges: v && extra.w ? [[v, extra.w]] : [], roles, badges: badges() },
      stacks: [
        { label: "Order", kind: "stack", items: order.slice() },
        { label: "Calls", kind: "stack", items: calls.slice() },
      ],
      vars: { pass, v: v ?? "–", SCCs: comps.length ? listOf(comps) : "–" },
      line,
      note,
    };
  };
  frames.push(snap("Kosaraju's algorithm, pass 1: an ordinary DFS that records the order in which nodes finish.", 1, null));
  const dfs1 = (v: string) => {
    seen.add(v);
    calls.push(v);
    frames.push(snap(`Enter ${v}.`, 1, v));
    for (const { to: w } of adj.get(v) ?? []) {
      if (seen.has(w)) {
        frames.push(snap(`${w} was already visited: skip ${v} → ${w}.`, 1, v, { w }));
        continue;
      }
      frames.push(snap(`Follow ${v} → ${w}.`, 1, v, { w }));
      dfs1(w);
    }
    calls.pop();
    order.push(v);
    frames.push(snap(`${v} is finished (number ${order.length}): push it onto the order stack.`, 2, v));
  };
  for (const v of ids(g)) {
    if (seen.has(v)) continue;
    if (seen.size) frames.push(snap(`${v} is unvisited: start another DFS from it.`, 1, null, { w: v }));
    dfs1(v);
  }
  pass = 2;
  const top = order[order.length - 1];
  frames.push(snap(`Reverse every edge. ${top} finished last, so its SCC has no incoming edge from another SCC: on reversed edges it can only reach its own group.`, 3, null));
  const stackLeft = order.slice();
  while (stackLeft.length) {
    const v = stackLeft.pop()!;
    order.splice(order.length - 1, 1);
    if (owner[v] !== undefined) {
      frames.push(snap(`${v} is off the top of the order, but it already belongs to SCC ${owner[v] + 1}: skip it.`, 5, v));
      continue;
    }
    const c = comps.length;
    const comp: string[] = [];
    const dfs2 = (u: string) => {
      owner[u] = c;
      comp.push(u);
      calls.push(u);
      frames.push(snap(comp.length === 1 ? `Take ${u} off the order and start a DFS on reversed edges: it is SCC ${c + 1}.` : `${u} is reached on a reversed edge: it joins SCC ${c + 1}.`, 6, u, { current: comp }));
      for (const { to: w } of radj.get(u) ?? []) {
        if (owner[w] !== undefined) continue;
        frames.push(snap(`Follow the reversed edge ${u} → ${w}.`, 6, u, { w, current: comp }));
        dfs2(w);
      }
      calls.pop();
    };
    dfs2(v);
    comps.push(comp.slice().sort());
    frames.push(snap(`Nothing more is reachable without entering a finished SCC: {${comp.slice().sort().join(" ")}} is SCC ${c + 1}.`, 7, null, { found: comp }));
  }
  frames.push(snap(`Done: ${comps.length} SCC${comps.length === 1 ? "" : "s"}. Kosaraju finds them in topological order: sources first.`, 7, null));
  frames[frames.length - 1].line = undefined;
  return { frames, comps };
}

// ── input ──

/** A directed graph with planted groups: a cycle (plus a chord) inside each group, and edges between groups going one way only. */
function randomSccGraph(rng: Rng, n: number): VizGraph {
  const names = rng.shuffle(Array.from({ length: n }, (_, i) => String.fromCharCode(65 + i)));
  const groups: string[][] = [];
  for (let i = 0; i < n; ) {
    const size = Math.min(n - i, rng.pick([1, 1, 2, 3, 3, 4]));
    groups.push(names.slice(i, i + size));
    i += size;
  }
  const edges: [string, string][] = [];
  const has = new Set<string>();
  const add = (a: string, b: string) => {
    if (a === b || has.has(`${a}>${b}`) || has.has(`${b}>${a}`)) return;
    has.add(`${a}>${b}`);
    edges.push([a, b]);
  };
  for (const grp of groups) {
    for (let i = 0; i < grp.length && grp.length > 1; i++) add(grp[i], grp[(i + 1) % grp.length]);
    if (grp.length >= 4 && rng.chance(0.5)) add(grp[0], grp[2]);
  }
  for (let k = rng.int(groups.length - 1, groups.length + 1); k > 0 && groups.length > 1; k--) {
    const x = rng.int(0, groups.length - 2);
    const y = rng.int(x + 1, groups.length - 1);
    add(rng.pick(groups[x]), rng.pick(groups[y]));
  }
  const sorted = names.slice().sort();
  return { nodes: layoutNodes(sorted), edges, directed: true, weighted: false };
}

const base = graphInput({
  directed: true,
  weighted: false,
  maxNodes: MAX_NODES,
  default: "A>B, B>C, C>A, B>D, D>E, E>F, F>D, F>G\nA@12/25, B@30/75, C@12/90, D@52/30, E@72/80, F@78/25, G@92/70",
  presets: [
    { label: "Three groups", text: "A>B, B>C, C>A, B>D, D>E, E>F, F>D, F>G\nA@12/25, B@30/75, C@12/90, D@52/30, E@72/80, F@78/25, G@92/70" },
    { label: "One big cycle", text: "A>B, B>C, C>D, D>E, E>A, A>C" },
    { label: "No cycles (a DAG)", text: "A>B, A>C, B>D, C>D, D>E\nA@12/50, B@38/20, C@38/80, D@64/50, E@90/50" },
    { label: "Loops inside loops", text: "A>B, B>A, B>C, C>D, D>B, D>E, E>F, F>E, F>G\nA@10/50, B@30/20, C@50/50, D@30/80, E@68/25, F@88/50, G@70/85" },
    { label: "One node", text: "A" },
  ],
});

const input: VizInput<VizGraph> = { ...base, random: (rng) => formatGraph(randomSccGraph(rng, rng.int(5, 8)), false) };

const graphFrame = (g: VizGraph, note: string, roles: Roles<string> = {}): VizFrame => ({ graph: { nodes: g.nodes, edges: g.edges, directed: true, roles }, note });

/** A practice graph with at least one group of two or more and at least two SCCs. */
function practiceGraph(rng: Rng, n: number): VizGraph {
  for (let tries = 0; tries < 30; tries++) {
    const g = randomSccGraph(rng, n);
    const { comps } = tarjanPlain(g);
    if (comps.length >= 2 && comps.some((c) => c.length >= 2)) return g;
  }
  return { nodes: layoutNodes(["A", "B", "C", "D"]), edges: [["A", "B"], ["B", "A"], ["B", "C"], ["C", "D"], ["D", "C"]], directed: true, weighted: false };
}

export default defineSim<State, VizGraph>({
  slug: "scc",
  title: "Strongly connected components",
  category: "graphs",
  summary: "Split a directed graph into groups that can all reach each other: Tarjan's one pass or Kosaraju's two.",
  intro:
    "Two nodes are in the same **strongly connected component** when each can reach the other along the arrows. Squash every SCC to a point and what's left is a DAG.\n\n**Tarjan** tags each node `index/low`: its visit number, and the lowest index it can climb back to. Dark nodes wait on the stack; when a node's low equals its index, it and everything above it on the stack form one SCC. **Kosaraju** records finish order (`f=`), reverses every arrow, and runs DFS again from the last to finish.",
  kind: "algorithm",
  keywords: ["scc", "tarjan", "kosaraju", "low link", "strongly connected", "condensation", "transpose graph"],
  complexity: [
    { label: "Time", value: "O(V + E)", note: "Tarjan: one DFS. Kosaraju: two DFS passes plus reversing the edges." },
    { label: "Space", value: "O(V) or O(V + E)", note: "Tarjan: O(V) for indexes, low-links and the stack. Kosaraju: O(V + E), because it also stores the reversed graph." },
    { label: "Output order", value: "Reverse topological (Tarjan)", note: "Kosaraju finds the SCCs in topological order instead." },
  ],
  input,
  init: (graph) => ({ graph }),
  view: (s) => graphFrame(s.graph, `${s.graph.nodes.length} nodes, ${s.graph.edges.length} arrows. Pick Tarjan or Kosaraju and run it.`),
  snapshot: (s) => formatGraph(s.graph),
  ops: [
    {
      id: "run",
      label: "Find SCCs",
      params: [
        {
          id: "method",
          label: "Method",
          kind: "choice",
          options: [
            { value: "tarjan", label: "Tarjan" },
            { value: "kosaraju", label: "Kosaraju" },
          ],
          default: "tarjan",
        },
      ],
      code: (p) => String(p.method),
      enabled: (s) => s.graph.nodes.length > 0,
      run(s, p) {
        const { frames, comps } = (p.method as Method) === "kosaraju" ? kosarajuFrames(s.graph) : tarjanFrames(s.graph);
        return { frames, state: s, result: `${comps.length} SCC${comps.length === 1 ? "" : "s"}: ${listOf(comps)}` };
      },
    },
  ],
  code: CODE,
  practice: [
    {
      id: "count",
      label: "How many SCCs",
      generate(rng, difficulty): VizQuestion {
        const g = practiceGraph(rng, difficulty === 1 ? 5 : difficulty === 2 ? 6 : 8);
        const { comps } = tarjanPlain(g);
        return {
          kind: "number",
          prompt: "How many strongly connected components does this graph have? A node that is in no cycle counts as one on its own.",
          answer: comps.length,
          explanation: `Group the nodes that can reach each other both ways: ${listOf(comps)}. That is ${comps.length} SCC${comps.length === 1 ? "" : "s"}.`,
          frame: graphFrame(g, "Follow the arrows."),
          data: { graph: formatGraph(g) },
        };
      },
    },
    {
      id: "component-of",
      label: "A node's SCC",
      generate(rng, difficulty): VizQuestion {
        const g = practiceGraph(rng, difficulty === 1 ? 5 : difficulty === 2 ? 7 : 8);
        const { comps } = tarjanPlain(g);
        const big = comps.filter((c) => c.length >= 2);
        const comp = difficulty === 3 && rng.chance(0.25) ? rng.pick(comps) : rng.pick(big);
        const x = rng.pick(comp);
        return {
          kind: "text",
          prompt: `List every node in the same SCC as **${x}**, including ${x}, in alphabetical order separated by spaces.`,
          answer: [comp.join(" ")],
          explanation:
            comp.length === 1
              ? `No other node can both reach ${x} and be reached from it, so ${x} is alone.`
              : `${comp.join(", ")} can each reach every other one along the arrows, and no other node can both reach ${x} and be reached back.`,
          frame: graphFrame(g, `The SCC of ${x}.`, { pivot: [x] }),
          data: { graph: formatGraph(g), node: x },
        };
      },
    },
    {
      id: "last-finish",
      label: "Kosaraju: who finishes last",
      generate(rng, difficulty): VizQuestion {
        const g = practiceGraph(rng, difficulty === 1 ? 5 : difficulty === 2 ? 6 : 8);
        const { order } = kosarajuPlain(g);
        const last = order[order.length - 1];
        return {
          kind: "pick",
          prompt: "In Kosaraju's first pass (DFS starting from nodes in alphabetical order, neighbours alphabetical), which node **finishes last**? Tap it.",
          answer: last,
          explanation: `The first pass finishes in the order ${order.join(" ")}. ${last} is last: it is the root of the last DFS tree started, so the second pass begins there.`,
          frame: graphFrame(g, "DFS from A first; restart from the next unvisited letter."),
          data: { graph: formatGraph(g) },
        };
      },
    },
    {
      id: "low-link",
      label: "Tarjan: a node's low-link",
      generate(rng, difficulty): VizQuestion {
        const g = practiceGraph(rng, difficulty === 1 ? 4 : difficulty === 2 ? 6 : 7);
        const { index, low } = tarjanPlain(g);
        const names = ids(g);
        // prefer a node whose low-link differs from its index: that is the interesting case
        const lower = names.filter((v) => low[v] < index[v]);
        const x = lower.length && (difficulty > 1 || rng.chance(0.7)) ? rng.pick(lower) : rng.pick(names);
        return {
          kind: "number",
          prompt: `Run Tarjan's algorithm (indexes start at 1, nodes and neighbours in alphabetical order). What is **low[${x}]** when visit(${x}) finishes?`,
          answer: low[x],
          explanation: `The indexes are ${names.map((v) => `${v}=${index[v]}`).join(", ")}. low[${x}] is the smallest index ${x} reaches through its DFS subtree plus one edge to a node still on the stack: ${low[x]}.`,
          frame: graphFrame(g, `low[${x}]?`, { pivot: [x] }),
          data: { graph: formatGraph(g), node: x },
        };
      },
    },
  ],
});
