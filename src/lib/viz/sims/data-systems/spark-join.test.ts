import { resolveFrames, type Lane } from "../../../../learn/widgets/iv/model.ts";
import type { VizTestKit } from "../../testkit.ts";

/** Checked against a nested-loop join over a price list typed in again here. */

const PRICE: Record<string, number> = { tea: 3, jam: 5, nut: 4, soy: 2, fig: 6, bun: 1 };
const ORDER = ["tea", "jam", "nut", "soy", "fig", "bun"];
const letterSum = (key: string) => [...key].reduce((n, ch) => n + "abcdefghijklmnopqrstuvwxyz".indexOf(ch) + 1, 0);
const labels = (lanes: Lane[], prefix: string) => lanes.filter((l) => l.id.startsWith(prefix)).map((l) => l.items.map((it) => it.label));
const isJoined = (label: string) => /^\$\d+ \w+$/.test(label);
const isPrice = (label: string) => /^\w+ \$\d+$/.test(label);

export default function test(t: VizTestKit) {
  for (const seed of t.seeds(140)) {
    const rng = t.rng(seed);
    const text = t.sim.input.random(rng);
    const sales = text.split(", ").map((x) => x.split(":") as [string, string]);
    const executors = rng.int(2, 4);
    const small = rng.int(2, 6);
    const list = ORDER.slice(0, small);
    // nested loop: every sale against every price
    const expected: string[] = [];
    for (const [k, v] of sales) for (const p of list) if (p === k) expected.push(`$${Number(v) * PRICE[p]} ${k}`);
    const W = `${text} (${executors} executors, ${small} prices)`;

    for (const op of ["broadcast", "sort-merge"]) {
      const out = t.run(t.init(text), op, { executors: String(executors), small: String(small) });
      const frames = resolveFrames(out.frames);
      const at = (i: number) => frames[i].lanes!.lanes;
      const lastLanes = at(frames.length - 1);
      const joined = lastLanes.flatMap((l) => l.items.map((it) => it.label)).filter(isJoined);
      t.equal(joined.slice().sort(), expected.slice().sort(), `${W} ${op}: the joined rows`);
      const moved = op === "broadcast" ? small * executors : sales.length + small;
      t.equal(out.result, `${moved} moved, ${expected.length} joined`, `${W} ${op}: result`);

      // sales start in order, spread evenly
      t.equal(labels(at(0), "e").flat(), sales.map(([k, v]) => `${k}:${v}`), `${W} ${op}: sales in order at the start`);

      // follow ids from frame to frame: a sale never appears from nowhere, and only leaves when it has no price
      const place = (lanes: Lane[]) => new Map(lanes.flatMap((l) => l.items.map((it) => [it.id, l.id] as const)));
      let hops = 0;
      let copies = 0;
      for (let i = 1; i < frames.length; i++) {
        const before = place(at(i - 1));
        const now = place(at(i));
        for (const l of at(i)) for (const it of l.items) {
          if (!before.has(it.id)) {
            t.check(op === "broadcast" && it.from !== undefined && before.has(it.from), `${W} ${op}: block ${it.id} appears from nowhere in frame ${i + 1}`);
            copies++;
          } else if (op === "sort-merge" && /^[es]/.test(before.get(it.id)!) && now.get(it.id)!.startsWith("j")) hops++;
          else if (op === "broadcast") t.equal(now.get(it.id), before.get(it.id), `${W} broadcast: ${it.id} stays where it is`);
        }
        for (const id of before.keys()) if (!now.has(id)) t.check(/^r\d+$/.test(id) && !list.includes(sales[Number(id.slice(1)) - 1][0]), `${W} ${op}: ${id} vanished although it has a price`);
      }
      t.equal(op === "broadcast" ? copies : hops, moved, `${W} ${op}: blocks that really moved`);

      if (op === "sort-merge") {
        const full = frames.filter((f) => f.lanes!.lanes.some((l) => l.id === "left0"))[0].lanes!.lanes;
        for (let j = 0; j < executors; j++) {
          const side = (id: string) => full.find((l) => l.id === `${id}${j}`)!.items.map((it) => it.label.split(/[: ]/)[0]);
          t.check([...side("left"), ...side("right")].every((k) => letterSum(k) % executors === j), `${W}: Join ${j} only gets keys that hash to it`);
          t.equal(side("left"), side("left").slice().sort(), `${W}: Join ${j} sales are sorted`);
          t.equal(side("right"), side("right").slice().sort(), `${W}: Join ${j} prices are sorted`);
        }
      } else {
        t.check(labels(lastLanes, "c").every((c) => c.length === small && c.every(isPrice)), `${W}: every executor holds the whole price list`);
      }
    }
  }

  // the claims of the presets and the lesson
  const run = (text: string, op: string, executors: number, small: number) => t.run(t.init(text), op, { executors: String(executors), small: String(small) }).result;
  const preset = (label: string) => t.sim.input.presets.find((p) => p.label === label)!.text;
  t.equal(run(t.sim.input.default, "broadcast", 3, 4), "12 moved, 10 joined", "default, broadcast");
  t.equal(run(t.sim.input.default, "sort-merge", 3, 4), "14 moved, 10 joined", "default, sort-merge");
  t.equal(run(preset("Twelve sales, few products"), "broadcast", 3, 2), "6 moved, 12 joined", "small list: broadcast wins");
  t.equal(run(preset("Twelve sales, few products"), "sort-merge", 3, 2), "14 moved, 12 joined", "small list: sort-merge");
  t.equal(run(preset("Only three sales"), "broadcast", 4, 6), "24 moved, 3 joined", "the big table is tiny: broadcast loses");
  t.equal(run(preset("Only three sales"), "sort-merge", 4, 6), "9 moved, 3 joined", "the big table is tiny: sort-merge");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("moved", d, 40)) {
      const { how, executors, small, big } = q.data as { how: string; executors: number; small: number; big: number };
      let n = 0;
      if (how === "broadcast") for (let e = 0; e < executors; e++) n += small;
      else n = big + small;
      t.equal(q.answer, n, `rows moved by ${how}`);
      const lanes = q.frame!.lanes!.lanes!;
      t.equal(lanes.filter((l) => l.id !== "small").reduce((k, l) => k + l.items.length, 0), big, "the picture shows every sale");
      t.equal(lanes.find((l) => l.id === "small")!.items.length, small, "the picture shows every price");
    }
    for (const q of t.questions("meet", d, 40)) {
      const { key, executors } = q.data as { key: string; executors: number };
      t.equal(q.answer, `j${letterSum(key) % executors}`, `${key} meets in`);
    }
    for (const q of t.questions("cheaper", d, 40)) {
      const { big, small, executors } = q.data as { big: number; small: number; executors: number };
      t.check(small * executors !== big + small, "no ties");
      t.equal(q.answer, small * executors < big + small ? 0 : 1, `${big} with ${small} on ${executors}`);
    }
  }
}
