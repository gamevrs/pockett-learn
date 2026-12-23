import { resolveFrames, type Lane } from "../../../../learn/widgets/iv/model.ts";
import type { VizTestKit } from "../../testkit.ts";

/** Checked against a plain word count written here: never through the sim's own helpers. */

type Rec = [key: string, value: number];
const parse = (label: string): Rec => {
  const [k, v] = label.split(":");
  return [k, Number(v)];
};
const letterSum = (key: string) => [...key].reduce((n, ch) => n + "abcdefghijklmnopqrstuvwxyz".indexOf(ch) + 1, 0);
const totals = (recs: Rec[]) => {
  const out: Record<string, number> = {};
  for (const [k, v] of recs) out[k] = (out[k] ?? 0) + v;
  return out;
};
const recs = (lanes: Lane[], prefix: string) => lanes.filter((l) => l.id.startsWith(prefix)).map((l) => l.items.map((it) => parse(it.label)));
const distinct = (part: Rec[]) => new Set(part.map(([k]) => k)).size;

export default function test(t: VizTestKit) {
  for (const seed of t.seeds(150)) {
    const rng = t.rng(seed);
    const text = t.sim.input.random(rng);
    const input = text.split(", ").map(parse);
    const reducers = rng.int(2, 4);
    for (const combine of [false, true]) {
      const state = t.init(text);
      const out = t.run(state, "shuffle", { reducers: String(reducers), combine });
      const frames = resolveFrames(out.frames);
      const first = frames[0].lanes!.lanes;
      const last = frames.at(-1)!.lanes!.lanes;
      const W = `${text} (${reducers} reducers, combine ${combine})`;

      const maps = recs(first, "m");
      t.equal(maps.flat(), input, `${W}: the map partitions hold the input in order`);
      t.check(Math.max(...maps.map((m) => m.length)) - Math.min(...maps.map((m) => m.length)) <= 1, `${W}: map partitions are even`);

      const result = recs(last, "p");
      t.equal(result.length, reducers, `${W}: one lane per reducer`);
      t.equal(totals(result.flat()), totals(input), `${W}: the totals are the word count's`);
      t.equal(result.flat().length, distinct(input), `${W}: each key ends up once`);
      result.forEach((part, i) => t.check(part.every(([k]) => letterSum(k) % reducers === i), `${W}: Reduce ${i} only holds keys that hash to it`));
      t.equal(recs(last, "m").flat(), [], `${W}: nothing is left on the map side`);

      const expected = combine ? maps.reduce((n, m) => n + distinct(m), 0) : input.length;
      t.equal(out.result, `${expected} of ${input.length} crossed`, `${W}: records crossed`);

      // the animation tells the truth: blocks that change side are exactly the ones counted, no value is ever lost
      let moved = 0;
      const sideOf = (lanes: Lane[]) => new Map(lanes.flatMap((l) => l.items.map((it) => [it.id, l.id[0]] as const)));
      frames.forEach((f, i) => {
        t.equal(totals(recs(f.lanes!.lanes, "").flat()), totals(input), `${W}: frame ${i + 1} still holds every value`);
        if (i === 0) return;
        const before = sideOf(frames[i - 1].lanes!.lanes);
        for (const [id, side] of sideOf(f.lanes!.lanes)) {
          t.check(before.has(id), `${W}: block ${id} appears from nowhere in frame ${i + 1}`);
          if (before.get(id) !== side) moved++;
        }
      });
      t.equal(moved, expected, `${W}: blocks that moved across`);
      t.equal(frames.at(-1)!.vars?.crossed, expected, `${W}: the counter on screen`);
    }
  }

  // fixed cases: the presets' claims
  const crossed = (text: string, combine: boolean) => t.run(t.init(text), "shuffle", { reducers: "3", combine }).result;
  const preset = (label: string) => t.sim.input.presets.find((p) => p.label === label)!.text;
  t.equal(crossed(preset("Many repeats"), true), "3 of 12 crossed", "many repeats combine well");
  t.equal(crossed(preset("No repeats inside a partition"), true), "9 of 9 crossed", "combining can save nothing");
  t.equal(crossed(preset("One record"), false), "1 of 1 crossed", "one record");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("target", d, 40)) {
      const { key, reducers } = q.data as { key: string; reducers: number };
      t.equal(q.answer, `p${letterSum(key) % reducers}`, `target of ${key} with ${reducers} reducers`);
    }
    for (const q of t.questions("crossing", d, 40)) {
      const { parts, combine } = q.data as { parts: string[][]; combine: boolean };
      t.equal(q.answer, parts.reduce((n, p) => n + (combine ? distinct(p.map(parse)) : p.length), 0), "records crossed");
    }
    for (const q of t.questions("fullest", d, 40)) {
      const { parts, reducers } = q.data as { parts: string[][]; reducers: number };
      const counts = new Array(reducers).fill(0);
      for (const [k] of parts.flat().map(parse)) counts[letterSum(k) % reducers]++;
      const at = Number(String(q.answer).slice(1));
      t.check(counts.every((c, i) => i === at || c < counts[at]), `fullest partition of ${counts} is ${at}`);
    }
  }
}
