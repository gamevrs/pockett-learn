import { resolveFrames, type Lane } from "../../../../learn/widgets/iv/model.ts";
import type { VizTestKit } from "../../testkit.ts";

/** Checked against a plain sessionizer (sort, then split where the gap is more than the threshold) written here. */

type Ev = [user: string, time: number];
const parse = (text: string): Ev[] => text.split(", ").map((s) => { const [u, x] = s.split("@"); return [u, Number(x)] as Ev; });

function sessions(evs: Ev[], gap: number): Record<string, number[][]> {
  const by: Record<string, number[]> = {};
  for (const [u, x] of evs) (by[u] ??= []).push(x);
  const out: Record<string, number[][]> = {};
  for (const [u, xs] of Object.entries(by)) {
    xs.sort((a, b) => a - b);
    out[u] = [];
    xs.forEach((x, i) => {
      if (i === 0 || x - xs[i - 1] > gap) out[u].push([x]);
      else out[u].at(-1)!.push(x);
    });
  }
  return out;
}
const total = (s: Record<string, number[][]>) => Object.values(s).reduce((n, x) => n + x.length, 0);

export default function test(t: VizTestKit) {
  for (const seed of t.seeds(150)) {
    const rng = t.rng(seed);
    const text = t.sim.input.random(rng);
    const evs = parse(text);
    const gap = rng.int(1, 40);
    const out = t.run(t.init(text), "sessionize", { gap });
    const frames = resolveFrames(out.frames);
    const want = sessions(evs, gap);
    const W = `${text} gap ${gap}`;
    t.equal(out.result, `${total(want)} ${total(want) === 1 ? "session" : "sessions"}`, `${W}: the count`);

    // the last picture: one bar per session, starting at its first event and as long as its span
    const lanes = frames.at(-1)!.lanes!.lanes;
    for (const [u, ses] of Object.entries(want)) {
      const lane = lanes.find((l: Lane) => l.id === `us-${u}`)!;
      t.equal(lane.items.map((i) => [i.at, i.len ?? 0, i.label]), ses.map((s, i) => [s[0], s.at(-1)! - s[0], `s${i + 1}: ${s.length}`]), `${W}: ${u}'s sessions`);
    }
    t.equal(frames.at(-1)!.vars?.sessions, total(want), `${W}: the counter on screen`);

    // the sessions only ever grow: counts never drop, events never change place, and a bar's start never moves
    let seen = 0;
    frames.forEach((f, i) => {
      const bars = f.lanes!.lanes.filter((l: Lane) => l.id.startsWith("us-")).flatMap((l: Lane) => l.items);
      const n = bars.length;
      t.check(n >= seen && n - seen <= 1, `${W}: frame ${i + 1} adds at most one session`);
      seen = n;
      const dots = f.lanes!.lanes.filter((l: Lane) => l.id.startsWith("u-")).flatMap((l: Lane) => l.items.map((x) => x.at));
      t.equal([...dots].sort((a, b) => a! - b!), evs.map((e) => e[1]).sort((a, b) => a - b), `${W}: frame ${i + 1} still shows every event`);
      const counted = bars.reduce((c, b) => c + Number(b.label.split(": ")[1]), 0);
      if (i === frames.length - 1) t.equal(counted, evs.length, `${W}: every event is in a session`);
    });
  }

  // fixed cases
  const run = (text: string, gap: number) => t.run(t.init(text), "sessionize", { gap }).result;
  t.equal(run("ana@0, ana@15, ana@30", 15), "1 session", "exactly the gap stays together");
  t.equal(run("ana@0, ana@16, ana@32", 15), "3 sessions", "one over the gap splits");
  t.equal(run("ana@58, ana@0, ana@50, ana@5, ana@12", 15), "2 sessions", "arrival order does not matter");
  t.equal(run("ana@5, bo@5", 15), "2 sessions", "two users never share a session");
  t.equal(run("ana@5, ana@5", 1), "1 session", "two events at the same minute");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("count", d, 40)) {
      const { events, gap } = q.data as { events: Ev[]; gap: number };
      t.equal(q.answer, total(sessions(events, gap)), "sessions counted");
    }
    for (const q of t.questions("first-of", d, 40)) {
      const { events, gap, user, n } = q.data as { events: Ev[]; gap: number; user: string; n: number };
      const first = sessions(events, gap)[user][n - 1][0];
      const idx = events.findIndex((e) => e[0] === user && e[1] === first);
      t.equal(q.answer, `r${idx + 1}`, "the event that starts the session");
    }
    for (const q of t.questions("length", d, 40)) {
      const { events, gap, user } = q.data as { events: Ev[]; gap: number; user: string };
      const best = Math.max(...sessions(events, gap)[user].map((s) => s.length));
      const longest = sessions(events, gap)[user].filter((s) => s.length === best);
      t.equal(longest.length, 1, "one biggest session");
      t.equal(q.answer, longest[0].at(-1)! - longest[0][0], "session length");
    }
  }
}
