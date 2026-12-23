import type { TraceGraph } from "../../../../learn/widgets/iv/model.ts";
import { defineSim, type Parsed, type Rng, type VizFrame, type VizGraph, type VizInput, type VizQuestion } from "../../types.ts";
import { ancestors, childrenOf, descendants, ids, isSource, MAX_NODES, parentsOf, parseNames, parseProject, buildOrder, outcomes, select, sourceSelector, unselectedParents, usesState, type How, type Outcome } from "./_dbt.ts";

/**
 * A dbt project as a graph of models. Select some nodes with dbt's selector syntax (`+x`, `x+`, `2+x`, `@x`, `a+,+b`,
 * `state:modified+`), or run `dbt build` on them and watch a failing test hold back everything downstream. Every
 * model carries a unique test on its key. The dev schema starts empty, as on a fresh CI run.
 */

const DEFAULT = "raw_rides>stg_rides>fct_rides>daily_rides, raw_docks>stg_docks>fct_rides, raw_users>stg_users>dim_users>user_stats, fct_rides>user_stats";

const PRESETS = [
  { label: "A chain", text: "raw_orders>stg_orders>fct_orders>daily_sales" },
  { label: "Two sources meet", text: "raw_stock>stg_stock>stock_value, raw_prices>stg_prices>stock_value, stock_value>report" },
  { label: "One staging model, many marts", text: "raw_events>stg_events>sessions, stg_events>funnel, stg_events>retention, sessions>report" },
  { label: "A diamond", text: "raw_logs>stg_logs>errors, stg_logs>latency, errors>health, latency>health" },
];

const parse = (text: string): Parsed<VizGraph> => parseProject(text);

const input: VizInput<VizGraph> = {
  kind: "graph",
  label: "Project (parent>child)",
  help: `One edge per line or comma, like stg_rides>fct_rides (parent first); a>b>c chains them. Names starting with raw_ are sources. Up to ${MAX_NODES} nodes, names of 12 letters, digits or _.`,
  placeholder: "raw_a>stg_a>fct_a",
  multiline: true,
  default: DEFAULT,
  presets: PRESETS,
  random(rng: Rng) {
    const srcs = ["raw_rides", "raw_users", "raw_docks"].slice(0, rng.int(2, 3));
    const names: string[] = [];
    const lines: string[] = [];
    for (const s of srcs) {
      const stg = s.replace("raw_", "stg_");
      lines.push(`${s}>${stg}`);
      names.push(stg);
    }
    const marts = rng.shuffle(["fct_rides", "dim_users", "daily_rides", "user_stats", "by_dock"]).slice(0, rng.int(2, 3));
    for (const m of marts) {
      const k = Math.min(names.length, rng.int(1, 2));
      for (const p of rng.shuffle(names).slice(0, k)) lines.push(`${p}>${m}`);
      names.push(m);
    }
    return lines.join(", ");
  },
  parse,
};

// ── frames ──

interface State {
  graph: VizGraph;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const bold = (xs: string[]) => list(xs.map((x) => `**${x}**`));

function graphOf(g: VizGraph, marks: Omit<TraceGraph, "nodes" | "edges" | "directed"> = {}): TraceGraph {
  return { nodes: g.nodes, edges: g.edges, directed: true, ...marks };
}

const sourceBadges = (g: VizGraph) => Object.fromEntries(ids(g).filter(isSource).map((id) => [id, "source"]));

function view(s: State): VizFrame {
  const g = s.graph;
  const src = ids(g).filter(isSource).length;
  return {
    graph: graphOf(g, { badges: sourceBadges(g) }),
    note: `${plural(g.nodes.length, "node")}: ${plural(src, "source")} and ${plural(g.nodes.length - src, "model")}. An arrow means "is used by", so dbt builds the tail before the head.`,
  };
}

const SELECT_CODE = [
  "for each space-separated word in --select:",
  "  for each comma-separated part of the word:",
  "    start from the named node (or the changed models)",
  "    add its ancestors (+ before) and descendants (+ after)",
  "  keep only the nodes every part picked",
  "union the words, then remove what --exclude picks",
];
const BUILD_CODE = [
  "selected = the selection, or every node",
  "for each model in selected, parents first:",
  "  if a selected parent failed or was skipped: skip it",
  "  if a parent is not selected: use prod (--defer) or fail",
  "  run the model, then run its tests",
  "  if the model or an error test fails: mark it failed",
];

function describe(t: string) {
  return `\`${t}\``;
}

function runSelect(s: State, selector: string, exclude: string, changed: Set<string>) {
  const g = s.graph;
  const words = selector.trim();
  const sel = select(g, words, changed);
  if (!sel.ok) return { error: sel.error };
  const ex = exclude.trim() ? select(g, exclude, changed) : null;
  if (ex && !ex.ok) return { error: ex.error };
  const frames: VizFrame[] = [];
  const badges = sourceBadges(g);
  const everything = words === "";
  const show = (note: string, marks: Omit<TraceGraph, "nodes" | "edges" | "directed"> = {}, extra: Partial<VizFrame> = {}) => frames.push({ graph: graphOf(g, { badges, ...marks }), note, ...extra });
  const edited = [...changed].filter((c) => ids(g).includes(c));
  show(
    everything ? "No selector, so dbt takes every node." : `dbt turns **${words}** into a set of nodes. ${usesState(words) ? (edited.length ? `You changed ${bold(edited)}.` : "Nothing is changed, so state:modified picks nothing.") : "Words are joined (union); a comma makes an intersection."}`,
    { roles: { pivot: edited } },
    { line: 1, vars: { picked: 0 } },
  );
  if (!everything) {
    let acc = new Set<string>();
    sel.items.forEach((item, i) => {
      if (item.parts.length > 1) {
        for (const p of item.parts) show(`${describe(p.text)} picks ${p.says}: ${plural(p.ids.length, "node")}.`, { roles: { compare: p.ids } }, { line: 3, vars: { picked: acc.size } });
        show(`The comma keeps only the nodes both parts picked: ${item.ids.length ? bold(item.ids) : "none"}.`, { roles: { compare: item.ids } }, { line: 5, vars: { picked: acc.size } });
      } else {
        const p = item.parts[0];
        show(`${describe(p.text)} picks ${p.says}: ${plural(p.ids.length, "node")}.`, { roles: { compare: p.ids } }, { line: 3, vars: { picked: acc.size } });
      }
      acc = new Set([...acc, ...item.ids]);
      if (sel.items.length > 1 && i < sel.items.length - 1) show(`Joined with the words so far: ${plural(acc.size, "node")}.`, { roles: { found: [...acc] } }, { line: 6, vars: { picked: acc.size } });
    });
  }
  const all = everything ? new Set(ids(g)) : sel.picked;
  const removed = ex && ex.ok ? ids(g).filter((id) => all.has(id) && ex.picked.has(id)) : [];
  const final = ids(g).filter((id) => all.has(id) && !removed.includes(id));
  if (removed.length) show(`--exclude ${exclude.trim()} takes out ${bold(removed)}.`, { roles: { found: ids(g).filter((id) => all.has(id) && !removed.includes(id)), removed } }, { line: 6, vars: { picked: all.size } });
  const srcs = final.filter(isSource);
  const models = final.length - srcs.length;
  show(
    final.length
      ? `Selected ${plural(final.length, "node")}: ${bold(final)}. ${srcs.length ? `A source has nothing to build, so \`dbt build\` would run ${plural(models, "model")}.` : `\`dbt build\` would run all ${plural(models, "model")}.`}`
      : "Nothing is selected, so there is nothing to run.",
    { roles: { found: final } },
    { line: 6, vars: { picked: final.length } },
  );
  return { frames, result: `${plural(final.length, "node")} selected` };
}

function runBuild(s: State, selector: string, changed: Set<string>, breaks: string, how: How, defer: boolean) {
  const g = s.graph;
  const sel = select(g, selector, changed);
  if (!sel.ok) return { error: sel.error };
  const selected = sel.picked;
  const order = buildOrder(g, selected);
  if (!order.length) return { error: "That selection has no model to build." };
  const result = outcomes(g, selected, breaks, how, defer);
  const frames: VizFrame[] = [];
  const badges: Record<string, string> = { ...sourceBadges(g) };
  const sorted: string[] = [];
  const removed: string[] = [];
  const done: string[] = [];
  const count = () => ({
    passed: sorted.length,
    failed: removed.length,
    skipped: done.length,
  });
  const show = (note: string, line: number, current: string[] = [], extra: string[] = []) =>
    frames.push({
      graph: graphOf(g, { badges: { ...badges }, done: done.slice(), roles: { sorted: sorted.slice(), removed: removed.slice(), compare: current, pivot: extra } }),
      note,
      line,
      vars: count(),
    });
  const unselected = ids(g).filter((id) => !selected.has(id) && !isSource(id));
  show(
    `${plural(order.length, "model")} to build, parents first. Each model has a **unique** test on its key. The dev schema is empty.${!selected.has(breaks) && breaks !== "none" ? ` ${breaks} is not selected, so its problem never shows.` : ""}`,
    1,
  );
  for (const id of order) {
    const out: Outcome = result[id];
    if (out === "skipped") {
      const cause = parentsOf(g, id).filter((p) => selected.has(p) && !isSource(p) && ["testfail", "modelfail", "missing", "skipped"].includes(result[p]));
      done.push(id);
      badges[id] = "skipped";
      show(`**${id}** is skipped: ${bold(cause)} did not finish cleanly, so its input cannot be trusted.`, 3, [id]);
      continue;
    }
    const miss = unselectedParents(g, selected, id);
    if (miss.length && defer) {
      for (const p of miss) badges[p] = "prod";
      show(`${bold(miss)} ${miss.length === 1 ? "is" : "are"} not selected. With \`--defer\`, \`ref\` reads ${miss.length === 1 ? "it" : "them"} from the production schema.`, 4, [id], miss);
    }
    if (out === "missing") {
      removed.push(id);
      badges[id] = "missing";
      show(`**${id}** needs ${bold(miss)}, which ${miss.length === 1 ? "is" : "are"} not selected and not in the empty dev schema. Without \`--defer\` the query fails.`, 4, [id], miss);
      continue;
    }
    show(`Run **${id}**: dbt creates it from its SELECT.`, 5, [id], miss);
    if (out === "modelfail") {
      removed.push(id);
      badges[id] = "error";
      show(`The SQL of **${id}** fails in the warehouse. No table is built and its tests do not run.`, 6, [id]);
    } else if (out === "testfail") {
      removed.push(id);
      badges[id] = "test";
      show(`The unique test on **${id}** finds a repeated key and is set to error. The model is built, but the build is marked failed.`, 6, [id]);
    } else if (out === "warn") {
      sorted.push(id);
      badges[id] = "warn";
      show(`The unique test on **${id}** fails, but its severity is **warn**. dbt reports it and carries on.`, 6, [id]);
    } else {
      sorted.push(id);
      badges[id] = "ok";
      show(`The unique test on **${id}** passes.`, 5, [id]);
    }
  }
  const n = Object.values(result);
  const passed = n.filter((o) => o === "ok" || o === "warn").length;
  const failed = n.filter((o) => ["testfail", "modelfail", "missing"].includes(o)).length;
  const skipped = n.filter((o) => o === "skipped").length;
  const warned = n.filter((o) => o === "warn").length;
  const fromProd = defer ? unselected.filter((u) => order.some((m) => unselectedParents(g, selected, m).includes(u))) : [];
  show(
    `${passed} passed${warned ? " (one with a warning)" : ""}, ${failed} failed, ${skipped} skipped.${skipped ? " Skipped models did not run." : ""}${fromProd.length ? ` ${plural(fromProd.length, "model")} read from prod.` : ""}`,
    1,
  );
  return { frames, result: `${passed} passed, ${failed} failed, ${skipped} skipped` };
}

// ── practice ──

const PROJECTS = [DEFAULT, ...PRESETS.map((p) => p.text)];

function project(rng: Rng): { text: string; g: VizGraph } {
  const text = rng.pick(PROJECTS);
  const r = parseProject(text);
  if (!r.ok) throw new Error(r.error);
  return { text, g: r.value };
}

const models = (g: VizGraph) => ids(g).filter((id) => !isSource(id));
const count = (p: Set<string>) => p.size;

export default defineSim<State, VizGraph>({
  slug: "dbt-build",
  title: "dbt build",
  category: "data-systems",
  summary: "Select models with dbt's selector syntax, then build and watch a failing test hold back what depends on it.",
  intro:
    "A dbt project is a graph: each **model** is a SELECT statement, and an arrow means \"is used by\". Names starting with `raw_` are **sources**, tables that other tools load.\n\n**Select** turns a selector such as `+fct_rides`, `stg_rides+`, `2+fct_rides`, `@stg_rides` or `state:modified+` into a set of nodes. A plus before a name adds everything upstream, a plus after adds everything downstream, a space joins sets and a comma keeps only what both parts pick. A source needs its full form: `source:raw.rides` for `raw_rides`. Type the models you changed in **Changed models** to try `state:modified+`.\n\n**Build** runs the selected models parents first, each followed by a unique test on its key. Pick a model that breaks and how: whatever depends on it is skipped. If you select only some models, the parents you left out do not exist in your empty dev schema, so the build fails unless **Defer to prod** lets `ref` read them from production.",
  kind: "algorithm",
  keywords: ["dbt", "select", "selector", "state:modified", "defer", "slim ci", "lineage", "dag", "build", "test failure", "skip downstream", "ref"],
  complexity: [
    { label: "Selecting", value: "O(V + E)", note: "Walking up or down the graph visits each node and edge at most once." },
    { label: "Build order", value: "O(V + E)", note: "Parents first, like any topological order. Independent models can run at the same time." },
    { label: "Work saved", value: "only what you select", note: "state:modified+ builds the changed models and what depends on them, not the whole project." },
  ],
  input,
  init: (graph) => ({ graph }),
  view,
  ops: [
    {
      id: "select",
      label: "Select",
      params: [
        { id: "selector", label: "--select", kind: "text", maxLength: 60, default: (s) => defaultSelector((s as State).graph) },
        { id: "exclude", label: "--exclude", kind: "text", maxLength: 40, default: "" },
        { id: "changed", label: "Changed models", kind: "text", maxLength: 40, default: "" },
      ],
      code: "select",
      run(s, p) {
        const changed = parseNames(s.graph, String(p.changed));
        if (!changed.ok) return { frames: [], state: s, error: changed.error };
        const out = runSelect(s, String(p.selector), String(p.exclude), changed.value);
        if ("error" in out && out.error) return { frames: [], state: s, error: out.error };
        const o = out as { frames: VizFrame[]; result: string };
        return { frames: o.frames, state: s, result: o.result };
      },
    },
    {
      id: "build",
      label: "Build",
      params: [
        { id: "selector", label: "--select (empty: everything)", kind: "text", maxLength: 60, default: "" },
        { id: "changed", label: "Changed models", kind: "text", maxLength: 40, default: "" },
        {
          id: "breaks",
          label: "Something breaks in",
          kind: "choice",
          options: (s) => [{ value: "none", label: "nothing" }, ...models((s as State).graph).map((id) => ({ value: id, label: id }))],
          default: (s) => defaultBreak((s as State).graph),
        },
        {
          id: "how",
          label: "How",
          kind: "choice",
          options: [
            { value: "test", label: "A test fails (error)" },
            { value: "warn", label: "A test fails (warn)" },
            { value: "model", label: "The SQL fails" },
          ],
          default: "test",
        },
        { id: "defer", label: "Defer to prod", kind: "toggle", default: false },
      ],
      code: "build",
      run(s, p) {
        const changed = parseNames(s.graph, String(p.changed));
        if (!changed.ok) return { frames: [], state: s, error: changed.error };
        const out = runBuild(s, String(p.selector), changed.value, String(p.breaks), p.how as How, p.defer as boolean);
        if ("error" in out && out.error) return { frames: [], state: s, error: out.error };
        const o = out as { frames: VizFrame[]; result: string };
        return { frames: o.frames, state: s, result: o.result };
      },
    },
  ],
  code: { select: SELECT_CODE, build: BUILD_CODE },
  practice: [
    {
      id: "selected",
      label: "How many nodes a selector picks",
      generate(rng, d): VizQuestion {
        for (let k = 0; ; k++) {
          const { text, g } = project(rng);
          const pool = d === 1 ? models(g) : ids(g).filter((id) => parentsOf(g, id).length && childrenOf(g, id).length);
          if (!pool.length) continue;
          const x = rng.pick(pool);
          let selector: string;
          if (d === 1) selector = rng.pick([`+${x}`, `${x}+`, `+${x}+`]);
          else if (d === 2) selector = rng.pick([`2+${x}`, `${x}+1`, `1+${x}+1`, `+${x}+1`]);
          else {
            const pair = ids(g).flatMap((a) => [...descendants(g, [a])].map((b) => [a, b] as const)).filter(([a, b]) => !isSource(b) && !childrenOf(g, a).includes(b));
            selector = pair.length && rng.chance(0.6) ? ((q) => `${isSource(q[0]) ? sourceSelector(q[0]) : q[0]}+,+${q[1]}`)(rng.pick(pair)) : `@${x}`;
          }
          const sel = select(g, selector);
          if (!sel.ok) continue;
          const n = count(sel.picked);
          if (n < 2 && k < 40) continue;
          const help = selector.includes(",")
            ? "A comma keeps only the nodes that both parts pick."
            : selector.startsWith("@")
              ? "`@` selects the node, everything downstream, and everything those descendants need."
              : /\d/.test(selector.replace(x, ""))
                ? "A number next to the + limits how many steps it goes. A + without a number goes all the way."
                : "A + before the name adds everything upstream, a + after it everything downstream.";
          return {
            kind: "number",
            prompt: `\`dbt ls --select "${selector}"\`. How many models and sources does it pick? (Leave tests out.)`,
            answer: n,
            explanation: `${help} The picked nodes are ${list([...sel.picked].sort())}, which is ${n}.`,
            frame: { graph: graphOf(g, { badges: sourceBadges(g) }), note: `${plural(g.nodes.length, "node")} in the project.` },
            data: { project: text, selector },
          };
        }
      },
    },
    {
      id: "skipped",
      label: "How many models a failure skips",
      generate(rng, d): VizQuestion {
        for (let k = 0; ; k++) {
          const { text, g } = project(rng);
          const x = rng.pick(models(g));
          let selector = "";
          if (d >= 2) {
            const up = ancestors(g, [x]);
            const pool = ids(g).filter((id) => !isSource(id) && (id === x || up.has(id)));
            selector = d === 2 ? `${rng.pick(pool)}+` : `${rng.pick(pool)}+`;
          }
          const sel = select(g, selector);
          if (!sel.ok || !sel.picked.has(x)) continue;
          const res = outcomes(g, sel.picked, x, "test", false);
          const n = Object.values(res).filter((o) => o === "skipped").length;
          if (n === 0 && k < 40) continue;
          if (d >= 2 && Object.values(res).some((o) => o === "missing")) continue;
          return {
            kind: "number",
            prompt: `${selector ? `You run \`dbt build --select "${selector}"\`. ` : "You run `dbt build`. "}The unique test on **${x}** fails with severity error. How many models are skipped?`,
            answer: n,
            explanation: `${x} itself was built, but everything that depends on it, through the selected models, is skipped: ${n ? list(Object.entries(res).filter(([, o]) => o === "skipped").map(([id]) => id)) : "no other selected model"}. That is ${n}.`,
            frame: { graph: graphOf(g, { badges: sourceBadges(g), roles: { removed: [x] } }), note: `The test on ${x} fails.` },
            data: { project: text, selector, fails: x },
          };
        }
      },
    },
    {
      id: "from-prod",
      label: "How many models read from prod",
      generate(rng, d): VizQuestion {
        for (let k = 0; ; k++) {
          const { text, g } = project(rng);
          const pool = models(g).filter((id) => parentsOf(g, id).some((p) => !isSource(p)) || childrenOf(g, id).length);
          const changed = d === 3 ? rng.shuffle(pool).slice(0, 2) : [rng.pick(pool)];
          const sel = select(g, "state:modified+", new Set(changed));
          if (!sel.ok) continue;
          const prod = new Set<string>();
          for (const id of buildOrder(g, sel.picked)) for (const p of unselectedParents(g, sel.picked, id)) prod.add(p);
          if (prod.size === 0 && k < 40) continue;
          return {
            kind: "number",
            prompt: `You changed ${list(changed.map((c) => `**${c}**`))}. CI runs \`dbt build --select state:modified+ --defer --state prod-artifacts\` into an empty schema. How many different models does it read from prod?`,
            answer: prod.size,
            explanation: `state:modified+ selects the changed models and everything downstream: ${list([...sel.picked].filter((x) => !isSource(x)).sort())}. With --defer, each parent that is not in that set is read from prod: ${prod.size ? list([...prod].sort()) : "none"}. Sources are read with source(), not ref, so they do not count.`,
            frame: { graph: graphOf(g, { badges: sourceBadges(g), roles: { pivot: changed } }), note: `Changed: ${changed.join(", ")}.` },
            data: { project: text, changed },
          };
        }
      },
    },
  ],
});

// ── defaults that show something ──

/** A selector that picks something in the middle: the first model with a parent model and a child. */
function defaultSelector(g: VizGraph): string {
  const mid = models(g).find((id) => parentsOf(g, id).some((p) => !isSource(p)) && childrenOf(g, id).length) ?? models(g)[0];
  return `+${mid}`;
}

/** The model whose failure holds back the most others. */
function defaultBreak(g: VizGraph): string {
  let best = "none";
  let n = 0;
  for (const id of models(g)) {
    const k = [...descendants(g, [id])].length;
    if (k > n) {
      best = id;
      n = k;
    }
  }
  return best;
}
