import type { ConceptLesson } from "../../learn/types.ts";

const fence = (lang: string) => (code: string) => `~~~${lang}\n${code.replace(/^\n+|\s+$/g, "")}\n~~~`;
const py = fence("python");
const txt = fence("text");

/** Lane blocks from labels: ids are `prefix` + index. */
const blocks = (prefix: string, labels: (string | number)[], tags?: number[]) => labels.map((l, i) => ({ id: `${prefix}${i}`, label: String(l), ...(tags ? { tag: tags[i] } : {}) }));

// ── 1. rows or columns: three marathon results ──
const RUNNERS = [
  [7, "Ria", 212],
  [9, "Bo", 198],
  [12, "Cy", 241],
];
const RUN_ROWS = RUNNERS.flatMap((r, i) => r.map((v, c) => ({ id: `r${i}c${c}`, label: String(v), tag: c + 1 })));
const RUN_COLS = [0, 1, 2].flatMap((c) => RUNNERS.map((r, i) => ({ id: `k${i}c${c}`, label: String(r[c]), tag: c + 1, from: `r${i}c${c}` })));

// ── 2. encodings: eight parcel states ──
const STATES = ["packed", "moving", "moving", "done", "packed", "moving", "done", "done"];
const STATE_IDS = [0, 1, 1, 2, 0, 1, 2, 2];
const STATE_TAGS = STATE_IDS.map((x) => x + 1);

// ── 4. partitions: crash reports by day ──
const CRASH_LANES = [
  { id: "d1", label: "dt=2026-03-01", items: [{ id: "f1", label: "a 40 MB" }, { id: "f2", label: "b 35 MB" }] },
  { id: "d2", label: "dt=2026-03-02", items: [{ id: "f3", label: "c 50 MB" }, { id: "f4", label: "d 30 MB" }] },
  { id: "d3", label: "dt=2026-03-03", items: [{ id: "f5", label: "e 45 MB" }, { id: "f6", label: "f 20 MB" }] },
];

/** Lessons 1 to 4 of "Files, lakes and warehouses": layouts, encodings, Parquet files, partitions. */
export const deStorageLessonsA: ConceptLesson[] = [
  // ─────────────────────────────── 1. Rows or columns ───────────────────────────────
  {
    id: "fnd-de-storage-1-rows-or-columns",
    title: "Rows or columns",
    summary: "The same table can be written runner by runner or column by column, and that order decides how much a query has to read.",
    level: "Beginner",
    minutes: 11,
    xp: 60,
    steps: [
      {
        kind: "explain",
        title: "One stack of cards, or three lists",
        body:
          "A marathon office can keep its results in two ways. One card per runner, with bib number, name and time on it. Or three long lists: all bibs, all names, all times, in the same order.\n\nNeed everything about one runner? Pull one card. Need the average time? With cards you handle every card just to read one corner of each. With lists you pick up one list.\n\nFiles have the same choice, because a file is one long line of bytes:\n\n- A **row-oriented** file writes row 1 in full, then row 2, and so on. CSV, JSON lines and Avro work this way.\n- A **column-oriented** (or **columnar**) file writes all values of one column, then all values of the next. Parquet and ORC work this way.\n\nThe table is the same. Only the order of the values changes.",
      },
      {
        kind: "question",
        title: "Write the same table twice",
        body: "Here are three results. Step through both files and tap what the questions ask for.",
        widget: {
          type: "iv-trace",
          props: {
            title: "Two files, one table",
            frames: [
              {
                tables: { tables: [{ id: "t", title: "results", columns: ["bib", "name", "minutes"], rows: RUNNERS.map((cells, i) => ({ id: `t${i}`, cells })) }] },
                lanes: { lanes: [{ id: "row", label: "Row file", items: RUN_ROWS }, { id: "col", label: "Column file", items: [] }] },
                note: "The row file goes through the table line by line. Both files are read from left to right.",
                pick: { prompt: "The column file starts with bib `7` too. Tap the block of the row file that comes **second** in the column file.", answer: "r1c0" },
              },
              {
                lanes: { items: { col: RUN_COLS } },
                note: "All bibs first, then all names, then all times. No value was added or lost.",
                pick: { prompt: "A query wants the average of `minutes`. Tap the **first** block of the column file it has to read.", answer: "k0c2" },
              },
              {
                lanes: { roles: { found: ["k0c2", "k1c2", "k2c2", "r0c2", "r1c2", "r2c2"], removed: ["r0c0", "r0c1", "r1c0", "r1c1", "r2c0", "r2c1"] }, done: ["k0c0", "k1c0", "k2c0", "k0c1", "k1c1", "k2c1"] },
                note: "The times are one short stretch of the column file. In the row file they are scattered, so everything between them is read too.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer both picks.", hint: "The column file finishes one column for every runner before it starts the next column." },
        explanation: "A computer does not fetch single values from storage. It fetches blocks of thousands of bytes, so values that sit between the ones you want come along anyway. Keeping a column together means almost nothing useless comes along.",
      },
      {
        kind: "question",
        title: "Predict the saving",
        body: "A results table has **40 columns** of 8 bytes each and **1 million rows**. Nothing is compressed. A report runs `SELECT AVG(minutes) FROM results WHERE country = 'KE'`.\n\nA row file has to read all 320 MB. How many MB does a column file read? (1 MB is 1 million bytes.)",
        question: { type: "number", answer: 16, unit: "MB", hint: "Count the columns the query names anywhere, including in the WHERE." },
        explanation: "The query names two columns, `minutes` and `country`: 2 × 8 bytes × 1 million rows = **16 MB**, a twentieth of the row file. The filter column has to be read as well. It also shows why selecting all columns with `*` is expensive on a columnar table.",
      },
      {
        kind: "question",
        title: "Count the bytes yourself",
        body: "A small table of bike trips, stored both ways. **Predict** how many bytes each file reads for `fare` with a filter on `city`. Then run it. Red values were read and thrown away.",
        widget: { type: "viz-lab", props: { sim: "row-vs-column", allow: ["scan"], task: "Set SELECT to **fare** and WHERE to **city**, then press Read a column." } },
        question: { type: "widget", goal: { ran: "scan" }, prompt: "Run the query on both files.", hint: "Press the Read a column button next to the two settings." },
        explanation: "With the filter on `city`, the column file reads 3 × 12 + 3 × 8 = 60 bytes and the row file all 72. The saving shrank, because `city` is the widest column. Column files win big when a query needs a few narrow columns out of many.",
      },
      {
        kind: "question",
        title: "Now fetch one whole row",
        body: "The other side of the trade: one customer wants their receipt, so one row is needed with all its columns. Run it and count the separate places each file has to visit.",
        widget: { type: "viz-lab", props: { sim: "row-vs-column", input: "id:4, day:4, km:4, fee:8", allow: ["lookup"], task: "Press **Fetch one row** and watch the two counters." } },
        question: { type: "widget", goal: { ran: "lookup" }, prompt: "Fetch a row from both files.", hint: "Any row number works." },
        explanation: "The row file makes one jump. The column file makes four, one per column. Changing or adding a single row has the same problem, because its values belong in four places. That is why column files are written in large batches and not edited afterwards.",
      },
      {
        kind: "explain",
        title: "Which systems do what",
        body:
          "| | Rows | Columns |\n| --- | --- | --- |\n| Good at | Finding, adding and changing single rows | Totals and averages over many rows |\n| Files | CSV, JSON lines, Avro | Parquet, ORC |\n| Databases | PostgreSQL, MySQL (their normal tables) | BigQuery, Snowflake, Redshift, ClickHouse, DuckDB |\n| Job name | **OLTP**: online transaction processing | **OLAP**: online analytical processing |\n\nMost companies use both. The shop or app runs on a row database. A pipeline copies the data into columnar storage, where analysts ask questions that touch millions of rows but few columns.\n\n**Pitfall:** \"columnar is faster\" is only half the sentence. It is faster *for reading a few columns of many rows*.",
      },
      {
        kind: "question",
        title: "Pick the layout",
        body: "Which of these jobs is a **row-oriented** store clearly better at?",
        question: {
          type: "choice",
          options: ["Average delivery time per month over five years", "Counting distinct visitors in a year of page views", "Showing one customer's order and marking it as paid", "Finding the largest invoice in a table of 90 columns"],
          answer: 2,
          feedback: {
            0: "That reads two columns of very many rows, which suits a column store.",
            1: "Only the visitor column is needed, for many rows.",
            3: "Only the amount column has to be read to find the largest one. The other 89 can wait.",
          },
          hint: "Look for a job that needs one row, but all of it.",
        },
        explanation: "One order, all its columns, and a small change to it: that is one place in a row store and many places in a column store. The other three read a column or two over very many rows.",
      },
      {
        kind: "code",
        title: "Work out the bytes",
        body:
          "Write `bytes_read(widths, rows, needed, layout)`.\n\n- `widths` maps each column to its bytes per value\n- `needed` lists the columns a query names; a column may be named twice, once in SELECT and once in WHERE\n- `layout` is `\"row\"` or `\"column\"`\n\nReturn how many bytes have to be read. Nothing is compressed.\n\n" +
          py(`
w = {"id": 4, "city": 12, "fare": 8}
bytes_read(w, 100, ["fare"], "column")
# 800
bytes_read(w, 100, ["fare"], "row")
# 2400
`),
        language: "python",
        starter: `def bytes_read(widths, rows, needed, layout):
    # row layout: every column of every row comes in
    # column layout: only the needed columns
    return None
`,
        solution: `def bytes_read(widths, rows, needed, layout):
    if layout == "row":
        per_row = sum(widths.values())
    else:
        per_row = sum(widths[c] for c in set(needed))
    return per_row * rows
`,
        tests: [
          { id: "t1", description: "a column file reads only what is needed", assertionCode: `_w = {"id": 4, "city": 12, "fare": 8}\n_r = bytes_read(_w, 100, ["fare"], "column")\nassert _r == 800, f"fare is 8 bytes for 100 rows: expected 800, got {_r}"\n_r = bytes_read(_w, 10, ["id", "city"], "column")\nassert _r == 160, f"id and city are 16 bytes for 10 rows: expected 160, got {_r}"` },
          { id: "t2", description: "a row file reads everything", assertionCode: `_w = {"id": 4, "city": 12, "fare": 8}\n_r = bytes_read(_w, 100, ["fare"], "row")\nassert _r == 2400, f"every row comes in whole, 24 bytes each: expected 2400, got {_r}"` },
          { id: "t3", description: "a column named twice is read once", assertionCode: `_w = {"id": 4, "city": 12, "fare": 8}\n_r = bytes_read(_w, 100, ["fare", "fare"], "column")\nassert _r == 800, f"SELECT fare ... WHERE fare > 5 reads the fare column once: expected 800, got {_r}"` },
        ],
        hints: ["Work out the bytes per row first, then multiply by `rows`.", "`set(needed)` drops the repeats."],
      },
      {
        kind: "recap",
        points: [
          "A **row file** keeps each row together. A **column file** keeps each column together.",
          "A query on a column file reads only the columns it names, including those in WHERE.",
          "Row stores suit single rows that are found and changed (OLTP). Column stores suit totals over many rows (OLAP).",
          "Asking for every column with `*` throws that advantage away.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 2. Encoding and compression ───────────────────────────────
  {
    id: "fnd-de-storage-2-encoding",
    title: "Making columns small: encoding and compression",
    summary: "Dictionaries, runs and packed bits shrink a column before a general compressor even starts, and sorting makes them work better.",
    level: "Beginner",
    minutes: 13,
    xp: 70,
    steps: [
      {
        kind: "explain",
        title: "Write it once, then point to it",
        body:
          "A courier has a column with the state of each parcel: *packed*, *moving* or *done*, a million times over. If you copied that list by hand you would soon write **P**, **M** and **D**, with a small key at the top of the page.\n\nThat is **dictionary encoding**. Each distinct value is written once, in the dictionary. Every row then holds only the number of its entry, its **id**.\n\nIt works because values of one column sit together. They have the same type and usually repeat. In a row file each state sits between an address and a weight, and there is nothing to gather.\n\nChanging how values are written, using what you know about them, is called **encoding**. Two more encodings build on the ids:\n\n- **Bit-packing** uses only as many bits per id as the largest id needs, instead of a whole byte or four.\n- **Run-length encoding** (RLE) writes a repeated value once, with a count.",
      },
      {
        kind: "question",
        title: "Build the dictionary",
        body: "Eight parcels. In Parquet's plain form, a text costs its letters plus 4 bytes for its length, so `packed` takes 10 bytes.",
        widget: {
          type: "iv-trace",
          props: {
            title: "Dictionary encoding",
            frames: [
              {
                lanes: { lanes: [{ id: "v", label: "Values", items: blocks("v", STATES, STATE_TAGS) }, { id: "d", label: "Dictionary", items: [] }, { id: "i", label: "Ids", items: [] }], badges: { v: "74 bytes" } },
                note: "Written plainly: 2 × 10 + 3 × 10 + 3 × 8 = 74 bytes.",
              },
              {
                lanes: { items: { d: [{ id: "d0", label: "packed", tag: 1, from: "v0" }, { id: "d1", label: "moving", tag: 2, from: "v1" }, { id: "d2", label: "done", tag: 3, from: "v3" }] }, badges: { v: "74 bytes", d: "28 bytes", d0: "id 0", d1: "id 1", d2: "id 2" } },
                note: "Each distinct value goes into the dictionary once: 10 + 10 + 8 = 28 bytes.",
                pick: { prompt: "The sixth value is `moving`. Tap the dictionary entry its id will point to.", answer: "d1" },
              },
              {
                lanes: { items: { i: STATE_IDS.map((x, i) => ({ id: `i${i}`, label: String(x), tag: x + 1, from: `v${i}` })) }, badges: { v: "74 bytes", d: "28 bytes", i: "8 × 2 bits", d0: "id 0", d1: "id 1", d2: "id 2" } },
                note: "Ids 0 to 2 fit in 2 bits, so eight ids are 16 bits: 2 bytes. Together 30 bytes instead of 74.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer the pick.", hint: "The badge under each entry shows its id." },
        explanation: "The dictionary is a fixed cost and the ids are tiny. So the more rows share the same few values, the better it gets. (Real files add a few bytes of headers, which these sums leave out.)",
      },
      {
        kind: "question",
        title: "How many bits?",
        body: "With 2 bits you can write 4 different ids, with 3 bits 8, with 4 bits 16.\n\nThe courier adds two states, so there are now **5** distinct values. A column has **1,000,000** rows. How many **bytes** do the bit-packed ids take? (8 bits are 1 byte. Leave out the dictionary.)",
        question: { type: "number", answer: 375000, unit: "bytes", hint: "First find the smallest number of bits that gives at least 5 different ids." },
        explanation: "Five ids need **3 bits**: 3 × 1,000,000 ÷ 8 = **375,000 bytes**. We checked with a real Parquet file (PyArrow 21, five random states with somewhat longer names): 377,116 bytes for the column with its dictionary and headers, against 12.6 million written plainly.",
      },
      {
        kind: "question",
        title: "Runs like order",
        body: "Run-length encoding turns `done done done` into \"3 × done\". Compare the same eight parcels in arrival order and sorted.",
        widget: {
          type: "iv-trace",
          props: {
            title: "Counting runs",
            frames: [
              {
                lanes: { lanes: [{ id: "a", label: "As they arrived", items: blocks("a", STATE_IDS, STATE_TAGS) }, { id: "ar", label: "Runs", items: [] }] },
                note: "The ids from before. A run is a stretch of equal ids next to each other.",
                pick: { prompt: "Tap the block where the **second** run starts.", answer: "a1" },
              },
              {
                lanes: { items: { ar: blocks("q", ["1 × 0", "2 × 1", "1 × 2", "1 × 0", "1 × 1", "2 × 2"], [1, 2, 3, 1, 2, 3]) }, badges: { ar: "6 runs" } },
                note: "Six runs for eight values. That saves almost nothing.",
              },
              {
                lanes: {
                  lanes: [
                    { id: "a", label: "After sorting", items: [0, 4, 1, 2, 5, 3, 6, 7].map((i) => ({ id: `a${i}`, label: String(STATE_IDS[i]), tag: STATE_TAGS[i] })) },
                    { id: "ar", label: "Runs", items: blocks("s", ["2 × 0", "3 × 1", "3 × 2"], [1, 2, 3]) },
                  ],
                  badges: { ar: "3 runs" },
                },
                note: "Sort the rows first and there are three runs. With a million sorted rows there would still be three.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer the pick.", hint: "The first run is a single 0." },
        explanation: "Sorting changes no data, yet it can shrink a file a lot. In the real file from the last step, sorting the million rows took the state column from 377,116 bytes to **148**. Parquet mixes both tricks: it writes long runs as RLE and the rest bit-packed.",
      },
      {
        kind: "question",
        title: "When a dictionary does not help",
        body: "All four columns have 10 million rows. Which one gains **nothing** from dictionary encoding?",
        question: {
          type: "choice",
          options: ["`country`, with 190 different values", "`parcel_uuid`, different in every row", "`is_fragile`, stored as the text yes or no", "`depot_name`, with 1,200 long names"],
          answer: 1,
          feedback: {
            0: "190 values fit in 8-bit ids. That is a large saving.",
            2: "Two values need a single bit each.",
            3: "1,200 values need 11 bits per row, instead of a long name.",
          },
          hint: "Think about how large the dictionary itself becomes.",
        },
        explanation: "If every value is different, the dictionary is as large as the column and the ids come on top. Parquet writers notice: when the dictionary grows too large, they fall back to another encoding for the rest of that column chunk.",
      },
      {
        kind: "explain",
        title: "Then a general compressor",
        body:
          "Encoding uses what we know about a column. **Compression** (Snappy, zstd, gzip) knows nothing: it looks for repeated patterns in any bytes. Columnar files do both, encoding first.\n\nThe same measured file, one million parcel states written with PyArrow 21:\n\n| Column size in bytes | Random order | Sorted |\n| --- | --- | --- |\n| Plain | 12,599,843 | 12,599,870 |\n| Plain + zstd | 1,200,225 | 2,273 |\n| Dictionary and runs | 377,116 | 148 |\n| Dictionary and runs + zstd | 335,795 | 167 |\n\nThe last row shows that a compressor has little left to do after a good encoding, and can even add a few bytes.\n\n**Which codec?** Snappy is quick and shrinks less. zstd shrinks more for a little more CPU time. Spark writes Parquet with Snappy by default, Iceberg with zstd.\n\n**Why not just gzip a CSV?** A gzip file can only be read from the start, so ten machines cannot share one. Parquet compresses small pieces on their own, so readers can start at any of them.",
      },
      {
        kind: "question",
        title: "The path of a column",
        body: "A writer has gathered the values of one column in memory. Put its next steps in order.",
        question: {
          type: "order",
          items: ["Collect the distinct values in a dictionary", "Replace each value by its id", "Write the ids as runs or packed bits", "Compress the result with a codec such as zstd", "Write the compressed bytes to the file"],
          hint: "The general compressor comes after everything that uses knowledge about the values.",
        },
        explanation: "Dictionary, ids, runs and packed bits, then the codec. A reader does the same backwards. Often it can even work on the ids directly: to test `state = 'done'` it looks up one id and compares small numbers.",
      },
      {
        kind: "code",
        title: "Encode a column",
        body:
          "Write `encode(values)` and return two lists, `(dictionary, runs)`:\n\n- `dictionary`: the distinct values, in the order they first appear\n- `runs`: pairs `(id, count)`, one for each stretch of equal neighbours\n\n" +
          py(`
encode(["done", "done", "packed", "done"])
# dictionary: ["done", "packed"]
# runs:       [(0, 2), (1, 1), (0, 1)]
`) +
          "\nThis is the idea in plain Python. Real writers do it in fast native code and pack the numbers into bits.",
        language: "python",
        starter: `def encode(values):
    dictionary = []
    runs = []
    # for each value: find or add its id, then extend the last run or start a new one
    return None
`,
        solution: `def encode(values):
    dictionary = []
    ids = {}
    runs = []
    for v in values:
        if v not in ids:
            ids[v] = len(dictionary)
            dictionary.append(v)
        i = ids[v]
        if runs and runs[-1][0] == i:
            runs[-1] = (i, runs[-1][1] + 1)
        else:
            runs.append((i, 1))
    return dictionary, runs
`,
        tests: [
          { id: "t1", description: "a run at the start", assertionCode: `_r = encode(["packed", "packed", "packed", "done"])\nassert _r is not None, "return the pair (dictionary, runs)"\n_d, _q = _r\nassert list(_d) == ["packed", "done"], f"the dictionary should be ['packed', 'done'], got {_d}"\nassert [tuple(x) for x in _q] == [(0, 3), (1, 1)], f"expected runs [(0, 3), (1, 1)], got {_q}"` },
          { id: "t2", description: "a value that comes back starts a new run", assertionCode: `_r = encode(["a", "b", "a", "a"])\nassert _r is not None, "return the pair (dictionary, runs)"\n_d, _q = _r\nassert [tuple(x) for x in _q] == [(0, 1), (1, 1), (0, 2)], f"only neighbours share a run, or the order is lost: expected [(0, 1), (1, 1), (0, 2)], got {_q}"\nassert list(_d) == ["a", "b"], f"a value that comes back keeps its id: expected ['a', 'b'], got {_d}"` },
          { id: "t3", description: "decoding gives the values back", assertionCode: `_v = ["x", "y", "y", "z", "x", "z", "z", "z", "y"]\n_r = encode(_v)\nassert _r is not None, "return the pair (dictionary, runs)"\n_d, _q = _r\n_back = [_d[i] for i, n in _q for _ in range(n)]\nassert _back == _v, f"decoding should give {_v}, got {_back}"\nassert len(_q) == 6, f"expected 6 runs, got {len(_q)}"` },
          { id: "t4", description: "an empty column", assertionCode: `_r = encode([])\nassert _r is not None, "return the pair (dictionary, runs)"\nassert [list(x) for x in _r] == [[], []], f"no values: expected two empty lists, got {_r}"` },
        ],
        hints: ["Keep a dict from value to id next to the list, so a lookup is quick.", "Compare the id with the last run's id, `runs[-1][0]`. Check that `runs` is not empty first."],
      },
      {
        kind: "recap",
        points: [
          "**Dictionary encoding** writes each distinct value once and small ids after that.",
          "**Bit-packing** gives each id only the bits it needs. **RLE** writes a repeated id once, with a count.",
          "Sorted data has long runs, so the order of rows changes the size of the file.",
          "A codec such as Snappy or zstd runs after encoding, on small pieces that can be read on their own.",
          "Columns where every value differs gain nothing from a dictionary.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 3. Inside a Parquet file ───────────────────────────────
  {
    id: "fnd-de-storage-3-parquet",
    title: "Inside a Parquet file",
    summary: "Row groups, column chunks, pages and a footer with statistics, and how a reader uses them to skip most of the file.",
    level: "Intermediate",
    minutes: 13,
    xp: 80,
    steps: [
      {
        kind: "explain",
        title: "A book with its contents on the last page",
        body:
          "Pure column order has a problem. To write all of column 1 before column 2, a writer would have to hold the whole table in memory. Parquet cuts the table into slices first:\n\n- A **row group** is a slice of rows, often hundreds of thousands of them.\n- Inside it, each column is stored in one piece: a **column chunk**.\n- A column chunk is made of **pages**, the small pieces that are encoded and compressed one by one.\n- The **footer** at the end is the table of contents: the schema, where every column chunk starts, and usually its smallest and largest value.\n\n" +
          txt(`
PAR1
row group 0
  meter chunk | hour chunk | kwh chunk
row group 1
  meter chunk | hour chunk | kwh chunk
...
footer
footer length (4 bytes)
PAR1
`) +
          "\nWhy at the end? Where each chunk starts and what its largest value is are known only after the data is written. With the footer last, a writer can stream the file out in one go.",
      },
      {
        kind: "question",
        title: "Read as little as possible",
        body: "A power company stores smart meter readings, here 12 rows in 4 row groups. The query is `SELECT meter, kwh FROM readings WHERE kwh > 25`.",
        widget: {
          type: "iv-trace",
          props: {
            title: "Opening readings.parquet",
            frames: [
              {
                lanes: { lanes: [{ id: "file", label: "readings.parquet", items: [{ id: "m1", label: "PAR1" }, { id: "g0", label: "group 0" }, { id: "g1", label: "group 1" }, { id: "g2", label: "group 2" }, { id: "g3", label: "group 3" }, { id: "ft", label: "footer" }, { id: "end", label: "end" }] }] },
                note: "The last 8 bytes, `end`, hold the footer's length and the letters PAR1. A reader looks there first.",
                pick: { prompt: "Now it knows how long the table of contents is. Tap the part it reads next.", answer: "ft" },
              },
              {
                lanes: { done: ["m1", "end"], roles: { found: ["ft"] } },
                tables: { tables: [{ id: "st", title: "footer", sub: "statistics for kwh", columns: ["group", "min", "max"], rows: [{ id: "s0", cells: [0, 2, 5] }, { id: "s1", cells: [1, 1, 6] }, { id: "s2", cells: [2, 28, 41] }, { id: "s3", cells: [3, 9, 14] }] }] },
                note: "The footer has the smallest and largest `kwh` of every row group. No data has been read yet.",
                pick: { prompt: "Which row group can hold a reading over 25? Tap its row.", answer: "s2" },
              },
              {
                lanes: { done: ["m1", "g0", "g1", "g3", "end"], roles: { found: ["g2"], sorted: ["ft"] } },
                tables: { roles: { found: ["s2"] }, done: ["s0", "s1", "s3"] },
                note: "Groups 0, 1 and 3 have a maximum of at most 25, so no row in them can match. They are never read.",
              },
              {
                lanes: { lanes: [{ id: "file", label: "Row group 2", sub: "one chunk per column", items: [{ id: "c1", label: "meter" }, { id: "c2", label: "hour" }, { id: "c3", label: "kwh" }] }], roles: { found: ["c1", "c3"] }, done: ["c2"] },
                tables: { tables: [{ id: "out", title: "result", columns: ["meter", "kwh"], rows: [{ id: "o1", cells: ["M1", 30] }, { id: "o2", cells: ["M2", 41] }, { id: "o3", cells: ["M3", 28] }] }] },
                note: "Inside group 2, only the `meter` and `kwh` chunks are read: 2 of the file's 12 chunks.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer both picks.", hint: "Compare 25 with the largest value of each group." },
        explanation: "Two savings multiply. Reading only the needed columns is called **column pruning** (or projection). Skipping row groups by their statistics is part of **predicate pushdown**: the filter is handed down to the file reader.",
      },
      {
        kind: "question",
        title: "Count the chunks",
        body: "A Parquet file has **6 row groups** and **20 columns**. A query needs **3** columns, and the statistics rule out **4** of the row groups. How many column chunks are read?",
        question: { type: "number", answer: 6, hint: "How many row groups are left, and how many chunks does the query need from each?" },
        explanation: "2 row groups are left with 3 chunks each: **6** of the file's 120 column chunks.",
      },
      {
        kind: "question",
        title: "What a minimum and maximum can promise",
        body: "The footer says a row group's `kwh` goes from **10** to **90**. The filter is `WHERE kwh = 50`. What does the reader do?",
        question: {
          type: "choice",
          options: ["Skip the group, since 50 is neither its min nor its max", "Return the whole group, since 50 lies in its range", "Ask the footer how many rows have the value 50", "Read the kwh chunk, as 50 may or may not be in it"],
          answer: 3,
          feedback: {
            0: "The minimum and maximum are only the two ends. Values between them can be there too.",
            1: "Lying in the range is no proof. The rows still have to be checked one by one.",
            2: "The footer stores minimum, maximum and the number of nulls, not a count per value.",
          },
          hint: "The statistics tell you what is certainly not there.",
        },
        explanation: "Statistics can only rule a group **out**. A range that covers 50 means \"maybe\", so the values are read and tested. If the data is in random order, nearly every group covers nearly the whole range and nothing can be skipped. The lesson on clustering fixes that.",
      },
      {
        kind: "explain",
        title: "Sizes, pages and other ways to skip",
        body:
          "**Row group size** is a trade-off. Large groups give long, efficient reads and good compression, but the writer has to hold a whole group in memory. Small groups can be skipped more precisely, but each one adds to the footer.\n\n| Writer | Row group by default |\n| --- | --- |\n| parquet-java, Iceberg | 128 MB |\n| PyArrow `write_table` | at most 1,048,576 rows |\n\n**Pages** are smaller, about 1 MB by default in parquet-java, and it stops a page at 20,000 rows. A file can also carry a **page index**, which has a minimum and maximum per page. A reader can then skip pages inside a chunk.\n\n**Bloom filters** are an optional extra for `=` on columns with very many values, such as ids. A Bloom filter can say \"certainly not here\" where a minimum and maximum cannot.\n\n**Pitfall:** Parquet files are not edited. Changing one value means writing a new file. A later lesson shows how tables live with that.",
      },
      {
        kind: "question",
        title: "Ask for less in Python",
        body: "PyArrow reads Parquet in Python. Fill in the call so that it reads two columns and hands the filter to the reader. (PyArrow does not run here, so this is a fill-in.)",
        question: {
          type: "blanks",
          language: "python",
          code: `import pyarrow.parquet as pq

table = pq.read_table(
    "readings.parquet",
    ___=["meter", "kwh"],
    ___=[("kwh", ___, 25)],
)`,
          answers: [["columns"], ["filters"], ['">"', "'>'"]],
          options: ["columns", "filters", '">"', "rows", "footer", '"<"'],
          hint: "One argument picks columns, the other picks rows. The query wants readings over 25.",
        },
        explanation: "`columns` skips chunks and `filters` skips row groups, then drops the rows that do not match. Reading the whole file and filtering afterwards gives the same answer, but every byte has been read by then.",
      },
      {
        kind: "code",
        title: "Which row groups must be read?",
        body:
          "Write `groups_to_read(groups, column, low, high)` for the filter `low <= column <= high`.\n\n`groups` has one dictionary per row group, from column name to `(min, max)`. Return the positions of the groups that **may** hold a matching row. Statistics are optional in Parquet: if a group has none for the column, it has to be read.\n\n" +
          py(`
groups = [
    {"kwh": (2, 5)},
    {"kwh": (28, 41)},
    {},              # no statistics
]
groups_to_read(groups, "kwh", 30, 35)
# [1, 2]
`),
        language: "python",
        starter: `def groups_to_read(groups, column, low, high):
    keep = None
    # a group can be skipped only when no value in it can match
    return keep
`,
        solution: `def groups_to_read(groups, column, low, high):
    keep = []
    for i, stats in enumerate(groups):
        if column not in stats:
            keep.append(i)
            continue
        smallest, largest = stats[column]
        if largest >= low and smallest <= high:
            keep.append(i)
    return keep
`,
        tests: [
          { id: "t1", description: "skips groups that lie outside", assertionCode: `_g = [{"kwh": (2, 5)}, {"kwh": (28, 41)}, {"kwh": (9, 14)}]\n_r = groups_to_read(_g, "kwh", 26, 50)\nassert _r == [1], f"only group 1 reaches past 25: expected [1], got {_r}"\n_r = groups_to_read(_g, "kwh", 100, 200)\nassert _r == [], f"no group goes up to 100: expected [], got {_r}"` },
          { id: "t2", description: "a partial overlap must be read", assertionCode: `_g = [{"kwh": (10, 90)}, {"kwh": (0, 31)}, {"kwh": (34, 60)}, {"kwh": (36, 60)}]\n_r = groups_to_read(_g, "kwh", 30, 35)\nassert _r == [0, 1, 2], f"groups 0, 1 and 2 overlap 30 to 35 even though none lies inside it: expected [0, 1, 2], got {_r}"` },
          { id: "t3", description: "the ends count", assertionCode: `_g = [{"t": (1, 10)}, {"t": (20, 30)}]\n_r = groups_to_read(_g, "t", 10, 20)\nassert _r == [0, 1], f"10 and 20 both match the filter: expected [0, 1], got {_r}"` },
          { id: "t4", description: "no statistics means read it", assertionCode: `_g = [{"kwh": (2, 5)}, {}, {"hour": (0, 3)}]\n_r = groups_to_read(_g, "kwh", 30, 35)\nassert _r == [1, 2], f"without statistics for kwh you cannot rule a group out: expected [1, 2], got {_r}"` },
        ],
        hints: ["Turn it around: a group can be skipped when its largest value is below `low`, or its smallest is above `high`.", "Check `column not in stats` first, and keep that group."],
      },
      {
        kind: "recap",
        points: [
          "A Parquet file is row groups, each with one **column chunk** per column, made of **pages**.",
          "The **footer** comes last. Readers start there and find the schema, positions and statistics.",
          "**Column pruning** skips chunks. Minimum and maximum skip whole row groups.",
          "Statistics can prove that a value is absent, never that it is present.",
          "Files are written once and never edited.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 4. Partitions and pruning ───────────────────────────────
  {
    id: "fnd-de-storage-4-partitions",
    title: "Partitions and pruning",
    summary: "Split a table into folders by a column people filter on, so most files are never opened. Pick the wrong column and you get millions of folders.",
    level: "Intermediate",
    minutes: 12,
    xp: 80,
    steps: [
      {
        kind: "explain",
        title: "One drawer per day",
        body:
          "A mobile game collects crash reports. If all of them went into one drawer, \"show me yesterday\" would mean going through years of paper. With one drawer per day you open one drawer.\n\n**Partitioning** a table means keeping rows with the same value of a chosen column together, apart from the rest. The classic form, from Apache Hive, uses folders whose names hold the value:\n\n" +
          txt(`
crashes/
  dt=2026-03-01/a.parquet
  dt=2026-03-01/b.parquet
  dt=2026-03-02/c.parquet
  ...
`) +
          "\nHere `dt` is the **partition column**. Its value is in the path, so it need not be in the files at all. When a query filters on `dt`, the engine leaves out folders that cannot match before it opens any file. That is **partition pruning**.",
      },
      {
        kind: "question",
        title: "Which folders are opened?",
        body: "Three days of crash reports, 220 MB in all.",
        widget: {
          type: "iv-trace",
          props: {
            title: "Pruning by folder name",
            lang: "sql",
            frames: [
              {
                code: ["SELECT device, COUNT(*)", "FROM crashes", "WHERE dt = DATE '2026-03-02'", "GROUP BY device;"],
                line: 3,
                lanes: { lanes: CRASH_LANES },
                note: "The engine compares the filter with the folder names.",
                pick: { prompt: "Which folder does this query read? Tap it.", answer: "d2" },
              },
              { line: 3, lanes: { active: ["d2"], done: ["f1", "f2", "f5", "f6"], roles: { found: ["f3", "f4"] } }, vars: { "MB read": 80, "MB in table": 220 }, note: "Two files, 50 + 30 = 80 MB. The other four are not even opened." },
              {
                code: ["SELECT dt, COUNT(*)", "FROM crashes", "WHERE device = 'tablet'", "GROUP BY dt;"],
                line: 3,
                lanes: { roles: { compare: ["f1", "f2", "f3", "f4", "f5", "f6"] } },
                vars: { "MB in table": 220 },
                note: "No folder name says anything about `device`. All three folders stay in, and all six files have to be opened.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer the pick, then look at the second query.", hint: "The day is written in the folder's name." },
        explanation: "A partition helps only the queries that filter on it. For the second query the engine can still read few columns and use the statistics in each file, but it has to open every one of them.",
      },
      {
        kind: "question",
        title: "Too many drawers",
        body: "Someone partitions a year of data (365 days) by `dt` **and** by `player_id`. The game has 50,000 players, and suppose each one produces a row every day.\n\nHow many folders does the table get?",
        question: { type: "number", answer: 18250000, hint: "Every day has a folder for every player." },
        explanation: "365 × 50,000 = **18,250,000** folders, each with at least one file. If the year is 2 TB, that is about 110 KB per folder. Listing and opening those files takes far longer than reading them. The number of distinct values of a column is its **cardinality**: partition by low-cardinality columns only.",
      },
      {
        kind: "question",
        title: "Choose the partition column",
        body: "The crash table grows by 40 GB a day. Nearly every query asks for the last few days, and some of those also filter on `app_version` or `device_id`. What do you partition by?",
        question: {
          type: "choice",
          options: ["The day of the crash", "The second of the crash", "`device_id`, with 3 million values", "`app_version`, then `device_id`"],
          answer: 0,
          feedback: {
            1: "86,400 folders a day with about 0.5 MB each. Far too small.",
            2: "3 million folders, and a query for yesterday would have to visit all of them.",
            3: "The queries nearly always filter on time, and this layout cannot prune by time.",
          },
          hint: "Look for the column that nearly every query filters on and that gives folders of a healthy size.",
        },
        explanation: "The day is in almost every filter and gives partitions of 40 GB, which is plenty. Delta Lake's documentation suggests partitioning by a column only if each partition gets **at least 1 GB**. The other filters are a job for clustering, two lessons from here.",
      },
      {
        kind: "explain",
        title: "Why did it read everything?",
        body:
          "Pruning fails silently. The answer is right, only slow and expensive. Usual reasons:\n\n- **The filter is on another column.** The table has a timestamp `crashed_at` and a partition column `dt`. In a Hive-style table the engine does not know that one comes from the other. `WHERE crashed_at >= '2026-03-02'` reads every folder. You have to add `AND dt >= '2026-03-02'`.\n- **The column is wrapped in a function.** Engines can prune by `dt = ...` or `dt >= ...`. Whether they see through `substr(dt, 1, 7) = '2026-03'` depends on the engine.\n- **`dt` means something else.** If `dt` is the day a file *arrived*, a report by crash day misses rows that came in after midnight.\n\n**Iceberg** takes away the first trap with **hidden partitioning**. You declare that the table is partitioned by `day(crashed_at)`. Iceberg works out the value itself on writes, and turns a filter on `crashed_at` into a filter on days. Nobody has to know about the partitions, and you can change the scheme later without rewriting old files.\n\n**Check it:** look at the query plan (`EXPLAIN`) or the number of files or bytes read.",
      },
      {
        kind: "question",
        title: "Let Iceberg derive the day",
        body: "Fill in this Spark SQL for an Iceberg table that is partitioned by the day of the crash, and a query that prunes. (Spark does not run here, so this is a fill-in.)",
        question: {
          type: "blanks",
          language: "sql",
          code: `CREATE TABLE game.crashes (
  device_id STRING,
  crashed_at TIMESTAMP,
  report STRING
)
USING iceberg
___ (___(crashed_at));

SELECT COUNT(*) FROM game.crashes
WHERE ___ >= '2026-03-02';`,
          answers: [["PARTITIONED BY"], ["day", "days"], ["crashed_at"]],
          options: ["PARTITIONED BY", "day", "crashed_at", "dt", "GROUP BY", "ORDER BY"],
          hint: "There is no separate day column in this table, so the query can only filter on a column that exists.",
        },
        explanation: "The query names only `crashed_at`, a normal column. Iceberg knows that the partition value is `day(crashed_at)` and skips the files of earlier days.",
      },
      {
        kind: "code",
        title: "Prune the paths",
        body:
          "Write `prune(paths, column, wanted)`. It returns the paths a query with `column IN wanted` has to open, in the same order.\n\n- A path looks like `crashes/dt=2026-03-02/country=NO/a.parquet`\n- `wanted` is a set of texts, such as `{\"NO\", \"SE\"}`\n- If a path has no folder for `column`, it cannot be ruled out: keep it\n\nThis is what an engine does with folder names, in plain Python.",
        language: "python",
        starter: `def prune(paths, column, wanted):
    keep = None
    # look at each folder of the path: "name=value"
    return keep
`,
        solution: `def prune(paths, column, wanted):
    keep = []
    for path in paths:
        folders = path.split("/")[:-1]
        values = dict(f.split("=", 1) for f in folders if "=" in f)
        if column not in values or values[column] in wanted:
            keep.append(path)
    return keep
`,
        tests: [
          { id: "t1", description: "keeps only the wanted day", assertionCode: `_p = ["c/dt=2026-03-01/a.parquet", "c/dt=2026-03-02/b.parquet", "c/dt=2026-03-02/c.parquet"]\n_r = prune(_p, "dt", {"2026-03-02"})\nassert _r == _p[1:], f"expected the two files of 2026-03-02, got {_r}"` },
          { id: "t2", description: "works on the second level, with several values", assertionCode: `_p = ["c/dt=2026-03-01/country=NO/a.parquet", "c/dt=2026-03-01/country=PT/b.parquet", "c/dt=2026-03-02/country=SE/c.parquet"]\n_r = prune(_p, "country", {"NO", "SE"})\nassert _r == [_p[0], _p[2]], f"expected the NO and SE files, got {_r}"` },
          { id: "t3", description: "compares whole values and whole names", assertionCode: `_p = ["c/v=1/a.parquet", "c/v=10/b.parquet", "c/v=21/c.parquet", "c/rev=1/v=2/d.parquet"]\n_r = prune(_p, "v", {"1"})\nassert _r == [_p[0]], f"v=10 starts with v=1 but is another value, and rev=1 is another column: expected {[_p[0]]}, got {_r}"` },
          { id: "t4", description: "a path without that folder stays", assertionCode: `_p = ["c/dt=2026-03-01/a.parquet", "c/dt=2026-03-02/b.parquet"]\n_r = prune(_p, "device", {"tablet"})\nassert _r == _p, f"the folders say nothing about device, so every file must be opened: got {_r}"` },
        ],
        hints: ["Split the path at `/`, then split each folder at `=` into a name and a value.", "Searching for the text `v=1` in the path also finds `v=10`. Compare the parsed value instead."],
      },
      {
        kind: "recap",
        points: [
          "**Partitioning** stores rows with the same value of a column together. **Pruning** skips the rest without opening it.",
          "Partition by what nearly every query filters on, most often the day.",
          "High-cardinality columns make millions of tiny partitions. Aim for a gigabyte or more in each.",
          "A filter prunes only if it is on the partition column. Iceberg's hidden partitioning derives that for you.",
          "Pruning fails without an error, so check how much a query reads.",
        ],
      },
    ],
  },
];
