import { resolveFrames } from "../../../../learn/widgets/iv/model.ts";
import type { VizTestKit } from "../../testkit.ts";

/**
 * Checked against a second scheduler written here in a different style (a loop over every whole minute, no jumping
 * between events), plus invariants of any correct schedule. Nothing is taken from the sim's own helpers.
 */

type T = { id: string; dur: number; deps: string[] };
type Rule = "all_success" | "all_done" | "one_success";
type Att = { task: string; n: number; slot: number; start: number; end: number };

const parse = (text: string): T[] =>
  text.split(",").map((part) => {
    const m = /^\s*(\w+):(\d+)(?:\s+after\s+(.*))?$/.exec(part)!;
    return { id: m[1], dur: Number(m[2]), deps: (m[3] ?? "").split(" ").filter(Boolean) };
  });

/** Longest chain in minutes, by a plain recursion. */
function longest(tasks: T[]): number {
  const memo: Record<string, number> = {};
  const f = (id: string): number => (memo[id] ??= tasks.find((t) => t.id === id)!.dur + Math.max(0, ...tasks.find((t) => t.id === id)!.deps.map(f)));
  return Math.max(...tasks.map((t) => f(t.id)));
}

function below(tasks: T[], id: string): number {
  const seen = new Set<string>();
  let frontier = [id];
  while (frontier.length) {
    const next: string[] = [];
    for (const u of frontier) for (const t of tasks) if (t.deps.includes(u) && !seen.has(t.id)) {
      seen.add(t.id);
      next.push(t.id);
    }
    frontier = next;
  }
  return seen.size;
}

interface Opt { slots: number; fail: string; fails: number; retries: number; delay: number; rule: Rule }

/** One loop pass per minute. */
function reference(tasks: T[], o: Opt) {
  const status: Record<string, string> = {};
  const tries: Record<string, number> = {};
  const due: Record<string, number> = {};
  const busyUntil: number[] = Array(o.slots).fill(-1); // minute at which the slot frees up
  const running: Att[] = [];
  const atts: Att[] = [];
  for (const t of tasks) {
    status[t.id] = "none";
    tries[t.id] = 0;
  }
  const joinRule = (t: T): Rule => (t.deps.length > 1 ? o.rule : "all_success");
  const verdict = (t: T) => {
    const ups = t.deps.map((d) => status[d]);
    const good = ups.filter((u) => u === "success").length;
    const bad = ups.filter((u) => u === "failed" || u === "upstream_failed").length;
    const r = joinRule(t);
    if (!t.deps.length) return "go";
    if (r === "all_success") return bad ? "dead" : good === ups.length ? "go" : "wait";
    if (r === "all_done") return good + bad === ups.length ? "go" : "wait";
    return good ? "go" : bad === ups.length ? "dead" : "wait";
  };
  for (let minute = 0; minute < 500; minute++) {
    for (const a of running.filter((r) => r.end === minute)) {
      running.splice(running.indexOf(a), 1);
      const fails = a.task === o.fail && a.n <= o.fails;
      if (!fails) status[a.task] = "success";
      else if (a.n <= o.retries) {
        status[a.task] = "retry";
        due[a.task] = minute + o.delay;
      }
      else status[a.task] = "failed";
    }
    for (let changed = true; changed; ) {
      changed = false;
      for (const t of tasks) if (tries[t.id] === 0 && status[t.id] === "none" && verdict(t) === "dead") {
        status[t.id] = "upstream_failed";
        changed = true;
      }
    }
    const ready = tasks.filter((t) => (tries[t.id] === 0 ? status[t.id] === "none" && verdict(t) === "go" : status[t.id] === "retry" && due[t.id] <= minute));
    ready.sort((a, b) => below(tasks, b.id) - below(tasks, a.id) || tasks.indexOf(a) - tasks.indexOf(b));
    for (const t of ready) {
      const slot = busyUntil.findIndex((b) => b <= minute);
      if (slot < 0) continue;
      tries[t.id]++;
      const a = { task: t.id, n: tries[t.id], slot: slot + 1, start: minute, end: minute + t.dur };
      busyUntil[slot] = a.end;
      running.push(a);
      atts.push(a);
      status[t.id] = "running";
    }
    const retrying = tasks.some((t) => status[t.id] === "retry");
    if (!running.length && !retrying) break;
  }
  const leaves = tasks.filter((t) => !tasks.some((x) => x.deps.includes(t.id)));
  const run = leaves.some((l) => status[l.id] === "failed" || status[l.id] === "upstream_failed") ? "failed" : "success";
  return { atts, status, run, end: Math.max(0, ...atts.map((a) => a.end)) };
}

export default function test(t: VizTestKit) {
  const sim = t.sim;
  for (const seed of t.seeds(160)) {
    const rng = t.rng(seed);
    const text = sim.input.random(rng);
    const tasks = parse(text);
    const o: Opt = {
      slots: rng.int(1, 4),
      fail: rng.pick(["none", ...tasks.map((x) => x.id)]),
      fails: rng.int(0, 4),
      retries: rng.int(0, 3),
      delay: rng.int(0, 3),
      rule: rng.pick(["all_success", "all_done", "one_success"] as Rule[]),
    };
    const W = `${text} ${JSON.stringify(o)}`;
    const out = t.run(t.init(text), "run", o as unknown as Record<string, unknown>);
    const ref = reference(tasks, o);

    // the schedule drawn in the last frame is the reference's schedule
    const last = resolveFrames(out.frames).at(-1)!;
    const drawn: Att[] = last.lanes!.lanes.filter((l) => l.id.startsWith("slot")).flatMap((l, i) =>
      l.items.map((it) => {
        const [task, n] = it.label.split(" ");
        return { task, n: Number(n ?? 1), slot: i + 1, start: it.at!, end: it.at! + it.len! };
      }),
    );
    const key = (a: Att) => `${a.start}/${a.slot}/${a.task}/${a.n}/${a.end}`;
    t.equal(drawn.map(key).sort(), ref.atts.map(key).sort(), `${W}: attempts`);
    t.equal(out.result, `${ref.run}, ${ref.end} min`, `${W}: result line`);

    // the picture's final states agree with the reference
    const badge = last.graph!.badges ?? {};
    const word: Record<string, string> = { success: "success", failed: "failed", retry: "retry", upstream_failed: "up_fail" };
    for (const x of tasks) t.equal(badge[x.id], word[ref.status[x.id]], `${W}: final state of ${x.id}`);

    // invariants of any correct schedule
    for (const a of ref.atts) {
      const sameSlot = ref.atts.filter((b) => b !== a && b.slot === a.slot);
      t.check(sameSlot.every((b) => b.end <= a.start || b.start >= a.end), `${W}: a slot runs two attempts at once`);
    }
    for (let m = 0; m < ref.end; m++) t.check(ref.atts.filter((a) => a.start <= m && m < a.end).length <= o.slots, `${W}: more attempts than slots at ${m}`);
    for (const x of tasks) t.check(ref.atts.filter((a) => a.task === x.id).length <= o.retries + 1, `${W}: ${x.id} tried too often`);
    if (o.fail === "none" || o.fails === 0) {
      t.equal(ref.run, "success", `${W}: nothing fails, so the run succeeds`);
      if (o.rule !== "one_success") t.check(ref.end >= longest(tasks), `${W}: faster than the longest chain`);
      if (o.slots >= tasks.length) t.equal(ref.end, longest(tasks), `${W}: with slots to spare the run takes as long as the longest chain`);
      if (o.slots === 1) t.equal(ref.end, tasks.reduce((n, x) => n + x.dur, 0), `${W}: one slot runs everything in a row`);
      const start = (id: string) => ref.atts.find((a) => a.task === id)!;
      for (const x of tasks) for (const d of x.deps) if (o.rule === "all_success" || x.deps.length < 2) t.check(start(x.id).start >= start(d).end, `${W}: ${x.id} started before ${d} was done`);
    }
    // frames: a block never moves or changes length once drawn
    const seen = new Map<string, string>();
    for (const f of resolveFrames(out.frames)) for (const l of f.lanes!.lanes) for (const it of l.items) {
      const now = `${l.id}/${it.at}/${it.len}`;
      t.check((seen.get(it.id) ?? now) === now, `${W}: block ${it.id} changed place`);
      seen.set(it.id, now);
    }
  }

  // fixed cases: the presets' claims
  const run = (text: string, o: Partial<Opt>) => t.run(t.init(text), "run", { slots: 2, fail: "none", fails: 0, retries: 0, delay: 0, rule: "all_success", ...o } as Record<string, unknown>).result;
  const preset = (label: string) => sim.input.presets.find((p) => p.label === label)!.text;
  t.equal(run(preset("Two branches that join"), {}), "success, 12 min", "default DAG on two slots: the chain extract, clean, enrich, load, report");
  t.equal(run(preset("Wide fan-out"), { slots: 1 }), "success, 14 min", "fan-out on one slot: 1 + 4 x 3 + 1");
  t.equal(run(preset("Wide fan-out"), { slots: 4 }), "success, 5 min", "fan-out on four slots");
  t.equal(run(preset("A single chain"), { slots: 4 }), "success, 8 min", "slots do not help a chain");
  const slow = preset("One slow side");
  t.equal(run(slow, { fail: "fast", fails: 1, rule: "all_success" }), "failed, 7 min", "join is upstream_failed at minute 2; the slow side still finishes at 7");
  t.equal(run(slow, { fail: "fast", fails: 1, rule: "all_done" }), "success, 9 min", "all_done waits for the slow side, then runs the join");
  t.equal(run(slow, { fail: "fast", fails: 1, rule: "one_success" }), "success, 9 min", "one_success: the slow side is the success it needs");
  t.equal(run(slow, { fail: "slow", fails: 1, rule: "one_success" }), "success, 7 min", "join starts at 2 on fast alone; the run succeeds though slow failed");
  t.equal(run(slow, { fail: "slow", fails: 1, retries: 1, delay: 2 }), "success, 17 min", "slow fails at 7, retries at 9, ends at 15; the join takes 2 more");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("fastest", d, 40)) t.equal(q.answer, longest(parse((q.data as { tasks: string }).tasks)), "fastest run");
    for (const q of t.questions("first-in-line", d, 40)) {
      const tasks = parse((q.data as { tasks: string }).tasks);
      const heads = tasks.filter((x) => x.deps.join() === "start").map((x) => x.id);
      const counts = heads.map((h) => below(tasks, h));
      const best = Math.max(...counts);
      t.equal(counts.filter((c) => c === best).length, 1, "one clear winner");
      t.equal(q.answer, heads[counts.indexOf(best)], "the head with most tasks below");
    }
    for (const q of t.questions("join-rule", d, 40)) {
      const { rule, both } = q.data as { rule: Rule; both: boolean };
      const runs = rule === "all_done" || (rule === "one_success" && !both);
      const picked = q.options![q.answer as number];
      t.check(runs ? /runs/.test(picked) : /upstream_failed/.test(picked), `join with ${rule}${both ? " both failed" : ""}: ${picked}`);
    }
  }
}
