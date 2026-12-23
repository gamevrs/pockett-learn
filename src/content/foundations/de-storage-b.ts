import type { ConceptLesson } from "../../learn/types.ts";

const fence = (lang: string) => (code: string) => `~~~${lang}\n${code.replace(/^\n+|\s+$/g, "")}\n~~~`;
const py = fence("python");
const sql = fence("sql");
const txt = fence("text");

// ── 5. small files: seven files of one partition, in MB ──
const SIZES = [20, 45, 130, 50, 30, 60, 10];

// ── 6. clustering: twelve show ids in four files ──
const showFiles = (files: number[][]) =>
  files.map((ids, i) => ({ id: `w${i}`, label: `File ${i + 1}`, items: ids.map((x) => ({ id: `x${x}`, label: String(x) })) }));
const LOADED = [[12, 3, 27], [8, 30, 15], [21, 5, 18], [2, 24, 10]];
const SORTED = [[2, 3, 5], [8, 10, 12], [15, 18, 21], [24, 27, 30]];
const statRows = (files: number[][]) => files.map((ids, i) => ({ id: `z${i}`, cells: [i + 1, Math.min(...ids), Math.max(...ids)] }));
/** 4 × 4 cells, row = city, column = month: which file each combination is stored in. */
const BY_CITY = ["A", "B", "C", "D"].map((f) => [f, f, f, f]);
const Z_ORDER = [["A", "A", "B", "B"], ["A", "A", "B", "B"], ["C", "C", "D", "D"], ["C", "C", "D", "D"]];
const gridOf = (cells: string[][]) => [["", "m0", "m1", "m2", "m3"], ...cells.map((r, i) => [`city ${i}`, ...r])];

/** Lessons 5 to 8 of "Files, lakes and warehouses": compaction, clustering, table formats, architectures. */
export const deStorageLessonsB: ConceptLesson[] = [
  // ─────────────────────────────── 5. Small files ───────────────────────────────
  {
    id: "fnd-de-storage-5-small-files",
    title: "The small-files problem",
    summary: "Thousands of tiny files make every query slow. Count where they come from, and merge them with compaction.",
    level: "Intermediate",
    minutes: 13,
    xp: 80,
    steps: [
      {
        kind: "explain",
        title: "One letter per envelope",
        body:
          "A flower grower has sensors in every greenhouse, and a job saves their readings each minute. After a year there are millions of tiny files.\n\nThink of a long letter posted as 500 envelopes with one sentence in each. The reading takes no longer, but the opening does. Cloud storage is like that: Amazon says to expect about 100 to 200 milliseconds before the first byte of an object arrives.\n\nThe picture uses simple made-up figures: 100 ms to open a file, then 10 ms per MB. Both lanes read the same 16 MB.",
        widget: {
          type: "iv-trace",
          props: {
            title: "One reader, the same 16 MB",
            frames: [
              {
                lanes: { axis: { from: 0, to: 1000, unit: "ms" }, lanes: [{ id: "one", label: "1 file of 16 MB", items: [{ id: "big", label: "16 MB", at: 0, len: 260 }] }, { id: "many", label: "8 files of 2 MB", items: [] }] },
                note: "One file: 100 ms to open and 16 × 10 ms to read. Done after 260 ms.",
              },
              {
                lanes: { items: { many: Array.from({ length: 8 }, (_, i) => ({ id: `s${i}`, label: String(i + 1), at: i * 120, len: 120 })) }, markers: [{ lane: "many", at: 960, label: "960 ms" }, { lane: "one", at: 260, label: "260 ms" }] },
                note: "Eight files: each takes 100 ms to open and 20 ms to read. 8 × 120 = 960 ms, and 800 of those are spent opening.",
              },
            ],
          },
        },
      },
      {
        kind: "question",
        title: "Scale it up",
        body: "Same figures: 100 ms to open a file, 10 ms to read a MB, one reader. A partition holds 500 MB in **500 files of 1 MB**. How many **seconds** does reading it take?\n\n(As 4 files of 125 MB it takes 5.4 seconds.)",
        question: { type: "number", answer: 55, unit: "seconds", hint: "Work out the time for one file, then multiply. 1,000 ms are 1 second." },
        explanation: "Each file takes 100 + 10 = 110 ms, so 500 files take 55,000 ms = **55 seconds**, ten times as long for the same data. Real engines read many files at once, which divides both numbers but not the gap. Small files also compress worse, and each one adds an entry to the table's metadata.",
      },
      {
        kind: "question",
        title: "Where do they come from?",
        body: "A nightly Spark job has **200 tasks**. Each task holds rows for all **24 hours** of the day, and the output is partitioned by hour. A task writes its own file into each partition it has rows for.\n\nHow many files does the job write?",
        question: {
          type: "choice",
          options: ["24, one per partition", "200, one per task", "224, one per task and partition", "4,800, one per task in each partition"],
          answer: 3,
          feedback: {
            0: "Tasks cannot share a file, so a partition gets one from each task that has rows for it.",
            1: "A task cannot put rows of two partitions in one file.",
            2: "The tasks and partitions multiply here. They do not add up.",
          },
          hint: "Count the files that one task writes first.",
        },
        explanation: "200 × 24 = **4,800** files. The usual cure is to bring the rows of one partition together before writing, for instance with `df.repartition(\"hour\")` in Spark. The other common cause is committing too often: a stream that writes 30 partitions every minute makes 30 × 1,440 = 43,200 files a day.",
      },
      {
        kind: "question",
        title: "Pack them into bigger files",
        body: "**Compaction** reads small files and writes their rows into a few large ones. Finding good groups is called bin-packing. Here the target is **128 MB**, and the files are taken in order.",
        widget: {
          type: "iv-trace",
          props: {
            title: "Compaction with a 128 MB target",
            frames: [
              {
                lanes: { lanes: [{ id: "old", label: "Files, in MB", items: SIZES.map((mb, i) => ({ id: `c${i}`, label: String(mb) })) }, { id: "g1", label: "Group 1", items: [] }, { id: "g2", label: "Group 2", items: [] }] },
                note: "Seven files. Files that already reach the target are not worth rewriting.",
                pick: { prompt: "Which file is left alone? Tap it.", answer: "c2" },
              },
              {
                lanes: { items: { old: [2, 4, 5, 6].map((i) => ({ id: `c${i}`, label: String(SIZES[i]) })), g1: [0, 1, 3].map((i) => ({ id: `c${i}`, label: String(SIZES[i]) })) }, badges: { g1: "115 MB" } },
                note: "20 + 45 + 50 = 115. The next file, 30, would make 145, which is over the target.",
                pick: { prompt: "So group 1 is full. Tap the file that starts group 2.", answer: "c4" },
              },
              {
                lanes: { items: { old: [{ id: "c2", label: "130" }], g2: [4, 5, 6].map((i) => ({ id: `c${i}`, label: String(SIZES[i]) })) }, badges: { g1: "115 MB", g2: "100 MB" } },
                note: "30 + 60 + 10 = 100. All small files have a group.",
              },
              {
                lanes: { lanes: [{ id: "old", label: "Files, in MB", items: [{ id: "c2", label: "130" }, { id: "n1", label: "115", from: "c0" }, { id: "n2", label: "100", from: "c4" }] }], roles: { swap: ["n1", "n2"] } },
                note: "Each group becomes one file: 7 files are now 3, with the same 345 MB of data.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer both picks.", hint: "Compare each size with 128." },
        explanation: "No row changed, only where it is stored. That makes compaction safe to repeat, but not free: every byte in the groups is read and written again.",
      },
      {
        kind: "explain",
        title: "Doing it for real",
        body:
          "Table formats such as Iceberg and Delta (two lessons ahead) come with a command:\n\n" +
          sql(`
-- Iceberg, in Spark
CALL cat.system.rewrite_data_files(
  table => 'farm.readings',
  where => 'day = "2026-03-01"');

-- Delta Lake
OPTIMIZE farm.readings
  WHERE day = '2026-03-01';
`) +
          "\n- **Iceberg** aims for 512 MB per file by default. It picks files under 75% or over 180% of the target, and any group of at least 5 files.\n- **Delta** aims for about 1 GB.\n\nFiles can be too large as well. Rewriting one row of a 10 GB file means copying 10 GB. Somewhere between 128 MB and 1 GB suits most tables.\n\n**Good habits**\n\n- Compact partitions that no longer change, such as yesterday's.\n- Commit less often if nobody needs fresh data each minute.\n- Prefer writing fewer files over repairing them later.",
      },
      {
        kind: "question",
        title: "Storage after compaction",
        body: "A table has five files with 2, 1, 3, 2 and 1 rows: 9 rows in all. Compaction writes them into one file of 9 rows. The table keeps its previous state for a while, so that running queries can finish.\n\nHow many rows are in **storage** right after compaction, counting every file?",
        widget: { type: "viz-lab", after: true, props: { sim: "table-snapshots", input: "2, 1, 3, 2, 1", allow: ["compact", "expire"], task: "Press **Compact** and watch \"rows in storage\". Then press **Expire snapshots**." } },
        question: { type: "number", answer: 18, unit: "rows", hint: "The new file is written next to the old ones, not over them." },
        explanation: "The 9 old rows and their 9 copies: **18**. Storage goes up before it goes down. The old files are removed in a separate clean-up, which the lesson on table formats explains. Try it in the simulator.",
      },
      {
        kind: "code",
        title: "Find the partitions that need it",
        body:
          "Table formats let you query their list of files. Here is a simple version:\n\n" +
          txt(`
files
 day        | path  | mb
------------+-------+-----
 2026-03-01 | a1    | 2
 2026-03-01 | a2    | 3
 ...
`) +
          "\nFind every `day` with **at least 3 small files**, where small means **under 32 MB**. Return `day`, `small_files` (how many) and `small_mb` (their total size), with the most small files first.",
        language: "sql",
        setup: `CREATE TABLE files (day TEXT, path TEXT, mb INTEGER);
INSERT INTO files VALUES
 ('2026-03-01', 'a1', 2), ('2026-03-01', 'a2', 3), ('2026-03-01', 'a3', 1), ('2026-03-01', 'a4', 400),
 ('2026-03-02', 'b1', 480), ('2026-03-02', 'b2', 12), ('2026-03-02', 'b3', 32), ('2026-03-02', 'b4', 9),
 ('2026-03-03', 'c1', 4), ('2026-03-03', 'c2', 4), ('2026-03-03', 'c3', 5), ('2026-03-03', 'c4', 6), ('2026-03-03', 'c5', 31),
 ('2026-03-04', 'd1', 7), ('2026-03-04', 'd2', 8);`,
        starter: `SELECT day, COUNT(*) AS files
FROM files
GROUP BY day;
`,
        solution: `SELECT day,
  COUNT(*) AS small_files,
  SUM(mb) AS small_mb
FROM files
WHERE mb < 32
GROUP BY day
HAVING COUNT(*) >= 3
ORDER BY small_files DESC;
`,
        tests: [
          { id: "t1", description: "only days with 3 or more small files", assertionCode: `assertEqual(rows.map((r) => r.day).sort(), ["2026-03-01", "2026-03-03"], "Expected 2026-03-01 and 2026-03-03. March 2 has four files, but only two of them are under 32 MB: its 32 MB file does not count");\nassert(rows.every((r) => "small_files" in r), "Name the count small_files");` },
          { id: "t2", description: "counts and adds only the small files", assertionCode: `const one = rows.find((r) => r.day === "2026-03-01") ?? {};\nassertEqual([one.small_files, one.small_mb], [3, 6], "2026-03-01 has 3 small files with 6 MB together. Its 400 MB file is not small");` },
          { id: "t3", description: "the worst day first", assertionCode: `assertEqual(rows.map((r) => [r.day, r.small_files, r.small_mb]), [["2026-03-03", 5, 50], ["2026-03-01", 3, 6]], "Expected 2026-03-03 (5 files, 50 MB), then 2026-03-01 (3 files, 6 MB)");` },
        ],
        hints: ["Drop the large files before grouping, with WHERE.", "`HAVING COUNT(*) >= 3` filters the groups. WHERE filters single rows."],
      },
      {
        kind: "recap",
        points: [
          "Opening a file has a fixed cost, so many small files are slow to read.",
          "They come from tasks that each write to many partitions, and from committing very often.",
          "**Compaction** rewrites small files into large ones without changing any row.",
          "Aim for files of roughly 128 MB to 1 GB.",
          "Storage grows until the old files are cleaned up.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 6. Clustering and sorting ───────────────────────────────
  {
    id: "fnd-de-storage-6-clustering",
    title: "Clustering and sorting",
    summary: "Minimum and maximum values only help when similar rows share a file. Sort by one column, or use Z-order for several.",
    level: "Advanced",
    minutes: 13,
    xp: 90,
    steps: [
      {
        kind: "explain",
        title: "Shelves in order",
        body:
          "Suppose a library put every new book on the next free spot. Each shelf would hold authors from A to Z, and a sign \"Adams to Young\" on every shelf would help nobody. Sort the books and the signs become useful: \"Adams to Baker\".\n\nFiles carry such signs: the minimum and maximum of each column. Parquet keeps them per row group, Iceberg and Delta also keep them per file. Skipping files this way is called **data skipping**.\n\nSkipping works only if each file covers a **narrow** range. Arranging rows so that similar values share a file is called **clustering**, and sorting is the simplest way to do it.\n\nHow does that differ from partitioning? A partition holds exactly one value and is good for a few hundred values. Clustering gives each file a range, and copes with millions of distinct values.",
      },
      {
        kind: "question",
        title: "Before and after sorting",
        body: "Ticket sales for concerts, three rows per file. Each block is a `show_id`. The query is `WHERE show_id = 15`.",
        widget: {
          type: "iv-trace",
          props: {
            title: "How many files can hold show 15?",
            frames: [
              {
                lanes: { lanes: showFiles(LOADED) },
                tables: { tables: [{ id: "st", title: "statistics", columns: ["file", "min", "max"], rows: statRows(LOADED) }] },
                note: "Rows are stored in the order they were sold. Compare 15 with each file's minimum and maximum.",
              },
              {
                lanes: { roles: { found: ["x15"] }, active: ["w0", "w1", "w2", "w3"] },
                tables: { roles: { compare: ["z0", "z1", "z2", "z3"] } },
                note: "All four ranges include 15, so all four files are read. Three of them for nothing.",
              },
              {
                lanes: { lanes: showFiles(SORTED) },
                tables: { rows: { st: statRows(SORTED) } },
                note: "The same twelve rows, sorted by `show_id` and written again. The ranges no longer overlap.",
                pick: { prompt: "Which file has to be read for show 15 now? Tap its row in the statistics.", answer: "z2" },
              },
              { lanes: { roles: { found: ["x15"] }, active: ["w2"], done: ["w0", "w1", "w3"] }, tables: { roles: { found: ["z2"] }, done: ["z0", "z1", "z3"] }, note: "One file instead of four. The other three are ruled out by their minimum or maximum." },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer the pick.", hint: "Find the range that 15 falls into." },
        explanation: "The query and the data are the same. Only the order of the rows changed, and three quarters of the reading went away.",
      },
      {
        kind: "question",
        title: "A range of shows",
        body: "The sorted files cover these ranges: **2 to 5**, **8 to 12**, **15 to 21**, **24 to 30**.\n\nHow many files does `WHERE show_id BETWEEN 10 AND 20` read?",
        question: { type: "number", answer: 2, unit: "files", hint: "A file must be read if its range and the filter's range share at least one value." },
        explanation: "8 to 12 and 15 to 21 both overlap 10 to 20, so **2** files are read. Neither lies entirely inside the filter, which does not matter: some of their rows may match.",
      },
      {
        kind: "explain",
        title: "Two columns at once",
        body:
          "Sorting has one favourite column. Sort by `city`, then `month`, as in a phone book by last name and first name. Finding a last name is easy. Finding everyone called Ana means reading the whole book.\n\n**Z-ordering** treats both columns alike. It takes the bits of both numbers in turn, one from the first, one from the second, and sorts by the mixed number. Rows that are close in *both* columns end up in the same file.\n\n" +
          txt(`
city  = 2   ->  1   0
month = 3   ->    1   1
mixed       ->  1 1 0 1  = 13
`) +
          "\nIt is a compromise. Each column alone is served a bit worse than by sorting on it, and all of them are served quite well. With every added column the effect gets weaker, so stay with two or three.",
      },
      {
        kind: "question",
        title: "Sorted or Z-ordered?",
        body: "Sixteen combinations of 4 cities and 4 months, stored in four files A to D. Step through both layouts. The last frame shows the Z-order layout: how many files does `WHERE month = 2` (column m2) read **there**?",
        widget: {
          type: "iv-trace",
          props: {
            title: "Which file holds what",
            frames: [
              { grid: gridOf(BY_CITY), cells: [1, 2, 3, 4].map((c) => ({ r: 2, c, role: "found" as const })), note: "Sorted by city, then month. `city = 1` is one row of the grid, and all of it is in file B: 1 file." },
              { grid: gridOf(BY_CITY), cells: [1, 2, 3, 4].map((r) => ({ r, c: 3, role: "found" as const })), note: "`month = 2` is a column of the grid. It touches A, B, C and D: all 4 files." },
              { grid: gridOf(Z_ORDER), note: "Z-order: each file now holds 2 cities × 2 months." },
            ],
          },
        },
        question: { type: "number", answer: 2, unit: "files", hint: "Go down column m2 and count the different letters." },
        explanation: "Column m2 holds B, B, D, D: **2** files. `city = 1` also reads 2 (A and B). Sorting gave 1 and 4, Z-order gives 2 and 2. A filter on both columns reads one file either way.",
      },
      {
        kind: "code",
        title: "Mix the bits",
        body:
          "Write `z_value(x, y, bits)`: take the bits of `x` and `y` in turn, **highest bit first and `x` before `y`**, and return the mixed number. Both numbers fit in `bits` bits.\n\n" +
          py(`
z_value(2, 3, 2)
# 10 and 11 mix to 1101, so 13
z_value(0, 1, 2)
# 00 and 01 mix to 0001, so 1
`) +
          "\nEngines do the same with real columns, after turning their values into numbers.",
        language: "python",
        starter: `def z_value(x, y, bits):
    result = None
    # for each bit position, from the highest to the lowest:
    #   append x's bit, then y's bit
    return result
`,
        solution: `def z_value(x, y, bits):
    result = 0
    for i in range(bits - 1, -1, -1):
        result = result * 2 + ((x >> i) & 1)
        result = result * 2 + ((y >> i) & 1)
    return result
`,
        tests: [
          { id: "t1", description: "the two examples", assertionCode: `_r = z_value(2, 3, 2)\nassert _r == 13, f"10 and 11 mix to 1101, which is 13: got {_r}"\n_r = z_value(0, 1, 2)\nassert _r == 1, f"00 and 01 mix to 0001, which is 1: got {_r}"` },
          { id: "t2", description: "bits take turns", assertionCode: `_r = z_value(0, 3, 2)\nassert _r == 5, f"00 and 11 mix to 0101, which is 5: got {_r}"\n_r = z_value(3, 0, 2)\nassert _r == 10, f"11 and 00 mix to 1010, which is 10. 12 would mean the bits of x were written first, then those of y: got {_r}"` },
          { id: "t3", description: "four files of a 4 by 4 grid are square blocks", assertionCode: `_z = [[z_value(c, m, 2) for m in range(4)] for c in range(4)]\nassert all(v is not None for row in _z for v in row), "return a number"\n_g = ["".join("ABCD"[v // 4] for v in row) for row in _z]\nassert _g == ["AABB", "AABB", "CCDD", "CCDD"], f"four values per file should give the layout of the last step, got {_g}"\nassert sorted(v for row in _z for v in row) == list(range(16)), "every pair needs its own number from 0 to 15"` },
          { id: "t4", description: "longer numbers", assertionCode: `_r = z_value(5, 1, 3)\nassert _r == 35, f"101 and 001 mix to 100011, which is 35: got {_r}"` },
        ],
        hints: ["`(x >> i) & 1` is bit `i` of `x`, counted from the right starting at 0.", "To append a bit to a number, double it and add the bit. `format(x, '03b')` and working with text is fine too."],
      },
      {
        kind: "question",
        title: "What should this table be clustered by?",
        body: "The `sales` table is partitioned by day. Within a day, most queries filter on `show_id` (40,000 values). A few group by `payment_type` (4 values). Nobody filters on `ticket_uuid`. Which column do you cluster by?",
        question: {
          type: "choice",
          options: ["`ticket_uuid`, since it has the most values", "`day`, so that days are sorted as well", "`show_id`, the usual filter", "`payment_type`, as it has few values"],
          answer: 2,
          feedback: {
            0: "Sorting by a column that nobody filters on skips nothing.",
            1: "Every row of a partition already has the same day, so there is nothing left to sort.",
            3: "Those queries group by it and read every row anyway.",
          },
          hint: "Skipping can only help a query that has a filter.",
        },
        explanation: "`show_id` is in most filters and has too many values to partition by. That is exactly where clustering fits. (A Delta detail: by default it keeps statistics for the first 32 columns only, so the column has to be among them.)",
      },
      {
        kind: "question",
        title: "The commands",
        body: "Fill in how to rewrite the table with Z-order on `show_id` and `area`, in both formats. (They do not run here, so this is a fill-in.)",
        question: {
          type: "blanks",
          language: "sql",
          code: `-- Delta Lake
___ sales
  ___ (show_id, area);

-- Iceberg, in Spark
CALL cat.system.___(
  table => 'db.sales',
  strategy => '___',
  sort_order =>
    'zorder(show_id, area)');`,
          answers: [["OPTIMIZE"], ["ZORDER BY"], ["rewrite_data_files"], ["sort"]],
          options: ["OPTIMIZE", "ZORDER BY", "rewrite_data_files", "sort", "PARTITIONED BY", "binpack", "VACUUM"],
          hint: "Both are the compaction commands from the last lesson, with an order added. Iceberg's other strategy only merges files.",
        },
        explanation:
          "Ordering is a job for compaction: files are being rewritten anyway. New data arrives unordered, so it has to be repeated.\n\nNewer Delta tables can use **liquid clustering** instead: declare `CLUSTER BY (show_id)` on the table, and `OPTIMIZE` clusters new data step by step. It replaces both partitions and `ZORDER` on that table. BigQuery and Snowflake have clustering settings of their own.",
      },
      {
        kind: "recap",
        points: [
          "Files are skipped when their minimum and maximum rule out the filter.",
          "That works only if similar values share a file: **sort** or **cluster** by the column people filter on.",
          "Sorting favours its first column. **Z-order** shares the benefit between two or three.",
          "Partition by a column with few values, cluster by one with many.",
          "New data arrives unordered, so clustering is repeated work.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 7. Table formats ───────────────────────────────
  {
    id: "fnd-de-storage-7-table-formats",
    title: "Table formats: snapshots, time travel and safe commits",
    summary: "How Iceberg and Delta turn a folder of files into a table that never shows half a write, and how to clean up after them.",
    level: "Advanced",
    minutes: 16,
    xp: 100,
    steps: [
      {
        kind: "explain",
        title: "A folder is not a table",
        body:
          "A podcast app keeps its plays as Parquet files in a folder. Readers list the folder and read what they find. That goes wrong in many ways:\n\n- A job dies after writing 6 of 10 files. Readers see 60% of a day.\n- A job replaces yesterday's files. For a minute, readers see old and new rows together, or neither.\n- Two jobs change the same day. The last one wins and nobody notices.\n\nObject storage can swap one object safely, but it has no way to change several at once.\n\nThink of a shared recipe book with loose sheets. Instead of letting people flip through the sheets, you keep a **contents page** that says which sheets count. You prepare new sheets in peace. Then you replace the contents page in one move.\n\nThat is what a **table format** does. **Apache Iceberg** and **Delta Lake** are the best known, and Apache Hudi is a third. The data stays in Parquet files. The format adds the contents page:\n\n- A **snapshot** is the list of files that make up the table at one moment. Delta calls it a **version**.\n- A **commit** makes a new snapshot current in one **atomic** step: it happens completely or not at all.",
      },
      {
        kind: "question",
        title: "Let a job crash",
        body: "This table has two files with 4 and 3 rows. **Predict** what readers see if a job dies after writing its file but before its commit. Then try it: tick **Crash before commit** and append 3 rows.",
        widget: { type: "viz-lab", props: { sim: "table-snapshots", input: "4, 3", allow: ["append", "read"], task: "Append **3 rows** once, with **Crash before commit** ticked." } },
        question: { type: "widget", goal: { stateEquals: { files: ["f1:4", "f2:3", "f3:3"], snapshots: { S1: ["f1", "f2"] } } }, prompt: "Crash one append of 3 rows.", hint: "Tick the box before you press Append rows. If you added something else, press Reset first." },
        explanation: "Readers still see 7 rows. The new file `f3` is in storage, but no snapshot lists it, so for readers it does not exist. The job can simply run again. The file it left behind is called an **orphan file**.",
      },
      {
        kind: "explain",
        title: "Two ways to keep the contents page",
        body:
          "Both formats rest on the same idea and store it differently.\n\n**Iceberg: a tree of files, with a pointer in a catalog**\n\n" +
          txt(`
catalog: plays -> metadata file
  metadata file   schema, all snapshots
    manifest list   one per snapshot
      manifests       data files + min/max
        data files
`) +
          "\nThe **catalog** is a small service that knows which metadata file is the current one. A commit asks it to swap that pointer from the old file to the new one.\n\n**Delta: a numbered log next to the data**\n\n" +
          txt(`
plays/_delta_log/
  00000000000000000000.json   version 0
  00000000000000000001.json   version 1
  ...
  00000000000000000010.checkpoint.parquet
`) +
          "\nEach JSON file lists what one version **added** and **removed**. Readers replay the log, starting from the latest **checkpoint**, a summary of everything before it. A commit creates the file with the next number, and that must fail if it already exists.\n\n| | Iceberg | Delta |\n| --- | --- | --- |\n| A state | snapshot with a long id | version 0, 1, 2 … |\n| Current state | the catalog's pointer | the highest number in the log |\n| A commit | swaps the pointer | creates the next log file |\n\n*Details move on. Newer Delta tables can also let a catalog manage commits, and a coming Iceberg version replaces the manifest list.*",
      },
      {
        kind: "question",
        title: "Two writers, one number",
        body: "Two jobs append to the same Delta table at the same moment. The file names are shortened here.",
        widget: {
          type: "iv-trace",
          props: {
            title: "A race for version 8",
            frames: [
              {
                lanes: { lanes: [{ id: "log", label: "_delta_log", items: [{ id: "v6", label: "6.json" }, { id: "v7", label: "7.json" }] }, { id: "wa", label: "Job A", items: [{ id: "pa", label: "a.parquet" }] }, { id: "wb", label: "Job B", items: [{ id: "pb", label: "b.parquet" }] }] },
                note: "Both jobs started from version 7 and have written their data files. Now both try to create `8.json`, and A is a moment faster.",
                pick: { prompt: "Whose attempt is refused, because the file already exists? Tap that job's lane.", answer: "wb" },
              },
              {
                lanes: { items: { log: [{ id: "v6", label: "6.json" }, { id: "v7", label: "7.json" }, { id: "v8", label: "8.json", from: "pa" }] }, active: ["wb"], badges: { wa: "committed" } },
                note: "B is not finished. Its data file is fine, but the table has changed since B looked at it.",
                pick: { prompt: "Which log file must B read to see whether its own change still makes sense? Tap it.", answer: "v8" },
              },
              { lanes: { roles: { compare: ["v8"] }, badges: { wa: "committed", wb: "checks" } }, note: "Version 8 only added a file. B only adds one too, so there is no conflict." },
              {
                lanes: { items: { log: [{ id: "v6", label: "6.json" }, { id: "v7", label: "7.json" }, { id: "v8", label: "8.json" }, { id: "v9", label: "9.json", from: "pb" }] }, roles: { swap: ["v9"] }, badges: { wa: "committed", wb: "committed" } },
                note: "B commits as version 9. It did not have to write its data again.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer both picks.", hint: "Only one writer can create a file with a given name." },
        explanation: "This is **optimistic concurrency**: nobody locks the table, and each writer checks at the end. Had A *deleted* a file that B was rewriting, B's commit would fail with an error, and B would have to start over. Iceberg works the same way with its pointer: the swap is refused if the pointer has moved, and the writer tries again from the new state.",
      },
      {
        kind: "question",
        title: "An Iceberg commit, step by step",
        body: "Put the steps of an append to an Iceberg table in order (format versions 1 to 3).",
        question: {
          type: "order",
          items: ["Write the data files", "Write a manifest that lists those data files", "Write a manifest list for the new snapshot", "Write a new metadata file that includes the snapshot", "Ask the catalog to swap its pointer to that metadata file"],
          hint: "Each file is written after the files it points to.",
        },
        explanation: "From the bottom of the tree to the top. Until the last step no reader can find any of it, so a crash at any earlier point does no harm.",
      },
      {
        kind: "question",
        title: "Travel back",
        body: "A table starts as **S1** with files `f1` (4 rows) and `f2` (3 rows). Then someone deletes 1 row, which makes **S2**. Then 3 rows are appended, which makes **S3**.\n\nHow many rows does a query as of **S2** return?",
        widget: { type: "viz-lab", after: true, props: { sim: "table-snapshots", input: "4, 3", ops: [{ op: "delete", params: { file: "f1", rows: 1 } }, { op: "append", params: { rows: 3 } }], allow: ["read", "expire"], task: "Read as of **S1**, **S2** and **S3**. Then expire old snapshots and look at the choices again." } },
        question: { type: "number", answer: 6, unit: "rows", hint: "Start with 4 + 3 and apply only what had happened by S2." },
        explanation:
          "4 + 3 − 1 = **6**. Files never change, so an old list still gives the old answer. This is **time travel**, and in Spark SQL it reads almost the same for both formats:\n\n" +
          sql(`
-- Iceberg: a snapshot id
SELECT * FROM plays
  VERSION AS OF 10963874102873;
-- Delta: a version number
SELECT * FROM plays
  VERSION AS OF 2;
-- both
SELECT * FROM plays
  TIMESTAMP AS OF '2026-03-02';
`),
      },
      {
        kind: "explain",
        title: "Cleaning up",
        body:
          "Old snapshots keep old files alive, so storage grows with every update and compaction. Neither open-source project cleans data files on its own: you schedule it. Some managed platforms do it for you. The commands differ:\n\n**Iceberg** has two:\n\n- `expire_snapshots` drops snapshots older than **5 days** (it always keeps at least 1) and deletes the files that only they used.\n- `remove_orphan_files` deletes files older than **3 days** that the table's metadata does not mention, such as those of a crashed job.\n\n**Delta** has one, plus a habit:\n\n- `VACUUM` deletes files that left the table more than **7 days** ago, and orphans of that age too.\n- Log entries older than **30 days** are cleaned up on their own, when a checkpoint is written.\n\nThese are the defaults, and table settings can change them. To keep Delta files longer or shorter, set the table property `delta.deletedFileRetentionDuration`. Since Delta 4.1, the hours in `VACUUM ... RETAIN` are normally ignored in its favour.\n\n**Pitfall:** do not set these times very low. A job that is still running has files that no snapshot lists yet, and a long query may still read old ones. Clean them away and you break the job or the query.\n\n**Deletes** can work in two ways. **Copy-on-write** copies the rows that stay into a new file. **Merge-on-read** writes a small list of deleted rows, which readers apply. That makes deletes cheap and reads a little slower, until compaction tidies up.",
      },
      {
        kind: "question",
        title: "The version that is listed but gone",
        body: "A Delta table is compacted daily and `VACUUM` runs every night, both with default settings. `DESCRIBE HISTORY` still lists version 40 from ten days ago. Yet `SELECT * FROM plays VERSION AS OF 40` fails. Why?",
        question: {
          type: "choice",
          options: ["Its data files are deleted, only its log entry remains", "Compaction gave version 40 a new number", "Time travel only works with timestamps", "Its log entry has been deleted, so nothing is known"],
          answer: 0,
          feedback: {
            1: "Version numbers never change. Compaction adds a new version at the end.",
            2: "Both a version number and a timestamp work.",
            3: "The history still lists the version, so its log entry is there. That is kept for 30 days.",
          },
          hint: "Two different clocks run here: one for the log and one for the data files.",
        },
        explanation: "To travel to a version you need its log entry **and** its data files. The log is kept for 30 days, but files that left the table are vacuumed after 7. If you need 30 days of time travel, raise `delta.deletedFileRetentionDuration` and pay for the storage.",
      },
      {
        kind: "code",
        title: "Replay a log",
        body:
          "Here is a Delta-style log as a table. Each row says that a version added or removed a file.\n\n" +
          txt(`
log
 version | action | path | row_count
---------+--------+------+----------
 0       | add    | a    | 100
 1       | add    | b    | 40
 2       | add    | c    | 60
 3       | remove | b    | NULL
 3       | add    | d    | 35
 4       | add    | e    | 20
 5       | remove | a    | NULL
 ...
 5       | add    | f    | 215
`) +
          "\n(Version 5 is a compaction: it removes a, c, d and e, and adds f.)\n\nReturn `path` and `row_count` of the files that make up the table **as of version 3**. No path is ever added twice. Real readers do this with JSON files, and the idea is the same.",
        language: "sql",
        setup: `CREATE TABLE log (version INTEGER, action TEXT, path TEXT, row_count INTEGER);
INSERT INTO log VALUES (0,'add','a',100),(1,'add','b',40),(2,'add','c',60),(3,'remove','b',NULL),(3,'add','d',35),(4,'add','e',20),
 (5,'remove','a',NULL),(5,'remove','c',NULL),(5,'remove','d',NULL),(5,'remove','e',NULL),(5,'add','f',215);`,
        starter: `SELECT path, row_count
FROM log
WHERE action = 'add';
`,
        solution: `SELECT path, row_count
FROM log
WHERE action = 'add'
  AND version <= 3
  AND path NOT IN (
    SELECT path FROM log
    WHERE action = 'remove' AND version <= 3
  );
`,
        tests: [
          { id: "t1", description: "nothing from later versions", assertionCode: `const p = rows.map((r) => r.path);\nassert(!p.includes("e") && !p.includes("f"), "e and f were added after version 3, so they are not part of it yet");` },
          { id: "t2", description: "file b is gone", assertionCode: `const p = rows.map((r) => r.path);\nassert(!p.includes("b"), "Version 3 itself removed b, so b is no longer part of the table");` },
          { id: "t3", description: "files that were removed only later are there", assertionCode: `assertEqual(rows.map((r) => [r.path, r.row_count]).sort(), [["a", 100], ["c", 60], ["d", 35]], "Expected a, c and d. They are removed by version 5, but as of version 3 that has not happened yet");` },
        ],
        hints: ["Two conditions: the file was added by version 3, and it was not removed by version 3.", "The version limit is needed in both places, also in the subquery that looks for removals."],
      },
      {
        kind: "recap",
        points: [
          "A **table format** keeps a list of which files count. Data files are never edited.",
          "A **commit** is one atomic step: Iceberg swaps a pointer in a catalog, Delta creates the next numbered log file.",
          "Writers check at the end and retry if someone was faster (optimistic concurrency).",
          "**Time travel** reads an older list. It works as long as that list and its files are kept.",
          "Clean-up is your job: `expire_snapshots` and `remove_orphan_files` in Iceberg, `VACUUM` in Delta.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 8. Lake, warehouse, lakehouse ───────────────────────────────
  {
    id: "fnd-de-storage-8-lakehouse",
    title: "Lake, warehouse, lakehouse",
    summary: "Three ways to put storage, tables and engines together, what each is good at, and how to choose.",
    level: "Advanced",
    minutes: 12,
    xp: 90,
    steps: [
      {
        kind: "explain",
        title: "Three buildings for the same goods",
        body:
          "A city's transit agency has ticket taps, bus camera images and mechanics' notes. Where should they live?\n\n- A **data lake** is a big yard. Anything can be dropped off as it is: tables, logs, images. It is cheap **object storage** with files in open formats. Whoever comes to use something has to work out what it is.\n- A **data warehouse** is a staffed storehouse. Goods are checked at the door, labelled and shelved. You ask at the counter, in SQL. It is a managed database for analysis, traditionally with its own storage format. BigQuery, Snowflake and Redshift are examples.\n- A **lakehouse** puts the shelves and the door check into the yard. The files stay in your object storage in open formats. A table format, such as Iceberg or Delta, adds safe commits, schemas and time travel, and several engines can work on the same tables.\n\nThe door check has a name. A warehouse has **schema on write**: data must fit the table when it is stored. A plain lake has **schema on read**: files are stored as they are, and each reader decides how to interpret them.",
      },
      {
        kind: "question",
        title: "One bad record",
        body: "Three fares arrive. One was typed with a comma. Follow them into a warehouse table and into a plain lake.",
        widget: {
          type: "iv-trace",
          props: {
            title: "Checked at the door, or when read",
            frames: [
              {
                tables: { tables: [{ id: "in", title: "arriving", columns: ["tap", "fare"], rows: [{ id: "n1", cells: ["T1", "2.40"] }, { id: "n2", cells: ["T2", "2,40"] }, { id: "n3", cells: ["T3", "1.90"] }] }, { id: "wh", title: "warehouse", sub: "fare is DECIMAL", columns: ["tap", "fare"], rows: [] }, { id: "lk", title: "lake", sub: "a text file", columns: ["tap", "fare"], rows: [] }] },
                note: "The warehouse table says that `fare` is a decimal number with a point.",
                pick: { prompt: "Which arriving row does the warehouse refuse? Tap it.", answer: "n2" },
              },
              {
                tables: { rows: { wh: [{ id: "h1", cells: ["T1", 2.4] }, { id: "h3", cells: ["T3", 1.9] }], lk: [{ id: "l1", cells: ["T1", "2.40"] }, { id: "l2", cells: ["T2", "2,40"] }, { id: "l3", cells: ["T3", "1.90"] }] }, roles: { removed: ["n2"] }, badges: { n2: "refused" } },
                note: "The loading job set T2 aside and reported it. The lake took all three without a word.",
              },
              {
                tables: { tables: [{ id: "lk", title: "lake", sub: "read as numbers", columns: ["tap", "fare"], rows: [{ id: "l1", cells: ["T1", 2.4] }, { id: "l2", cells: ["T2", null] }, { id: "l3", cells: ["T3", 1.9] }] }], cells: [{ row: "l2", col: "fare", role: "removed" }] },
                note: "Weeks later a report reads the text as numbers. Here `2,40` turns into NULL, and SUM skips it: 4.30 instead of 6.70.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer the pick.", hint: "One of the fares is not written the way the table expects." },
        explanation: "Neither is always better. Schema on write finds the problem when it can still be fixed. Schema on read never turns data away, which suits raw copies. (How a bad value is handled depends on the tool: some give NULL, others stop with an error.) Many teams do both: they store the raw file first and check it on the way into the next table.",
      },
      {
        kind: "question",
        title: "The layers of a lakehouse",
        body: "A lakehouse is built from separate parts that can be swapped one by one. Put them in order, from the bottom to the top.",
        question: {
          type: "order",
          items: ["Object storage, such as S3", "Files in Parquet", "A table format, such as Iceberg", "A catalog that knows every table", "Engines, such as Spark or Trino"],
          hint: "Each layer uses the one below it. People work with the top one.",
        },
        explanation: "Storage holds bytes, files give them columns, the table format says which files count, the catalog finds tables by name and controls who may see them, and engines run queries. In a classic warehouse one product covers all five.",
      },
      {
        kind: "question",
        title: "Pay for storage and computing apart",
        body: "In a lakehouse, and in most cloud warehouses, storage and computers are billed **separately**. Computers can be switched off while the data stays.\n\nWith made-up prices: the agency stores **40 TB** at **20 dollars** per TB a month. Its cluster costs **6 dollars an hour** and runs **3 hours a day** for **30 days**.\n\nHow many dollars is the bill for the month?",
        question: { type: "number", answer: 1340, unit: "dollars", hint: "Add the storage for the month to the hours the cluster really ran." },
        explanation: "Storage: 40 × 20 = 800. Computing: 6 × 3 × 30 = 540. Together **1,340 dollars**. If the data lived on the cluster's own disks, the cluster could never be switched off, and 24 hours a day would cost 4,320 for computing alone.",
      },
      {
        kind: "question",
        title: "Choose for a small team",
        body: "Three analysts know SQL well. Their data is 200 GB of clean tables from a few business systems. Nobody wants to run servers or schedule file clean-ups. What fits best?",
        question: {
          type: "choice",
          options: ["A plain data lake with Parquet files", "A managed cloud warehouse", "A lakehouse the team runs itself", "One lake and one warehouse, kept in sync"],
          answer: 1,
          feedback: {
            0: "They would lose safe updates and have to manage files on their own.",
            2: "It works, but compaction, clean-up and a catalog are more work than this team wants.",
            3: "Two copies that must agree are more work, not less.",
          },
          hint: "Which option leaves the least for the team to operate?",
        },
        explanation: "Small, tidy, SQL only: a managed warehouse takes care of files, clustering and clean-up. The usual reasons for a lakehouse are huge amounts of data, several engines on the same tables, machine learning on raw files, or the wish to keep data in an open format.",
      },
      {
        kind: "question",
        title: "Choose for many tools",
        body: "The agency has 900 TB. Spark jobs clean camera data, a data science team trains models in Python, and analysts want SQL. All three need the **same** up-to-date tables, and updates must be safe. What fits best?",
        question: {
          type: "choice",
          options: ["A folder of CSV files everyone can read", "A separate copy of the tables for each team", "The row database behind the ticket machines", "Iceberg or Delta tables in object storage"],
          answer: 3,
          feedback: {
            0: "No safe updates, no column pruning and no statistics.",
            1: "Copies drift apart, and 900 TB is a lot to store three times.",
            2: "Heavy analysis would slow down the ticket machines, and a row layout suits it badly.",
          },
          hint: "One set of tables, several engines, safe commits.",
        },
        explanation: "One copy in an open table format, read by every engine: that is the case the lakehouse was made for. The borders are fading, though. Snowflake, BigQuery and Redshift can all work with Iceberg tables in object storage.",
      },
      {
        kind: "code",
        title: "Build the door check",
        body:
          "Write `check(records, schema)`, a small schema-on-write gate. `schema` maps each column to its Python type. Return two lists, `(accepted, rejected)`, each in the original order.\n\nA record is accepted only if it has **exactly** the schema's columns and every value has exactly that type.\n\n" +
          py(`
schema = {"tap": str, "fare": float}
a = {"tap": "T1", "fare": 2.4}
b = {"tap": "T2", "fare": "2,40"}
check([a, b], schema)   # ([a], [b])
`),
        language: "python",
        starter: `def check(records, schema):
    accepted = []
    rejected = []
    # same columns? and every value of the right type?
    return accepted, rejected
`,
        solution: `def check(records, schema):
    accepted = []
    rejected = []
    for r in records:
        ok = r.keys() == schema.keys() and all(type(r[c]) is t for c, t in schema.items())
        (accepted if ok else rejected).append(r)
    return accepted, rejected
`,
        tests: [
          { id: "t1", description: "a wrong type is rejected, not lost", assertionCode: `_s = {"tap": str, "fare": float}\n_a = {"tap": "T1", "fare": 2.4}\n_b = {"tap": "T2", "fare": "2,40"}\n_c = {"tap": "T3", "fare": 1.9}\n_ok, _bad = check([_a, _b, _c], _s)\nassert _ok == [_a, _c], f"T1 and T3 fit the schema, got {_ok}"\nassert _bad == [_b], f"T2 has a text as fare and must be in the rejected list, got {_bad}"` },
          { id: "t2", description: "missing and extra columns", assertionCode: `_s = {"tap": str, "fare": float}\n_m = {"tap": "T1"}\n_x = {"tap": "T2", "fare": 2.4, "note": "hi"}\n_ok, _bad = check([_m, _x], _s)\nassert _ok == [], f"one record lacks fare and one has an extra column, so none is accepted: got {_ok}"\nassert _bad == [_m, _x], f"expected both in the rejected list, got {_bad}"` },
          { id: "t3", description: "NULL and True are not numbers here", assertionCode: `_s = {"tap": str, "count": int}\n_n = {"tap": "T1", "count": None}\n_t = {"tap": "T2", "count": True}\n_g = {"count": 3, "tap": "T3"}\n_ok, _bad = check([_n, _t, _g], _s)\nassert _ok == [_g], f"only T3 has a real int (column order does not matter). isinstance(True, int) is True in Python, so compare the type itself: got {_ok}"\nassert _bad == [_n, _t], f"expected T1 and T2 in the rejected list, got {_bad}"` },
        ],
        hints: ["Compare the columns first: `r.keys() == schema.keys()` ignores their order.", "`type(value) is t` is stricter than `isinstance`, which counts True as an int."],
      },
      {
        kind: "recap",
        points: [
          "**Lake**: any file, open formats, cheap, checked by the reader (schema on read).",
          "**Warehouse**: managed tables and SQL, checked at the door (schema on write).",
          "**Lakehouse**: a table format and a catalog on top of the lake, shared by several engines.",
          "Separate storage and computing means you pay for machines only while they run.",
          "Small team, tidy tables: a managed warehouse. Huge data and many tools: open tables.",
        ],
      },
    ],
  },
];
