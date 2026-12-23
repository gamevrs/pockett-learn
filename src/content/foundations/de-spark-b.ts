import type { ConceptLesson } from "../../learn/types.ts";

/** Fenced blocks for lesson prose. */
const py = (code: string) => "~~~python\n" + code.trim() + "\n~~~";
const txt = (code: string) => "~~~\n" + code.replace(/^\n+|\n+$/g, "") + "\n~~~";

/** The plan of the hotel query in lesson 8: data flows from the scans at the bottom to the total at the top. */
const PLAN_NODES = {
  before: [
    { id: "total", label: "Total", x: 50, y: 8 },
    { id: "filter", label: "Oslo only", x: 50, y: 34 },
    { id: "join", label: "Join", x: 50, y: 60 },
    { id: "bookings", x: 18, y: 90 },
    { id: "hotels", x: 82, y: 90 },
  ],
  after: [
    { id: "total", label: "Total", x: 50, y: 8 },
    { id: "join", label: "Join", x: 50, y: 34 },
    { id: "bookings", x: 18, y: 90 },
    { id: "filter", label: "Oslo only", x: 82, y: 60 },
    { id: "hotels", x: 82, y: 90 },
  ],
};

/** Lessons 8 to 14 of "Spark": the optimizer, memory, failures, Python functions, streaming, sizing, the Spark UI. Checked against Spark 4.3. */
export const deSparkLessonsB: ConceptLesson[] = [
  // ─────────────────────────────── 8. Catalyst and Tungsten ───────────────────────────────
  {
    id: "fnd-de-spark-8-catalyst-tungsten",
    title: "Catalyst and Tungsten",
    summary: "How Spark rewrites your query, how to read the plan it ends up with, and why DataFrames beat hand-written loops.",
    level: "Advanced",
    minutes: 14,
    xp: 90,
    steps: [
      {
        kind: "explain",
        title: "The travel agent",
        body: "You tell a travel agent: \"Oslo, then Bergen, back on Sunday.\" You say **what** you want. The agent knows the timetables, swaps two legs, and hands you a trip that is cheaper than the one you had in mind.\n\nA DataFrame or SQL query is also a wish, not a recipe. **Catalyst**, Spark's optimizer, turns it into a plan in four steps:\n\n1. **Parsed plan:** your query as a tree of operations.\n2. **Analyzed plan:** names and types are checked against the real tables.\n3. **Optimized plan:** the tree is rewritten by rules, so that the result is the same with less work.\n4. **Physical plan:** for each operation, a concrete way to do it, such as a broadcast or a sort-merge join.\n\nThe same optimizer sits behind the DataFrame API and Spark SQL. Use whichever reads better: equal queries get equal plans.",
      },
      {
        kind: "question",
        title: "Move the filter",
        body: "A hotel chain wants the revenue of its Oslo hotels. The query joins a million bookings with 5,000 hotels, keeps Oslo, and adds up. Follow the tree from the bottom to the top. (The row counts are made up.)",
        widget: {
          type: "iv-trace",
          props: {
            title: "Rewriting a plan",
            frames: [
              {
                graph: {
                  directed: true,
                  nodes: PLAN_NODES.before,
                  edges: [["bookings", "join"], ["hotels", "join"], ["join", "filter"], ["filter", "total"]],
                  active: ["filter"],
                },
                vars: { "join reads": "1,000,000 + 5,000", "join returns": "1,000,000" },
                note: "As written: join everything, then throw away 99% of it. The filter uses only `city`, a column of the hotels table.",
                pick: { prompt: "Where could the filter work much earlier? Tap the table it can sit on.", answer: "hotels" },
              },
              {
                graph: {
                  directed: true,
                  nodes: PLAN_NODES.after,
                  edges: [["bookings", "join"], ["hotels", "filter"], ["filter", "join"], ["join", "total"]],
                  roles: { swap: ["filter"] },
                },
                vars: { "join reads": "1,000,000 + 50", "join returns": "10,000" },
                note: "**Predicate pushdown**: the filter now sits right above hotels. The result is the same, and the join gets 50 hotels instead of 5,000.",
              },
              {
                graph: { roles: { compare: ["bookings", "hotels"] } },
                vars: { "read from bookings": "hotel, price", "read from hotels": "hotel, city" },
                note: "**Column pruning**: only 4 columns are used anywhere above, so the scans read only those. Parquet stores columns apart, so the rest is never touched.",
              },
              {
                graph: { roles: { found: ["join"] }, badges: { join: "copy 50" } },
                vars: { "read from bookings": "hotel, price", "read from hotels": "hotel, city" },
                note: "Last, the physical plan. The hotels side is tiny now, so Spark picks a broadcast join. The bookings are not shuffled.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Tap the table the filter can move to.", hint: "Which table has the column the filter needs?" },
        explanation: "One rewrite makes the next one possible: the pushed filter made the table small enough to broadcast. You could write the filter early yourself, but you do not have to.",
      },
      {
        kind: "explain",
        title: "Reading a physical plan",
        body: "`df.explain()` prints the physical plan. Start at the bottom, where the files are read, and follow the lines up. Here is the hotel query, shortened, with a filter on a partition column added:\n\n" +
          txt(`
HashAggregate [sum(price)]
+- Exchange SinglePartition
 +- HashAggregate [partial_sum(price)]
  +- BroadcastHashJoin [hotel]
   :- FileScan parquet bookings
   :   PartitionFilters:
   :     [day = 2026-03-02]
   :   PushedFilters:
   :     [IsNotNull(hotel)]
   :   ReadSchema:
   :     struct<hotel, price>
   +- BroadcastExchange
    +- FileScan parquet hotels
        PushedFilters:
          [EqualTo(city,Oslo)]
        ReadSchema:
          struct<hotel, city>
`) +
          "\n\n| Look for | It tells you |\n| --- | --- |\n| `ReadSchema` | which columns are read |\n| `PartitionFilters` | which folders are skipped completely |\n| `PushedFilters` | conditions handed to the file reader, which can skip parts of files |\n| `Exchange` | a shuffle (`BroadcastExchange` is a copy for every executor) |\n| the join's name | how it joins |\n\n`explain(\"formatted\")` prints the same with one block of details per step. A real plan starts with a line `AdaptiveSparkPlan isFinalPlan=false`: Spark may still change it while the query runs.",
      },
      {
        kind: "question",
        title: "A filter that can't move",
        body: "The column `nights` is stored in Parquet, which keeps the smallest and largest value of each block. Two filters keep the same rows:\n\n" +
          py(`
# A
stays.filter(F.col("nights") > 7)

# B
stays.filter(F.col("nights") + 1 > 8)
`) +
          "\n\nWhich of them lets the reader skip blocks?",
        question: {
          type: "choice",
          options: ["Only A", "Only B", "Both, Catalyst sees they are equal", "Neither, a filter always runs after the read"],
          answer: 0,
          feedback: {
            1: "The file knows the range of `nights`, not of `nights + 1`.",
            2: "Catalyst rewrites a lot, but it does not solve this sum for `nights`.",
            3: "That would be true for a CSV file with no statistics. Parquet has them.",
          },
          hint: "A pushed filter has to be of the form column, comparison, constant.",
        },
        explanation: "In Spark 4.3 the plan of A shows `PushedFilters: [IsNotNull(nights), GreaterThan(nights,7)]`, and that of B only `[IsNotNull(nights)]`. Keep the bare column on one side. The same goes for functions around a column, such as `F.upper(\"city\") == \"OSLO\"`.",
      },
      {
        kind: "question",
        title: "The four plans",
        body: "`df.explain(True)` prints all four plans. Put them in order, from your code to what runs.",
        question: {
          type: "order",
          items: ["Parsed: the query as a tree", "Analyzed: columns and types are looked up", "Optimized: filters pushed down, unused columns dropped", "Physical: broadcast or sort-merge, and where to shuffle"],
          hint: "Spark must know what a column is before it can move a filter on it.",
        },
        explanation: "The first two are about meaning, the third about less work, the fourth about how to do it. Adaptive execution (lesson 7) then goes back to the last two while the query runs.",
      },
      {
        kind: "explain",
        title: "Tungsten: close to the metal",
        body: "The plan is good. Now it has to run fast on each core. That part of Spark is called **Tungsten**, and it rests on two ideas.\n\n**Rows as bytes.** A row held as ordinary Java objects takes 2 to 5 times the space of its data, and Java's garbage collector, which clears unused memory, has to look after each object. Tungsten packs a row into one block of bytes. It can compare, hash and sort those blocks without unpacking them.\n\n**One loop instead of many calls.** The simple way to run a plan is to have each step ask the step below for the next row, over and over: millions of small calls. **Whole-stage code generation** writes a small Java program for your query, in which filtering, picking columns and adding up are one tight loop, and compiles it while the query runs.\n\nIn a plan, a star with a number marks steps that were melted into one such loop. (If the plan starts with `AdaptiveSparkPlan`, the stars only show up in the final plan.)\n\n" +
          txt(`
*(1) HashAggregate [partial_sum(price)]
+- *(1) Filter (nights > 7)
   +- *(1) ColumnarToRow
`) +
          "\n\nYou get all this only for work Spark understands: columns, built-in functions, SQL. Code inside a Python function, or a lambda on an RDD (Spark's older, lower-level API), is a closed box for both Catalyst and Tungsten.",
      },
      {
        kind: "question",
        title: "Read the evidence",
        body: "A table has 80 columns. Your query uses 3, but it is slow and you suspect that Spark reads all of them. Which line of the plan settles it?",
        question: {
          type: "choice",
          options: ["`Exchange hashpartitioning(...)`", "`PartitionFilters: [...]`", "`ReadSchema: struct<...>`", "`HashAggregate(keys=[...])`"],
          answer: 2,
          feedback: {
            0: "That shows a shuffle, not what was read.",
            1: "That is about which folders are skipped: rows, not columns.",
            3: "It names the columns of one step, but not what came off the disk.",
          },
          hint: "Look at the step that touches the files.",
        },
        explanation: "`ReadSchema` lists the columns that are really read. If it shows all 80, something above needs them. Usual suspects are a `select(\"*\")` before a `distinct()` or a write, or a Python function that takes the whole row.",
      },
      {
        kind: "code",
        title: "Write an optimizer rule",
        body: "Write predicate pushdown for tiny plans, in plain Python. A plan is a nested tuple:\n\n" +
          py(`
plan = ("filter", "city", "Oslo",
        ("join",
         ("scan", "bookings"),
         ("scan", "hotels")))
columns = {
    "bookings": ["hotel", "price"],
    "hotels": ["hotel", "city"],
}

push_down(plan, columns)
# ("join",
#  ("scan", "bookings"),
#  ("filter", "city", "Oslo",
#   ("scan", "hotels")))
`) +
          "\n\nThe input is always a filter above a join of two scans. If the filter's column is in the left or right table, put the filter directly on that scan. If **both** tables have the column, it is the join key: filter both sides. If neither has it, return the plan unchanged.",
        language: "python",
        starter: `def push_down(plan, columns):
    _, column, value, join = plan
    _, left, right = join
    # left and right are ("scan", table_name)
    return None
`,
        solution: `def push_down(plan, columns):
    _, column, value, join = plan
    _, left, right = join
    in_left = column in columns[left[1]]
    in_right = column in columns[right[1]]
    if not in_left and not in_right:
        return plan
    if in_left:
        left = ("filter", column, value, left)
    if in_right:
        right = ("filter", column, value, right)
    return ("join", left, right)
`,
        setup: `_COLS = {"bookings": ["hotel", "price"], "hotels": ["hotel", "city"]}
_JOIN = ("join", ("scan", "bookings"), ("scan", "hotels"))
`,
        tests: [
          { id: "t1", description: "a column of the right table", assertionCode: `_r = push_down(("filter", "city", "Oslo", _JOIN), _COLS)\nassert _r == ("join", ("scan", "bookings"), ("filter", "city", "Oslo", ("scan", "hotels"))), f"the filter belongs on hotels, got {_r}"` },
          { id: "t2", description: "a column of the left table", assertionCode: `_r = push_down(("filter", "price", 90, _JOIN), _COLS)\nassert _r == ("join", ("filter", "price", 90, ("scan", "bookings")), ("scan", "hotels")), f"the filter belongs on bookings, got {_r}"` },
          { id: "t3", description: "the join key filters both sides", assertionCode: `_r = push_down(("filter", "hotel", "H7", _JOIN), _COLS)\nassert _r == ("join", ("filter", "hotel", "H7", ("scan", "bookings")), ("filter", "hotel", "H7", ("scan", "hotels"))), f"both tables have the column hotel, and rows with another hotel can never match, so filter both. Got {_r}"` },
          { id: "t4", description: "nothing to push", assertionCode: `_p = ("filter", "stars", 5, _JOIN)\n_r = push_down(_p, _COLS)\nassert _r == _p, f"no table has the column stars, so the plan must stay as it is, got {_r}"` },
        ],
        hints: ["`columns[left[1]]` is the list of columns of the left table.", "Work out `in_left` and `in_right` first. Then wrap one side, both, or none, and return a new join."],
      },
      {
        kind: "recap",
        points: [
          "You describe the result. **Catalyst** finds the way: parsed, analyzed, optimized, physical.",
          "It pushes filters down, drops unused columns and picks the joins.",
          "In a plan check `ReadSchema`, `PartitionFilters`, `PushedFilters`, `Exchange` and the join's name.",
          "Keep the bare column on one side of a filter, or it cannot be pushed.",
          "**Tungsten** packs rows into bytes and compiles whole stages into one loop.",
          "Python functions and RDD lambdas are closed boxes for both.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 9. Memory ───────────────────────────────
  {
    id: "fnd-de-spark-9-memory-caching",
    title: "Memory, spill and caching",
    summary: "How an executor divides its memory, what happens when it runs out, and when keeping data pays off.",
    level: "Advanced",
    minutes: 14,
    xp: 90,
    steps: [
      {
        kind: "explain",
        title: "One workbench, two uses",
        body: "A workbench has a shelf at the back. You use the bench to work, and the shelf to keep things you will need again. When the shelf is empty you spread out over it. When a big piece comes in, you clear part of the shelf.\n\nThe memory of an executor (`spark.executor.memory`, 1 GB unless you set it) works like that:\n\n| Part | Size by default | Used for |\n| --- | --- | --- |\n| Reserved | 300 MB | Spark itself |\n| **Unified memory** | 60% of the rest | the bench: **execution** (sorts, joins, aggregations) and **storage** (cached data) together |\n| User memory | 40% of the rest | your own objects, Spark's bookkeeping |\n\nInside unified memory each side may use what the other leaves free. Half of it is protected storage: when execution needs room it can push cached data out, but only until storage is down to that half. Storage can never push execution out.\n\nAll tasks running on the executor share this space. With 5 cores, each task gets about a fifth.",
      },
      {
        kind: "question",
        title: "Do the sum",
        body: "An executor has 8 GB, which is 8,192 MB. How many MB is its unified memory with default settings? Round to whole MB.",
        question: { type: "number", answer: 4735, tolerance: 1, unit: "MB", hint: "First take off the 300 MB, then take 60%." },
        explanation: "(8,192 − 300) × 0.6 = 4,735.2, so about **4,735** MB. With 4 cores that is roughly 1.2 GB per task, a good deal less than \"I gave it 8 GB\" suggests.",
      },
      {
        kind: "question",
        title: "The bench gets crowded",
        body: "An executor has 8 GB of unified memory. A table of meter readings is cached, one block per day, 1 GB each. Then a big sort arrives.",
        widget: {
          type: "iv-trace",
          props: {
            title: "A sort needs room",
            frames: [
              {
                lanes: {
                  lanes: [
                    { id: "st", label: "Cached", sub: "storage", items: [{ id: "d1", label: "Mon" }, { id: "d2", label: "Tue" }, { id: "d3", label: "Wed" }, { id: "d4", label: "Thu" }, { id: "d5", label: "Fri" }, { id: "d6", label: "Sat" }] },
                    { id: "ex", label: "Sorting", sub: "execution", items: [] },
                    { id: "fr", label: "Free", items: [{ id: "f1", label: "1 GB" }, { id: "f2", label: "1 GB" }] },
                    { id: "di", label: "Disk", items: [] },
                  ],
                },
                note: "6 GB cached, 2 GB free. Storage went past its half, which is fine as long as nobody else needs the space.",
              },
              {
                lanes: { items: { ex: [{ id: "f1", label: "sort" }, { id: "f2", label: "sort" }], fr: [] }, roles: { swap: ["f1", "f2"] } },
                note: "The sort needs 4 GB. It takes the 2 free ones. Two more must come from the cache, where Mon was used longest ago.",
                pick: { prompt: "Which cached day leaves first? Tap it.", answer: "d1" },
              },
              {
                lanes: {
                  items: { st: [{ id: "d3", label: "Wed" }, { id: "d4", label: "Thu" }, { id: "d5", label: "Fri" }, { id: "d6", label: "Sat" }], ex: [{ id: "f1", label: "sort" }, { id: "f2", label: "sort" }, { id: "x3", label: "sort" }, { id: "x4", label: "sort" }], di: [{ id: "d1", label: "Mon" }, { id: "d2", label: "Tue" }] },
                  roles: { swap: ["x3", "x4"], removed: ["d1", "d2"] },
                  badges: { st: "4 GB: protected" },
                },
                note: "Mon and Tue move to disk: least recently used first. The cache is now at half of the memory, and that half is safe.",
              },
              {
                lanes: {
                  items: { ex: [{ id: "x5", label: "sort" }, { id: "x6", label: "sort" }], di: [{ id: "d1", label: "Mon" }, { id: "d2", label: "Tue" }, { id: "f1", label: "run 1" }, { id: "f2", label: "run 1" }, { id: "x3", label: "run 1" }, { id: "x4", label: "run 1" }], fr: [{ id: "g1", label: "1 GB" }, { id: "g2", label: "1 GB" }] },
                  roles: { swap: ["x5", "x6"], compare: ["f1", "f2", "x3", "x4"] },
                },
                note: "The sort needs still more, and nothing can be pushed out. So it writes its 4 GB, already sorted, to disk and starts again with an empty bench. That is a **spill**.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Tap the day that leaves the cache first.", hint: "The cache drops the block that was used longest ago." },
        explanation: "A cached DataFrame that is pushed out goes to disk by default. A cached RDD is simply dropped, and computed again when somebody needs it.",
      },
      {
        kind: "explain",
        title: "Spill is slow, not fatal",
        body: "A sort, join or aggregation that runs out of memory writes sorted pieces to local disk, and merges them at the end. The result is right. It costs extra writing and reading, and turning rows into bytes and back. The Spark UI shows it as **Spill (Memory)**, the size of the data in memory, and **Spill (Disk)**, its smaller size on disk.\n\nSome things cannot spill and end in an **out-of-memory error** instead:\n\n- a broadcast table that is too big;\n- `collect()` or `toPandas()` in the driver;\n- one huge group that must be held as a whole: `collect_list`, or a pandas function per group.\n\nThe first cure for spill is not more memory, but **smaller pieces**: more shuffle partitions, so each task has less to sort. Then look for skew. Only then think of bigger executors, or fewer cores per executor so that fewer tasks share the bench.",
      },
      {
        kind: "question",
        title: "Every task spills",
        body: "After a shuffle of 600 GB, all 200 tasks spill to disk. Their sizes are nearly equal, about 3 GB each. What is the best first step?",
        question: {
          type: "choice",
          options: ["Cache the input before the join", "Salt the key on both sides", "Turn off spilling in the settings", "Use about 4,000 shuffle partitions"],
          answer: 3,
          feedback: {
            0: "The cache takes memory from the same bench, so this could add to the spill.",
            1: "Salting helps when a few tasks are far bigger than the rest. Here all are equal.",
            2: "Spilling is what keeps the job alive. There is no switch for it.",
          },
          hint: "How big would one piece be if you cut the 600 GB finer?",
        },
        explanation: "600 GB / 4,000 is about 150 MB per task, which fits in memory easily. The default of 200 partitions does not grow with your data, and adaptive execution does not cut partitions that are all equally large.",
      },
      {
        kind: "explain",
        title: "Caching",
        body: "Each action runs its plan from the start. If you use the same intermediate result several times, tell Spark to keep it:\n\n" +
          py(`
clean = (readings
    .filter("kwh >= 0")
    .join(meters, "meter"))

# only a wish: nothing is stored yet
clean.cache()

# the first action fills the cache
clean.count()

# later ones read from it
clean.groupBy("street").sum().show()

# give the memory back
clean.unpersist()
`) +
          "\n\n`cache()` is short for `persist()` with the default level. For a DataFrame that is **memory and disk**: what does not fit goes to local disk. For an RDD it is memory only. Other levels, such as `StorageLevel.DISK_ONLY`, are passed to `persist`.\n\n**Cache when** a result is expensive **and** used more than once: several reports from one cleaned table, or an algorithm that loops over the same data.\n\n**Don't cache** a table you read once, or \"to be safe\". Caching costs time to fill, and takes memory from your joins. And if the table does not fit and half of it lands on disk, reading the Parquet files again can be just as fast.",
      },
      {
        kind: "question",
        title: "Count the reads",
        body: "The whole table fits in the cache:\n\n" +
          py(`
clean = readings.filter("kwh >= 0")
clean.cache()
a = clean.count()
clean.write.parquet("clean/")
elm = clean.filter("street = 'Elm'")
b = elm.count()
`) +
          "\n\nHow many times does Spark read the `readings` files?",
        question: { type: "number", answer: 1, hint: "Which action fills the cache, and what do the later ones read?" },
        explanation: "**Once.** `count()` reads the files and fills the cache. The write and the second count start from the cached rows. Without `cache()` it would be 3. Note that `count()` had to go through **all** partitions: after a `show()` only the first few would be cached.",
      },
      {
        kind: "code",
        title: "Sort more than fits",
        body: "Write what a spilling sort does, in plain Python. `spill_sort(rows, limit)` may hold at most `limit` rows on the bench:\n\n1. Take rows in order. When the bench holds `limit` rows, sort them and store them as a **run** (that is the spill).\n2. At the end, sort what is left on the bench. It is the last run.\n3. Merge all runs into one sorted list. `heapq.merge(*runs)` does this and looks only at the front of each run.\n\nReturn `(sorted_rows, runs)`.\n\n" +
          py(`
spill_sort([5, 1, 4, 2, 3], 2)
# ([1, 2, 3, 4, 5],
#  [[1, 5], [2, 4], [3]])
`),
        language: "python",
        starter: `import heapq

def spill_sort(rows, limit):
    runs = []
    bench = []
    for row in rows:
        bench.append(row)
        # bench full? store it as a sorted run and start again
    return sorted(rows), runs
`,
        solution: `import heapq

def spill_sort(rows, limit):
    runs = []
    bench = []
    for row in rows:
        bench.append(row)
        if len(bench) == limit:
            runs.append(sorted(bench))
            bench = []
    if bench:
        runs.append(sorted(bench))
    return list(heapq.merge(*runs)), runs
`,
        tests: [
          { id: "t1", description: "the example", assertionCode: `_s, _runs = spill_sort([5, 1, 4, 2, 3], 2)\nassert _runs == [[1, 5], [2, 4], [3]], f"runs are sorted groups of 2, plus the last row on its own. Got {_runs}"\nassert _s == [1, 2, 3, 4, 5], f"got {_s}"` },
          { id: "t2", description: "everything fits: one run", assertionCode: `_s, _runs = spill_sort([3, 1, 2], 10)\nassert _runs == [[1, 2, 3]] and _s == [1, 2, 3], f"the bench is never full, so there is one run: got {_runs}"` },
          { id: "t3", description: "no run is above the limit, and no row is lost", assertionCode: `_rows = [(i * 7919) % 1000 for i in range(1000)]\n_s, _runs = spill_sort(_rows, 64)\nassert _s == sorted(_rows), "the merged rows must be all the rows, in order"\nassert len(_runs) == 16 and max(len(r) for r in _runs) == 64, f"1000 rows with a bench of 64 make 16 runs of at most 64, got {[len(r) for r in _runs]}"` },
          { id: "t4", description: "an exact multiple leaves no empty run", assertionCode: `_s, _runs = spill_sort([4, 3, 2, 1], 2)\nassert _runs == [[3, 4], [1, 2]], f"expected [[3, 4], [1, 2]], got {_runs}. Is there an empty run at the end?"\nassert spill_sort([], 5) == ([], []), "no rows, no runs"` },
        ],
        hints: ["When `len(bench) == limit`, append `sorted(bench)` to `runs` and make `bench` a new empty list.", "After the loop, store the rest only if there is one. Then `list(heapq.merge(*runs))`."],
      },
      {
        kind: "recap",
        points: [
          "Unified memory is (executor memory − 300 MB) × 0.6, shared by execution and storage, and by all tasks.",
          "Execution can push cached data out, down to the protected half. Never the other way round.",
          "**Spill** means sorting in pieces through the disk: slow, but correct.",
          "Cure spill with more, smaller partitions first. Cure skew separately.",
          "`cache()` is lazy. It pays when a costly result is used several times.",
          "`collect()`, big broadcasts and giant groups cannot spill: they fail.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 10. Fault tolerance ───────────────────────────────
  {
    id: "fnd-de-spark-10-fault-tolerance",
    title: "Fault tolerance: lineage and retries",
    summary: "How Spark survives a machine that dies in the middle of a job, and what your code must do to survive with it.",
    level: "Advanced",
    minutes: 12,
    xp: 90,
    steps: [
      {
        kind: "explain",
        title: "Keep the recipe, not the cake",
        body: "A bakery loses one tray of cakes. It does not need spare cakes in a second building. It has the recipe and the flour, so it bakes that one tray again.\n\nOn a hundred machines, some machine is always about to fail. Spark's answer is the recipe too. A DataFrame remembers how it was made: which files, then which filter, then which join. This chain is its **lineage**. When a partition is lost, Spark runs the steps again, for **that partition only**.\n\nThis works because of two rules that you have to keep:\n\n- the input is still there and has not changed;\n- the steps give the same result when they run again.",
      },
      {
        kind: "question",
        title: "A machine disappears",
        body: "River sensors report water levels. The map stage has finished and left its shuffle files on the executors' disks. Now the reduce stage wants to fetch them.",
        widget: {
          type: "iv-trace",
          props: {
            title: "Losing an executor",
            frames: [
              {
                lanes: {
                  lanes: [
                    { id: "e1", label: "Exec 1", sub: "disk", items: [{ id: "m0", label: "map 0" }, { id: "m1", label: "map 1" }] },
                    { id: "e2", label: "Exec 2", sub: "disk", items: [{ id: "m2", label: "map 2" }] },
                    { id: "e3", label: "Exec 3", sub: "disk", items: [{ id: "m3", label: "map 3" }, { id: "m4", label: "map 4" }] },
                    { id: "rd", label: "Reduce", sub: "waiting", items: [{ id: "r0", label: "red 0" }, { id: "r1", label: "red 1" }] },
                  ],
                },
                note: "Each reduce task needs a share of **every** map output. The machine of Exec 2 is about to lose power.",
                pick: { prompt: "Which finished block will Spark have to make again? Tap it.", answer: "m2" },
              },
              {
                lanes: { roles: { removed: ["m2"] }, badges: { rd: "fetch failed" } },
                note: "Exec 2 is gone, and its shuffle file with it. The reduce tasks report a **fetch failure**.",
              },
              {
                lanes: {
                  lanes: [
                    { id: "e1", label: "Exec 1", sub: "disk", items: [{ id: "m0", label: "map 0" }, { id: "m1", label: "map 1" }, { id: "m2b", label: "map 2" }] },
                    { id: "e3", label: "Exec 3", sub: "disk", items: [{ id: "m3", label: "map 3" }, { id: "m4", label: "map 4" }] },
                    { id: "rd", label: "Reduce", sub: "waiting", items: [{ id: "r0", label: "red 0" }, { id: "r1", label: "red 1" }] },
                  ],
                  roles: { swap: ["m2b"] },
                },
                note: "The driver looks up the lineage and runs map 2 again, from the original file, on Exec 1. The other four stay as they are.",
              },
              {
                lanes: { items: { rd: [{ id: "r0", label: "red 0" }, { id: "r1", label: "red 1" }] }, roles: { found: ["r0", "r1"] } },
                note: "Everything is there again, so the reduce stage runs. The job took a little longer and nobody had to step in.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Tap the block that must be made again.", hint: "Shuffle files live on the local disk of the executor that wrote them." },
        explanation: "One lost map output costs one map task. In the Spark UI you see a stage with a second **attempt** (retry 1) and only a few tasks in it.",
      },
      {
        kind: "explain",
        title: "How often does it try?",
        body: "| What fails | What Spark does | Default |\n| --- | --- | --- |\n| A task | runs it again, often on another executor | 4 attempts, then the job fails |\n| Shuffle files are gone | runs the missing map tasks again | 4 attempts in a row per stage, then the job is aborted |\n| An executor | the cluster manager starts a new one | |\n| The driver | the application is lost and must be started again | |\n\nThe first limit is the setting `spark.task.maxFailures`. Retries help against bad luck: a lost machine, a network hiccup. They do not help against a bug. A row that breaks your code breaks it four times, and then the job fails with the last error.\n\n**A slow machine is not a failed one.** **Speculation** covers that case: Spark starts a second copy of a task that lags, and takes the first result. It is off by default. When on, it waits until 90% of the stage's tasks are done, and picks tasks slower than 3 times the median. It helps with sick machines, not with skew: the copy has just as many rows to read.",
      },
      {
        kind: "question",
        title: "A bad row",
        body: "One sensor row holds the text `n/a` where a number should be, and the cast fails. Default settings, running on a cluster. How many times is the task with that row tried in total before the job gives up?",
        question: { type: "number", answer: 4, hint: "`spark.task.maxFailures` counts all attempts, the first one too." },
        explanation: "**4** attempts: the first and three retries. All four hit the same row. When you see the same error on attempts 0, 1, 2 and 3, look for the bug, not for a broken machine.",
      },
      {
        kind: "question",
        title: "Side effects",
        body: "Each task sends a text message for every river above its alarm level:\n\n" +
          py(`
def alert(rows):
    for r in rows:
        send_sms(r.town, r.level)

danger.foreachPartition(alert)
`) +
          "\n\nA task sends 40 messages, and then its executor dies. What do the towns see?",
        question: {
          type: "choice",
          options: ["Some towns get no message", "Some towns get the message twice", "Every town gets exactly one message", "No town gets one, as the task is rolled back"],
          answer: 1,
          feedback: {
            0: "The task is run again and goes through all its rows, so nobody is left out.",
            2: "Spark guarantees that for its own results, not for what your code does outside.",
            3: "Spark cannot take back an SMS. It only throws away the task's own result.",
          },
          hint: "The retry starts from the first row of the partition.",
        },
        explanation: "The new attempt starts again, so the first 40 towns get a **second** message. Anything a task does to the outside world must be safe to repeat: use an ID the receiver can check, or write with an upsert (insert the row, or update it if the ID is already there). The same goes for counters (accumulators) updated inside a transformation: a retry can count twice. Files are safer: Spark's writers keep the files of failed attempts out of the result.",
      },
      {
        kind: "explain",
        title: "When the recipe is not enough",
        body: "**Steps that change their mind.** `rand()`, the current time, or a call to a web service can give another answer the second time. If half of the reduce tasks saw the first answer and half the second, rows can be lost or doubled. Give `rand` a seed, and avoid splitting rows by a random number when you can. Since version 4.2, Spark compares checksums of shuffle data after a retry. When they differ, it runs the later stages again, or fails the job if it cannot.\n\n**A recipe that got too long.** An algorithm that loops 200 times builds a lineage of 200 steps. Losing one partition late means running all of them again, and planning gets slow. A **checkpoint** saves the data to reliable storage and forgets the recipe:\n\n" +
          py(`
sc = spark.sparkContext
sc.setCheckpointDir("s3://bucket/tmp/")
df = df.checkpoint()
`) +
          "\n\nThat is different from `cache()`. A cache lives on the executors, dies with them, and keeps the lineage for that case.",
      },
      {
        kind: "question",
        title: "In order",
        body: "An executor dies while a reduce stage is running. Put the events in order.",
        question: {
          type: "order",
          items: ["A reduce task cannot fetch a shuffle file", "The driver marks the outputs of that executor as lost", "Only the lost map tasks run again", "The reduce tasks that were not finished run", "The job returns its normal result"],
          hint: "The reduce tasks cannot go on before the missing input is back.",
        },
        explanation: "Reduce tasks that had already finished are kept. Spark repeats as little as it can.",
      },
      {
        kind: "code",
        title: "Write the retry rule",
        body: "Write the driver's rule in plain Python. `run_stage(tasks, max_failures=4)` gets a list of functions. Call each with its attempt number, starting at 0.\n\n- If it raises an exception, call it again with the next attempt number.\n- When **one** task has failed `max_failures` times, raise `JobFailed`. Failures of other tasks do not count towards it.\n\nReturn the list of results, in the order of the tasks. `JobFailed` is given.\n\n" +
          py(`
def shaky(attempt):
    if attempt < 2:
        raise OSError("disk")
    return "ok"

run_stage([lambda a: 1, shaky])
# [1, "ok"]
`),
        language: "python",
        setup: `class JobFailed(Exception):
    pass
`,
        starter: `def run_stage(tasks, max_failures=4):
    results = []
    for task in tasks:
        # call task(0); if it fails, task(1), and so on
        pass
    return results
`,
        solution: `def run_stage(tasks, max_failures=4):
    results = []
    for task in tasks:
        for attempt in range(max_failures):
            try:
                results.append(task(attempt))
                break
            except Exception as err:
                if attempt == max_failures - 1:
                    raise JobFailed(str(err))
    return results
`,
        tests: [
          { id: "t1", description: "a task that works the third time", assertionCode: `def _shaky(a):\n    if a < 2:\n        raise OSError("disk")\n    return "ok"\ntry:\n    _r = run_stage([lambda a: 1, _shaky])\nexcept OSError:\n    assert False, "a failed attempt must be tried again, not end the stage"\nassert _r == [1, "ok"], f"expected [1, 'ok'], got {_r}"` },
          { id: "t2", description: "a bug fails four times, then the job", assertionCode: `_seen = []\ndef _bug(a):\n    _seen.append(a)\n    raise ValueError("n/a")\n_ok = False\ntry:\n    run_stage([_bug])\nexcept JobFailed:\n    _ok = True\nexcept ValueError:\n    pass\nassert _ok, "after 4 failures of one task, raise JobFailed"\nassert _seen == [0, 1, 2, 3], f"4 attempts in total, numbered from 0: got {_seen}"` },
          { id: "t3", description: "failures of different tasks are not added up", assertionCode: `def _once(a):\n    if a == 0:\n        raise OSError("net")\n    return a\ntry:\n    _r = run_stage([_once] * 10)\nexcept Exception as e:\n    assert False, f"ten tasks that each fail once are fine, but got {type(e).__name__}"\nassert _r == [1] * 10, f"each task works at attempt 1, got {_r}"` },
          { id: "t4", description: "another limit, and falsy results", assertionCode: `_calls = []\ndef _none(a):\n    _calls.append(a)\n    return None\n_r = run_stage([_none, lambda a: 0], max_failures=1)\nassert _r == [None, 0] and _calls == [0], f"None and 0 are good results, not failures: got {_r} after attempts {_calls}"` },
        ],
        hints: ["Inside the loop over tasks, loop `for attempt in range(max_failures)` with a `try` around the call.", "After a success, `break`. In the `except`, raise `JobFailed` only on the last attempt."],
      },
      {
        kind: "recap",
        points: [
          "**Lineage** is the recipe of a DataFrame. Lost partitions are computed again from it.",
          "A task gets 4 attempts by default. A bug fails all of them.",
          "Lost shuffle files make Spark run the missing map tasks again.",
          "Anything a task does outside Spark can happen twice. Make it safe to repeat.",
          "**Speculation** is off by default and helps with slow machines, not with skew.",
          "A **checkpoint** cuts a long lineage. A cache does not.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 11. UDFs ───────────────────────────────
  {
    id: "fnd-de-spark-11-python-udfs",
    title: "Python functions and the JVM boundary",
    summary: "What a UDF costs, what Arrow changes, and why a built-in function is nearly always the better choice.",
    level: "Advanced",
    minutes: 13,
    xp: 90,
    steps: [
      {
        kind: "explain",
        title: "A translator in the next room",
        body: "A chef works quickly until a note arrives in a language he doesn't read. Each note has to go to a translator in the next room and come back.\n\nSpark's engine runs on the **JVM**, the Java virtual machine. PySpark is only a way to describe work: `df.filter(...)` in Python builds a plan, and the JVM does the filtering. Your Python program can sit idle while terabytes go by.\n\nThat changes with a **UDF**, a user-defined function written in Python:\n\n" +
          py(`
@udf("string")
def clean(code):
    return code.strip().upper()

parcels.select(clean("postcode"))
`) +
          "\n\nThe JVM cannot run Python. So each executor starts **Python worker** processes, and the rows have to go over to them and back.",
      },
      {
        kind: "question",
        title: "Over and back",
        body: "Four postcodes on one executor. First with a built-in function, then with a UDF.",
        widget: {
          type: "iv-trace",
          props: {
            title: "Who does the work?",
            lang: "python",
            frames: [
              {
                code: ["df.select(F.upper(\"code\"))  # built-in", "df.select(clean(\"code\"))    # UDF"],
                line: 1,
                lanes: {
                  lanes: [
                    { id: "jvm", label: "JVM", sub: "Spark", items: [{ id: "a", label: "ox1" }, { id: "b", label: "cb2" }, { id: "c", label: "le3" }, { id: "d", label: "yo4" }] },
                    { id: "pw", label: "Python", sub: "worker", items: [] },
                  ],
                },
                note: "You wrote both lines in Python. `F.upper` comes with Spark.",
                pick: { prompt: "Which program changes the letters for `F.upper`? Tap its row.", answer: "jvm" },
              },
              {
                line: 1,
                lanes: { items: { jvm: [{ id: "a", label: "OX1" }, { id: "b", label: "CB2" }, { id: "c", label: "LE3" }, { id: "d", label: "YO4" }] }, roles: { found: ["a", "b", "c", "d"] } },
                note: "The JVM does it, inside its compiled loop. No row leaves, and no Python worker is needed.",
              },
              {
                line: 2,
                lanes: { items: { jvm: [], pw: [{ id: "a", label: "ox1" }, { id: "b", label: "cb2" }, { id: "c", label: "le3" }, { id: "d", label: "yo4" }] }, roles: { swap: ["a", "b", "c", "d"] } },
                note: "Now the UDF. The JVM packs the values into bytes, sends them to the Python worker in batches, and Python unpacks them.",
              },
              {
                line: 2,
                lanes: { items: { pw: [{ id: "a", label: "OX1" }, { id: "b", label: "CB2" }, { id: "c", label: "le3" }, { id: "d", label: "yo4" }] }, roles: { compare: ["b"], sorted: ["a"] } },
                vars: { "Python calls": 2 },
                note: "Python calls `clean` once **per row**. For a billion rows, that is a billion calls.",
              },
              {
                line: 2,
                lanes: { items: { pw: [], jvm: [{ id: "a", label: "OX1" }, { id: "b", label: "CB2" }, { id: "c", label: "LE3" }, { id: "d", label: "YO4" }] }, roles: { swap: ["a", "b", "c", "d"] } },
                vars: { "Python calls": 4 },
                note: "The results are packed again and sent back. Same answer, two trips and four calls more.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Tap the program that runs the built-in function.", hint: "PySpark functions only describe the work." },
        explanation: "The language you write in does not matter for speed. What matters is **where** the work is done.",
      },
      {
        kind: "explain",
        title: "Three kinds of function",
        body: "| Kind | How rows travel | How your code is called |\n| --- | --- | --- |\n| Built-in, like `F.upper` or SQL | they don't | not at all |\n| Plain `@udf` | in batches, both ways | once per **row** |\n| `@pandas_udf` | in batches, both ways | once per **batch**, with a whole column of values |\n\n**Apache Arrow** is a shared memory format for columns. The JVM and Python can both read it, so packing and unpacking is cheap. Pandas UDFs always used it. Since **Spark 4.2** plain UDFs use it by default too (`spark.sql.execution.pythonUDF.arrow.enabled`). Before that, plain UDFs used Python's slower pickle format, unless you asked for Arrow.\n\n(There is also `@arrow_udf` since 4.1, which works like a pandas UDF on raw Arrow data.)\n\nWithin a batch, a pandas UDF works on the whole column at once, with fast library code instead of a Python loop:\n\n" +
          py(`
@pandas_udf("string")
def clean(c: pd.Series) -> pd.Series:
    return c.str.strip().str.upper()
`),
      },
      {
        kind: "question",
        title: "After the upgrade",
        body: "A team moves from Spark 3.5 to Spark 4.3 and changes no code. Their plain `@udf` now uses Arrow by default. Compared with a pandas UDF, what is still slow?",
        question: {
          type: "choice",
          options: ["Rows still travel one at a time", "Values still travel as pickled objects", "Python still calls the function once per row", "Results still go through the driver"],
          answer: 2,
          feedback: {
            0: "Rows travelled in batches even before Arrow.",
            1: "That was the old way. Arrow replaced it.",
            3: "The Python workers run on the executors. The driver never sees these rows.",
          },
          hint: "Arrow is about how data travels, not about what your function does with it.",
        },
        explanation: "Arrow makes the trip cheaper, but `@udf` still means a Python loop over single values. A pandas UDF gets rid of the loop, and a built-in function gets rid of the trip as well.",
      },
      {
        kind: "question",
        title: "Count the calls",
        body: "One partition has 1,000,000 rows. By default an Arrow batch holds at most 10,000 rows. Assume only this limit counts. How many times is a pandas UDF called for this partition?",
        question: { type: "number", answer: 100, hint: "One call per batch." },
        explanation: "1,000,000 / 10,000 = **100** calls, each with a series of 10,000 values. A plain UDF is called 1,000,000 times.",
      },
      {
        kind: "explain",
        title: "The closed box",
        body: "Speed is not the only cost. Catalyst cannot look inside a Python function:\n\n- `filter(is_local(\"postcode\"))` cannot be pushed into the Parquet reader, so all rows are read, sent to Python, and only then thrown away. In the plan, `PushedFilters` is empty and a step called `ArrowEvalPython` appears (`BatchEvalPython` for the pickle way).\n- Python workers use memory of their own, outside the JVM's share. Large batches can push an executor over its limit.\n\n**Pitfalls:**\n\n- A UDF gets `None` for NULL. `code.strip()` then fails, and with it the task.\n- Don't guard it from outside: `F.when(col.isNotNull(), clean(col))` does not promise that `clean` never sees NULL. Test for `None` **inside** the function.\n- Without a return type, `udf` assumes a string.\n\n**In what order to choose:** a built-in function, then a combination of built-ins (`F.when`, `F.regexp_replace`, `F.transform` for arrays), then a pandas UDF, and a plain UDF last.",
      },
      {
        kind: "question",
        title: "Replace the UDF",
        body: "This UDF removes all spaces from a postcode and makes it upper case. Write it with built-in functions, so that no row goes to Python.",
        question: {
          type: "blanks",
          language: "python",
          code: `# before
# @udf("string")
# def clean(code):
#     if code is None:
#         return None
#     return code.replace(" ", "").upper()

no_spaces = F.{{1}}(
    "postcode", {{2}}, "")
parcels.withColumn(
    "postcode", F.{{0}}(no_spaces))`,
          answers: [["upper"], ["regexp_replace"], ["\" \""]],
          options: ["upper", "regexp_replace", "\" \"", "udf", "trim", "\"\""],
          hint: "First replace the spaces with nothing, then change the case.",
        },
        explanation: "`F.trim` would only remove spaces at the two ends. Built-in functions also handle NULL for you: NULL in, NULL out. So the check for `None` is gone too.",
      },
      {
        kind: "code",
        title: "The body of a pandas UDF",
        body: "Inside a pandas UDF there is just pandas, so you can write and test this function without Spark. That is a good habit in real projects too.\n\nWrite `clean(codes)`. It gets a pandas Series of postcodes and returns a Series of the **same length**: without any spaces, in upper case. Missing values stay missing. Work on the whole column, without a loop.\n\n" +
          py(`
clean(pd.Series(
    [" ox1 2jd", "CB2 1tn ", None]))
# "OX12JD", "CB21TN", missing
`) +
          "\n\nTo use it in Spark you would only add `@pandas_udf(\"string\")` above it.",
        language: "python",
        packages: ["pandas"],
        starter: `import pandas as pd

def clean(codes: pd.Series) -> pd.Series:
    # codes.str has the text functions, for the whole column
    return codes
`,
        solution: `import pandas as pd

def clean(codes: pd.Series) -> pd.Series:
    return codes.str.replace(" ", "", regex=False).str.upper()
`,
        tests: [
          { id: "t1", description: "spaces and case", assertionCode: `_r = list(clean(pd.Series([" ox1 2jd", "CB2 1tn "])))\nassert _r == ["OX12JD", "CB21TN"], f"remove the spaces in the middle too: expected ['OX12JD', 'CB21TN'], got {_r}"` },
          { id: "t2", description: "missing values stay missing", assertionCode: `try:\n    _r = clean(pd.Series(["le3", None, "yo4"]))\nexcept AttributeError:\n    assert False, "a missing value must not crash the function"\nassert len(_r) == 3, f"the result must be as long as the input: expected 3 values, got {len(_r)}"\nassert _r[0] == "LE3" and _r[2] == "YO4" and pd.isna(_r[1]), f"expected LE3, missing, YO4, got {list(_r)}"` },
          { id: "t3", description: "it returns a Series", assertionCode: `_r = clean(pd.Series(["a b"] * 5))\nassert isinstance(_r, pd.Series), f"Spark expects a pandas Series back, got {type(_r).__name__}"\nassert list(_r) == ["AB"] * 5, f"got {list(_r)}"` },
        ],
        hints: ["`codes.str.replace(old, new, regex=False)` works on every value and skips missing ones.", "Chain a second one: `.str.upper()`."],
      },
      {
        kind: "recap",
        points: [
          "PySpark describes the work. The **JVM** does it, unless you use a Python function.",
          "A UDF sends rows to a Python worker and back.",
          "Plain `@udf`: one call per row. `@pandas_udf`: one call per batch.",
          "Since Spark 4.2 plain UDFs travel by **Arrow** by default. The calls per row remain.",
          "Catalyst cannot see into a UDF, so filters inside it are not pushed down.",
          "Choose built-in functions first, and handle `None` inside every UDF.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 12. Streaming ───────────────────────────────
  {
    id: "fnd-de-spark-12-streaming",
    title: "Structured Streaming: windows and watermarks",
    summary: "Counting per time window when events arrive late, and deciding how long to wait for them.",
    level: "Advanced",
    minutes: 16,
    xp: 100,
    steps: [
      {
        kind: "explain",
        title: "Postcards from a holiday",
        body: "Your friend sends a postcard each day. They arrive out of order, and one from Monday turns up after Thursday's. To know what happened on Monday you look at the date on the card, not at the day it fell through your door.\n\nBuses that report air quality have the same problem. A bus in a tunnel sends its readings ten minutes later.\n\n- **Event time** is when it happened: the date on the card.\n- **Processing time** is when Spark got it.\n\n**Structured Streaming** treats a stream as a table that keeps growing. You write nearly the same DataFrame code as for a file. By default Spark runs it in **micro-batches**: take what is new, update the result, repeat.\n\n" +
          py(`
# readings: a stream with the columns
# bus, no2 and event_time
ten = F.window("event_time", "10 minutes")
per_window = readings.groupBy(ten).count()
`) +
          "\n\nBetween batches Spark must remember the counts so far. That memory is called the **state**.",
      },
      {
        kind: "explain",
        title: "Kinds of windows",
        body: "To count a stream you need pieces of time:\n\n| Window | An event is in |\n| --- | --- |\n| **Tumbling:** back to back | one window |\n| **Sliding:** they overlap | several windows |\n| **Session:** ends after a quiet spell | one session |\n\n" +
          py(`
t = "event_time"
F.window(t, "10 minutes")
F.window(t, "10 minutes", "5 minutes")
F.session_window(t, "5 minutes")
`) +
          "\n\nThe third value of a sliding window says how often a new one starts. A window includes its start and not its end. An event at exactly 12:10 belongs to 12:10–12:20.\n\nTumbling suits \"readings per ten minutes\". Sliding suits \"the last hour, updated every five minutes\". Sessions suit visits and trips.",
      },
      {
        kind: "question",
        title: "How many windows?",
        body: "You use `F.window(\"event_time\", \"1 hour\", \"15 minutes\")`. In how many windows does one reading count?",
        question: { type: "number", answer: 4, hint: "A new window starts every 15 minutes and lasts an hour." },
        explanation: "60 / 15 = **4**. Each reading is counted four times, and Spark keeps four times as much state as with tumbling windows. A one-day window that slides every minute would put each reading in 1,440 windows.",
      },
      {
        kind: "question",
        title: "When is a window finished?",
        body: "If a reading can always come later, no count is ever final and the state grows for ever. A **watermark** settles it: *latest event time seen − allowed delay*. It says \"I no longer wait for anything before this\". Here the delay is 5 minutes.",
        widget: {
          type: "iv-trace",
          props: {
            title: "Late readings",
            frames: [
              {
                lanes: {
                  axis: { from: 0, to: 50, clock: "12:00" },
                  lanes: [
                    { id: "win", label: "Windows", sub: "readings in each", items: [{ id: "w1", label: "2", at: 0, len: 10 }, { id: "w2", label: "1", at: 10, len: 10 }, { id: "w3", label: "1", at: 20, len: 10 }] },
                    { id: "ev", label: "Readings", sub: "by event time", items: [{ id: "a", label: "b4", at: 3 }, { id: "b", label: "b9", at: 8 }, { id: "c", label: "b4", at: 14 }, { id: "d", label: "b9", at: 22 }] },
                  ],
                  markers: [{ at: 17, label: "watermark" }, { at: 22, label: "latest event" }],
                },
                note: "The latest reading is from 12:22, so the watermark is at 12:17.",
                pick: { prompt: "One window ends before the watermark and can be closed. Tap it.", answer: "w1" },
              },
              {
                lanes: { markers: [{ at: 17, label: "watermark" }, { at: 22, label: "latest event" }], done: ["w1"] },
                tables: { tables: [{ id: "out", title: "Output", columns: ["window", "count"], rows: [{ id: "o1", cells: ["12:00–12:10", 2] }] }], roles: { swap: ["o1"] } },
                note: "12:00–12:10 is final. Its count is written, and Spark can forget it.",
              },
              {
                lanes: {
                  items: { ev: [{ id: "a", label: "b4", at: 3 }, { id: "e", label: "b7", at: 6 }, { id: "b", label: "b9", at: 8 }, { id: "c", label: "b4", at: 14 }, { id: "d", label: "b9", at: 22 }] },
                  markers: [{ at: 17, label: "watermark" }, { at: 22, label: "latest event" }],
                  done: ["w1"],
                  roles: { removed: ["e"] },
                },
                note: "Bus 7 comes out of a tunnel with a reading from 12:06. Its window is closed, so the reading is **dropped**.",
              },
              {
                lanes: { markers: [{ at: 17, label: "watermark" }, { at: 22, label: "latest event" }], done: ["w1", "e"] },
                note: "Next comes a reading from **12:16**. That is also behind the watermark, which is at 12:17.",
                pick: { prompt: "Is there still a window that counts it? Tap the window 12:16 belongs to.", answer: "w2" },
              },
              {
                lanes: {
                  items: {
                    win: [{ id: "w1", label: "2", at: 0, len: 10 }, { id: "w2", label: "2", at: 10, len: 10 }, { id: "w3", label: "1", at: 20, len: 10 }],
                    ev: [{ id: "a", label: "b4", at: 3 }, { id: "e", label: "b7", at: 6 }, { id: "b", label: "b9", at: 8 }, { id: "c", label: "b4", at: 14 }, { id: "f", label: "b7", at: 16 }, { id: "d", label: "b9", at: 22 }],
                  },
                  markers: [{ at: 17, label: "watermark" }, { at: 22, label: "latest event" }],
                  done: ["w1", "e"],
                  roles: { swap: ["f"], compare: ["w2"] },
                },
                note: "It counts. 12:10–12:20 ends **after** the watermark, so it is still open. The end of the window decides, not the time of the reading.",
              },
              {
                lanes: {
                  items: {
                    win: [{ id: "w1", label: "2", at: 0, len: 10 }, { id: "w2", label: "2", at: 10, len: 10 }, { id: "w3", label: "1", at: 20, len: 10 }, { id: "w5", label: "1", at: 40, len: 10 }],
                    ev: [{ id: "a", label: "b4", at: 3 }, { id: "e", label: "b7", at: 6 }, { id: "b", label: "b9", at: 8 }, { id: "c", label: "b4", at: 14 }, { id: "f", label: "b7", at: 16 }, { id: "d", label: "b9", at: 22 }, { id: "g", label: "b4", at: 40 }],
                  },
                  markers: [{ at: 35, label: "watermark" }, { at: 40, label: "latest event" }],
                  done: ["w1", "w2", "w3", "e"],
                },
                tables: { rows: { out: [{ id: "o1", cells: ["12:00–12:10", 2] }, { id: "o2", cells: ["12:10–12:20", 2] }, { id: "o3", cells: ["12:20–12:30", 1] }] }, roles: { swap: ["o2", "o3"] } },
                note: "A reading from 12:40 moves the watermark to 12:35, and two windows close at once.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer both picks.", hint: "Compare the **end** of each window with the watermark." },
        explanation: "A window closes when its end is at or behind the watermark. The choice of delay is a trade: a longer delay loses fewer late readings, but every count is written later and more state is kept.",
      },
      {
        kind: "question",
        title: "A clock that runs ahead",
        body: "Six readings arrive one by one, with a delay of 5 minutes and windows of 10. The bus `cy` has a wrong clock and reports **12:45**:\n\n" +
          txt(`
12:06  12:09  12:45  12:11  12:14  12:21
`) +
          "\n\n**Predict**: how many of them are dropped? Then run it.",
        widget: { type: "viz-lab", after: true, props: { sim: "stream-windows", input: "ana@6, bo@9, cy@45, ana@11, bo@14, dee@21", task: "Press **Process the stream** and watch the watermark jump. Then try a delay of 15 minutes. Does it save the good readings?" } },
        question: { type: "number", answer: 3, hint: "Where is the watermark after 12:45? Which windows are still open then?" },
        explanation: "After 12:45 the watermark is at 12:40, so every window that ends by then is closed. The three correct readings after it are **dropped**. One event from the future can silently throw away good data, and a delay of 15 minutes would not have helped. Filter out impossible times **before** `withWatermark`.",
      },
      {
        kind: "explain",
        title: "Output, restarts and promises",
        body: "**Output modes** say what is written after each batch:\n\n| Mode | Writes |\n| --- | --- |\n| `append` (default) | a window once, when it is final. For windowed counts this needs a watermark |\n| `update` | each window whose count changed, again and again |\n| `complete` | the whole result each time. The watermark cannot clean the state |\n\nIn append mode a quiet stream stays silent: the last window is only written when a later event moves the watermark.\n\n**Restarts.** With a `checkpointLocation`, Spark stores how far it has read and the state, and carries on from there. Together with a source that can be read again (such as Kafka or files) and an output that is safe to write twice, each event counts once in the result. The number of shuffle partitions is fixed by the checkpoint, because the state is stored per partition.\n\n**The promise is one-sided.** Spark never drops an event that is within the delay. A later one *may* still be counted. The watermark only moves between batches, so an event that comes in the same batch as the newest one is judged by the older watermark.",
      },
      {
        kind: "question",
        title: "Write the query",
        body: "Count readings per bus in ten-minute windows. Wait up to 15 minutes for late ones, and write each count once.",
        question: {
          type: "blanks",
          language: "python",
          code: `ten = F.{{1}}(
    "event_time", "10 minutes")
counts = (readings
    .{{0}}(
        "event_time", "15 minutes")
    .groupBy(ten, "bus")
    .count())

query = (counts.writeStream
    .outputMode({{2}})
    .format("parquet")
    .option("path", "out/")
    .option({{3}}, "state/")
    .start())`,
          answers: [["withWatermark"], ["window"], ["\"append\""], ["\"checkpointLocation\""]],
          options: ["withWatermark", "window", "\"append\"", "\"complete\"", "\"checkpointLocation\"", "cache"],
          hint: "The watermark must be set before the grouping, on the same time column.",
        },
        explanation: "`withWatermark` has to come **before** `groupBy` and name the column used in the window. Otherwise it has no effect, or Spark refuses the query. Writing files needs append mode, since a file that is written cannot be updated.",
      },
      {
        kind: "code",
        title: "Write the watermark",
        body: "Write the rule in plain Python, one event at a time. `count_windows(times, size, delay)` gets event times in minutes, in order of **arrival**. For each event:\n\n1. Its window starts at `t // size * size`. If that window is closed, put `t` in `dropped`. Otherwise count it.\n2. The watermark is the largest time seen so far minus `delay`.\n3. A window is closed when `start + size <= watermark`.\n\nReturn `(final, dropped)`: a dictionary with the counts of the windows that are **closed** at the end, and the list of dropped times.\n\n" +
          py(`
times = [3, 8, 14, 22, 6, 16, 40]
count_windows(times, size=10, delay=5)
# ({0: 2, 10: 2, 20: 1}, [6])
`),
        language: "python",
        starter: `def count_windows(times, size, delay):
    counts = {}                      # window start -> count
    dropped = []
    watermark = float("-inf")
    for t in times:
        start = t // size * size
        # closed? then drop it, else count it
        # then move the watermark, never back
    return counts, dropped
`,
        solution: `def count_windows(times, size, delay):
    counts = {}
    dropped = []
    watermark = float("-inf")
    for t in times:
        start = t // size * size
        if start + size <= watermark:
            dropped.append(t)
        else:
            counts[start] = counts.get(start, 0) + 1
        watermark = max(watermark, t - delay)
    final = {s: n for s, n in counts.items() if s + size <= watermark}
    return final, dropped
`,
        tests: [
          { id: "t1", description: "the picture", assertionCode: `_r = count_windows([3, 8, 14, 22, 6, 16, 40], 10, 5)\nassert tuple(_r) == ({0: 2, 10: 2, 20: 1}, [6]), f"expected ({{0: 2, 10: 2, 20: 1}}, [6]), got {_r}. The window of 40 is still open, so it is not final"` },
          { id: "t2", description: "behind the watermark, but the window is open", assertionCode: `_f, _d = count_windows([12, 24, 16, 13, 36], 10, 5)\nassert _d == [], f"16 and 13 are older than the watermark (19), but 10-20 is still open, so they count. Dropped: {_d}"\nassert _f == {10: 3, 20: 1}, f"expected {{10: 3, 20: 1}}, got {_f}"` },
          { id: "t3", description: "the watermark never goes back", assertionCode: `_f, _d = count_windows([30, 12, 5], 10, 5)\nassert _d == [12, 5], f"after 30 the watermark is 25. The late 12 must not pull it back to 7. Expected [12, 5] dropped, got {_d}"\nassert _f == {}, f"the only window with a count, 30-40, is still open: got {_f}"` },
          { id: "t4", description: "a window that ends exactly at the watermark is closed", assertionCode: `_f, _d = count_windows([3, 15, 9], 10, 5)\nassert _f == {0: 1} and _d == [9], f"after 15 the watermark is 10, and the window 0-10 ends at 10: it is closed. Got {_f} and dropped {_d}"` },
        ],
        hints: ["Test the **window**, not the event: `start + size <= watermark`.", "`watermark = max(watermark, t - delay)` keeps it from going back. At the end, keep only the windows that are closed."],
      },
      {
        kind: "recap",
        points: [
          "Group streams by **event time**, not by the time of arrival.",
          "The **watermark** is the latest event time minus the allowed delay. It never moves back.",
          "A window closes when its **end** is at or behind the watermark. Then its state is dropped.",
          "Events within the delay are never lost. Later ones may be.",
          "One event with a clock that runs ahead can close windows too early.",
          "Append writes final counts once. Always set a `checkpointLocation`.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 13. Sizing ───────────────────────────────
  {
    id: "fnd-de-spark-13-cluster-sizing",
    title: "Sizing a cluster",
    summary: "From data size and deadline to executors, cores and memory, with a calculation you can defend.",
    level: "Professional",
    minutes: 14,
    xp: 100,
    steps: [
      {
        kind: "explain",
        title: "Vans and people",
        body: "You are moving house. More vans help, until everything fits in one trip. More people per van help, until they trip over each other. And one piano sets a limit that no number of vans can change.\n\nFor a Spark job the same things are settings:\n\n| Setting | Question it answers |\n| --- | --- |\n| `spark.executor.instances` | how many vans? |\n| `spark.executor.cores` | how many people per van (tasks at once)? |\n| `spark.executor.memory` | how much room in the van (JVM heap)? |\n| `spark.executor.memoryOverhead` | room for everything outside the heap |\n| `spark.driver.memory` | how big is the planner's desk? |\n\n**Slots** = executors × cores. That is how many tasks run at once.\n\nThere is no perfect answer from a formula. A calculation gives you a sensible start. Then you run the job, look at the Spark UI, and correct it.",
      },
      {
        kind: "question",
        title: "From data to minutes",
        body: "A mobile game writes 600 GB of events a day (take 1 GB = 1,024 MB). The nightly job reads them in partitions of 128 MB. The cluster has 20 executors with 5 cores each, and a test run showed about 30 seconds per task. How many **seconds** does this stage take, if everything is spread evenly?",
        question: { type: "number", answer: 1440, unit: "seconds", hint: "Tasks = MB / 128. Rounds = tasks / slots. Then times 30." },
        explanation: "600 × 1,024 / 128 = 4,800 tasks. 20 × 5 = 100 slots, so 48 rounds of 30 s: **1,440** seconds, 24 minutes. The 30 seconds must come from a measurement. It depends on the file format, the columns and the work.",
      },
      {
        kind: "explain",
        title: "Fat, thin, or in between",
        body: "Your machines have 16 cores and 64 GB. How do you cut them into executors?\n\n- **One fat executor** with all cores. All tasks share one big heap, and a big heap means long pauses for garbage collection, when Java cleans up its memory. If it dies, everything on the machine is lost.\n- **Sixteen thin ones** with one core. Every executor holds its own copy of each broadcast table, and pays its own overhead.\n- **A few middle-sized ones**, with around 4 to 5 cores each. This is a widely used rule of thumb, not a law.\n\nLeave something for the operating system and the cluster's own services: a core, and part of the memory. Spark's hardware guide says to give Spark at most 75% of a machine's memory.\n\nOn a managed cloud platform, the executor size often follows from the machine type you pick. The arithmetic stays the same.",
      },
      {
        kind: "question",
        title: "Cut up a machine",
        body: "One machine: 16 cores, 64 GB. Three executors of 5 cores, and one core for the system.",
        widget: {
          type: "iv-trace",
          props: {
            title: "16 cores, 64 GB",
            frames: [
              {
                lanes: {
                  axis: { from: 0, to: 16, unit: "cores" },
                  lanes: [
                    { id: "cores", label: "Executors", items: [{ id: "x1", label: "exec 1", at: 0, len: 5 }, { id: "x2", label: "exec 2", at: 5, len: 5 }, { id: "x3", label: "exec 3", at: 10, len: 5 }] },
                    { id: "sys", label: "System", items: [{ id: "os", label: "OS", at: 15, len: 1 }] },
                  ],
                },
                note: "3 × 5 + 1 = 16: no core is wasted. With 6 cores per executor only two would fit, and 3 cores would stay unused.",
              },
              {
                lanes: {
                  axis: { from: 0, to: 64, unit: "GB" },
                  lanes: [{ id: "mem", label: "Memory", items: [{ id: "s1", label: "exec 1", at: 0, len: 16 }, { id: "s2", label: "exec 2", at: 16, len: 16 }, { id: "s3", label: "exec 3", at: 32, len: 16 }, { id: "sos", label: "OS, files", at: 48, len: 16 }] }],
                },
                note: "75% of 64 GB is 48 GB, so each executor gets 16 GB in all. That is not the number you type in as `spark.executor.memory`.",
              },
              {
                lanes: {
                  axis: { from: 0, to: 16, unit: "GB" },
                  lanes: [{ id: "one", label: "One executor", items: [{ id: "heap", label: "heap 14 GB", at: 0, len: 14 }, { id: "ovh", label: "overhead", at: 14, len: 1.4 }] }],
                },
                note: "Heap plus **overhead** must fit in the 16 GB. With 14 GB of heap, the default 10% adds 1.4 GB: 15.4 in total.",
                pick: { prompt: "The job runs large pandas UDFs. The cluster kills the executor for using too much memory, but the heap is half empty. Which part was too small? Tap it.", answer: "ovh" },
              },
              {
                lanes: {
                  items: { one: [{ id: "heap", label: "heap 11 GB", at: 0, len: 11 }, { id: "ovh", label: "overhead", at: 11, len: 4 }] },
                  roles: { swap: ["ovh"] },
                },
                note: "Python workers live **outside** the heap. Set `spark.executor.memoryOverhead` to 4 GB and take that from the heap.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Tap the part that was too small.", hint: "Python workers are separate programs. In which part do they live?" },
        explanation: "By default the overhead is 10% of executor memory, and at least 384 MB. On Kubernetes it is 40% for Python jobs. An error such as \"container killed for exceeding memory limits\" points to the overhead. `java.lang.OutOfMemoryError: Java heap space` points to the heap.",
      },
      {
        kind: "question",
        title: "Doubling the cluster",
        body: "The slowest stage of a job has 40 tasks of about 3 minutes. It runs on 100 slots. You double the cluster to 200 slots. What happens to this stage?",
        question: {
          type: "choice",
          options: ["It takes half as long", "It gets slower, from more shuffling", "It takes a quarter less time", "Nothing: 60 slots were idle already"],
          answer: 3,
          feedback: {
            0: "Only if there were tasks waiting for a slot.",
            1: "The number of tasks and the amount of data stay the same.",
            2: "What would the extra slots be doing?",
          },
          hint: "How many slots can 40 tasks use?",
        },
        explanation: "40 tasks can keep 40 slots busy, never more. To speed this stage up, cut the work finer (more partitions) or make the tasks shorter. First compare tasks with slots, then buy machines.",
      },
      {
        kind: "question",
        title: "Faster or cheaper?",
        body: "On 10 machines the job takes 60 minutes. On 20 machines it takes 33, because parts of it cannot be split. You pay per machine and minute. How many machine-minutes **more** does the big cluster cost per run?",
        question: { type: "number", answer: 60, hint: "Machines × minutes, for both. Then the difference." },
        explanation: "10 × 60 = 600 and 20 × 33 = 660: **60** machine-minutes more, 10% extra for a result 27 minutes earlier. Whether that is worth it depends on who is waiting. If scaling were perfect, both would cost the same.",
      },
      {
        kind: "explain",
        title: "Let the size follow the work",
        body: "A job is rarely equally wide from start to end: 4,800 tasks when reading, 60 in the last join. With **dynamic allocation** Spark asks for executors when tasks are waiting, and gives them back when they have been idle, after 60 seconds by default.\n\n" +
          py(`
da = "spark.dynamicAllocation."
spark = (SparkSession.builder
    .config(da + "enabled", "true")
    .config(da + "minExecutors", "2")
    .config(da + "maxExecutors", "40")
    .getOrCreate())
`) +
          "\n\nIt is **off** by default in open-source Spark; managed platforms often switch on something similar. It has one condition: when an executor leaves, its shuffle files must not be lost. So it needs an external shuffle service, or shuffle tracking, which is on by default. Always set a maximum, or one bad query can take the whole cluster.\n\n**Before you scale up, ask:**\n\n1. Are all slots busy? If not, more machines will not help.\n2. Does one task take far longer than the others? That is skew.\n3. Do you read columns or days you do not need? Reading less is cheaper than any machine.",
      },
      {
        kind: "code",
        title: "How many executors?",
        body: "Turn the question around: given a deadline, how big must the cluster be? Write `executors_needed(data_mb, cores, task_s, deadline_s, partition_mb=128)`:\n\n1. Tasks: `data_mb / partition_mb`, rounded **up**.\n2. Rounds that fit in the deadline: `deadline_s / task_s`, rounded **down**. If not even one fits, return `None`: no cluster is big enough.\n3. Slots: tasks / rounds, rounded up. Executors: slots / cores, rounded up.\n\n" +
          py(`
executors_needed(
    614_400, cores=5,
    task_s=30, deadline_s=1440)  # 20

executors_needed(
    1_000, cores=4,
    task_s=60, deadline_s=30)    # None
`),
        language: "python",
        starter: `import math

def executors_needed(data_mb, cores, task_s, deadline_s, partition_mb=128):
    tasks = 0
    rounds = 0
    return 0
`,
        solution: `import math

def executors_needed(data_mb, cores, task_s, deadline_s, partition_mb=128):
    tasks = math.ceil(data_mb / partition_mb)
    rounds = deadline_s // task_s
    if rounds == 0:
        return None
    slots = math.ceil(tasks / rounds)
    return math.ceil(slots / cores)
`,
        tests: [
          { id: "t1", description: "the nightly job", assertionCode: `_r = executors_needed(614400, cores=5, task_s=30, deadline_s=1440)\nassert _r == 20, f"4800 tasks in 48 rounds need 100 slots, so 20 executors. Got {_r}"` },
          { id: "t2", description: "a task that would not finish does not count", assertionCode: `_r = executors_needed(128 * 100, cores=4, task_s=40, deadline_s=100)\nassert _r == 13, f"in 100 s only 2 full rounds of 40 s fit, so 100 tasks need 50 slots and 13 executors of 4 cores. Got {_r}"` },
          { id: "t3", description: "always round the machines up", assertionCode: `_r = executors_needed(1000, cores=4, task_s=10, deadline_s=30)\nassert _r == 1, f"8 tasks in 3 rounds need 3 slots: 1 executor. Got {_r}"\n_r = executors_needed(130, cores=1, task_s=10, deadline_s=10)\nassert _r == 2, f"130 MB are 2 tasks, both in the only round: 2 executors of 1 core. Got {_r}"` },
          { id: "t4", description: "an impossible deadline", assertionCode: `_r = executors_needed(1000, cores=4, task_s=60, deadline_s=30)\nassert _r is None, f"one task takes 60 s and the deadline is 30 s: return None, got {_r}"` },
        ],
        hints: ["`math.ceil(x)` rounds up, `deadline_s // task_s` rounds down.", "Check `rounds == 0` before you divide by it."],
      },
      {
        kind: "recap",
        points: [
          "Slots = executors × cores. Time ≈ rounds of tasks × seconds per task.",
          "Medium executors of about 4 to 5 cores are a common start, not a law.",
          "An executor needs heap **plus overhead**. Python workers live in the overhead.",
          "More slots than tasks change nothing.",
          "Dynamic allocation follows the work. It is off by default. Set a maximum.",
          "Read less data and fix skew before you add machines.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 14. Spark UI ───────────────────────────────
  {
    id: "fnd-de-spark-14-spark-ui",
    title: "Reading the Spark UI",
    summary: "A fixed route from \"the job is slow\" to the cause: skew, spill, tiny tasks, or simply too much data.",
    level: "Professional",
    minutes: 14,
    xp: 100,
    steps: [
      {
        kind: "explain",
        title: "Ask where it hurts",
        body: "A good doctor does not start with an operation. First: where does it hurt? Then a few measurements, then a diagnosis. Tuning Spark by changing settings at random is surgery without a question.\n\nEvery running Spark application serves a website, the **Spark UI**, by default at port 4040 of the driver. Its main tabs:\n\n| Tab | Ask it |\n| --- | --- |\n| **SQL / DataFrame** | which query, which step of the plan? |\n| **Jobs** | which job took the time? |\n| **Stages** | which stage, and what do its tasks look like? |\n| **Storage** | what is cached, and how much of it fits? |\n| **Executors** | is one machine sick, or out of memory? |\n| **Environment** | which settings are really in force? |\n\nThe UI disappears with the application. To look at last night's run, switch on the event log (`spark.eventLog.enabled`, off by default) and open it in the **history server**. Managed platforms usually do this for you.",
      },
      {
        kind: "question",
        title: "From job to task",
        body: "A cinema chain's nightly report used to take under 2 minutes and now takes 14. This cluster runs with adaptive execution switched off. The tables are modelled on the UI, with made-up numbers. Find the cause.",
        widget: {
          type: "iv-trace",
          props: {
            title: "The slow cinema report",
            frames: [
              {
                tables: {
                  tables: [
                    {
                      id: "st",
                      title: "Stages",
                      columns: ["stage", "time", "tasks", "shuf. read"],
                      rows: [
                        { id: "s1", cells: ["1 scan sales", "48 s", 320, "-"] },
                        { id: "s2", cells: ["2 scan films", "2 s", 4, "-"] },
                        { id: "s3", cells: ["3 join", "13 min", 200, "21 GB"] },
                        { id: "s4", cells: ["4 total", "5 s", 12, "40 MB"] },
                      ],
                    },
                  ],
                },
                note: "The Stages tab. Tuning anything but the slowest stage is wasted effort.",
                pick: { prompt: "Which stage do you open? Tap its row.", answer: "s3" },
              },
              {
                tables: {
                  tables: [
                    {
                      id: "sum",
                      title: "Stage 3: summary of tasks",
                      columns: ["metric", "min", "median", "max"],
                      rows: [
                        { id: "m1", cells: ["Duration", "2 s", "4 s", "13 min"] },
                        { id: "m2", cells: ["GC time", "0.1 s", "0.2 s", "50 s"] },
                        { id: "m3", cells: ["Shuffle read", "70 MB", "80 MB", "5.1 GB"] },
                        { id: "m4", cells: ["Spill (disk)", "0", "0", "4.4 GB"] },
                      ],
                    },
                  ],
                },
                note: "Always compare **median** and **max**. Half of the tasks take at most 4 s, and one takes 13 minutes.",
                pick: { prompt: "One row explains **why** that task is slow, and why it spills. Tap it.", answer: "m3" },
              },
              {
                tables: { roles: { found: ["m3"], compare: ["m1", "m2", "m4"] } },
                note: "One task got 5.1 GB and a normal one 80 MB: **skew**. The time, the garbage collection and the spill all follow from it.",
              },
              {
                tables: {
                  tables: [
                    {
                      id: "top",
                      title: "sales, rows per film_id",
                      columns: ["film_id", "rows"],
                      rows: [
                        { id: "f0", cells: [null, "61,000,000"] },
                        { id: "f1", cells: ["F-0212", "940,000"] },
                        { id: "f2", cells: ["F-0077", "910,000"] },
                      ],
                    },
                  ],
                  roles: { removed: ["f0"] },
                },
                note: "A quick count per key finds the culprit: since last week the snack bar sells without a film id. Those NULL rows can never match a film.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer both picks.", hint: "First the longest stage. Then the metric that is an input of the task, not a consequence." },
        explanation: "The route is always the same: slowest query, slowest stage, median against max, then the data. Here the fix is one line: take the NULL rows out before the join. (It was a left join. In an inner join Spark removes them by itself.)\n\nAdaptive execution would have split the big partition here, and the job would only be a bit slow. The useless rows would still be shuffled, so look at the sizes even when nothing stands out.",
      },
      {
        kind: "question",
        title: "What would normal look like?",
        body: "Stage 3 has 200 tasks and runs on 50 slots. If every task took the median of 4 seconds, how many seconds would the stage take?",
        question: { type: "number", answer: 16, unit: "seconds", hint: "How many rounds do 200 tasks need on 50 slots?" },
        explanation: "4 rounds × 4 s = **16** seconds instead of 13 minutes. This quick estimate tells you how much a fix can bring, before you spend an afternoon on it.",
      },
      {
        kind: "explain",
        title: "Patterns to recognise",
        body: "| You see | It is probably | Try |\n| --- | --- | --- |\n| max far above median, also in shuffle read | skew | handle NULLs, broadcast, salt |\n| **all** tasks spill, sizes equal | partitions too big | more shuffle partitions |\n| thousands of tasks of a few milliseconds | partitions too small, tiny files | fewer partitions, compact the files |\n| GC time is a large part of the duration | memory pressure | smaller partitions, less caching |\n| input is much bigger than you expected | missing filter or too many columns | check the plan (lesson 8) |\n| long, but few tasks at once | too few partitions for the cluster | cut the work finer |\n| one executor slow in **every** stage | a sick machine | replace it, or speculation |\n\nIn the **SQL tab** each step of the plan shows its own numbers: rows out of a filter, bytes written by an `Exchange`. A join that puts out far more rows than went in has duplicate keys. That is a mistake in the data or the query, and no setting will fix it.",
      },
      {
        kind: "question",
        title: "Diagnose this one",
        body: "Another job. One stage, 20,000 tasks:\n\n" +
          txt(`
metric         min      median   max
Duration       20 ms    30 ms    90 ms
Shuffle read   4 KB     5 KB     9 KB
Spill (disk)   0        0        0
`) +
          "\n\nWhat is wrong?",
        question: {
          type: "choice",
          options: ["Skew: the maximum is three times the median", "Far too many, tiny partitions", "The executors need more memory", "Nothing, the tasks are fast"],
          answer: 1,
          feedback: {
            0: "Three times a tiny number is still tiny. Skew hurts when one task takes minutes.",
            2: "5 KB per task does not need memory, and nothing spills.",
            3: "Each task is fast, but starting 20,000 of them is most of the work.",
          },
          hint: "How much data does the whole stage read? How many tasks would that need?",
        },
        explanation: "20,000 × 5 KB is about 100 MB, which is one task's worth. Somebody probably set the shuffle partitions very high and turned off adaptive execution, which would have merged them.",
      },
      {
        kind: "question",
        title: "Two jobs, one action",
        body: "You run one `collect()` on a `groupBy` and look at the Jobs tab. There are **two** jobs. The second one says \"1 stage succeeded, 1 skipped\". What does that mean?",
        question: {
          type: "choice",
          options: ["A stage failed and was left out", "The action ran twice by accident", "The skipped stage was cached by you", "The skipped stage was done in the first job"],
          answer: 3,
          feedback: {
            0: "A failed stage is listed as failed, with a reason.",
            1: "Each part of the work ran once. The two jobs share it.",
            2: "It can happen with caching as well, but nobody cached anything here.",
          },
          hint: "How does adaptive execution run a query that has a shuffle?",
        },
        explanation: "Adaptive execution runs the stage before the shuffle as a job of its own, reads the sizes, and then plans the rest as a second job. That one needs the first stage, finds its files, and skips it. **Skipped is good news:** work that did not have to be done again.",
      },
      {
        kind: "question",
        title: "The route",
        body: "\"The report is slow.\" Put the steps of the diagnosis in order.",
        question: {
          type: "order",
          items: ["Find the slowest query and its slowest stage", "Compare median and maximum of the task times", "Compare their input sizes, spill and GC time", "Look at the keys or the plan behind that stage", "Change one thing and measure again"],
          hint: "From the big picture to the detail, and only then change something.",
        },
        explanation: "Change **one** thing at a time. If you change three and the job gets faster, you don't know which one to keep.",
      },
      {
        kind: "code",
        title: "Write a little doctor",
        body: "Write `diagnose(tasks)` in plain Python. Each task is a dictionary with `seconds`, `read_mb` and `spill_mb`. Test these in order and return the first that is true:\n\n1. `\"skew\"`: the largest `read_mb` is more than 5 times the **median** `read_mb`, and more than 256.\n2. `\"spill\"`: more than half of the tasks have `spill_mb` above 0.\n3. `\"tiny tasks\"`: the median of `seconds` is below 0.2.\n4. Otherwise `\"ok\"`.\n\nThe limits are examples. The first pair is the one adaptive execution uses.",
        language: "python",
        setup: `def _tasks(reads, seconds=5, spill=0):
    n = len(reads)
    secs = seconds if isinstance(seconds, list) else [seconds] * n
    sp = spill if isinstance(spill, list) else [spill] * n
    return [{"seconds": s, "read_mb": r, "spill_mb": p} for s, r, p in zip(secs, reads, sp)]
`,
        starter: `from statistics import median

def diagnose(tasks):
    reads = [t["read_mb"] for t in tasks]
    return None
`,
        solution: `from statistics import median

def diagnose(tasks):
    reads = [t["read_mb"] for t in tasks]
    if max(reads) > 5 * median(reads) and max(reads) > 256:
        return "skew"
    spilling = [t for t in tasks if t["spill_mb"] > 0]
    if len(spilling) > len(tasks) / 2:
        return "spill"
    if median(t["seconds"] for t in tasks) < 0.2:
        return "tiny tasks"
    return "ok"
`,
        tests: [
          { id: "t1", description: "one giant task", assertionCode: `_r = diagnose(_tasks([100, 90, 110, 900], spill=[0, 0, 0, 600]))\nassert _r == "skew", f"900 is more than 5 x the median of 105. (The mean, 300, would hide it.) Expected 'skew', got {_r!r}"` },
          { id: "t2", description: "everybody spills", assertionCode: `_r = diagnose(_tasks([3000, 3100, 2900, 3050], seconds=200, spill=[900, 950, 800, 0]))\nassert _r == "spill", f"the sizes are even and 3 of 4 tasks spill: expected 'spill', got {_r!r}"` },
          { id: "t3", description: "thousands of tiny tasks", assertionCode: `_r = diagnose(_tasks([0.005] * 500 + [0.09], seconds=0.03))\nassert _r == "tiny tasks", f"0.09 MB is far above the median, but it is not above 256 MB, so this is no skew: expected 'tiny tasks', got {_r!r}"` },
          { id: "t4", description: "a healthy stage", assertionCode: `_r = diagnose(_tasks([120, 130, 110, 125], spill=[10, 0, 5, 0]))\nassert _r == "ok", f"half of the tasks spill, which is not more than half: expected 'ok', got {_r!r}"\n_r = diagnose(_tasks([400, 100, 100, 100], seconds=4))\nassert _r == "ok", f"400 is 4 x the median, not more than 5 x: expected 'ok', got {_r!r}"` },
        ],
        hints: ["`median(reads)` and `max(reads)` give you the first rule. Both conditions must hold.", "Count the tasks with `spill_mb > 0` and compare with `len(tasks) / 2`. The order of the tests matters."],
      },
      {
        kind: "recap",
        points: [
          "Slowest query, slowest stage, median against max, then the data behind it.",
          "Max far above median: skew. All tasks spill: partitions too big. Milliseconds: too small.",
          "Several jobs per action and skipped stages are normal with adaptive execution.",
          "The SQL tab shows rows and bytes per step of the plan.",
          "Keep event logs, so you can look at a run after it has ended.",
          "Estimate what a fix can bring, change one thing, and measure.",
        ],
      },
    ],
  },
];
