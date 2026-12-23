import { resolveFrames } from "../../../../learn/widgets/iv/model.ts";
import type { VizTestKit } from "../../testkit.ts";

/**
 * The reference works per window instead of per event: a tap counts in window [s, s + 10) unless the batches before its
 * own already contained an event at s + 10 + delay or later. That is the watermark rule turned around, with no watermark
 * variable at all. (When it was written, the sim was also compared with PySpark 4.3 on 30
 * random streams that paused after each batch: same output.)
 */
interface Out {
  written: [number, number][];
  open: [number, number][];
  dropped: number;
}
function reference(times: number[], slide: number, delay: number, batch: number): Out {
  const batchOf = (i: number) => Math.floor(i / batch);
  const out: Out = { written: [], open: [], dropped: 0 };
  const rows: { order: number; start: number; count: number }[] = [];
  for (let s = 0; s <= 50; s += slide) {
    const closer = times.findIndex((t) => t >= s + 10 + delay);
    const closedAfter = closer < 0 ? Infinity : batchOf(closer);
    let count = 0;
    times.forEach((t, i) => {
      if (t < s || t >= s + 10) return;
      if (batchOf(i) <= closedAfter) count++;
      else out.dropped++;
    });
    if (count === 0) continue;
    if (closedAfter < Infinity) rows.push({ order: closedAfter, start: s, count });
    else out.open.push([s, count]);
  }
  out.written = rows.sort((a, b) => a.order - b.order || a.start - b.start).map((r) => [r.start, r.count]);
  return out;
}
const hhmm = (m: number) => `12:${m < 10 ? "0" : ""}${m}`;
const range = (s: number) => `${hhmm(s)}–${s + 10 === 60 ? "13:00" : hhmm(s + 10)}`;

export default function test(t: VizTestKit) {
  for (const seed of t.seeds(200)) {
    const rng = t.rng(seed);
    const text = t.sim.input.random(rng);
    const times = text.split(", ").map((x) => Number(x.split("@")[1]));
    const sliding = rng.chance(0.4);
    const delay = rng.pick([0, 5, 10, 15]);
    const batch = rng.int(1, 3);
    const out = t.run(t.init(text), "stream", { windows: sliding ? "sliding" : "tumbling", delay: String(delay), batch: String(batch) });
    const frames = resolveFrames(out.frames);
    const W = `${text} (${sliding ? "sliding" : "tumbling"}, delay ${delay}, ${batch} per batch)`;
    const ref = reference(times, sliding ? 5 : 10, delay, batch);

    const last = frames.at(-1)!;
    t.equal(last.tables!.tables[0].rows.map((r) => r.cells), ref.written.map(([s, n]) => [range(s), n]), `${W}: the output`);
    t.equal(out.result, `${ref.written.length} written, ${ref.dropped} dropped`, `${W}: result`);
    const windows = last.lanes!.lanes.find((l) => l.id === "windows")!.items;
    t.equal(windows.filter((w) => !last.lanes!.done!.includes(w.id)).map((w) => [w.at, Number(w.label)]), ref.open, `${W}: windows still open`);
    t.equal(last.lanes!.lanes.find((l) => l.id === "events")!.items.length, times.length, `${W}: every event was shown`);

    // frame by frame: the watermark never goes back and is the largest time seen minus the delay; written rows never change
    let markBefore = -Infinity;
    let rowsBefore: unknown[] = [];
    let queueBefore = times.length;
    frames.forEach((f, i) => {
      const queue = (f.stacks?.[0].items ?? []).length;
      t.check(queue <= queueBefore && queueBefore - queue <= batch, `${W}: frame ${i + 1} takes too many events at once`);
      queueBefore = queue;
      const seen = times.slice(0, times.length - queue);
      const mark = f.lanes!.markers?.find((m) => m.label === "watermark")?.at;
      if (mark !== undefined) {
        t.check(mark >= markBefore, `${W}: the watermark went back in frame ${i + 1}`);
        const now = Math.max(0, Math.max(...seen) - delay);
        const previous = seen.length > batch ? Math.max(0, Math.max(...seen.slice(0, Math.floor((seen.length - 1) / batch) * batch)) - delay) : -1;
        t.check(mark === now || mark === previous, `${W}: frame ${i + 1} has the watermark at ${mark}, expected ${previous} or ${now}`);
        markBefore = mark;
      }
      const rows = f.tables!.tables[0].rows.map((r) => r.cells);
      t.equal(rows.slice(0, rowsBefore.length), rowsBefore, `${W}: a written row changed in frame ${i + 1}`);
      rowsBefore = rows;
    });
  }

  const run = (text: string, params: Record<string, string> = {}) => t.run(t.init(text), "stream", params).result;
  const preset = (label: string) => t.sim.input.presets.find((p) => p.label === label)!.text;
  t.equal(run(t.sim.input.default), "2 written, 1 dropped", "default");
  t.equal(run(t.sim.input.default, { delay: "15" }), "1 written, 0 dropped", "default with a longer delay");
  t.equal(run(preset("One event from the future")), "1 written, 3 dropped", "a wrong clock closes windows too early");
  t.equal(run(preset("Late, but still in time")), "2 written, 0 dropped", "behind the watermark, window still open");
  t.equal(run(preset("A quiet stream")), "0 written, 0 dropped", "nothing closes without a later event");
  // checked with PySpark 4.3 too: 12:06 is dropped, 12:16 and 12:12 are behind the watermark and still count
  t.equal(run("a@5, b@8, c@14, d@22, a@6, b@16, c@12, d@40"), "3 written, 1 dropped", "late taps with an open and a closed window");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("watermark", d, 40)) {
      const { times, delay } = q.data as { times: number[]; delay: number };
      let best = times[0];
      for (const x of times) if (x > best) best = x;
      t.equal(q.answer, best - delay, `watermark of ${times}`);
      t.check(best - delay >= 0, "the watermark is not before 12:00");
    }
    for (const q of t.questions("late", d, 40)) {
      const { delay, latest, time } = q.data as { delay: number; latest: number; time: number };
      const { dropped } = reference([latest, time], 10, delay, 1);
      t.equal(q.answer, dropped ? 1 : 0, `${time} after ${latest}, delay ${delay}`);
      t.check(q.options![0].includes(range(Math.floor(time / 10) * 10)), "the first option names the window of the event");
    }
    for (const q of t.questions("dropped", d, 40)) {
      const { times, slide, delay, batch } = q.data as { times: number[]; slide: number; delay: number; batch: number };
      t.equal(q.answer, reference(times, slide, delay, batch).dropped, `dropped of ${times}`);
    }
  }
}
