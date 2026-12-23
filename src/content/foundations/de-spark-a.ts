import type { ConceptLesson } from "../../learn/types.ts";

/** Fenced blocks for lesson prose. */
const py = (code: string) => "~~~python\n" + code.trim() + "\n~~~";
const txt = (code: string) => "~~~\n" + code.replace(/^\n+|\n+$/g, "") + "\n~~~";

/** Lessons 1 to 7 of "Spark": the cluster, laziness, shuffles, partitions, joins, skew, adaptive execution. Checked against Spark 4.3. */
export const deSparkLessonsA: ConceptLesson[] = [
  // ─────────────────────────────── 1. Driver, executors, jobs, stages, tasks ───────────────────────────────
  {
    id: "fnd-de-spark-1-driver-executors",
    title: "Driver, executors, jobs, stages and tasks",
    summary: "Who does what in a Spark cluster, and how one line of code becomes tasks on many machines.",
    level: "Beginner",
    minutes: 12,
    xp: 60,
    steps: [
      {
        kind: "explain",
        title: "Counting a mountain of ballots",
        body: "An election has a million paper ballots. One person would need weeks to count them. So an official splits them into boxes and gives one box at a time to each counter in the hall. Every counter writes a small tally. At the end the tallies are added up.\n\n**Apache Spark** works like this hall, for tables that are too big for one computer:\n\n- The **driver** is the official. It runs your program, makes the plan and hands out work. It does not count.\n- The **executors** are the counters: programs on other machines that do the work and keep data in memory.\n- A **partition** is a box: one slice of the rows.\n- A **task** is the job of processing one partition.\n- A **core** is a pair of hands. Each core of an executor works on one task at a time.\n\nUse Spark when the data or the work does not fit on one machine. For a few gigabytes, a single machine with a database or pandas (Python's library for tables) is often simpler and faster.",
      },
      {
        kind: "explain",
        title: "What you write",
        body: "With **PySpark**, Spark's Python interface, the ballot count is short:\n\n" +
          py(`
from pyspark.sql import SparkSession

spark = (SparkSession.builder
         .getOrCreate())

ballots = spark.read.parquet("ballots")
tally = (ballots
         .groupBy("candidate")
         .count())
tally.show()
`) +
          "\n\n`ballots` is a **DataFrame**: a table with named columns, cut into partitions that live on many machines. (**Parquet**, in the `read` line, is a common file format for big tables.) Nowhere do you say which machine does what. The driver works that out, and asks a **cluster manager** (Kubernetes, YARN or Spark's own) for the executors.\n\nSpark itself does not run in your browser. In this module you read real PySpark, watch models of what the cluster does, and build the ideas yourself in plain Python.",
      },
      {
        kind: "question",
        title: "Handing out the boxes",
        body: "Six partitions, two executors, two cores each. Step through and answer the question on the way.",
        widget: {
          type: "iv-trace",
          props: {
            title: "Six tasks, four cores",
            frames: [
              {
                lanes: {
                  lanes: [
                    { id: "d", label: "Driver", sub: "to do", items: [{ id: "p0", label: "p0" }, { id: "p1", label: "p1" }, { id: "p2", label: "p2" }, { id: "p3", label: "p3" }, { id: "p4", label: "p4" }, { id: "p5", label: "p5" }] },
                    { id: "e1", label: "Exec 1", sub: "2 cores", items: [] },
                    { id: "e2", label: "Exec 2", sub: "2 cores", items: [] },
                    { id: "f", label: "Finished", items: [] },
                  ],
                  active: ["d"],
                },
                note: "The table has 6 partitions, so the driver makes 6 tasks: one per partition.",
              },
              {
                lanes: {
                  items: { d: [{ id: "p4", label: "p4" }, { id: "p5", label: "p5" }], e1: [{ id: "p0", label: "p0" }, { id: "p1", label: "p1" }], e2: [{ id: "p2", label: "p2" }, { id: "p3", label: "p3" }] },
                  roles: { swap: ["p0", "p1", "p2", "p3"] },
                },
                note: "2 executors × 2 cores = 4 tasks at the same time. p4 and p5 wait at the driver.",
              },
              {
                lanes: { items: { e2: [{ id: "p3", label: "p3" }], f: [{ id: "p2", label: "p2" }] }, roles: { sorted: ["p2"] } },
                note: "p2 was a light one and is finished. The other three are still running.",
                pick: { prompt: "The driver has p4 to hand out. Which row gets it now? Tap the row.", answer: "e2" },
              },
              {
                lanes: { items: { d: [{ id: "p5", label: "p5" }], e2: [{ id: "p3", label: "p3" }, { id: "p4", label: "p4" }] }, roles: { swap: ["p4"], sorted: ["p2"] } },
                note: "Exec 2 has the free core. Nobody planned this in advance: a core that is done simply gets the next task.",
              },
              {
                lanes: { items: { d: [], e1: [{ id: "p1", label: "p1" }, { id: "p5", label: "p5" }], f: [{ id: "p2", label: "p2" }, { id: "p0", label: "p0" }] }, roles: { swap: ["p5"], sorted: ["p2", "p0"] } },
                note: "p0 is finished, so p5 goes to Exec 1. The driver has nothing left to hand out.",
              },
              {
                lanes: {
                  items: { e1: [], e2: [], f: [{ id: "p2", label: "p2" }, { id: "p0", label: "p0" }, { id: "p3", label: "p3" }, { id: "p1", label: "p1" }, { id: "p4", label: "p4" }, { id: "p5", label: "p5" }] },
                  roles: { sorted: ["p0", "p1", "p2", "p3", "p4", "p5"] },
                },
                note: "All six are done. The order they finished in does not matter.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Tap the row that gets p4.", hint: "Count the cores in use on each executor." },
        explanation: "The number of cores decides how many tasks run at once. The number of partitions decides how many tasks there are.",
      },
      {
        kind: "question",
        title: "How long does it take?",
        body: "A table has 10 partitions. The cluster has 2 executors with 3 cores each, and every task takes 20 seconds. How many seconds until all tasks are done?",
        question: { type: "number", answer: 40, unit: "seconds", hint: "How many tasks fit in the first round? How many are left for the second?" },
        explanation: "2 × 3 = 6 tasks run at once. Round one does 6 tasks, round two the other 4. Two rounds of 20 seconds make **40**. In round two, two cores have nothing to do.",
      },
      {
        kind: "explain",
        title: "Jobs, stages, tasks",
        body: "Three words come back on every Spark screen:\n\n| Word | What it is | Ballots |\n| --- | --- | --- |\n| **Job** | the work started by one request for a result, like `show()` | \"who won?\" |\n| **Stage** | a part of a job in which tasks need nothing from each other | count each box |\n| **Task** | one stage's work on one partition | count box 17 |\n\nThe ballot count needs two stages. In the first, each task counts its own box. Then all tallies for one candidate must come together, and moving them is called a **shuffle**. In the second stage, tasks add the tallies up. A shuffle always ends one stage and starts another.\n\n**In practice:** today's Spark adjusts its plan while it runs (adaptive query execution, lesson 7). It then submits each shuffle as a job of its own. So one `show()` can appear as two jobs in the **Spark UI**, the web page where you watch Spark work. The second lists the first stage as \"skipped\", because its result is already there. That is normal.",
      },
      {
        kind: "question",
        title: "The second stage waits",
        body: "Three cores run a job with two stages. **Predict** what the second stage waits for.",
        widget: {
          type: "iv-trace",
          props: {
            title: "Two stages on three cores",
            frames: [
              {
                lanes: {
                  axis: { from: 0, to: 24, unit: "s" },
                  lanes: [
                    { id: "c1", label: "Core 1", items: [{ id: "a0", label: "box 0", tag: 1, at: 0, len: 8 }] },
                    { id: "c2", label: "Core 2", items: [{ id: "a1", label: "box 1", tag: 1, at: 0, len: 11 }] },
                    { id: "c3", label: "Core 3", items: [{ id: "a2", label: "box 2", tag: 1, at: 0, len: 6 }, { id: "a3", label: "box 3", tag: 1, at: 6, len: 10 }] },
                  ],
                },
                note: "Stage 1: four boxes to count on three cores. Core 3 took box 3 when it was done with box 2.",
                pick: { prompt: "Stage 2 adds up the tallies of **all** boxes. Which task must it wait for? Tap it.", answer: "a3" },
              },
              {
                lanes: {
                  items: {
                    c1: [{ id: "a0", label: "box 0", tag: 1, at: 0, len: 8 }, { id: "b0", label: "add", tag: 2, at: 16, len: 4 }],
                    c2: [{ id: "a1", label: "box 1", tag: 1, at: 0, len: 11 }, { id: "b1", label: "add", tag: 2, at: 16, len: 5 }],
                  },
                  roles: { swap: ["b0", "b1"] },
                  markers: [{ at: 16, label: "shuffle" }],
                },
                note: "Box 3 is ready at 16 s, and only then can the adding start. Core 1 had been idle since 8 s.",
              },
              {
                lanes: { markers: [{ at: 16, label: "shuffle" }, { at: 21, label: "job ends" }], roles: { sorted: ["a0", "a1", "a2", "a3", "b0", "b1"] } },
                note: "The job takes 21 s. The slowest task of a stage decides when the next stage can begin.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Tap the task that stage 2 waits for.", hint: "Which bar of stage 1 ends last?" },
        explanation: "A total is only right when every tally is in, so a stage behind a shuffle waits for **all** tasks before it. That is why one slow task can hold up a whole job.",
      },
      {
        kind: "question",
        title: "Bringing it all home",
        body: "A colleague has a 200 GB DataFrame and writes `rows = ballots.collect()`. This returns every row to the Python program. What will most likely happen?",
        question: {
          type: "choice",
          options: ["The rows stay on the executors, and `rows` points to them", "The driver is asked to hold 200 GB, and the job fails", "Spark returns the first 20 rows only", "It works, as each executor sends its rows in turn"],
          answer: 1,
          feedback: {
            0: "That describes `ballots` itself. `collect()` really brings the rows over.",
            2: "That is what `show()` does. `collect()` returns everything.",
            3: "However they are sent, they all end up in the memory of one program.",
          },
          hint: "Which machine runs your Python program?",
        },
        explanation: "Your program lives in the driver, so `collect()` moves everything to one machine. By default Spark stops a job whose results are larger than 1 GB (`spark.driver.maxResultSize`). Use `show()`, `limit()` or an aggregate, and write big results to files.",
      },
      {
        kind: "code",
        title: "Write the hand-out rule",
        body: "Write the driver's rule in plain Python. `finish_time(durations, cores)` gets the length of each task in seconds, in order. Each task goes to the core that is **free first**. Return when the last task ends.\n\n" +
          py(`
# core 3 is free at 6 and takes the 10
finish_time([8, 11, 6, 10], 3)   # 16

finish_time([20] * 10, 6)        # 40
finish_time([], 4)               # 0
`),
        language: "python",
        starter: `def finish_time(durations, cores):
    free_at = [0] * cores      # when each core is free again
    for d in durations:
        # give this task to the core that is free first
        pass
    return None
`,
        solution: `def finish_time(durations, cores):
    free_at = [0] * cores
    for d in durations:
        core = free_at.index(min(free_at))
        free_at[core] += d
    return max(free_at)
`,
        tests: [
          { id: "t1", description: "the job from the picture", assertionCode: `_r = finish_time([8, 11, 6, 10], 3)\nassert _r == 16, f"the 10-second task starts at 6, on the core that is free first: expected 16, got {_r}"` },
          { id: "t2", description: "ten equal tasks on six cores", assertionCode: `_r = finish_time([20] * 10, 6)\nassert _r == 40, f"two rounds of 20 seconds make 40, got {_r}"` },
          { id: "t3", description: "a core that is free early gets more tasks", assertionCode: `_r = finish_time([10, 1, 1, 1, 1], 2)\nassert _r == 10, f"one core does the 10, the other does the four short ones: expected 10, got {_r}. Tasks are not dealt out in turns"` },
          { id: "t4", description: "more cores than tasks, and no tasks", assertionCode: `_r = finish_time([5, 7], 8)\nassert _r == 7, f"with 8 cores for 2 tasks, the longest task decides: expected 7, got {_r}"\n_r = finish_time([], 4)\nassert _r == 0, f"nothing to do takes 0 seconds, got {_r}"` },
        ],
        hints: ["`min(free_at)` is the earliest moment a core is free, and `free_at.index(...)` tells you which core.", "Add the task's length to that core's time. The answer is the largest value at the end."],
      },
      {
        kind: "recap",
        points: [
          "The **driver** plans and hands out work. The **executors** do it.",
          "A **partition** is a slice of the rows, and one **task** handles one partition of a stage.",
          "Tasks at the same time = executors × cores.",
          "A request for a result starts a **job**. **Shuffles** cut a job into **stages**.",
          "A stage behind a shuffle waits for the slowest task before it.",
          "`collect()` brings every row to the driver. Do not use it on big data.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 2. Lazy evaluation ───────────────────────────────
  {
    id: "fnd-de-spark-2-lazy-plans",
    title: "Lazy evaluation and the plan",
    summary: "Why most lines of Spark code do nothing yet, what finally starts the work, and why errors show up late.",
    level: "Beginner",
    minutes: 12,
    xp: 60,
    steps: [
      {
        kind: "explain",
        title: "The shopping list",
        body: "You don't run to the shop each time you think of something. You write a list, and go once. With the whole list in hand you can also plan: skip an aisle, take the big trolley.\n\nSpark treats your code the same way. Its operations come in two kinds:\n\n- A **transformation** describes a new DataFrame: `filter`, `select`, `withColumn`, `groupBy(...).count()`, `join`. Spark only adds it to the list, the **plan**. This takes no time, whatever the size of the data.\n- An **action** asks for a result: `show`, `count()` on a DataFrame, `collect`, `write`. Now Spark goes shopping: it turns the plan into jobs and runs them.\n\nThis is called **lazy evaluation**.",
      },
      {
        kind: "question",
        title: "Which line starts the work?",
        body: "A podcast app keeps a row for each episode somebody played. Step through this program line by line.",
        widget: {
          type: "iv-trace",
          props: {
            title: "Five lines of PySpark",
            lang: "python",
            frames: [
              {
                code: ["plays = spark.read.parquet(\"plays/\")", "long = plays.filter(\"minutes >= 30\")", "mine = long.select(\"show\", \"minutes\")", "mine.show(5)", "mine.count()"],
                lanes: { lanes: [{ id: "code", label: "Your lines", items: [{ id: "l1", label: "1 read" }, { id: "l2", label: "2 filter" }, { id: "l3", label: "3 select" }, { id: "l4", label: "4 show" }, { id: "l5", label: "5 count" }] }, { id: "plan", label: "The plan", items: [] }] },
                note: "Python runs these lines from top to bottom. The table has 900 million plays.",
                pick: { prompt: "At which line does Spark start going through the plays? Tap it.", answer: "l4" },
              },
              {
                line: 1,
                lanes: { items: { plan: [{ id: "s1", label: "read", from: "l1" }] }, active: ["l1"] },
                vars: { "times the data was read": 0 },
                note: "Spark looks up the column names and types. It does not go through the rows.",
              },
              {
                line: 3,
                lanes: { items: { plan: [{ id: "s1", label: "read" }, { id: "s2", label: "filter", from: "l2" }, { id: "s3", label: "select", from: "l3" }] }, active: ["l2", "l3"] },
                note: "Lines 2 and 3 return at once. The plan got longer, and that is all.",
              },
              {
                line: 4,
                lanes: { active: ["l4"], roles: { compare: ["s1", "s2", "s3"] } },
                vars: { "times the data was read": "1 (a bit)" },
                note: "`show` needs rows, so the plan runs. For five rows Spark starts with one partition and stops when it has enough.",
              },
              {
                line: 5,
                lanes: { active: ["l5"], roles: { compare: ["s1", "s2", "s3"] } },
                vars: { "times the data was read": "2 (in full)" },
                note: "`count` runs the plan again **from the start**. Nothing was kept from line 4.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Tap the line that starts the work.", hint: "Which line is the first that needs actual rows?" },
        explanation: "The first **action** starts the work. Each later action runs its whole plan again, unless you ask Spark to keep a result (caching, lesson 9).",
      },
      {
        kind: "question",
        title: "Spot the actions",
        body: "Which of these are **actions**? Pick all of them. (`F` is the usual short name for PySpark's ready-made functions. `F.col(\"minutes\")` means \"the column `minutes`\".)",
        question: {
          type: "choice",
          options: ["`plays.write.parquet(\"copy/\")`", "`plays.withColumn(\"hours\", F.col(\"minutes\") / 60)`", "`plays.groupBy(\"show\").count()`", "`plays.count()`", "`plays.orderBy(\"minutes\")`"],
          answer: [0, 3],
          feedback: { 2: "After `groupBy`, `count()` describes a new table with one row per show. Nothing runs yet." },
          hint: "An action gives you a value, prints something or writes files. Everything else gives you another DataFrame.",
        },
        explanation: "`write` and `count()` on a DataFrame need the data now. The others return a new DataFrame. Note the trap: `count()` after a `groupBy` is a transformation, because its result is a table.",
      },
      {
        kind: "question",
        title: "How many trips?",
        body: "Nothing here is cached:\n\n" +
          py(`
long = plays.filter("minutes >= 30")
print(long.count())
long.write.parquet("long/")
(long.groupBy("show")
     .count()
     .collect())
`) +
          "\n\nHow many times does Spark go through the `plays` files?",
        question: { type: "number", answer: 3, hint: "Count the actions, not the lines." },
        explanation: "`count()`, `write` and `collect()` are three actions, and each one starts from the files: **3** times. `long` is a plan, not a stored table.",
      },
      {
        kind: "explain",
        title: "Why laziness pays",
        body: "Because Spark sees the whole list before it starts, it can improve it. This part of Spark is the **optimizer**, called Catalyst. For the podcast query it will, for example:\n\n- read only the `show` and `minutes` columns from the files, because no other column is used;\n- filter while reading, so that short plays never travel further;\n- do the filter and the select in one pass over each partition.\n\nYou can look at the plan with `mine.explain()`. That runs nothing. You will learn to read it in lesson 8.\n\n**One exception to know:** some reads do work early. To find out the columns, `spark.read.parquet` looks at the end of a file, where Parquet keeps their names and types. `spark.read.csv(..., inferSchema=True)` has to read the data to guess the types, right on that line. Give a `schema` yourself and that pass is gone.",
      },
      {
        kind: "question",
        title: "The error that comes late",
        body: "The text column `mins` should hold numbers, but one of the 900 million rows holds `abc`. Spark 4, default settings:\n\n" +
          py(`
# line A
fixed = plays.withColumn(
    "m", F.col("mins").cast("int"))

# line B
fixed.write.parquet("fixed/")
`) +
          "\n\nWhat happens?",
        question: {
          type: "choice",
          options: ["Line A fails with a cast error", "Both lines work, and the bad row gets NULL", "Line B fails with a cast error", "Both lines work, and the bad row is left out"],
          answer: 2,
          feedback: {
            0: "Line A only adds a step to the plan. No row has been looked at.",
            1: "That was the default before Spark 4. `try_cast` still does it.",
            3: "Spark never drops a row because a cast failed.",
          },
          hint: "When is the value `abc` first touched?",
        },
        explanation: "The cast runs when the action does, so **line B** is blamed for a mistake in line A. Since Spark 4.0 the strict **ANSI mode** is on by default: an impossible cast is an error, where Spark 3 quietly gave NULL. Use `try_cast` if NULL is what you want.\n\nA misspelled column is different: names can be checked without data, so classic PySpark reports it at once. (With Spark Connect, the client-server mode, that check waits too.)",
      },
      {
        kind: "code",
        title: "Build a lazy table",
        body: "Build a tiny lazy table in plain Python. `filter` and `map` return a **new** `LazyTable` with one more step in its plan, and touch no row. `collect` runs the plan and returns a list.\n\n" +
          py(`
plays = LazyTable([12, 45, 30, 8])

# these two lines run nothing
long = plays.filter(lambda m: m >= 30)
hours = long.map(lambda m: m / 60)

hours.collect()    # [0.75, 0.5]

# long itself did not change
long.collect()     # [45, 30]
`),
        language: "python",
        starter: `class LazyTable:
    def __init__(self, rows, plan=()):
        self.rows = rows
        self.plan = plan          # steps like ("filter", function)

    def filter(self, keep):
        return self               # a new LazyTable with one more step

    def map(self, change):
        return self

    def collect(self):
        return []                 # now run the steps, in order
`,
        solution: `class LazyTable:
    def __init__(self, rows, plan=()):
        self.rows = rows
        self.plan = plan

    def filter(self, keep):
        return LazyTable(self.rows, self.plan + (("filter", keep),))

    def map(self, change):
        return LazyTable(self.rows, self.plan + (("map", change),))

    def collect(self):
        out = list(self.rows)
        for kind, f in self.plan:
            if kind == "filter":
                out = [r for r in out if f(r)]
            else:
                out = [f(r) for r in out]
        return out
`,
        tests: [
          { id: "t1", description: "filter and map give the right rows", assertionCode: `_t = LazyTable([12, 45, 30, 8]).filter(lambda m: m >= 30).map(lambda m: m / 60)\n_r = _t.collect()\nassert _r == [0.75, 0.5], f"expected [0.75, 0.5], got {_r}"` },
          { id: "t2", description: "nothing runs before collect", assertionCode: `_seen = []\ndef _spy(m):\n    _seen.append(m)\n    return True\n_t = LazyTable([1, 2, 3]).filter(_spy).map(lambda m: m + 1)\nassert _seen == [], f"filter must not look at any row yet, but it looked at {_seen}"\n_r = _t.collect()\nassert _r == [2, 3, 4], f"expected [2, 3, 4], got {_r}"\nassert _seen == [1, 2, 3], f"collect should run the filter once per row, it saw {_seen}"` },
          { id: "t3", description: "the earlier table does not change", assertionCode: `_a = LazyTable([12, 45, 30, 8]).filter(lambda m: m >= 30)\n_b = _a.map(lambda m: -m)\n_r = _a.collect()\nassert _r == [45, 30], f"adding a step to a copy must not change the original: expected [45, 30], got {_r}"\nassert _b.collect() == [-45, -30], f"expected [-45, -30], got {_b.collect()}"` },
          { id: "t4", description: "each collect runs the plan again", assertionCode: `_t = LazyTable([5, 40]).filter(lambda m: m > 10)\n_r = (_t.collect(), _t.collect())\nassert _r == ([40], [40]), f"two actions must give the same rows, got {_r}"\n_r = LazyTable([1, 2, 3]).map(lambda m: m * 10).filter(lambda m: m > 10).collect()\nassert _r == [20, 30], f"steps run in the order they were added: expected [20, 30], got {_r}"` },
        ],
        hints: ["A tuple grows with `self.plan + ((\"filter\", keep),)`. Pass the longer plan to a new `LazyTable`.", "In `collect`, start with a copy of the rows and apply each step of the plan to the whole list."],
      },
      {
        kind: "recap",
        points: [
          "**Transformations** add a step to the plan. **Actions** run it.",
          "Every action runs its plan from the start, unless a result is cached.",
          "Seeing the whole plan lets Spark read fewer columns and filter early.",
          "Errors in the data appear at the action, not at the line that caused them.",
          "Since Spark 4.0 a bad cast is an error by default. `try_cast` gives NULL.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 3. Narrow and wide ───────────────────────────────
  {
    id: "fnd-de-spark-3-shuffle",
    title: "Narrow and wide: what a shuffle is",
    summary: "Which operations keep rows where they are, which ones move them between machines, and what moving costs.",
    level: "Beginner",
    minutes: 13,
    xp: 70,
    steps: [
      {
        kind: "explain",
        title: "Marked at the desk, or sorted on the floor",
        body: "Three teachers each have a pile of exam papers with all subjects mixed. \"Throw out the blank ones\" is easy: each teacher does it at their own desk. \"Give me the average per subject\" is not. The maths papers are in all three piles, so papers have to be carried between desks first.\n\nSpark has the same two cases:\n\n- A **narrow** operation needs one input partition to make one output partition. Nothing moves. Examples: `filter`, `select`, `withColumn`, `union`.\n- A **wide** operation needs rows from many partitions. Spark must regroup them, and that move is the **shuffle**. Examples: `groupBy`, `distinct`, `orderBy`, `repartition`, and most joins.\n\nNarrow steps are chained together in one stage. A wide step starts a new one.",
      },
      {
        kind: "question",
        title: "Watch the papers move",
        body: "Three partitions of exam marks. First a filter, then a group by subject. Which rows move?",
        widget: {
          type: "iv-trace",
          props: {
            title: "A filter, then a groupBy",
            lang: "python",
            frames: [
              {
                code: ["passed = marks.filter(\"mark >= 5\")", "passed.groupBy(\"subject\").avg(\"mark\")"],
                line: 1,
                lanes: {
                  columns: true,
                  groups: ["Now", "After the shuffle"],
                  lanes: [
                    { id: "m0", label: "Part 0", group: "Now", items: [{ id: "r1", label: "art 7", tag: 1 }, { id: "r2", label: "mat 3", tag: 2 }, { id: "r3", label: "bio 6", tag: 3 }] },
                    { id: "m1", label: "Part 1", group: "Now", items: [{ id: "r4", label: "mat 8", tag: 2 }, { id: "r5", label: "art 5", tag: 1 }, { id: "r6", label: "mat 6", tag: 2 }] },
                    { id: "m2", label: "Part 2", group: "Now", items: [{ id: "r7", label: "bio 4", tag: 3 }, { id: "r8", label: "art 9", tag: 1 }, { id: "r9", label: "bio 8", tag: 3 }] },
                    { id: "s0", label: "Part 0", group: "After the shuffle", items: [] },
                    { id: "s1", label: "Part 1", group: "After the shuffle", items: [] },
                  ],
                  roles: { removed: ["r2", "r7"] },
                },
                note: "The filter looks at one row at a time. Two marks are below 5, and each partition drops its own.",
              },
              {
                line: 2,
                lanes: {
                  items: { m0: [{ id: "r1", label: "art 7", tag: 1 }, { id: "r3", label: "bio 6", tag: 3 }], m2: [{ id: "r8", label: "art 9", tag: 1 }, { id: "r9", label: "bio 8", tag: 3 }] },
                  badges: { r4: "to 0", r6: "to 0" },
                },
                note: "Nothing has moved. Now the group by: Spark **hashes** the subject, which turns it into a number. Here we add up the letters, a = 1: **mat** is 13 + 1 + 20 = 34, and 34 % 2 = 0. So mat goes to the new Part 0.",
                pick: { prompt: "**art** is 1 + 18 + 20 = 39. Which partition after the shuffle gets all art marks? Tap it.", answer: "s1" },
              },
              {
                lanes: {
                  items: {
                    m0: [],
                    m1: [],
                    m2: [],
                    s0: [{ id: "r3", label: "bio 6", tag: 3 }, { id: "r4", label: "mat 8", tag: 2 }, { id: "r6", label: "mat 6", tag: 2 }, { id: "r9", label: "bio 8", tag: 3 }],
                    s1: [{ id: "r1", label: "art 7", tag: 1 }, { id: "r5", label: "art 5", tag: 1 }, { id: "r8", label: "art 9", tag: 1 }],
                  },
                  roles: { swap: ["r1", "r3", "r4", "r5", "r6", "r8", "r9"] },
                },
                line: 2,
                note: "39 % 2 = 1. **bio** is 2 + 9 + 15 = 26, so it goes to Part 0. Seven rows were sent, and each subject is now in one place.",
              },
              {
                lanes: {
                  items: { s0: [{ id: "r3", label: "bio 7", tag: 3 }, { id: "r4", label: "mat 7", tag: 2 }], s1: [{ id: "r1", label: "art 7", tag: 1 }] },
                  roles: { found: ["r1", "r3", "r4"] },
                },
                line: 2,
                note: "Each partition works out its averages alone: bio (6 + 8) / 2, mat (8 + 6) / 2, art (7 + 5 + 9) / 3. All three are 7.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Tap the partition that gets the art marks.", hint: "Divide 39 by 2. The remainder is the partition number." },
        explanation: "The rule is `hash(key) % partitions`. Every machine works it out alone and gets the same answer, so all rows of a key meet without anybody keeping a list. Spark's real hash is a murmur hash, not a sum of letters. For an average it would also send less than these seven rows: the next steps show how.",
      },
      {
        kind: "question",
        title: "Narrow or wide?",
        body: "Which of these need a shuffle? Pick all of them.",
        question: {
          type: "choice",
          options: ["`marks.withColumn(\"bonus\", F.col(\"mark\") + 1)`", "`marks.select(\"student\").distinct()`", "`marks.union(old_marks)`", "`marks.filter(\"subject = 'art'\")`", "`marks.orderBy(\"mark\")`"],
          answer: [1, 4],
          feedback: { 2: "`union` just puts the partitions of both tables next to each other. No row moves." },
          hint: "Ask for each one: could a teacher do it with only their own pile?",
        },
        explanation: "The same student can be in two partitions, so `distinct` must bring equal rows together. `orderBy` must put the lowest marks of **all** partitions first. The other three can be done pile by pile.",
      },
      {
        kind: "explain",
        title: "What a shuffle costs",
        body: "A shuffle is usually the most expensive part of a job:\n\n1. Each task of the first stage sorts its rows by target partition and **writes them to local disk**.\n2. Each task of the next stage **fetches** its share from every machine, over the network.\n3. Rows are turned into bytes, compressed, and turned back again.\n\nThe files on disk have a use too: if a later task fails, its input is still there.\n\nSpark saves work where it can. For a sum, count, min, max or average, each task first combines its own rows into one partial result per key, and only those are sent. You can see it in the plan of `groupBy(\"subject\").count()`, shortened here, and read from the bottom up:\n\n" +
          txt(`
HashAggregate [count]
+- Exchange (subject, 200)
   +- HashAggregate [partial_count]
      +- FileScan parquet [subject]
`) +
          "\n\n**Exchange** is the plan's word for a shuffle. Looking for `Exchange` is the quickest way to see where a query will be slow.",
      },
      {
        kind: "question",
        title: "Combine before sending",
        body: "Nine sales in three partitions:\n\n" +
          txt(`
Map 0:  tea  tea  jam
Map 1:  nut  nut  tea
Map 2:  jam  jam  jam
`) +
          "\n\nEach partition first adds up its own repeats. **Predict**: how many records still cross in the shuffle? Then check it in the lab with **Combine first** on.",
        widget: { type: "viz-lab", after: true, props: { sim: "shuffle", input: "tea:1, tea:2, jam:1, nut:3, nut:1, tea:2, jam:4, jam:2, jam:1", task: "Turn on **Combine first**, press Shuffle and count what crosses. Then try it with the switch off." } },
        question: { type: "number", answer: 5, hint: "After combining, a partition sends one record for each **different** product it holds." },
        explanation: "Map 0 sends 2 (tea, jam), Map 1 sends 2 (nut, tea), Map 2 sends 1 (jam): **5** instead of 9. With millions of rows and a few hundred keys, combining removes almost the whole shuffle. If every row had its own key, it would save nothing.",
      },
      {
        kind: "question",
        title: "The four steps of a count",
        body: "Put the steps of `marks.groupBy(\"subject\").count()` in the order they run.",
        question: {
          type: "order",
          items: ["Read a partition of the file", "Count the subjects inside that partition", "Write the partial counts to disk, sorted by target partition", "Fetch the partial counts from all machines", "Add up the partial counts of each subject"],
          hint: "What can be done before anything is sent?",
        },
        explanation: "The stage boundary sits between writing and fetching. Everything before it runs per input partition, everything after it per shuffle partition.",
      },
      {
        kind: "code",
        title: "Write a shuffle",
        body: "Write the whole trick in plain Python. `count_by_key(partitions, n)` gets lists of keys, one list per input partition. It must:\n\n1. count the keys **inside** each input partition;\n2. send each partial count to output partition `part_of(key, n)`;\n3. add the partial counts up there.\n\nReturn a pair: the `n` output partitions as dictionaries, and how many partial counts were sent. `part_of` is given: it adds up the letters (a = 1) and takes the remainder, as in the picture.\n\n" +
          py(`
parts = [["art", "mat", "art"], ["mat"]]
count_by_key(parts, 2)
# ([{"mat": 2}, {"art": 2}], 3)
`),
        language: "python",
        setup: `def part_of(key, n):
    return sum(ord(c) - 96 for c in key) % n
`,
        starter: `def count_by_key(partitions, n):
    out = [{} for _ in range(n)]
    sent = 0
    for part in partitions:
        # 1. count inside this partition
        # 2. send each partial count to out[part_of(key, n)]
        pass
    return out, sent
`,
        solution: `def count_by_key(partitions, n):
    out = [{} for _ in range(n)]
    sent = 0
    for part in partitions:
        partial = {}
        for key in part:
            partial[key] = partial.get(key, 0) + 1
        for key, count in partial.items():
            target = out[part_of(key, n)]
            target[key] = target.get(key, 0) + count
            sent += 1
    return out, sent
`,
        tests: [
          { id: "t1", description: "the example", assertionCode: `_r = count_by_key([["art", "mat", "art"], ["mat"]], 2)\nassert tuple(_r) == ([{"mat": 2}, {"art": 2}], 3), f"expected ([{{'mat': 2}}, {{'art': 2}}], 3), got {_r}"` },
          { id: "t2", description: "every key lands where its hash says", assertionCode: `_out, _sent = count_by_key([["art", "bio"], ["mat", "bio"], ["art"]], 3)\nassert _out == [{"art": 2}, {"mat": 1}, {"bio": 2}], f"with 3 partitions art (39) goes to 0, mat (34) to 1 and bio (26) to 2, got {_out}"` },
          { id: "t3", description: "counts are combined before they are sent", assertionCode: `_out, _sent = count_by_key([["art"] * 500 + ["mat"] * 300, ["art"] * 200], 2)\nassert _out == [{"mat": 300}, {"art": 700}], f"expected mat 300 and art 700, got {_out}"\nassert _sent == 3, f"partition 0 sends 2 partial counts and partition 1 sends 1: expected 3 sent, got {_sent}. Count inside the partition first"` },
          { id: "t4", description: "empty partitions", assertionCode: `_r = count_by_key([[], ["bio"], []], 4)\nassert tuple(_r) == ([{}, {}, {"bio": 1}, {}], 1), f"bio is 26 and 26 % 4 = 2; the other three partitions stay empty. Got {_r}"` },
        ],
        hints: ["Use a second dictionary, `partial`, that starts empty for every input partition.", "After counting, loop over `partial.items()`: find the target dictionary with `out[part_of(key, n)]`, add the count, and add 1 to `sent`."],
      },
      {
        kind: "recap",
        points: [
          "**Narrow** operations work inside a partition. **Wide** ones need a **shuffle**.",
          "`hash(key) % partitions` brings all rows of a key together.",
          "A shuffle writes to disk, sends over the network and starts a new stage.",
          "In a plan, a shuffle is called **Exchange**.",
          "Sums, counts and averages are combined before sending, so few distinct keys mean a small shuffle.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 4. Partitions ───────────────────────────────
  {
    id: "fnd-de-spark-4-partitions",
    title: "Partitions: how many and how big",
    summary: "Where partition counts come from, what goes wrong with too few or too many, and how to change them.",
    level: "Intermediate",
    minutes: 13,
    xp: 70,
    steps: [
      {
        kind: "explain",
        title: "Cutting the work",
        body: "Four people have to move a heap of sand. One huge sack: three people watch. Ten thousand teaspoons: everybody walks more than they carry. Buckets are about right.\n\nPartitions are Spark's buckets. Two settings decide most partition counts:\n\n- **Reading files:** at most 128 MB per partition by default (`spark.sql.files.maxPartitionBytes`).\n- **After a shuffle:** 200 partitions by default (`spark.sql.shuffle.partitions`).\n\nThe first follows the size of your data. The second is a fixed number, the same for 10 MB and for 10 TB.\n\nAdaptive execution, on by default, softens this: after a shuffle it merges small neighbouring partitions. So you may see far fewer than 200. It treats 200 as the starting number, and never goes above it by itself, except when it splits a badly skewed partition in a join.",
      },
      {
        kind: "question",
        title: "Partitions from a file",
        body: "A bike-share company has one 1,000 MB Parquet file of trips. Spark can cut such a file, and reads it on a small 4-core cluster with default settings. How many partitions does it get at least?",
        question: { type: "number", answer: 8, hint: "Divide by 128 and think about what happens to the rest." },
        explanation: "1,000 / 128 = 7.8, and a partition holds at most 128 MB, so it takes **8**. With many more cores, Spark cuts smaller pieces, so that every core gets something to do. A gzipped CSV cannot be cut at all: that would be one partition and one task.",
      },
      {
        kind: "question",
        title: "Same work, cut differently",
        body: "The job is 80 seconds of work in total, on four cores. Compare three ways to cut it.",
        widget: {
          type: "iv-trace",
          props: {
            title: "80 seconds of work on four cores",
            frames: [
              {
                lanes: {
                  axis: { from: 0, to: 45, unit: "s" },
                  lanes: [
                    { id: "c1", label: "Core 1", items: [{ id: "a", label: "part 0", at: 0, len: 40 }] },
                    { id: "c2", label: "Core 2", items: [{ id: "b", label: "part 1", at: 0, len: 40 }] },
                    { id: "c3", label: "Core 3", items: [] },
                    { id: "c4", label: "Core 4", items: [] },
                  ],
                  markers: [{ at: 40, label: "done" }],
                },
                note: "**2 partitions**: only two tasks exist, so two cores have nothing to do. 40 s.",
              },
              {
                lanes: {
                  items: {
                    c1: [{ id: "t0", label: "p0", at: 0, len: 10 }, { id: "t4", label: "p4", at: 10, len: 8 }],
                    c2: [{ id: "t1", label: "p1", at: 0, len: 10 }, { id: "t5", label: "p5", at: 10, len: 8 }],
                    c3: [{ id: "t2", label: "p2", at: 0, len: 10 }, { id: "t6", label: "p6", at: 10, len: 8 }],
                    c4: [{ id: "t3", label: "p3", at: 0, len: 10 }, { id: "t7", label: "p7", at: 10, len: 16 }],
                  },
                },
                note: "**8 partitions**, not quite equal. Better, but one of them is bigger than the rest.",
                pick: { prompt: "Which partition keeps the other cores waiting at the end? Tap it.", answer: "t7" },
              },
              {
                lanes: { roles: { removed: ["t7"] }, markers: [{ at: 18, label: "others done" }, { at: 26, label: "done" }] },
                note: "p7 ends at 26 s. The other three cores have been waiting since 18 s.",
              },
              {
                lanes: {
                  items: {
                    c1: [{ id: "u0", label: "p0", at: 0, len: 5 }, { id: "u4", label: "p4", at: 5, len: 5 }, { id: "u8", label: "p8", at: 10, len: 5 }, { id: "u12", label: "p12", at: 15, len: 5 }],
                    c2: [{ id: "u1", label: "p1", at: 0, len: 5 }, { id: "u5", label: "p5", at: 5, len: 5 }, { id: "u9", label: "p9", at: 10, len: 5 }, { id: "u13", label: "p13", at: 15, len: 5 }],
                    c3: [{ id: "u2", label: "p2", at: 0, len: 5 }, { id: "u6", label: "p6", at: 5, len: 5 }, { id: "u10", label: "p10", at: 10, len: 5 }, { id: "u14", label: "p14", at: 15, len: 5 }],
                    c4: [{ id: "u3", label: "p3", at: 0, len: 5 }, { id: "u7", label: "p7", at: 5, len: 5 }, { id: "u11", label: "p11", at: 10, len: 5 }, { id: "u15", label: "p15", at: 15, len: 5 }],
                  },
                  markers: [{ at: 20, label: "done" }],
                },
                note: "**16 partitions**: 20 s, and no four cores can do 80 s of work faster. Small pieces are easier to spread evenly.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Tap the partition that ends last.", hint: "Which bar reaches furthest to the right?" },
        explanation: "More partitions than cores gives Spark room to even things out. Spark's tuning guide suggests 2 to 3 tasks per core. The other limit is start-up cost: tasks much shorter than about 200 ms spend their time being launched.",
      },
      {
        kind: "question",
        title: "Pick the number",
        body: "A shuffle will write 50,000 MB. You want partitions of about 125 MB, a common target. What do you set `spark.sql.shuffle.partitions` to?",
        question: { type: "number", answer: 400, hint: "Total size divided by the size of one partition." },
        explanation: "50,000 / 125 = **400**. With the default of 200 each task would get 250 MB, and may no longer fit in memory. If you are unsure, set it too high rather than too low: adaptive execution merges small partitions, but it does not cut an evenly large one.",
      },
      {
        kind: "explain",
        title: "Changing the number yourself",
        body: "| Call | What it does |\n| --- | --- |\n| `repartition(50)` | deals the rows out evenly over 50 partitions, with a **shuffle** |\n| `repartition(\"city\")` | puts equal cities in one partition, with a **shuffle** |\n| `coalesce(3)` | glues existing partitions together, **without** a shuffle. It can only go down |\n\nA common reason is writing files: each partition becomes at least one output file. If 900 small partitions reach the end of a job, you get 900 small files, and everyone who reads them later pays for that.\n\n`coalesce` looks like the free choice, but it has a catch. It is narrow, so it does not start a new stage. The **whole stage before it** then runs with that few tasks as well.",
      },
      {
        kind: "question",
        title: "Glue, don't sort",
        body: "Six partitions of trips are glued together with `trips.coalesce(3)`.",
        widget: {
          type: "iv-trace",
          props: {
            title: "trips.coalesce(3)",
            frames: [
              {
                lanes: {
                  lanes: [
                    { id: "p0", label: "Part 0", items: [{ id: "a", label: "90 MB", tag: 1 }] },
                    { id: "p1", label: "Part 1", items: [{ id: "b", label: "10 MB", tag: 1 }] },
                    { id: "p2", label: "Part 2", items: [{ id: "c", label: "80 MB", tag: 2 }] },
                    { id: "p3", label: "Part 3", items: [{ id: "d", label: "85 MB", tag: 2 }] },
                    { id: "p4", label: "Part 4", items: [{ id: "e", label: "5 MB", tag: 3 }] },
                    { id: "p5", label: "Part 5", items: [{ id: "f", label: "8 MB", tag: 3 }] },
                  ],
                },
                note: "Coalesce does not look at sizes. Here it joins neighbours in pairs: 0 with 1, 2 with 3, 4 with 5.",
                pick: { prompt: "Which partition ends up in the **biggest** pair, together with Part 2? Tap its row.", answer: "p3" },
              },
              {
                lanes: {
                  lanes: [
                    { id: "p0", label: "New 0", items: [{ id: "a", label: "90 MB", tag: 1 }, { id: "b", label: "10 MB", tag: 1 }] },
                    { id: "p2", label: "New 1", items: [{ id: "c", label: "80 MB", tag: 2 }, { id: "d", label: "85 MB", tag: 2 }] },
                    { id: "p4", label: "New 2", items: [{ id: "e", label: "5 MB", tag: 3 }, { id: "f", label: "8 MB", tag: 3 }] },
                  ],
                  roles: { swap: ["b", "d", "f"] },
                  badges: { p0: "100 MB", p2: "165 MB", p4: "13 MB" },
                },
                note: "No row was sorted or hashed, so it was cheap. The result is lopsided: 165 MB next to 13 MB.",
              },
              {
                lanes: {
                  items: { p0: [{ id: "a", label: "92.7 MB" }], p2: [{ id: "c", label: "92.7 MB" }], p4: [{ id: "e", label: "92.7 MB" }] },
                  roles: { found: ["a", "c", "e"] },
                },
                note: "`repartition(3)` would shuffle all 278 MB and deal the rows out evenly: about 92.7 MB each.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Tap the partition that joins Part 2.", hint: "The pairs are 0+1, 2+3 and 4+5." },
        explanation: "`coalesce` is cheap and may be uneven. `repartition` costs a shuffle and is even. On a real cluster, coalesce prefers to join partitions that sit on the same machine.",
      },
      {
        kind: "question",
        title: "The slow single file",
        body: "This job used to take 5 minutes on 200 cores. Since someone added `coalesce(1)`, to get one file, it takes hours:\n\n" +
          py(`
(trips
  .filter("city = 'Ghent'")
  .withColumn("km", km_of("route"))
  .coalesce(1)
  .write.parquet("ghent/"))
`) +
          "\n\nWhy?",
        question: {
          type: "choice",
          options: ["Writing one file is always that slow", "coalesce(1) shuffles all the trips first", "Parquet cannot hold that many rows in one file", "Filter and withColumn now run in one task as well"],
          answer: 3,
          feedback: {
            0: "The file holds one city. Writing it is not the slow part.",
            1: "`coalesce` avoids a shuffle. That is exactly the problem here.",
            2: "Parquet files can hold billions of rows.",
          },
          hint: "There is no shuffle in this job. How many stages does it have, and how many tasks?",
        },
        explanation: "Without a shuffle the job is one stage, and `coalesce(1)` gives that stage one task: one core reads and filters everything. `repartition(1)` fixes it. The filter runs on 200 cores, and only its small result is shuffled to one task.",
      },
      {
        kind: "code",
        title: "Pack files into partitions",
        body: "Write the rule Spark uses when it reads files, in plain Python. `count_partitions(files_mb, max_mb=128, open_mb=4)`:\n\n1. Cut every file into pieces of at most `max_mb`.\n2. Take the pieces from **large to small**. If `current + piece` is more than `max_mb`, close the partition and start a new one with `current = 0`.\n3. Then add `piece + open_mb` to `current`. Opening a file costs time, so Spark counts each piece as 4 MB bigger than it is.\n\nReturn the number of partitions.\n\n" +
          py(`
count_partitions([1000])       # 8

# only 100 MB, but 100 files
count_partitions([1] * 100)    # 4
`),
        language: "python",
        starter: `def count_partitions(files_mb, max_mb=128, open_mb=4):
    pieces = []
    # 1. cut the files
    # 2. and 3. pack the pieces, large to small
    return 0
`,
        solution: `def count_partitions(files_mb, max_mb=128, open_mb=4):
    pieces = []
    for size in files_mb:
        while size > max_mb:
            pieces.append(max_mb)
            size -= max_mb
        if size > 0:
            pieces.append(size)
    pieces.sort(reverse=True)
    if not pieces:
        return 0
    partitions = 1
    current = 0
    for piece in pieces:
        if current + piece > max_mb:
            partitions += 1
            current = 0
        current += piece + open_mb
    return partitions
`,
        tests: [
          { id: "t1", description: "one big file", assertionCode: `_r = count_partitions([1000])\nassert _r == 8, f"seven pieces of 128 and one of 104 make 8 partitions, got {_r}"\n_r = count_partitions([128])\nassert _r == 1, f"exactly 128 MB is one partition, got {_r}"` },
          { id: "t2", description: "a hundred tiny files", assertionCode: `_r = count_partitions([1] * 100)\nassert _r == 4, f"each 1 MB file counts as 5 MB, so 26 fit in a partition: expected 4, got {_r}. Did you add open_mb?"` },
          { id: "t3", description: "rests are packed after the big pieces", assertionCode: `_r = count_partitions([200, 200])\nassert _r == 4, f"pieces 128, 128, 72, 72 do not fit together in pairs: expected 4, got {_r}"\n_r = count_partitions([20, 128, 20])\nassert _r == 2, f"largest first: 128 alone, then 20 and 20 together. Expected 2, got {_r}"` },
          { id: "t4", description: "other limits, and no files", assertionCode: `_r = count_partitions([30, 30, 30], max_mb=64, open_mb=0)\nassert _r == 2, f"two files of 30 fit in 64, the third does not: expected 2, got {_r}"\n_r = count_partitions([])\nassert _r == 0, f"no files, no partitions: got {_r}"` },
        ],
        hints: ["Cut with a loop: while the size is above `max_mb`, append `max_mb` and subtract it. Then append the rest.", "Sort the pieces with `reverse=True`. Check `current + piece > max_mb` **before** you add the piece, without the opening cost."],
      },
      {
        kind: "recap",
        points: [
          "Reading gives partitions of at most 128 MB. A shuffle starts with 200, whatever the size.",
          "Too few partitions leave cores idle and overfill memory. Too many waste time on starting tasks.",
          "Aim for more partitions than cores, often 100 to 200 MB each.",
          "`repartition` shuffles and is even. `coalesce` glues, and slows down the stage before it.",
          "Each partition you write becomes at least one file. Watch for thousands of tiny ones.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 5. Joins ───────────────────────────────
  {
    id: "fnd-de-spark-5-joins",
    title: "Joins: broadcast, sort-merge and hash",
    summary: "Three ways to bring matching rows together, when Spark picks which, and how to steer it.",
    level: "Intermediate",
    minutes: 14,
    xp: 80,
    steps: [
      {
        kind: "explain",
        title: "Bring the list to the parcels",
        body: "A parcel firm has 3 billion scans and a list of 900 depots. Each scan has a depot code, and you want the depot's city next to it. A scan and its depot must be on the same machine to be joined.\n\nYou could carry all scans and all depots to common meeting points. But it is far easier to photocopy the depot list and hand a copy to everyone. The scans stay where they are.\n\nSpark knows both ways, and a mix:\n\n| Join | What moves | Good for |\n| --- | --- | --- |\n| **Broadcast hash join** | the small table, whole, to every executor | big with small |\n| **Sort-merge join** | both tables, shuffled by key, then sorted | big with big |\n| **Shuffled hash join** | both tables, shuffled, then a lookup table per partition instead of sorting | when one side is clearly smaller |\n\nSpark broadcasts a side when it expects it to be at most **10 MB** (`spark.sql.autoBroadcastJoinThreshold`). Otherwise it normally takes a sort-merge join.",
      },
      {
        kind: "question",
        title: "Count what moves",
        body: "The lab joins 10 sales with a price list of 4 rows, on 3 executors. **Predict**: with a sort-merge join, how many rows go through the shuffle? Then run both joins and compare.",
        widget: { type: "viz-lab", after: true, props: { sim: "spark-join", task: "Run **Sort-merge join**, then **Broadcast join**. Which one moves fewer rows? Then take 4 executors and 6 prices, and run both again." } },
        question: { type: "number", answer: 14, hint: "Which of the two tables is shuffled in a sort-merge join?" },
        explanation: "Both tables are shuffled: 10 + 4 = **14** rows. The broadcast sends 4 rows to each of 3 executors, 12 in all. Here that is close. With 3 billion scans and 900 depots it is not: the scans would all have to move.",
      },
      {
        kind: "question",
        title: "Zip two sorted lists",
        body: "After the shuffle, a sort-merge join walks two sorted lists side by side, with a finger on each. Two rules: equal keys give a result, and when the keys differ, one finger moves on.",
        widget: {
          type: "iv-trace",
          props: {
            title: "The merge in one partition",
            frames: [
              {
                lanes: {
                  lanes: [
                    { id: "sc", label: "Scans", items: [{ id: "s1", label: "A7", tag: 1 }, { id: "s2", label: "A7", tag: 1 }, { id: "s3", label: "B2", tag: 2 }, { id: "s4", label: "D4", tag: 4 }] },
                    { id: "de", label: "Depots", items: [{ id: "d1", label: "A7", tag: 1 }, { id: "d2", label: "B2", tag: 2 }, { id: "d3", label: "C1", tag: 3 }, { id: "d4", label: "D4", tag: 4 }] },
                  ],
                  markers: [{ lane: "sc", at: 0, label: "here" }, { lane: "de", at: 0, label: "here" }],
                  roles: { found: ["s1", "d1"] },
                },
                vars: { "joined rows": 1 },
                note: "Both fingers are at A7: a match. The scan gets its depot, and the finger on the scans moves on.",
              },
              {
                lanes: { markers: [{ lane: "sc", at: 1, label: "here" }, { lane: "de", at: 0, label: "here" }], roles: { found: ["s2", "d1"] }, done: ["s1"] },
                vars: { "joined rows": 2 },
                note: "The next scan is A7 too, so it matches the same depot row. Many scans can share one depot.",
              },
              {
                lanes: { markers: [{ lane: "sc", at: 2, label: "here" }, { lane: "de", at: 0, label: "here" }], done: ["s1", "s2"] },
                note: "Now the scans are at **B2** and the depots still at **A7**. No match.",
                pick: { prompt: "Which list's finger moves on? Tap that row.", answer: "de" },
              },
              {
                lanes: { markers: [{ lane: "sc", at: 2, label: "here" }, { lane: "de", at: 1, label: "here" }], roles: { found: ["s3", "d2"] }, done: ["s1", "s2", "d1"] },
                vars: { "joined rows": 3 },
                note: "The **smaller** key moves. The lists are sorted, so no later scan can be A7 again. Now both are at B2.",
              },
              {
                lanes: { markers: [{ lane: "sc", at: 3, label: "here" }, { lane: "de", at: 2, label: "here" }], roles: { compare: ["s4", "d3"] }, done: ["s1", "s2", "s3", "d1", "d2"] },
                note: "D4 against C1: C1 is smaller, so the depots move on. C1 had no scans, and an inner join leaves it out.",
              },
              {
                lanes: { markers: [{ lane: "sc", at: 3, label: "here" }, { lane: "de", at: 3, label: "here" }], roles: { found: ["s4", "d4"] }, done: ["s1", "s2", "s3", "d1", "d2", "d3"] },
                vars: { "joined rows": 4 },
                note: "A match at D4, and done: 4 joined rows from a single walk over each list.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Tap the list whose finger moves on.", hint: "Both lists are sorted. Which of the two keys can never match anything that is still to come?" },
        explanation: "Sorting costs time, but the merge needs little memory: just the rows of the current key. If the sort does not fit in memory, it can use the disk. That is why this join works for tables of any size.",
      },
      {
        kind: "explain",
        title: "Steering the choice",
        body: "Spark decides by **estimated** size, and estimates can be wrong, above all after filters and earlier joins. You can say what you know:\n\n" +
          py(`
from pyspark.sql import functions as F

# copy depots to every executor
scans.join(F.broadcast(depots), "depot")

# ask for a sort-merge join
scans.join(depots.hint("merge"), "depot")
`) +
          "\n\nIn the plan, look for `BroadcastHashJoin`, `SortMergeJoin` or `ShuffledHashJoin`. Spark 4 can also change its mind while the query runs: when a side turns out small enough after its shuffle, adaptive execution switches to a broadcast.\n\n**Two dangers of broadcasting:**\n\n- The copy must fit in the memory of the driver **and** of each executor. A few hundred megabytes compressed on disk can be gigabytes in memory. A `broadcast()` that was fine last year can crash the job once the table has grown.\n- It does not work in every direction. In a left join, only the **right** table can be broadcast.",
      },
      {
        kind: "question",
        title: "The other way round",
        body: "Now you want **every depot**, also those without scans:\n\n" +
          py(`
(depots.hint("broadcast")
       .join(scans, "depot", "left"))
`) +
          "\n\nDepots is tiny, scans is huge. Spark ignores the hint and takes a sort-merge join. Why can't it broadcast depots here?",
        question: {
          type: "choice",
          options: ["No executor can tell alone that a depot has no scans", "Hints only work on the table on the right-hand side", "Depots is too small to be worth copying", "Spark never broadcasts in outer joins"],
          answer: 0,
          feedback: {
            1: "Hints may be on either side. In an inner join this one would be followed.",
            2: "Small is exactly what you want for a broadcast.",
            3: "It does: in a left join it can broadcast the right-hand table.",
          },
          hint: "Every executor sees all depots, but only its own part of the scans. When may it write \"depot X, no scans\"?",
        },
        explanation: "An executor that finds no scans for depot X knows only about its own scans. Another one may have some. In a sort-merge join all scans of X are in one place, so the answer is certain. A way around it: inner join with a broadcast first, then add the missing depots.",
      },
      {
        kind: "question",
        title: "The price of copying",
        body: "The depot table is 8 MB in memory. The cluster has 50 executors. How many MB does a broadcast send to the executors in total?",
        question: { type: "number", answer: 400, unit: "MB", hint: "Each executor needs a full copy." },
        explanation: "8 × 50 = **400** MB. Compare that with shuffling 3 billion scans, which would be hundreds of gigabytes. The executors pass pieces of the copy to each other, so the driver does not have to send it 50 times.",
      },
      {
        kind: "question",
        title: "Which one is cheaper?",
        body: "Two tables, a number of executors, and a choice. Open the **Practice** tab and answer two questions correctly.",
        widget: { type: "viz-lab", props: { sim: "spark-join", practice: ["cheaper"], task: "Work out both numbers: small × executors, and big + small." } },
        question: { type: "widget", goal: { practiceCorrect: 2 }, prompt: "Get two answers right.", hint: "Broadcast sends the small table once per executor. Sort-merge sends both tables once." },
        explanation: "Counting rows gives the direction, not the exact cost. Spark compares bytes, and a sort-merge join also pays for writing, sorting and reading both sides.",
      },
      {
        kind: "code",
        title: "Write a broadcast join",
        body: "Write what each executor does, in plain Python. `broadcast_join(big_parts, small)` gets the big table as a list of partitions, each a list of `(key, value)`, and the small table as one list of `(key, value)`.\n\n1. Build a lookup table from `small`, once.\n2. For every row of every partition, output `(key, big value, small value)` for **each** match.\n\nReturn a list of partitions, as many as came in. It is an inner join: rows without a match disappear.\n\n" +
          py(`
scans = [
    [("A7", "p1"), ("B2", "p2")],
    [("Z9", "p3")],
]
depots = [("A7", "Lyon"),
          ("B2", "Bern")]

broadcast_join(scans, depots)
# [[("A7", "p1", "Lyon"),
#   ("B2", "p2", "Bern")],
#  []]
`),
        language: "python",
        starter: `def broadcast_join(big_parts, small):
    lookup = {}
    # 1. fill the lookup table from small
    # 2. look every big row up, partition by partition
    return []
`,
        solution: `def broadcast_join(big_parts, small):
    lookup = {}
    for key, value in small:
        lookup.setdefault(key, []).append(value)
    out = []
    for part in big_parts:
        joined = []
        for key, value in part:
            for other in lookup.get(key, []):
                joined.append((key, value, other))
        out.append(joined)
    return out
`,
        tests: [
          { id: "t1", description: "the example", assertionCode: `_r = broadcast_join([[("A7", "p1"), ("B2", "p2")], [("Z9", "p3")]], [("A7", "Lyon"), ("B2", "Bern")])\n_r = [[tuple(x) for x in p] for p in _r]\nassert _r == [[("A7", "p1", "Lyon"), ("B2", "p2", "Bern")], []], f"got {_r}"` },
          { id: "t2", description: "many big rows share one small row", assertionCode: `_r = broadcast_join([[("A7", i) for i in range(3)], [("A7", 3)]], [("A7", "Lyon")])\n_n = [len(p) for p in _r]\nassert _n == [3, 1], f"every scan of A7 gets a result, in its own partition: expected 3 and 1 rows, got {_n}"` },
          { id: "t3", description: "a key that is in the small table twice", assertionCode: `_r = broadcast_join([[("A7", "p1")]], [("A7", "Lyon"), ("A7", "Lyon Sud")])\n_r = sorted(tuple(x) for x in _r[0])\nassert _r == [("A7", "p1", "Lyon"), ("A7", "p1", "Lyon Sud")], f"a join gives one row per matching pair, so 2 rows here, got {_r}. A plain dict keeps only the last one"` },
          { id: "t4", description: "empty tables", assertionCode: `_r = broadcast_join([[("A7", "p1")], []], [])\nassert _r == [[], []], f"nothing matches, but both partitions are still there: expected [[], []], got {_r}"` },
        ],
        hints: ["A key can appear more than once in `small`, so let the lookup table hold a **list** of values per key.", "`lookup.setdefault(key, []).append(value)` fills it. `lookup.get(key, [])` gives an empty list when there is no match."],
      },
      {
        kind: "recap",
        points: [
          "Matching rows must meet on one machine: copy one table, or shuffle both.",
          "**Broadcast**: small table to every executor, the big one stays. Default limit 10 MB.",
          "**Sort-merge**: both sides shuffled and sorted, then one walk. Works at any size.",
          "`F.broadcast(df)` steers Spark, but the copy must fit in memory everywhere.",
          "In a left join only the right table can be broadcast.",
          "Check the plan: `BroadcastHashJoin` or `SortMergeJoin`.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 6. Skew ───────────────────────────────
  {
    id: "fnd-de-spark-6-skew",
    title: "Data skew and salting",
    summary: "Why 199 tasks finish in seconds and the last one takes an hour, and how to break up a hot key.",
    level: "Intermediate",
    minutes: 14,
    xp: 80,
    steps: [
      {
        kind: "explain",
        title: "Everyone in one queue",
        body: "A supermarket opens ten tills, but sends customers to a till by the first letter of their name. On the day of the Smith family reunion, till S has a queue around the block and the other nine cashiers read a magazine.\n\nA shuffle has the same weakness. `hash(key) % partitions` spreads the **keys** evenly. It knows nothing about how many **rows** each key has. When one key holds a large share of the rows, all of them go to one partition and one task. This is **data skew**, and the slow task is a **straggler**.\n\nReal causes: one customer who is a hundred times bigger than the others, a bot, a country, and very often a value that means \"unknown\", such as `NULL`, `0` or an empty string.\n\n**How to spot it:** a stage sits at 199 of 200 tasks for a long time. The longest task takes many times the median.",
      },
      {
        kind: "question",
        title: "One hot venue",
        body: "Ticket scans are grouped by venue. The arena has 640 MB of rows, five smaller venues have 40 to 80 MB. A task handles 10 MB per second, and there are 4 cores. **Predict**: after how many seconds is the stage done? Then run it.",
        widget: { type: "viz-lab", after: true, props: { sim: "data-skew", allow: ["plain"], task: "Press **Run as it is**. Then try 8 partitions and 6 cores. Does it get faster?" } },
        question: { type: "number", answer: 64, unit: "seconds", hint: "All rows of the arena are in one partition, and one task reads it." },
        explanation: "One task has to read all 640 MB of the arena: **64** seconds. The other cores finish within 12 seconds and wait. More partitions or more cores change nothing, because a single key is never divided.",
      },
      {
        kind: "question",
        title: "What helps?",
        body: "Two big tables are joined on `venue`, and one venue holds 60% of all rows. The stage has 200 tasks, and one of them runs for an hour. What makes it faster?",
        question: {
          type: "choice",
          options: ["Doubling the number of executors", "Raising the shuffle partitions to 2,000", "Splitting that venue's rows over several tasks", "Caching both tables before the join"],
          answer: 2,
          feedback: {
            0: "The extra executors have nothing to do. One task runs on one core.",
            1: "The other venues spread out more, but the hot one still hashes to a single partition.",
            3: "Caching saves reading the tables again. The rows are as unevenly spread as before.",
          },
          hint: "What limits the time: the number of workers, or the size of one piece of work?",
        },
        explanation: "The largest piece of work sets the time. So the piece itself must be cut. (For a plain `count` or `sum`, Spark already combines rows before the shuffle, which hides this problem. It bites for joins, window functions, `collect_list` and grouped pandas functions.)",
      },
      {
        kind: "explain",
        title: "A pinch of salt",
        body: "**Salting** gives the rows of a hot key different keys on purpose. You add a small random number, the salt. `arena` becomes `arena0`, `arena1`, `arena2`, `arena3`, and those hash to different partitions.\n\nThe price is that the rows of the arena are no longer together, so you need a second step.\n\n**For an aggregate**, group twice: first by key and salt, then by key alone. The second step has only a few rows per key.\n\n**For a join**, the other table needs a matching row for **each** salt, so copy its rows once per salt:\n\n" +
          py(`
from pyspark.sql import functions as F
N = 8

# big side: one random salt per row
scans_s = scans.withColumn(
    "salt", F.floor(F.rand() * N))

# small side: every row, once per salt
salts = spark.range(N).toDF("salt")
venues_s = venues.crossJoin(salts)

joined = (scans_s
    .join(venues_s, ["venue", "salt"])
    .drop("salt"))
`) +
          "\n\nWith 8 salts the small side becomes 8 times as big. Keep the number low, and if you can, salt only the hot keys. If the other table is small enough, a broadcast join is simpler still: no shuffle, no skew.",
      },
      {
        kind: "question",
        title: "Salt the arena",
        body: "Same tickets, same four cores. Salt the hot key and get the stage from 64 seconds to under 30.",
        widget: { type: "viz-lab", props: { sim: "data-skew", allow: ["plain", "salt"], task: "Try 2 salts and 4 salts. Watch where `arena0`, `arena1`… land." } },
        question: { type: "widget", goal: { ran: "salt" }, prompt: "Run **Salt the hot key** and compare the stage times.", hint: "The number of salts is next to the button." },
        explanation: "With 4 salts the arena becomes four keys of 160 MB on four partitions, and the stage ends at 28 s. With 2 salts it takes 40 s: `arena1` lands next to the zoo. Hashing spreads things by luck, so a few more salts than you need is wise.",
      },
      {
        kind: "question",
        title: "Fill in the salted average",
        body: "An average per venue, in two steps. Which words are missing? Mind the second step: it must be right for groups of different sizes.",
        question: {
          type: "blanks",
          language: "python",
          code: `salt = F.floor(F.rand() * 8)
step1 = (scans
    .withColumn("salt", salt)
    .groupBy("venue", {{0}})
    .agg(F.sum("wait").alias("s"),
         F.{{1}}("wait").alias("n")))

average = F.sum("s") / F.sum({{3}})
step2 = (step1
    .groupBy({{2}})
    .agg(average.alias("avg_wait")))`,
          answers: [["\"salt\""], ["count"], ["\"venue\""], ["\"n\""]],
          options: ["\"salt\"", "\"venue\"", "count", "avg", "\"n\"", "\"s\""],
          hint: "Step 1 keeps two numbers per piece. Step 2 forgets the salt and divides the total sum by the total number of rows.",
        },
        explanation: "Step 1 spreads a venue over up to 8 groups. Step 2 brings at most 8 rows per venue together. Averaging the 8 averages would be wrong, because the pieces are not equally large. So carry the sum and the count.",
      },
      {
        kind: "explain",
        title: "NULLs, and help from Spark",
        body: "**Rows without a key.** NULL never equals anything, so a row with a NULL key cannot match in a join. For an inner join, Spark filters those rows out before the shuffle. For a left join they must stay in the result, so all of them are sent to the same partition, for nothing. Split them off, join the rest, and `unionByName` them back. (Spark 4.3 has a setting that spreads them, `spark.sql.shuffle.spreadNullJoinKeys.enabled`. It is off by default.)\n\n**Adaptive execution** can cut a skewed partition by itself. With default settings it does so when all of this is true:\n\n- it is a **join** that was shuffled, not a `groupBy`;\n- the partition is bigger than **256 MB**;\n- and bigger than **5 times the median** partition.\n\nEach piece is then joined with the full matching partition of the other side.\n\nSome skew stays even then. In a left join, only the left table can be cut. And Spark leaves the partition whole if cutting it would cost an extra shuffle, as with a `groupBy` on the join key right after the join.\n\nSo on Spark 3.2 and later, check first whether the skew is already handled before you add salt.",
      },
      {
        kind: "question",
        title: "Will Spark split it?",
        body: "Read the partition sizes and apply the two limits. Open the **Practice** tab and answer two questions correctly.",
        widget: { type: "viz-lab", props: { sim: "data-skew", practice: ["aqe-splits"], task: "Find the median first. Then test: more than 5 × the median, and more than 256 MB?" } },
        question: { type: "widget", goal: { practiceCorrect: 2 }, prompt: "Get two answers right.", hint: "The median is the middle value after sorting. Both limits must be passed." },
        explanation: "The two limits protect small jobs: cutting a 40 MB partition would cost more than it saves. The flip side is that a 250 MB straggler among 20 MB partitions stays as it is, unless you lower the limits.",
      },
      {
        kind: "code",
        title: "Salt an average",
        body: "Write the two-step average in plain Python. `salted_average(rows, salts)` gets a list of `(key, value)`. Use the row's position as salt: row `i` gets salt `i % salts`.\n\n1. Build `partial`: for each `(key, salt)` a pair `(sum, count)`.\n2. Combine the partials into one average per key.\n\nReturn `(partial, averages)`, both dictionaries.\n\n" +
          py(`
rows = [("arena", 10), ("arena", 20),
        ("arena", 60), ("zoo", 5)]
salted_average(rows, 2)
# ({("arena", 0): (70, 2),
#   ("arena", 1): (20, 1),
#   ("zoo", 1): (5, 1)},
#  {"arena": 30.0, "zoo": 5.0})
`),
        language: "python",
        starter: `def salted_average(rows, salts):
    partial = {}
    averages = {}
    # step 1: partial[(key, i % salts)] = (sum, count)
    # step 2: combine the partials of each key
    return partial, averages
`,
        solution: `def salted_average(rows, salts):
    partial = {}
    for i, (key, value) in enumerate(rows):
        s, n = partial.get((key, i % salts), (0, 0))
        partial[(key, i % salts)] = (s + value, n + 1)
    totals = {}
    for (key, _salt), (s, n) in partial.items():
        ts, tn = totals.get(key, (0, 0))
        totals[key] = (ts + s, tn + n)
    averages = {key: s / n for key, (s, n) in totals.items()}
    return partial, averages
`,
        tests: [
          { id: "t1", description: "the partial sums and counts", assertionCode: `_p, _a = salted_average([("arena", 10), ("arena", 20), ("arena", 60), ("zoo", 5)], 2)\n_p = {k: tuple(v) for k, v in _p.items()}\nassert _p == {("arena", 0): (70, 2), ("arena", 1): (20, 1), ("zoo", 1): (5, 1)}, f"rows 0 and 2 get salt 0, rows 1 and 3 get salt 1. Got {_p}"` },
          { id: "t2", description: "the average is of the rows, not of the pieces", assertionCode: `_p, _a = salted_average([("arena", 10), ("arena", 20), ("arena", 60), ("zoo", 5)], 2)\nassert _a == {"arena": 30, "zoo": 5}, f"(10 + 20 + 60) / 3 = 30. Averaging the two averages 35 and 20 gives 27.5, which is wrong. Got {_a}"` },
          { id: "t3", description: "no group is larger than its share", assertionCode: `_p, _a = salted_average([("arena", 1)] * 1000, 8)\n_n = [v[1] for v in _p.values()]\nassert len(_p) == 8 and max(_n) == 125, f"1000 rows over 8 salts are 125 each, got groups of {_n}"\nassert _a == {"arena": 1}, f"expected an average of 1, got {_a}"` },
          { id: "t4", description: "one salt, and no rows", assertionCode: `_p, _a = salted_average([("a", 1), ("a", 2)], 1)\nassert _a == {"a": 1.5}, f"one salt is no salting at all: expected 1.5, got {_a}"\nassert tuple(salted_average([], 4)) == ({}, {}), "no rows give two empty dictionaries"` },
        ],
        hints: ["`enumerate(rows)` gives you the position. Use `partial.get((key, salt), (0, 0))` to start a new pair.", "In step 2 add up sums and counts per key first. Divide only at the very end."],
      },
      {
        kind: "recap",
        points: [
          "Hashing spreads **keys** evenly, not **rows**. One hot key makes one slow task.",
          "Signs: a stage stuck at its last task, and a maximum far above the median.",
          "More executors or partitions do not cut a single key.",
          "**Salting** does: add a salt, then combine in a second step (or copy the other join side).",
          "Combine sums and counts, never averages.",
          "Adaptive execution splits skewed **joins** above 256 MB and 5 × the median.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 7. AQE ───────────────────────────────
  {
    id: "fnd-de-spark-7-aqe",
    title: "Adaptive query execution",
    summary: "How Spark changes its plan halfway through a query, with real numbers instead of guesses.",
    level: "Intermediate",
    minutes: 12,
    xp: 70,
    steps: [
      {
        kind: "explain",
        title: "A route that updates itself",
        body: "You can print directions at home, or use a satnav. The printout was made before anybody knew about today's roadworks. The satnav looks at the road again at each junction.\n\nClassic Spark made one plan before the start, from estimates. **Adaptive query execution** (**AQE**) is the satnav. A shuffle is its junction: when a stage has written its shuffle files, Spark knows exactly how many bytes and rows each partition holds. With those numbers it plans the rest again.\n\nAQE is on by default since Spark 3.2 (`spark.sql.adaptive.enabled`). It makes three kinds of change:\n\n| Change | When |\n| --- | --- |\n| **Merge** small shuffle partitions | nearly always |\n| **Switch** a sort-merge join to a broadcast join | one side turns out below 10 MB |\n| **Split** a skewed partition of a join | above 256 MB and 5 × the median |",
      },
      {
        kind: "question",
        title: "Merging small partitions",
        body: "A lab groups test results. The shuffle was cut into 8 partitions, and some are tiny. AQE merges **neighbours** until the next one would push the group over the target. Here the target is 64 MB.",
        widget: {
          type: "iv-trace",
          props: {
            title: "Eight partitions, target 64 MB",
            frames: [
              {
                lanes: {
                  lanes: [
                    { id: "before", label: "Shuffle partitions (MB)", items: [{ id: "p0", label: "20" }, { id: "p1", label: "30" }, { id: "p2", label: "10" }, { id: "p3", label: "50" }, { id: "p4", label: "5" }, { id: "p5", label: "40" }, { id: "p6", label: "20" }, { id: "p7", label: "12" }] },
                    { id: "t0", label: "Task 0", items: [] },
                    { id: "t1", label: "Task 1", items: [] },
                    { id: "t2", label: "Task 2", items: [] },
                    { id: "t3", label: "Task 3", items: [] },
                  ],
                  badges: { p0: "0", p1: "1", p2: "2", p3: "3", p4: "4", p5: "5", p6: "6", p7: "7" },
                },
                note: "Without AQE this would be 8 tasks. The first task starts with partition 0 and keeps taking the next one.",
                pick: { prompt: "Which partition is the first that no longer fits in Task 0? Tap it.", answer: "p3" },
              },
              {
                lanes: {
                  items: { before: [{ id: "p3", label: "50", at: 3 }, { id: "p4", label: "5" }, { id: "p5", label: "40" }, { id: "p6", label: "20" }, { id: "p7", label: "12" }], t0: [{ id: "p0", label: "20" }, { id: "p1", label: "30" }, { id: "p2", label: "10" }] },
                  roles: { swap: ["p0", "p1", "p2"] },
                  badges: { t0: "60 MB", p3: "3", p4: "4", p5: "5", p6: "6", p7: "7" },
                },
                note: "20 + 30 + 10 = 60. Adding 50 would make 110, so partition 3 starts a new task.",
              },
              {
                lanes: {
                  items: { before: [{ id: "p5", label: "40", at: 5 }, { id: "p6", label: "20" }, { id: "p7", label: "12" }], t1: [{ id: "p3", label: "50" }, { id: "p4", label: "5" }] },
                  roles: { swap: ["p3", "p4"] },
                  badges: { t0: "60 MB", t1: "55 MB", p5: "5", p6: "6", p7: "7" },
                },
                note: "50 + 5 = 55. Adding 40 would make 95, so Task 1 is full too.",
              },
              {
                lanes: {
                  items: { before: [], t2: [{ id: "p5", label: "40" }, { id: "p6", label: "20" }], t3: [{ id: "p7", label: "12" }] },
                  roles: { swap: ["p5", "p6", "p7"] },
                  badges: { t0: "60 MB", t1: "55 MB", t2: "60 MB", t3: "12 MB" },
                },
                note: "8 partitions became 4 tasks. The files were not rewritten: a task just reads several partitions in a row.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Tap the first partition that does not fit.", hint: "Add them up from the left: 20, 50, 60…" },
        explanation: "Because of merging, you can start with a generous number of shuffle partitions and let AQE bring it down.\n\nOne detail to know: 64 MB is the advised size, but by default Spark values parallelism more. It aims lower than 64 MB if that keeps all cores busy, down to 1 MB. To make it respect 64 MB, set `parallelismFirst` to `false`. It is one of the settings under `spark.sql.adaptive`.",
      },
      {
        kind: "question",
        title: "The limit for skew",
        body: "The median partition of a join is 40 MB. With default settings, above how many MB does AQE call a partition skewed?",
        question: { type: "number", answer: 256, unit: "MB", hint: "There are two limits, 5 × the median and 256 MB. A partition has to be above both." },
        explanation: "5 × 40 = 200, but the second limit is **256** MB, and both must be passed. With a median of 100 MB the answer would be 500.",
      },
      {
        kind: "question",
        title: "A straggler that stays",
        body: "The arena now has 240 MB. The other three partitions hold 40 MB each. The join runs with AQE and default settings. **Predict** what AQE does, then run it.",
        widget: { type: "viz-lab", after: true, props: { sim: "data-skew", input: "arena:240, club:20, hall:30, park:20, zoo:40, dome:10", allow: ["plain", "aqe"], task: "Press **Let AQE split** and read the step where it checks the sizes. Then change `arena:240` to `arena:640` and run it again." } },
        question: {
          type: "choice",
          options: ["It splits the arena, which is 6 × the median", "It leaves the arena alone", "It merges the arena with a small partition", "It broadcasts the arena"],
          answer: 1,
          feedback: {
            0: "6 × the median passes one of the two limits. What about the other one?",
            2: "Merging is for partitions that fit together under the target.",
            3: "A broadcast sends a whole small table, not one partition.",
          },
          hint: "Test both limits: 5 × the median, and 256 MB.",
        },
        explanation: "240 MB is above 5 × 40 = 200, but not above 256, so nothing is split. The stage takes 24 s, although the work would fit in 9. You can salt, or lower the 256 MB limit. Its name is `skewedPartitionThresholdInBytes`, under `spark.sql.adaptive.skewJoin`.",
      },
      {
        kind: "explain",
        title: "What you see on screen",
        body: "AQE changes what plans and the Spark UI look like. Before a query runs, `df.explain()` starts with:\n\n" +
          txt(`
AdaptiveSparkPlan isFinalPlan=false
`) +
          "\n\nThat plan is only the first guess. The final one is in the SQL tab of the Spark UI, for every query that ran. `df.explain()` shows it too, once `df` itself has run, for example with `df.collect()`. After `df.show()`, `df.count()` or a write it still says `false`: those run a new plan built on top of `df`. These words tell you what changed:\n\n| In the final plan | Meaning |\n| --- | --- |\n| `AQEShuffleRead coalesced` | small partitions were merged |\n| `AQEShuffleRead skewed` | a skewed partition was split |\n| `SortMergeJoin(skew=true)` | the join uses those pieces |\n| `BroadcastHashJoin`, but only in the final plan | the join was switched |\n\nOlder books say: \"one action is one job, and there are 200 tasks after each shuffle\". With AQE, one action is often several jobs, with stages marked **skipped**. A small `groupBy` may have a single task after the shuffle. Both are signs that AQE is working.",
      },
      {
        kind: "question",
        title: "What it cannot do",
        body: "AQE is on. A `groupBy(\"patient\")` with `collect_list` has one giant patient, and one task runs for an hour. Why doesn't AQE split that partition, as it would in a join?",
        question: {
          type: "choice",
          options: ["AQE only looks at the first shuffle of a query", "collect_list switches AQE off", "The partition has not been measured yet", "A group must be finished by one task"],
          answer: 3,
          feedback: {
            0: "It plans again after every shuffle.",
            1: "AQE stays on. It simply has no safe move here.",
            2: "Its size is known exactly, from the shuffle files.",
          },
          hint: "In a join, two tasks can each join half of the big side with the same small side. What would half a group be?",
        },
        explanation: "Half a join partition gives correct joined rows. Half a group gives a wrong list, unless somebody combines the halves later. You can add that step yourself, with salting. AQE also cannot help the first stage, since there is nothing to measure before it has run.",
      },
      {
        kind: "code",
        title: "Write the merge rule",
        body: "Write the merging rule from the picture in plain Python. `merge_partitions(sizes, target)` returns the groups as lists of partition **numbers**.\n\n- Only neighbours can share a task, because a task reads a run of partitions.\n- Close a group when the next partition would push it **above** the target.\n- A partition larger than the target gets a task of its own.\n\n" +
          py(`
sizes = [20, 30, 10, 50, 5, 40, 20, 12]
merge_partitions(sizes, 64)
# [[0, 1, 2], [3, 4], [5, 6], [7]]
`),
        language: "python",
        starter: `def merge_partitions(sizes, target):
    groups = []
    current = []       # partition numbers in the open group
    total = 0
    for i, size in enumerate(sizes):
        # close the open group if this partition does not fit
        pass
    return groups
`,
        solution: `def merge_partitions(sizes, target):
    groups = []
    current = []
    total = 0
    for i, size in enumerate(sizes):
        if current and total + size > target:
            groups.append(current)
            current = []
            total = 0
        current.append(i)
        total += size
    if current:
        groups.append(current)
    return groups
`,
        tests: [
          { id: "t1", description: "the picture", assertionCode: `_r = merge_partitions([20, 30, 10, 50, 5, 40, 20, 12], 64)\nassert _r == [[0, 1, 2], [3, 4], [5, 6], [7]], f"expected [[0, 1, 2], [3, 4], [5, 6], [7]], got {_r}. Is the last group in there?"` },
          { id: "t2", description: "a partition that is too big on its own", assertionCode: `_r = merge_partitions([10, 200, 10], 64)\nassert _r == [[0], [1], [2]], f"200 does not fit with anything, and the two 10s are not neighbours: expected [[0], [1], [2]], got {_r}"\n_r = merge_partitions([200, 10], 64)\nassert _r == [[0], [1]], f"a big first partition must not leave an empty group behind: expected [[0], [1]], got {_r}"` },
          { id: "t3", description: "exactly the target still fits", assertionCode: `_r = merge_partitions([32, 32, 1], 64)\nassert _r == [[0, 1], [2]], f"32 + 32 is 64, which is not above the target: expected [[0, 1], [2]], got {_r}"` },
          { id: "t4", description: "200 tiny partitions, and none", assertionCode: `_r = merge_partitions([0.1] * 200, 64)\nassert _r == [list(range(200))], f"all 200 tiny partitions fit in one task, got {len(_r)} groups"\nassert merge_partitions([], 64) == [], "no partitions, no groups"` },
        ],
        hints: ["Check `total + size > target` before you add the partition. When it is true, store `current` and start a new list.", "Two traps: don't close an empty group, and don't forget the group that is still open after the loop."],
      },
      {
        kind: "recap",
        points: [
          "**AQE** plans again after each shuffle, with measured sizes instead of estimates.",
          "It merges small partitions, switches joins to broadcast, and splits skewed join partitions.",
          "Set the starting number of shuffle partitions high, and let AQE merge.",
          "`isFinalPlan=false` is a guess. Look up the final plan in the Spark UI.",
          "With AQE, expect several jobs per action, skipped stages, and fewer than 200 tasks.",
          "It cannot split a hot key in a `groupBy`.",
        ],
      },
    ],
  },
];
