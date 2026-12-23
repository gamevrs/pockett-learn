import { resolveFrames, type Lane } from "../../../../learn/widgets/iv/model.ts";
import type { VizTestKit } from "../../testkit.ts";

/** Checked against a plain model written here (maps and counters): never through the sim's own helpers. */

const letterSum = (key: string) => [...key].reduce((n, ch) => n + "abcdefghijklmnopqrstuvwxyz".indexOf(ch) + 1, 0);

interface Snap {
  logs: string[];
  committed: number[];
  read: number[];
  owners: (string | null)[];
}
const split = (log: string) => (log ? log.split(" ") : []);
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export default function test(t: VizTestKit) {
  const snap = (state: unknown) => t.sim.snapshot!(state) as Snap;
  const KEYS = ["oak", "bay", "hill", "pier", "elm"];
  const did: Record<string, number> = {};

  for (const seed of t.seeds(150)) {
    const rng = t.rng(seed);
    const text = t.sim.input.random(rng);
    let state: unknown = t.init(text);
    // the model: every record ever produced, by partition, in order; plus what each consumer handled
    const model: string[][] = [[], [], []];
    for (const k of text.split(", ")) model[letterSum(k) % 3].push(k);
    let members = ["A", "B"];
    let before = snap(state);
    const W = () => `seed ${seed}: ${JSON.stringify(before)}`;
    const check = (s: Snap) => {
      t.equal(s.logs.map(split), model, `${W()}: the logs only ever grow at the end`);
      s.committed.forEach((c, p) => t.check(0 <= c && c <= s.read[p] && s.read[p] <= model[p].length, `${W()}: committed <= read <= log end in ${p}`));
      if (!members.length) t.check(s.owners.every((o) => o === null), `${W()}: nobody owns a partition of an empty group`);
      else {
        t.check(s.owners.every((o) => o !== null && members.includes(o)), `${W()}: every partition has a live owner`);
        const counts = members.map((m) => s.owners.filter((o) => o === m).length);
        t.check(Math.max(...counts) - Math.min(...counts) <= 1, `${W()}: an even split, got ${counts}`);
      }
    };
    check(before);

    for (let step = 0; step < 14; step++) {
      const op = rng.pick(["produce", "produce", "poll", "poll", "commit", "join", "crash", "grow"]);
      const params: Record<string, unknown> = {};
      if (op === "produce") params.key = rng.pick(KEYS);
      if (op === "poll") params.max = rng.int(1, 4);
      if (op === "crash") {
        if (!members.length) continue;
        params.who = rng.pick(members);
      }
      if (op === "commit" && same(before.read, before.committed)) continue;
      if (op === "poll" && !members.length) continue;
      if (op === "join" && members.length >= 5) continue;
      if (op === "grow" && model.length >= 5) continue;
      if (op === "produce" && model[letterSum(params.key as string) % model.length].length >= 10) continue;
      const out = t.run(state, op, params);
      did[op] = (did[op] ?? 0) + 1;
      const after = snap(out.state);
      const w = `${W()}, ${op} ${JSON.stringify(params)}`;

      if (op === "produce") model[letterSum(params.key as string) % model.length].push(params.key as string);
      if (op === "grow") model.push([]);
      if (op === "crash") members = members.filter((m) => m !== params.who);
      if (op === "join") {
        const now = new Set(after.owners);
        const extra = resolveFrames(out.frames).at(-1)!.lanes!.groups!.map((g) => g.replace("Consumer ", "")).filter((m) => !members.includes(m) && m !== "No consumer");
        t.equal(extra.length, 1, `${w}: one new member`);
        members = [...members, extra[0]];
        t.equal(now.has(extra[0]), members.length <= model.length, `${w}: the newcomer works only if there is a partition for it`);
      }
      check(after);

      if (op === "poll") {
        for (const m of members) {
          const mine = before.owners.flatMap((o, p) => (o === m ? [p] : []));
          const got = sum(mine.map((p) => after.read[p] - before.read[p]));
          const waiting = sum(mine.map((p) => model[p].length - before.read[p]));
          t.equal(got, Math.min(waiting, params.max as number), `${w}: ${m} reads what is there, up to the limit`);
        }
        t.equal(after.committed, before.committed, `${w}: a poll commits nothing`);
      } else if (op === "commit") {
        t.equal(after.committed, before.read, `${w}: the committed offset is the next one to read`);
        t.equal(after.read, before.read, `${w}: a commit reads nothing`);
      } else {
        // rebalances: only partitions that changed hands go back, and they go back to the committed offset
        const olds = before.owners;
        after.read.forEach((r, p) => {
          if (p >= olds.length) return t.equal(r, 0, `${w}: a new partition starts at 0`);
          t.equal(r, after.owners[p] === olds[p] ? before.read[p] : before.committed[p], `${w}: position of Partition ${p}`);
        });
        t.equal(after.committed.slice(0, olds.length), before.committed, `${w}: committed offsets survive`);
        const moves = olds.filter((o, p) => after.owners[p] !== o).length;
        if (op === "produce") t.equal(moves, 0, `${w}: producing moves no partition`);
        if (op === "join") t.equal(moves, members.length === 1 ? model.length : Math.floor(model.length / members.length), `${w}: a join moves as few partitions as possible`);
        if (op === "crash" && members.length) t.equal(moves, olds.filter((o) => o === params.who).length, `${w}: only the dead consumer's partitions move`);
      }

      // the picture: lag, arrows, groups, and blocks that never appear from nowhere or leave
      const frames = resolveFrames(out.frames);
      const last = frames.at(-1)!;
      const lanes = last.lanes!.lanes;
      t.equal(lanes.length, model.length, `${w}: one lane per partition`);
      for (const lane of lanes) {
        const p = Number(lane.id.slice(1));
        t.equal(lane.items.map((it) => it.label), model[p], `${w}: lane ${p}`);
        t.equal(lane.group, after.owners[p] ? `Consumer ${after.owners[p]}` : "No consumer", `${w}: heading of ${p}`);
        t.equal(last.lanes!.badges![lane.id], `lag ${model[p].length - after.committed[p]}`, `${w}: lag of ${p}`);
        t.equal(last.lanes!.markers!.filter((m) => m.lane === lane.id).map((m) => m.at), [after.committed[p]], `${w}: arrow of ${p}`);
      }
      t.equal(last.vars!["total lag"], sum(model.map((l, p) => l.length - after.committed[p])), `${w}: total lag`);
      const ids = (ls: Lane[]) => ls.flatMap((l) => l.items.map((it) => `${l.id}/${it.id}`));
      let had = ids(resolveFrames([t.sim.view(state)])[0].lanes!.lanes);
      let added = 0;
      for (const f of frames) {
        const now = ids(f.lanes!.lanes);
        t.check(had.every((id) => now.includes(id)), `${w}: a record left its partition`);
        added += now.length - had.length;
        had = now;
      }
      t.equal(added, op === "produce" ? 1 : 0, `${w}: blocks added`);
      state = out.state;
      before = after;
    }
  }
  for (const op of ["produce", "poll", "commit", "join", "crash", "grow"]) t.check((did[op] ?? 0) > 60, `random runs cover ${op} (${did[op]})`);

  // fixed cases: what the intro and the presets claim
  const preset = (label: string) => t.sim.input.presets.find((p) => p.label === label)!.text;
  t.equal(snap(t.init(preset("Four keys, one partition"))).logs, ["oak pier elm dock oak elm", "", ""], "four keys share Partition 0");
  t.equal(snap(t.init("")).logs, ["", "", ""], "an empty topic");
  t.equal(snap(t.init(t.sim.input.default)).owners, ["A", "B", "A"], "two consumers share three partitions");
  const read = t.run(t.init(t.sim.input.default), "poll", { max: 3 }).state;
  t.equal(snap(read).read, [3, 2, 0], "A reads 3 of Partition 0, B both of Partition 1");
  const dead = t.run(read, "crash", { who: "A" });
  t.equal(dead.result, "3 to read again", "crash before the commit");
  t.equal(t.run(dead.state, "poll", { max: 9 }).result, "5 read, 3 again", "the second reader starts at the committed offset");
  const none = t.run(dead.state, "crash", { who: "B" });
  t.equal(none.result, "nobody left", "the whole group is gone");
  const back = t.run(none.state, "join");
  t.check(back.frames.some((f) => /Partition 0 resumes at committed offset 0, so 3 records will be read again/.test(f.note)), "a consumer that joins after a crash repeats what was not committed");
  const saved = t.run(read, "commit").state;
  t.equal(t.run(saved, "crash", { who: "A" }).result, "nothing read twice", "crash after the commit");
  t.equal(t.run(t.init("oak, bay, hill, pier, elm"), "grow").result, "4 keys of 5 moved", "adding a partition moves most keys");
  t.check(Boolean(t.run(t.init(""), "produce", { key: "" }, true).error), "an empty key is refused");
  t.check(Boolean(t.run(dead.state, "crash", { who: "A" }, true).error), "a consumer that is gone cannot crash");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("target", d, 40)) {
      const { key, partitions } = q.data as { key: string; partitions: number };
      t.equal(partitions, d === 3 ? 4 : 3, "partitions in the question");
      t.equal(q.answer, `p${letterSum(key) % partitions}`, `${key} over ${partitions}`);
    }
    for (const q of t.questions("lag", d, 40)) {
      const { logs, committed } = q.data as { logs: string[][]; committed: number[] };
      t.equal(q.answer, sum(logs.map((l) => l.length)) - sum(committed), "total lag");
    }
    for (const q of t.questions("reread", d, 40)) {
      const { logs, committed, read: r, owner, who } = q.data as { logs: string[][]; committed: number[]; read: number[]; owner: string[]; who: string };
      let n = 0;
      logs.forEach((log, p) => log.forEach((_, i) => (n += owner[p] === who && i < r[p] && i >= committed[p] ? 1 : 0)));
      t.check(n > 0, "a crash that repeats something");
      t.equal(q.answer, n, "records read twice");
    }
  }
}
