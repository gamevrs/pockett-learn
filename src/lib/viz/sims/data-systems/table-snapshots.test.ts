import { resolveFrames, type Lane } from "../../../../learn/widgets/iv/model.ts";
import type { VizTestKit } from "../../testkit.ts";

/**
 * Checked against a plain model of the table written here: the row count each snapshot must keep for ever, and file
 * bookkeeping rebuilt from the sim's public snapshot with sets. Nothing comes from the sim's own helpers.
 */

interface Shape {
  files: string[];
  snapshots: Record<string, string[]>;
}
const filesOf = (s: Shape) => new Map(s.files.map((f) => [f.split(":")[0], Number(f.split(":")[1])]));
const sum = (files: string[], rows: Map<string, number>) => files.reduce((n, f) => n + (rows.get(f) ?? NaN), 0);
const orphans = (s: Shape) => [...filesOf(s).keys()].filter((f) => !Object.values(s.snapshots).some((l) => l.includes(f)));

/** What the picture claims: storage, the lists, and which one is current. */
function drawn(lanes: Lane[], badges: Record<string, string> | undefined) {
  const storage = lanes.find((l) => l.id === "storage")!;
  return {
    files: storage.items.map((it) => it.label),
    snapshots: Object.fromEntries(lanes.filter((l) => l !== storage).map((l) => [l.label, l.items.map((it) => it.label)])),
    current: Object.entries(badges ?? {}).filter(([, v]) => v === "current").map(([k]) => k),
  };
}

export default function test(t: VizTestKit) {
  const shape = (state: unknown) => t.sim.snapshot!(state) as Shape;

  for (const seed of t.seeds(150)) {
    const rng = t.rng(seed);
    const text = t.sim.input.random(rng);
    let state = t.init(text);
    let model = text.split(", ").reduce((n, x) => n + Number(x), 0);
    /** Rows every snapshot had when it was made. Time travel must give exactly this for as long as the snapshot lives. */
    const promised = new Map<string, number>([["S1", model]]);
    let order = ["S1"];
    for (let step = 0; step < 14; step++) {
      const before = shape(state);
      const op = rng.pick(["append", "append", "crash", "delete", "delete", "compact", "read", "expire", "orphans"]);
      const now = before.snapshots[order.at(-1)!];
      if ((op === "delete" || op === "compact") && now.length === 0) continue;
      const rows = rng.int(1, 9);
      const file = now.length ? rng.pick(now) : "";
      const asOf = rng.pick(order);
      const keep = rng.int(1, 3);
      const params = op === "append" ? { rows } : op === "crash" ? { rows, crash: true } : op === "delete" ? { file, rows } : op === "compact" ? { target: rng.int(4, 20) } : op === "read" ? { snapshot: asOf } : op === "expire" ? { keep } : {};
      const out = t.run(state, op === "crash" ? "append" : op, params, true);
      const W = `${text} step ${step} ${op} ${JSON.stringify(params)}`;
      if (out.error) {
        t.check(before.files.length >= 11 || order.length >= 6, `${W}: refused only when full (${out.error})`);
        continue;
      }
      const after = shape(out.state);
      const [had, has] = [filesOf(before), filesOf(after)];
      const made = Object.keys(after.snapshots).filter((x) => !(x in before.snapshots));

      if (op === "append") model += rows;
      if (op === "delete") model -= Math.min(rows, had.get(file)!);
      if (made.length) {
        t.equal(made.length, 1, `${W}: one snapshot per change`);
        order.push(made[0]);
        promised.set(made[0], model);
      }
      if (op === "append" || op === "delete") t.equal(made.length, 1, `${W}: it commits`);
      if (op === "crash" || op === "read" || op === "orphans" || op === "expire") t.equal(made.length, 0, `${W}: no new snapshot`);
      if (op === "expire") order = order.slice(-keep);
      t.equal(Object.keys(after.snapshots), order, `${W}: snapshots in order`);

      // every living snapshot still reads as it did when it was made, and files never change
      for (const x of order) t.equal(sum(after.snapshots[x], has), promised.get(x), `${W}: ${x} is unchanged`);
      for (const [f, n] of has) if (had.has(f)) t.equal(n, had.get(f), `${W}: ${f} is never edited`);

      const gone = [...had.keys()].filter((f) => !has.has(f));
      if (op === "expire") {
        const listed = new Set(Object.entries(before.snapshots).flatMap(([, l]) => l));
        const still = new Set(order.flatMap((x) => before.snapshots[x]));
        t.equal(gone.sort(), [...listed].filter((f) => !still.has(f)).sort(), `${W}: deletes just what no kept snapshot lists`);
        t.equal(orphans(after), orphans(before), `${W}: orphans are not touched`);
      } else if (op === "orphans") {
        t.equal(gone.sort(), orphans(before).sort(), `${W}: removes all orphans`);
        t.equal(orphans(after), [], `${W}: none left`);
      } else t.equal(gone, [], `${W}: nothing is deleted from storage`);
      if (op === "crash") t.equal(orphans(after).length, orphans(before).length + 1, `${W}: one more orphan`);
      if (op === "compact" && made.length) {
        const target = params.target as number;
        t.check(after.snapshots[made[0]].length < now.length, `${W}: fewer files`);
        t.check(after.snapshots[made[0]].every((f) => had.has(f) || has.get(f)! <= target), `${W}: new files stay within the target`);
        t.check(now.filter((f) => had.get(f)! >= target).every((f) => after.snapshots[made[0]].includes(f)), `${W}: big files are left alone`);
      }
      if (op === "read") t.equal(out.result, `${asOf}: ${promised.get(asOf)} row${promised.get(asOf) === 1 ? "" : "s"}`, `${W}: time travel`);

      // on every frame there is one current snapshot, it is complete, and the counters are its numbers
      const frames = resolveFrames(out.frames);
      let seenNew = false;
      for (const [i, f] of frames.entries()) {
        const pic = drawn(f.lanes!.lanes, f.lanes!.badges);
        t.equal(pic.current.length, 1, `${W}: frame ${i + 1} has one current snapshot`);
        const files = filesOf(pic);
        const list = pic.snapshots[pic.current[0]];
        t.check(list.every((x) => files.has(x)), `${W}: frame ${i + 1}: readers can open every file`);
        t.equal(f.vars, { "rows readers see": sum(list, files), "files they open": list.length, "rows in storage": [...files.values()].reduce((a, b) => a + b, 0) }, `${W}: frame ${i + 1} counters`);
        t.equal(sum(list, files), promised.get(pic.current[0]), `${W}: frame ${i + 1}: readers see a whole version, never a half-written one`);
        if (made.length && pic.current[0] === made[0]) seenNew = true;
        else if (made.length) t.check(!seenNew, `${W}: the new snapshot stays current`);
      }
      const end = drawn(frames.at(-1)!.lanes!.lanes, frames.at(-1)!.lanes!.badges);
      t.equal({ files: end.files, snapshots: end.snapshots }, after, `${W}: the last frame shows the final state`);
      t.equal(end.current, [order.at(-1)], `${W}: the newest snapshot is current`);
      state = out.state;
    }
  }

  // fixed cases
  const s0 = t.init("2, 1, 3, 2, 1");
  const c = t.run(s0, "compact", { target: 10 });
  t.equal(shape(c.state), { files: ["f1:2", "f2:1", "f3:3", "f4:2", "f5:1", "f6:9"], snapshots: { S1: ["f1", "f2", "f3", "f4", "f5"], S2: ["f6"] } }, "five small files become one, and the old ones stay");
  t.equal(shape(t.run(c.state, "expire", { keep: 1 }).state), { files: ["f6:9"], snapshots: { S2: ["f6"] } }, "expiring frees the small ones");
  t.equal(shape(t.run(t.init("6"), "delete", { file: "f1", rows: 9 }).state), { files: ["f1:6"], snapshots: { S1: ["f1"], S2: [] } }, "deleting every row only leaves the file out");
  t.equal(t.run(t.init("9, 9, 8"), "compact", { target: 10 }).result, "nothing to do", "full files do not compact");
  const empty = t.run(t.run(t.init("6"), "delete", { file: "f1", rows: 9 }).state, "expire", { keep: 1 }).state;
  t.check(t.sim.view(empty).note.includes("0 files"), "an empty table can be drawn");

  type Data = { files: Record<string, number>; snapshots: { id: string; files: string[] }[] };
  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("rows-at", d, 40)) {
      const { files, snapshots, ask } = q.data as unknown as Data & { ask: string };
      let n = 0;
      for (const f of snapshots.find((x) => x.id === ask)!.files) n += files[f];
      t.equal(q.answer, n, `rows at ${ask}`);
      if (d === 1) t.equal(ask, snapshots.at(-1)!.id, "a normal query reads the current snapshot");
    }
    const freed = ({ files, snapshots }: Data, keep: number) => Object.keys(files).filter((f) => snapshots.some((x) => x.files.includes(f)) && !snapshots.slice(-keep).some((x) => x.files.includes(f)));
    for (const q of t.questions("expire-count", d, 40)) t.equal(q.answer, freed(q.data as unknown as Data, q.data!.keep as number).length, "files freed");
    for (const q of t.questions("which-file", d, 40)) {
      const data = q.data as unknown as Data & { crash: boolean };
      const right = data.crash ? Object.keys(data.files).filter((f) => !data.snapshots.some((x) => x.files.includes(f))) : freed(data, 1);
      t.equal([q.answer], right, "the one file");
    }
  }
}
