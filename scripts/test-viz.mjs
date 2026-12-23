// Tests the Visual Lab's simulators (src/lib/viz/sims). For every sim: the generic contract (inputs, frames, determinism,
// practice questions), then the sim's own <slug>.test.ts, which checks invariants on random inputs against independent code.
//   node scripts/test-viz.mjs            all sims
//   node scripts/test-viz.mjs bst        one sim (or several: bst bfs)
// Plain TypeScript loaded through Node's type stripping plus the repo's resolve hook (scripts/ts-alias-hooks.mjs).
process.env.NODE_NO_WARNINGS = "1";
import { register } from "node:module";
import { existsSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
register(pathToFileURL(path.join(HERE, "ts-alias-hooks.mjs")).href);
const SRC = path.join(HERE, "..", "src");
const load = (p) => import(pathToFileURL(path.join(SRC, p)).href);

// the generated registry must match the files on disk
const gen = spawnSync(process.execPath, [path.join(HERE, "gen-viz-index.mjs"), "--check"], { encoding: "utf8" });
if (gen.status !== 0) {
  console.error(gen.stderr || gen.stdout);
  process.exit(1);
}

const { SIMS, SIM_FILES } = await load("lib/viz/sims/index.gen.ts");
const { VIZ_CATEGORY_IDS } = await load("lib/viz/categories.ts");
const { runOp, initFromText, paramOptions, paramDefault, fieldValue, codeKey } = await load("lib/viz/run.ts");
const { createRng } = await load("lib/viz/rng.ts");
const { questionProblems, checkPractice, normalizeText } = await load("lib/viz/practice.ts");
const { checkVizLab, stableJson } = await load("lib/viz/goals.ts");
const { numbersInput, graphInput, pointsInput, recordsInput, eventsInput, keyHash } = await load("lib/viz/input.ts");
const { traceProblems, resolveFrames, pickTarget, pickNoun, nodeLabel, tagsFor } = await load("learn/widgets/iv/model.ts");
const { axisText, axisTicks, blockNumbers, laneGroups, markerSlot, placeBars, tickLabels } = await load("learn/widgets/iv/lanes.ts");
const { edgeEnds, outlineDist } = await load("learn/widgets/iv/layout.ts");
const { vizLabProblems } = await load("learn/widgets/viz/model.ts");
const { parseBlanks, blanksProblems, blankIsRight } = await load("learn/blanks.ts");

const only = process.argv.slice(2);
const failures = [];
let checks = 0;
const fail = (where, msg) => failures.push(`${where}: ${msg}`);
const check = (where, cond, msg) => {
  checks++;
  if (!cond) fail(where, msg);
};
const seeds = (n) => Array.from({ length: n }, (_, i) => i + 1);

// ── the shared helpers ──
if (!only.length) {
  const W = "helpers";
  const nums = numbersInput({ minLen: 2, maxLen: 4, min: 0, max: 9, distinct: true, default: "1, 2" });
  check(W, nums.parse("3, 1 2").ok, "numbers: commas and spaces both separate");
  check(W, !nums.parse("1, 1").ok, "numbers: distinct rejects repeats");
  check(W, !nums.parse("1, 10").ok, "numbers: max is enforced");
  check(W, !nums.parse("1, 2.5").ok, "numbers: whole numbers only");
  check(W, !nums.parse("1").ok, "numbers: minLen is enforced");
  const g = graphInput({ directed: false, weighted: true, default: "A-B:2" });
  const pg = g.parse("A-B:2, B-C 3\nD\nA@10/20");
  check(W, pg.ok && pg.value.nodes.length === 4 && pg.value.edges.length === 2 && pg.value.nodes[0].x === 10, "graph: weights, lone nodes and positions parse");
  check(W, !g.parse("A-A").ok && !g.parse("A-B, B-A").ok && !g.parse("A=B").ok, "graph: loops, duplicates and junk are rejected");
  check(W, !graphInput({ directed: false, weighted: false, default: "" }).parse("A-B:3").ok, "graph: weights are rejected on an unweighted graph");
  check(W, pointsInput({ default: "" }).parse("1 2, 3 4").ok, "points parse");
  // Random's default length stays inside tiny limits, and single-number help reads naturally
  for (const [lo, hi] of [[1, 1], [2, 2], [1, 3], [0, 4], [5, 5]]) {
    const spec = numbersInput({ minLen: lo, maxLen: hi, default: "1" });
    for (const s of seeds(20)) check(W, spec.parse(spec.random(createRng(s))).ok, `numbers: random parses for minLen ${lo}, maxLen ${hi}`);
  }
  check(W, numbersInput({ minLen: 1, maxLen: 1, default: "1" }).help.startsWith("One whole number from"), "numbers: one-number help says \"One whole number\"");
  // random points keep their spacing (in drawn units), so circles never overlap
  const pts = pointsInput({ minPoints: 12, maxPoints: 12, default: "" });
  for (const s of seeds(30)) {
    const r = pts.parse(pts.random(createRng(s)));
    const ok = r.ok && r.value.every((p, i) => r.value.every((q, j) => i === j || Math.hypot(p.x - q.x, (p.y - q.y) * 0.62) >= 9));
    check(W, ok, `points: random points for seed ${s} are spread out`);
  }
  // a picked option that is gone falls back to the default; one that is still there stays
  const fileParam = { id: "file", label: "File", kind: "choice", options: (st) => st.map((v) => ({ value: v, label: v })), default: (st) => st[0] };
  check(W, fieldValue(fileParam, ["f1"], "f2") === "f1" && fieldValue(fileParam, ["f1", "f2"], "f2") === "f2", "fields: a picked option that is gone falls back to the default");
  // frames: null clears a carried-over picture; labels, string edge labels, self-loops and grid roles validate
  const cleared = resolveFrames([{ array: [1, 2], graph: { nodes: [{ id: "a", x: 1, y: 1 }] }, note: "a" }, { array: null, graph: null, note: "b" }, { note: "c" }]);
  check(W, cleared[1].array === undefined && cleared[1].graph === undefined && cleared[2].array === undefined && cleared[0].array?.length === 2, "frames: null clears array and graph from that frame on");
  check(W, traceProblems({ frames: [{ graph: { nodes: [{ id: "n1", x: 10, y: 10, label: "5" }, { id: "n2", x: 50, y: 10, label: "5" }], edges: [["n1", "n2", "2/5"], ["n2", "n2"]] }, note: "x" }] }).length === 0, "frames: labels, string edge labels and self-loops are valid");
  check(W, traceProblems({ frames: [{ grid: [[1, 2]], cells: [{ r: 0, c: 0, role: "found" }, { r: 0, c: 1, tone: "done", role: "removed" }], note: "x" }] }).length === 0, "frames: grid cells take roles");
  check(W, traceProblems({ frames: [{ grid: [[1]], cells: [{ r: 0, c: 0 }], note: "x" }, { grid: [[1]], cells: [{ r: 0, c: 0, role: "bogus" }], note: "y" }] }).length === 2, "frames: a cell needs a tone or a known role");
  check(W, traceProblems({ frames: [{ graph: { nodes: [{ id: "a", x: 1, y: 1 }, { id: "a", x: 2, y: 2 }] }, note: "x" }] }).length === 1, "frames: graph node ids must be unique");

  // records and events
  const rec = recordsInput({ default: "ana:5", maxKeys: 2, maxLen: 4 });
  const pr = rec.parse("ana:5, bo\nana : 2");
  check(W, pr.ok && pr.value.length === 3 && pr.value[1].value === 1 && pr.value[2].id === "r3" && pr.value[2].key === "ana", "records: keys, default values and ids parse");
  for (const text of ["", "ana:5:2", "ana:99", "5:ana", "a, b, c", "a, a, a, a, a", "verylongkey:1", "ana@5"]) check(W, !rec.parse(text).ok, `records: ${JSON.stringify(text)} is rejected`);
  const ev = eventsInput({ default: "ana@5", max: 30 });
  check(W, ev.parse("ana@5, bo@30, ana@0").ok && !ev.parse("ana").ok && !ev.parse("ana@31").ok && !ev.parse("ana:5").ok, "events: need a time in range");
  for (const s of seeds(40)) check(W, rec.parse(rec.random(createRng(s))).ok && ev.parse(ev.random(createRng(s))).ok && recordsInput({ default: "", minLen: 1, maxLen: 1 }).parse(recordsInput({ default: "", minLen: 1, maxLen: 1 }).random(createRng(s))).ok, `records and events: random parses for seed ${s}`);
  check(W, keyHash("tea") === 26 && keyHash("a1") === 2, "keyHash adds up letter positions");
  check(W, stableJson(tagsFor(["b", "a", "b", "c", "d", "e", "f", "g"])) === stableJson({ b: 1, a: 2, c: 3, d: 4, e: 5, f: 6, g: undefined }), "tagsFor: first six keys, never a repeat");

  // lanes: carry-over, partial updates, null, picks and problems
  const block = (id, more = {}) => ({ id, label: id, ...more });
  const two = [{ id: "p0", label: "P0", items: [block("a"), block("b")] }, { id: "p1", label: "P1", items: [] }];
  const lf = resolveFrames([{ lanes: { lanes: two, numbered: true, roles: { swap: ["a"] } }, note: "1" }, { note: "2" }, { lanes: { items: { p1: [block("b")], p0: [block("a")] }, active: ["p1"] }, note: "3" }, { lanes: null, note: "4" }, { note: "5" }]);
  check(W, lf[1].lanes.lanes === two && lf[1].lanes.numbered === true && lf[1].lanes.roles === undefined, "lanes: structure carries over, marks do not");
  check(W, lf[2].lanes.lanes[1].items[0].id === "b" && lf[2].lanes.lanes[1].label === "P1" && lf[0].lanes.lanes[1].items.length === 0, "lanes: items replaces the blocks of the lanes it names");
  check(W, lf[3].lanes === undefined && lf[4].lanes === undefined, "lanes: null clears them from that frame on");
  const ax = resolveFrames([{ lanes: { lanes: [], axis: { from: 0, to: 9 } }, note: "1" }, { lanes: { lanes: two }, note: "2" }, { lanes: { axis: null }, note: "3" }]);
  check(W, ax[1].lanes.axis?.to === 9 && ax[2].lanes.axis === undefined && ax[2].lanes.lanes.length === 2, "lanes: the axis carries over until null");
  const laneP = (lanes, pick) => traceProblems({ frames: [{ lanes, note: "x", ...(pick ? { pick: { prompt: "?", answer: pick } } : {}) }] });
  check(W, laneP({ lanes: two, markers: [{ lane: "p0", at: 2, label: "log end" }, { lane: "p1", at: 0, label: "start" }], badges: { p0: "lag 2", a: "new" }, roles: { found: ["p1"] } }, "p1").length === 0, "lanes: a good frame passes");
  for (const [why, l, n = 1] of [
    ["a repeated id", { lanes: [{ id: "p", label: "P", items: [block("p")] }] }],
    ["a bad tag", { lanes: [{ id: "p", label: "P", items: [block("a", { tag: 7 })] }] }],
    ["numbers that go down", { lanes: [{ id: "p", label: "P", items: [block("a", { at: 4 }), block("b", { at: 4 })] }] }],
    ["a length without an axis", { lanes: [{ id: "p", label: "P", items: [block("a", { len: 2 })] }] }],
    ["a block without a place on the axis", { axis: { from: 0, to: 9 }, lanes: [{ id: "p", label: "P", items: [block("a")] }] }],
    ["a block past the axis", { axis: { from: 0, to: 9 }, lanes: [{ id: "p", label: "P", items: [block("a", { at: 8, len: 2 })] }] }],
    ["a marker past the end", { lanes: two, markers: [{ lane: "p0", at: 3, label: "x" }] }],
    ["a marker without a lane", { lanes: two, markers: [{ at: 1, label: "x" }] }],
    ["an unlisted group", { lanes: [{ id: "p", label: "P", group: "B", items: [] }], groups: ["A"] }],
    ["an unknown id in items", { lanes: two, items: { p9: [] } }],
    ["an unknown role id", { lanes: two, roles: { found: ["zz"] } }],
    ["a long badge", { lanes: two, badges: { a: "much too long" } }],
  ]) check(W, laneP(l).length === n, `lanes: ${why} is a problem (${laneP(l)})`);
  const pf = (answer) => resolveFrames([{ lanes: { lanes: two }, tables: { tables: [{ id: "t", title: "t", columns: ["id"], rows: [{ id: "r1", cells: [7] }] }] }, note: "x", pick: { prompt: "?", answer } }])[0];
  check(W, pickTarget(pf("p1")) === "lanes" && pickNoun(pf("p1")) === "lane" && pickNoun(pf("a")) === "block" && pickNoun(pf("r1")) === "row" && pickTarget(pf("zz")) === null, "picks: lanes, blocks and rows are told apart");
  check(W, nodeLabel(pf("a"), "a") === "a (P0)" && nodeLabel(pf("r1"), "r1") === "the row 7", "picks: answers read as words");
  check(W, stableJson(blockNumbers([block("a", { at: 3 }), block("b"), block("c", { at: 9 })])) === "[3,4,9]" && markerSlot([block("a", { at: 3 }), block("c", { at: 9 })], 5) === 1 && markerSlot([block("a")], 1) === 1, "lanes: numbers and marker places");
  check(W, laneGroups([{ id: "a", group: "X" }, { id: "b" }, { id: "c", group: "X" }], undefined).length === 2 && laneGroups([], ["A", "B"]).length === 2, "lanes: groups gather their lanes and may be empty");
  check(W, axisTicks({ from: 0, to: 60 }).map((x) => x[0]).join() === "0,20,40,60" && tickLabels({ from: 0, to: 60, unit: "min" }, 300, 6).at(-1).label === "60 min", "lanes: round ticks, the unit on the last");
  // graph edges end at the node's real outline: circles as before, pills at their flat or round end
  {
    const circ = (x, y) => ({ x, y, hw: 4.6, hh: 4.6 });
    const pill = (x, y) => ({ x, y, hw: 12, hh: 4.6 });
    const near = (a, b) => Math.abs(a - b) < 1e-9;
    const c = edgeEnds(circ(0, 0), circ(30, 0), true);
    check(W, near(c.x2, 30 - 4.6 - 0.6) && near(c.y2, 0), "edges: a directed edge into a circle ends R + 0.6 short, as before");
    const p = edgeEnds(circ(0, 0), pill(40, 0), true);
    check(W, near(p.x2, 40 - 12 - 0.6), "edges: a sideways edge into a pill ends at its flat end");
    const v = edgeEnds(circ(40, 0), pill(40, 20), true);
    check(W, near(v.y2, 20 - 4.6 - 0.6), "edges: a vertical edge into a pill ends at its top");
    check(W, near(outlineDist(12, 4.6, 0, 1), 4.6) && near(outlineDist(12, 4.6, 1, 0), 12), "edges: outline distance of a pill");
    const u = edgeEnds(circ(0, 0), pill(40, 0), false);
    check(W, u.x1 === 0 && u.x2 === 40 && near(u.mid.x, (4.6 + 28) / 2), "edges: undirected edges stay centre to centre, the label sits mid-way in the visible part");
    const t = edgeEnds(pill(0, 0), pill(20, 0), true);
    check(W, Math.hypot(t.x2 - t.x1, t.y2 - t.y1) >= 1.9 && t.x2 > t.x1, "edges: nodes that nearly touch keep a visible stub");
    const back = edgeEnds(pill(40, 0), circ(0, 0), true);
    check(W, near(back.x2, 4.6 + 0.6), "edges: a reverse edge ends short of the circle too");
  }
  check(W, axisTicks({ from: 0, to: 30, clock: "23:50" }).map((x) => x[1]).join() === "23:50,00:00,00:10,00:20" && axisText({ from: 0, to: 30, clock: "12:00" }, 22) === "12:22" && axisText({ from: 0, to: 9, unit: "s" }, 4) === "4 s", "lanes: clock axes write times of day");
  for (const s of seeds(60)) {
    const rng = createRng(s);
    const items = Array.from({ length: rng.int(1, 9) }, (_, i) => ({ id: `i${i}`, label: "x".repeat(rng.int(1, 8)), at: rng.int(0, 50), ...(rng.chance(0.6) ? { len: rng.int(1, 10) } : {}) }));
    const { bars, rows } = placeBars(items, { from: 0, to: 60 }, 280, (it) => it.label.length * 7.3 + 10);
    const span = (b) => { const w = b.item.label.length * 7.3 + 10; return b.label === "left" ? [b.x - w, b.x + b.w] : b.label === "right" ? [b.x, b.x + b.w + w] : [b.x, b.x + b.w]; };
    check(W, bars.every((a, i) => a.row < rows && bars.every((b, j) => j <= i || a.row !== b.row || span(a)[1] <= span(b)[0] + 0.51 || span(b)[1] <= span(a)[0] + 0.51)), `lanes: bars and their labels never overlap (seed ${s})`);
    check(W, bars.every((b) => span(b)[0] >= -5.01 && span(b)[1] <= 285.01), `lanes: bars and their labels stay on the track (seed ${s})`);
  }

  // tables
  const tb = (rows, more = {}) => ({ tables: [{ id: "t", title: "orders", columns: ["id", "city"], rows }], ...more });
  const row = (id, ...cells) => ({ id, cells });
  const tabP = (tables) => traceProblems({ frames: [{ tables, note: "x" }] });
  check(W, tabP(tb([row("a", 1, null), row("b", 2, "Oslo")], { struck: ["a"], done: ["b"], cells: [{ row: "a", col: "city", role: "swap" }, { row: "b", col: 0, role: "found" }], badges: { b: "late" }, roles: { swap: ["b"] } })).length === 0, "tables: a good frame passes");
  const tf = resolveFrames([{ tables: tb([row("a", 1, null)], { struck: ["a"] }), note: "1" }, { tables: { rows: { t: [row("b", 2, "Oslo")] } }, note: "2" }, { note: "3" }, { tables: null, note: "4" }]);
  check(W, tf[1].tables.tables[0].rows[0].id === "b" && tf[1].tables.tables[0].title === "orders" && tf[1].tables.struck === undefined && tf[2].tables.tables[0].rows[0].id === "b" && tf[3].tables === undefined && tf[0].tables.tables[0].rows[0].id === "a", "tables: rows replaces, structure carries, null clears");
  for (const [why, x] of [
    ["a repeated row id", tb([row("a", 1, 2), row("a", 1, 2)])],
    ["a short row", tb([row("a", 1)])],
    ["an unknown column", tb([row("a", 1, 2)], { cells: [{ row: "a", col: "town", role: "found" }] })],
    ["an unknown struck row", tb([], { struck: ["z"] })],
    ["an unknown table", tb([], { rows: { u: [] } })],
  ]) check(W, tabP(x).length === 1, `tables: ${why} is a problem (${tabP(x)})`);

  check(W, normalizeText(" 1, 2;3  ") === "1 2 3", "practice: text answers normalise separators");
  check(W, checkPractice({ kind: "text", answer: ["a b"], prompt: "?", explanation: "x" }, "A,  B"), "practice: text answers are case-insensitive");
  check(W, checkVizLab({ ran: ["insert"], snapshot: { b: 1, a: [2] }, practiceCorrect: 2 }, { ran: "insert", stateEquals: { a: [2], b: 1 }, practiceCorrect: 2 }), "goals: all keys hold");
  check(W, !checkVizLab({ ran: [], snapshot: null, practiceCorrect: 0 }, { ran: "insert" }), "goals: ran fails before the op ran");
  check(W, !checkVizLab({ ran: ["x"], snapshot: null, practiceCorrect: 0 }, {}), "goals: an empty goal never passes");

  // the viz-lab lesson widget's validator
  const good = { sim: "bst", input: "50, 30", ops: [{ op: "insert", params: { x: 70 } }], allow: ["insert", "find"] };
  check(W, vizLabProblems(good, { stateEquals: [50, 30, 70] }, SIMS).length === 0, `viz-lab: a good widget passes (${vizLabProblems(good, { stateEquals: [50, 30, 70] }, SIMS)})`);
  check(W, vizLabProblems({ sim: "nope" }, null, SIMS).length === 1, "viz-lab: unknown sims are reported");
  check(W, vizLabProblems({ sim: "bst", input: "1, 1" }, null, SIMS).length === 1, "viz-lab: bad input is reported");
  check(W, vizLabProblems({ sim: "bst", ops: [{ op: "insrt" }, { op: "insert", params: { x: 500 } }, { op: "insert", params: { y: 1 } }] }, null, SIMS).length === 3, "viz-lab: unknown ops, out-of-range and unknown params are reported");
  check(W, vizLabProblems({ sim: "bst", allow: ["insert"] }, { ran: "delete" }, SIMS).length === 1, "viz-lab: a goal op outside allow is reported");
  check(W, vizLabProblems({ sim: "bst" }, { solved: true }, SIMS).length === 1, "viz-lab: unknown goal keys are reported");
  check(W, vizLabProblems({ sim: "bst", practice: ["x"] }, { practiceCorrect: 0 }, SIMS).length === 2, "viz-lab: unknown practice ids and a zero practice goal are reported");

  // blanks questions
  const b1 = parseBlanks("for ___ in range(___):\n    print(i)");
  check(W, b1.slots === 2 && b1.problems.length === 0 && b1.lines[0].length === 5, "blanks: ___ slots are numbered left to right");
  const b2 = parseBlanks("x = {{1}} + {{0}}");
  check(W, b2.slots === 2 && b2.problems.length === 0 && b2.lines[0][1].slot === 1, "blanks: {{n}} slots keep their numbers");
  check(W, parseBlanks("a ___ {{0}}").problems.length > 0 && parseBlanks("x = {{1}}").problems.length > 0 && parseBlanks("no blanks").problems.length > 0, "blanks: mixed styles, gaps and no blanks are problems");
  check(W, blankIsRight(["len(xs)"], "  len(xs) ") && !blankIsRight(["True"], "true"), "blanks: answers are trimmed but case-sensitive");
  const same = [["p + 1", "p+1"], ["start >= last_end", "start>=last_end"], ["dp[i - 1][j - 1] + 1", "dp[i-1][j-1]+1"], ["x == -1", "x==-1"], ["f(a, b)", "f( a,b )"], ["not in", " not  in "]];
  for (const [a, b] of same) check(W, blankIsRight([a], b), `blanks: "${b}" is "${a}" (spacing around operators doesn't matter)`);
  const differ = [["not in", "notin"], ["<=", "< ="], ["-=", "- ="], ["a - -b", "a--b"], ["2 x", "2x"], ["'a b'", "'a  b'"], ['", ".join(x)', '",".join(x)'], ["p + 1", "p - 1"]];
  for (const [a, b] of differ) check(W, !blankIsRight([a], b), `blanks: ${b} is not ${a} (words, operators and quoted text keep their spacing)`);
  const q = { type: "blanks", code: "for ___ in ___:", answers: [["i"], ["xs"]], options: ["i", "xs", "j"], hint: "Name the loop variable, then the list." };
  check(W, blanksProblems(q).length === 0, `blanks: a good question passes (${blanksProblems(q)})`);
  check(W, blanksProblems({ ...q, hint: undefined }).length === 1, "blanks: a hint is required");
  check(W, blanksProblems({ ...q, options: ["i"] }).length === 1, "blanks: the word bank must hold every answer");
  check(W, blanksProblems({ ...q, answers: [["i"]] }).length === 1, "blanks: one answer list per blank");
}

// ── per sim ──
const SLUG = /^[a-z][a-z0-9-]*$/;
const randomParams = (op, state, rng) => {
  const out = {};
  for (const p of op.params ?? []) {
    if (rng.chance(0.4)) continue; // leave it to the default
    if (p.kind === "number") out[p.id] = rng.int(p.min ?? 0, p.max ?? 99);
    else if (p.kind === "choice") {
      const opts = paramOptions(p, state);
      if (opts.length) out[p.id] = rng.pick(opts).value;
    } else if (p.kind === "toggle") out[p.id] = rng.chance(0.5);
    else out[p.id] = paramDefault(p, state);
  }
  return out;
};

for (const sim of SIMS) {
  if (only.length && !only.includes(sim.slug)) continue;
  const W = sim.slug;
  const t0 = Date.now();
  // metadata
  check(W, SLUG.test(sim.slug), "slug must be lowercase letters, digits and dashes");
  check(W, SIM_FILES[sim.slug]?.endsWith(`/${sim.slug}.ts`), `the file must be named ${sim.slug}.ts`);
  check(W, SIM_FILES[sim.slug]?.startsWith(`${sim.category}/`), `the file must live in the "${sim.category}" folder (its category)`);
  check(W, VIZ_CATEGORY_IDS.includes(sim.category), `unknown category "${sim.category}"`);
  check(W, sim.kind === "structure" || sim.kind === "algorithm", 'kind must be "structure" or "algorithm"');
  check(W, typeof sim.title === "string" && sim.title.length > 0 && sim.title.length <= 40, "title must be 1-40 characters");
  check(W, typeof sim.summary === "string" && sim.summary.length >= 20 && sim.summary.length <= 110, "summary must be one line of 20-110 characters");
  check(W, typeof sim.intro === "string" && sim.intro.length >= 80, "intro must explain what you're seeing (80+ characters)");
  check(W, Array.isArray(sim.complexity) && sim.complexity.length > 0 && sim.complexity.every((r) => r.label && r.value), "complexity needs rows with a label and a value");
  check(W, sim.ops.length > 0, "needs at least one op");
  check(W, new Set(sim.ops.map((o) => o.id)).size === sim.ops.length && sim.ops.every((o) => SLUG.test(o.id)), "op ids must be unique, lowercase, a-z and dashes");
  for (const op of sim.ops) if (typeof op.code !== "function") check(W, sim.code[op.code ?? op.id], `op "${op.id}" has no code listing "${op.code ?? op.id}"`);
  for (const [k, lines] of Object.entries(sim.code)) check(W, Array.isArray(lines) && lines.length > 0 && lines.every((l) => typeof l === "string" && l.length <= 60), `code "${k}" must be lines of at most 60 characters`);
  check(W, sim.practice.length > 0, "needs at least one practice generator");
  check(W, new Set(sim.practice.map((p) => p.id)).size === sim.practice.length, "practice ids must be unique");

  // input
  const texts = [sim.input.default, ...sim.input.presets.map((p) => p.text)];
  for (const [i, text] of texts.entries()) check(W, sim.input.parse(text).ok, `${i === 0 ? "the default input" : `preset "${sim.input.presets[i - 1].label}"`} does not parse: ${sim.input.parse(text).error}`);
  for (const s of seeds(60)) {
    const text = sim.input.random(createRng(s));
    check(W, text === sim.input.random(createRng(s)), `random input is not deterministic for seed ${s}`);
    const parsed = sim.input.parse(text);
    check(W, parsed.ok, `random input for seed ${s} does not parse: ${JSON.stringify(text)} (${parsed.error})`);
    if (parsed.ok) texts.push(text);
  }

  // views and op runs
  const lang = sim.lang ?? "text";
  const validate = (where, frames) => {
    for (const p of traceProblems({ frames, lang })) {
      fail(W, `${where}: ${p}`);
      break;
    }
    checks++;
  };
  for (const text of texts.slice(0, 1 + sim.input.presets.length)) {
    const init = initFromText(sim, text);
    if (init.ok) validate(`view of ${JSON.stringify(text.slice(0, 40))}`, [sim.view(init.state)]);
  }
  let runs = 0;
  let refused = 0;
  for (const [ti, text] of texts.entries()) {
    const rng = createRng(1000 + ti);
    const init = initFromText(sim, text);
    if (!init.ok) continue;
    let state = init.state;
    const steps = sim.kind === "structure" ? 12 : sim.ops.length * 2;
    for (let k = 0; k < steps; k++) {
      const op = sim.kind === "structure" ? rng.pick(sim.ops) : sim.ops[k % sim.ops.length];
      const from = sim.kind === "structure" ? state : init.state;
      const params = randomParams(op, from, rng);
      const before = stableJson(from);
      const out = runOp(sim, from, op.id, params);
      check(W, stableJson(from) === before, `op "${op.id}" mutated the state it was given (input ${JSON.stringify(text.slice(0, 40))})`);
      if (out.error) {
        refused++;
        continue;
      }
      runs++;
      const where = `op "${op.id}" ${JSON.stringify(out.params)} on ${JSON.stringify(text.slice(0, 40))}`;
      check(W, out.frames.length > 0, `${where}: no frames`);
      check(W, out.frames[0].code?.length > 0, `${where}: the first frame has no code listing (code key "${codeKey(op, out.params)}")`);
      validate(where, out.frames);
      const again = runOp(sim, from, op.id, params);
      check(W, stableJson(again.frames) === stableJson(out.frames) && stableJson(again.state) === stableJson(out.state), `${where}: not deterministic`);
      check(W, (() => { try { JSON.stringify(out.frames); return true; } catch { return false; } })(), `${where}: frames must be JSON`);
      if (sim.snapshot) check(W, (() => { try { JSON.stringify(sim.snapshot(out.state)); return true; } catch { return false; } })(), `${where}: snapshot must be JSON`);
      if (sim.kind === "structure") state = out.state;
    }
  }
  check(W, runs > 0, `no op ever ran without an error (${refused} refused)`);

  // an empty text param is a value, not "use the default": every op must refuse it cleanly or draw valid frames
  {
    const init = initFromText(sim, sim.input.default);
    if (init.ok) {
      for (const op of sim.ops) {
        for (const p of op.params ?? []) {
          if (p.kind !== "text") continue;
          const where = `op "${op.id}" with an empty "${p.id}"`;
          let out;
          try {
            out = runOp(sim, init.state, op.id, { [p.id]: "" });
          } catch (e) {
            fail(W, `${where} threw ${e.message}`);
            continue;
          }
          check(W, Boolean(out.error) || out.frames.length > 0, `${where}: neither refused nor drew a frame`);
          if (!out.error) validate(where, out.frames);
        }
      }
    }
  }

  // practice
  for (const gen of sim.practice) {
    for (const d of [1, 2, 3]) {
      for (const s of seeds(40)) {
        const where = `practice "${gen.id}" difficulty ${d} seed ${s}`;
        let q;
        try {
          q = gen.generate(createRng(s), d);
        } catch (e) {
          fail(W, `${where}: threw ${e.message}`);
          break;
        }
        const problems = questionProblems(q);
        check(W, problems.length === 0, `${where}: ${problems[0]}`);
        check(W, stableJson(gen.generate(createRng(s), d)) === stableJson(q), `${where}: not deterministic`);
        // the stated answer passes the checker (catches answers in the wrong shape)
        const response = q.kind === "text" ? (Array.isArray(q.answer) ? q.answer[0] : q.answer) : q.kind === "number" ? String(q.answer) : q.answer;
        check(W, checkPractice(q, response), `${where}: its own answer does not pass checkPractice`);
      }
    }
  }

  // the sim's own invariants
  const testFile = path.join(SRC, "lib", "viz", "sims", SIM_FILES[sim.slug].replace(/\.ts$/, ".test.ts"));
  if (!existsSync(testFile)) fail(W, `missing its own test file ${path.relative(path.join(HERE, ".."), testFile)}`);
  else {
    const kit = {
      sim,
      rng: createRng,
      seeds,
      check: (cond, msg) => check(W, cond, msg),
      equal: (a, b, msg) => check(W, stableJson(a) === stableJson(b), `${msg}: got ${stableJson(a).slice(0, 200)}, expected ${stableJson(b).slice(0, 200)}`),
      init: (text) => {
        const r = initFromText(sim, text);
        if (!r.ok) throw new Error(`input ${JSON.stringify(text)} does not parse: ${r.error}`);
        return r.state;
      },
      run: (state, opId, params = {}, allowError = false) => {
        const out = runOp(sim, state, opId, params);
        if (out.error && !allowError) check(W, false, `op "${opId}" ${JSON.stringify(params)} refused: ${out.error}`);
        if (!out.error) validate(`op "${opId}" ${JSON.stringify(params)}`, out.frames);
        return out;
      },
      questions: (id, d, count) => {
        const gen = sim.practice.find((p) => p.id === id);
        if (!gen) throw new Error(`no practice generator "${id}"`);
        return seeds(count).map((s) => gen.generate(createRng(7000 + s), d));
      },
    };
    try {
      const mod = await import(pathToFileURL(testFile).href);
      await mod.default(kit);
    } catch (e) {
      fail(W, `its test file threw: ${e.stack ?? e}`);
    }
  }
  console.log(`  ${sim.slug}: ${runs} runs, ${sim.practice.length} practice generators (${Date.now() - t0} ms)`);
}

if (only.length && !SIMS.some((s) => only.includes(s.slug))) failures.push(`no sim with slug ${only.join(", ")}`);
for (const f of failures.slice(0, 80)) console.log("FAIL ", f);
if (failures.length > 80) console.log(`… and ${failures.length - 80} more`);
console.log(`\ntest:viz ${checks - failures.length}/${checks} checks passed, ${failures.length} failed`);
process.exit(failures.length ? 1 : 0);
