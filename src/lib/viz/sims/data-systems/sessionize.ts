import { tagsFor, type Lane, type LaneItem, type TraceLanes } from "../../../../learn/widgets/iv/model.ts";
import { eventsInput } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizQuestion, type VizRecord } from "../../types.ts";

/**
 * Sessions from a click log: sort one user's events by time and start a new session whenever more than `gap` minutes
 * passed since their previous event. A gap of exactly `gap` stays in the same session.
 */

export interface SessionState {
  events: VizRecord[];
  users: string[];
}

const CLOCK = "09:00";
const MAX_TIME = 120;

// ── the algorithm, without frames ──

/** Each user's events in time order (ties by arrival), split into sessions. */
export function sessionsOf(events: VizRecord[], users: string[], gap: number): Record<string, VizRecord[][]> {
  const out: Record<string, VizRecord[][]> = {};
  for (const u of users) {
    const mine = events.map((e, i) => ({ e, i })).filter((x) => x.e.key === u).sort((a, b) => a.e.value - b.e.value || a.i - b.i).map((x) => x.e);
    const sessions: VizRecord[][] = [];
    for (const e of mine) {
      const cur = sessions[sessions.length - 1];
      if (cur && e.value - cur[cur.length - 1].value <= gap) cur.push(e);
      else sessions.push([e]);
    }
    out[u] = sessions;
  }
  return out;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const axisEnd = (events: VizRecord[]) => Math.max(30, Math.ceil((Math.max(...events.map((e) => e.value)) + 5) / 10) * 10);

// ── frames ──

type Tags = Record<string, number | undefined>;
const evId = (e: VizRecord) => e.id;
const sesId = (u: string, n: number) => `${u}-s${n}`;
const evLane = (u: string) => `u-${u}`;
const sesLane = (u: string) => `us-${u}`;

function picture(s: SessionState, tags: Tags, grown: Record<string, VizRecord[][]>): TraceLanes {
  const lanes: Lane[] = [];
  for (const u of s.users) {
    const mine = s.events.filter((e) => e.key === u).sort((a, b) => a.value - b.value);
    lanes.push({ id: evLane(u), label: u, sub: "events", items: mine.map((e): LaneItem => ({ id: evId(e), label: String(e.value), tag: tags[u], at: e.value })) });
    lanes.push({
      id: sesLane(u),
      label: u,
      sub: "sessions",
      items: (grown[u] ?? []).map((ses, i): LaneItem => {
        const from = ses[0].value;
        const to = ses[ses.length - 1].value;
        return { id: sesId(u, i + 1), label: `s${i + 1}: ${ses.length}`, tag: tags[u], at: from, ...(to > from ? { len: to - from } : {}) };
      }),
    });
  }
  return { lanes, axis: { from: 0, to: axisEnd(s.events), clock: CLOCK } };
}

function view(s: SessionState): VizFrame {
  return {
    lanes: picture(s, tagsFor(s.users), {}),
    note: `${plural(s.events.length, "event")} from ${plural(s.users.length, "user")}, as minutes after ${CLOCK}. Which of them belong to the same visit?`,
  };
}

function runSessionize(s: SessionState, gap: number) {
  const tags = tagsFor(s.users);
  const frames: VizFrame[] = [];
  const grown: Record<string, VizRecord[][]> = {};
  const show = (note: string, marks: Partial<TraceLanes> = {}, extra: Partial<VizFrame> = {}) => frames.push({ lanes: { ...picture(s, tags, grown), ...marks }, note, ...extra });
  show(`A new session starts when a user is quiet for more than **${gap} minutes**. Exactly ${gap} still counts as the same visit.`, {}, { line: 1, vars: { gap, sessions: 0 } });
  let total = 0;
  const final = sessionsOf(s.events, s.users, gap);
  for (const u of s.users) {
    grown[u] = [];
    const mine = final[u].flat();
    let prev: VizRecord | null = null;
    for (const e of mine) {
      const cur = grown[u][grown[u].length - 1];
      if (!prev || !cur) {
        total++;
        grown[u] = [...grown[u], [e]];
        show(prev === null ? `**${u}**'s first event, at ${e.value}, starts session ${grown[u].length}.` : `Session ${grown[u].length} starts.`, { roles: { swap: [evId(e)] }, badges: { [evId(e)]: "start" }, active: [sesLane(u)] }, { line: 5, vars: { gap, sessions: total } });
      } else if (e.value - prev.value <= gap) {
        grown[u] = [...grown[u].slice(0, -1), [...cur, e]];
        show(`${e.value} - ${prev.value} = ${e.value - prev.value} minutes. That is at most ${gap}, so it joins session ${grown[u].length}.`, { roles: { compare: [evId(prev)], swap: [evId(e)] }, badges: { [evId(e)]: `+${e.value - prev.value}` }, active: [sesLane(u)] }, { line: 6, vars: { gap, sessions: total } });
      } else {
        total++;
        grown[u] = [...grown[u], [e]];
        show(`${e.value} - ${prev.value} = ${e.value - prev.value} minutes. That is more than ${gap}, so session ${grown[u].length} starts.`, { roles: { compare: [evId(prev)], swap: [evId(e)] }, badges: { [evId(e)]: `+${e.value - prev.value}` }, active: [sesLane(u)] }, { line: 5, vars: { gap, sessions: total } });
      }
      prev = e;
    }
  }
  const perUser = s.users.map((u) => `${u} ${final[u].length}`).join(", ");
  show(`Done: ${plural(s.events.length, "event")} became ${plural(total, "session")} (${perUser}).`, { roles: { sorted: s.users.flatMap((u) => final[u].map((_, i) => sesId(u, i + 1))) } }, { vars: { gap, sessions: total } });
  return { frames, total, final };
}

// ── practice ──

function randomState(rng: Rng, d: number): SessionState {
  for (;;) {
    const parsed = input.parse(input.random(rng));
    if (!parsed.ok) continue;
    const users = [...new Set(parsed.value.map((e) => e.key))];
    const times = parsed.value.map((e) => `${e.key}@${e.value}`);
    if (new Set(times).size === times.length && parsed.value.length >= 5 + d && users.length <= (d === 1 ? 1 : 2)) return { events: parsed.value, users };
  }
}
const feedText = (es: VizRecord[]) => es.map((e) => `${e.key}@${e.value}`).join(", ");
const countAll = (s: SessionState, gap: number) => Object.values(sessionsOf(s.events, s.users, gap)).reduce((n, x) => n + x.length, 0);

const input = eventsInput({
  label: "Events (user@minute)",
  minLen: 2,
  maxLen: 14,
  min: 0,
  max: MAX_TIME,
  maxKeys: 3,
  maxKeyLen: 4,
  randomLen: [7, 11],
  randomKeys: ["ana", "bo", "cy"],
  default: "ana@0, ana@5, ana@12, ana@50, ana@58, bo@3, bo@40, bo@44, bo@46, cy@20",
  presets: [
    { label: "Exactly on the gap", text: "ana@0, ana@30, ana@60, ana@91, bo@5, bo@35" },
    { label: "One long visit", text: "ana@0, ana@4, ana@9, ana@14, ana@20, ana@26, ana@31" },
    { label: "Every click alone", text: "ana@0, ana@40, ana@80, bo@10, bo@55, cy@25" },
    { label: "Out of order", text: "ana@58, ana@0, ana@50, ana@5, ana@12, bo@46, bo@3, bo@44" },
  ],
});

export default defineSim<SessionState, VizRecord[]>({
  slug: "sessionize",
  title: "Sessions from a click log",
  category: "data-systems",
  summary: "Cut each user's click stream into sessions wherever the quiet gap is longer than your threshold.",
  intro:
    "A shop logs every click as `user@minute`. An analyst wants **visits**, not clicks, but the log has no visit id. The usual fix is a **session**: sort one user's events by time, and start a new session whenever the quiet time since their last event is **more than a gap** you choose.\n\nChange the gap and press **Sessionize**. The top lane of each user shows events as dots, the lane below grows one bar per session, and the number in a bar's label is its event count. A gap of exactly the threshold stays in the same session, and the events may be typed in any order, because each user is sorted by time first.",
  kind: "algorithm",
  keywords: ["sessionization", "session", "gap", "clickstream", "window", "lag", "events", "analytics", "visit"],
  complexity: [
    { label: "Sort", value: "O(n log n)", note: "Per user, by time. The gap test then needs one pass." },
    { label: "Sessions", value: "1 + long gaps", note: "A user has one session plus one for every gap longer than the threshold." },
  ],
  input,
  init: (events) => ({ events, users: [...new Set(events.map((e) => e.key))] }),
  view,
  ops: [
    {
      id: "sessionize",
      label: "Sessionize",
      params: [{ id: "gap", label: "Gap (minutes)", kind: "number", min: 1, max: 60, default: 15 }],
      run(s, p) {
        const { frames, total } = runSessionize(s, p.gap as number);
        return { frames, state: s, result: plural(total, "session") };
      },
    },
  ],
  code: {
    sessionize: [
      "for each user, sort the events by time",
      "for each event:",
      "  gap_since = time - time of the user's previous event",
      "  if it is the first event or gap_since > gap:",
      "    start a new session",
      "  add the event to the current session",
    ],
  },
  practice: [
    {
      id: "count",
      label: "How many sessions",
      generate(rng, d): VizQuestion {
        const s = randomState(rng, d);
        const gap = rng.pick([5, 10, 15, 20, 30]);
        const answer = countAll(s, gap);
        return {
          kind: "number",
          prompt: `Events (minutes): ${feedText(s.events)}. A new session starts after **more than ${gap} minutes** of quiet. How many sessions are there in total?`,
          answer,
          explanation: `Sort each user's times, then count the first event of each user plus every gap larger than ${gap}. That gives ${answer}. A gap of exactly ${gap} does not split.`,
          frame: view(s),
          data: { events: s.events.map((e) => [e.key, e.value]), gap },
        };
      },
    },
    {
      id: "first-of",
      label: "Which event starts a session",
      generate(rng, d): VizQuestion {
        for (let k = 0; ; k++) {
          const s = randomState(rng, d);
          const gap = rng.pick([5, 10, 15]);
          const final = sessionsOf(s.events, s.users, gap);
          const u = rng.pick(s.users);
          if (k < 60 && final[u].length < 2) continue;
          const n = final[u].length < 2 ? 1 : 2;
          const first = final[u][n - 1][0];
          return {
            kind: "pick",
            prompt: `With a gap of ${gap} minutes, which event of **${u}** starts session ${n}? Tap it.`,
            answer: evId(first),
            explanation: n === 1 ? `Session 1 starts at ${u}'s earliest event, ${first.value}.` : `Go through ${u}'s events in time order. The first gap larger than ${gap} ends session 1, and the event after it, ${first.value}, starts session 2.`,
            frame: view(s),
            data: { events: s.events.map((e) => [e.key, e.value]), gap, user: u, n },
          };
        }
      },
    },
    {
      id: "length",
      label: "How long is the visit",
      generate(rng, d): VizQuestion {
        for (let k = 0; ; k++) {
          const s = randomState(rng, d);
          const gap = rng.pick([10, 15, 20]);
          const final = sessionsOf(s.events, s.users, gap);
          const u = rng.pick(s.users);
          const best = final[u].reduce((a, b) => (b.length > a.length ? b : a));
          if (k < 60 && final[u].filter((x) => x.length === best.length).length > 1) continue;
          const answer = best[best.length - 1].value - best[0].value;
          return {
            kind: "number",
            prompt: `Events (minutes): ${feedText(s.events)}. With a gap of ${gap}, how many minutes long is **${u}**'s session with the most events (last event minus first)?`,
            answer,
            explanation: `${u}'s biggest session has ${best.length} events, from minute ${best[0].value} to ${best[best.length - 1].value}: ${answer} minutes.`,
            frame: view(s),
            data: { events: s.events.map((e) => [e.key, e.value]), gap, user: u },
          };
        }
      },
    },
  ],
});
