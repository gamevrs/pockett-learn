import { tagsFor, type Lane, type TraceLanes } from "../../../../learn/widgets/iv/model.ts";
import { keyHash, keyHashText, recordsInput } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizInput, type VizQuestion, type VizRecord } from "../../types.ts";

/**
 * One Kafka topic and one consumer group. Records go to partition hash(key) % partitions; each partition belongs to at
 * most one consumer; a consumer remembers how far it has read, and the group remembers how far it has committed. When
 * a partition changes hands, reading resumes at the committed offset.
 */

const START_PARTITIONS = 3;
const MAX_PARTITIONS = 5;
/** The names a consumer can have, and so the most members: a crashed consumer's name is free again. */
const NAMES = ["A", "B", "C", "D", "E"];
const MAX_LOG = 10;
const MAX_KEYS = 6;
/** Bike docks whose hashes land on different partitions, and most of which move when a fourth partition is added. */
const KEYS = ["oak", "bay", "hill", "pier", "elm"];

interface Rec {
  id: string;
  key: string;
}

export interface GroupState {
  /** One log per partition; a record's index is its offset. */
  logs: Rec[][];
  /** Per partition: the next offset the group would start from after a restart. */
  committed: number[];
  /** Per partition: the next offset its current owner will read. */
  read: number[];
  /** Per partition: one past the last offset anybody in the group has read, to spot second reads. */
  seen: number[];
  /** Per partition: the consumer that reads it, or null. */
  owner: (string | null)[];
  members: string[];
  nextId: number;
}

// ── the rules, without frames ──

const target = (key: string, partitions: number) => keyHash(key) % partitions;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const parts = (ps: number[]) => `Partition${ps.length === 1 ? "" : "s"} ${list(ps.map(String))}`;
const lagOf = (s: GroupState, p: number) => s.logs[p].length - s.committed[p];
const totalLag = (s: GroupState) => s.logs.reduce((n, _, p) => n + lagOf(s, p), 0);
const keysOf = (s: GroupState) => {
  const recs = s.logs.flat().sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)));
  return [...new Set(recs.map((r) => r.key))];
};
const ownedBy = (s: GroupState, m: string) => s.owner.flatMap((o, p) => (o === m ? [p] : []));

/**
 * Balanced and sticky, like Kafka's `uniform` assignor: everyone gets the same number of partitions, give or take one,
 * and as few partitions as possible change hands.
 */
function assign(owner: (string | null)[], members: string[]): (string | null)[] {
  const out = owner.map((o) => (o && members.includes(o) ? o : null));
  if (!members.length) return out;
  const count = (m: string) => out.filter((o) => o === m).length;
  const fewest = () => members.reduce((a, b) => (count(b) < count(a) ? b : a));
  const most = () => members.reduce((a, b) => (count(b) > count(a) ? b : a));
  out.forEach((o, p) => {
    if (o === null) out[p] = fewest();
  });
  while (count(most()) - count(fewest()) > 1) out[out.lastIndexOf(most())] = fewest();
  return out;
}

/** Gives the partitions out again. A partition that changes hands is read from its committed offset. */
function rebalance(s: GroupState, members: string[]): { next: GroupState; moved: number[] } {
  const owner = assign(s.owner, members);
  const moved = owner.flatMap((o, p) => (o !== s.owner[p] ? [p] : []));
  return { next: { ...s, members, owner, read: s.read.map((r, p) => (moved.includes(p) ? s.committed[p] : r)) }, moved };
}

function init(records: VizRecord[]): GroupState {
  const logs: Rec[][] = Array.from({ length: START_PARTITIONS }, () => []);
  for (const r of records) logs[target(r.key, START_PARTITIONS)].push({ id: r.id, key: r.key });
  const zeros = () => logs.map(() => 0);
  const members = ["A", "B"];
  return { logs, committed: zeros(), read: zeros(), seen: zeros(), owner: assign(logs.map(() => null), members), members, nextId: records.length + 1 };
}

// ── frames ──

const NOBODY = "No consumer";
const heading = (m: string | null) => (m ? `Consumer ${m}` : NOBODY);

function picture(s: GroupState, marks: Partial<TraceLanes> = {}): TraceLanes {
  const tags = tagsFor(keysOf(s));
  const lane = (p: number): Lane => ({ id: `p${p}`, label: `Partition ${p}`, group: heading(s.owner[p]), items: s.logs[p].map((r) => ({ id: r.id, label: r.key, tag: tags[r.key] })) });
  const pending = s.logs.flatMap((log, p) => log.slice(s.committed[p], s.read[p]).map((r) => r.id));
  const orphans = s.owner.some((o) => o === null);
  const order = [...s.members, null];
  return {
    lanes: order.flatMap((m) => s.owner.flatMap((o, p) => (o === m ? [lane(p)] : []))),
    groups: [...s.members.map(heading), ...(orphans ? [NOBODY] : [])],
    numbered: true,
    markers: s.logs.map((_, p) => ({ lane: `p${p}`, at: s.committed[p], label: "committed" })),
    done: s.logs.flatMap((log, p) => log.slice(0, s.committed[p]).map((r) => r.id)),
    ...marks,
    roles: { compare: pending, ...marks.roles },
    badges: { ...Object.fromEntries(s.logs.map((_, p) => [`p${p}`, `lag ${lagOf(s, p)}`])), ...Object.fromEntries(pending.map((id) => [id, "read"])), ...marks.badges },
  };
}

const frame = (s: GroupState, note: string, marks: Partial<TraceLanes> = {}, line?: number): VizFrame => ({
  lanes: picture(s, marks),
  vars: { records: s.logs.flat().length, "total lag": totalLag(s) },
  note,
  ...(line ? { line } : {}),
});

function view(s: GroupState): VizFrame {
  const n = s.logs.flat().length;
  return frame(s, n ? `${plural(n, "record")} in ${s.logs.length} partitions, read by ${plural(s.members.length, "consumer")}. The arrow is where each partition's reading would resume.` : `An empty topic with ${s.logs.length} partitions. Produce a record to see where it goes.`);
}

/** "offsets 2 to 4" for a run of offsets. */
const offsets = (from: number, to: number) => (to - from === 1 ? `offset ${from}` : `offsets ${from} to ${to - 1}`);

function produce(s: GroupState, key: string) {
  const n = s.logs.length;
  const p = target(key, n);
  const rec: Rec = { id: `r${s.nextId}`, key };
  const next: GroupState = { ...s, logs: s.logs.map((log, i) => (i === p ? [...log, rec] : log)), nextId: s.nextId + 1 };
  const elsewhere = s.logs.flatMap((log, i) => (i !== p && log.some((r) => r.key === key) ? [i] : []));
  const frames = [
    frame(s, `hash(${key}) = ${keyHashText(key)} = ${keyHash(key)}, and ${keyHash(key)} % ${n} = ${p}. The producer works this out itself: Partition ${p}.`, { active: [`p${p}`] }, 2),
    frame(next, `Appended at the end of Partition ${p}, so its offset is ${s.logs[p].length}. ${next.owner[p] ? `Consumer ${next.owner[p]} has not read it yet: lag ${lagOf(next, p)}.` : "Nobody is reading this partition."}`, { roles: { swap: [rec.id] } }, 4),
  ];
  if (elsewhere.length) frames.push(frame(next, `Older **${key}** records are still in ${parts(elsewhere)}. The key's history is now split, and Kafka keeps no order between partitions.`, { roles: { swap: [rec.id], compare: elsewhere.flatMap((i) => s.logs[i].filter((r) => r.key === key).map((r) => r.id)) } }));
  return { frames, state: next, result: `${key} to Partition ${p}, offset ${s.logs[p].length}` };
}

function poll(s: GroupState, max: number) {
  let cur = s;
  let total = 0;
  let again = 0;
  const frames: VizFrame[] = [];
  for (const m of s.members) {
    const mine = ownedBy(cur, m);
    if (!mine.length) {
      frames.push(frame(cur, `Consumer ${m} has no partition, so its poll returns nothing. It only waits as a spare.`, {}, 1));
      continue;
    }
    let left = max;
    const got: string[] = [];
    const ids: string[] = [];
    const twice: string[] = [];
    const read = cur.read.slice();
    const seen = cur.seen.slice();
    for (const p of mine) {
      const to = Math.min(cur.logs[p].length, read[p] + left);
      if (to === read[p]) continue;
      got.push(`${offsets(read[p], to)} of Partition ${p}`);
      for (let i = read[p]; i < to; i++) {
        ids.push(cur.logs[p][i].id);
        if (i < seen[p]) twice.push(cur.logs[p][i].id);
      }
      left -= to - read[p];
      read[p] = to;
      seen[p] = Math.max(seen[p], to);
    }
    cur = { ...cur, read, seen };
    total += ids.length;
    again += twice.length;
    const note = !ids.length ? `Consumer ${m} polls and gets nothing: it has read to the end of ${mine.length === 1 ? "its partition" : "its partitions"}.` : `Consumer ${m} reads ${list(got)}. ${twice.length ? `${twice.length === ids.length ? (ids.length === 1 ? "It was" : "All were") : `${twice.length} of them ${twice.length === 1 ? "was" : "were"}`} read before the partition changed hands.` : "The records stay in the log."}`;
    frames.push(frame(cur, note, { roles: { swap: ids }, badges: Object.fromEntries(twice.map((id) => [id, "again"])) }, ids.length ? 3 : 2));
  }
  const pending = cur.read.reduce((n, r, p) => n + r - cur.committed[p], 0);
  if (total) frames.push(frame(cur, `${plural(total, "record")} read${again ? `, ${again} for the second time` : ""}. Lag has not moved: it counts from the committed offset, and ${plural(pending, "record")} ${pending === 1 ? "waits" : "wait"} for a commit.`, {}, 4));
  return { frames, state: cur, result: total ? `${total} read${again ? `, ${again} again` : ""}` : "nothing new" };
}

function commit(s: GroupState) {
  let cur = s;
  const frames: VizFrame[] = [];
  for (const m of s.members) {
    const mine = ownedBy(cur, m).filter((p) => cur.read[p] > cur.committed[p]);
    if (!mine.length) continue;
    const ids = mine.flatMap((p) => cur.logs[p].slice(cur.committed[p], cur.read[p]).map((r) => r.id));
    cur = { ...cur, committed: cur.committed.map((c, p) => (mine.includes(p) ? cur.read[p] : c)) };
    frames.push(frame(cur, `Consumer ${m} commits ${list(mine.map((p) => `offset ${cur.committed[p]} for Partition ${p}`))}: the next offset to read, not the last one read.`, { roles: { sorted: ids } }, 2));
  }
  return { frames, state: cur, result: `total lag ${totalLag(cur)}` };
}

/** What a change of owner means for one partition. */
const resumes = (before: GroupState, p: number) => {
  // `seen`, not `read`: an earlier owner may have read further before it crashed
  const lost = before.seen[p] - before.committed[p];
  return lost ? `Partition ${p} resumes at committed offset ${before.committed[p]}, so ${plural(lost, "record")} will be read again.` : `Partition ${p} resumes at offset ${before.committed[p]}, and nothing is read twice.`;
};

function join(s: GroupState) {
  const name = NAMES.find((c) => !s.members.includes(c))!;
  const members = [...s.members, name].sort();
  const { next, moved } = rebalance(s, members);
  const frames = [frame({ ...s, members }, `Consumer ${name} joins the group. The coordinator, a broker, works out a new split of ${plural(s.logs.length, "partition")} over ${plural(members.length, "consumer")}.`, {}, 1)];
  if (!moved.length) {
    frames.push(frame(next, `Every partition already has a reader and a partition is never shared, so ${name} gets none. It sits idle until someone leaves.`, {}, 4));
    return { frames, state: next, result: `${name} is idle` };
  }
  for (const p of moved) frames.push(frame(next, `${s.owner[p] ? `Consumer ${s.owner[p]} gives up Partition ${p} and ${name} takes over.` : `${name} takes Partition ${p}.`} ${resumes(s, p)}`, { active: [`p${p}`] }, 3));
  return { frames, state: next, result: `${name} gets ${parts(moved)}` };
}

function crash(s: GroupState, who: string) {
  const mine = ownedBy(s, who);
  const members = s.members.filter((m) => m !== who);
  const gone: GroupState = { ...s, members, owner: s.owner.map((o) => (o === who ? null : o)) };
  const { next, moved } = rebalance(s, members);
  const again = mine.reduce((n, p) => n + s.seen[p] - s.committed[p], 0);
  const frames = [frame(gone, mine.length ? `Consumer ${who} crashes and its heartbeats stop. Until the session times out, nobody reads ${parts(mine)}.` : `Consumer ${who} crashes. It had no partition, so nothing stops.`, { active: mine.map((p) => `p${p}`) }, 1)];
  if (mine.length && !members.length) {
    frames.push(frame(next, "No consumer is left. The records and the committed offsets are safe on the brokers, and lag grows until someone joins.", {}, 2));
    return { frames, state: next, result: "nobody left" };
  }
  for (const p of moved) {
    const ids = s.logs[p].slice(s.committed[p], s.seen[p]).map((r) => r.id);
    frames.push(frame(next, `Consumer ${next.owner[p]} takes over. ${resumes(s, p)}`, { active: [`p${p}`], roles: { compare: ids }, badges: Object.fromEntries(ids.map((id) => [id, "again"])) }, 4));
  }
  return { frames, state: next, result: again ? `${again} to read again` : "nothing read twice" };
}

function grow(s: GroupState) {
  const n = s.logs.length;
  const wide: GroupState = { ...s, logs: [...s.logs, []], committed: [...s.committed, 0], read: [...s.read, 0], seen: [...s.seen, 0], owner: [...s.owner, null] };
  const { next, moved } = rebalance(wide, s.members);
  const keys = keysOf(s);
  const shifted = keys.filter((k) => target(k, n) !== target(k, n + 1));
  const frames = [frame(wide, `Partition ${n} is added, empty. No existing record moves: Kafka never reshuffles a topic for you.`, { active: [`p${n}`] }, 1)];
  if (keys.length) {
    const ids = s.logs.flat().filter((r) => shifted.includes(r.key)).map((r) => r.id);
    frames.push(frame(wide, shifted.length ? `The rule is now hash % ${n + 1}. New records go elsewhere for ${list(shifted.map((k) => `**${k}** (${target(k, n)} to ${target(k, n + 1)})`))}, away from their history.` : `The rule is now hash % ${n + 1}. By luck, none of these keys lands on a different partition.`, { roles: { compare: ids } }, 2));
  }
  if (s.members.length) frames.push(frame(next, `The group notices the new partition and Consumer ${next.owner[n]} gets it.${moved.length > 1 ? " Others move to keep the split even." : ""}`, { active: moved.map((p) => `p${p}`) }, 4));
  return { frames, state: next, result: `${plural(shifted.length, "key")} of ${keys.length} moved` };
}

// ── input: keys only ──

const base = recordsInput({
  label: "Records already in the topic (one key each)",
  minLen: 0,
  maxLen: 14,
  maxKeys: MAX_KEYS,
  maxKeyLen: 5,
  randomLen: [6, 11],
  randomKeys: KEYS,
  default: "oak, bay, oak, hill, bay, pier, oak",
  presets: [
    { label: "One busy key", text: "oak, oak, bay, oak, oak, hill, oak, oak, oak" },
    { label: "Four keys, one partition", text: "oak, pier, elm, dock, oak, elm" },
    { label: "Empty topic", text: "" },
  ],
});
const input: VizInput<VizRecord[]> = {
  ...base,
  help: `0 to 14 keys separated by commas, at most ${MAX_KEYS} different ones. Each stands for one record with that key.`,
  placeholder: "oak, bay, oak",
  random: (rng) => base.random(rng).replace(/:\d+/g, ""),
  parse(text) {
    const out = base.parse(text);
    if (!out.ok) return { ok: false, error: out.error.replace("Write it like ana:5.", "Write keys like oak, bay, oak.").replace("is not a record", "is not a key") };
    const full = init(out.value).logs.findIndex((log) => log.length > MAX_LOG);
    return full < 0 ? out : { ok: false, error: `Partition ${full} would hold more than ${MAX_LOG} records. Use fewer, or other keys.` };
  },
};

// ── practice ──

const keyList = (rng: Rng, n: number) => Array.from({ length: n }, () => rng.pick(KEYS));
const asRecords = (keys: string[]): VizRecord[] => keys.map((key, i) => ({ id: `r${i + 1}`, key, value: 1 }));
const facts = (s: GroupState) => ({ logs: s.logs.map((l) => l.map((r) => r.key)), committed: s.committed, read: s.read, owner: s.owner });

/** A random group in the middle of its work: records partly read and partly committed. */
function midway(rng: Rng, records: number, consumers: number): GroupState {
  const s = init(asRecords(keyList(rng, records)));
  const members = [..."ABC"].slice(0, consumers);
  const read = s.logs.map((l) => rng.int(0, l.length));
  const committed = read.map((r) => rng.int(0, r));
  return { ...s, members, owner: assign(s.logs.map(() => null), members), read, seen: read, committed };
}

export default defineSim<GroupState, VizRecord[]>({
  slug: "kafka-partitions",
  title: "Kafka partitions and consumers",
  category: "data-systems",
  summary: "Produce records by key, let consumers join, read, commit and crash, and watch offsets and lag.",
  intro:
    "A bike-share city writes one record each time a dock door opens, with the dock's name as the **key**. The topic has three **partitions**. The rule `hash(key) % partitions` picks one, so all records of a dock stay together and in order. The number above a record is its **offset**.\n\nTwo **consumers** in one group share the partitions. A record marked **read** has been read but not committed. A greyed one is **committed**: the arrow shows the offset where reading resumes if the partition changes hands. **Lag** is how many records come after that arrow.\n\nPoll, then crash a consumer before you commit. Nothing commits by itself here; real consumers usually also commit in the background and when they hand over a partition. As in Kafka's newer `consumer` group protocol, only partitions that change hands pause. The hash adds up letter positions (a = 1) so you can check it. Kafka's Java client uses a murmur2 hash.",
  kind: "structure",
  keywords: ["kafka", "consumer group", "rebalance", "offset", "lag", "partition key", "commit", "stream", "topic"],
  complexity: [
    { label: "Append or read the next record", value: "O(1)", note: "However long the log is: the position is known, nothing is searched." },
    { label: "Consumers that can work", value: "one per partition", note: "Extra members of the same group stay idle." },
    { label: "Read again after a crash", value: "read − committed", note: "Commit more often to repeat less, at the price of more commit requests." },
  ],
  input,
  init,
  view,
  snapshot: (s) => ({ logs: s.logs.map((l) => l.map((r) => r.key).join(" ")), committed: s.committed, read: s.read, owners: s.owner, members: s.members }),
  ops: [
    {
      id: "produce",
      label: "Produce",
      params: [{ id: "key", label: "Key", kind: "text", maxLength: 5, default: "oak" }],
      run(s, p) {
        const key = (p.key as string).trim().toLowerCase();
        const refuse = (error: string) => ({ frames: [], state: s, error });
        if (!/^[a-z][a-z0-9]*$/.test(key)) return refuse("Type a key made of letters, like oak.");
        const keys = keysOf(s);
        if (!keys.includes(key) && keys.length >= MAX_KEYS) return refuse(`This topic already has ${MAX_KEYS} different keys. Use one of ${keys.join(", ")}.`);
        if (s.logs[target(key, s.logs.length)].length >= MAX_LOG) return refuse(`Partition ${target(key, s.logs.length)} is full in this lab (${MAX_LOG} records). Try another key.`);
        return produce(s, key);
      },
    },
    {
      id: "poll",
      label: "Poll",
      params: [{ id: "max", label: "Records per consumer", kind: "number", min: 1, max: 9, default: 2 }],
      enabled: (s) => s.members.length > 0,
      run: (s, p) => poll(s, p.max as number),
    },
    { id: "commit", label: "Commit", enabled: (s) => s.read.some((r, p) => r > s.committed[p]), run: commit },
    { id: "join", label: "Add a consumer", enabled: (s) => s.members.length < NAMES.length, run: join },
    {
      id: "crash",
      label: "Crash",
      params: [{ id: "who", label: "Consumer", kind: "choice", options: NAMES.map((m) => ({ value: m, label: m })), default: (s) => s.members[0] ?? "A" }],
      enabled: (s) => s.members.length > 0,
      run: (s, p) => (s.members.includes(p.who as string) ? crash(s, p.who as string) : { frames: [], state: s, error: `There is no Consumer ${p.who} in the group now. Choose ${s.members.join(" or ")}.` }),
    },
    { id: "grow", label: "Add a partition", enabled: (s) => s.logs.length < MAX_PARTITIONS, run: grow },
  ],
  code: {
    produce: ["for each record:", "  p = hash(key) % number of partitions", "  send the record to the leader of p", "  append it: offset = end of p's log"],
    poll: ["for each partition p of this consumer:", "  if position[p] is the end of the log: skip", "  read on from position[p], up to the limit", "  position[p] = last offset read + 1"],
    commit: ["for each partition p of this consumer:", "  committed[p] = position[p]", "store it on the broker, for the whole group"],
    join: ["a member joins", "target = an even split, moving as little as possible", "for each partition p that moves: new owner", "  position[p] = committed[p]", "the other partitions keep being read"],
    crash: ["no heartbeat until the session times out", "remove the member from the group", "give its partitions to the others", "  position[p] = committed[p]"],
    grow: ["add an empty partition at the end", "from now on: p = hash(key) % (partitions + 1)", "records that are already stored stay where they are", "rebalance the group"],
  },
  practice: [
    {
      id: "target",
      label: "Where a record goes",
      generate(rng, d): VizQuestion {
        const from = init(asRecords(keyList(rng, 5 + d)));
        const key = rng.pick(keysOf(from));
        const grown = d === 3;
        const s = grown ? grow(from).state : from;
        const n = s.logs.length;
        const h = keyHash(key);
        const p = h % n;
        const old = h % START_PARTITIONS;
        return {
          kind: "pick",
          prompt: `${grown ? "This topic has just been grown from 3 to 4 partitions. " : ""}${d === 1 ? `hash(${key}) = ${h}.` : "The hash adds up letter positions (a = 1, z = 26)."} A new record with key **${key}** arrives. Which partition gets it? Tap it.`,
          answer: `p${p}`,
          explanation: `${d === 1 ? "" : `${keyHashText(key)} = ${h}, and `}${h} % ${n} = ${p}. ${!grown ? `Every ${key} record gives the same answer, so they all sit in Partition ${p}.` : p === old ? `Here the old answer, ${h} % 3, was ${old} too, so ${key} stays where it was. Most keys are not that lucky.` : `Before, ${h} % 3 = ${old}: the older ${key} records stay behind in Partition ${old}.`}`,
          frame: { lanes: picture(s), note: `${n} partitions, so the remainder is taken by ${n}.` },
          data: { key, partitions: n },
        };
      },
    },
    {
      id: "lag",
      label: "Total lag",
      generate(rng, d): VizQuestion {
        const s = midway(rng, 5 + 2 * d, d === 1 ? 1 : 2);
        const hidden = Object.fromEntries(s.logs.map((l, p) => [`p${p}`, `log end ${l.length}`]));
        const each = s.logs.map((_, p) => lagOf(s, p));
        return {
          kind: "number",
          prompt: "The arrow is each partition's committed offset. Records marked **read** have been read but not committed. What is the group's **total lag**?",
          answer: totalLag(s),
          explanation: `Lag is the log end minus the committed offset: ${s.logs.map((l, p) => `Partition ${p}: ${l.length} − ${s.committed[p]} = ${each[p]}`).join(", ")}. Together ${totalLag(s)}. Records that were read but not committed still count.`,
          frame: { lanes: { ...picture(s), badges: { ...picture(s).badges, ...hidden } }, note: "The log end is the offset the next record will get." },
          data: facts(s),
        };
      },
    },
    {
      id: "reread",
      label: "Read twice after a crash",
      generate(rng, d): VizQuestion {
        // retry until the crash repeats something; the fallback has one record read and not committed
        for (let k = 0; ; k++) {
          let s = midway(rng, 6 + 2 * d, d === 1 ? 2 : 3);
          if (k > 60) s = { ...init(asRecords(["oak", "bay", "hill"])), read: [1, 0, 0], seen: [1, 0, 0] };
          const who = rng.pick(s.members);
          const mine = ownedBy(s, who);
          const again = mine.reduce((n, p) => n + s.read[p] - s.committed[p], 0);
          if (!again && k <= 60) continue;
          const chosen = again ? who : "A";
          const own = ownedBy(s, chosen);
          const n = own.reduce((x, p) => x + s.read[p] - s.committed[p], 0);
          return {
            kind: "number",
            prompt: `Records marked **read** have been read but not committed. **Consumer ${chosen}** crashes now, and another consumer takes over. How many records does the group read a **second time**?`,
            answer: n,
            explanation: `The new owner starts at the committed offset. ${own.map((p) => `Partition ${p}: read up to ${s.read[p]}, committed ${s.committed[p]}, so ${s.read[p] - s.committed[p]}`).join(". ")}. In total ${n}. Partitions of other consumers are not affected.`,
            frame: { lanes: picture(s), note: "The arrow is where reading would resume." },
            data: { ...facts(s), who: chosen },
          };
        }
      },
    },
  ],
});
