import { resolveFrames, type Lane } from "../../../../learn/widgets/iv/model.ts";
import type { VizTestKit } from "../../testkit.ts";

/** The expected partitions, cuts and end times are worked out here with other code: a second-by-second simulation of the cores. */

const letterSum = (name: string) => [...name].reduce((n, ch) => n + (/\d/.test(ch) ? Number(ch) : "abcdefghijklmnopqrstuvwxyz".indexOf(ch) + 1), 0);
const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;

/** Event simulation: at each moment give the next task to the lowest-numbered idle core. */
function simulate(sizes: number[], cores: number): number {
  const queue = sizes.filter((x) => x > 0).map((mb) => mb / 10);
  const until = new Array<number>(cores).fill(0);
  let now = 0;
  while (queue.length) {
    const idle = until.findIndex((u) => u <= now + 1e-9);
    if (idle >= 0) until[idle] = now + queue.shift()!;
    else now = Math.min(...until);
  }
  return Math.max(...until);
}

function middle(sizes: number[]): number {
  // the value(s) with as many partitions below as above, found by removing the ends
  const xs = sizes.slice().sort((a, b) => a - b);
  while (xs.length > 2) {
    xs.pop();
    xs.shift();
  }
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

/** Spark's splitting rule on a partition made of many tiny map outputs of 0.1 MB, packed one by one. */
function pieces(mb: number, aim: number): number {
  let count = 0;
  let current = 0;
  let left = Math.round(mb * 10);
  while (left > 0) {
    if (current + 0.1 > aim + 1e-6) {
      count++;
      current = 0;
    }
    current += 0.1;
    left--;
  }
  return current < 0.2 * aim - 1e-6 && count > 0 ? count : count + 1;
}

export default function test(t: VizTestKit) {
  const mbOf = (label: string) => Number(label.split(":")[1]);
  for (const seed of t.seeds(150)) {
    const rng = t.rng(seed);
    const text = t.sim.input.random(rng);
    const keys = text.split(", ").map((x) => [x.split(":")[0], mbOf(x)] as const);
    const total = keys.reduce((n, [, mb]) => n + mb, 0);
    const parts = rng.pick([4, 6, 8]);
    const cores = rng.pick([3, 4, 6]);
    const salts = rng.pick([2, 4, 8]);
    for (const op of ["plain", "salt", "aqe"]) {
      const out = t.run(t.init(text), op, { parts: String(parts), cores: String(cores), ...(op === "salt" ? { salts: String(salts) } : {}) });
      const frames = resolveFrames(out.frames);
      const W = `${op} ${text} (${parts} partitions, ${cores} cores, ${salts} salts)`;

      // expected partition sizes
      const top = Math.max(...keys.map(([, mb]) => mb));
      const hot = keys.find(([, mb]) => mb === top)![0];
      const sizes = new Array<number>(parts).fill(0);
      for (const [k, mb] of keys) {
        if (op === "salt" && k === hot) for (let i = 0; i < salts; i++) sizes[letterSum(k + i) % parts] += mb / salts;
        else sizes[letterSum(k) % parts] += mb;
      }
      const rows = frames.filter((f) => !f.lanes!.axis);
      const lanesNow = (lanes: Lane[]) => lanes.filter((l) => /^p\d$/.test(l.id));
      const shown = lanesNow(rows.at(-1)!.lanes!.lanes);
      t.equal(shown.length, parts, `${W}: one lane per partition`);
      shown.forEach((l, p) => {
        // a label shows at most one decimal, so sum with that much slack
        const got = l.items.reduce((n, it) => n + mbOf(it.label), 0);
        t.check(Math.abs(got - sizes[p]) <= 0.06 * l.items.length, `${W}: P${p} holds ${got}, expected ${sizes[p]}`);
      });
      // every frame of the first half still shows all the data
      for (const f of rows) {
        const all = f.lanes!.lanes.flatMap((l) => l.items);
        t.check(Math.abs(all.reduce((n, it) => n + mbOf(it.label), 0) - total) <= 0.06 * all.length, `${W}: a frame lost data`);
      }

      // expected tasks
      let todo = sizes;
      if (op === "aqe") {
        const mid = middle(sizes);
        const isSkewed = (mb: number) => mb > 256 && mb > 5 * mid;
        const normal = sizes.filter((mb) => !isSkewed(mb));
        const aim = Math.max(64, normal.length ? normal.reduce((a, b) => a + b, 0) / normal.length : 0);
        const lanes = frames.at(-1)!.lanes!.lanes;
        const labels = lanes.flatMap((l) => l.items.map((it) => it.label));
        sizes.forEach((mb, p) => {
          const mine = labels.filter((x) => new RegExp(`^P${p}[a-z]?$`).test(x)).length;
          t.equal(mine, mb === 0 ? 0 : isSkewed(mb) ? pieces(mb, aim) : 1, `${W}: tasks for P${p} (${mb} MB, aim ${aim})`);
        });
        todo = lanes.flatMap((l) => l.items.map((it) => ({ label: it.label, mb: it.len! * 10 }))).sort((a, b) => (a.label < b.label ? -1 : 1)).map((x) => x.mb);
      }
      const end = simulate(todo, cores);
      const last = frames.at(-1)!.lanes!;
      t.check(near(last.markers![0].at, end), `${W}: ends at ${last.markers![0].at}, expected ${end}`);
      t.equal(out.result, `stage takes ${Math.round(end * 10) / 10} s`, `${W}: result`);
      // the timeline is possible: no core does two things at once, and all the work is on it
      for (const l of last.lanes) {
        let busyUntil = 0;
        for (const it of l.items) {
          t.check(it.at! >= busyUntil - 1e-6, `${W}: ${l.label} runs two tasks at once`);
          busyUntil = it.at! + it.len!;
        }
      }
      t.check(near(last.lanes.flatMap((l) => l.items).reduce((n, it) => n + it.len!, 0), total / 10), `${W}: the bars add up to the work`);
      t.check(end >= total / 10 / cores - 1e-6, `${W}: faster than the cores allow`);
      if (op === "plain") t.check(end >= top / 10 - 1e-6, `${W}: faster than its biggest key`);
    }
  }

  // the story of the default input and the presets
  const run = (text: string, op: string, extra: Record<string, string> = {}) => t.run(t.init(text), op, extra).result;
  const preset = (label: string) => t.sim.input.presets.find((p) => p.label === label)!.text;
  const text = t.sim.input.default;
  t.equal(run(text, "plain"), "stage takes 64 s", "default: the arena decides");
  t.equal(run(text, "plain", { parts: "8", cores: "6" }), "stage takes 64 s", "default: more partitions and cores change nothing");
  t.equal(run(text, "salt"), "stage takes 28 s", "default: four salts");
  t.equal(run(text, "aqe"), "stage takes 28 s", "default: AQE");
  t.equal(run(preset("Too small for AQE"), "aqe"), run(preset("Too small for AQE"), "plain"), "under 256 MB AQE changes nothing");
  t.equal(run(preset("Everything is one key"), "plain"), "stage takes 64 s", "one key");
  t.check(!t.sim.input.parse("arena:10, arena:20").ok, "a key listed twice is refused");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("stage-end", d, 40)) {
      const { sizes, cores } = q.data as { sizes: number[]; cores: number };
      t.check(near(q.answer as number, simulate(sizes, cores)), `stage end of ${sizes} on ${cores}: ${q.answer}`);
    }
    for (const q of t.questions("aqe-splits", d, 40)) {
      const { sizes } = q.data as { sizes: number[] };
      const big = sizes.reduce((a, b) => (b > a ? b : a));
      const f = big > 5 * middle(sizes);
      const b = big > 256;
      t.equal(q.answer, f && b ? 0 : f ? 1 : b ? 2 : 3, `AQE on ${sizes}`);
    }
    for (const q of t.questions("salt-size", d, 40)) {
      const { hot, salts, ask, rows } = q.data as { hot: number; salts: number; ask: string; rows: number };
      t.equal((q.answer as number) * (ask === "size" ? salts : 1), ask === "size" ? hot : rows * 100 * salts, "salting");
    }
  }
}
