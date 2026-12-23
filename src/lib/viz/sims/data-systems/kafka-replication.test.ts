import { resolveFrames } from "../../../../learn/widgets/iv/model.ts";
import type { VizTestKit } from "../../testkit.ts";

/**
 * Kafka's promises, checked as invariants over random histories: what was committed stays, unless an unclean election
 * throws it away. Nothing here calls the sim's own helpers.
 */

interface Snap {
  leader: number | null;
  isr: number[];
  hw: number;
  logs: string[];
  up: boolean[];
  sent: string[];
}
const split = (log: string) => (log ? log.split(" ") : []);
const startsWith = (log: string[], prefix: string[]) => prefix.every((m, i) => log[i] === m);
const OPS = ["produce", "produce", "produce", "fetch", "fetch", "wait", "crash", "restart", "unclean"];

export default function test(t: VizTestKit) {
  const snap = (state: unknown) => t.sim.snapshot!(state) as Snap;
  const did: Record<string, number> = {};

  for (const seed of t.seeds(300)) {
    const rng = t.rng(seed);
    const min = rng.int(1, 3);
    let state: unknown = t.init(String(min));
    let was = snap(state);
    const acks: string[] = ["all", "all"];
    let committed = split(was.logs[0]);
    let forced = false; // an unclean election has happened
    for (let step = 0; step < 16; step++) {
      // half of the histories are disasters: many crashes, so that whole outages come up often
      const op = seed % 2 ? rng.pick(OPS) : rng.pick(was.leader === null ? ["unclean", "restart", "crash"] : [...OPS, "crash", "crash", "crash"]);
      const on = [1, 2, 3].filter((id) => was.up[id - 1]);
      const off = [1, 2, 3].filter((id) => !was.up[id - 1]);
      const params: Record<string, unknown> = {};
      if (op === "produce") {
        if (was.sent.length >= 8) continue;
        params.acks = rng.pick(["all", "1"]);
      }
      if (op === "fetch") {
        const followers = on.filter((id) => id !== was.leader);
        if (was.leader === null || !followers.length) continue;
        params.who = rng.chance(0.4) ? "all" : String(rng.pick(followers));
      }
      if (op === "wait" && was.leader === null) continue;
      if (op === "crash") {
        if (!on.length) continue;
        params.broker = String(was.leader !== null && rng.chance(0.5) ? was.leader : rng.pick(on));
      }
      if (op === "restart") {
        if (!off.length) continue;
        params.broker = String(rng.pick(off));
      }
      if (op === "unclean" && (was.leader !== null || !on.length)) continue;

      const out = t.run(state, op, params);
      did[op] = (did[op] ?? 0) + 1;
      const s = snap(out.state);
      const w = `seed ${seed} (min ${min}) ${op} ${JSON.stringify(params)}: ${JSON.stringify(was)} -> ${JSON.stringify(s)}`;
      const logs = s.logs.map(split);
      if (op === "produce") acks.push(params.acks as string);
      if (op === "unclean") forced = true;

      // structure
      t.check(s.isr.length > 0, `${w}: the ISR is never empty`);
      if (s.leader === null) {
        t.check(!s.up[s.isr[0] - 1] && s.isr.length === 1, `${w}: offline means the last in-sync broker is down`);
      } else {
        const log = logs[s.leader - 1];
        t.check(s.up[s.leader - 1] && s.isr.includes(s.leader), `${w}: the leader is up and in sync`);
        t.check(s.isr.every((id) => s.up[id - 1]), `${w}: in-sync brokers are up`);
        logs.forEach((l, i) => s.up[i] && t.check(startsWith(log, l), `${w}: Broker ${i + 1} follows the leader's log`));
        t.check(s.isr.every((id) => logs[id - 1].length >= s.hw), `${w}: all in-sync replicas reach the high watermark`);
        if (s.isr.length >= min) t.equal(s.hw, Math.min(...s.isr.map((id) => logs[id - 1].length)), `${w}: high watermark`);
        else if (op !== "unclean") t.equal(s.hw, was.hw, `${w}: the high watermark stands still below min.insync.replicas`);

        // the promises
        if (op === "unclean") committed = committed.slice(0, 0);
        t.check(startsWith(log, committed), `${w}: committed messages keep their place`);
        if (op !== "unclean") t.check(s.hw >= was.hw, `${w}: the high watermark never goes back`);
        committed = log.slice(0, s.hw);
        s.sent.forEach((status, n) => {
          const at = log.indexOf(`m${n}`);
          if (status === "waiting") t.check(at >= s.hw && acks[n] === "all", `${w}: m${n} waits because it is not committed`);
          if (status === "lost") t.check(at < 0 && was.sent[n] !== "waiting", `${w}: m${n} is lost`);
          if (status === "acked") t.check(at >= 0, `${w}: m${n} is acknowledged and there`);
          if (status === "acked" && acks[n] === "all" && !forced) t.check(at < s.hw, `${w}: acks=all was answered after the commit`);
          if (status === "lost" && acks[n] === "all") t.check(forced, `${w}: only an unclean election loses an acks=all message`);
        });
      }

      // what each button may do
      if (op === "produce") {
        const n = s.sent.length - 1;
        if (was.leader === null) t.check(!s.sent.includes("waiting"), `${w}: when the producer gives up, older messages have timed out too`);
        const refuse = was.leader === null || (params.acks === "all" && was.isr.length < min);
        t.equal(s.sent[n] === "refused", refuse, `${w}: refused exactly when there is no leader or too few in sync`);
        if (params.acks === "1" && !refuse) t.equal(s.sent[n], "acked", `${w}: acks=1 answers at once`);
        t.equal(s.isr, was.isr, `${w}: producing leaves the ISR alone`);
      }
      if (op === "wait") t.equal(s.isr, was.isr.filter((id) => split(was.logs[id - 1]).length === split(was.logs[was.leader! - 1]).length), `${w}: only caught-up brokers stay in sync`);
      if (op === "fetch") {
        const who = params.who === "all" ? on : [Number(params.who)];
        t.equal(s.isr, [...new Set([...was.isr, ...who])].sort(), `${w}: a follower that caught up is in sync`);
        for (const id of who) t.equal(s.logs[id - 1], s.logs[was.leader! - 1], `${w}: Broker ${id} has the whole log`);
      }
      if (op === "crash" && was.leader === Number(params.broker)) t.equal(s.leader, was.isr.find((id) => id !== was.leader) ?? null, `${w}: the next leader comes from the ISR`);
      if (op === "restart" && was.leader === null) t.equal(s.leader, was.isr[0] === Number(params.broker) ? was.isr[0] : null, `${w}: only the last in-sync broker leads after an outage`);

      // the picture says the same as the state
      const frames = resolveFrames(out.frames);
      frames.forEach((f, i) => {
        for (const lane of f.lanes!.lanes) {
          for (const it of lane.items) {
            if (!it.from) continue;
            const src = f.lanes!.lanes.find((l) => l.items.some((x) => x.id === it.from));
            t.equal(src?.sub, "leader", `${w}: frame ${i + 1} copies ${it.id} out of the leader`);
          }
        }
      });
      const last = frames.at(-1)!;
      [1, 2, 3].forEach((id) => t.equal(last.lanes!.lanes.find((l) => l.id === `b${id}`)!.items.map((it) => it.label), logs[id - 1], `${w}: lane of Broker ${id}`));
      t.equal(last.lanes!.markers!.map((m) => [m.lane, m.at]), s.leader === null ? [] : [[`b${s.leader}`, s.hw]], `${w}: the arrow`);
      const word: Record<string, string> = { waiting: "waits", acked: "acked", refused: "error", lost: "lost" };
      s.sent.forEach((st, n) => t.equal(last.lanes!.badges![`s-m${n}`], word[st], `${w}: what the producer was told about m${n}`));
      state = out.state;
      was = s;
    }
  }
  for (const op of new Set(OPS)) t.check((did[op] ?? 0) > 60, `random runs cover ${op} (${did[op]})`);

  // fixed stories
  const play = (min: string, ...steps: [string, Record<string, unknown>?][]) => steps.reduce((s, [op, p]) => t.run(s, op, p ?? {}).state, t.init(min) as unknown);
  const acked1 = play("2", ["produce", { acks: "1" }], ["crash", { broker: "1" }]);
  t.equal(snap(acked1).sent, ["acked", "acked", "lost"], "acks=1 and a leader crash lose a message");
  const all = play("2", ["produce", { acks: "all" }], ["crash", { broker: "1" }]);
  t.equal([snap(all).sent, snap(all).leader, snap(all).logs[1]], [["acked", "acked", "waiting"], 2, "m0 m1 m2"], "an unanswered message is sent again to the new leader");
  const slow = play("2", ["produce", { acks: "all" }], ["fetch", { who: "2" }]);
  t.equal([snap(slow).sent[2], snap(slow).hw], ["waiting", 2], "acks=all waits for a slow in-sync follower, whatever min.insync.replicas says");
  t.equal(snap(play("2", ["produce", { acks: "all" }], ["fetch", { who: "2" }], ["wait"])).sent[2], "acked", "and stops waiting once it is out of the ISR");
  const alone = play("1", ["crash", { broker: "3" }], ["crash", { broker: "2" }], ["produce", { acks: "all" }]);
  t.equal(snap(alone).sent[2], "acked", "min 1: acks=all is satisfied by the leader alone");
  t.equal(snap(t.run(t.run(t.run(alone, "restart", { broker: "2" }).state, "crash", { broker: "1" }).state, "unclean").state).sent[2], "lost", "and an unclean election loses it");
  t.equal(snap(play("2", ["crash", { broker: "3" }], ["crash", { broker: "2" }], ["produce", { acks: "all" }])).sent[2], "refused", "min 2: one replica left, so the write is refused");
  const hidden = play("2", ["crash", { broker: "3" }], ["crash", { broker: "2" }], ["produce", { acks: "1" }]);
  t.equal([snap(hidden).sent[2], snap(hidden).hw], ["acked", 2], "acks=1 is still accepted, but consumers cannot see it");

  t.check(Boolean(t.run(alone, "crash", { broker: "2" }, true).error) && Boolean(t.run(alone, "restart", { broker: "1" }, true).error), "a broker that is down cannot crash, one that is up cannot restart");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("watermark", d, 40)) {
      const { lens, isr } = q.data as { lens: number[]; isr: number[] };
      let n = 0;
      while (isr.every((id) => lens[id - 1] > n)) n++;
      t.equal(q.answer, n, `readable messages for ${lens}, ISR ${isr}`);
    }
    for (const q of t.questions("ack", d, 40)) {
      const { isr, min } = q.data as { isr: number[]; min: number };
      const text = q.options![q.answer as number];
      const want = isr.length < min ? /refused/ : isr.length === 1 ? /As soon as Broker 1/ : isr.length === 2 ? new RegExp(`Brokers ${isr[0]} and ${isr[1]} both`) : /1, 2 and 3 all/;
      t.check(want.test(text), `ISR ${isr}, min ${min}: ${text}`);
      t.equal(new Set(q.options).size, 4, "four different options");
    }
    for (const q of t.questions("lost", d, 40)) {
      const { lens, to, status } = q.data as { lens: number[]; to: number; status: string[] };
      let n = 0;
      for (let i = lens[to - 1]; i < lens[0]; i++) if (status[i] === "acked") n++;
      t.equal(q.answer, n, "acknowledged messages the new leader never had");
    }
  }
}
