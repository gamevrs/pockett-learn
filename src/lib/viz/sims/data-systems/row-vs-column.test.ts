import { resolveFrames } from "../../../../learn/widgets/iv/model.ts";
import type { VizTestKit } from "../../testkit.ts";

/**
 * Checked against a byte-by-byte model written here: both files are built as arrays with one entry per byte, each saying
 * which value it belongs to. Nothing comes from the sim's own helpers.
 */

/** The sim draws three rows. */
const ROWS = 3;

interface Col {
  name: string;
  bytes: number;
}
/** One string per byte of the file, e.g. "city3". */
function rowFile(cols: Col[], rows: number): string[] {
  const out: string[] = [];
  for (let r = 1; r <= rows; r++) for (const c of cols) for (let b = 0; b < c.bytes; b++) out.push(`${c.name}${r}`);
  return out;
}
function columnFile(cols: Col[], rows: number): string[] {
  const out: string[] = [];
  for (const c of cols) for (let r = 1; r <= rows; r++) for (let b = 0; b < c.bytes; b++) out.push(`${c.name}${r}`);
  return out;
}
const columnOf = (cell: string) => cell.replace(/\d+$/, "");
/** Unbroken stretches of the file that hold the wanted bytes. */
function runs(file: string[], want: (cell: string) => boolean): number {
  let n = 0;
  file.forEach((cell, i) => {
    if (want(cell) && !(i > 0 && want(file[i - 1]))) n++;
  });
  return n;
}
const colsOf = (text: string): Col[] =>
  text.split(",").map((t) => {
    const [name, n] = t.trim().split(":");
    return { name, bytes: Number(n) };
  });

export default function test(t: VizTestKit) {
  for (const seed of t.seeds(150)) {
    const rng = t.rng(seed);
    const text = t.sim.input.random(rng);
    const cols = colsOf(text);
    const state = t.init(text);
    const byRow = rowFile(cols, ROWS);
    const byCol = columnFile(cols, ROWS);
    const column = rng.pick(["*", ...cols.map((c) => c.name)]);
    const filter = rng.pick(["-", ...cols.map((c) => c.name)]);
    const need = (name: string) => column === "*" || name === column || name === filter;
    const out = t.run(state, "scan", { column, filter });
    const frames = resolveFrames(out.frames);
    const W = `${text} SELECT ${column} WHERE ${filter}`;

    // the picture is the file: reading the lanes from top to bottom gives the bytes in order
    const lanes = frames[0].lanes!.lanes;
    const drawn = (group: string) => lanes.filter((l) => l.group === group).flatMap((l) => l.items.map((it) => it.label));
    const cells = (file: string[]) => file.filter((c, i) => c !== file[i - 1]);
    t.equal(drawn("Row file"), cells(byRow), `${W}: row file order`);
    t.equal(drawn("Column file"), cells(byCol), `${W}: column file order`);

    const colRead = byCol.filter((c) => need(columnOf(c))).length;
    t.equal(out.result, `row file ${byRow.length} B, column file ${colRead} B`, `${W}: bytes`);
    const last = frames.at(-1)!;
    t.equal(last.vars, { "row file read": `${byRow.length} B`, "column file read": `${colRead} B` }, `${W}: the counters end right`);

    // on every frame the counters equal the bytes of the marked blocks
    const width = new Map(cols.map((c) => [c.name, c.bytes]));
    const label = new Map(lanes.flatMap((l) => l.items.map((it) => [it.id, { cell: it.label, group: l.group }] as const)));
    for (const [i, f] of frames.entries()) {
      const read = { "Row file": 0, "Column file": 0 } as Record<string, number>;
      for (const id of [...(f.lanes!.roles?.found ?? []), ...(f.lanes!.roles?.removed ?? [])]) {
        const { cell, group } = label.get(id)!;
        read[group!] += width.get(columnOf(cell))!;
      }
      t.equal(f.vars, { "row file read": `${read["Row file"]} B`, "column file read": `${read["Column file"]} B` }, `${W}: frame ${i + 1} counters match its marks`);
      t.check((f.lanes!.roles?.found ?? []).every((id) => need(columnOf(label.get(id)!.cell))), `${W}: found marks only needed values`);
      t.check((f.lanes!.roles?.removed ?? []).every((id) => !need(columnOf(label.get(id)!.cell))), `${W}: thrown away marks only unneeded values`);
    }
    t.equal((last.lanes!.done ?? []).map((id) => label.get(id)!.cell).sort(), cells(byCol).filter((c) => !need(columnOf(c))).sort(), `${W}: greyed values are the unread ones`);

    const row = rng.int(1, ROWS);
    const look = t.run(state, "lookup", { row });
    const want = (cell: string) => cell.endsWith(String(row));
    t.equal(look.result, `${runs(byRow, want)} piece against ${runs(byCol, want)}`, `${text} row ${row}: pieces`);
    const end = resolveFrames(look.frames).at(-1)!;
    t.equal((end.lanes!.roles?.found ?? []).length, cols.length * 2, `${text}: each value found once in each file`);
    t.check((end.lanes!.roles?.found ?? []).every((id) => want(label.get(id)!.cell)), `${text}: only row ${row} is read`);
  }

  // fixed cases
  t.equal(t.run(t.init("id:4, city:12, fare:8"), "scan", {}).result, "row file 72 B, column file 24 B", "the default: fare only");
  t.equal(t.run(t.init("id:4, fare:8, note:60"), "scan", {}).result, "row file 216 B, column file 180 B", "a wide column saves little");
  t.equal(t.run(t.init("id:4, km:4"), "scan", { column: "*" }).result, "row file 24 B, column file 24 B", "every column: no gain");
  t.equal(t.run(t.init("id:4, km:4"), "scan", { column: "km", filter: "km" }).result, "row file 24 B, column file 12 B", "a filter on the same column is read once");
  t.check(!t.sim.input.parse("id:4, ID:8").ok, "two columns with one name are refused");
  t.check(!t.sim.input.parse("id:4").ok, "one column is refused");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("bytes", d, 40)) {
      const { cols, needed, layout, rows } = q.data as { cols: Col[]; needed: string[]; layout: string; rows: number };
      t.equal(q.answer, layout === "row" ? rowFile(cols, rows).length : columnFile(cols, rows).filter((c) => needed.includes(columnOf(c))).length, `bytes (${layout})`);
      t.check(new Set(cols.map((c) => c.name)).size === cols.length, "column names differ");
    }
    for (const q of t.questions("pieces", d, 40)) {
      const { cols, job, needed } = q.data as { cols: Col[]; job: string; needed: string[] };
      const [a, b] = [rowFile(cols, ROWS), columnFile(cols, ROWS)];
      const cost = job === "row" ? [runs(a, (c) => c.endsWith("2")), runs(b, (c) => c.endsWith("2"))] : [a.length, b.filter((c) => needed.includes(columnOf(c))).length];
      t.equal(q.answer, cost[0] < cost[1] ? 0 : cost[1] < cost[0] ? 1 : 2, `which file for ${job}: ${cost}`);
    }
    for (const q of t.questions("offset", d, 40)) {
      const { cols, layout, column, row } = q.data as { cols: Col[]; layout: string; column: string; row: number };
      t.equal(q.answer, (layout === "row" ? rowFile(cols, ROWS) : columnFile(cols, ROWS)).indexOf(`${column}${row}`), `offset of ${column}${row} (${layout})`);
    }
  }
}
