import { tagsFor, type Lane, type TraceLanes } from "../../../../learn/widgets/iv/model.ts";
import { recordsInput } from "../../input.ts";
import { defineSim, type Rng, type VizFrame, type VizInput, type VizQuestion, type VizRecord } from "../../types.ts";

/**
 * One small table stored twice: row by row, and column by column. The same query runs on both, and every byte that has
 * to be read is counted. Nothing is compressed and every value of a column has the same width, so the sums can be checked.
 */

/** Rows drawn: three keep every line of blocks unbroken on a phone. Totals simply grow with the rows of a real table. */
const ROWS = 3;
const TABLE = "trips";
const ALL = "*";
const NONE = "-";

interface Column {
  name: string;
  bytes: number;
}
export interface LayoutState {
  cols: Column[];
}

// ── the layouts, without frames ──

const rowNumbers = Array.from({ length: ROWS }, (_, i) => i + 1);
const rowBytes = (cols: Column[]) => cols.reduce((n, c) => n + c.bytes, 0);
const bytes = (n: number) => `${n} B`;
const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** Groups of neighbouring columns: one group is one unbroken stretch of the column file. */
function stretches(cols: Column[], needed: Set<string>): Column[][] {
  const out: Column[][] = [];
  cols.forEach((c, i) => {
    if (!needed.has(c.name)) return;
    if (i > 0 && needed.has(cols[i - 1].name)) out[out.length - 1].push(c);
    else out.push([c]);
  });
  return out;
}

// ── frames ──

const ROW_FILE = "Row file";
const COL_FILE = "Column file";
const inRow = (r: number, c: Column) => `row${r}-${c.name}`;
const inCol = (r: number, c: Column) => `col-${c.name}-${r}`;

function picture(cols: Column[], files: ("row" | "col")[] = ["row", "col"]): TraceLanes {
  const tags = tagsFor(cols.map((c) => c.name));
  const rows: Lane[] = rowNumbers.map((r) => ({
    id: `row${r}`,
    label: `Row ${r}`,
    sub: bytes(rowBytes(cols)),
    group: ROW_FILE,
    items: cols.map((c) => ({ id: inRow(r, c), label: `${c.name}${r}`, tag: tags[c.name] })),
  }));
  const chunks: Lane[] = cols.map((c) => ({
    id: `col-${c.name}`,
    label: c.name,
    sub: `${c.bytes} B each`,
    group: COL_FILE,
    items: rowNumbers.map((r) => ({ id: inCol(r, c), label: `${c.name}${r}`, tag: tags[c.name] })),
  }));
  const both = files.length === 2;
  return { lanes: [...(files.includes("row") ? rows : []), ...(files.includes("col") ? chunks : [])], groups: both ? [ROW_FILE, COL_FILE] : [files[0] === "row" ? ROW_FILE : COL_FILE], columns: both };
}

function view(s: LayoutState): VizFrame {
  const total = rowBytes(s.cols) * ROWS;
  return {
    lanes: picture(s.cols),
    note: `The same ${ROWS} rows, stored twice. Both files hold ${bytes(total)}. Only the order of the values differs.`,
  };
}

interface Marks {
  found: string[];
  removed: string[];
  done: string[];
}

function runScan(s: LayoutState, column: string, filter: string) {
  const { cols } = s;
  const needed = new Set(column === ALL ? cols.map((c) => c.name) : [column]);
  if (filter !== NONE) needed.add(filter);
  const wanted = cols.filter((c) => needed.has(c.name));
  const total = rowBytes(cols) * ROWS;
  const useful = rowBytes(wanted) * ROWS;
  const query = `SELECT ${column === ALL ? "*" : column} FROM ${TABLE}${filter === NONE ? "" : ` WHERE ${filter} = …`}`;
  const lanes = picture(cols);
  const frames: VizFrame[] = [];
  const m: Marks = { found: [], removed: [], done: [] };
  let fromRow = 0;
  let fromCol = 0;
  const show = (note: string, line?: number, active: string[] = []) =>
    frames.push({
      lanes: { ...lanes, active, done: m.done.slice(), roles: { found: m.found.slice(), removed: m.removed.slice() } },
      vars: { "row file read": bytes(fromRow), "column file read": bytes(fromCol) },
      note,
      ...(line ? { line } : {}),
    });

  show(`\`${query}\` needs ${wanted.length === cols.length ? "every column" : `only ${list(wanted.map((c) => `**${c.name}**`))}`}. Count what each file has to read.`, 1);
  for (const r of rowNumbers) {
    fromRow += rowBytes(cols);
    for (const c of cols) (needed.has(c.name) ? m.found : m.removed).push(inRow(r, c));
    const waste = rowBytes(cols) - rowBytes(wanted);
    show(waste ? `Row ${r} comes in whole: ${bytes(rowBytes(cols))} read, and ${bytes(waste)} of them thrown away.` : `Row ${r} comes in whole: ${bytes(rowBytes(cols))} read, all of them needed.`, 3, [`row${r}`]);
  }
  for (const c of cols) {
    if (needed.has(c.name)) {
      fromCol += c.bytes * ROWS;
      m.found.push(...rowNumbers.map((r) => inCol(r, c)));
      show(`All the **${c.name}** values sit together: ${ROWS} × ${c.bytes} = ${bytes(c.bytes * ROWS)}, and none are wasted.`, 5, [`col-${c.name}`]);
    } else m.done.push(...rowNumbers.map((r) => inCol(r, c)));
  }
  const skipped = cols.filter((c) => !needed.has(c.name));
  const result = `row file ${bytes(total)}, column file ${bytes(useful)}`;
  show(
    skipped.length
      ? `Row file ${bytes(total)}, column file ${bytes(useful)}: it never touched ${list(skipped.map((c) => `**${c.name}**`))}. With a million rows: ${rowBytes(cols)} MB against ${rowBytes(wanted)} MB.`
      : `Both files read all ${bytes(total)}. A query that needs every column gains nothing from the column layout.`,
  );
  return { frames, result };
}

function runLookup(s: LayoutState, row: number) {
  const { cols } = s;
  const lanes = picture(cols);
  const frames: VizFrame[] = [];
  const found: string[] = [];
  let rowPieces = 0;
  let colPieces = 0;
  const show = (note: string, line?: number, active: string[] = []) =>
    frames.push({ lanes: { ...lanes, active, roles: { found: found.slice() } }, vars: { "row file pieces": rowPieces, "column file pieces": colPieces }, note, ...(line ? { line } : {}) });
  show(`Fetch all of row ${row}, for one customer's receipt. How many separate places does each file have to visit?`, 1);
  rowPieces = 1;
  found.push(...cols.map((c) => inRow(row, c)));
  show(`Row file: the whole row is one stretch of ${bytes(rowBytes(cols))}. One jump, one read.`, 2, [`row${row}`]);
  for (const c of cols) {
    colPieces++;
    found.push(inCol(row, c));
    show(`Column file: jump into the **${c.name}** part for one value of ${bytes(c.bytes)}. That is piece ${colPieces}.`, 4, [`col-${c.name}`]);
  }
  show(`1 piece against ${colPieces}, one per column. Fetching or changing single rows is what row files are good at.`);
  return { frames, result: `1 piece against ${colPieces}` };
}

// ── practice ──

const NAMES = ["id", "city", "km", "fare", "user", "bike", "day"];
const WIDTHS = [1, 2, 4, 8, 10, 12, 16, 20];
const randomCols = (rng: Rng, n: number): Column[] => rng.shuffle(NAMES).slice(0, n).map((name) => ({ name, bytes: rng.pick(WIDTHS) }));
const schema = (cols: Column[]) => list(cols.map((c) => `\`${c.name}\` (${c.bytes} B)`));

// ── input: a list of columns ──

const records = recordsInput({ label: "Columns (name:bytes per value)", minLen: 2, maxLen: 5, min: 1, max: 60, maxKeys: 5, maxKeyLen: 4, default: "id:4, city:12, fare:8" });
const input: VizInput<VizRecord[]> = {
  ...records,
  help: "2 to 5 columns as name:bytes, separated by commas. Names up to 4 characters, 1 to 60 bytes per value.",
  placeholder: "id:4, city:12, km:4",
  presets: [
    { label: "Bike trips", text: "id:4, city:12, fare:8" },
    { label: "One very wide column", text: "id:4, fare:8, note:60" },
    { label: "Five slim columns", text: "id:4, day:4, bike:4, km:4, fare:4" },
    { label: "Only two columns", text: "id:4, km:4" },
  ],
  random: (rng) => randomCols(rng, rng.int(3, 5)).map((c) => `${c.name}:${c.bytes}`).join(", "),
  parse(text) {
    const out = records.parse(text);
    if (!out.ok) return { ok: false, error: out.error.replaceAll("records", "columns").replaceAll("a record", "a column").replaceAll("ana:5", "city:12") };
    const seen = new Set<string>();
    for (const r of out.value) {
      const name = r.key.toLowerCase();
      if (seen.has(name)) return { ok: false, error: `A table cannot have two columns called “${r.key}”.` };
      seen.add(name);
    }
    return out;
  },
};

export default defineSim<LayoutState, VizRecord[]>({
  slug: "row-vs-column",
  title: "Row files and column files",
  category: "data-systems",
  summary: "Run the same query on a row layout and a column layout, and count the bytes each has to read.",
  intro:
    "One small table of bike trips is stored twice. The **row file** writes trip 1 in full, then trip 2, and so on. The **column file** writes every `id`, then every `city`, and so on. A block is one value: `city3` is the city of row 3.\n\nRun **Read a column** for a typical report and compare the bytes. Values in red were read and then thrown away. Grey values were never read. Then run **Fetch one row** to see the other side of the trade.\n\nThe sizes are simplified: every value of a column takes the same space and nothing is compressed. A row file could in theory jump over the values it does not need, but storage is read in blocks of thousands of bytes, so those values come along anyway.",
  kind: "algorithm",
  keywords: ["parquet", "columnar", "column store", "row store", "olap", "oltp", "orc", "csv", "avro", "projection", "scan"],
  complexity: [
    { label: "Read k of c columns, row file", value: "all bytes", note: "Every row comes in whole, whatever the query needs." },
    { label: "Read k of c columns, column file", value: "only those k columns", note: "The width of the needed columns, times the rows." },
    { label: "Fetch one row", value: "1 piece or c pieces", note: "Row file: one stretch. Column file: one visit per column." },
  ],
  input,
  init: (cols) => ({ cols: cols.map((c) => ({ name: c.key, bytes: c.value })) }),
  view,
  ops: [
    {
      id: "scan",
      label: "Read a column",
      params: [
        { id: "column", label: "SELECT", kind: "choice", options: (s) => [...s.cols.map((c) => ({ value: c.name, label: c.name })), { value: ALL, label: "all columns" }], default: (s) => s.cols[s.cols.length - 1].name },
        { id: "filter", label: "WHERE", kind: "choice", options: (s) => [{ value: NONE, label: "no filter" }, ...s.cols.map((c) => ({ value: c.name, label: c.name }))], default: NONE },
      ],
      run(s, p) {
        return { state: s, ...runScan(s, p.column as string, p.filter as string) };
      },
    },
    {
      id: "lookup",
      label: "Fetch one row",
      params: [{ id: "row", label: "Row", kind: "number", min: 1, max: ROWS, default: 2 }],
      run(s, p) {
        return { state: s, ...runLookup(s, p.row as number) };
      },
    },
  ],
  code: {
    scan: ["needed = columns the query names", "row file: for each row:", "  read the whole row, keep only needed", "column file: for each needed column:", "  read that column from end to end"],
    lookup: ["r = the row we want", "row file: jump to row r, read it in one go", "column file: for each column:", "  jump to value r of that column, read it"],
  },
  practice: [
    {
      id: "bytes",
      label: "How many bytes are read",
      generate(rng, d): VizQuestion {
        const cols = randomCols(rng, d === 1 ? 3 : d === 2 ? 4 : 5);
        const needed = rng.shuffle(cols).slice(0, d === 1 ? 1 : 2);
        const layout = d === 1 ? "column" : rng.pick(["row", "column"]);
        const rows = d === 1 ? 10 : d === 2 ? 100 : 1000;
        const width = rowBytes(layout === "row" ? cols : needed);
        const query = `SELECT ${needed[0].name} FROM ${TABLE}${needed[1] ? ` WHERE ${needed[1].name} = 7` : ""}`;
        return {
          kind: "number",
          prompt: `A table of ${rows} rows has the columns ${schema(cols)}. Nothing is compressed. How many bytes does \`${query}\` read from a **${layout} file**?`,
          answer: width * rows,
          explanation:
            layout === "row"
              ? `Every row comes in whole: ${cols.map((c) => c.bytes).join(" + ")} = ${width} B per row, times ${rows} rows = ${width * rows} B. Which columns the query names makes no difference.`
              : `Only ${list(needed.map((c) => `\`${c.name}\``))} ${needed.length === 1 ? "is" : "are"} read${needed[1] ? ", because the filter needs its column too" : ""}: ${needed.length > 1 ? `${needed.map((c) => c.bytes).join(" + ")} = ` : ""}${width} B per row, times ${rows} rows = ${width * rows} B.`,
          data: { cols, needed: needed.map((c) => c.name), layout, rows },
        };
      },
    },
    {
      id: "pieces",
      label: "Which file fits the job",
      generate(rng, d): VizQuestion {
        const cols = randomCols(rng, d + 2);
        const job = rng.pick(["scan", "scan", "row", "row", "all"] as const);
        const metric = job === "row" ? "separate pieces" : "bytes";
        const needed = job === "scan" ? new Set(rng.shuffle(cols).slice(0, d === 3 ? 2 : 1).map((c) => c.name)) : new Set(cols.map((c) => c.name));
        const wanted = cols.filter((c) => needed.has(c.name));
        const what = job === "row" ? "fetches every column of one single row" : job === "all" ? "copies the whole table, every column and every row" : `reads ${list(wanted.map((c) => `\`${c.name}\``))} for every row`;
        return {
          kind: "choice",
          prompt: `The columns are ${schema(cols)}. A job ${what}. Which file reads fewer **${metric}**?`,
          options: ["The row file", "The column file", "Both the same"],
          answer: job === "row" ? 0 : job === "scan" ? 1 : 2,
          explanation:
            job === "row"
              ? `In the row file the row is one stretch. In the column file its ${cols.length} values lie in ${cols.length} different places, one per column.`
              : job === "scan"
                ? `The row file brings in all ${rowBytes(cols)} B of each row. The column file brings in ${rowBytes(wanted)} B per row${stretches(cols, needed).length > 1 ? ", from two places in the file" : ""}.`
                : `Everything is needed, so nothing can be skipped: both read ${rowBytes(cols)} B per row.`,
          data: { cols, job, needed: [...needed] },
        };
      },
    },
    {
      id: "offset",
      label: "Where a value sits",
      generate(rng, d): VizQuestion {
        const cols = randomCols(rng, d === 3 ? 4 : 3);
        const layout = d === 1 ? rng.pick(["row", "column"]) : "column";
        const at = rng.int(1, cols.length - 1);
        const row = rng.int(2, ROWS);
        const before = rowBytes(cols.slice(0, at));
        const c = cols[at];
        const answer = layout === "row" ? (row - 1) * rowBytes(cols) + before : before * ROWS + (row - 1) * c.bytes;
        return {
          kind: "number",
          prompt: `This **${layout} file** has ${ROWS} rows and the columns ${schema(cols)}, in that order. It starts at byte 0. At which byte does \`${c.name}${row}\` (the \`${c.name}\` of row ${row}) start?`,
          answer,
          explanation:
            layout === "row"
              ? `Before it lie ${plural(row - 1, "whole row")} of ${rowBytes(cols)} B and the first ${before} B of row ${row} itself: ${(row - 1) * rowBytes(cols)} + ${before} = ${answer}.`
              : `The columns before it take up all ${ROWS} rows first: ${ROWS} × ${before} = ${before * ROWS} B. Then ${plural(row - 1, "value")} of ${c.name}: ${(row - 1) * c.bytes} B. ${before * ROWS} + ${(row - 1) * c.bytes} = ${answer}.`,
          frame: { lanes: picture(cols, [layout === "row" ? "row" : "col"]), note: `The file is read from top to bottom, each line from left to right.` },
          data: { cols, layout, column: c.name, row },
        };
      },
    },
  ],
});
