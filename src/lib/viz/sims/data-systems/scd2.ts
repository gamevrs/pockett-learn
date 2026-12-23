import { tagsFor, type TableRow, type TraceTable, type TraceTables } from "../../../../learn/widgets/iv/model.ts";
import { defineSim, type Parsed, type Rng, type VizFrame, type VizInput, type VizQuestion } from "../../types.ts";

/**
 * Slowly changing dimensions. The same feed of changes ("ana moved to Porto on day 9") is applied to three copies of a
 * member table: type 1 overwrites, type 2 closes the old row and opens a new one, type 3 keeps one extra column.
 * Days are whole numbers; a type 2 row is valid from `from` up to, but not including, `to`.
 */

export interface Change {
  id: string;
  member: string;
  city: string;
  day: number;
}
export interface ScdState {
  changes: Change[];
  members: string[];
}

interface T1 { member: string; city: string }
interface T2 { key: number; member: string; city: string; from: number; to: number | null }
interface T3 { member: string; city: string; prev: string | null; since: number }
interface Tabs { t1: T1[]; t2: T2[]; t3: T3[] }

// ── the three algorithms, without frames ──

function applyChange(t: Tabs, c: Change): Tabs {
  const known = t.t1.some((r) => r.member === c.member);
  if (!known) {
    return {
      t1: [...t.t1, { member: c.member, city: c.city }],
      t2: [...t.t2, { key: t.t2.length + 1, member: c.member, city: c.city, from: c.day, to: null }],
      t3: [...t.t3, { member: c.member, city: c.city, prev: null, since: c.day }],
    };
  }
  return {
    t1: t.t1.map((r) => (r.member === c.member ? { ...r, city: c.city } : r)),
    t2: [...t.t2.map((r) => (r.member === c.member && r.to === null ? { ...r, to: c.day } : r)), { key: t.t2.length + 1, member: c.member, city: c.city, from: c.day, to: null }],
    t3: t.t3.map((r) => (r.member === c.member ? { ...r, prev: r.city, city: c.city, since: c.day } : r)),
  };
}

const EMPTY: Tabs = { t1: [], t2: [], t3: [] };
export const buildAll = (changes: Change[]): Tabs => changes.reduce(applyChange, EMPTY);

/** The true answer: the city of the member's latest change on or before the day (null before the first change). */
export function truth(changes: Change[], member: string, day: number): string | null {
  let city: string | null = null;
  for (const c of changes) if (c.member === member && c.day <= day) city = c.city;
  return city;
}
/** A day that shows something: the day before the first member's second change, or their first day. */
function defaultDay(s: ScdState): number {
  const mine = s.changes.filter((c) => c.member === s.members[0]);
  return mine.length > 1 ? mine[1].day - 1 : mine[0].day;
}
const t2At = (t: Tabs, member: string, day: number) => t.t2.find((r) => r.member === member && r.from <= day && (r.to === null || day < r.to));
const t3At = (r: T3, day: number) => (day >= r.since ? r.city : r.prev);

// ── input ──

const CITIES = ["Lisbon", "Oslo", "Rome", "Porto", "Bonn", "Nice", "Cork"];
const MEMBERS = ["ana", "bo", "cy"];
const MAX_CHANGES = 8;
const MAX_DAY = 60;

const fail = (error: string): Parsed<never> => ({ ok: false, error });

const changesInput: VizInput<Change[]> = {
  kind: "string",
  label: "Changes (member:city@day)",
  help: `2 to ${MAX_CHANGES} changes like ana:Lisbon@1, oldest first (days 1 to ${MAX_DAY}). One member can change once a day. At most 3 members. A member's first change is their first row.`,
  placeholder: "ana:Lisbon@1, bo:Oslo@3, ana:Porto@9",
  multiline: true,
  default: "ana:Lisbon@1, bo:Oslo@3, ana:Porto@9, cy:Rome@12, bo:Rome@20, ana:Oslo@31",
  presets: [
    { label: "Moves and a move back", text: "ana:Lisbon@1, bo:Oslo@3, ana:Porto@9, bo:Rome@14, ana:Lisbon@22" },
    { label: "One member, three homes", text: "ana:Lisbon@2, ana:Porto@9, ana:Oslo@20, ana:Rome@41" },
    { label: "Nobody ever moves", text: "ana:Lisbon@1, bo:Oslo@4, cy:Rome@8" },
    { label: "Two members", text: "ana:Lisbon@1, bo:Oslo@5, ana:Porto@12, bo:Rome@30" },
  ],
  random(rng: Rng) {
    const n = rng.int(4, 7);
    const current = new Map<string, string>();
    let day = 1;
    const out: string[] = [];
    for (let i = 0; i < n; i++) {
      const member = i === 0 ? MEMBERS[0] : rng.pick(MEMBERS);
      const city = rng.pick(CITIES.filter((c) => c !== current.get(member)));
      current.set(member, city);
      out.push(`${member}:${city}@${day}`);
      day += rng.int(2, 7);
    }
    return out.join(", ");
  },
  parse(text: string): Parsed<Change[]> {
    const items = text.split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean);
    if (items.length < 2) return fail(items.length === 0 ? "Type at least 2 changes." : "Use at least 2 changes.");
    if (items.length > MAX_CHANGES) return fail(`Use at most ${MAX_CHANGES} changes (you have ${items.length}).`);
    const out: Change[] = [];
    const now = new Map<string, { city: string; day: number }>();
    let last = 0;
    for (const [i, item] of items.entries()) {
      const m = /^([A-Za-z][A-Za-z0-9]*)\s*:\s*([A-Za-z]+)\s*@\s*(\d+)$/.exec(item);
      if (!m) return fail(`“${item}” is not a change. Write it like ana:Lisbon@9.`);
      const [member, city, day] = [m[1], m[2], Number(m[3])];
      if (member.length > 5) return fail(`Keep member names to 5 characters (“${member}” is longer).`);
      if (city.length > 8) return fail(`Keep city names to 8 letters (“${city}” is longer).`);
      if (day < 1 || day > MAX_DAY) return fail(`“${item}”: keep the day between 1 and ${MAX_DAY}.`);
      if (day < last) return fail(`“${item}”: changes must go in time order, so this day cannot be before day ${last}.`);
      const known = now.get(member);
      if (known?.day === day) return fail(`“${item}”: ${member} already changes on day ${day}. With whole days, the first of the two rows would start and end on the same day and never be valid, so keep one change per member per day.`);
      if (known?.city === city) return fail(`“${item}”: ${member} already lives in ${city}, so nothing changes.`);
      if (!now.has(member) && now.size >= 3) return fail(`Use at most 3 different members (“${member}” is one too many).`);
      now.set(member, { city, day });
      last = day;
      out.push({ id: `c${i + 1}`, member, city, day });
    }
    return { ok: true, value: out };
  },
};

// ── frames ──

type Tags = Record<string, number | undefined>;
const rowId = { t1: (m: string) => `a-${m}`, t2: (k: number) => `b-${k}`, t3: (m: string) => `c-${m}` };

function tables(t: Tabs, tags: Tags): TraceTable[] {
  return [
    { id: "t1", title: "Type 1: overwrite", columns: ["member", "city"], rows: t.t1.map((r) => ({ id: rowId.t1(r.member), cells: [r.member, r.city], tag: tags[r.member] })) },
    { id: "t2", title: "Type 2: new row", columns: ["key", "member", "city", "from", "to"], rows: t2Rows(t.t2, tags) },
    { id: "t3", title: "Type 3: extra column", columns: ["member", "city", "prev", "since"], rows: t3Rows(t.t3, tags) },
  ];
}
const t2Rows = (rs: T2[], tags: Tags): TableRow[] => rs.map((r) => ({ id: rowId.t2(r.key), cells: [r.key, r.member, r.city, r.from, r.to], tag: tags[r.member] }));
const t3Rows = (rs: T3[], tags: Tags): TableRow[] => rs.map((r) => ({ id: rowId.t3(r.member), cells: [r.member, r.city, r.prev, r.since], tag: tags[r.member] }));

/** Rows (and sub-titles via structure) for every table, for a frame after the first. */
function rowsOf(t: Tabs, tags: Tags): TraceTables["rows"] {
  return { t1: tables(t, tags)[0].rows, t2: t2Rows(t.t2, tags), t3: t3Rows(t.t3, tags) };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function view(s: ScdState): VizFrame {
  const tags = tagsFor(s.members);
  const feed: TraceTable = { id: "feed", title: "Changes to apply", sub: "oldest first", columns: ["day", "member", "city"], rows: s.changes.map((c) => ({ id: c.id, cells: [c.day, c.member, c.city], tag: tags[c.member] })) };
  return { tables: { tables: [feed] }, note: `${plural(s.changes.length, "change")} to apply to three copies of one member table. Each copy handles history in its own way.` };
}

function runApply(s: ScdState) {
  const tags = tagsFor(s.members);
  const frames: VizFrame[] = [];
  let t = EMPTY;
  frames.push({
    tables: { tables: tables(t, tags) },
    note: `Three empty copies of \`dim_member\`. ${plural(s.changes.length, "change")} will go through all three, oldest first.`,
    line: 1,
  });
  for (const c of s.changes) {
    const before = t;
    const old = before.t1.find((r) => r.member === c.member);
    t = applyChange(before, c);
    if (!old) {
      frames.push({
        tables: { rows: rowsOf(t, tags), roles: { swap: [rowId.t1(c.member), rowId.t2(t.t2.length), rowId.t3(c.member)] }, badges: { [rowId.t1(c.member)]: "new", [rowId.t2(t.t2.length)]: "new", [rowId.t3(c.member)]: "new" } },
        note: `Day ${c.day}: **${c.member}** is new, living in ${c.city}. All three tables simply add a row.`,
        line: 3,
      });
      continue;
    }
    // the member changed: say it first, then show each type's answer
    frames.push({
      tables: { rows: rowsOf(before, tags), roles: { compare: [rowId.t1(c.member), rowId.t3(c.member), ...before.t2.filter((r) => r.member === c.member && r.to === null).map((r) => rowId.t2(r.key))] } },
      note: `Day ${c.day}: **${c.member}** moves from ${old.city} to ${c.city}.`,
      line: 4,
    });
    const newKey = t.t2.length;
    const closed = before.t2.find((r) => r.member === c.member && r.to === null)!;
    frames.push({
      tables: {
        rows: rowsOf(t, tags),
        roles: { swap: [rowId.t1(c.member), rowId.t3(c.member), rowId.t2(newKey)] },
        done: [rowId.t2(closed.key)],
        cells: [
          { row: rowId.t1(c.member), col: "city", role: "swap" },
          { row: rowId.t2(closed.key), col: "to", role: "swap" },
          { row: rowId.t3(c.member), col: "city", role: "swap" },
          { row: rowId.t3(c.member), col: "prev", role: "swap" },
        ],
        badges: { [rowId.t2(newKey)]: "new" },
      },
      note: `Type 1 overwrites ${old.city}. Type 2 ends the old row on day ${c.day} and adds one. Type 3 moves ${old.city} into \`prev\`.`,
      line: 6,
    });
  }
  const members = s.members.length;
  const most = Math.max(...s.members.map((m) => s.changes.filter((c) => c.member === m).length));
  const kept = most === 1
    ? "Nobody moved, so all three hold the same history."
    : most === 2
      ? "Nobody moved twice, so type 3 still knows every city too. One more move would push the first city out of `prev`."
      : "Only type 2 still knows every city a member lived in.";
  frames.push({
    tables: { rows: rowsOf(t, tags) },
    note: `Done: ${plural(t.t1.length, "row")}, ${plural(t.t2.length, "row")} and ${plural(t.t3.length, "row")}. ${kept}`,
    line: 8,
  });
  return { frames, tabs: t, members };
}

function runAsOf(s: ScdState, member: string, day: number) {
  const tags = tagsFor(s.members);
  const t = buildAll(s.changes);
  const real = truth(s.changes, member, day);
  const frames: VizFrame[] = [];
  const first = s.changes.find((c) => c.member === member)!;
  if (day < first.day) return { frames, error: `${member} first appears on day ${first.day}. Ask about that day or later.` };
  const mine = [rowId.t1(member), rowId.t3(member), ...t.t2.filter((r) => r.member === member).map((r) => rowId.t2(r.key))];
  frames.push({
    tables: { tables: tables(t, tags), roles: { compare: mine } },
    note: `Where did **${member}** live on day ${day}? Each table has to answer from what it kept.`,
    line: 1,
  });
  const say = (answer: string | null) => (answer === null ? "nothing" : answer);
  // type 1
  const a1 = t.t1.find((r) => r.member === member)!.city;
  frames.push({
    tables: { roles: a1 === real ? { found: [rowId.t1(member)] } : { removed: [rowId.t1(member)] }, badges: { [rowId.t1(member)]: say(a1) } },
    note: `Type 1 has one row for ${member}, so it says ${a1}. ${a1 === real ? "That happens to be right." : `The truth is ${real}: the old city was overwritten.`}`,
    line: 2,
  });
  // type 2
  const r2 = t2At(t, member, day)!;
  frames.push({
    tables: { roles: { found: [rowId.t2(r2.key)] }, done: t.t2.filter((r) => r.member === member && r.key !== r2.key).map((r) => rowId.t2(r.key)), badges: { [rowId.t2(r2.key)]: r2.city } },
    note: `Type 2: ${day} falls in the row with \`from\` ${r2.from} and \`to\` ${r2.to === null ? "NULL (still open)" : r2.to}, so it says ${r2.city}. Right.`,
    line: 3,
  });
  // type 3
  const r3 = t.t3.find((r) => r.member === member)!;
  const a3 = t3At(r3, day);
  const ok3 = a3 === real;
  const movesSince = s.changes.filter((c) => c.member === member && c.day > day).length;
  frames.push({
    tables: { roles: ok3 ? { found: [rowId.t3(member)] } : { removed: [rowId.t3(member)] }, badges: { [rowId.t3(member)]: say(a3) } },
    note: day >= r3.since ? `Type 3: day ${day} is on or after \`since\` ${r3.since}, so it says ${r3.city}. Right.` : `Type 3: day ${day} is before \`since\` ${r3.since}, so it falls back to \`prev\`: ${say(a3)}. ${ok3 ? (movesSince === 1 ? "Right, because only one move happened after that day." : `Right by luck: ${member} moved ${movesSince} times after that day, and lived in ${real} again just before the last move.`) : `But ${real} was the city then: \`prev\` only remembers one move back.`}`,
    line: 4,
  });
  const right = [a1 === real && "type 1", "type 2", ok3 && "type 3"].filter(Boolean) as string[];
  frames.push({
    tables: { roles: { found: [rowId.t2(r2.key)] }, badges: { [rowId.t2(r2.key)]: r2.city } },
    note: right.length === 3 ? `All three say ${real} here, because ${member} has not moved since. ${s.changes.some((c) => c.member === member && c.day > first.day) ? "Pick an earlier day to see them disagree." : `${member} never moves in this list.`}` : `${real} is correct. Right: ${right.join(" and ")}. Only type 2 is right for every day.`,
    line: 5,
  });
  return { frames, error: undefined, real, right };
}

// ── practice ──

function randomState(rng: Rng, d: number): ScdState {
  for (;;) {
    const parsed = changesInput.parse(changesInput.random(rng));
    if (!parsed.ok) continue;
    const members = [...new Set(parsed.value.map((c) => c.member))];
    // enough changes to be interesting
    if (parsed.value.length >= (d === 1 ? 3 : 5) && parsed.value.length - members.length >= (d === 1 ? 1 : 2)) return { changes: parsed.value, members };
  }
}
const feedText = (cs: Change[]) => cs.map((c) => `${c.member}:${c.city}@${c.day}`).join(", ");
const dataOf = (s: ScdState) => ({ changes: s.changes.map((c) => ({ member: c.member, city: c.city, day: c.day })) });

export default defineSim<ScdState, Change[]>({
  slug: "scd2",
  title: "Slowly changing dimensions",
  category: "data-systems",
  summary: "Apply the same changes to type 1, 2 and 3 tables, then ask where a member lived on a past day.",
  intro:
    "A gym keeps a `dim_member` table with each member's home city. People move, and an old report must still say where they lived **then**. The same changes go through three tables. **Type 1** overwrites the city. **Type 2** closes the old row (`to` gets the day) and adds a new one. **Type 3** keeps one column, `prev`, for the city before.\n\nPress **Apply the changes** to watch all three. A type 2 row is valid from `from` up to but not including `to`; `to` is NULL while the row is current. Then use **As of a day** to ask where a member lived on a day in the past, and see who answers correctly.",
  kind: "algorithm",
  keywords: ["scd", "type 2", "dimension", "history", "valid_from", "valid_to", "as of", "point in time", "data warehouse"],
  complexity: [
    { label: "Type 1 rows", value: "members", note: "One row per member, history lost." },
    { label: "Type 2 rows", value: "changes", note: "One row per version: the first row plus one per move." },
    { label: "As-of lookup", value: "O(versions)", note: "Find the row whose dates cover the day (an index or a sorted scan makes it fast)." },
  ],
  input: changesInput,
  init: (changes) => ({ changes, members: [...new Set(changes.map((c) => c.member))] }),
  view,
  ops: [
    {
      id: "apply",
      label: "Apply the changes",
      run(s) {
        const { frames, tabs } = runApply(s);
        return { frames, state: s, result: `${tabs.t1.length} / ${tabs.t2.length} / ${tabs.t3.length} rows` };
      },
    },
    {
      id: "as-of",
      label: "As of a day",
      params: [
        { id: "member", label: "Member", kind: "choice", options: (s) => s.members.map((m) => ({ value: m, label: m })), default: (s) => s.members[0] },
                { id: "day", label: "Day", kind: "number", min: 1, max: MAX_DAY, default: defaultDay },
      ],
      run(s, p) {
        const out = runAsOf(s, p.member as string, p.day as number);
        if (out.error) return { frames: [], state: s, error: out.error };
        return { frames: out.frames, state: s, result: `${out.real}: ${out.right!.join(", ")} right` };
      },
    },
  ],
  code: {
    apply: [
      "for each change (member, city, day):",
      "  if the member is new:",
      "    add a row to all three tables",
      "  else:",
      "    type 1: overwrite city",
      "    type 2: set to = day on the open row; add a row",
      "    type 3: prev = city; city = new; since = day",
      "done",
    ],
    "as-of": [
      "member and day are given",
      "type 1: the one row's city",
      "type 2: the row with from <= day < to",
      "type 3: city if day >= since, else prev",
      "compare with what was true",
    ],
  },
  practice: [
    {
      id: "rows",
      label: "How many rows",
      generate(rng, d): VizQuestion {
        const s = randomState(rng, d);
        const m = rng.pick(s.members);
        const mine = s.changes.filter((c) => c.member === m).length;
        const ask = d === 1 ? 0 : d === 2 ? 1 : 2;
        const answer = ask === 0 ? s.changes.length : ask === 1 ? mine : 2 * s.members.length + s.changes.length;
        const prompt = [
          `These changes are applied: ${feedText(s.changes)}. How many rows does the **type 2** table hold in the end?`,
          `These changes are applied: ${feedText(s.changes)}. How many type 2 rows belong to **${m}**?`,
          `These changes are applied: ${feedText(s.changes)}. How many rows are there in total, adding up the type 1, type 2 and type 3 tables?`,
        ][ask];
        const explanation = [
          `Type 2 adds a row for every change, the first sighting included: ${s.changes.length} changes, ${s.changes.length} rows.`,
          `${m} appears in ${mine} changes, and each one is a row of its own in type 2 (the old rows stay).`,
          `Type 1 and type 3 each keep one row per member: ${s.members.length} + ${s.members.length}. Type 2 keeps one per change: ${s.changes.length}. Total ${answer}.`,
        ][ask];
        return { kind: "number", prompt, answer, explanation, frame: view(s), data: { ask, member: m, ...dataOf(s) } };
      },
    },
    {
      id: "as-of",
      label: "Where did they live",
      generate(rng, d): VizQuestion {
        const s = randomState(rng, d);
        const t = buildAll(s.changes);
        const kind = d === 1 ? 1 : d === 2 ? 2 : 3;
        for (let k = 0; ; k++) {
          const m = rng.pick(s.members);
          const mine = s.changes.filter((c) => c.member === m);
          const day = rng.int(mine[0].day, mine[mine.length - 1].day + 5);
          if (k < 40 && kind === 3 && mine.length < 3) continue;
          const answer = kind === 1 ? t.t1.find((r) => r.member === m)!.city : kind === 2 ? t2At(t, m, day)!.city : (t3At(t.t3.find((r) => r.member === m)!, day) as string);
          const ask = [`In the **type 1** table, what city does ${m} have after all the changes?`, `Using the **type 2** table, in which city did ${m} live on day ${day}?`, `The **type 3** table is asked where ${m} lived on day ${day}. What city does it answer? (It may be wrong.)`][kind - 1];
          const why = [
            `Type 1 keeps one row per member, overwritten each time, so it holds only the latest city: ${answer}.`,
            `Find the row with \`from\` <= ${day} and \`to\` after ${day} (or NULL): that row says ${answer}.`,
            `${day >= t.t3.find((r) => r.member === m)!.since ? `Day ${day} is on or after \`since\`, so type 3 answers the current city: ${answer}.` : `Day ${day} is before \`since\`, so type 3 falls back to \`prev\`: ${answer}. That is the city before the last move only, so it can be wrong for older days.`}`,
          ][kind - 1];
          return { kind: "text", prompt: `${feedText(s.changes)}. ${ask}`, answer: [answer], explanation: why, frame: view(s), data: { kind, member: m, day, ...dataOf(s) } };
        }
      },
    },
    {
      id: "row",
      label: "Which row answers",
      generate(rng, d): VizQuestion {
        const s = randomState(rng, d);
        const t = buildAll(s.changes);
        const m = rng.pick(s.members);
        const mine = s.changes.filter((c) => c.member === m);
        const day = rng.int(mine[0].day, mine[mine.length - 1].day + 3);
        const row = t2At(t, m, day)!;
        const tags = tagsFor(s.members);
        return {
          kind: "pick",
          prompt: `Which row of the type 2 table says where **${m}** lived on day ${day}? Tap it.`,
          answer: rowId.t2(row.key),
          explanation: `The answer is the row of ${m} whose \`from\` is at most ${day} and whose \`to\` is after ${day} or NULL: here ${row.from} to ${row.to === null ? "NULL" : row.to}, ${row.city}.`,
          frame: { tables: { tables: [{ id: "t2", title: "Type 2: new row", columns: ["key", "member", "city", "from", "to"], rows: t2Rows(t.t2, tags) }] }, note: `The type 2 table after all ${s.changes.length} changes.` },
          data: { member: m, day, ...dataOf(s) },
        };
      },
    },
  ],
});
