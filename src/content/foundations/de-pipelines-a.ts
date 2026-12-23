import type { ConceptLesson } from "../../learn/types.ts";

/** Fenced SQL and plain-text blocks for lesson prose. */
const sql = (code: string) => "~~~sql\n" + code.trim() + "\n~~~";
const txt = (code: string) => "~~~text\n" + code.replace(/^\n+|\s+$/g, "") + "\n~~~";

// ── lesson 1: one picture of the whole part ──
const MAP_NODES = [
  { id: "app", label: "Loan app", x: 11, y: 40 },
  { id: "kafka", label: "Kafka", x: 38, y: 40 },
  { id: "csv", label: "Branches", x: 11, y: 10 },
  { id: "files", label: "Files", x: 38, y: 10 },
  { id: "spark", label: "Spark", x: 65, y: 10 },
  { id: "wh", label: "Warehouse", x: 65, y: 37 },
  { id: "dbt", label: "dbt", x: 65, y: 64 },
  { id: "report", label: "Report", x: 65, y: 92 },
  { id: "air", label: "Airflow", x: 90, y: 37 },
];
const MAP_EDGES: [string, string][] = [
  ["app", "kafka"],
  ["kafka", "files"],
  ["csv", "files"],
  ["files", "spark"],
  ["spark", "wh"],
  ["wh", "dbt"],
  ["dbt", "report"],
];

const LOANS_RAW = [
  { id: "r1", cells: [1, "Dune", "North"] },
  { id: "r2", cells: [2, "Emma", "North"] },
  { id: "r3", cells: [3, "Dune", "north"] },
  { id: "r4", cells: [1, "Dune", "North"] },
  { id: "r5", cells: [4, "TEST", "North"] },
];
const LOANS_CLEAN = [
  { id: "c1", cells: [1, "Dune", "North"] },
  { id: "c2", cells: [2, "Emma", "North"] },
  { id: "c3", cells: [3, "Dune", "North"] },
];

// ── lesson 2: ticket taps on a clock ──
const TAPS = { id: "taps", label: "Taps", sub: "on the bus", items: [{ id: "t1", label: "A", tag: 1, at: 5 }, { id: "t2", label: "B", tag: 2, at: 25 }, { id: "t3", label: "C", tag: 3, at: 50 }] };

// ── lesson 3: hotel bookings ──
const BOOK_COLS = ["id", "status", "updated"];
const HOTEL_SQL = ["SELECT * FROM bookings", "WHERE updated > '09:50';"];

// ── lesson 4: weather readings ──
const BRONZE = [
  { id: "b1", cells: ["S1", "18.5 C", "06:00"], tag: 1 },
  { id: "b2", cells: ["s1", "18.5 C", "06:00"], tag: 1 },
  { id: "b3", cells: ["S2", "n/a", "06:00"], tag: 2 },
  { id: "b4", cells: ["S2", "71.6 F", "07:00"], tag: 2 },
];

export const dePipelinesLessonsA: ConceptLesson[] = [
  // ─────────────────────────────── 1. What a pipeline is ───────────────────────────────
  {
    id: "fnd-de-pipelines-1-what",
    title: "What a data pipeline is",
    summary: "Welcome to data engineering: how files, Spark, Kafka, Airflow and dbt fit into one picture, and what a pipeline does with raw rows.",
    minutes: 13,
    xp: 70,
    level: "Beginner",
    steps: [
      {
        kind: "explain",
        title: "Water, but data",
        body:
          "Water starts in rivers and wells. It is collected, stored, cleaned and piped to your tap. You turn the tap and never think about the river.\n\nData needs the same work. A library's loan app knows who borrowed what. The librarian who orders new books wants one number: *which titles are in demand?* Between the app and that number sits a **data pipeline**: a series of steps that collects data where it is made, stores it, cleans it, and delivers it in a form someone can use.\n\nBuilding and looking after pipelines is **data engineering**. This part of Pockett teaches it from the start. All you need is basic Python and basic SQL. New words are explained when they first appear, and nothing has to be installed.",
      },
      {
        kind: "question",
        title: "The whole part in one picture",
        body: "This is a pipeline for a group of libraries. You will meet a few famous names. For now, only notice **what each box is for**. Each one gets its own lessons later.",
        widget: {
          type: "iv-trace",
          props: {
            title: "From a loan to a report",
            frames: [
              { graph: { nodes: MAP_NODES, edges: MAP_EDGES, directed: true, active: ["app", "csv"] }, note: "Loans are recorded in two places: an app, all day long, and small branches that send one CSV file (a table saved as plain text) every night." },
              { graph: { active: ["kafka"], done: ["app", "csv"], activeEdges: [["app", "kafka"]] }, note: "**Kafka** carries events. Each loan is written down the moment it happens, in order, for any program to read." },
              { graph: { active: ["files"], done: ["app", "csv", "kafka"], activeEdges: [["kafka", "files"], ["csv", "files"]] }, note: "Everything lands in cheap storage as **files**, exactly as it came. That is the safety copy." },
              { graph: { active: ["spark"], done: ["app", "csv", "kafka", "files"], activeEdges: [["files", "spark"]] }, note: "**Spark** splits a big job over many machines. Here it reads the files, cleans them and writes neat tables." },
              { graph: { active: ["wh"], done: ["app", "csv", "kafka", "files", "spark"], activeEdges: [["spark", "wh"]] }, note: "The tables live in a **warehouse**: a database built for questions about millions of rows." },
              { graph: { active: ["dbt", "report"], done: ["app", "csv", "kafka", "files", "spark", "wh"], activeEdges: [["wh", "dbt"], ["dbt", "report"]] }, note: "**dbt** runs SQL inside the warehouse. It turns clean tables into the few that a report needs, and tests them." },
              {
                graph: {},
                note: "One box has no arrows yet. It moves no data itself.",
                pick: { prompt: "At 02:00 the branch files are late. Which box should notice, wait, and start the next steps in the right order? Tap it.", answer: "air" },
              },
              { graph: { edges: [...MAP_EDGES, ["air", "spark"], ["air", "dbt"]], active: ["air"], activeEdges: [["air", "spark"], ["air", "dbt"]] }, note: "**Airflow** is the conductor. It starts each step when the ones before it are done, tries again after a failure, and calls for help." },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Step through, and tap a box when you are asked.", hint: "The other boxes make, move, store, change or show data. One box only decides when they run." },
        explanation: "Sources, transport (Kafka), storage (files, warehouse), processing (Spark, dbt) and **orchestration**, which means deciding what runs when (Airflow). This is one common arrangement, not a law. Many good pipelines use only two or three of these boxes.",
      },
      {
        kind: "question",
        title: "The right box for the job",
        body: "The library has ten years of loans in files. Every row needs cleaning tonight, and one computer would need three days for it. Which tool is made for that?",
        question: {
          type: "choice",
          options: ["Airflow, because it runs jobs", "Kafka, because it moves data", "Spark, because it splits the work", "The report, because it shows the rows"],
          answer: 2,
          feedback: { 0: "Airflow would start the job and watch it. The heavy reading happens somewhere else.", 1: "Kafka hands events from one program to the next. It is not made for working through ten years of files." },
          hint: "Which box was described as using many machines?",
        },
        explanation: "Spark divides the files among many machines that work at the same time. Airflow would start that Spark job, and Kafka is for new events as they happen.",
      },
      {
        kind: "explain",
        title: "Four verbs, and two orders",
        body:
          "Whatever the tools, a pipeline does four things:\n\n- **Extract**: get the data out of the place where it is made (the **source**).\n- **Load**: write it into the place where it will be used (the **target**).\n- **Transform**: clean, join and add up.\n- **Serve**: hand the result to a report, an app or a machine learning model.\n\nThe classic order is **ETL**: extract, transform, load. Only finished data reaches the warehouse. Many teams now use **ELT**: extract, load the raw data first, then transform it, often inside the warehouse. Storage has become cheap, and with the raw rows at hand you can transform them again when you find a mistake. The picture you just saw does this too: the raw files are stored first, and Spark and dbt clean and count afterwards.\n\nOne run of a pipeline is often called a **job**. A job that starts at 02:00 every night is **scheduled**.",
      },
      {
        kind: "question",
        title: "One night in order",
        body: "Put one night of the library's **ELT** pipeline in order.",
        question: {
          type: "order",
          items: ["Copy new loans out of the app and the branches", "Store the raw rows, unchanged", "Remove repeats and fix names", "Count loans per book and branch", "Refresh the librarian's report"],
          hint: "In ELT, raw data is loaded before anything is cleaned.",
        },
        explanation: "Extract, load, then transform in two steps (clean, then count), then serve. In an ETL pipeline, cleaning would come before storing.",
      },
      {
        kind: "question",
        title: "Predict the report",
        body:
          "Five raw rows arrived last night:\n\n" +
          txt(`
loan | book | branch
-----+------+-------
   1 | Dune | North
   2 | Emma | North
   3 | Dune | north
   1 | Dune | North
   4 | TEST | North
`) +
          "\nLoan 1 was sent twice, and loan 4 is a test by the app team. How many loans of **Dune** should the report show for the North branch?",
        question: { type: "number", answer: 2, hint: "Count different loan numbers, and decide whether `north` is another branch." },
        explanation: "Loans 1 and 3. The repeat of loan 1 is the same loan, and `north` is North typed differently. A report built on the raw rows would have said North 2 and north 1, and nobody would have trusted it.",
      },
      {
        kind: "question",
        title: "Watch the rows become a report",
        body: "The same five rows, step by step.",
        widget: {
          type: "iv-trace",
          props: {
            title: "Raw rows, clean rows, a report",
            frames: [
              {
                tables: {
                  tables: [
                    { id: "raw", title: "raw", columns: ["loan", "book", "branch"], rows: LOANS_RAW },
                    { id: "clean", title: "clean", columns: ["loan", "book", "branch"], rows: [] },
                    { id: "rep", title: "report", columns: ["branch", "book", "loans"], rows: [] },
                  ],
                },
                note: "The raw rows are loaded as they came.",
                pick: { prompt: "One row is a second copy of an earlier one. Tap that **second** copy.", answer: "r4" },
              },
              { tables: { struck: ["r4", "r5"], roles: { removed: ["r4", "r5"] }, badges: { r4: "repeat", r5: "test" } }, note: "Two rows will not go further: the repeat of loan 1 and the test." },
              { tables: { rows: { clean: LOANS_CLEAN }, done: ["r4", "r5"], roles: { swap: ["c1", "c2", "c3"] }, cells: [{ row: "c3", col: "branch", role: "found" }] }, note: "Three loans are left, and `north` has become North." },
              { tables: { rows: { rep: [{ id: "p1", cells: ["North", "Dune", 2] }, { id: "p2", cells: ["North", "Emma", 1] }] }, roles: { found: ["p1", "p2"] } }, note: "Count per branch and book. The raw rows are still there, in case someone asks where the 2 comes from." },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Tap the repeated row, then step to the end.", hint: "The loan number says whether two rows are the same loan." },
        explanation: "Two rows with the same loan number are one loan told twice. Two rows with the same book and branch but different loan numbers are two real loans. Knowing the difference is much of the job.",
      },
      {
        kind: "code",
        title: "A pipeline in plain Python",
        body:
          "Spark, Kafka, Airflow and dbt do not run inside Pockett. You will read their code, and practise the ideas behind them in plain Python and SQL. A whole pipeline fits in a few lines. `extract` and `count` are written for you. Finish `transform(rows)`.\n\nEach row is a dict such as `{\"loan\": \"3\", \"book\": \"Dune\", \"branch\": \"north\"}`. Return a list of clean rows:\n\n- drop rows whose book is `TEST`\n- write every branch with one capital letter: `north` and `NORTH` become `North`\n- keep only the **first** row of each loan number, in the original order",
        language: "python",
        starter:
          'def extract(text):\n    rows = []\n    for line in text.strip().splitlines():\n        loan, book, branch = line.split(",")\n        rows.append({"loan": loan, "book": book, "branch": branch})\n    return rows\n\ndef transform(rows):\n    # drop tests, fix branch names, keep each loan once\n    return rows\n\ndef count(rows):\n    report = {}\n    for r in rows:\n        key = (r["branch"], r["book"])\n        report[key] = report.get(key, 0) + 1\n    return report\n\nraw = "1,Dune,North\\n2,Emma,North\\n3,Dune,north\\n1,Dune,North\\n4,TEST,North"\nprint(count(transform(extract(raw))))\n',
        solution:
          'def extract(text):\n    rows = []\n    for line in text.strip().splitlines():\n        loan, book, branch = line.split(",")\n        rows.append({"loan": loan, "book": book, "branch": branch})\n    return rows\n\ndef transform(rows):\n    clean = []\n    seen = set()\n    for r in rows:\n        if r["book"] == "TEST" or r["loan"] in seen:\n            continue\n        seen.add(r["loan"])\n        clean.append({**r, "branch": r["branch"].capitalize()})\n    return clean\n\ndef count(rows):\n    report = {}\n    for r in rows:\n        key = (r["branch"], r["book"])\n        report[key] = report.get(key, 0) + 1\n    return report\n\nraw = "1,Dune,North\\n2,Emma,North\\n3,Dune,north\\n1,Dune,North\\n4,TEST,North"\nprint(count(transform(extract(raw))))\n',
        tests: [
          { id: "report", description: "the five rows give the right report", assertionCode: `got = count(transform(extract("1,Dune,North\\n2,Emma,North\\n3,Dune,north\\n1,Dune,North\\n4,TEST,North")))\nassert got == {("North", "Dune"): 2, ("North", "Emma"): 1}, f"got {got!r}"` },
          { id: "names", description: "north, NORTH and North are one branch", assertionCode: `got = [r["branch"] for r in transform(extract("1,Dune,north\\n2,Dune,NORTH\\n3,Dune,North"))]\nassert got == ["North", "North", "North"], f"branches came out as {got!r}"` },
          { id: "same-book", description: "two loans of one book are two loans", assertionCode: `got = transform(extract("7,Emma,South\\n8,Emma,South\\n7,Emma,south"))\nassert [r["loan"] for r in got] == ["7", "8"], f"loans 7 and 8 are different loans, and the second 7 is a repeat; got {got!r}"` },
          { id: "first", description: "the first row of a loan number is the one that stays", assertionCode: `got = transform(extract("9,Emma,South\\n9,Dune,South"))\nassert [r["book"] for r in got] == ["Emma"], f"loan 9 came first with Emma, so that row stays; got {got!r}"` },
          { id: "tests", description: "tests are dropped, whatever branch they name", assertionCode: `got = transform(extract("5,TEST,South\\n6,Emma,South"))\nassert [r["loan"] for r in got] == ["6"], f"got {got!r}"` },
        ],
        hints: ["Keep a `set` of the loan numbers you have seen, and skip a row whose number is in it.", '`"nORTH".capitalize()` gives `"North"`.'],
      },
      {
        kind: "question",
        title: "Why keep the raw rows?",
        body: "In March the library learns that books marked `TEST` in January were real: a novel called *TEST*. The pipeline is ELT, so the raw rows are still in storage. What does the fix look like?",
        question: {
          type: "choice",
          options: ["Change the transform and run it again", "Ask every branch to send January again", "Type the missing loans into the report", "Nothing, since dropped rows are lost"],
          answer: 0,
          feedback: { 1: "That would be needed if only the clean rows had been kept.", 3: "They were dropped from the clean table only. The raw table still has them." },
          hint: "Which step threw the rows away, and what did it read?",
        },
        explanation: "The mistake was in the transform, and its input is still there. Correct the rule, run it over January again, and the tables are right. This is the strongest reason to store data before changing it.",
      },
      {
        kind: "recap",
        points: [
          "A **data pipeline** collects data where it is made, stores it, cleans it and delivers it.",
          "Kafka carries events, files and warehouses store, Spark and dbt transform, Airflow decides what runs when. Few pipelines need them all.",
          "**ETL** transforms before loading. **ELT** loads raw data first and transforms it afterwards.",
          "Keep the raw data: it lets you correct a mistake by running the transform again.",
          "Next: should the data move once a night, or all the time?",
        ],
      },
    ],
  },

  // ─────────────────────────────── 2. Batch and streaming ───────────────────────────────
  {
    id: "fnd-de-pipelines-2-batch-streaming",
    title: "Batch and streaming",
    summary: "Move data in groups on a schedule, or one event at a time. How long data waits, and what speed costs.",
    minutes: 12,
    xp: 70,
    level: "Beginner",
    steps: [
      {
        kind: "explain",
        title: "Laundry and dishes",
        body:
          "Laundry waits in a basket until there is enough for a load. A cup you need again gets washed right away. Both are sensible.\n\nData can move in the same two ways:\n\n- **Batch**: collect for a while, then process everything together. \"Every night at 02:00\" is a batch job.\n- **Streaming**: handle each **event** (one thing that happened) soon after it happens. The job never ends. It waits for the next event.\n\nThe question is not which is better. It is **how old may the data be when somebody uses it?** That age is called **latency** here: the time from the event to the moment it shows up in the result.",
      },
      {
        kind: "question",
        title: "Three taps on a bus",
        body: "Passengers tap a card when they board. The bus company wants the taps in a report. Follow three taps, A, B and C, through three designs.",
        widget: {
          type: "iv-trace",
          props: {
            title: "When does a tap reach the report?",
            frames: [
              {
                lanes: { axis: { from: 0, to: 80, clock: "08:00", ticks: [0, 20, 40, 60, 80] }, lanes: [TAPS, { id: "job", label: "Hourly job", sub: "takes 10 min", items: [] }] },
                note: "Taps at 08:05, 08:25 and 08:50. A job starts at 09:00 and reads all taps since 08:00.",
                pick: { prompt: "Which tap waits **longest** to reach the report? Tap it.", answer: "t1" },
              },
              {
                lanes: { items: { job: [{ id: "h1", label: "A B C", at: 60, len: 10 }] }, markers: [{ at: 70, label: "in the report" }], roles: { compare: ["t1"] } },
                note: "The job runs from 09:00 to 09:10. A waited 65 minutes, C only 20. An event just after the start has the worst luck.",
              },
              {
                lanes: {
                  lanes: [TAPS, { id: "job", label: "Every 20 min", sub: "takes 4 min", items: [{ id: "m1", label: "A", tag: 1, at: 20, len: 4 }, { id: "m2", label: "B", tag: 2, at: 40, len: 4 }, { id: "m3", label: "C", tag: 3, at: 60, len: 4 }] }],
                },
                note: "Smaller batches, more often. A is in the report at 08:24, after 19 minutes. The job now starts three times an hour.",
              },
              {
                lanes: {
                  lanes: [TAPS, { id: "job", label: "Streaming", sub: "always on", items: [{ id: "s1", label: "A", tag: 1, at: 5, len: 1 }, { id: "s2", label: "B", tag: 2, at: 25, len: 1 }, { id: "s3", label: "C", tag: 3, at: 50, len: 1 }] }],
                },
                note: "A streaming job handles each tap within a minute here. It also runs, and costs money, while nobody taps.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Predict which tap waits longest, then step through.", hint: "All three reach the report at the same moment. Which one happened first?" },
        explanation: "With batches, the wait depends on when you happened to tap. The worst case is one full interval plus the time the job takes.",
      },
      {
        kind: "question",
        title: "How long does it wait?",
        body: "New schedule: a job starts at 08:00, 08:30, 09:00 and so on. Each run takes 6 minutes and reads the taps from before its start. A passenger taps at **08:01**. How many minutes until that tap is in the report?",
        question: { type: "number", answer: 35, unit: "minutes", hint: "Which run picks the tap up, and when does that run end?" },
        explanation: "The 08:00 run has already started, so the 08:30 run takes it and ends at 08:36. That is 35 minutes after 08:01: 29 minutes of waiting plus 6 minutes of work.",
      },
      {
        kind: "explain",
        title: "What speed costs",
        body:
          "Streaming sounds like the better choice. It has a price:\n\n- **It never sleeps.** A nightly batch rents machines for an hour. A stream needs them all day.\n- **Events arrive late or out of order**, so \"the count for 08:00\" may change after you showed it.\n- **Mistakes are harder to repair.** A batch job can run again for yesterday. A stream has moved on, so you need a plan for replaying old events.\n\nBetween the two sits the **micro-batch**: very small batches, seconds or minutes apart. Spark's streaming engine works this way by default. You write a streaming query, and Spark runs it as a row of tiny batch jobs.\n\n**When to reach for streaming:** a person or a program will act on the data within minutes. If the answer is read once a day, a batch is simpler, cheaper and easier to repair.",
      },
      {
        kind: "question",
        title: "Who needs it now?",
        body: "Which of these need data that is at most a few minutes old? Pick all that apply.",
        question: {
          type: "choice",
          options: ["Block a stolen card at its next tap", "Bill companies for last month's trips", "Show at the stop how full the next bus is", "Plan next year's routes"],
          answer: [0, 2],
          hint: "Ask what goes wrong if the answer is a day old.",
        },
        explanation: "A stolen card and a crowded bus are only worth knowing about now. Billing and planning look at whole months, so a nightly batch gives exactly the same answer for less money.",
      },
      {
        kind: "question",
        title: "One query, two rhythms",
        body: "In Spark, a streaming query gets a **trigger** that says how often to start a micro-batch. Tap the pieces that make this query start one every five minutes. (Settings for the output folder and for recovery are left out.)",
        question: {
          type: "blanks",
          language: "python",
          code: 'taps.___ \\\n  .format("parquet") \\\n  .trigger(___="5 minutes") \\\n  .start()',
          answers: [["writeStream"], ["processingTime"]],
          options: ["writeStream", "write", "processingTime", "availableNow", "schedule"],
          hint: "A plain `write` saves a table once. The trigger's name says that it counts processing time.",
        },
        explanation: "`writeStream` starts a query that keeps going, and `processingTime` sets the rhythm. With `trigger(availableNow=True)` instead, the query processes everything that is waiting and then stops, so you can run a streaming query like a nightly batch.",
      },
      {
        kind: "code",
        title: "How long did each event wait?",
        body:
          "Write `waits(events, every, takes)`. Times are whole minutes from 0.\n\n- A job starts at minute 0, `every`, 2 × `every` and so on.\n- A run reads the events from **before** its start. An event at the exact minute a run starts has to wait for the next run.\n- A run takes `takes` minutes. Then its events are in the report.\n\nReturn a list with the minutes each event waited. `waits([5, 25, 50], 60, 10)` is `[65, 45, 20]`.",
        language: "python",
        starter: "def waits(events, every, takes):\n    # for each event: which run reads it, and when does that run end?\n    return [takes for t in events]\n\nprint(waits([5, 25, 50], 60, 10))\n",
        solution: "def waits(events, every, takes):\n    out = []\n    for t in events:\n        start = (t // every + 1) * every\n        out.append(start + takes - t)\n    return out\n\nprint(waits([5, 25, 50], 60, 10))\n",
        tests: [
          { id: "hourly", description: "the hourly job from the picture", assertionCode: `got = waits([5, 25, 50], 60, 10)\nassert got == [65, 45, 20], f"got {got!r}"` },
          { id: "small", description: "smaller batches wait less", assertionCode: `got = waits([5, 25, 50], 20, 4)\nassert got == [19, 19, 14], f"got {got!r}"` },
          { id: "edge", description: "an event at a start time waits for the next run", assertionCode: `got = waits([0, 30, 60], 30, 6)\nassert got == [36, 36, 36], f"an event at minute 30 is not read by the run that starts at 30; got {got!r}"` },
          { id: "day", description: "one run a day", assertionCode: `got = waits([1, 1439, 1441], 1440, 45)\nassert got == [1484, 46, 1484], f"got {got!r}"` },
        ],
        hints: ["`t // every` is how many full intervals fit before `t`. The run that reads the event is one later.", "The wait is the end of that run (`start + takes`) minus `t`."],
      },
      {
        kind: "question",
        title: "The eager request",
        body: "The planning team opens one dashboard every morning at 08:00. They ask you for real-time data, because it sounds modern. Which design fits what they do?",
        question: {
          type: "choice",
          options: ["Streaming, so the dashboard is never old", "A batch every five minutes, as a compromise", "Streaming at night, batch during the day", "A nightly batch that is done before 08:00"],
          answer: 3,
          feedback: { 0: "They would pay for 24 hours of streaming and look at it once.", 1: "That is 288 runs a day, and one of them is read." },
          hint: "How many times a day does somebody look?",
        },
        explanation: "Nobody can act on the data between two mornings, so a nightly batch serves them just as well. Ask \"what will you do with it, and when?\" before you pick a design.",
      },
      {
        kind: "recap",
        points: [
          "**Batch** processes a group on a schedule. **Streaming** handles each event soon after it happens.",
          "With batches, the worst wait is one interval plus the run time.",
          "Streaming costs more: machines that never stop, late events, harder repairs.",
          "**Micro-batches** sit in between, and Spark's streaming uses them by default.",
          "Start from the decision someone makes with the data, and pick the simplest design that is fast enough.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 3. Ingestion ───────────────────────────────
  {
    id: "fnd-de-pipelines-3-ingestion",
    title: "Ingestion: full loads, increments and CDC",
    summary: "Three ways to copy a table that keeps changing, and why one of them never notices a delete.",
    minutes: 15,
    xp: 80,
    level: "Intermediate",
    steps: [
      {
        kind: "explain",
        title: "Keeping a copy up to date",
        body:
          "A friend keeps an address book, and you want your own copy. You could photocopy the whole book every week. You could ask \"what have you written since Tuesday?\". Or your friend could send you a note at every change.\n\nBringing data from a source into your own storage is called **ingestion**, and it has the same three styles:\n\n- **Full load**: copy the whole table every time. Simple and complete, and slower as the table grows.\n- **Incremental load**: copy only the rows that are new or changed since last time. You need a column that tells you, such as `updated`.\n- **Change data capture** (**CDC**): read the database's own list of changes. Databases already write every insert, update and delete to a **log**, so that they can recover after a crash. CDC tools read that log.",
      },
      {
        kind: "question",
        title: "What an increment cannot see",
        body: "A hotel copies its `bookings` table every hour. At 10:00 the copy was perfect. Follow the next hour.",
        widget: {
          type: "iv-trace",
          props: {
            title: "An hourly increment",
            lang: "sql",
            frames: [
              {
                tables: {
                  tables: [
                    { id: "src", title: "bookings", sub: "source", columns: BOOK_COLS, rows: [{ id: "s1", cells: [1, "new", "09:10"] }, { id: "s2", cells: [2, "new", "09:30"] }, { id: "s3", cells: [3, "new", "09:50"] }] },
                    { id: "cp", title: "bookings", sub: "copy", columns: BOOK_COLS, rows: [{ id: "c1", cells: [1, "new", "09:10"] }, { id: "c2", cells: [2, "new", "09:30"] }, { id: "c3", cells: [3, "new", "09:50"] }] },
                  ],
                },
                code: HOTEL_SQL,
                note: "10:00. Both tables agree. The job remembers the newest `updated` it has copied: 09:50.",
              },
              {
                tables: {
                  rows: { src: [{ id: "s1", cells: [1, "new", "09:10"] }, { id: "s2", cells: [2, "paid", "10:20"] }, { id: "s3", cells: [3, "new", "09:50"] }, { id: "s4", cells: [4, "new", "10:40"] }] },
                  roles: { swap: ["s2", "s4"], removed: ["s3"] },
                  struck: ["s3"],
                },
                note: "During the hour, booking 2 is paid, booking 4 is made, and booking 3 is cancelled: its row is deleted.",
              },
              {
                tables: { rows: { src: [{ id: "s1", cells: [1, "new", "09:10"] }, { id: "s2", cells: [2, "paid", "10:20"] }, { id: "s4", cells: [4, "new", "10:40"] }] }, roles: { compare: ["s2", "s4"] } },
                line: 2,
                note: "11:00. The query asks for rows after 09:50 and gets bookings 2 and 4.",
              },
              {
                tables: { rows: { cp: [{ id: "c1", cells: [1, "new", "09:10"] }, { id: "c2", cells: [2, "paid", "10:20"] }, { id: "c3", cells: [3, "new", "09:50"] }, { id: "c4", cells: [4, "new", "10:40"] }] } },
                note: "The job updates booking 2 and adds booking 4. It reports success.",
                pick: { prompt: "One row of the **copy** is wrong now. Tap it.", answer: "c3" },
              },
              {
                tables: { roles: { removed: ["c3"] }, badges: { c3: "ghost" } },
                lanes: { numbered: true, lanes: [{ id: "log", label: "Log", sub: "source", items: [{ id: "l0", label: "u 2" }, { id: "l1", label: "d 3" }, { id: "l2", label: "c 4" }] }], roles: { found: ["l1"] } },
                note: "A deleted row has no `updated` to find. The database's log does have an entry for it, and that is what CDC reads.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Find the wrong row in the copy.", hint: "Compare the ids in both tables." },
        explanation: "The query can only return rows that still exist. Booking 3 is gone from the source, so nothing tells the copy. A full load would have noticed, because it replaces everything. Some teams avoid this with **soft deletes**: they mark the row (`status = 'cancelled'`) instead of removing it.",
      },
      {
        kind: "question",
        title: "Forty changes, one copy",
        body: "The hotel changes the price of room 12 **40 times** between two nightly full loads. How many of those 40 versions does the copy get to see?",
        question: { type: "number", answer: 1, hint: "What does the table hold at the moment the copy is made?" },
        explanation: "Only the last one, because the table holds one row for the room. Full loads and increments see the state at the moment they look. CDC would deliver all 40 changes, which matters if somebody asks how the price moved during the day.",
      },
      {
        kind: "explain",
        title: "Reading the log",
        body:
          "A CDC tool, such as **Debezium**, starts with a **snapshot**: it copies the table as it is now. Then it follows the log from that point. Every change becomes an event with an operation and the row before and after:\n\n- `c`: created. There is only an `after`.\n- `u`: updated. The new row is in `after`.\n- `d`: deleted. There is only a `before`.\n- `r`: read during the snapshot.\n\nHow much of the old row is in `before` depends on the database's settings. With PostgreSQL's defaults, a delete carries only the key columns, and an update usually has no `before` at all.\n\nThe reader remembers its **position** in the log. After a crash it goes back to the last position it saved, so some events may arrive twice. This is called **at-least-once** delivery. The cure is to make a repeat harmless.",
      },
      {
        kind: "question",
        title: "Repeat a few events",
        body: "This replica of a shop's stock has applied all five events. **Predict first:** if it reads the last three again, will its table end up different? Then press **Crash and go back**, and apply events until it has read everything.",
        widget: {
          type: "viz-lab",
          props: { sim: "cdc-stream", input: "mug:12, cap:20, mug:14, pen:3, cap:0", ops: [{ op: "apply", params: { count: "all" } }], allow: ["restart", "apply"], task: "Go back **3** events, then apply until nothing is behind." },
        },
        question: { type: "widget", goal: { ran: "restart", stateEquals: { source: ["mug 14", "pen 3"], replica: ["mug 14", "pen 3"], position: 5 } }, prompt: "Crash once, then catch up again.", hint: "Set the number to 3 and crash. Then press Apply until it says 0 behind. Leave Apply deletes on." },
        explanation: "The table ends exactly as before. An event says \"mug **is** 14\", not \"take 2 off\", so applying it twice does no harm. And the replayed delete found nothing left to delete.",
      },
      {
        kind: "question",
        title: "A delete, written as an event",
        body: "Booking 3 is deleted. Tap the pieces that complete the change event (shortened).",
        question: {
          type: "blanks",
          language: "javascript",
          code: '{\n  "op": ___,\n  "before": { "id": 3 },\n  "after": ___\n}',
          answers: [['"d"'], ["null"]],
          options: ['"d"', '"c"', '"u"', "null", '{ "id": 3 }'],
          hint: "What does the row look like after it has been deleted?",
        },
        explanation: "`d` for delete, and there is no row afterwards, so `after` is null. A program that only looks at `after` will miss every delete or crash on it.",
      },
      {
        kind: "code",
        title: "Apply change events",
        body:
          "Write `apply_changes(table, events)`. `table` is a dict from id to row. Each event is a dict with `op`, `key` and `row` (`row` is `None` for deletes):\n\n- `c`, `u` and `r` put the row in the table under its key\n- `d` removes the key\n\nEvents may be **repeated**: a delete may come for a key that is already gone, and a create for a key that is there. Neither is an error. Change the table and return it.",
        language: "python",
        starter: "def apply_changes(table, events):\n    # go through the events in order\n    return table\n\nprint(apply_changes({1: \"new\"}, [{\"op\": \"u\", \"key\": 1, \"row\": \"paid\"}]))\n",
        solution: "def apply_changes(table, events):\n    for e in events:\n        if e[\"op\"] == \"d\":\n            table.pop(e[\"key\"], None)\n        else:\n            table[e[\"key\"]] = e[\"row\"]\n    return table\n\nprint(apply_changes({1: \"new\"}, [{\"op\": \"u\", \"key\": 1, \"row\": \"paid\"}]))\n",
        tests: [
          { id: "hour", description: "the hotel's hour: an update, a delete and a create", assertionCode: `got = apply_changes({1: "new", 2: "new", 3: "new"}, [{"op": "u", "key": 2, "row": "paid"}, {"op": "d", "key": 3, "row": None}, {"op": "c", "key": 4, "row": "new"}])\nassert got == {1: "new", 2: "paid", 4: "new"}, f"got {got!r}"` },
          { id: "snapshot", description: "snapshot rows (r) fill an empty table", assertionCode: `got = apply_changes({}, [{"op": "r", "key": 1, "row": "new"}, {"op": "r", "key": 2, "row": "paid"}])\nassert got == {1: "new", 2: "paid"}, f"got {got!r}"` },
          { id: "repeat", description: "reading the events twice changes nothing", assertionCode: `events = [{"op": "c", "key": 7, "row": "new"}, {"op": "u", "key": 7, "row": "paid"}, {"op": "c", "key": 8, "row": "new"}, {"op": "d", "key": 8, "row": None}]\ntry:\n    got = apply_changes(apply_changes({}, events), events + [events[-1]])\nexcept KeyError as e:\n    raise AssertionError(f"a repeated delete for key {e} should be ignored")\nassert got == {7: "paid"}, f"got {got!r}"` },
        ],
        hints: ["Everything except `d` does the same thing: `table[key] = row`.", "`table.pop(key, None)` removes the key if it is there and does nothing if it is not."],
      },
      {
        kind: "question",
        title: "The reader takes a long weekend",
        body: "A CDC reader for a busy PostgreSQL database stops on Friday evening, and nobody notices until Monday. Its **replication slot** (the database's bookmark for this reader) still exists. What is the risk?",
        question: {
          type: "choice",
          options: ["The slot deletes the changes it could not send", "The database keeps all that log, and its disk fills", "The database refuses writes until the reader is back", "Monday's events arrive before Saturday's"],
          answer: 1,
          feedback: { 0: "The opposite: the slot protects them until the reader has confirmed them.", 2: "Writes go on as usual, which is why nobody noticed. The trouble builds up on the disk." },
          hint: "The bookmark promises that nothing the reader still needs will be thrown away.",
        },
        explanation: "Unless you set a limit, a slot makes the database keep every piece of log its reader has not confirmed, even with no reader connected. A full disk then stops the hotel's real work. Watch how far each slot is behind, and drop slots that nobody uses.",
      },
      {
        kind: "recap",
        points: [
          "**Full load**: everything, every time. Simplest, and fine for small tables.",
          "**Incremental load**: rows changed since last time. Cheap, but it needs a trustworthy `updated` column and misses deletes.",
          "**CDC**: every insert, update and delete, in order, read from the database's log. Most complete, and one more system to run.",
          "Events set values, so applying one twice is harmless.",
          "Whichever you pick, watch how far the copy is behind.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 4. Layers ───────────────────────────────
  {
    id: "fnd-de-pipelines-4-layers",
    title: "Bronze, silver, gold: storage layers",
    summary: "Keep data as it came, then cleaned, then ready to use, so that any mistake can be repaired from the layer below.",
    minutes: 13,
    xp: 80,
    level: "Intermediate",
    steps: [
      {
        kind: "explain",
        title: "Delivery, chopping board, plate",
        body:
          "A restaurant kitchen has three places for food. Crates stand by the door as they were delivered. Washed and chopped vegetables wait in tubs. Finished plates go out. If a sauce goes wrong, the cook makes it again from the tubs. Nobody has to ring the farmer.\n\nMany teams store data in three layers too:\n\n- **Bronze**: rows exactly as they arrived, mistakes included. Rows are added and not edited.\n- **Silver**: cleaned rows. Right types, one name for each thing, no repeats, still one row per event.\n- **Gold**: tables made for a purpose, often added up, such as \"warmest day per region\".\n\nThe pattern is also called the **medallion architecture**. It is a habit, not a rule. Other teams say *raw*, *staging* and *marts* and mean nearly the same.",
      },
      {
        kind: "question",
        title: "A record that never happened",
        body: "Weather stations send readings as text. Some send Celsius, one sends Fahrenheit. The first version of this pipeline had a bug.",
        widget: {
          type: "iv-trace",
          props: {
            title: "Repairing gold from bronze",
            frames: [
              {
                tables: { tables: [{ id: "br", title: "bronze", columns: ["station", "temp", "at"], rows: BRONZE }, { id: "si", title: "silver", columns: ["station", "temp_c", "at"], rows: [] }, { id: "go", title: "gold", sub: "warmest", columns: ["station", "max_c"], rows: [] }] },
                note: "Four readings, stored as they came.",
                pick: { prompt: "One reading holds nothing that silver could use. Tap it.", answer: "b3" },
              },
              {
                tables: { rows: { si: [{ id: "v1", cells: ["S1", 18.5, "06:00"], tag: 1 }, { id: "v2", cells: ["S2", 71.6, "07:00"], tag: 2 }] }, done: ["b2", "b3"], roles: { swap: ["v1", "v2"] }, badges: { b2: "repeat", b3: "no value" } },
                note: "Silver, first version: names fixed, the repeat and the empty reading left out. It cut the unit off without looking at it.",
              },
              {
                tables: { rows: { go: [{ id: "g1", cells: ["S1", 18.5], tag: 1 }, { id: "g2", cells: ["S2", 71.6], tag: 2 }] }, cells: [{ row: "g2", col: "max_c", role: "removed" }] },
                note: "Gold reports 71.6 °C at station S2, hotter than any weather ever measured. Somebody calls.",
              },
              {
                tables: { cells: [{ row: "b4", col: "temp", role: "found" }, { row: "v2", col: "temp_c", role: "removed" }] },
                note: "Bronze still has the original text, and it says F. The reading was right. Our code was wrong.",
              },
              {
                tables: { rows: { si: [{ id: "v1", cells: ["S1", 18.5, "06:00"], tag: 1 }, { id: "v2", cells: ["S2", 22, "07:00"], tag: 2 }] }, cells: [{ row: "v2", col: "temp_c", role: "swap" }] },
                note: "Fix the code, then build silver again from bronze: (71.6 − 32) × 5 / 9 = 22.",
              },
              {
                tables: { rows: { go: [{ id: "g1", cells: ["S1", 18.5], tag: 1 }, { id: "g2", cells: ["S2", 22], tag: 2 }] }, cells: [{ row: "g2", col: "max_c", role: "swap" }] },
                note: "Then gold from silver. Nobody had to ask the station for anything.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Tap the reading that silver leaves out for good, then step on.", hint: "One reading is a repeat of a good one. Another has no number at all." },
        explanation: "Silver and gold are built from the layer below by code, so they can be thrown away and built again. Bronze cannot. It is the only copy of what really arrived.",
      },
      {
        kind: "question",
        title: "Where does each job belong?",
        body: "A colleague wants to save time and fix typing mistakes directly in the bronze table. What is the best answer?",
        question: {
          type: "choice",
          options: ["Fine, bronze should be as clean as possible", "Fine, if gold is updated by hand as well", "No, put the rule in the step that builds silver", "No, fix it in each report that needs it"],
          answer: 2,
          feedback: { 0: "Then nobody can tell any more what the source really sent.", 3: "Every report would need the same rule, and one of them will forget it." },
          hint: "After the fix, can you still see what the station sent?",
        },
        explanation: "A rule in the silver step is written once, can be read by everyone, and applies again on every rebuild. An edit in bronze leaves no trace and destroys the evidence.",
      },
      {
        kind: "question",
        title: "A repair, in order",
        body: "Gold shows a wrong number, and the cause is a bug in the code that builds silver. Put the repair in order.",
        question: {
          type: "order",
          items: ["Find the bad row in silver, and its original in bronze", "Correct the code that builds silver", "Build silver again from bronze", "Build gold again from silver", "Compare the new gold with the old one"],
          hint: "Look first. Then repair from the bottom up.",
        },
        explanation: "Trace the number back down, fix the code, then rebuild upwards. Building gold again before silver would only copy the mistake once more.",
      },
      {
        kind: "question",
        title: "How many rows in silver?",
        body:
          "Silver keeps **one row per station and time**, and leaves out readings without a number. How many rows will these make?\n\n" +
          txt(`
station | temp   | at
--------+--------+------
 S4     | 12.0 C | 06:00
 s4     | 12.0 C | 06:00
 S4     | 12.0 C | 07:00
 S5     | n/a    | 06:00
 S5     | 55.4 F | 07:00
 S6     | 9.1 C  | 06:00
`),
        question: { type: "number", answer: 4, hint: "The same temperature at another time is another reading." },
        explanation: "S4 at 06:00 (sent twice), S4 at 07:00, S5 at 07:00 and S6 at 06:00: four rows. The two 12.0 readings of S4 at different times both count. S5 at 06:00 has no number.",
      },
      {
        kind: "code",
        title: "Build silver",
        body:
          "Bronze keeps every column as **text**, so nothing can be refused at the door. This one has the unit in its own column:\n\n" +
          txt(`
bronze
 station | temp | unit | at
---------+------+------+------
 S1      | 18.5 | C    | 06:00
 s1      | 18.5 | C    | 06:00
 S2      | n/a  | C    | 06:00
 S2      | 71.6 | F    | 07:00
 S3      | 0    | C    | 06:00
 s3      | 50   | F    | 07:00
`) +
          "\nWrite the query that builds silver. Return `station` (upper case), `temp_c` (a number in °C, rounded to 1 decimal) and `at`:\n\n- leave out readings whose `temp` is `n/a`\n- turn Fahrenheit into Celsius: `(f - 32) * 5 / 9`\n- one row per station and time\n\nAny row order is fine.",
        language: "sql",
        setup: `CREATE TABLE bronze (station TEXT, temp TEXT, unit TEXT, at TEXT);
INSERT INTO bronze VALUES ('S1', '18.5', 'C', '06:00'), ('s1', '18.5', 'C', '06:00'), ('S2', 'n/a', 'C', '06:00'), ('S2', '71.6', 'F', '07:00'), ('S3', '0', 'C', '06:00'), ('s3', '50', 'F', '07:00');`,
        starter: `SELECT station, temp AS temp_c, at
FROM bronze;
`,
        solution: `SELECT DISTINCT
  UPPER(station) AS station,
  ROUND(CASE WHEN unit = 'F'
             THEN (CAST(temp AS REAL) - 32) * 5 / 9
             ELSE CAST(temp AS REAL) END, 1) AS temp_c,
  at
FROM bronze
WHERE temp <> 'n/a';
`,
        tests: [
          { id: "count", description: "one row per station and time", assertionCode: `assertEqual(rows.map((r) => r.station + " " + r.at).sort(), ["S1 06:00", "S2 07:00", "S3 06:00", "S3 07:00"], "Expected one row for S1 06:00, S2 07:00, S3 06:00 and S3 07:00");` },
          { id: "types", description: "temperatures are numbers", assertionCode: `assert(rows.length > 0 && rows.every((r) => typeof r.temp_c === "number"), "temp_c should be a number, not text: use CAST(temp AS REAL)");` },
          { id: "units", description: "Fahrenheit becomes Celsius", assertionCode: `const at = (s, t) => rows.filter((r) => r.station === s && r.at === t).map((r) => r.temp_c);\nassertEqual([at("S2", "07:00"), at("S3", "07:00")], [[22], [10]], "71.6 F is 22 C, and 50 F is 10 C");` },
          { id: "missing", description: "a missing reading is not 0 degrees, and 0 degrees is not missing", assertionCode: `assertEqual(rows.filter((r) => r.temp_c === 0).map((r) => r.station), ["S3"], "Only S3 measured 0. CAST('n/a' AS REAL) gives 0 too, so leave n/a rows out first");` },
        ],
        hints: ["`CAST(temp AS REAL)` turns text into a number. SQLite turns text it cannot read, such as `n/a`, into 0, so filter those rows out with WHERE.", "`CASE WHEN unit = 'F' THEN … ELSE … END` picks the formula.", "After `UPPER(station)`, the S1 rows are identical, and `SELECT DISTINCT` keeps one."],
      },
      {
        kind: "question",
        title: "Who reads what?",
        body: "An analyst needs the average temperature **per hour of the day**. Gold only has the warmest value per station. Where should she look?",
        question: {
          type: "choice",
          options: ["In gold, dividing the maximum by 24", "In silver, which has every clean reading", "In bronze, since that is the original", "In the source system, to be safe"],
          answer: 1,
          feedback: { 0: "An average cannot be worked out from a maximum.", 2: "She would have to repeat all the cleaning, and would probably miss a rule." },
          hint: "Which layer still has one row per reading, with the cleaning done?",
        },
        explanation: "Silver keeps the detail and has the rules applied once. If many people ask for the hourly average, it deserves a gold table of its own.",
      },
      {
        kind: "recap",
        points: [
          "**Bronze**: as it arrived. **Silver**: cleaned, one row per event. **Gold**: shaped for a use.",
          "Each layer is built by code from the one below, so silver and gold can be rebuilt at any time.",
          "Never edit bronze. Put the rule in the step that builds silver.",
          "Repair from the bottom up: silver first, then gold.",
          "Three layers are a habit, not a law. Small pipelines do well with two.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 5. Idempotent loads and backfills ───────────────────────────────
  {
    id: "fnd-de-pipelines-5-idempotent",
    title: "Idempotent loads and backfills",
    summary: "Load a day once or five times and get the same table. Then repairing last month is just running it again.",
    minutes: 16,
    xp: 90,
    level: "Intermediate",
    steps: [
      {
        kind: "explain",
        title: "Fill in the box, don't add a page",
        body:
          "A baker writes each day's sales on a wall calendar. If she is unsure whether she did Monday, she writes Monday's number in Monday's box again. Nothing breaks. If she kept a till roll instead and added a line each time, a second try would count Monday twice.\n\nA job is **idempotent** when running it twice leaves the same result as running it once. A good load gets there through the **shape of the data**: it replaces a whole box instead of adding to a pile.\n\nThis matters because loads *will* run twice. Schedulers retry, people press the button again, and a job can finish its work and die before it says so.",
      },
      {
        kind: "question",
        title: "A lost \"done\"",
        body:
          "The load for day 1 is a plain `INSERT INTO orders_copy SELECT …`. Day 1 has two orders: A1 for 20 and A2 for 15. The job inserts both and finishes. Its \"done\" message is lost, so the scheduler runs it again. What do the amounts in `orders_copy` add up to?",
        question: { type: "number", answer: 70, hint: "The second run knows nothing about the first." },
        explanation: "Each run adds 35, so the total is 70. No error, no warning: the report simply says the shop had a wonderful day.",
      },
      {
        kind: "question",
        title: "Repair a half-finished load",
        body: "This job used **Append** and crashed halfway. Then it ran again. The target now holds A1 twice. Pick a way to load that **repairs** the table, whatever state it is in.",
        widget: {
          type: "viz-lab",
          props: { sim: "incremental-load", input: "A1:20, A2:15, A3:30, A4:25, A5:10, A6:40", ops: [{ op: "load", params: { how: "append", crash: true } }, { op: "load", params: { how: "append" } }], allow: ["load"], task: "Get the target back to **one A1 and one A2**. Then load once more and check that nothing changes." },
        },
        question: { type: "widget", goal: { ran: "load", stateEquals: { day: 1, target: ["A1:20", "A2:15"] } }, prompt: "Make the copy match the source.", hint: "Append and merge never remove a row. Which ways of loading clear something first?" },
        explanation: "A full load and an overwrite of day 1 both clear the box before they fill it, so they repair any mess inside it. Merge would only have set both copies of A1 to 20. (A database undoes a single failed statement. Jobs that load in batches or write files can stop halfway, as here.)",
      },
      {
        kind: "explain",
        title: "Three loads you can repeat",
        body:
          "- **Full load**: replace the whole table.\n- **Overwrite a partition**: a **partition** is a slice of a table that is stored and replaced as one piece, usually one day. Delete that day, then insert it again.\n- **Merge**, also called **upsert**: look every row up by its key. Update it if it is there, insert it if it is not.\n\n" +
          sql(`
BEGIN;
DELETE FROM daily_sales
WHERE day = '2026-03-02';
INSERT INTO daily_sales
SELECT day, shop, SUM(amount)
FROM sales
WHERE day = '2026-03-02'
GROUP BY day, shop;
COMMIT;
`) +
          "\n**Pitfalls:**\n\n- Put the delete and the insert in one **transaction**, so readers never see an empty day.\n- Overwriting suits events, whose day never changes. For rows that are edited later, use a merge.\n- A merge needs a key that is really unique. If two new rows share a key, many databases stop with an error, because they cannot tell which one should win.",
      },
      {
        kind: "question",
        title: "The word that breaks reruns",
        body: "This job must give the same result when Tuesday's run is repeated on Friday. Tap the pieces that make it safe. In Airflow, a scheduler you will meet later, `{{ ds }}` is replaced by the run's own date. Tuesday's run keeps Tuesday's date, whenever it is repeated.",
        question: {
          type: "blanks",
          language: "sql",
          code: "___ daily_sales\nWHERE day = '{{ ds }}';\n\nINSERT INTO daily_sales\nSELECT day, shop, SUM(amount) FROM sales\nWHERE day = ___\nGROUP BY day, shop;",
          answers: [["DELETE FROM"], ["'{{ ds }}'"]],
          options: ["DELETE FROM", "INSERT INTO", "'{{ ds }}'", "CURRENT_DATE", "MAX(day)"],
          hint: "On Friday, what would CURRENT_DATE say?",
        },
        explanation: "Clear the day, then fill the same day. With `CURRENT_DATE`, a rerun on Friday would delete Tuesday and then load Friday. The date is an **input** of the job, never something it reads from the clock. (Which day should a run load, its own or the one before? That depends on the schedule. A plain daily schedule in Airflow 3 gives each run the day it **starts**, so a job that starts at 02:00 and wants the finished day has to ask for the day before. The Airflow lessons show how.)",
      },
      {
        kind: "code",
        title: "Load one day, again",
        body:
          "Yesterday's job for **2026-03-02** crashed halfway through. `daily_sales` now has wrong rows for that day, and even a shop that turned out to have sold nothing:\n\n" +
          txt(`
sales (the source)
 day        | shop | amount
------------+------+-------
 2026-03-01 | Elm  | 40
 2026-03-02 | Elm  | 25
 2026-03-02 | Elm  | 30
 2026-03-02 | Oak  | 18
 2026-03-03 | Oak  | 50

daily_sales (the target)
 day        | shop | total
------------+------+------
 2026-03-01 | Elm  | 40
 2026-03-02 | Elm  | 25
 2026-03-02 | Quay | 12
`) +
          "\nWrite the statements that make `daily_sales` right for **2026-03-02**: one row per shop with its total. They must work whatever is in the table for that day, and leave other days alone.",
        language: "sql",
        setup: `CREATE TABLE sales (day TEXT, shop TEXT, amount INTEGER);
CREATE TABLE daily_sales (day TEXT, shop TEXT, total INTEGER);
INSERT INTO sales VALUES ('2026-03-01', 'Elm', 40), ('2026-03-02', 'Elm', 25), ('2026-03-02', 'Elm', 30), ('2026-03-02', 'Oak', 18), ('2026-03-03', 'Oak', 50);
INSERT INTO daily_sales VALUES ('2026-03-01', 'Elm', 40), ('2026-03-02', 'Elm', 25), ('2026-03-02', 'Quay', 12);`,
        starter: `INSERT INTO daily_sales
SELECT day, shop, SUM(amount)
FROM sales
WHERE day = '2026-03-02'
GROUP BY day, shop;
`,
        solution: `BEGIN;
DELETE FROM daily_sales WHERE day = '2026-03-02';
INSERT INTO daily_sales
SELECT day, shop, SUM(amount)
FROM sales
WHERE day = '2026-03-02'
GROUP BY day, shop;
COMMIT;
`,
        tests: [
          { id: "one", description: "one row per shop for the day", assertionCode: `assertEqual(query("SELECT shop, COUNT(*) AS n FROM daily_sales WHERE day = '2026-03-02' AND shop <> 'Quay' GROUP BY shop ORDER BY shop"), [{ shop: "Elm", n: 1 }, { shop: "Oak", n: 1 }], "Elm should have one row for the day, not one per run");` },
          { id: "ghost", description: "a shop that sold nothing is gone", assertionCode: `assertEqual(query("SELECT COUNT(*) AS n FROM daily_sales WHERE day = '2026-03-02' AND shop = 'Quay'")[0].n, 0, "Quay has no sales on 2026-03-02, so its leftover row has to go");` },
          { id: "all", description: "the day is right and other days are untouched", assertionCode: `assertEqual(query("SELECT day, shop, total FROM daily_sales ORDER BY day, shop"), [{ day: "2026-03-01", shop: "Elm", total: 40 }, { day: "2026-03-02", shop: "Elm", total: 55 }, { day: "2026-03-02", shop: "Oak", total: 18 }], "Only 2026-03-02 should change: Elm 55 and Oak 18");` },
        ],
        hints: ["Clear the box before you fill it: `DELETE FROM daily_sales WHERE day = …`.", "Mind the WHERE of the delete. Without it, March 1 would go as well."],
      },
      {
        kind: "question",
        title: "Backfill three days",
        body: "To run a pipeline for days in the past is called a **backfill**. This table has one partition per day, loaded each night.",
        widget: {
          type: "iv-trace",
          props: {
            title: "A bug, and the days it touched",
            frames: [
              {
                lanes: { lanes: [{ id: "p", label: "daily_sales", sub: "one partition per day", items: [{ id: "d1", label: "Mon" }, { id: "d2", label: "Tue" }, { id: "d3", label: "Wed" }, { id: "d4", label: "Thu" }] }], badges: { d1: "code 1", d2: "code 2", d3: "code 2", d4: "code 2" } },
                note: "Code 2 went live on Tuesday. On Friday morning somebody sees that it forgets sales tax. Code 3 fixes it.",
                pick: { prompt: "Which is the **first** day that has to be loaded again? Tap it.", answer: "d2" },
              },
              { lanes: { roles: { removed: ["d2", "d3", "d4"], sorted: ["d1"] }, badges: { d1: "code 1", d2: "code 2", d3: "code 2", d4: "code 2" } }, note: "Three partitions are wrong. Monday was loaded by code 1 and can stay." },
              { lanes: { roles: { swap: ["d2", "d4"], removed: ["d3"], sorted: ["d1"] }, badges: { d1: "code 1", d2: "code 3", d3: "failed", d4: "code 3" } }, note: "Each run touches one day only, so they can run in any order, or side by side. Wednesday's fails: a network blip." },
              { lanes: { roles: { swap: ["d3"], sorted: ["d1", "d2", "d4"] }, badges: { d1: "code 1", d2: "code 3", d3: "code 3", d4: "code 3" } }, note: "Run Wednesday again. Because the load overwrites, nobody has to check how far the failed run got." },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Find where the backfill starts.", hint: "Look at the code version under each day." },
        explanation: "With idempotent loads, a backfill is the normal job, started for older dates. That is why the date has to be an input. The raw data for those days must still exist too, which is one more reason to keep bronze.",
      },
      {
        kind: "question",
        title: "One day, or all of them?",
        body:
          "A PySpark job writes a table partitioned by `day`. Its data frame holds **only Tuesday**, and the job says:\n\n~~~python\ndf.write.mode(\"overwrite\") \\\n  .partitionBy(\"day\") \\\n  .parquet(\"/lake/sales\")\n~~~\n\nSpark's setting `spark.sql.sources.partitionOverwriteMode` is at its default, `static`. What is left in `/lake/sales`?",
        question: {
          type: "choice",
          options: ["Tuesday only: every other day is gone", "All days, with a fresh Tuesday", "All days, with Tuesday in it twice", "Nothing new: Spark refuses to overwrite"],
          answer: 0,
          feedback: { 1: "That is what the `dynamic` mode does. It is not the default.", 2: "That would be mode `append`." },
          hint: "The command does not name a partition. What does static mode clear before it writes?",
        },
        explanation: "In static mode Spark first deletes everything that matches the statement, and here that is the whole table. Set the mode to `dynamic` to replace only the partitions that have new data. Try an overwrite on a copy before you trust it.",
      },
      {
        kind: "recap",
        points: [
          "Loads will run twice. An **idempotent** load leaves the same table however often it runs.",
          "Append doubles rows. Full loads, partition overwrites and merges are safe to repeat.",
          "Overwriting a partition also repairs a crash. A merge does not remove leftovers.",
          "The date is an input. Never read it from the clock.",
          "Then a **backfill** is the same job, started for older days.",
        ],
      },
    ],
  },
];
