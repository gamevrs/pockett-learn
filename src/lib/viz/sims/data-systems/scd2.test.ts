import { resolveFrames } from "../../../../learn/widgets/iv/model.ts";
import type { VizTestKit } from "../../testkit.ts";

/** Checked against three plain implementations of slowly changing dimensions written here, not the sim's helpers. */

type Ch = [member: string, city: string, day: number];
const parse = (text: string): Ch[] => text.split(", ").map((s) => { const m = /^(\w+):(\w+)@(\d+)$/.exec(s)!; return [m[1], m[2], Number(m[3])] as Ch; });

function type1(cs: Ch[]) {
  const o = new Map<string, string>();
  for (const [m, c] of cs) o.set(m, c);
  return [...o].map(([m, c]) => [m, c]);
}
function type2(cs: Ch[]) {
  const rows: [number, string, string, number, number | null][] = [];
  for (const [m, c, d] of cs) {
    for (const r of rows) if (r[1] === m && r[4] === null) r[4] = d;
    rows.push([rows.length + 1, m, c, d, null]);
  }
  return rows;
}
function type3(cs: Ch[]) {
  const o = new Map<string, [string, string | null, number]>();
  for (const [m, c, d] of cs) o.set(m, [c, o.get(m)?.[0] ?? null, d]);
  return [...o].map(([m, [c, p, d]]) => [m, c, p, d]);
}
const truth = (cs: Ch[], member: string, day: number) => cs.filter(([m, , d]) => m === member && d <= day).at(-1)?.[1] ?? null;

export default function test(t: VizTestKit) {
  for (const seed of t.seeds(150)) {
    const text = t.sim.input.random(t.rng(seed));
    const cs = parse(text);
    const out = t.run(t.init(text), "apply");
    const frames = resolveFrames(out.frames);
    const last = frames.at(-1)!.tables!.tables;
    const rows = (id: string) => last.find((x) => x.id === id)!.rows.map((r) => r.cells);
    t.equal(rows("t1"), type1(cs), `${text}: type 1 rows`);
    t.equal(rows("t2"), type2(cs), `${text}: type 2 rows`);
    t.equal(rows("t3"), type3(cs), `${text}: type 3 rows`);
    t.equal(out.result, `${rows("t1").length} / ${rows("t2").length} / ${rows("t3").length} rows`, `${text}: result`);

    // type 2 has no gaps or overlaps for a member, and exactly one open row each
    for (const m of new Set(cs.map((c) => c[0]))) {
      const mine = type2(cs).filter((r) => r[1] === m);
      t.check(mine.every((r, i) => i === mine.length - 1 ? r[4] === null : r[4] === mine[i + 1][3]), `${text}: ${m} has no gap`);
    }

    // frames only ever add rows to type 2, never lose one
    let prev = 0;
    for (const f of frames) {
      const n = f.tables!.tables.find((x) => x.id === "t2")!.rows.length;
      t.check(n >= prev && n - prev <= 1, `${text}: type 2 grows by at most one row per frame`);
      prev = n;
    }

    // as-of: every day of every member
    for (const m of new Set(cs.map((c) => c[0]))) {
      const first = cs.find((c) => c[0] === m)![2];
      for (const day of [first, first + 1, cs.at(-1)![2], cs.at(-1)![2] + 4]) {
        const r = t.run(t.init(text), "as-of", { member: m, day });
        const real = truth(cs, m, day);
        t.check(String(r.result).startsWith(`${real}:`), `${text}: as-of ${m} day ${day} says ${r.result}, expected ${real}`);
        const t3 = type3(cs).find((x) => x[0] === m)!;
        const a3 = day >= (t3[3] as number) ? t3[1] : t3[2];
        const a1 = type1(cs).find((x) => x[0] === m)![1];
        const right = [a1 === real && "type 1", "type 2", a3 === real && "type 3"].filter(Boolean).join(", ");
        t.equal(String(r.result), `${real}: ${right} right`, `${text}: who is right for ${m} on day ${day}`);
      }
    }
  }

  // a day before the member exists is refused
  const refused = t.run(t.init("ana:Lisbon@5, bo:Oslo@8"), "as-of", { member: "bo", day: 2 }, true);
  t.check(refused.error !== undefined, "a day before the member appeared is refused");

  // days: two members may change on one day, one member may not, and time never runs backwards
  t.equal(t.run(t.init("ana:Lisbon@1, bo:Oslo@1, ana:Porto@9, bo:Rome@9"), "apply").result, "2 / 4 / 2 rows", "two members on the same days");
  t.check(!t.sim.input.parse("ana:Lisbon@1, ana:Porto@9, ana:Oslo@9").ok, "two changes of one member on one day are refused");
  t.check(!t.sim.input.parse("ana:Lisbon@9, bo:Oslo@3").ok, "changes out of time order are refused");
  // the day a row closes belongs to the next row
  const edge = (day: number) => t.run(t.init("ana:Lisbon@1, ana:Porto@9, ana:Oslo@20"), "as-of", { member: "ana", day }).result;
  t.equal([edge(8), edge(9), edge(19), edge(20)], ["Lisbon: type 2 right", "Porto: type 2, type 3 right", "Porto: type 2, type 3 right", "Oslo: type 1, type 2, type 3 right"], "boundaries of the as-of lookup");

  // presets
  const nobody = t.run(t.init("ana:Lisbon@1, bo:Oslo@4, cy:Rome@8"), "apply");
  t.equal(nobody.result, "3 / 3 / 3 rows", "nobody moves: all three keep 3 rows");
  const three = t.run(t.init("ana:Lisbon@2, ana:Porto@9, ana:Oslo@20, ana:Rome@41"), "apply");
  t.equal(three.result, "1 / 4 / 1 rows", "one member, four versions");
  const old = t.run(t.init("ana:Lisbon@2, ana:Porto@9, ana:Oslo@20, ana:Rome@41"), "as-of", { member: "ana", day: 5 });
  t.equal(old.result, "Lisbon: type 2 right", "type 3 only remembers one move back, and type 1 none");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("rows", d, 40)) {
      const { ask, member, changes } = q.data as { ask: number; member: string; changes: { member: string; city: string; day: number }[] };
      const cs = changes.map((c): Ch => [c.member, c.city, c.day]);
      const members = new Set(cs.map((c) => c[0])).size;
      t.equal(q.answer, ask === 0 ? type2(cs).length : ask === 1 ? type2(cs).filter((r) => r[1] === member).length : type1(cs).length + type2(cs).length + type3(cs).length, "rows asked");
      t.check(members >= 1, "members");
    }
    for (const q of t.questions("as-of", d, 40)) {
      const { kind, member, day, changes } = q.data as { kind: number; member: string; day: number; changes: { member: string; city: string; day: number }[] };
      const cs = changes.map((c): Ch => [c.member, c.city, c.day]);
      const t3 = type3(cs).find((x) => x[0] === member)!;
      const expected = kind === 1 ? type1(cs).find((x) => x[0] === member)![1] : kind === 2 ? type2(cs).find((r) => r[1] === member && r[3] <= day && (r[4] === null || day < r[4]))![2] : day >= (t3[3] as number) ? t3[1] : t3[2];
      t.equal(q.answer, [expected], `as-of kind ${kind}`);
    }
    for (const q of t.questions("row", d, 40)) {
      const { member, day, changes } = q.data as { member: string; day: number; changes: { member: string; city: string; day: number }[] };
      const cs = changes.map((c): Ch => [c.member, c.city, c.day]);
      const row = type2(cs).find((r) => r[1] === member && r[3] <= day && (r[4] === null || day < r[4]))!;
      t.equal(q.answer, `b-${row[0]}`, "the row to tap");
    }
  }
}
