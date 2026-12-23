import { tagsFor, type LaneItem, type LaneMarker, type TableRow, type TraceLanes, type TraceTables } from "../../../../learn/widgets/iv/model.ts";
import { eventsInput } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizQuestion, type VizRecord } from "../../types.ts";
import { listed, plural } from "./_spark.ts";

/**
 * Counting events per event-time window with a watermark, the way Structured Streaming does it in append mode:
 * the stream arrives in micro-batches; a batch is judged by the watermark left by the batches before it; after the batch
 * the watermark moves to (latest event time - delay) and never back; a window is closed and written once its end is at or
 * behind the watermark; a row whose window is closed is dropped. Times are minutes after 12:00.
 *
 * Spark 4.3 gives the same output on random streams when the stream pauses after every batch, so that its empty clean-up
 * batch runs (spark.sql.streaming.noDataMicroBatches.enabled, on by default). With batches back to back it judges late
 * rows by the watermark of one batch earlier, so it can accept a row this simulator drops. The intro says so.
 */

const LEN = 10;
/** Events run from FIRST to LAST, so that no window starts before 12:00 and the axis fits a phone. */
const FIRST = 5;
const LAST = 45;

export interface StreamWindowsState {
  events: VizRecord[];
}

type Slide = 5 | 10;
interface Settings {
  slide: Slide;
  delay: number;
  batch: number;
}
interface Batch {
  events: VizRecord[];
  /** The watermark this batch is judged by. */
  before: number | null;
  /** Window starts each event is counted in, and the ones that were closed already. */
  counted: number[][];
  missed: number[][];
  after: number;
  max: number;
  /** Windows that close after this batch: [start, count]. */
  closed: [number, number][];
  /** Counts per open window after this batch and its closings. */
  open: [number, number][];
}

// ── the algorithm, without frames ──

const clock = (m: number) => `${12 + Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
const span = (start: number) => `${clock(start)}–${clock(start + LEN)}`;

/** Starts of the windows [start, start + 10) that an event at time t belongs to, in order. */
function windowsOf(t: number, slide: Slide): number[] {
  const out: number[] = [];
  for (let s = Math.floor(t / slide) * slide; s > t - LEN; s -= slide) out.unshift(s);
  return out;
}

function process(events: VizRecord[], { slide, delay, batch }: Settings): Batch[] {
  const counts = new Map<number, number>();
  let mark: number | null = null;
  let max = -Infinity;
  const out: Batch[] = [];
  for (let i = 0; i < events.length; i += batch) {
    const part = events.slice(i, i + batch);
    const before = mark;
    const isClosed = (s: number) => before !== null && s + LEN <= before;
    const all = part.map((e) => windowsOf(e.value, slide));
    const counted = all.map((ws) => ws.filter((s) => !isClosed(s)));
    const missed = all.map((ws) => ws.filter(isClosed));
    for (const s of counted.flat()) counts.set(s, (counts.get(s) ?? 0) + 1);
    max = Math.max(max, ...part.map((e) => e.value));
    const after = max - delay;
    mark = after;
    const sorted = [...counts].sort((a, b) => a[0] - b[0]);
    const closed = sorted.filter(([s]) => s + LEN <= after);
    for (const [s] of closed) counts.delete(s);
    out.push({ events: part, before, counted, missed, after, max, closed, open: sorted.filter(([s]) => s + LEN > after) });
  }
  return out;
}

const droppedRows = (bs: Batch[]) => bs.reduce((n, b) => n + b.missed.flat().length, 0);

// ── frames ──

const AXIS = { from: 0, to: 55, clock: "12:00", ticks: [0, 10, 20, 30, 40, 50] };

function view(s: StreamWindowsState): VizFrame {
  const tags = tagsFor(s.events.map((e) => e.key));
  return {
    lanes: { axis: AXIS, lanes: [{ id: "events", label: "Events", sub: "by event time", items: s.events.map((e) => ({ id: e.id, label: e.key, tag: tags[e.key], at: e.value })) }] },
    stacks: [{ label: "Order of arrival", kind: "queue", items: s.events.map((e) => `${e.key} ${clock(e.value)}`) }],
    note: `${plural(s.events.length, "event")}, placed by the time they happened. They arrive in the order of the queue, not in the order of the clock.`,
  };
}

function runStream(s: StreamWindowsState, set: Settings) {
  const tags = tagsFor(s.events.map((e) => e.key));
  const batches = process(s.events, set);
  const frames: VizFrame[] = [];
  const seen: VizRecord[] = [];
  const written: TableRow[] = [];
  const done: string[] = [];
  const lost: string[] = [];
  let windows = new Map<number, number>();
  let finished: [number, number][] = [];
  let mark: number | null = null;
  let max = -1;
  let dropped = 0;
  let queue = s.events.slice();

  const winId = (start: number) => `w${start}`;
  const picture = (marks: Partial<TraceLanes>): TraceLanes => {
    const markers: LaneMarker[] = [];
    if (mark !== null) markers.push({ at: Math.max(0, mark), label: "watermark" });
    if (max >= 0 && (mark === null || max !== mark)) markers.push({ at: max, label: "latest event" });
    const all = [...finished, ...windows].sort((a, b) => a[0] - b[0]);
    return {
      axis: AXIS,
      lanes: [
        { id: "windows", label: "Windows", sub: "events counted in each", items: all.map(([start, n]): LaneItem => ({ id: winId(start), label: String(n), at: start, len: LEN })) },
        { id: "events", label: "Events", sub: "by event time", items: seen.slice().sort((a, b) => a.value - b.value).map((e): LaneItem => ({ id: e.id, label: e.key, tag: tags[e.key], at: e.value })) },
      ],
      markers,
      ...marks,
      done: [...done, ...lost.filter((id) => !marks.roles?.removed?.includes(id)), ...(marks.done ?? [])],
    };
  };
  const table = (marks: Partial<TraceTables> = {}): TraceTables => ({ tables: [{ id: "out", title: "Written to the output", columns: ["window", "events"], rows: written.slice() }], ...marks });
  const show = (note: string, marks: Partial<TraceLanes> = {}, extra: Partial<VizFrame> = {}) =>
    frames.push({
      lanes: picture(marks),
      stacks: [{ label: "Arriving next", kind: "queue", items: queue.map((e) => `${e.key} ${clock(e.value)}`) }],
      tables: table(),
      vars: { watermark: mark === null ? "none yet" : mark < 0 ? "before 12:00" : clock(mark), dropped },
      note,
      ...extra,
    });

  show(`Events are counted in windows of ${LEN} minutes${set.slide === 5 ? ", and a new window starts every 5" : ""}. The watermark will trail the latest event by ${set.delay} minutes.`, {}, { line: 1 });

  for (const [n, b] of batches.entries()) {
    queue = queue.slice(b.events.length);
    seen.push(...b.events);
    const names = (es: VizRecord[]) => listed(es.map((e) => `**${e.key}** ${clock(e.value)}`));
    // rows that count
    const good = b.events.filter((_, i) => b.counted[i].length > 0);
    const touched = [...new Set(b.counted.flat())].sort((x, y) => x - y);
    for (const start of touched) windows.set(start, (windows.get(start) ?? 0) + b.counted.flat().filter((x) => x === start).length);
    const title = set.batch === 1 ? "" : `Batch ${n + 1}: `;
    if (good.length) {
      const late = good.filter((e) => b.before !== null && e.value < b.before);
      const where = touched.length === 1 ? `the window ${span(touched[0])}` : `${touched.length} windows`;
      show(
        `${title}${names(good)} ${good.length === 1 ? "arrives and counts" : "arrive and count"} in ${where}.${late.length ? ` ${late.length === 1 ? "It is" : `${plural(late.length, "event")} of them ${late.length === 1 ? "is" : "are"}`} behind the watermark, but the window is still open.` : ""}`,
        { roles: { swap: good.map((e) => e.id), compare: touched.map(winId) } },
        { line: 3 },
      );
    }
    // rows whose window is gone
    const bad = b.events.filter((_, i) => b.missed[i].length > 0);
    if (bad.length) {
      const gone = [...new Set(b.missed.flat())].sort((x, y) => x - y);
      const rows = b.missed.flat().length;
      dropped += rows;
      const entirely = bad.filter((e) => b.counted[b.events.indexOf(e)].length === 0);
      lost.push(...entirely.map((e) => e.id));
      show(
        `${title}${names(bad)} ${bad.length === 1 ? "is" : "are"} too late for ${gone.length === 1 ? span(gone[0]) : `${gone.length} windows`}: ${gone.length === 1 ? "that window has" : "those windows have"} closed. ${entirely.length < bad.length ? "Only the open window counts it." : bad.length === 1 ? "The event is dropped." : "They are dropped."}`,
        { roles: { removed: [...bad.map((e) => e.id), ...gone.map(winId).filter((id) => finished.some(([x]) => winId(x) === id))] } },
        { line: 2 },
      );
    }
    // the watermark moves, windows close
    const moved = b.before === null || b.after > b.before;
    max = b.max;
    mark = b.after;
    if (moved && !b.closed.length) {
      show(`The latest event is from ${clock(b.max)}, so the watermark moves to ${b.after < 0 ? "a time before 12:00" : clock(b.after)}. No window ends before that, so nothing closes.`, {}, { line: 4 });
    } else if (moved) {
      show(`The latest event is from ${clock(b.max)}, so the watermark moves to ${clock(b.after)}. ${b.closed.length === 1 ? `The window ${span(b.closed[0][0])} ends` : `${b.closed.length} windows end`} at or before that.`, { roles: { compare: b.closed.map(([x]) => winId(x)) } }, { line: 4 });
      finished = [...finished, ...b.closed];
      windows = new Map(b.open);
      const fresh = b.closed.map(([x, c]): TableRow => ({ id: `o${x}`, cells: [span(x), c] }));
      written.push(...fresh);
      done.push(...b.closed.map(([x]) => winId(x)));
      show(`${b.closed.length === 1 ? "It is" : "They are"} closed: the final ${b.closed.length === 1 ? "count goes" : "counts go"} to the output, and Spark can forget ${b.closed.length === 1 ? "that window" : "those windows"}.`, {}, { tables: table({ roles: { swap: fresh.map((r) => r.id) } }), line: 5 });
    }
  }
  const open = windows.size;
  show(
    `The input ends: ${plural(written.length, "window")} written, ${dropped ? `${plural(dropped, "row")} dropped` : "nothing dropped"}. ${open ? `${plural(open, "window")} ${open === 1 ? "is" : "are"} still open, waiting for a later event to move the watermark.` : ""}`.trim(),
    { roles: { sorted: [...windows.keys()].map(winId) } },
    { line: 6 },
  );
  return { frames, written: written.length, dropped };
}

// ── practice ──

const NAMES = ["ana", "bo", "cy", "dee"];
/** Times that mostly go up, with a few stragglers. */
function eventTimes(rng: Rng, n: number, lateness: number): number[] {
  let t = rng.int(FIRST, 12);
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    out.push(i > 1 && rng.chance(0.35) ? Math.max(FIRST, t - rng.int(3, lateness)) : t);
    t = Math.min(LAST, t + rng.int(2, 9));
  }
  return out;
}
const eventsOf = (rng: Rng, times: number[]): VizRecord[] => times.map((value, i) => ({ id: `r${i + 1}`, key: rng.pick(NAMES), value }));

const base = eventsInput({
  label: "Events, in the order they arrive (name@minutes after 12:00)",
  minLen: 1,
  maxLen: 12,
  min: FIRST,
  max: LAST,
  maxKeys: 6,
  maxKeyLen: 3,
  randomKeys: NAMES,
  default: "ana@6, bo@9, cy@14, ana@8, bo@22, dee@17, cy@7, ana@31, bo@28",
  presets: [
    { label: "All in order", text: "ana@6, bo@9, cy@14, ana@17, bo@22, dee@28, cy@33" },
    { label: "One event from the future", text: "ana@6, bo@9, cy@45, ana@11, bo@14, dee@21" },
    { label: "Late, but still in time", text: "ana@12, bo@24, cy@16, dee@13, ana@36" },
    { label: "A quiet stream", text: "ana@6, bo@9, cy@8" },
  ],
});

const settings = (p: Record<string, unknown>): Settings => ({ slide: p.windows === "sliding" ? 5 : 10, delay: Number(p.delay), batch: Number(p.batch) });

export default defineSim<StreamWindowsState, VizRecord[]>({
  slug: "stream-windows",
  title: "Stream windows",
  category: "data-systems",
  summary: "Count late, out-of-order events per time window, and see when the watermark closes one.",
  intro:
    "Turnstiles send a tap each time somebody walks through. `ana@6` happened at 12:06, but a tap can arrive late, after newer ones. We count taps per ten minutes of **event time**, the time they happened.\n\nThe **watermark** decides how long to wait: it trails the latest event seen by a fixed delay and never moves back. When the end of a window is at or behind the watermark, the window closes, its count is written, and later taps for it are dropped.\n\nThis follows Spark's Structured Streaming in **append** mode. Spark works in small **micro-batches**, and each batch is judged by the watermark left by the one before it. Raise the events per batch and see a late tap get through.\n\nWe assume the stream pauses after each batch. When batches follow each other without a pause, Spark may accept a late tap for one batch longer: it only promises never to drop a tap that is within the delay.",
  kind: "algorithm",
  keywords: ["watermark", "event time", "late data", "tumbling window", "sliding window", "structured streaming", "micro-batch", "append mode"],
  complexity: [
    { label: "Work per event", value: "windows it falls in", note: "One for tumbling windows, window ÷ slide for sliding ones." },
    { label: "State", value: "open windows only", note: "Without a watermark, Spark would have to keep every window for ever." },
    { label: "Delay of the result", value: "≥ the watermark delay", note: "A longer delay loses fewer events and writes each count later." },
  ],
  input: {
    ...base,
    random(rng) {
      return eventsOf(rng, eventTimes(rng, rng.int(6, 10), 16)).map((e) => `${e.key}@${e.value}`).join(", ");
    },
  },
  init: (events) => ({ events }),
  view,
  ops: [
    {
      id: "stream",
      label: "Process the stream",
      params: [
        { id: "windows", label: "Windows", kind: "choice", options: [{ value: "tumbling", label: "Tumbling (every 10)" }, { value: "sliding", label: "Sliding (every 5)" }], default: "tumbling" },
        { id: "delay", label: "Watermark delay", kind: "choice", options: [0, 5, 10, 15].map((n) => ({ value: String(n), label: `${n} min` })), default: "5" },
        { id: "batch", label: "Events per batch", kind: "choice", options: [1, 2, 3].map((n) => ({ value: String(n), label: String(n) })), default: "1" },
      ],
      run(s, p) {
        const { frames, written, dropped } = runStream(s, settings(p));
        return { frames, state: s, result: `${written} written, ${dropped} dropped` };
      },
    },
  ],
  code: {
    stream: ["for each micro-batch of events:", "  window already closed: drop the row", "  else: add 1 to each window it falls in", "  watermark = max(event time seen) - delay", "  write and forget windows ending by the watermark", "windows still open stay in memory"],
  },
  practice: [
    {
      id: "watermark",
      label: "Where the watermark is",
      generate(rng, d): VizQuestion {
        const events = eventsOf(rng, eventTimes(rng, 3 + d, 12));
        const delay = rng.pick([5, 10]);
        const top = Math.max(...events.map((e) => e.value));
        // small delays and late events only: keep the watermark at or after 12:00
        const answer = Math.max(...events.map((e) => e.value)) - delay;
        if (answer < 0) events[events.length - 1] = { ...events[events.length - 1], value: 20 };
        const times = events.map((e) => e.value);
        const result = Math.max(...times) - delay;
        const tags = tagsFor(events.map((e) => e.key));
        return {
          kind: "number",
          prompt: `These events arrived in this order: ${events.map((e) => `${e.key} ${clock(e.value)}`).join(", ")}. The delay is **${delay} minutes**. How many minutes after 12:00 is the watermark now?`,
          answer: result,
          explanation: `The latest event time seen is ${clock(Math.max(...times))}. Minus ${delay} minutes: ${clock(result)}.${times[times.length - 1] < top ? " The last event to arrive is older, and an older event never moves the watermark back." : ""}`,
          frame: { lanes: { axis: AXIS, lanes: [{ id: "events", label: "Events", sub: "by event time", items: events.map((e): LaneItem => ({ id: e.id, label: e.key, tag: tags[e.key], at: e.value })) }] }, note: `${plural(events.length, "event")} so far, one at a time.` },
          data: { times, delay },
        };
      },
    },
    {
      id: "late",
      label: "Counted or dropped",
      generate(rng, d): VizQuestion {
        // a watermark and one more event: before it or after it, its window open or closed
        for (let k = 0; ; k++) {
          const delay = rng.pick(d === 1 ? [5] : [5, 10]);
          const latest = k < 60 ? rng.int(18, LAST - 5) : 27;
          const mark = latest - delay;
          const kind = d === 1 ? rng.int(0, 1) : rng.int(0, 2);
          // 0: newer than the watermark; 1: window closed; 2: behind the watermark, window open
          const lo = kind === 0 ? mark + 1 : kind === 1 ? FIRST : Math.floor(mark / LEN) * LEN;
          const hi = kind === 0 ? latest - 1 : kind === 1 ? Math.floor(mark / LEN) * LEN - 1 : mark - 1;
          if (hi < lo || lo < FIRST) continue;
          const time = rng.int(lo, hi);
          const start = Math.floor(time / LEN) * LEN;
          const closed = start + LEN <= mark;
          return {
            kind: "choice",
            prompt: `Tumbling windows of 10 minutes, delay ${delay} minutes, and the latest event so far is from ${clock(latest)}. Now a tap from **${clock(time)}** arrives. What happens to it?`,
            options: [`It is counted in ${span(start)}`, "It is dropped: its window is closed", `It is counted in ${span(Math.floor(latest / LEN) * LEN === start ? start + LEN : Math.floor(latest / LEN) * LEN)}, the current window`],
            answer: closed ? 1 : 0,
            explanation: `The watermark is ${clock(latest)} − ${delay} min = ${clock(mark)}. The tap belongs to ${span(start)}, whatever time it arrives. That window ends at ${clock(start + LEN)}, which is ${closed ? "at or before the watermark, so it is closed" : `after the watermark, so it is still open${time < mark ? ", even though the tap itself is older than the watermark" : ""}`}.`,
            data: { delay, latest, time },
          };
        }
      },
    },
    {
      id: "dropped",
      label: "How many are dropped",
      generate(rng, d): VizQuestion {
        for (let k = 0; ; k++) {
          const n = 5 + d;
          const events = k < 80 ? eventsOf(rng, eventTimes(rng, n, 18)) : eventsOf(rng, [6, 18, 27, 8, 31, 14, 40, 12].slice(0, n));
          const set: Settings = { slide: 10, delay: d === 3 ? 10 : 5, batch: d === 1 ? 1 : 2 };
          const run = process(events, set);
          const count = droppedRows(run);
          if (count === 0 && k < 80) continue;
          const tags = tagsFor(events.map((e) => e.key));
          const steps = run.map((b, i) => `${b.after < 0 ? "before 12:00" : clock(b.after)} after ${set.batch === 1 ? "event" : "batch"} ${i + 1}`);
          return {
            kind: "number",
            prompt: `Taps arrive in this order, ${set.batch === 1 ? "one per batch" : "two per batch"}: ${events.map((e) => clock(e.value)).join(", ")}. Tumbling windows of 10 minutes, delay **${set.delay} minutes**. How many taps are dropped?`,
            answer: count,
            explanation: `The watermark stands at ${listed(steps)}. A tap is dropped when its window ended at or before the watermark set by the batches before it: ${count} of ${events.length}${count ? ` (${listed(run.flatMap((b) => b.events.filter((_, i) => b.missed[i].length > 0)).map((e) => clock(e.value)))})` : ""}.`,
            frame: { lanes: { axis: AXIS, lanes: [{ id: "events", label: "Events", sub: "by event time", items: events.map((e): LaneItem => ({ id: e.id, label: e.key, tag: tags[e.key], at: e.value })) }] }, note: "The picture shows event time, not the order of arrival." },
            data: { times: events.map((e) => e.value), ...set },
          };
        }
      },
    },
  ],
});
