import { resolveFrames } from "../../../../learn/widgets/iv/model.ts";
import type { VizTestKit } from "../../testkit.ts";

/**
 * Checked against a plain graph model written here: shortest distances by Floyd-Warshall, and a build that is simulated
 * by repeated passes over the models. Never through the sim's own helpers.
 */

type Edge = [string, string];
const parseEdges = (text: string): { names: string[]; edges: Edge[] } => {
  const names: string[] = [];
  const edges: Edge[] = [];
  for (const item of text.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean)) {
    const chain = item.split(">").map((s) => s.trim());
    for (const n of chain) if (!names.includes(n)) names.push(n);
    for (let i = 1; i < chain.length; i++) edges.push([chain[i - 1], chain[i]]);
  }
  return { names, edges };
};

/** dist[a][b]: number of edges on the shortest path a to b, or Infinity. */
function distances(names: string[], edges: Edge[]) {
  const d: Record<string, Record<string, number>> = {};
  for (const a of names) {
    d[a] = {};
    for (const b of names) d[a][b] = a === b ? 0 : Infinity;
  }
  for (const [a, b] of edges) d[a][b] = 1;
  for (const k of names) for (const i of names) for (const j of names) if (d[i][k] + d[k][j] < d[i][j]) d[i][j] = d[i][k] + d[k][j];
  return d;
}

const up = (d: ReturnType<typeof distances>, names: string[], x: string, n: number) => names.filter((y) => d[y][x] < Infinity && d[y][x] <= n);
const down = (d: ReturnType<typeof distances>, names: string[], x: string, n: number) => names.filter((y) => d[x][y] < Infinity && d[x][y] <= n);
/** How dbt's --select names a node: sources need source:raw.<table>. */
const ref = (n: string) => (n.startsWith("raw_") ? n.replace("raw_", "source:raw.") : n);
const sorted = (xs: Iterable<string>) => [...new Set(xs)].sort();

/** A build by passes: a model is skipped when a selected parent model failed or was skipped. */
function build(names: string[], edges: Edge[], picked: string[], breaks: string, how: string, defer: boolean) {
  const models = picked.filter((n) => !n.startsWith("raw_"));
  const out: Record<string, string> = {};
  const parents = (n: string) => edges.filter(([, b]) => b === n).map(([a]) => a);
  let progress = true;
  while (progress) {
    progress = false;
    for (const m of models) {
      if (out[m]) continue;
      const need = parents(m).filter((p) => models.includes(p));
      if (need.some((p) => !out[p])) continue;
      progress = true;
      if (need.some((p) => ["testfail", "modelfail", "missing", "skipped"].includes(out[p]))) out[m] = "skipped";
      else if (!defer && parents(m).some((p) => !p.startsWith("raw_") && !picked.includes(p))) out[m] = "missing";
      else if (m === breaks) out[m] = how === "model" ? "modelfail" : how === "test" ? "testfail" : "warn";
      else out[m] = "ok";
    }
  }
  return out;
}

export default function test(t: VizTestKit) {
  for (const seed of t.seeds(120)) {
    const rng = t.rng(seed);
    const text = t.sim.input.random(rng);
    const { names, edges } = parseEdges(text);
    const d = distances(names, edges);
    const state = t.init(text);
    const models = names.filter((n) => !n.startsWith("raw_"));
    const x = rng.pick(models);
    const y = rng.pick(names);

    // selectors against distances
    const cases: [string, string[]][] = [
      [`+${x}`, up(d, names, x, Infinity)],
      [`${x}+`, down(d, names, x, Infinity)],
      [`+${x}+`, [...up(d, names, x, Infinity), ...down(d, names, x, Infinity)]],
      [`2+${x}`, up(d, names, x, 2)],
      [`${x}+1`, down(d, names, x, 1)],
      [`1+${x}+2`, [...up(d, names, x, 1), ...down(d, names, x, 2)]],
      [x, [x]],
      [`@${x}`, (() => { const D = down(d, names, x, Infinity); return names.filter((n) => D.some((q) => d[n][q] < Infinity)); })()],
      [`${x}+,+${ref(y)}`, names.filter((n) => d[x][n] < Infinity && d[n][y] < Infinity)],
      [`${x}+ +${ref(y)}`, [...down(d, names, x, Infinity), ...up(d, names, y, Infinity)]],
    ];
    for (const [selector, want] of cases) {
      const out = t.run(state, "select", { selector, exclude: "", changed: "" });
      t.equal(out.result, `${sorted(want).length} nodes selected`.replace("1 nodes", "1 node"), `${text}: select ${selector}`);
      const frames = resolveFrames(out.frames);
      const found = frames.at(-1)!.graph!.roles?.found ?? [];
      t.equal(sorted(found), sorted(want), `${text}: ${selector} marks the nodes`);
    }
    // exclude and state:modified
    const ex = t.run(state, "select", { selector: `+${x}`, exclude: x, changed: "" });
    t.equal(ex.result, `${sorted(up(d, names, x, Infinity)).length - 1} nodes selected`.replace("1 nodes", "1 node"), `${text}: exclude removes ${x}`);
    const st = t.run(state, "select", { selector: "state:modified+", exclude: "", changed: x });
    t.equal(st.result, `${sorted(down(d, names, x, Infinity)).length} nodes selected`.replace("1 nodes", "1 node"), `${text}: state:modified+ from ${x}`);

    // builds
    for (const how of ["test", "warn", "model"]) {
      for (const defer of [false, true]) {
        const sel = rng.pick(["", `${x}+`, `+${x}`, "state:modified+"]);
        const changed = sel === "state:modified+" ? x : "";
        const picked = sel === "" ? names : sel === `${x}+` ? down(d, names, x, Infinity) : sel === `+${x}` ? up(d, names, x, Infinity) : down(d, names, x, Infinity);
        const breaks = rng.pick(models);
        const W = `${text}: build ${sel || "all"} breaks ${breaks} ${how} defer ${defer}`;
        const out = t.run(state, "build", { selector: sel, changed, breaks, how, defer });
        const want = build(names, edges, picked, breaks, how, defer);
        const n = Object.values(want);
        const passed = n.filter((o) => o === "ok" || o === "warn").length;
        const failed = n.filter((o) => ["testfail", "modelfail", "missing"].includes(o)).length;
        const skipped = n.filter((o) => o === "skipped").length;
        t.equal(out.result, `${passed} passed, ${failed} failed, ${skipped} skipped`, `${W}: counts`);

        const frames = resolveFrames(out.frames);
        const lastG = frames.at(-1)!.graph!;
        t.equal(lastG.nodes!.map((q) => q.id), names, `${W}: the nodes never change`);
        // the badges at the end say what the independent build says
        const badge = { ok: "ok", warn: "warn", testfail: "test", modelfail: "error", missing: "missing", skipped: "skipped" } as Record<string, string>;
        for (const [m, o] of Object.entries(want)) t.equal(lastG.badges?.[m], badge[o], `${W}: badge of ${m}`);
        for (const m of models) if (!(m in want)) t.check(!["ok", "warn", "test", "error", "missing", "skipped"].includes(lastG.badges?.[m] ?? ""), `${W}: ${m} is not built so it carries no result`);
        // parents get a result before their children
        const first = new Map<string, number>();
        frames.forEach((f, i) => { for (const [id, b] of Object.entries(f.graph!.badges ?? {})) if (!first.has(id) && ["ok", "warn", "test", "error", "missing", "skipped"].includes(b)) first.set(id, i); });
        for (const [a, b] of edges) if (first.has(a) && first.has(b)) t.check(first.get(a)! <= first.get(b)!, `${W}: ${a} gets its result before ${b}`);
        // the counters on screen match the end result
        t.equal(frames.at(-1)!.vars, { passed, failed, skipped }, `${W}: counters`);
        // a skipped model is never marked ok in any frame, and a failure is never undone
        const bad = new Set<string>();
        frames.forEach((f, i) => {
          for (const [id, b] of Object.entries(f.graph!.badges ?? {})) {
            if (want[id] === "skipped") t.check(b !== "ok" && b !== "test", `${W}: skipped ${id} wrongly shows ${b} in frame ${i + 1}`);
            if (b === "test" || b === "error" || b === "missing") bad.add(id);
          }
          for (const id of bad) t.check(f.graph!.badges?.[id] !== "ok", `${W}: ${id} flips from failed to ok`);
        });
      }
    }
  }

  // fixed cases: the default project
  const def = t.sim.input.default;
  const s0 = t.init(def);
  t.equal(t.run(s0, "select", { selector: "+fct_rides", exclude: "", changed: "" }).result, "5 nodes selected", "+fct_rides");
  t.equal(t.run(s0, "select", { selector: "+fct_rides+", exclude: "", changed: "" }).result, "7 nodes selected", "+fct_rides+");
  t.equal(t.run(s0, "select", { selector: "@stg_rides", exclude: "", changed: "" }).result, "10 nodes selected", "@stg_rides: its descendants need every other node");
  t.equal(t.run(s0, "build", { selector: "", changed: "", breaks: "stg_rides", how: "test", defer: false }).result, "3 passed, 1 failed, 3 skipped", "a failure in stg_rides skips what depends on it");
  t.equal(t.run(s0, "build", { selector: "", changed: "", breaks: "stg_rides", how: "warn", defer: false }).result, "7 passed, 0 failed, 0 skipped", "a warning stops nothing");
  t.equal(t.run(s0, "build", { selector: "state:modified+", changed: "fct_rides", breaks: "none", how: "test", defer: false }).result, "0 passed, 1 failed, 2 skipped", "no defer: fct_rides cannot find its parents in an empty dev schema");
  t.equal(t.run(s0, "build", { selector: "state:modified+", changed: "fct_rides", breaks: "none", how: "test", defer: true }).result, "3 passed, 0 failed, 0 skipped", "defer reads the parents from prod");
  t.equal(t.run(s0, "select", { selector: "source:raw.rides+", exclude: "", changed: "" }).result, "5 nodes selected", "a source and everything downstream");
  t.check(/source:raw\.rides/.test(t.run(s0, "select", { selector: "raw_rides+", exclude: "", changed: "" }, true).error ?? ""), "a bare source name is refused, as in dbt, and the message shows the right form");
  // two parents skipped at once: the note names both, with one "not"
  const diamond = t.init("raw_logs>stg_logs>errors, stg_logs>latency, errors>health, latency>health");
  const notes = t.run(diamond, "build", { selector: "", changed: "", breaks: "stg_logs", how: "test", defer: false }).frames.map((f) => f.note);
  t.check(notes.some((n) => n.includes("**errors** and **latency** did not finish cleanly")), "a skip names every parent that did not finish");
  const bad = t.sim.input.parse("a_b>c_d, c_d>a_b");
  t.check(!bad.ok, "a loop is refused");
  t.check(!t.sim.input.parse("stg_a>raw_b").ok, "nothing feeds a source");
  t.check(t.run(s0, "select", { selector: "nope+", exclude: "", changed: "" }, true).error !== undefined, "an unknown name is refused");

  for (const dd of [1, 2, 3] as const) {
    for (const q of t.questions("selected", dd, 40)) {
      const { project, selector } = q.data as { project: string; selector: string };
      const { names, edges } = parseEdges(project);
      const d = distances(names, edges);
      let want: string[];
      let m: RegExpExecArray | null;
      if ((m = /^@(\w+)$/.exec(selector))) {
        const D = down(d, names, m[1], Infinity);
        want = names.filter((n) => D.some((qq) => d[n][qq] < Infinity));
      } else if ((m = /^([\w:.]+)\+,\+(\w+)$/.exec(selector))) want = names.filter((n) => d[m![1].replace("source:raw.", "raw_")][n] < Infinity && d[n][m![2]] < Infinity);
      else {
        m = /^(?:(\d*)\+)?(\w+?)(?:\+(\d*))?$/.exec(selector)!;
        const lo = selector.startsWith("+") || /^\d+\+/.test(selector) ? (m[1] ? Number(m[1]) : Infinity) : 0;
        const hi = /\+(\d*)$/.test(selector) ? (m[3] ? Number(m[3]) : Infinity) : 0;
        want = sorted([...up(d, names, m[2], lo), ...down(d, names, m[2], hi)]);
      }
      t.equal(q.answer, sorted(want).length, `selected ${selector} in ${project}`);
    }
    for (const q of t.questions("skipped", dd, 40)) {
      const { project, selector, fails } = q.data as { project: string; selector: string; fails: string };
      const { names, edges } = parseEdges(project);
      const d = distances(names, edges);
      const picked = selector === "" ? names : down(d, names, selector.slice(0, -1), Infinity);
      const got = build(names, edges, picked, fails, "test", false);
      t.equal(q.answer, Object.values(got).filter((o) => o === "skipped").length, `skipped after ${fails} in ${project} (${selector})`);
    }
    for (const q of t.questions("from-prod", dd, 40)) {
      const { project, changed } = q.data as { project: string; changed: string[] };
      const { names, edges } = parseEdges(project);
      const d = distances(names, edges);
      const picked = new Set(changed.flatMap((c) => down(d, names, c, Infinity)));
      const prod = new Set<string>();
      for (const [a, b] of edges) if (picked.has(b) && !picked.has(a) && !a.startsWith("raw_")) prod.add(a);
      t.equal(q.answer, prod.size, `read from prod after changing ${changed} in ${project}`);
    }
  }
}
