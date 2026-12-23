import { resolveFrames, type ResolvedFrame } from "../../../../learn/widgets/iv/model.ts";
import type { VizTestKit } from "../../testkit.ts";

/** Checked against plain objects updated here: never through the sim's own helpers. */

type Rows = Record<string, number>;
/** Applies a log line such as "u mug 14" or "d cap". */
function apply(rows: Rows, line: string, deletes = true): Rows {
  const [op, key, n] = line.split(" ");
  const out = { ...rows };
  if (op === "d") {
    if (deletes) delete out[key];
  } else out[key] = Number(n);
  return out;
}
const after = (log: string[], k = log.length) => log.slice(0, k).reduce((r, l) => apply(r, l), {} as Rows);
const flat = (rows: Rows) => Object.entries(rows).map(([k, v]) => `${k} ${v}`).sort();
const differ = (a: Rows, b: Rows) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]);
const rowsOf = (f: ResolvedFrame, id: string): Rows => Object.fromEntries(f.tables!.tables.find((t) => t.id === id)!.rows.map((r) => [r.cells[0], r.cells[1]]));
const logOf = (f: ResolvedFrame) => f.lanes!.lanes[0].items.map((it) => it.label);
const markerOf = (f: ResolvedFrame) => f.lanes!.markers?.[0].at;

export default function test(t: VizTestKit) {
  for (const seed of t.seeds(200)) {
    const rng = t.rng(seed);
    const text = t.sim.input.random(rng);
    // the log the input should make: 0 deletes, and deleting what is not there writes nothing
    let source: Rows = {};
    const log: string[] = [];
    for (const item of text.split(", ")) {
      const [key, n] = item.split(":");
      if (n === "0" && !(key in source)) continue;
      const line = n === "0" ? `d ${key}` : `${key in source ? "u" : "c"} ${key} ${n}`;
      log.push(line);
      source = apply(source, line);
    }
    let state = t.init(text);
    let replica: Rows = {};
    let position = 0;
    let clean = true; // no delete was ignored so far
    for (let step = 0; step < 16; step++) {
      const W = `${text}, step ${step + 1}`;
      const op = rng.pick(["apply", "apply", "apply", "restart", "insert", "update", "delete"]);
      const enabled = t.sim.ops.find((o) => o.id === op)!.enabled?.(state) ?? true;
      const keys = Object.keys(source);
      if (op === "apply") {
        t.equal(enabled, position < log.length, `${W}: Apply is there when something is unread`);
        if (!enabled) continue;
        const deletes = rng.chance(0.85);
        const all = rng.chance(0.3);
        const out = t.run(state, "apply", { count: all ? "all" : "1", deletes });
        const from = position;
        const to = all ? log.length : position + 1;
        const seenStates = [flat(replica)];
        for (; position < to; position++) {
          if (!deletes && log[position].startsWith("d ") && log[position].slice(2) in replica) clean = false;
          replica = apply(replica, log[position], deletes);
          seenStates.push(flat(replica));
        }
        const frames = resolveFrames(out.frames);
        t.equal(flat(rowsOf(frames.at(-1)!, "rep")), flat(replica), `${W}: the replica after events ${from} to ${to - 1}`);
        // every picture on the way shows the replica as it is at the marker
        for (const f of frames) t.equal(flat(rowsOf(f, "rep")), seenStates[markerOf(f)! - from], `${W}: the replica at event ${markerOf(f)}`);
        if (position === log.length) t.equal(frames.at(-1)!.note.includes("matches the source"), differ(source, replica).length === 0, `${W}: the verdict`);
        // however often events were repeated, a replica that applied everything equals the source
        if (clean && position === log.length) t.equal(flat(replica), flat(source), `${W}: caught up`);
        state = out.state;
      } else if (op === "restart") {
        t.equal(enabled, position > 0, `${W}: Crash needs a position`);
        if (!enabled) continue;
        const back = rng.int(1, 5);
        const out = t.run(state, "restart", { back });
        position = Math.max(0, position - back);
        const last = resolveFrames(out.frames).at(-1)!;
        t.equal([markerOf(last), flat(rowsOf(last, "rep"))], [position, flat(replica)], `${W}: the position goes back, the rows stay`);
        state = out.state;
      } else {
        const key = op === "insert" ? rng.pick(["bag", "tin", "mug", "box"]) : keys.length ? rng.pick(keys) : "";
        if (op !== "insert" && !keys.length) {
          t.check(!enabled, `${W}: ${op} needs a row`);
          continue;
        }
        const left = rng.int(1, 99);
        const refused = log.length >= 14 || (op === "insert" && (key in source || keys.length >= 6));
        const out = t.run(state, op, op === "delete" ? { item: key } : { item: key, left }, true);
        t.equal(Boolean(out.error), refused, `${W}: ${op} ${key} refused or not`);
        if (refused) continue;
        const line = op === "delete" ? `d ${key}` : `${op === "insert" ? "c" : "u"} ${key} ${left}`;
        log.push(line);
        source = apply(source, line);
        const last = resolveFrames(out.frames).at(-1)!;
        t.equal(logOf(last), log, `${W}: one event is added at the end`);
        t.equal(flat(rowsOf(last, "src")), flat(source), `${W}: the source`);
        t.equal(flat(rowsOf(last, "rep")), flat(replica), `${W}: a write does not touch the replica`);
        t.equal(last.vars?.behind, log.length - position, `${W}: events behind`);
        state = out.state;
      }
    }
  }

  // fixed cases
  const play = (text: string, steps: [string, Record<string, unknown>?][]) => t.sim.snapshot!(steps.reduce((s, [op, p]) => t.run(s, op, p).state, t.init(text)));
  t.equal(play("mug:12, mug:9, mug:0", [["apply", { count: "all" }]]), { source: [], replica: [], position: 3 }, "create, update, delete leaves nothing");
  t.equal(play("mug:12, mug:9, mug:0", [["apply", { count: "all", deletes: false }]]), { source: [], replica: ["mug 9"], position: 3 }, "ignored deletes leave a ghost");
  t.equal(play("cap:0, mug:4", [["apply", { count: "1" }]]), { source: ["mug 4"], replica: ["mug 4"], position: 1 }, "deleting what is not there is no event");
  t.equal(play("mug:9, mug:8, mug:7", [["apply", { count: "all" }], ["restart", { back: 3 }], ["apply", { count: "1" }]]), { source: ["mug 7"], replica: ["mug 9"], position: 1 }, "a repeat brings an old value back for a moment");

  // repeated events: only a value that a later repeat overwrites is called temporary
  const notes = (text: string, back: number) => t.run(t.run(t.run(t.init(text), "apply", { count: "all" }).state, "restart", { back }).state, "apply", { count: "all" }).frames.map((f) => f.note);
  t.equal(notes("mug:12, mug:14", 2).map((n) => n.includes("for a moment")), [true, false, false], "12 is temporary, 14 is not");
  t.equal(notes("cap:5, cap:0, cap:8", 3).filter((n) => n.includes("for a moment")).length, 1, "only the first cap is temporary");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("rows-after", d, 40)) {
      const { log, k, sum } = q.data as { log: string[]; k: number; sum: boolean };
      const rows = after(log, k);
      t.equal(q.answer, sum ? Object.values(rows).reduce((a, b) => a + b, 0) : Object.keys(rows).length, "the replica so far");
    }
    for (const q of t.questions("last-applied", d, 40)) {
      const { log, rows } = q.data as { log: string[]; rows: string[] };
      const fits = log.map((_, i) => i).filter((i) => JSON.stringify(flat(after(log, i + 1))) === JSON.stringify([...rows].sort()));
      t.equal(fits.map((i) => `e${i}`), [q.answer], "exactly one event fits the table");
    }
    for (const q of t.questions("differs", d, 40)) {
      const { log, k } = q.data as { log: string[]; k: number };
      t.equal(q.answer, differ(after(log), after(log, k)).length, "items that differ");
    }
  }
}
