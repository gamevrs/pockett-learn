import { tagsFor, type TraceLanes, type TraceTables } from "../../../../learn/widgets/iv/model.ts";
import { recordsInput } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizQuestion, type VizRecord } from "../../types.ts";

/**
 * Change data capture: every insert, update and delete at the source is one event in an ordered log, and a replica
 * applies the events in order. It may fall behind, go back and repeat some, or (wrongly) ignore deletes.
 */

type Op = "c" | "u" | "d";
interface ChangeEvent {
  op: Op;
  key: string;
  /** The amount after the change; 0 for a delete. */
  value: number;
}
interface Item {
  key: string;
  value: number;
}
export interface CdcState {
  source: Item[];
  log: ChangeEvent[];
  replica: Item[];
  /** The number of the next event the replica reads. */
  position: number;
  /** One more than the highest event ever applied: events below it are repeats. */
  seen: number;
}

const MAX_LOG = 14;
const MAX_ITEMS = 6;
const NAME = /^[A-Za-z][A-Za-z0-9_-]{0,3}$/;

// ── the algorithm, without frames ──

function applyEvent(rows: Item[], e: ChangeEvent, deletes = true): Item[] {
  if (e.op === "d") return deletes ? rows.filter((r) => r.key !== e.key) : rows;
  return rows.some((r) => r.key === e.key) ? rows.map((r) => (r.key === e.key ? { ...r, value: e.value } : r)) : [...rows, { key: e.key, value: e.value }];
}
const replay = (log: ChangeEvent[]) => log.reduce((rows, e) => applyEvent(rows, e), [] as Item[]);

/** The events behind a list of source changes: 0 is a delete, and deleting what is not there is no change. */
function eventsOf(changes: Item[]): ChangeEvent[] {
  const log: ChangeEvent[] = [];
  let rows: Item[] = [];
  for (const { key, value } of changes) {
    const there = rows.some((r) => r.key === key);
    if (value === 0 && !there) continue;
    const e: ChangeEvent = { op: value === 0 ? "d" : there ? "u" : "c", key, value };
    log.push(e);
    rows = applyEvent(rows, e);
  }
  return log;
}

/** Names whose rows differ: another amount, or a row on one side only. */
function differing(a: Item[], b: Item[]): string[] {
  const names = [...new Set([...a, ...b].map((r) => r.key))];
  const at = (rows: Item[], key: string) => rows.find((r) => r.key === key)?.value;
  return names.filter((k) => at(a, k) !== at(b, k));
}
const text = (e: ChangeEvent) => (e.op === "d" ? `d ${e.key}` : `${e.op} ${e.key} ${e.value}`);
const show = (rows: Item[]) => rows.map((r) => `${r.key} ${r.value}`);
const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

// ── frames ──

function logPicture(log: ChangeEvent[], position: number | null, marks: Partial<TraceLanes> = {}): TraceLanes {
  const tags = tagsFor(log.map((e) => e.key));
  return {
    numbered: true,
    lanes: [{ id: "log", label: "Change log", items: log.map((e, i) => ({ id: `e${i}`, label: text(e), tag: tags[e.key] })) }],
    ...(position === null ? {} : { markers: [{ lane: "log", at: position, label: "replica reads" }] }),
    ...marks,
  };
}
const applied = (position: number) => Array.from({ length: position }, (_, i) => `e${i}`);

function tables(s: Pick<CdcState, "source" | "replica" | "log">, marks: Partial<TraceTables> = {}): TraceTables {
  const tags = tagsFor(s.log.map((e) => e.key));
  const rows = (items: Item[], side: string) => items.map((r) => ({ id: `${side}-${r.key}`, cells: [r.key, r.value], tag: tags[r.key] }));
  return {
    tables: [
      { id: "src", title: "stock", sub: "source", columns: ["item", "left"], rows: rows(s.source, "s") },
      { id: "rep", title: "stock", sub: "replica", columns: ["item", "left"], rows: rows(s.replica, "r") },
    ],
    ...marks,
  };
}

function frame(s: CdcState, note: string, lanes: Partial<TraceLanes> = {}, marks: Partial<TraceTables> = {}, extra: Partial<VizFrame> = {}): VizFrame {
  const { roles, ...rest } = lanes;
  return {
    lanes: logPicture(s.log, s.position, { ...rest, roles: { ...roles, sorted: applied(s.position) } }),
    tables: tables(s, marks),
    vars: { behind: s.log.length - s.position },
    note,
    ...extra,
  };
}

/** What a caught-up replica looks like next to its source. */
function caughtUp(s: CdcState): { note: string; marks: Partial<TraceTables> } {
  const off = differing(s.source, s.replica);
  if (!off.length) return { note: "The replica has read every event and matches the source.", marks: { roles: { found: s.replica.map((r) => `r-${r.key}`) } } };
  const ghosts = off.filter((k) => s.replica.some((r) => r.key === k)).map((k) => `r-${k}`);
  return {
    note: `The replica has read every event, yet ${list(off.map((k) => `**${k}**`))} should be gone. Ignored deletes leave ghosts.`,
    marks: { roles: { removed: ghosts }, badges: Object.fromEntries(ghosts.map((id) => [id, "ghost"])) },
  };
}

function view(s: CdcState): VizFrame {
  const behind = s.log.length - s.position;
  if (!behind && s.log.length) return frame(s, caughtUp(s).note, {}, caughtUp(s).marks);
  return frame(s, behind ? `The source has moved on by ${plural(behind, "event")} that the replica has not read.` : "Nothing has happened yet. Insert an item to write the first event.");
}

function applyNext(s: CdcState, count: number, deletes: boolean) {
  const frames: VizFrame[] = [];
  let now = s;
  for (let i = 0; i < count; i++) {
    const at = now.position;
    const e = now.log[at];
    const again = at < now.seen;
    const had = now.replica.find((r) => r.key === e.key);
    const line = e.op === "d" ? 3 : 5;
    const gone = e.op === "d" && Boolean(had) && deletes;
    if (gone) frames.push(frame(now, `Event ${at} deletes **${e.key}**, so its row has to go from the replica too.`, { roles: { compare: [`e${at}`] } }, { struck: [`r-${e.key}`], roles: { removed: [`r-${e.key}`] } }, { line }));
    now = { ...now, replica: applyEvent(now.replica, e, deletes), position: at + 1, seen: Math.max(now.seen, at + 1) };
    // a repeated old value stays wrong only until the last event for that item that was applied before the crash
    const rest = now.log.slice(at + 1, s.seen).filter((x) => x.key === e.key);
    const tail = rest.some((x) => x.op !== "d" || deletes) ? " for a moment. A later event puts it right." : rest.length ? "." : ", its newest value so far.";
    let note: string;
    if (gone) note = `**${e.key}** is gone from the replica. ${now.replica.length ? `${plural(now.replica.length, "row")} left.` : "No rows are left."}`;
    else if (e.op === "d") note = had ? `Event ${at} deletes **${e.key}**, but this copier ignores deletes. The row stays.` : `Event ${at} deletes **${e.key}**, which is ${again ? "already gone" : "not here"}. Nothing to do.`;
    else if (!had) note = again ? `Event ${at} again: **${e.key}** comes back with ${e.value}${tail}` : `Event ${at}: **${e.key}** is new, so it is added with ${e.value}.`;
    else if (had.value === e.value) note = `Event ${at}${again ? " again" : ""}: **${e.key}** is set to ${e.value}, which it already was. No harm done.`;
    else note = again ? `Event ${at} again: **${e.key}** goes back to ${e.value}${tail}` : `Event ${at}: **${e.key}** goes from ${had.value} to ${e.value}.`;
    const shown = now.replica.some((r) => r.key === e.key) ? [`r-${e.key}`] : [];
    frames.push(frame(now, note, { active: [`e${at}`] }, { roles: e.op === "d" ? { pivot: shown } : { swap: shown } }, { line }));
  }
  if (now.position === now.log.length) {
    const end = caughtUp(now);
    frames.push(frame(now, end.note, {}, end.marks, { line: 6 }));
  }
  return { frames, state: now, result: now.position === now.log.length ? "caught up" : `${now.log.length - now.position} behind` };
}

/** A write at the source: the table changes, and the database adds one event to the end of its log. */
function sourceWrite(s: CdcState, e: ChangeEvent) {
  const had = s.source.find((r) => r.key === e.key);
  const next: CdcState = { ...s, log: [...s.log, e], source: applyEvent(s.source, e) };
  const at = s.log.length;
  const what = e.op === "c" ? `**${e.key}** is added with ${e.value}` : e.op === "u" ? `**${e.key}** goes from ${had!.value} to ${e.value}` : `**${e.key}** is deleted`;
  const frames: VizFrame[] = [
    e.op === "d"
      ? frame(s, `At the source, ${what}.`, {}, { struck: [`s-${e.key}`], roles: { removed: [`s-${e.key}`] } }, { line: 1 })
      : frame({ ...s, source: next.source }, `At the source, ${what}.`, {}, { roles: { swap: [`s-${e.key}`] } }, { line: 1 }),
    frame(next, `The database writes event ${at} to its log: \`${text(e)}\`. The replica has not read it yet.`, { roles: { swap: [`e${at}`] } }, {}, { line: 2 }),
  ];
  return { frames, state: next, result: text(e) };
}
const full = (s: CdcState) => (s.log.length >= MAX_LOG ? `The log is full on this screen (${MAX_LOG} events). Reset to start again.` : null);
const names = (s: CdcState) => s.source.map((r) => ({ value: r.key, label: r.key }));

// ── practice ──

const NAMES = ["mug", "cap", "pen", "bag"];
function changes(rng: Rng, n: number, keys: string[]): ChangeEvent[] {
  let log: ChangeEvent[] = [];
  while (log.length < n) {
    const live = replay(log);
    const key = rng.pick(keys);
    const there = live.find((r) => r.key === key);
    const value = there && rng.chance(0.3) ? 0 : rng.int(1, 30);
    if (there?.value === value) continue;
    log = [...log, { op: value === 0 ? "d" : there ? "u" : "c", key, value }];
  }
  return log;
}
const at = (log: ChangeEvent[], position: number): CdcState => ({ log, source: replay(log), replica: replay(log.slice(0, position)), position, seen: position });

export default defineSim<CdcState, VizRecord[]>({
  slug: "cdc-stream",
  title: "Change data capture",
  category: "data-systems",
  summary: "Insert, update and delete at a source, and watch a replica catch up from the change log.",
  intro:
    "A shop keeps its `stock` in a database. A second copy, the **replica**, feeds the reports. Instead of copying the table again and again, the replica reads the database's **change log**: one numbered event for each insert, update and delete, in order. This is **change data capture**, or CDC.\n\nThe first letter of an event says what happened: `c` create, `u` update, `d` delete. So `u mug 14` means that mug now has 14 left.\n\nChange the source, then press **Apply** to let the replica read. **Crash and go back** makes it repeat events it has already applied. Switch **Apply deletes** off to meet a common bug. In the input, an amount of 0 deletes the item.",
  kind: "structure",
  keywords: ["change data capture", "debezium", "replication", "binlog", "wal", "log", "offset", "kafka connect", "replica", "sync"],
  complexity: [
    { label: "Work per change", value: "one event", note: "However large the table is." },
    { label: "Catching up", value: "events behind", note: "The replica reads the ones it missed, in order." },
    { label: "After a crash", value: "some repeats", note: "Harmless, because an event sets a value and never adds to it." },
  ],
  input: recordsInput({
    label: "Changes at the source (item:left)",
    minLen: 1,
    maxLen: 10,
    min: 0,
    max: 99,
    maxKeys: 5,
    maxKeyLen: 4,
    randomLen: [4, 8],
    randomKeys: ["mug", "cap", "pen", "mug"],
    default: "mug:12, cap:20, mug:14, pen:3, cap:0",
    presets: [
      { label: "Insert, change, delete", text: "mug:12, mug:9, mug:0" },
      { label: "One busy item", text: "mug:9, mug:8, mug:7, mug:6, mug:5, mug:4" },
      { label: "Deleted, then back", text: "cap:5, mug:2, cap:0, cap:8" },
      { label: "One item", text: "pen:3" },
    ],
  }),
  init(records) {
    const log = eventsOf(records);
    return { log, source: replay(log), replica: [], position: 0, seen: 0 };
  },
  view,
  snapshot: (s) => ({ source: show(s.source).sort(), replica: show(s.replica).sort(), position: s.position }),
  ops: [
    {
      id: "apply",
      label: "Apply",
      params: [
        { id: "count", label: "Events", kind: "choice", options: [{ value: "1", label: "next one" }, { value: "all", label: "all" }], default: "all" },
        { id: "deletes", label: "Apply deletes", kind: "toggle", default: true },
      ],
      enabled: (s) => s.position < s.log.length,
      run: (s, p) => (s.position >= s.log.length ? { frames: [], state: s, error: "The replica has read everything. Change the source first." } : applyNext(s, p.count === "all" ? s.log.length - s.position : 1, p.deletes as boolean)),
    },
    {
      id: "restart",
      label: "Crash and go back",
      params: [{ id: "back", label: "Repeat last", kind: "number", min: 1, max: 5, default: 2 }],
      enabled: (s) => s.position > 0,
      run(s, p) {
        const back = Math.min(p.back as number, s.position);
        if (!back) return { frames: [], state: s, error: "The replica has not read anything yet." };
        const next = { ...s, position: s.position - back };
        return {
          frames: [
            frame(s, "The program that copies crashes. Its rows are safe, but it had not saved how far it got.", {}, {}, { line: 1 }),
            frame(next, `It goes back to the last position it saved, event ${next.position}. ${plural(back, "event")} will be read twice.`, { roles: { compare: applied(s.position).slice(next.position) } }, {}, { line: 2 }),
          ],
          state: next,
          result: `back to event ${next.position}`,
        };
      },
    },
    {
      id: "insert",
      label: "Insert",
      params: [
        { id: "item", label: "Item", kind: "text", maxLength: 4, default: (s) => ["bag", "pen", "cap", "mug", "tin", "jar", "box"].find((k) => !s.source.some((r) => r.key === k)) ?? "new" },
        { id: "left", label: "Left", kind: "number", min: 1, max: 99, default: 8 },
      ],
      run(s, p) {
        const key = String(p.item).trim();
        const no = full(s) ?? (!NAME.test(key) ? "Give the item a name of 1 to 4 letters or digits, starting with a letter." : s.source.some((r) => r.key === key) ? `${key} is in the table already. Use Update.` : s.source.length >= MAX_ITEMS ? `The table is full (${MAX_ITEMS} items). Delete one first.` : null);
        return no ? { frames: [], state: s, error: no } : sourceWrite(s, { op: "c", key, value: p.left as number });
      },
    },
    {
      id: "update",
      label: "Update",
      params: [
        { id: "item", label: "Item", kind: "choice", options: names },
        { id: "left", label: "Left", kind: "number", min: 1, max: 99, default: 5 },
      ],
      enabled: (s) => s.source.length > 0,
      run: (s, p) => (full(s) ? { frames: [], state: s, error: full(s)! } : sourceWrite(s, { op: "u", key: String(p.item), value: p.left as number })),
    },
    {
      id: "delete",
      label: "Delete",
      params: [{ id: "item", label: "Item", kind: "choice", options: names }],
      enabled: (s) => s.source.length > 0,
      run: (s, p) => (full(s) ? { frames: [], state: s, error: full(s)! } : sourceWrite(s, { op: "d", key: String(p.item), value: 0 })),
    },
  ],
  code: {
    insert: ["insert the row into the source table", "append (c, item, left) to the log"],
    update: ["change the row in the source table", "append (u, item, left) to the log"],
    delete: ["delete the row from the source table", "append (d, item) to the log"],
    apply: ["event = log[position]", "if event.op == d:", "  delete the row for event.item, if there is one", "else:", "  set the row for event.item, or add it", "position = position + 1"],
    restart: ["lose the position held in memory", "position = the last position saved", "keep the replica's rows as they are"],
  },
  practice: [
    {
      id: "rows-after",
      label: "The replica so far",
      generate(rng, d): VizQuestion {
        const log = changes(rng, 4 + d, NAMES.slice(0, d + 1));
        const k = rng.int(3, log.length);
        const rows = replay(log.slice(0, k));
        const sum = d === 3;
        const answer = sum ? rows.reduce((n, r) => n + r.value, 0) : rows.length;
        return {
          kind: "number",
          prompt: `The replica started empty and has applied events 0 to ${k - 1}. ${sum ? "What do the amounts in the replica add up to?" : "How many rows does it hold?"}`,
          answer,
          explanation: rows.length ? `For each item, only its last event up to number ${k - 1} counts, and a \`d\` removes the row. That leaves ${list(show(rows))}: ${answer}.` : `Every item it had was deleted again, so nothing is left: 0.`,
          frame: { lanes: logPicture(log, k, { roles: { sorted: applied(k) } }), note: "`c` creates a row, `u` updates it, `d` deletes it." },
          data: { log: log.map(text), k, sum },
        };
      },
    },
    {
      id: "last-applied",
      label: "Where is the replica?",
      generate(rng, d): VizQuestion {
        for (let tries = 0; ; tries++) {
          const log = tries < 80 ? changes(rng, 4 + d, NAMES.slice(0, d === 1 ? 2 : 3)) : eventsOf([{ key: "mug", value: 5 }, { key: "cap", value: 7 }, { key: "mug", value: 9 }, { key: "cap", value: 0 }]);
          const k = rng.int(2, log.length - 1);
          const states = log.map((_, i) => show(replay(log.slice(0, i + 1))).sort().join());
          const mine = states[k - 1];
          if (!mine || states.filter((x) => x === mine).length > 1) continue;
          const rows = replay(log.slice(0, k));
          const next = log[k];
          return {
            kind: "pick",
            prompt: "The replica started empty and applied events in order. Its table is below. Which event did it apply **last**? Tap the event.",
            answer: `e${k - 1}`,
            explanation: `After event ${k - 1} (\`${text(log[k - 1])}\`) the replica holds ${list(show(rows))}, which is what you see. Event ${k} (\`${text(next)}\`) would have changed that.`,
            frame: {
              lanes: logPicture(log, null),
              tables: { tables: [{ id: "rep", title: "stock", sub: "replica", columns: ["item", "left"], rows: rows.map((r) => ({ id: `r-${r.key}`, cells: [r.key, r.value], tag: tagsFor(log.map((e) => e.key))[r.key] })) }] },
              note: "Compare the table with the log, event by event.",
            },
            data: { log: log.map(text), rows: show(rows) },
          };
        }
      },
    },
    {
      id: "differs",
      label: "How far apart?",
      generate(rng, d): VizQuestion {
        const log = changes(rng, 5 + d, NAMES.slice(0, d === 1 ? 3 : 4));
        const k = rng.int(2, log.length - 2);
        const s = at(log, k);
        const off = differing(s.source, s.replica);
        const lanes = logPicture(log, k, { roles: { sorted: applied(k) } });
        return {
          kind: "number",
          prompt: `The replica has applied events 0 to ${k - 1}; the source has done all ${log.length}. For how many **items** do the two tables differ? Count an item that only one of them has.`,
          answer: off.length,
          explanation: `Unread events touch ${list([...new Set(log.slice(k).map((e) => e.key))])}. The source ends with ${list(show(s.source)) || "no rows"}, the replica has ${list(show(s.replica)) || "no rows"}. ${off.length ? `They differ for ${list(off)}: ${off.length}.` : "They happen to agree: 0."}`,
          frame: d === 1 ? { lanes, tables: tables({ source: s.source, replica: s.replica, log }), note: `${log.length - k} events are still unread.` } : { lanes, note: `${log.length - k} events are still unread. Work out both tables from the log.` },
          data: { log: log.map(text), k },
        };
      },
    },
  ],
});
