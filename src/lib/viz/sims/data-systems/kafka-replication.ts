import type { Lane, LaneItem, TraceLanes } from "../../../../learn/widgets/iv/model.ts";
import { numbersInput } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizQuestion } from "../../types.ts";

/**
 * One partition with three replicas. The leader appends, followers copy when told to, and the high watermark is the
 * offset up to which every in-sync replica has the log (as long as at least min.insync.replicas of them are left).
 * Follows Kafka 4 without eligible leader replicas: only a replica from the in-sync set may lead, unless an unclean
 * election is forced. A crash stops the broker's process: its log survives.
 */

const BROKERS = [1, 2, 3];
const MAX_MESSAGES = 8;

/** waiting: no answer yet. acked: the producer was told "stored". refused: the producer got an error. lost: acked, and gone. */
type Status = "waiting" | "acked" | "refused" | "lost";
interface Sent {
  n: number;
  acks: "all" | "1";
  status: Status;
}
interface Broker {
  id: number;
  up: boolean;
  /** Message numbers; the index is the offset. */
  log: number[];
}

export interface ReplicaState {
  min: number;
  brokers: Broker[];
  leader: number | null;
  /** The in-sync replicas. When the last one crashes it stays in the set: only it can lead again. */
  isr: number[];
  /** The high watermark: consumers read the offsets below it. */
  hw: number;
  sent: Sent[];
}

// ── the rules, without frames ──

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const list = (xs: (string | number)[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const names = (ns: number[]) => list(ns.map((n) => `m${n}`));
const brokerOf = (s: ReplicaState, id: number) => s.brokers.find((b) => b.id === id)!;
const leaderLog = (s: ReplicaState) => (s.leader === null ? [] : brokerOf(s, s.leader).log);
const setLog = (s: ReplicaState, id: number, log: number[]): ReplicaState => ({ ...s, brokers: s.brokers.map((b) => (b.id === id ? { ...b, log } : b)) });
const mark = (s: ReplicaState, hit: (m: Sent) => boolean, status: Status): ReplicaState => ({ ...s, sent: s.sent.map((m) => (hit(m) ? { ...m, status } : m)) });

function commonPrefix(a: number[], b: number[]): number[] {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return a.slice(0, i);
}

/** Moves the high watermark as far as the in-sync replicas allow, and answers the producers that waited for it. */
function settle(s: ReplicaState): { next: ReplicaState; acked: number[] } {
  if (s.leader === null) return { next: s, acked: [] };
  const hw = s.isr.length >= s.min ? Math.max(s.hw, Math.min(...s.isr.map((id) => brokerOf(s, id).log.length))) : s.hw;
  const safe = leaderLog(s).slice(0, hw);
  const acked = s.sent.filter((m) => m.status === "waiting" && safe.includes(m.n)).map((m) => m.n);
  return { next: mark({ ...s, hw }, (m) => acked.includes(m.n), "acked"), acked };
}

/** Broker `id` starts leading: the others that are up drop whatever it does not have. */
function lead(s: ReplicaState, id: number, isr: number[]): { next: ReplicaState; lost: number[]; unsent: number[]; found: number[] } {
  const log = brokerOf(s, id).log;
  const brokers = s.brokers.map((b) => (b.up && b.id !== id ? { ...b, log: commonPrefix(b.log, log) } : b));
  const lost = s.sent.filter((m) => m.status === "acked" && !log.includes(m.n)).map((m) => m.n);
  const unsent = s.sent.filter((m) => m.status === "waiting" && !log.includes(m.n)).map((m) => m.n);
  // an old leader that takes over in an unclean election can bring back what an earlier crash had lost
  const found = s.sent.filter((m) => m.status === "lost" && log.includes(m.n)).map((m) => m.n);
  const next = mark({ ...s, brokers, leader: id, isr, hw: Math.min(s.hw, log.length) }, (m) => lost.includes(m.n), "lost");
  return { next: mark(next, (m) => found.includes(m.n), "acked"), lost, unsent, found };
}

function init(values: number[]): ReplicaState {
  const log = [0, 1];
  return { min: values[0], brokers: BROKERS.map((id) => ({ id, up: true, log })), leader: 1, isr: BROKERS, hw: 2, sent: log.map((n) => ({ n, acks: "all", status: "acked" })) };
}

// ── frames ──

const roleName = (s: ReplicaState, b: Broker) => (!b.up ? (s.leader === null && s.isr.includes(b.id) ? "down, ISR" : "down") : s.leader === b.id ? "leader" : s.isr.includes(b.id) ? "in sync" : "out of ISR");
const WORD: Record<Status, string> = { waiting: "waits", acked: "acked", refused: "error", lost: "lost" };

function picture(s: ReplicaState, marks: Partial<TraceLanes> = {}, fresh: { to: number; from: number; since: number }[] = []): TraceLanes {
  const lane = (b: Broker): Lane => ({
    id: `b${b.id}`,
    label: `Broker ${b.id}`,
    sub: roleName(s, b),
    items: b.log.map((n, i): LaneItem => {
      const copy = fresh.find((f) => f.to === b.id && i >= f.since);
      return { id: `b${b.id}-m${n}`, label: `m${n}`, ...(copy ? { from: `b${copy.from}-m${n}` } : {}) };
    }),
  });
  return {
    lanes: [{ id: "sent", label: "Producer", sub: "was told", items: s.sent.map((m) => ({ id: `s-m${m.n}`, label: `m${m.n}` })) }, ...s.brokers.map(lane)],
    numbered: false,
    markers: s.leader === null ? [] : [{ lane: `b${s.leader}`, at: s.hw, label: "high watermark" }],
    done: s.brokers.flatMap((b) => b.log.flatMap((n, i) => (!b.up || i >= s.hw ? [`b${b.id}-m${n}`] : []))),
    ...marks,
    roles: { removed: s.sent.filter((m) => m.status === "lost").map((m) => `s-m${m.n}`), ...marks.roles },
    badges: { ...Object.fromEntries(s.sent.map((m) => [`s-m${m.n}`, WORD[m.status]])), ...marks.badges },
  };
}

const frame = (s: ReplicaState, note: string, marks: Partial<TraceLanes> = {}, line?: number, fresh: { to: number; from: number; since: number }[] = []): VizFrame => ({
  lanes: picture(s, marks, fresh),
  vars: { "in sync": s.leader === null ? "no leader" : s.isr.join(", "), "min.insync": s.min, "high watermark": s.hw },
  note,
  ...(line ? { line } : {}),
});

function view(s: ReplicaState): VizFrame {
  if (s.leader === null) return frame(s, "The partition has no leader: nobody can write to it or read from it.");
  return frame(s, `Broker ${s.leader} leads. Consumers can read the first ${plural(s.hw, "message")}: everything below the high watermark.`);
}

/** What the producer hears, and what consumers may read, after the replicas changed. */
function settled(s: ReplicaState, line: number): { next: ReplicaState; frames: VizFrame[] } {
  const { next, acked } = settle(s);
  if (next.hw === s.hw && !acked.length) return { next, frames: [] };
  const note = `Every in-sync replica now has ${names(leaderLog(next).slice(s.hw, next.hw))}, so the high watermark moves to ${next.hw}.${acked.length ? ` The producer is told ${names(acked)} ${acked.length === 1 ? "is" : "are"} stored.` : ""}`;
  return { next, frames: [frame(next, note, { roles: { swap: acked.map((n) => `s-m${n}`), found: leaderLog(next).slice(s.hw, next.hw).map((n) => `b${next.leader}-m${n}`) } }, line)] };
}

function produce(s: ReplicaState, acks: "all" | "1") {
  const n = s.sent.length;
  const add = (status: Status): ReplicaState => ({ ...s, sent: [...s.sent, { n, acks, status }] });
  const mine = { swap: [`s-m${n}`] };
  if (s.leader === null) {
    // by the time it gives up, the messages it sent earlier and got no answer for have timed out too
    const old = s.sent.filter((m) => m.status === "waiting").map((m) => m.n);
    const next = mark(add("refused"), (m) => old.includes(m.n), "refused");
    const frames = [frame(next, `There is no leader to send m${n} to. The producer keeps trying, then gives up and reports an error (after 2 minutes by default in the Java client).`, { roles: mine }, 1)];
    if (old.length) frames.push(frame(next, `The time is up for ${names(old)} too: no answer, so an error. But ${old.length === 1 ? "it is" : "they are"} in Broker ${s.isr[0]}'s log and may still show up. An error does not prove that a message was not stored.`, { roles: { swap: old.map((m) => `s-m${m}`) } }, 1));
    return { frames, state: next, result: "error: no leader" };
  }
  if (acks === "all" && s.isr.length < s.min) {
    const next = add("refused");
    return {
      frames: [frame(next, `acks=all needs at least ${s.min} replicas in sync and there ${s.isr.length === 1 ? "is" : "are"} ${s.isr.length}. Broker ${s.leader} refuses m${n}: NotEnoughReplicas. No false promise is made.`, { roles: mine, active: [`b${s.leader}`] }, 3)],
      state: next,
      result: "refused: too few in sync",
    };
  }
  const id = `b${s.leader}-m${n}`;
  const stored = setLog(add(acks === "1" ? "acked" : "waiting"), s.leader, [...leaderLog(s), n]);
  const first = acks === "1" ? `Broker ${s.leader} appends m${n} and answers at once. With acks=1 the producer is told "stored" while only one broker has it.` : `Broker ${s.leader} appends m${n}. With acks=all the producer must wait until every in-sync replica (${list(s.isr)}) has it.`;
  const frames = [frame(stored, first, { roles: { swap: [`s-m${n}`, id] } }, acks === "1" ? 5 : 4)];
  const end = settled(stored, 6);
  frames.push(...end.frames);
  if (!end.frames.length && s.isr.length < s.min) frames.push(frame(end.next, `Consumers cannot see m${n}: the high watermark stands still while fewer than ${s.min} replicas are in sync.`, { roles: { compare: [id] } }, 6));
  return { frames, state: end.next, result: end.next.sent[n].status === "acked" ? "acked" : "waiting" };
}

function fetch(s: ReplicaState, who: string) {
  const log = leaderLog(s);
  const ids = s.brokers.filter((b) => b.up && b.id !== s.leader && (who === "all" || String(b.id) === who)).map((b) => b.id);
  let cur = s;
  const frames: VizFrame[] = [];
  let copied = 0;
  for (const id of ids) {
    const had = brokerOf(cur, id).log.length;
    const fresh = log.slice(had);
    const back = !cur.isr.includes(id);
    if (!fresh.length && !back) continue;
    copied += fresh.length;
    cur = { ...setLog(cur, id, log), isr: back ? [...cur.isr, id].sort() : cur.isr };
    frames.push(
      frame(
        cur,
        `${fresh.length ? `Broker ${id} copies ${names(fresh)} from the leader.` : `Broker ${id} already has the whole log.`}${back ? ` It has caught up, so it is back in the ISR.` : ""}`,
        { roles: { swap: fresh.map((n) => `b${id}-m${n}`) } },
        back ? 4 : 2,
        [{ to: id, from: s.leader!, since: had }],
      ),
    );
  }
  if (!frames.length) return { frames: [frame(s, "Nothing to copy: the followers already have the leader's whole log.", {}, 1)], state: s, result: "nothing new" };
  const end = settled(cur, 5);
  frames.push(...end.frames);
  return { frames, state: end.next, result: `${plural(copied, "copy", "copies")} made` };
}

function wait(s: ReplicaState) {
  const end = leaderLog(s).length;
  const slow = s.isr.filter((id) => id !== s.leader && brokerOf(s, id).log.length < end);
  if (!slow.length) return { frames: [frame(s, "30 seconds pass. Every in-sync follower has the leader's whole log, so nothing changes.", {}, 2)], state: s, result: "no change" };
  const cut: ReplicaState = { ...s, isr: s.isr.filter((id) => !slow.includes(id)) };
  const frames = [frame(cut, `Broker${slow.length === 1 ? "" : "s"} ${list(slow)} ${slow.length === 1 ? "has" : "have"} not caught up for 30 seconds (replica.lag.time.max.ms), so the leader drops ${slow.length === 1 ? "it" : "them"} from the ISR.`, { active: slow.map((id) => `b${id}`) }, 3)];
  const done = settled(cut, 5);
  frames.push(...done.frames);
  if (!done.frames.length && cut.isr.length < cut.min) frames.push(frame(done.next, `${plural(cut.isr.length, "replica")} in sync, but ${cut.min} are required. New messages stay invisible, and acks=all writes are refused.`, {}, 6));
  return { frames, state: done.next, result: `ISR is ${cut.isr.join(", ")}` };
}

/** Frames after a broker has taken over: what is gone, what is sent again, what becomes readable. */
function takeOver(s: ReplicaState, id: number, isr: number[], note: string, line: number): { state: ReplicaState; frames: VizFrame[]; lost: number[] } {
  const { next, lost, unsent, found } = lead(s, id, isr);
  const cut = next.brokers.filter((b) => b.up && b.log.length < brokerOf(s, b.id).log.length).map((b) => b.id);
  const frames = [frame(next, `${note}${cut.length ? ` Broker ${list(cut)} drops what the new leader does not have.` : ""}`, { active: [`b${id}`] }, line)];
  if (lost.length) frames.push(frame(next, `${names(lost)} ${lost.length === 1 ? "was" : "were"} acknowledged, but Broker ${id} never had ${lost.length === 1 ? "it" : "them"}. The producer thinks ${lost.length === 1 ? "it is" : "they are"} safe. **Data is lost.**`, { roles: { removed: lost.map((n) => `s-m${n}`) } }, line + 1));
  if (found.length) frames.push(frame(next, `Broker ${id} still had ${names(found)}, which an earlier crash had lost. ${found.length === 1 ? "It is" : "They are"} back, by luck.`, { roles: { found: found.map((n) => `s-m${n}`) } }, line));
  let cur = next;
  if (unsent.length) {
    if (isr.length >= s.min) {
      cur = setLog(cur, id, [...brokerOf(cur, id).log, ...unsent]);
      frames.push(frame(cur, `The producer never got an answer for ${names(unsent)}, so it sends ${unsent.length === 1 ? "it" : "them"} again to Broker ${id}. Not acknowledged is not lost.`, { roles: { swap: unsent.flatMap((n) => [`s-m${n}`, `b${id}-m${n}`]) } }, line + 2));
    } else {
      cur = mark(cur, (m) => unsent.includes(m.n), "refused");
      frames.push(frame(cur, `The producer sends ${names(unsent)} again, but fewer than ${s.min} replicas are in sync: refused. The application gets an error, so it knows.`, { roles: { swap: unsent.map((n) => `s-m${n}`) } }, line + 2));
    }
  }
  const end = settled(cur, line + 3);
  return { state: end.next, frames: [...frames, ...end.frames], lost };
}

function crash(s: ReplicaState, id: number) {
  const down: ReplicaState = { ...s, brokers: s.brokers.map((b) => (b.id === id ? { ...b, up: false } : b)) };
  const rest = s.isr.filter((x) => x !== id);
  if (s.leader === null) return { frames: [frame(down, `Broker ${id} crashes too. The partition already had no leader.`, {}, 1)], state: down, result: "still offline" };
  if (s.leader !== id) {
    if (!s.isr.includes(id)) return { frames: [frame(down, `Broker ${id} crashes. It was not in the ISR, so nothing changes for producers or consumers.`, {}, 1)], state: down, result: "no effect" };
    const cut = { ...down, isr: rest };
    const end = settled(cut, 5);
    return { frames: [frame(cut, `Broker ${id}, a follower, crashes and leaves the ISR. Broker ${s.leader} carries on with ${plural(rest.length, "replica")} in sync${rest.length < s.min ? `, fewer than the ${s.min} required` : ""}.`, { active: [`b${id}`] }, 1), ...end.frames], state: end.next, result: `ISR is ${rest.join(", ")}` };
  }
  if (!rest.length) {
    const off: ReplicaState = { ...down, leader: null, isr: [id] };
    const others = off.brokers.some((b) => b.up);
    return { frames: [frame(off, `Broker ${id} was the last replica in sync.${others ? " The others are not in sync and may miss messages, so none of them may lead." : ""} The partition is offline until Broker ${id} returns.`, { active: [`b${id}`] }, 1)], state: off, result: "offline" };
  }
  const to = rest[0];
  const out = takeOver(down, to, rest, `Broker ${id}, the leader, crashes. The controller picks Broker ${to} from the ISR as the new leader.`, 2);
  return { frames: out.frames, state: out.state, result: out.lost.length ? `${plural(out.lost.length, "acked message")} lost` : `Broker ${to} leads` };
}

function restart(s: ReplicaState, id: number) {
  const up: ReplicaState = { ...s, brokers: s.brokers.map((b) => (b.id === id ? { ...b, up: true } : b)) };
  if (s.leader === null) {
    if (!s.isr.includes(id)) return { frames: [frame(up, `Broker ${id} is back, but it was not in sync when the partition went down. It must wait for Broker ${s.isr[0]}, or for an unclean election.`, { active: [`b${id}`] }, 2)], state: up, result: "still offline" };
    const out = takeOver(up, id, [id], `Broker ${id} was the last one in sync, so it leads again with everything it had.`, 2);
    return { frames: out.frames, state: out.state, result: `Broker ${id} leads` };
  }
  const had = brokerOf(s, id).log;
  const keep = commonPrefix(had, leaderLog(s));
  const gone = had.slice(keep.length);
  const next = setLog(up, id, keep);
  const note = gone.length ? `Broker ${id} returns as a follower. It cuts ${names(gone)} off its log, because the current leader does not have ${gone.length === 1 ? "it" : "them"} there.` : `Broker ${id} returns as a follower. It is out of the ISR until it has copied what it missed.`;
  return { frames: [frame(next, note, { active: [`b${id}`] }, gone.length ? 4 : 5)], state: next, result: gone.length ? `cut ${names(gone)}` : "following" };
}

function unclean(s: ReplicaState) {
  const id = s.brokers.find((b) => b.up)!.id;
  const out = takeOver(s, id, [id], `Forced: Broker ${id} leads although it was not in sync. The partition is online again, with whatever this broker has.`, 2);
  return { frames: out.frames, state: out.state, result: out.lost.length ? `${plural(out.lost.length, "acked message")} lost` : "nothing more lost, by luck" };
}

// ── practice ──

const upTo = (n: number) => Array.from({ length: n }, (_, i) => i);
/** Broker 1 leads with `lens[0]` messages; the others have a shorter or equal prefix. */
function situation(lens: number[], isr: number[], min: number, status: (n: number) => Status = () => "acked"): ReplicaState {
  return { min, brokers: BROKERS.map((id, i) => ({ id, up: true, log: upTo(lens[i]) })), leader: 1, isr, hw: 0, sent: upTo(lens[0]).map((n) => ({ n, acks: "1", status: status(n) })) };
}
/** The same picture without the high watermark, which would give answers away. */
const bare = (s: ReplicaState, note: string): VizFrame => ({ lanes: { ...picture(s), markers: [], done: [] }, vars: { "in sync": s.isr.join(", "), "min.insync": s.min }, note });
const withoutProducer = (f: VizFrame): VizFrame => ({ ...f, lanes: { ...f.lanes!, lanes: f.lanes!.lanes!.filter((l) => l.id !== "sent") } });
const randomIsr = (rng: Rng, followers: number) => [1, ...rng.shuffle([2, 3]).slice(0, followers)].sort();

export default defineSim<ReplicaState, number[]>({
  slug: "kafka-replication",
  title: "Kafka replication",
  category: "data-systems",
  summary: "Three replicas of one partition: acks, the in-sync set, the high watermark, and what a crash loses.",
  intro:
    "One partition is stored on three **brokers**. One of them, the **leader**, takes every write. The others are **followers**: they copy the leader's log. Real followers copy all the time. Here they copy only when you press **Followers fetch**, so you can crash a broker at the worst moment.\n\nThe top row is the producer's side of the story: what it was **told** about each message. The **ISR** is the set of in-sync replicas. Consumers read only below the **high watermark**, the point up to which every in-sync replica has the log. Greyed messages are above it.\n\nA crash here stops a broker but keeps its log. A real power cut can also lose the newest messages that were not on disk yet. The lab also leaves out **eligible leader replicas**, which new clusters have since Kafka 4.1: with a minimum of 2 or 3, they sometimes let a broker outside the ISR lead safely where this lab goes offline.\n\nSend with acks=1, then crash the leader before anyone fetches. Then try the same with acks=all.",
  kind: "structure",
  keywords: ["kafka", "acks", "isr", "min.insync.replicas", "leader election", "high watermark", "durability", "unclean", "failover", "broker"],
  complexity: [
    { label: "Copies of each message", value: "3", note: "The replication factor. All writes go to the leader first." },
    { label: "acks=all waits for", value: "every replica in the ISR", note: "Not for all three, and not for a fixed majority." },
    { label: "Copies behind an acks=all answer", value: "at least min.insync.replicas", note: "With the default of 1, that can be the leader alone." },
  ],
  input: numbersInput({
    label: "min.insync.replicas",
    minLen: 1,
    maxLen: 1,
    min: 1,
    max: 3,
    default: "2",
    presets: [
      { label: "1: Kafka's default", text: "1" },
      { label: "2: the usual choice for 3 replicas", text: "2" },
      { label: "3: no broker may be missing", text: "3" },
    ],
  }),
  init,
  view,
  snapshot: (s) => ({ leader: s.leader, isr: s.isr, hw: s.hw, logs: s.brokers.map((b) => b.log.map((n) => `m${n}`).join(" ")), up: s.brokers.map((b) => b.up), sent: s.sent.map((m) => m.status) }),
  ops: [
    {
      id: "produce",
      label: "Produce",
      params: [{ id: "acks", label: "acks", kind: "choice", options: [{ value: "all", label: "all" }, { value: "1", label: "1" }], default: "all" }],
      enabled: (s) => s.sent.length < MAX_MESSAGES,
      run: (s, p) => produce(s, p.acks as "all" | "1"),
    },
    {
      id: "fetch",
      label: "Followers fetch",
      params: [
        {
          id: "who",
          label: "Who",
          kind: "choice",
          options: [{ value: "all", label: "both" }, ...BROKERS.map((id) => ({ value: String(id), label: `Broker ${id}` }))],
          default: "all",
        },
      ],
      enabled: (s) => s.leader !== null && s.brokers.some((b) => b.up && b.id !== s.leader),
      run(s, p) {
        const refuse = (error: string) => ({ frames: [], state: s, error });
        if (p.who === String(s.leader)) return refuse(`Broker ${p.who} is the leader. The others copy from it.`);
        if (p.who !== "all" && !brokerOf(s, Number(p.who)).up) return refuse(`Broker ${p.who} is down and cannot fetch.`);
        return fetch(s, p.who as string);
      },
    },
    { id: "wait", label: "Wait 30 s", enabled: (s) => s.leader !== null, run: wait },
    {
      id: "crash",
      label: "Crash",
      params: [{ id: "broker", label: "Broker", kind: "choice", options: BROKERS.map((id) => ({ value: String(id), label: String(id) })), default: (s) => String(s.leader ?? s.brokers.find((b) => b.up)?.id ?? 1) }],
      enabled: (s) => s.brokers.some((b) => b.up),
      run: (s, p) => (brokerOf(s, Number(p.broker)).up ? crash(s, Number(p.broker)) : { frames: [], state: s, error: `Broker ${p.broker} is already down.` }),
    },
    {
      id: "restart",
      label: "Restart",
      params: [{ id: "broker", label: "Broker", kind: "choice", options: BROKERS.map((id) => ({ value: String(id), label: String(id) })), default: (s) => String(s.brokers.find((b) => !b.up)?.id ?? 1) }],
      enabled: (s) => s.brokers.some((b) => !b.up),
      run: (s, p) => (brokerOf(s, Number(p.broker)).up ? { frames: [], state: s, error: `Broker ${p.broker} is up already.` } : restart(s, Number(p.broker))),
    },
    { id: "unclean", label: "Unclean election", enabled: (s) => s.leader === null && s.brokers.some((b) => b.up), run: unclean },
  ],
  code: {
    produce: ["no leader: keep trying, then report an error", "if acks == all and ISR is below min.insync.replicas:", "  refuse the write", "leader appends; acks == all waits", "leader appends; acks == 1 answers now", "when all of the ISR has it: high watermark moves, answer"],
    fetch: ["for each follower that is up:", "  copy everything after its own log end", "  if it now has the leader's whole log:", "    it is (back) in the ISR", "high watermark = shortest log in a large enough ISR"],
    wait: ["for each follower in the ISR:", "  if it caught up within the last 30 s: keep it", "  else: drop it from the ISR", "if the ISR is large enough:", "  high watermark = shortest log in the ISR", "else: the high watermark stands still"],
    crash: ["remove the broker from the ISR (unless it is the last)", "if it led: a broker from the ISR leads now", "  messages the new leader lacks are gone", "  unanswered messages are sent again", "high watermark = shortest log in a large enough ISR"],
    restart: ["the broker is up again", "no leader and it was the last in sync: it leads", "otherwise: follow the current leader", "  cut off what the leader does not have", "  stay out of the ISR until caught up"],
    unclean: ["requires unclean.leader.election.enable = true", "any broker that is up may lead", "  messages it lacks are gone, even acknowledged ones", "  unanswered messages are sent again", "the high watermark moves only if one replica is enough"],
  },
  practice: [
    {
      id: "watermark",
      label: "The high watermark",
      generate(rng, d): VizQuestion {
        const end = rng.int(3, 4 + d);
        const isr = randomIsr(rng, d === 1 ? 2 : rng.int(1, 2));
        const lens = [end, rng.int(0, end), rng.int(0, end)];
        const s = situation(lens, isr, rng.int(1, isr.length));
        const hw = Math.min(...isr.map((id) => lens[id - 1]));
        const out = BROKERS.filter((id) => !isr.includes(id));
        return {
          kind: "number",
          prompt: `Broker 1 leads and the ISR is **${isr.join(", ")}**. How many messages can consumers read?`,
          answer: hw,
          explanation: `Consumers read what every in-sync replica has: the shortest log among Brokers ${list(isr)}. The lengths are ${isr.map((id) => `${lens[id - 1]} (Broker ${id})`).join(", ")}, so ${hw}.${out.length ? ` Broker ${out[0]} is not in the ISR and does not count.` : ""}`,
          // without the producer's row: what it was told would give the high watermark away
          frame: withoutProducer(bare({ ...s, sent: [] }, "Offsets start at 0. The high watermark is hidden.")),
          data: { lens, isr },
        };
      },
    },
    {
      id: "ack",
      label: "When is it acknowledged",
      generate(rng, d): VizQuestion {
        const isr = randomIsr(rng, rng.int(0, 2));
        const min = rng.int(1, d === 1 ? 2 : 3);
        const s = situation([3, 3, 3].map((n, i) => (isr.includes(i + 1) ? n : n - rng.int(1, 2))), isr, min);
        const alone = "As soon as Broker 1 has it";
        const all = "When Brokers 1, 2 and 3 all have it";
        const refuse = "Never: the write is refused";
        const pair = isr.length === 2 ? `When Brokers ${isr.join(" and ")} both have it` : "When any two brokers have it";
        const right = isr.length < min ? refuse : isr.length === 1 ? alone : isr.length === 2 ? pair : all;
        const options = rng.shuffle([alone, pair, all, refuse]);
        return {
          kind: "choice",
          prompt: `The ISR is **${isr.join(", ")}** and min.insync.replicas is **${min}**. A producer sends a message with acks=all. When does it get its acknowledgement?`,
          options,
          answer: options.indexOf(right),
          explanation: isr.length < min ? `Only ${isr.length} in sync and ${min} required: the leader answers NotEnoughReplicas instead of storing the message with too few copies.` : `${isr.length} in sync, ${min} required: accepted. acks=all means every replica that is in the ISR now, here ${isr.length === 1 ? "just the leader. That is one copy" : list(isr)}. min.insync.replicas is only the lower limit for the size of the ISR.`,
          frame: bare(s, "Broker 1 is the leader."),
          data: { isr, min },
        };
      },
    },
    {
      id: "lost",
      label: "What the crash loses",
      generate(rng, d): VizQuestion {
        const end = rng.int(3, 4 + d);
        const isr = randomIsr(rng, d === 1 ? 1 : 2);
        const to = isr[1];
        const lens = [end, rng.int(1, end), rng.int(1, end)];
        // on harder levels the last messages may be acks=all ones that still wait
        const safe = Math.min(...isr.map((id) => lens[id - 1]));
        const status = upTo(end).map((n): Status => (d === 1 || n < safe || rng.chance(0.55) ? "acked" : "waiting"));
        const s = situation(lens, isr, 1, (n) => status[n]);
        const lost = upTo(end).filter((n) => n >= lens[to - 1] && status[n] === "acked");
        const waiting = upTo(end).filter((n) => n >= lens[to - 1] && status[n] === "waiting");
        return {
          kind: "number",
          prompt: `Broker 1 crashes now and **Broker ${to}** becomes the leader. How many **acknowledged** messages are lost?`,
          answer: lost.length,
          explanation: `Broker ${to} has ${plural(lens[to - 1], "message")}, and its log is now the truth. ${lost.length ? `${names(lost)} ${lost.length === 1 ? "was" : "were"} acknowledged and ${lost.length === 1 ? "is" : "are"} missing there: ${lost.length} lost.` : "It has every acknowledged message, so none is lost."}${waiting.length ? ` ${names(waiting)} ${waiting.length === 1 ? "was" : "were"} still waiting: the producer sends ${waiting.length === 1 ? "it" : "them"} again.` : ""}`,
          frame: bare(s, "The top row is what the producer was told."),
          data: { lens, to, status },
        };
      },
    },
  ],
});
