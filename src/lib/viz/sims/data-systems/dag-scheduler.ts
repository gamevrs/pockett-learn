import type { Lane, LaneItem, TraceGraph } from "../../../../learn/widgets/iv/model.ts";
import { defineSim, type Parsed, type Rng, type VizFrame, type VizInput, type VizQuestion } from "../../types.ts";

/**
 * A scheduler placing the tasks of one DAG run on worker slots, minute by minute. Each task starts when its trigger rule
 * allows it and a slot is free; a task that fails is retried after a delay; a task whose rule can never hold becomes
 * upstream_failed without running. Everything is whole minutes, and a failing attempt fails when its time is up.
 */

export interface Task {
  id: string;
  dur: number;
  deps: string[];
}
export interface DagState {
  tasks: Task[];
}

type Rule = "all_success" | "all_done" | "one_success";
type St = "none" | "queued" | "running" | "success" | "failed" | "up_for_retry" | "upstream_failed";

const MAX_TASKS = 8;
const NAME_POOL = ["fetch", "clean", "join", "score", "load", "export", "check", "merge", "build", "notify", "pack", "audit"];

// ── input ──

const NAME = /^[a-z][a-z0-9_]{0,7}$/;

function parseTasks(text: string): Parsed<DagState> {
  const items = text.split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean);
  if (items.length < 2) return { ok: false, error: items.length ? "Use at least 2 tasks." : "Type at least 2 tasks, like extract:3, load:2 after extract." };
  if (items.length > MAX_TASKS) return { ok: false, error: `Use at most ${MAX_TASKS} tasks (you have ${items.length}).` };
  const tasks: Task[] = [];
  for (const item of items) {
    const m = /^([^:\s]+)\s*:\s*(\d+)(?:\s+after\s+(.+))?$/i.exec(item);
    if (!m) return { ok: false, error: `“${item}” is not a task. Write it like load:2 after clean (a name, a colon, minutes, and optionally after and the tasks it waits for).` };
    const id = m[1].toLowerCase();
    if (!NAME.test(id)) return { ok: false, error: `“${m[1]}” is not a task name. Use up to 8 letters, digits or underscores, starting with a letter.` };
    if (tasks.some((t) => t.id === id)) return { ok: false, error: `The task “${id}” is listed twice.` };
    const dur = Number(m[2]);
    if (dur < 1 || dur > 9) return { ok: false, error: `“${item}”: a task takes 1 to 9 minutes.` };
    const deps = (m[3] ?? "").split(/[\s,+]+/).map((d) => d.toLowerCase()).filter(Boolean);
    if (new Set(deps).size !== deps.length) return { ok: false, error: `“${item}” names the same upstream task twice.` };
    tasks.push({ id, dur, deps });
  }
  const ids = new Set(tasks.map((t) => t.id));
  for (const t of tasks) {
    for (const d of t.deps) {
      if (!ids.has(d)) return { ok: false, error: `“${t.id}” waits for “${d}”, which is not in the list.` };
      if (d === t.id) return { ok: false, error: `“${t.id}” cannot wait for itself.` };
    }
  }
  const cyc = cycleOf(tasks);
  if (cyc.length) return { ok: false, error: `${cyc.join(", ")} wait for each other in a loop. A DAG may not have cycles, so Airflow refuses it.` };
  return { ok: true, value: { tasks } };
}

/** Tasks left over by repeatedly removing tasks with no waiting upstream: empty when there is no cycle. */
function cycleOf(tasks: Task[]): string[] {
  const left = new Map(tasks.map((t) => [t.id, t.deps.length]));
  const queue = tasks.filter((t) => t.deps.length === 0).map((t) => t.id);
  while (queue.length) {
    const u = queue.pop()!;
    left.delete(u);
    for (const t of tasks) if (t.deps.includes(u)) {
      const n = left.get(t.id)! - 1;
      left.set(t.id, n);
      if (n === 0) queue.push(t.id);
    }
  }
  return tasks.filter((t) => left.has(t.id)).map((t) => t.id);
}

const text = (tasks: Task[]) => tasks.map((t) => `${t.id}:${t.dur}${t.deps.length ? ` after ${t.deps.join(" ")}` : ""}`).join(", ");

function randomText(rng: Rng): string {
  const n = rng.int(4, 7);
  const names = rng.shuffle(NAME_POOL).slice(0, n);
  const tasks: Task[] = names.map((id, i) => {
    const deps: string[] = [];
    if (i > 0) {
      deps.push(names[rng.int(0, i - 1)]);
      if (i > 1 && rng.chance(0.4)) {
        const other = names[rng.int(0, i - 1)];
        if (!deps.includes(other)) deps.push(other);
      }
    }
    return { id, dur: rng.int(1, 6), deps };
  });
  return text(tasks);
}

const input: VizInput<DagState> = {
  kind: "string",
  label: "Tasks (name:minutes after upstream)",
  help: `2 to ${MAX_TASKS} tasks like \`load:2 after clean export\`: a name, its minutes (1 to 9), and the tasks it waits for. No loops.`,
  placeholder: "extract:3, load:2 after extract",
  multiline: true,
  default: "extract:3, clean:2 after extract, enrich:4 after clean, dedupe:2 after clean, load:2 after enrich dedupe, report:1 after load",
  presets: [
    { label: "Two branches that join", text: "extract:3, clean:2 after extract, enrich:4 after clean, dedupe:2 after clean, load:2 after enrich dedupe, report:1 after load" },
    { label: "Wide fan-out", text: "fetch:1, a:3 after fetch, b:3 after fetch, c:3 after fetch, d:3 after fetch, merge:1 after a b c d" },
    { label: "One slow side", text: "start:1, fast:1 after start, slow:6 after start, join:2 after fast slow" },
    { label: "A single chain", text: "a:2, b:3 after a, c:2 after b, d:1 after c" },
    { label: "Independent tasks", text: "a:3, b:2, c:4, d:1" },
  ],
  random: randomText,
  parse: parseTasks,
};

// ── plain helpers ──

const byId = (tasks: Task[]) => new Map(tasks.map((t) => [t.id, t]));
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

function descendants(tasks: Task[]): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const t of tasks) out.set(t.id, new Set());
  // walk from every task to everything that waits (directly or not) for it
  const kids = new Map(tasks.map((t) => [t.id, tasks.filter((k) => k.deps.includes(t.id)).map((k) => k.id)]));
  for (const t of tasks) {
    const stack = [...kids.get(t.id)!];
    while (stack.length) {
      const u = stack.pop()!;
      if (out.get(t.id)!.has(u)) continue;
      out.get(t.id)!.add(u);
      stack.push(...kids.get(u)!);
    }
  }
  return out;
}

/** Longest chain by minutes: its length and the tasks on it (the first by listing order on a tie). */
export function criticalPath(tasks: Task[]): { minutes: number; path: string[] } {
  const m = byId(tasks);
  const best = new Map<string, { minutes: number; path: string[] }>();
  const visit = (id: string): { minutes: number; path: string[] } => {
    const had = best.get(id);
    if (had) return had;
    const t = m.get(id)!;
    let up = { minutes: 0, path: [] as string[] };
    for (const d of t.deps) {
      const r = visit(d);
      if (r.minutes > up.minutes) up = r;
    }
    const r = { minutes: up.minutes + t.dur, path: [...up.path, id] };
    best.set(id, r);
    return r;
  };
  let top = { minutes: 0, path: [] as string[] };
  for (const t of tasks) {
    const r = visit(t.id);
    if (r.minutes > top.minutes) top = r;
  }
  return top;
}

/** What a trigger rule makes of the states of a task's upstream tasks. "wait" means not decided yet. */
export function ruleDecision(rule: Rule, up: St[]): "go" | "wait" | "dead" {
  const ok = up.filter((s) => s === "success").length;
  const bad = up.filter((s) => s === "failed" || s === "upstream_failed").length;
  if (rule === "all_success") return bad > 0 ? "dead" : ok === up.length ? "go" : "wait";
  if (rule === "all_done") return ok + bad === up.length ? "go" : "wait";
  return ok > 0 ? "go" : bad === up.length ? "dead" : "wait";
}

// ── the run ──

interface Attempt {
  id: string;
  task: string;
  n: number;
  slot: number;
  start: number;
  end: number;
  ok: boolean;
  done?: boolean;
}
interface Wait {
  task: string;
  from: number;
  to: number;
}
export interface RunOptions {
  slots: number;
  fail: string;
  fails: number;
  retries: number;
  delay: number;
  rule: Rule;
}
export interface RunResult {
  attempts: Attempt[];
  waits: Wait[];
  states: Record<string, St>;
  end: number;
  runState: "success" | "failed";
}

const BADGE: Record<St, string> = { none: "", queued: "queued", running: "running", success: "success", failed: "failed", up_for_retry: "retry", upstream_failed: "up_fail" };

function layout(tasks: Task[]): TraceGraph["nodes"] {
  const level = new Map<string, number>();
  const lv = (t: Task): number => {
    if (level.has(t.id)) return level.get(t.id)!;
    const m = byId(tasks);
    const v = t.deps.length ? 1 + Math.max(...t.deps.map((d) => lv(m.get(d)!))) : 0;
    level.set(t.id, v);
    return v;
  };
  tasks.forEach(lv);
  const L = Math.max(...level.values()) + 1;
  const rows = new Map<number, string[]>();
  for (const t of tasks) rows.set(level.get(t.id)!, [...(rows.get(level.get(t.id)!) ?? []), t.id]);
  return tasks.map((t) => {
    const l = level.get(t.id)!;
    const peers = rows.get(l)!;
    const j = peers.indexOf(t.id);
    const x = L === 1 ? 50 : 10 + (80 * l) / (L - 1);
    let y = (100 * (j + 1)) / (peers.length + 1);
    if (L > 4 && peers.length === 1) y = l % 2 === 0 ? 30 : 70; // a long chain zig-zags so names do not touch
    return { id: t.id, x: Math.round(x), y: Math.round(y) };
  });
}

/**
 * Runs the whole DAG. With `frames` given, every event also pushes a picture; `axisEnd` is the length of the time axis
 * (the first, silent run finds it). The scheduler works in whole minutes.
 */
export function simulate(s: DagState, o: RunOptions, out?: { frames: VizFrame[]; axisEnd: number }): RunResult {
  const tasks = s.tasks;
  const m = byId(tasks);
  const desc = descendants(tasks);
  const weight = (id: string) => desc.get(id)!.size;
  const state = new Map<string, St>(tasks.map((t) => [t.id, "none"]));
  const started = new Map<string, number>();
  const retryAt = new Map<string, number>();
  const attempts: Attempt[] = [];
  const waits: Wait[] = [];
  const free = Array.from({ length: o.slots }, () => true);
  const nodes = layout(tasks);
  const rule = (t: Task): Rule => (t.deps.length >= 2 ? o.rule : "all_success");
  const upStates = (t: Task) => t.deps.map((d) => state.get(d)!);

  const attemptsOf = (id: string) => (id === o.fail ? o.fails : 0);
  let t = 0;
  let end = 0;

  const marks = () => {
    const roles: Record<string, string[]> = { sorted: [], removed: [], compare: [] };
    for (const a of attempts) {
      if (a.end <= t) roles[a.ok ? "sorted" : "removed"].push(a.id);
      else roles.compare.push(a.id);
    }
    return roles;
  };

  const snap = (note: string, line: number, fresh: string[] = []) => {
    if (!out) return;
    const roles = marks();
    const laneItems = (slot: number): LaneItem[] =>
      attempts.filter((a) => a.slot === slot).map((a) => ({ id: a.id, label: a.n > 1 ? `${a.task} ${a.n}` : a.task, at: a.start, len: a.end - a.start, tag: tagOf(a.task) }));
    const lanes: Lane[] = Array.from({ length: o.slots }, (_, i) => ({ id: `slot${i + 1}`, label: `Worker slot ${i + 1}`, items: laneItems(i + 1) }));
    if (o.retries > 0 && o.delay > 0) lanes.push({ id: "wait", label: "Waiting to retry", sub: "retry_delay", items: waits.map((w) => ({ id: `w-${w.task}-${w.from}`, label: w.task, at: w.from, len: w.to - w.from, tag: tagOf(w.task) })) });
    const gBadges: Record<string, string> = {};
    for (const [id, st] of state) if (st !== "none") gBadges[id] = BADGE[st];
    const by = (...xs: St[]) => tasks.filter((k) => xs.includes(state.get(k.id)!)).map((k) => k.id);
    const busy = free.filter((f) => !f).length;
    const badges: Record<string, string> = {};
    for (const a of attempts) if (a.end <= t && !a.ok) badges[a.id] = "failed";
    frames.push({
      graph: {
        nodes,
        edges: tasks.flatMap((k) => k.deps.map((d) => [d, k.id] as [string, string])),
        directed: true,
        roles: { sorted: by("success"), removed: by("failed"), compare: by("running"), pivot: by("queued"), swap: by("up_for_retry") },
        done: by("upstream_failed"),
        badges: gBadges,
      },
      lanes: {
        lanes,
        axis: { from: 0, to: out.axisEnd, unit: "min" },
        roles: { sorted: roles.sorted, removed: roles.removed, compare: roles.compare, swap: fresh },
        badges,
        markers: [{ at: t, label: t === 0 ? "start" : `minute ${t}` }],
      },
      vars: { minute: t, busy: `${busy} of ${o.slots}`, queued: by("queued").length },
      note,
      line,
    });
  };
  const frames = out?.frames ?? [];
  const tagOf = (id: string) => (tasks.findIndex((k) => k.id === id) % 6) + 1;

  if (out) snap(`${plural(tasks.length, "task")} to run on ${plural(o.slots, "worker slot")}. Nothing has started: the scheduler looks at the tasks every minute.`, 1);

  for (let guard = 0; guard < 400; guard++) {
    // 1. attempts that end now
    const ending = attempts.filter((a) => a.end === t && !a.done).sort((a, b) => a.slot - b.slot);
    for (const a of ending) {
      free[a.slot - 1] = true;
      a.done = true;
      const task = a.task;
      if (a.ok) {
        state.set(task, "success");
        snap(`**${task}** succeeded after ${plural(m.get(task)!.dur, "minute")}. Its slot is free again.`, 2);
      } else if (a.n <= o.retries) {
        state.set(task, "up_for_retry");
        retryAt.set(task, t + o.delay);
        if (o.delay > 0) waits.push({ task, from: t, to: t + o.delay });
        snap(`**${task}** failed on try ${a.n} of ${o.retries + 1}. It becomes \`up_for_retry\` and tries again ${o.delay > 0 ? `in ${plural(o.delay, "minute")}, at minute ${t + o.delay}` : "at once"}.`, 2);
      } else {
        state.set(task, "failed");
        snap(`**${task}** failed on try ${a.n} of ${o.retries + 1}, its last. It stays \`failed\`${o.retries === 0 ? ": it had no retries" : ""}.`, 2);
      }
    }

    // 2. trigger rules: tasks that can never run become upstream_failed, one at a time so each shows
    for (let again = true; again; ) {
      again = false;
      for (const k of tasks) {
        if (state.get(k.id) !== "none" && state.get(k.id) !== "queued") continue;
        if (started.has(k.id) || !k.deps.length) continue;
        if (ruleDecision(rule(k), upStates(k)) === "dead") {
          state.set(k.id, "upstream_failed");
          again = true;
          const why = k.deps.filter((d) => state.get(d) === "failed" || state.get(d) === "upstream_failed");
          snap(
            rule(k) === "one_success"
              ? `**${k.id}** needs one upstream success, but ${list(why)} all failed. It becomes \`upstream_failed\` without running.`
              : `**${k.id}** needs every upstream task to succeed, but ${list(why)} did not. It becomes \`upstream_failed\` without running.`,
            3,
          );
        }
      }
    }

    // 3. who may start now, most downstream tasks first (ties: listed first)
    const ready = tasks
      .filter((k) => {
        const st = state.get(k.id)!;
        if (started.has(k.id)) return (st === "up_for_retry" || st === "queued") && retryAt.get(k.id)! <= t;
        if (st !== "none" && st !== "queued") return false;
        return !k.deps.length || ruleDecision(rule(k), upStates(k)) === "go";
      })
      .map((k, i) => ({ k, i }))
      .sort((a, b) => weight(b.k.id) - weight(a.k.id) || a.i - b.i)
      .map((x) => x.k);
    const began: string[] = [];
    const fresh: string[] = [];
    for (const k of ready) {
      const slot = free.findIndex((f) => f);
      if (slot < 0) {
        state.set(k.id, "queued");
        continue;
      }
      free[slot] = false;
      const n = (started.get(k.id) ?? 0) + 1;
      started.set(k.id, n);
      const a: Attempt = { id: n === 1 ? k.id : `${k.id}#${n}`, task: k.id, n, slot: slot + 1, start: t, end: t + k.dur, ok: !(k.id === o.fail && n <= attemptsOf(k.id)) };
      attempts.push(a);
      state.set(k.id, "running");
      began.push(`**${k.id}** (slot ${slot + 1}${n > 1 ? `, try ${n}` : ""})`);
      fresh.push(a.id);
    }
    const queued = tasks.filter((k) => state.get(k.id) === "queued").map((k) => k.id);
    if (began.length || (queued.length && ready.length)) {
      const wait = queued.length ? ` ${list(queued.map((q) => `**${q}**`))} ${queued.length === 1 ? "is" : "are"} ready but every slot is busy, so ${queued.length === 1 ? "it waits" : "they wait"} as \`queued\`.` : "";
      snap(began.length ? `Minute ${t}: starts ${list(began)}.${wait}` : `Minute ${t}:${wait}`, 4, fresh);
    }

    // 4. jump to the next moment something happens
    const times = [...attempts.filter((a) => !a.done).map((a) => a.end), ...[...retryAt].filter(([id, r]) => state.get(id) === "up_for_retry" && r > t).map(([, r]) => r)];
    if (!times.length) break;
    const next = Math.min(...times);
    end = Math.max(end, next);
    t = next;
  }

  const states = Object.fromEntries(tasks.map((k) => [k.id, state.get(k.id)!])) as Record<string, St>;
  const leaves = tasks.filter((k) => !tasks.some((o2) => o2.deps.includes(k.id)));
  const runState = leaves.some((k) => states[k.id] === "failed" || states[k.id] === "upstream_failed") ? "failed" : "success";
  const finish = Math.max(0, ...attempts.map((a) => a.end));
  if (out) {
    t = finish;
    const counts = (st: St) => tasks.filter((k) => states[k.id] === st).length;
    const badTasks = tasks.filter((k) => states[k.id] === "failed" || states[k.id] === "upstream_failed");
    const cp = criticalPath(tasks);
    const lost = badTasks.length ? ` ${counts("failed")} failed, ${counts("upstream_failed")} upstream_failed.` : "";
    const leafNote = badTasks.length && runState === "success" ? " The leaf tasks all succeeded, so the run counts as success." : "";
    snap(`The run ends as **${runState}** at minute ${finish}.${lost}${leafNote} The longest chain alone needs ${cp.minutes} minutes.`, 5);
  }
  return { attempts, waits, states, end: finish, runState };
}

// ── pictures ──

function viewFrame(s: DagState): VizFrame {
  const cp = criticalPath(s.tasks);
  return {
    graph: {
      nodes: layout(s.tasks),
      edges: s.tasks.flatMap((k) => k.deps.map((d) => [d, k.id] as [string, string])),
      directed: true,
      badges: Object.fromEntries(s.tasks.map((k) => [k.id, `${k.dur} min`])),
    },
    note: `${plural(s.tasks.length, "task")}. The longest chain, ${cp.path.join(" > ")}, takes ${cp.minutes} minutes. With the default rule, a run where every task succeeds cannot be faster.`,
  };
}

const RULES: { value: Rule; label: string }[] = [
  { value: "all_success", label: "all_success (default)" },
  { value: "all_done", label: "all_done" },
  { value: "one_success", label: "one_success" },
];

const SCHEDULER = [
  "every minute:",
  "  attempts that end now free their slot and succeed or fail",
  "  tasks whose trigger rule can never hold: upstream_failed",
  "  ready = rule holds or retry is due; most downstream first",
  "  start ready tasks in free slots; the rest are queued",
  "when nothing is running or waiting to retry: the run is over",
];

// ── practice ──

function graphFrame(tasks: Task[], badge: (t: Task) => string): VizFrame {
  return {
    graph: { nodes: layout(tasks), edges: tasks.flatMap((k) => k.deps.map((d) => [d, k.id] as [string, string])), directed: true, badges: Object.fromEntries(tasks.map((k) => [k.id, badge(k)])) },
    note: "Boxes are tasks, arrows point to the task that waits.",
  };
}

export default defineSim<DagState, DagState>({
  slug: "dag-scheduler",
  title: "DAG scheduler",
  category: "data-systems",
  summary: "Watch a scheduler run a task graph on worker slots, with retries, failures and trigger rules.",
  intro:
    "A **DAG** is a set of tasks with arrows that say what must finish first. Airflow's scheduler looks at the tasks again and again and starts the ones that are allowed to run. Each task needs a **worker slot**, and there are only so many.\n\nThe lanes show time on the horizontal axis, one row per slot. A task starts when its **trigger rule** holds (by default: every upstream task succeeded) and a slot is free. When several are ready at once, the one with the most tasks downstream goes first, which is how Airflow's default priority works. The others wait as `queued`: handed over, but no worker is free.\n\nSet a task to fail and watch **retries**, or the tasks below it turning `upstream_failed`. Switch the rule of the tasks that join two branches and see what changes. Times are whole minutes and invented; the logic is Airflow's.",
  kind: "algorithm",
  keywords: ["airflow", "dag", "scheduler", "orchestration", "retries", "trigger rule", "critical path", "worker slots", "upstream_failed", "parallelism"],
  complexity: [
    { label: "Fastest possible run", value: "critical path", note: "The longest chain of tasks by minutes, when every task succeeds and joins wait for all. More slots cannot beat it." },
    { label: "Slowest run", value: "sum of minutes", note: "With one slot and no retries, tasks run one after another." },
    { label: "Each task", value: "retries + 1 tries", note: "retries=2 allows 3 attempts in all." },
  ],
  input,
  init: (v) => v,
  view: viewFrame,
  snapshot: (s) => text(s.tasks),
  ops: [
    {
      id: "run",
      label: "Run the DAG",
      params: [
        { id: "slots", label: "Worker slots", kind: "number", min: 1, max: 4, default: 2 },
        {
          id: "fail",
          label: "Task that fails",
          kind: "choice",
          options: (s) => [{ value: "none", label: "none" }, ...s.tasks.map((t) => ({ value: t.id, label: t.id }))],
          default: (s) => (s.tasks.find((t) => t.deps.length > 0 && s.tasks.some((k) => k.deps.includes(t.id))) ?? s.tasks[0]).id,
        },
        { id: "fails", label: "Attempts that fail", kind: "number", min: 0, max: 4, default: 1 },
        { id: "retries", label: "retries", kind: "number", min: 0, max: 3, default: 1 },
        { id: "delay", label: "retry_delay (min)", kind: "number", min: 0, max: 3, default: 1 },
        { id: "rule", label: "Rule for joins", kind: "choice", options: RULES, default: "all_success" },
      ],
      code: () => "run",
      run(s, p) {
        const o: RunOptions = { slots: p.slots as number, fail: p.fail as string, fails: p.fails as number, retries: p.retries as number, delay: p.delay as number, rule: p.rule as Rule };
        const silent = simulate(s, o);
        const axisEnd = Math.max(silent.end, 1);
        const frames: VizFrame[] = [];
        const r = simulate(s, o, { frames, axisEnd });
        return { frames, state: s, result: `${r.runState}, ${r.end} min` };
      },
    },
  ],
  code: { run: SCHEDULER },
  practice: [
    {
      id: "fastest",
      label: "The fastest possible run",
      generate(rng, d): VizQuestion {
        const tasks = pickDag(rng, d === 1 ? 4 : d === 2 ? 5 : 7, 3);
        const cp = criticalPath(tasks);
        return {
          kind: "number",
          prompt: "Each box shows how long the task takes. The scheduler has **as many worker slots as it needs** and nothing fails. How many minutes does the whole run take?",
          answer: cp.minutes,
          explanation: `With enough slots, a task starts the moment its upstream tasks are done, so only the longest chain matters: ${cp.path.join(" > ")} = ${cp.path.map((id) => byId(tasks).get(id)!.dur).join(" + ")} = ${cp.minutes} minutes. Branches that finish earlier just wait for it.`,
          frame: graphFrame(tasks, (t) => `${t.dur} min`),
          data: { tasks: text(tasks) },
        };
      },
    },
    {
      id: "first-in-line",
      label: "Who starts first",
      generate(rng, d): VizQuestion {
        const kids = d === 1 ? 2 : 3;
        const counts = rng.shuffle(kids === 2 ? [0, rng.int(1, 2)] : [0, 1, 2]);
        const names = rng.shuffle(NAME_POOL);
        const tasks: Task[] = [{ id: "start", dur: 1, deps: [] }];
        let n = 0;
        const heads: string[] = [];
        for (const c of counts) {
          const head = names[n++];
          heads.push(head);
          tasks.push({ id: head, dur: rng.int(1, 4), deps: ["start"] });
          let prev = head;
          for (let i = 0; i < c; i++) {
            const id = names[n++];
            tasks.push({ id, dur: rng.int(1, 4), deps: [prev] });
            prev = id;
          }
        }
        const down = heads.map((h, i) => counts[i]);
        const win = heads[down.indexOf(Math.max(...down))];
        return {
          kind: "pick",
          prompt: `**start** has just succeeded and only **one worker slot** is free. Airflow's default priority runs the task with the most tasks downstream first. Which of ${list(heads.map((h) => `\`${h}\``))} starts? Tap it.`,
          answer: win,
          explanation: `Count the tasks that wait for each one, directly or not: ${heads.map((h, i) => `${h} has ${down[i]}`).join(", ")}. **${win}** has the most, so it goes first and the others stay \`queued\`.`,
          frame: graphFrame(tasks, () => ""),
          data: { tasks: text(tasks) },
        };
      },
    },
    {
      id: "join-rule",
      label: "What the join does",
      generate(rng, d): VizQuestion {
        const rules: Rule[] = d === 1 ? ["all_success", "all_done"] : ["all_success", "all_done", "one_success"];
        const rule = rng.pick(rules);
        const both = d === 3 && rng.chance(0.5);
        const names = rng.shuffle(NAME_POOL);
        const [a, b, j] = names;
        const tasks: Task[] = [{ id: a, dur: 2, deps: [] }, { id: b, dur: 3, deps: [] }, { id: j, dur: 1, deps: [a, b] }];
        const states: St[] = both ? ["failed", "failed"] : ["failed", "success"];
        const verdict = ruleDecision(rule, states) === "go" ? "runs" : "upstream_failed";
        const options = [`**${j}** runs`, `**${j}** ends as \`upstream_failed\``, `**${j}** is skipped`];
        const shuffled = rng.shuffle(options);
        const right = shuffled.indexOf(verdict === "runs" ? options[0] : options[1]);
        const what = both ? `Both \`${a}\` and \`${b}\` end as failed (no retries left)` : `\`${a}\` ends as failed (no retries left) and \`${b}\` succeeds`;
        const why: Record<Rule, string> = {
          all_success: "all_success needs every upstream task to succeed, so one failure is enough: the join can never run.",
          all_done: "all_done only asks that every upstream task has finished, whatever its state, so the join runs.",
          one_success: both ? "one_success needs at least one upstream success. There is none and there never will be, so the join can never run." : "one_success needs at least one upstream success, and there is one, so the join runs.",
        };
        return {
          kind: "choice",
          prompt: `${what}. The join task **${j}** waits for both and uses \`trigger_rule="${rule}"\`. What happens to it?`,
          options: shuffled,
          answer: right,
          explanation: `${why[rule]} With these rules a failed upstream task never makes the join \`skipped\`: that state comes from branching or an explicit skip.`,
          frame: graphFrame(tasks, (t) => (t.id === j ? "?" : states[t.id === a ? 0 : 1] === "failed" ? "failed" : "success")),
          data: { rule, both },
        };
      },
    },
  ],
});

/** A small random DAG for practice questions: every task after the first waits for one or two earlier ones. */
function pickDag(rng: Rng, n: number, longest: number): Task[] {
  for (let k = 0; k < 80; k++) {
    const names = rng.shuffle(NAME_POOL).slice(0, n);
    const tasks: Task[] = names.map((id, i) => {
      const deps: string[] = [];
      if (i > 0) {
        deps.push(names[rng.int(Math.max(0, i - 3), i - 1)]);
        if (i > 1 && rng.chance(0.4)) {
          const o = names[rng.int(0, i - 1)];
          if (!deps.includes(o)) deps.push(o);
        }
      }
      return { id, dur: rng.int(1, 6), deps };
    });
    const best = criticalPath(tasks);
    if (best.path.length >= longest) return tasks;
  }
  return [
    { id: "fetch", dur: 2, deps: [] },
    { id: "clean", dur: 3, deps: ["fetch"] },
    { id: "load", dur: 1, deps: ["clean"] },
    { id: "audit", dur: 2, deps: ["fetch"] },
  ].slice(0, n);
}
