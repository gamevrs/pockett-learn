import { resolveFrames, type ResolvedFrame } from "../../../../learn/widgets/iv/model.ts";
import type { VizTestKit } from "../../testkit.ts";

/** Checked against a small table model written here (Maps and plain arrays): never through the sim's own helpers. */

type Src = Map<string, { day: number; amount: number; changed: number }>;
type Tgt = [key: string, day: number, amount: number][];

function applyDay(src: Src, changes: string[], day: number) {
  for (const c of changes) {
    const [key, n] = c.split(":");
    const amount = Number(n);
    const had = src.get(key);
    if (amount === 0) src.delete(key);
    else if (had) src.set(key, { day: had.day, amount, changed: day });
    else src.set(key, { day, amount, changed: day });
  }
}
function applyLoad(src: Src, tgt: Tgt, how: string, day: number, share = 1): Tgt {
  const all = [...src].map(([key, r]) => ({ key, ...r }));
  const batch = how === "full" ? all : how === "partition" ? all.filter((r) => r.day === day) : all.filter((r) => r.changed === day);
  let out: Tgt = how === "full" ? [] : how === "partition" ? tgt.filter((t) => t[1] !== day) : tgt.slice();
  for (const r of batch.slice(0, share === 1 ? batch.length : Math.floor(batch.length * share))) {
    const hit = how === "merge" && out.some((t) => t[0] === r.key);
    out = hit ? out.map((t) => (t[0] === r.key ? [r.key, r.day, r.amount] : t)) : [...out, [r.key, r.day, r.amount]];
  }
  return out;
}
/** The input text cut into days the way the sim promises: up to three, sizes differing by at most one, longer first. */
function daysOf(text: string): string[][] {
  const items = text.split(", ");
  const n = Math.min(3, items.length);
  const out: string[][] = Array.from({ length: n }, () => []);
  let i = 0;
  for (let d = 0; d < n; d++) while (out[d].length < Math.ceil((items.length - d) / n)) out[d].push(items[i++]);
  return out;
}
const sorted = (t: Tgt) => t.map((r) => r.join("/")).sort();
const table = (f: ResolvedFrame, id: string) => f.tables!.tables.find((t) => t.id === id)!;
const targetOf = (f: ResolvedFrame) => sorted(table(f, "tgt").rows.map((r) => r.cells as Tgt[number]));
const HOWS = ["full", "append", "merge", "partition"];

export default function test(t: VizTestKit) {
  for (const seed of t.seeds(200)) {
    const rng = t.rng(seed);
    const text = t.sim.input.random(rng);
    const days = daysOf(text);
    let state = t.init(text);
    const src: Src = new Map();
    let tgt: Tgt = [];
    let day = 1;
    applyDay(src, days[0], 1);
    for (let step = 0; step < 14; step++) {
      const W = `${text}, step ${step + 1}`;
      if (day < days.length && rng.chance(0.25)) {
        const out = t.run(state, "next-day");
        day++;
        applyDay(src, days[day - 1], day);
        const last = resolveFrames(out.frames).at(-1)!;
        t.equal(table(last, "src").rows.map((r) => r.cells.join("/")).sort(), [...src].map(([k, r]) => `${k}/${r.day}/${r.amount}/${r.changed}`).sort(), `${W}: the source after day ${day}`);
        t.equal(targetOf(last), sorted(tgt), `${W}: a new day leaves the target alone`);
        state = out.state;
        continue;
      }
      const how = rng.pick(HOWS);
      const forDay = rng.int(1, day);
      const crash = rng.chance(0.25);
      const whole = applyLoad(src, tgt, how, forDay);
      const out = t.run(state, "load", { how, day: String(forDay), crash }, true);
      if (whole.length > 12) {
        t.check(Boolean(out.error), `${W}: refuses to grow past 12 rows`);
        continue;
      }
      t.check(!out.error, `${W}: ${how} runs`);
      tgt = crash ? applyLoad(src, tgt, how, forDay, 0.5) : whole;
      const frames = resolveFrames(out.frames);
      t.equal(targetOf(frames.at(-1)!), sorted(tgt), `${W}: ${how} for day ${forDay}${crash ? ", crashed" : ""}`);
      t.equal(frames.at(-1)!.vars, { "source total": [...src.values()].reduce((n, r) => n + r.amount, 0), "target total": tgt.reduce((n, r) => n + r[2], 0) }, `${W}: totals`);

      // rows only leave on the frame after they were struck out, and at most one row is written per frame
      frames.forEach((f, i) => {
        if (!i) return;
        const before = table(frames[i - 1], "tgt").rows;
        const now = table(f, "tgt").rows;
        const struck = new Set(frames[i - 1].tables!.struck ?? []);
        t.check(before.every((r) => struck.has(r.id) || now.some((x) => x.id === r.id)), `${W}: a target row vanished without being struck (frame ${i + 1})`);
        t.check(now.filter((r) => !before.some((x) => x.id === r.id)).length <= 1, `${W}: more than one row written at once (frame ${i + 1})`);
      });

      // the verdict is honest: it says "matches" exactly when both tables hold the same orders
      const same = JSON.stringify(sorted(tgt)) === JSON.stringify([...src].map(([k, r]) => `${k}/${r.day}/${r.amount}`).sort());
      t.equal(frames.at(-1)!.note.includes("matches the source"), same, `${W}: the verdict`);
      state = out.state;

      // idempotence: the same load again changes nothing, except for append
      if (!crash && how !== "append") t.equal(targetOf(resolveFrames(t.run(state, "load", { how, day: String(forDay) }).frames).at(-1)!), sorted(tgt), `${W}: ${how} twice is ${how} once`);
    }
  }

  // fixed cases: what the presets and the intro claim
  const preset = (label: string) => t.sim.input.presets.find((p) => p.label === label)!.text;
  const play = (text: string, steps: [string, Record<string, unknown>?][]) => steps.reduce((s, [op, p]) => t.run(s, op, p).state, t.init(text));
  const target = (s: unknown) => (t.sim.snapshot!(s) as { target: string[] }).target;
  t.equal(target(play(preset("Only new orders"), [["load"], ["load"]])), ["A1:20", "A1:20", "A2:15", "A2:15"], "append twice doubles the day");
  t.equal(target(play(preset("Only new orders"), [["load", { how: "append", crash: true }], ["load"]])), ["A1:20", "A1:20", "A2:15"], "append after a crash repeats the first half");
  t.equal(target(play(preset("Only new orders"), [["load", { how: "partition", crash: true }], ["load", { how: "partition" }]])), ["A1:20", "A2:15"], "overwriting repairs the crash");
  const twoDays = (how: string): [string, Record<string, unknown>?][] => [["load", { how }], ["next-day"], ["load", { how }]];
  t.equal(target(play(preset("An old order changes"), twoDays("merge"))), ["A1:35", "A2:15"], "merge picks up the change");
  t.equal(target(play(preset("An old order changes"), twoDays("partition"))), ["A1:20", "A2:15"], "overwriting day 2 misses a change to a day 1 order");
  t.equal(target(play(preset("An order is deleted"), twoDays("merge"))), ["A1:20", "A2:15"], "merge misses the delete");
  t.equal(target(play(preset("An order is deleted"), twoDays("full"))), ["A2:15"], "a full load sees the delete");

  /** Day 1 once, then the last day `runs` times. */
  const model = (days: string[][], how: string, runs: number) => {
    const src: Src = new Map();
    let tgt: Tgt = [];
    days.forEach((d, i) => {
      applyDay(src, d, i + 1);
      for (let r = 0; r < (i === days.length - 1 ? runs : 1); r++) tgt = applyLoad(src, tgt, how, i + 1);
    });
    return { src, tgt };
  };
  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("after-retry", d, 40)) {
      const { days, strategy, ask } = q.data as { days: string[][]; strategy: string; ask: string };
      const { tgt } = model(days, strategy, 2);
      t.equal(q.answer, ask === "rows" ? tgt.length : tgt.reduce((n, r) => n + r[2], 0), `${strategy} after a retry: ${ask}`);
    }
    for (const q of t.questions("which-load", d, 40)) {
      const { days, runs, options } = q.data as { days: string[][]; runs: number; options: string[] };
      const shown = targetOf(resolveFrames([q.frame!])[0]);
      const fits = options.map((how, i) => (JSON.stringify(sorted(model(days, how, runs).tgt)) === JSON.stringify(shown) ? i : -1)).filter((i) => i >= 0);
      t.equal(fits, [q.answer], "exactly one load leaves this target");
    }
    for (const q of t.questions("wrong-row", d, 40)) {
      const { days, strategy } = q.data as { days: string[][]; strategy: string };
      const { src, tgt } = model(days, strategy, 1);
      const f = resolveFrames([q.frame!])[0];
      t.equal(targetOf(f), sorted(tgt), "the target on screen");
      const wrong = table(f, "tgt").rows.filter((r) => src.get(String(r.cells[0]))?.amount !== r.cells[2]);
      t.equal(wrong.map((r) => r.id), [q.answer], "exactly one wrong row");
    }
  }
}
