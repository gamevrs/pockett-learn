import type { ConceptLesson } from "../../learn/types.ts";

/** Fenced YAML and plain-text blocks for lesson prose. */
const yaml = (code: string) => "~~~yaml\n" + code.replace(/^\n+|\s+$/g, "") + "\n~~~";
const txt = (code: string) => "~~~text\n" + code.replace(/^\n+|\s+$/g, "") + "\n~~~";

// ── lesson 6: fishing boats ──
const DAYS = { from: 0, to: 48, ticks: [[0, "Mon"], [12, "noon"], [24, "Tue"], [36, "noon"], [48, "Wed"]] as [number, string][] };
const BOATS = [
  { id: "caught", label: "Caught", sub: "event time", items: [{ id: "c1", label: "Ada", tag: 1, at: 6 }, { id: "c2", label: "Bru", tag: 2, at: 15 }, { id: "c3", label: "Cam", tag: 3, at: 20 }, { id: "c4", label: "Dot", tag: 4, at: 31 }] },
  { id: "arrived", label: "Arrived", sub: "arrival time", items: [{ id: "a1", label: "Ada", tag: 1, at: 10 }, { id: "a3", label: "Cam", tag: 3, at: 22 }, { id: "a2", label: "Bru", tag: 2, at: 30 }, { id: "a4", label: "Dot", tag: 4, at: 34 }] },
];
const CATCH_COLS = ["id", "kg", "updated"];
const pull = (since: string) => ["SELECT * FROM catches", `WHERE updated > '${since}';`];

// ── lesson 7: a vet clinic ──
const VISITS = [
  { id: "v1", cells: [1, "cat", 4.2, "O1"] },
  { id: "v2", cells: [2, "dog", 23, "O2"] },
  { id: "v3", cells: [2, "dog", 23, "O2"] },
  { id: "v4", cells: [4, "catt", 3.9, "O1"] },
  { id: "v5", cells: [5, "dog", 230, "O2"] },
  { id: "v6", cells: [6, "cat", 5.1, "O9"] },
];
const VISIT_YAML = [
  "models:",
  "  - name: visits",
  "    columns:",
  "      - name: visit_id",
  "        data_tests: [unique, not_null]",
  "      - name: animal",
  "        data_tests:",
  "          - accepted_values:",
  "              arguments:",
  "                values: [cat, dog, bird]",
];

// ── lesson 9: radio royalties ──
const RADIO = {
  nodes: [
    { id: "plays", label: "Plays", x: 22, y: 9 },
    { id: "stations", label: "Stations", x: 78, y: 34 },
    { id: "clean", label: "Clean plays", x: 22, y: 34 },
    { id: "songs", label: "By song", x: 22, y: 59 },
    { id: "bystation", label: "By station", x: 78, y: 59 },
    { id: "royal", label: "Royalties", x: 22, y: 84 },
    { id: "board", label: "Dashboard", x: 78, y: 84 },
  ],
  edges: [["plays", "clean"], ["clean", "songs"], ["clean", "bystation"], ["stations", "bystation"], ["songs", "royal"], ["bystation", "board"]] as [string, string][],
  directed: true,
};

// ── lesson 10: a food bank ──
const FOOD = {
  nodes: [
    { id: "don", label: "Donations", x: 16, y: 8 },
    { id: "del", label: "Deliveries", x: 50, y: 8 },
    { id: "need", label: "Requests", x: 85, y: 8 },
    { id: "letters", label: "Thank-yous", x: 16, y: 92 },
    { id: "stock", label: "Stock", x: 38, y: 38 },
    { id: "plan", label: "Van plan", x: 66, y: 64 },
    { id: "app", label: "Driver app", x: 66, y: 92 },
  ],
  edges: [["don", "stock"], ["del", "stock"], ["don", "letters"], ["stock", "plan"], ["need", "plan"], ["plan", "app"]] as [string, string][],
  directed: true,
};

export const dePipelinesLessonsB: ConceptLesson[] = [
  // ─────────────────────────────── 6. Late data ───────────────────────────────
  {
    id: "fnd-de-pipelines-6-late",
    title: "Late data and watermark columns",
    summary: "When a row happened, when it arrived, and how an incremental load keeps from skipping the ones in between.",
    minutes: 15,
    xp: 90,
    level: "Advanced",
    steps: [
      {
        kind: "explain",
        title: "A postcard from Monday",
        body:
          "A postcard written on Monday lands in your letterbox on Thursday. Is it Monday's news or Thursday's? Both, and it matters which one you mean.\n\nEvery row has two times:\n\n- **Event time**: when it happened.\n- **Arrival time**: when your pipeline got it. Also called load time or processing time.\n\nThe gap is usually seconds. It becomes hours when a phone is offline, a partner sends files once a day, or a job has to be repeated. A row that arrives after the result for its period was already worked out is **late data**.\n\nReports are nearly always about event time (\"sales on Monday\"). Pipelines work in arrival order. Most bugs in this lesson come from mixing up the two.",
      },
      {
        kind: "question",
        title: "Boats out of range",
        body: "Fishing boats log each catch at sea. The log is sent when the boat has a signal again. Monday's report is made at midnight.",
        widget: {
          type: "iv-trace",
          props: {
            title: "Four catches, two clocks",
            frames: [
              {
                lanes: { axis: DAYS, lanes: BOATS, markers: [{ at: 24, label: "Monday's report" }] },
                note: "Each boat appears twice: when it caught the fish, and when we heard about it.",
                pick: { prompt: "One catch belongs to Monday but is missing from Monday's report. Tap it in the **Caught** row.", answer: "c2" },
              },
              { lanes: { markers: [{ at: 24, label: "Monday's report" }], roles: { removed: ["c2", "a2"], sorted: ["c1", "c3", "a1", "a3"] } }, note: "Bru caught fish on Monday at 15:00, but was out of range until Tuesday at 06:00. The report missed it." },
              { lanes: { markers: [{ at: 24, label: "Monday's report" }], roles: { removed: ["a2"], compare: ["a4"] } }, note: "Filing by arrival time would hide the problem: Tuesday would get two catches, one of them Monday's." },
              { lanes: { markers: [{ at: 48, label: "Monday again" }], roles: { found: ["c1", "c2", "c3"], sorted: ["a1", "a2", "a3"] } }, note: "Instead, file by event time and build Monday once more a day later. Now it has all three catches." },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Find the catch that Monday's report missed.", hint: "Caught to the left of the line, arrived to the right of it." },
        explanation: "Keep both times in every row. Event time decides which day a row belongs to. Arrival time tells you which days have to be built again.",
      },
      {
        kind: "explain",
        title: "The bookmark, and its hole",
        body:
          "An incremental load has to remember how far it got. It stores the newest `updated` value it has seen, called the **high watermark**, like the line a flood leaves on a wall. Next time it asks for rows above the line.\n\nThe idea has a hole. It assumes that rows become visible in the order of their timestamps, and they do not. A database sets `updated` while a transaction is running. Other programs can see the row only when that transaction **commits**, which may be seconds or minutes later. A row can therefore show up **below** a line that has already moved past it.\n\nOne word, two meanings: in stream processing, a *watermark* is a promise about how long to wait for late events. You will meet it with Spark. Here it is a saved position.",
      },
      {
        kind: "question",
        title: "The row that slipped under",
        body: "The harbour's database holds the catches. A job copies new rows every hour.",
        widget: {
          type: "iv-trace",
          props: {
            title: "A slow commit",
            lang: "sql",
            frames: [
              {
                tables: {
                  tables: [
                    { id: "src", title: "catches", sub: "source", columns: CATCH_COLS, rows: [{ id: "s1", cells: [1, 40, "09:58"] }, { id: "s2", cells: [2, 65, "10:04"] }, { id: "s3", cells: [3, 25, "10:05"] }] },
                    { id: "cp", title: "catches", sub: "copy", columns: CATCH_COLS, rows: [] },
                    { id: "job", title: "job", sub: "remembers", columns: ["watermark"], rows: [{ id: "w", cells: ["none"] }] },
                  ],
                  done: ["s2"],
                  badges: { s2: "not saved" },
                },
                note: "10:06. Catch 2 got its time at 10:04, but its transaction is still running. Nobody else can see it.",
              },
              {
                tables: { rows: { cp: [{ id: "k1", cells: [1, 40, "09:58"] }, { id: "k3", cells: [3, 25, "10:05"] }], job: [{ id: "w", cells: ["10:05"] }] }, done: ["s2"], badges: { s2: "not saved" }, roles: { swap: ["k1", "k3", "w"] } },
                note: "The job copies the two rows it can see. The newest is 10:05, so that becomes the watermark.",
              },
              {
                tables: { rows: { src: [{ id: "s1", cells: [1, 40, "09:58"] }, { id: "s2", cells: [2, 65, "10:04"] }, { id: "s3", cells: [3, 25, "10:05"] }, { id: "s4", cells: [4, 30, "10:50"] }] } },
                code: pull("10:05"),
                line: 2,
                note: "11:00. Catch 2 was saved at 10:08, and catch 4 is new. The job asks for everything after 10:05.",
                pick: { prompt: "Which row of the **source** will this job never copy? Tap it.", answer: "s2" },
              },
              {
                tables: { roles: { removed: ["s2"], compare: ["s4"] } },
                note: "10:04 is not after 10:05. Not now, and not in any later run: the watermark only goes up. Only a new edit of catch 2 would save it.",
              },
              {
                code: pull("09:55"),
                line: 2,
                tables: { roles: { compare: ["s1", "s2", "s3", "s4"] } },
                note: "The repair is an **overlap**: ask again for the last 10 minutes below the line. Rows 1 and 3 come a second time.",
              },
              {
                tables: { rows: { cp: [{ id: "k1", cells: [1, 40, "09:58"] }, { id: "k3", cells: [3, 25, "10:05"] }, { id: "k2", cells: [2, 65, "10:04"] }, { id: "k4", cells: [4, 30, "10:50"] }], job: [{ id: "w", cells: ["10:50"] }] }, roles: { swap: ["k2", "k4", "w"], sorted: ["k1", "k3"] } },
                note: "Merge them by id. Rows 1 and 3 are set to what they already were, and catch 2 is saved.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Find the row that will never be copied.", hint: "Compare each `updated` with 10:05." },
        explanation: "The overlap reads some rows twice, and that is only safe because the load is a merge. With append, every overlap would create repeats. Good incremental loads need both halves.",
      },
      {
        kind: "question",
        title: "How much overlap?",
        body: "You measured how long rows take from their `updated` time until they are visible: 1, 2, 2, 4 and 25 minutes. The job reads again **5 minutes** below its watermark. How many of these five rows could it still miss?",
        question: { type: "number", answer: 1, hint: "A row is in danger when it takes longer than the overlap." },
        explanation: "Only the one that took 25 minutes. You can widen the overlap, but some row will always be slower. So many teams combine a small overlap every hour with a full comparison every week, to catch whatever slipped through.",
      },
      {
        kind: "question",
        title: "When to move the line",
        body: "Put one safe run of an incremental load in order.",
        question: {
          type: "order",
          items: ["Read the saved watermark", "Query rows above the watermark minus the overlap", "Merge the rows into the target by id", "Save the newest `updated` as the new watermark"],
          hint: "What happens if the job dies between saving the watermark and writing the rows?",
        },
        explanation: "The watermark moves last, or in the same transaction as the rows. If it moved first and the merge then failed, the next run would start above rows that were never copied. Moved last, the worst case is a repeat, and the merge takes care of that.",
      },
      {
        kind: "code",
        title: "Choose the next batch",
        body:
          "Write `next_batch(rows, watermark, overlap)`. Each row is a dict with an `id` and `updated` (minutes since midnight). Return a pair:\n\n1. the list of rows with `updated` **greater than** `watermark - overlap`, in the order given\n2. the new watermark: the newest `updated` in that list. It must never go **down**, and it stays the same when there is nothing newer.",
        language: "python",
        starter: "def next_batch(rows, watermark, overlap):\n    batch = rows\n    return batch, watermark\n\nbatch, mark = next_batch([{\"id\": 2, \"updated\": 604}, {\"id\": 4, \"updated\": 650}], 605, 10)\nprint([r[\"id\"] for r in batch], mark)\n",
        solution: "def next_batch(rows, watermark, overlap):\n    batch = [r for r in rows if r[\"updated\"] > watermark - overlap]\n    newest = max([watermark] + [r[\"updated\"] for r in batch])\n    return batch, newest\n\nbatch, mark = next_batch([{\"id\": 2, \"updated\": 604}, {\"id\": 4, \"updated\": 650}], 605, 10)\nprint([r[\"id\"] for r in batch], mark)\n",
        tests: [
          { id: "harbour", description: "the harbour at 11:00: catch 2 is found", assertionCode: `rows = [{"id": 0, "updated": 500}, {"id": 1, "updated": 598}, {"id": 2, "updated": 604}, {"id": 3, "updated": 605}, {"id": 4, "updated": 650}]\nbatch, mark = next_batch(rows, 605, 10)\nassert [r["id"] for r in batch] == [1, 2, 3, 4], f"batch had ids {[r['id'] for r in batch]}"\nassert mark == 650, f"the new watermark should be 650, got {mark}"` },
          { id: "never-back", description: "the watermark never goes down", assertionCode: `batch, mark = next_batch([{"id": 1, "updated": 80}, {"id": 2, "updated": 95}], 100, 10)\nassert [r["id"] for r in batch] == [2], f"batch had ids {[r['id'] for r in batch]}"\nassert mark == 100, f"the only row found is from minute 95, but the watermark was already 100; got {mark}"` },
          { id: "empty", description: "nothing to read: an empty batch, the same watermark", assertionCode: `try:\n    got = next_batch([{"id": 1, "updated": 50}], 100, 10)\nexcept ValueError:\n    raise AssertionError("max() of an empty list fails. Include the old watermark in it")\nassert got is not None and tuple(got) == ([], 100), f"got {got!r}"` },
          { id: "edge", description: "a row exactly on the lower edge is not read", assertionCode: `batch, mark = next_batch([{"id": 1, "updated": 90}, {"id": 2, "updated": 91}], 100, 10)\nassert [r["id"] for r in batch] == [2], "greater than 90, not equal to it"` },
        ],
        hints: ["A list comprehension with `r[\"updated\"] > watermark - overlap` gives the batch.", "Put the old watermark into the `max`: `max([watermark] + [...])`. That covers the empty batch too."],
      },
      {
        kind: "question",
        title: "Which days to build again?",
        body: "Today's load brought 900 catches with an event time of today, 14 from yesterday and 2 from last Friday. The report table has one partition per **event day**. What should the job do?",
        question: {
          type: "choice",
          options: ["Build only today, since that is the run's day", "Put all 916 into today, where they arrived", "Drop the 16 late ones, they are under 2%", "Build today, yesterday and last Friday"],
          answer: 3,
          feedback: { 1: "Then today is too high, and two other days are too low.", 2: "Some teams do set a cut-off, but as a rule everyone has agreed on. It should not happen by surprise." },
          hint: "Which partitions have rows they did not have this morning?",
        },
        explanation: "Ask the new rows which event days they touch, and overwrite exactly those partitions. Agree on a limit as well, such as \"after 30 days a day is closed\", so that a report from last year does not change without anyone noticing.",
      },
      {
        kind: "recap",
        points: [
          "**Event time** says when it happened, **arrival time** when you got it. Store both.",
          "A row's `updated` is set before it becomes visible, so a watermark can pass a row it never saw.",
          "Read again a little below the watermark (**overlap**), and **merge**, so repeats do no harm.",
          "Save the new watermark last, and never let it go down.",
          "Build again every event day that late rows touch, up to an agreed limit.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 7. Data quality checks ───────────────────────────────
  {
    id: "fnd-de-pipelines-7-quality",
    title: "Data quality checks",
    summary: "Turn what you believe about a table into queries that look for the opposite, and decide what happens when they find something.",
    minutes: 15,
    xp: 90,
    level: "Advanced",
    steps: [
      {
        kind: "explain",
        title: "The till and the drawer",
        body:
          "At closing time a cashier counts the drawer and compares it with the till. She does not suspect anyone. She wants to know *tonight*, not at the end of the year.\n\nA **data quality check** does this for a table. You write down something that must be true, and the pipeline looks for rows that break it. The usual ones:\n\n- **Not null**: the value is there.\n- **Unique**: no id appears twice.\n- **Accepted values**: `status` is one of a short list.\n- **Range**: a weight is above 0 and below something sensible.\n- **Relationship**: every `owner_id` exists in the table of owners.\n- **Volume**: about as many rows as usual.\n- **Freshness**: the newest row is recent enough.\n\nThe first five look at rows. The last two look at the table as a whole, and they catch the quietest failures.",
      },
      {
        kind: "question",
        title: "Six visits to the vet",
        body: "A chain of animal clinics loads its visits. The checks are written in dbt's YAML, next to the table they protect. Be the check: find the rows yourself.",
        widget: {
          type: "iv-trace",
          props: {
            title: "Which rows break a promise?",
            lang: "yaml",
            frames: [
              {
                code: VISIT_YAML,
                line: 5,
                tables: { tables: [{ id: "v", title: "visits", columns: ["visit_id", "animal", "kg", "owner"], rows: VISITS }] },
                note: "First check: `visit_id` is unique and never empty.",
                pick: { prompt: "One row repeats the id of an earlier row. Tap the **later** one.", answer: "v3" },
              },
              { line: 5, tables: { roles: { removed: ["v3"] }, badges: { v3: "repeat" } }, note: "Visit 2 was sent twice. A join on this table would now count the dog twice." },
              { line: 10, tables: { badges: { v3: "repeat" } }, note: "Next: `animal` must be cat, dog or bird.", pick: { prompt: "Which row has a value that is not on the list? Tap it.", answer: "v4" } },
              { tables: { roles: { removed: ["v4"] }, badges: { v3: "repeat", v4: "typo" } }, line: 10, note: "`catt`. In a report per animal, that is a fourth species." },
              { tables: { cells: [{ row: "v5", col: "kg", role: "removed" }], badges: { v3: "repeat", v4: "typo", v5: "range" } }, note: "A dog of 230 kg passes every check in this file. A range check would catch it: above 0, below 120." },
              { tables: { cells: [{ row: "v6", col: "owner", role: "removed" }], badges: { v3: "repeat", v4: "typo", v5: "range", v6: "no owner" } }, note: "Owner O9 is not in the owners table. A relationship check would find it. An inner join would silently drop the visit." },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Find the two rows that break the written checks.", hint: "First look at `visit_id`, then compare `animal` with the list." },
        explanation: "dbt comes with four of these checks: `unique`, `not_null`, `accepted_values` and `relationships`. Others, such as a range, you write yourself or take from a package. Checks only find what somebody thought of. Nobody had written one for the weight.",
      },
      {
        kind: "explain",
        title: "Stop, warn or set aside",
        body:
          "A check found something. Now what? Decide before it happens:\n\n- **Stop** the pipeline when a wrong number would do harm: payments, medicine, repeated ids in a table that everyone joins. Yesterday's data is better than wrong data.\n- **Warn** when it is odd but not dangerous, and let the run continue.\n- **Set aside**: move the bad rows to a **quarantine** table with the reason, and let the good ones go on. Somebody has to look at that table, or it fills up unread.\n\n**Check before you publish.** Write the new data to a place nobody reads, check it there, then swap it in. This is called **write, audit, publish**. If the check runs after the data is live, readers find the problem at the same time as you do.",
      },
      {
        kind: "question",
        title: "In the right order",
        body: "Order one run of a write, audit, publish pipeline for the clinics.",
        question: {
          type: "order",
          items: ["Load the new visits into a staging table", "Run the checks on the staging table", "Move rows that fail into quarantine", "Swap the checked rows into the live table", "Report what went live and how many rows were set aside"],
          hint: "Nothing may reach the live table before it has been checked.",
        },
        explanation: "The live table changes in a single step, after the checks. Until then, readers see yesterday's version, which is complete.",
      },
      {
        kind: "question",
        title: "The quiet failure",
        body: "One night the clinics' export is broken and delivers a file with **no rows**. The load runs and succeeds. Which check raises the alarm?",
        question: {
          type: "choice",
          options: ["`not_null` on visit_id", "A volume check on the table", "`unique` on visit_id", "`accepted_values` on animal"],
          answer: 1,
          feedback: { 0: "It looks for rows with an empty id. There are no rows, so it finds none and passes.", 2: "No rows means no repeats. It passes.", 3: "No rows means no wrong values. It passes." },
          hint: "Each check looks for bad rows. How many bad rows does an empty table have?",
        },
        explanation: "Checks on rows always pass on an empty table. Give every important table at least one check on the whole: how many rows arrived, or how old the newest one is.",
      },
      {
        kind: "question",
        title: "What is a normal Monday?",
        body: "The last four Mondays brought 210, 190, 205 and 195 visits. The volume check fails when the count is **more than 30% below** their average. What is the smallest number of visits that still passes?",
        question: { type: "number", answer: 140, hint: "Work out the average first, then 30% of it." },
        explanation: "The average is 800 / 4 = 200, and 30% of it is 60, so 140 is the limit and still passes. Comparing Mondays with Mondays matters: against a quiet Sunday, every Monday would look strange.",
      },
      {
        kind: "code",
        title: "A check is a query for bad rows",
        body:
          "Most tools run a check as a query that returns the rows breaking the rule. No rows means it passed. Write one for the clinics:\n\n" +
          txt(`
visits
 visit_id | animal | owner_id
----------+--------+---------
 1        | cat    | O1
 2        | dog    | O2
 2        | dog    | O2
 3        | bird   | NULL
 4        | cat    | O9
 5        | dog    | O1

owners
 owner_id | name
----------+-----
 O1       | Ines
 O2       | Karl
`) +
          "\nReturn two columns, `visit_id` and `problem`:\n\n- `'repeated id'`, once for each `visit_id` that appears more than once\n- `'unknown owner'` for each visit whose owner is not in `owners`. A visit with no owner counts too.\n\nAny row order is fine.",
        language: "sql",
        setup: `CREATE TABLE owners (owner_id TEXT, name TEXT);
CREATE TABLE visits (visit_id INTEGER, animal TEXT, owner_id TEXT);
INSERT INTO owners VALUES ('O1', 'Ines'), ('O2', 'Karl');
INSERT INTO visits VALUES (1, 'cat', 'O1'), (2, 'dog', 'O2'), (2, 'dog', 'O2'), (3, 'bird', NULL), (4, 'cat', 'O9'), (5, 'dog', 'O1');`,
        starter: `SELECT visit_id, 'repeated id' AS problem
FROM visits;
`,
        solution: `SELECT visit_id, 'repeated id' AS problem
FROM visits
GROUP BY visit_id
HAVING COUNT(*) > 1
UNION ALL
SELECT v.visit_id, 'unknown owner'
FROM visits v
LEFT JOIN owners o ON o.owner_id = v.owner_id
WHERE o.owner_id IS NULL;
`,
        tests: [
          { id: "repeats", description: "visit 2 is reported once", assertionCode: `assertEqual(rows.filter((r) => r.problem === "repeated id").map((r) => r.visit_id), [2], "Only visit 2 is repeated, and it should be listed once");` },
          { id: "owners", description: "visits 3 and 4 have no known owner", assertionCode: `assertEqual(rows.filter((r) => r.problem === "unknown owner").map((r) => r.visit_id).sort(), [3, 4], "Visit 4 names an owner that does not exist, and visit 3 has none. NOT IN skips the NULL");` },
          { id: "clean", description: "good visits are not listed", assertionCode: `assertEqual(rows.length, 3, "Three problems in total: a check returns only the bad rows");` },
        ],
        hints: ["Repeats: `GROUP BY visit_id HAVING COUNT(*) > 1`.", "Unknown owners: `LEFT JOIN owners`, then keep the rows where the owner's side is NULL.", "Put the two queries together with `UNION ALL`."],
      },
      {
        kind: "question",
        title: "Stop or warn?",
        body: "Which of these should **stop** the pipeline before anything is published? Pick all that apply.",
        question: {
          type: "choice",
          options: ["Order ids appear twice in the table that invoices are made from", "3 of 50,000 customers have no phone number", "Today has 12% more visits than last week", "Half of all prices are negative"],
          answer: [0, 3],
          hint: "Which ones would lead to a wrong decision or a wrong payment today?",
        },
        explanation: "Double invoices and negative prices do harm as soon as somebody uses them. A few missing phone numbers and a busy day are worth a note. If everything stops the pipeline, people soon learn to skip the checks.",
      },
      {
        kind: "recap",
        points: [
          "A check is a query that looks for rows breaking a promise. No rows: it passed.",
          "Row checks (not null, unique, accepted values, range, relationship) always pass on an empty table. Add volume and freshness.",
          "Decide in advance: **stop**, **warn** or **set aside**.",
          "**Write, audit, publish**: check the data where nobody reads it yet.",
          "Every time something slips through, add the check that would have caught it.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 8. Schemas change ───────────────────────────────
  {
    id: "fnd-de-pipelines-8-schema",
    title: "Schemas change: evolution and contracts",
    summary: "A new column in the middle of a file, a renamed field, a number that became text: which changes break readers, and how to agree on them.",
    minutes: 14,
    xp: 90,
    level: "Advanced",
    steps: [
      {
        kind: "explain",
        title: "The form got a new field",
        body:
          "Your town changes a paper form. A new field at the bottom bothers nobody. A new field in the middle confuses the clerk who always copies \"the third line\". And if *Name* is now called *Applicant*, the clerk who looks for *Name* finds nothing.\n\nA table's **schema** is the list of its columns with their types. Sources change theirs all the time, usually without knowing that you exist. That is **schema evolution**, and for the people downstream there are two kinds:\n\n- **Compatible** changes, which existing readers do not notice: a new optional column, or a type that got wider, such as a small whole number becoming a big one.\n- **Breaking** changes: a column removed or renamed, a type that no longer fits (number to text), or the same column with a new **meaning** (prices were in euros, now they are in cents).\n\nThe last one is the nastiest. No tool complains, because name and type are the same.",
      },
      {
        kind: "question",
        title: "One column too many",
        body: "A parcel company sends a CSV file each day. The loader copies the columns **by position** into a table where every column is text.",
        widget: {
          type: "iv-trace",
          props: {
            title: "By position, then by name",
            frames: [
              {
                tables: {
                  tables: [
                    { id: "file", title: "Monday's file", columns: ["parcel", "kg", "city"], rows: [{ id: "f1", cells: ["P7", "2.1", "Lyon"] }] },
                    { id: "rule", title: "loader", columns: ["takes", "writes"], rows: [{ id: "l1", cells: ["1st", "parcel"] }, { id: "l2", cells: ["2nd", "kg"] }, { id: "l3", cells: ["3rd", "city"] }] },
                    { id: "out", title: "parcels", columns: ["parcel", "kg", "city"], rows: [{ id: "o1", cells: ["P7", "2.1", "Lyon"] }] },
                  ],
                },
                note: "Monday: three columns in, three columns out.",
              },
              {
                tables: {
                  tables: [
                    { id: "file", title: "Tuesday's file", columns: ["parcel", "service", "kg", "city"], rows: [{ id: "f2", cells: ["P9", "express", "3.0", "Lille"] }] },
                    { id: "rule", title: "loader", columns: ["takes", "writes"], rows: [{ id: "l1", cells: ["1st", "parcel"] }, { id: "l2", cells: ["2nd", "kg"] }, { id: "l3", cells: ["3rd", "city"] }] },
                    { id: "out", title: "parcels", columns: ["parcel", "kg", "city"], rows: [{ id: "o1", cells: ["P7", "2.1", "Lyon"] }] },
                  ],
                },
                note: "Tuesday: the company adds a `service` column in second place. The loader has not changed.",
                pick: { prompt: "Which loader rule is the **first** to write something wrong? Tap it.", answer: "l2" },
              },
              {
                tables: { rows: { out: [{ id: "o1", cells: ["P7", "2.1", "Lyon"] }, { id: "o2", cells: ["P9", "express", "3.0"] }] }, cells: [{ row: "o2", col: "kg", role: "removed" }, { row: "o2", col: "city", role: "removed" }] },
                note: "A parcel of express kilos, going to the city of 3.0. All columns are text, so the load succeeds.",
              },
              {
                tables: {
                  tables: [
                    { id: "file", title: "Tuesday's file", columns: ["parcel", "service", "kg", "city"], rows: [{ id: "f2", cells: ["P9", "express", "3.0", "Lille"] }] },
                    { id: "rule", title: "loader", columns: ["takes", "writes"], rows: [{ id: "l1", cells: ["parcel", "parcel"] }, { id: "l2", cells: ["kg", "kg"] }, { id: "l3", cells: ["city", "city"] }] },
                    { id: "out", title: "parcels", columns: ["parcel", "kg", "city"], rows: [{ id: "o1", cells: ["P7", "2.1", "Lyon"] }, { id: "o2", cells: ["P9", "3.0", "Lille"] }] },
                  ],
                  roles: { swap: ["o2"] },
                },
                note: "Match by **name** and the new column does no harm. If `kg` ever disappears, the loader can stop and say so.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Find the first rule that goes wrong.", hint: "What is the second value in Tuesday's row?" },
        explanation: "Matching by position turns a harmless change into silent damage. Match by name, and treat a missing column as an error that stops the load.",
      },
      {
        kind: "question",
        title: "Which changes break readers?",
        body: "The parcel company announces five changes to its file. Your loader reads by name. Which ones will break it, or make its numbers wrong? Pick all that apply.",
        question: {
          type: "choice",
          options: ["`kg` is renamed to `weight`", "A new optional column `gift` is added", "`kg` now holds grams", "The columns come in another order", "`city` is removed"],
          answer: [0, 2, 4],
          hint: "For each change, ask: does the name I look for still exist, and does it still mean the same?",
        },
        explanation: "A rename and a removal both take away a name you look for. Grams in `kg` make every weight 1,000 times too big, without any error. New optional columns and a new order do not touch a reader that goes by name.",
      },
      {
        kind: "explain",
        title: "A contract between teams",
        body:
          "Guessing gets tiring. A **data contract** is a written agreement between the team that makes a table and the teams that use it: the columns, their types, what they **mean**, how fresh the data is, who owns it, and how much warning comes before a breaking change. What makes it more than a document is that a program checks it.\n\ndbt can enforce the shape of a table it builds:\n\n" +
          yaml(`
models:
  - name: parcels
    config:
      contract:
        enforced: true
    columns:
      - name: parcel
        data_type: text
      - name: kg
        data_type: numeric
`) +
          "\nIf the query for `parcels` returns other columns or other types, dbt refuses to build the table. The mistake stops with the team that made it, before any reader sees it.\n\nA contract covers the shape. Whether the values make sense is the job of the checks in the lesson before.",
      },
      {
        kind: "question",
        title: "Write the contract",
        body: "Tap the pieces that make dbt refuse a table whose shape has changed.",
        question: {
          type: "blanks",
          language: "yaml",
          code: "models:\n  - name: depots\n    config:\n      contract:\n        ___: true\n    columns:\n      - name: depot_id\n        ___: integer",
          answers: [["enforced"], ["data_type"]],
          options: ["enforced", "data_type", "unique", "tested", "schema"],
          hint: "The first word switches the contract on. The second says what kind of value the column holds.",
        },
        explanation: "With `enforced: true`, dbt compares the names and types that the query returns with this list before it builds. Every column of the table has to be listed.",
      },
      {
        kind: "question",
        title: "Rename without tears",
        body: "Your own table has a column `kg` that must become `weight_kg`. Twelve reports read it. Order the steps so that nothing breaks on the way.",
        question: {
          type: "order",
          items: ["Add `weight_kg` and fill both columns", "Tell the readers it is there, and when `kg` will end", "Readers switch to `weight_kg`, one by one", "Check that nobody reads `kg` any more", "Remove `kg`"],
          hint: "For a while, both names exist.",
        },
        explanation: "This is called *expand, migrate, contract*. The systems part uses the same steps for a running app. In data work the middle takes weeks, because the readers belong to other teams.",
      },
      {
        kind: "code",
        title: "Check a file against its contract",
        body:
          "Write `check_contract(contract, columns)`. Both are dicts from column name to type, for example `{\"parcel\": \"text\", \"kg\": \"number\"}`. `contract` is what was agreed, `columns` is what arrived.\n\nReturn a **sorted** list of problems:\n\n- `\"city: missing\"` when an agreed column is not there\n- `\"kg: text instead of number\"` when the type is wrong\n\nColumns that are not in the contract are fine. Do not report them.",
        language: "python",
        starter: "def check_contract(contract, columns):\n    if contract == columns:\n        return []\n    return [\"something changed\"]\n\nagreed = {\"parcel\": \"text\", \"kg\": \"number\", \"city\": \"text\"}\narrived = {\"parcel\": \"text\", \"kg\": \"text\", \"town\": \"text\"}\nfor problem in check_contract(agreed, arrived):\n    print(problem)\n",
        solution: "def check_contract(contract, columns):\n    problems = []\n    for name, wanted in contract.items():\n        if name not in columns:\n            problems.append(f\"{name}: missing\")\n        elif columns[name] != wanted:\n            problems.append(f\"{name}: {columns[name]} instead of {wanted}\")\n    return sorted(problems)\n\nagreed = {\"parcel\": \"text\", \"kg\": \"number\", \"city\": \"text\"}\narrived = {\"parcel\": \"text\", \"kg\": \"text\", \"town\": \"text\"}\nfor problem in check_contract(agreed, arrived):\n    print(problem)\n",
        tests: [
          { id: "both", description: "a renamed column and a changed type", assertionCode: `got = check_contract({"parcel": "text", "kg": "number", "city": "text"}, {"parcel": "text", "kg": "text", "town": "text"})\nassert got == ["city: missing", "kg: text instead of number"], f"got {got!r}"` },
          { id: "extra", description: "a new column in another place is no problem", assertionCode: `got = check_contract({"parcel": "text", "kg": "number"}, {"parcel": "text", "service": "text", "kg": "number"})\nassert got == [], f"an extra column is allowed; got {got!r}"` },
          { id: "sorted", description: "problems come sorted, whatever the order of the contract", assertionCode: `got = check_contract({"zone": "text", "kg": "number", "area": "text"}, {"note": "text", "kg": "number"})\nassert got == ["area: missing", "zone: missing"], f"got {got!r}"` },
        ],
        hints: ["Loop over the contract, not over the columns that arrived. Then extra columns never come up.", "Test for a missing name first. `columns[name]` would fail for it."],
      },
      {
        kind: "question",
        title: "Renaming in a table format",
        body: "In Apache Iceberg, a table format for large tables in files, a column can be renamed without rewriting a single data file. What makes that possible?",
        question: {
          type: "choice",
          options: ["Files hold no information about columns", "It renames the column in the background", "Each column has an id, and names point to it", "Readers match the columns by position"],
          answer: 2,
          feedback: { 1: "There is nothing to do in the background: the files stay as they are.", 3: "Then removing one column would shift all the others, as in the CSV file." },
          hint: "The files refer to something about the column that stays the same when its name changes.",
        },
        explanation: "The data files refer to column ids. A rename only changes the table's metadata, the small files that describe the table. The storage does not suffer, but the twelve reports that ask for the old name still do.",
      },
      {
        kind: "recap",
        points: [
          "Compatible: new optional columns, wider types. Breaking: removed, renamed, a type that no longer fits, a new meaning.",
          "Read by name, never by position, and stop when an agreed column is missing.",
          "A **data contract** writes down shape, meaning, freshness and owner, and a program checks it.",
          "Rename by adding the new column, moving the readers, then removing the old one.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 9. How pipelines fail ───────────────────────────────
  {
    id: "fnd-de-pipelines-9-failures",
    title: "How pipelines fail",
    summary: "Loud, silent and partial failures, finding the first wrong table, and cleaning up everything that was built on it.",
    minutes: 15,
    xp: 95,
    level: "Professional",
    steps: [
      {
        kind: "explain",
        title: "The oven and the thermometer",
        body:
          "An oven that will not switch on is annoying, and you notice at once. An oven whose thermometer reads 20 degrees too high spoils cakes for weeks.\n\nPipelines fail in the same two ways, and one in between:\n\n- **Loud**: a job crashes. Somebody gets a message. The data is old, not wrong.\n- **Silent**: every job says \"success\", and the numbers are wrong. An empty file, a unit that changed, a join that doubled the rows. Usually a person finds it, days later.\n- **Partial**: a job dies in the middle and leaves half its rows behind, and the next job builds on them.\n\nMuch of the work in earlier lessons turns the bad kinds into the good kind. Checks make silent failures loud. Idempotent loads make partial ones harmless. What is left is a loud failure you can repeat, and that is the easiest one to live with.",
      },
      {
        kind: "question",
        title: "Find the first wrong table",
        body: "Radio stations report the songs they play, and musicians are paid per play. This month the royalties are far too high. Every job was green.",
        widget: {
          type: "iv-trace",
          props: {
            title: "Upstream to find it, downstream to fix it",
            frames: [
              { graph: { ...RADIO, badges: { royal: "wrong" } }, note: "Each arrow means \"is built from\". Somebody checked the royalties by hand: too high." },
              {
                graph: { badges: { royal: "wrong", songs: "wrong", clean: "wrong", plays: "right" } },
                note: "Walk back against the arrows and compare each table with its source. `Plays` agrees with the stations' own lists.",
                pick: { prompt: "In which table did the mistake **start**? Tap it.", answer: "clean" },
              },
              { graph: { roles: { compare: ["clean"], sorted: ["plays"] }, badges: { clean: "bug here" } }, note: "Its input is right and it is wrong, so the bug is in the step that builds it. A new join counted some plays twice." },
              { graph: { roles: { removed: ["clean", "songs", "royal", "bystation", "board"], sorted: ["plays", "stations"] }, activeEdges: [["clean", "songs"], ["songs", "royal"], ["clean", "bystation"], ["bystation", "board"]] }, note: "Now walk **forward**. The dashboard is wrong as well. Nobody had complained about it." },
              { graph: { roles: { swap: ["clean", "songs", "royal", "bystation", "board"], sorted: ["plays", "stations"] } }, note: "Fix the step, then build all five again in arrow order. `Plays` and `Stations` can stay." },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Find where the mistake started.", hint: "You are looking for a wrong table whose input is right." },
        explanation: "Go **upstream** until you find a wrong table with right inputs: that is the cause. Then go **downstream** from it to find everything it touched. Fixing only the table somebody complained about leaves the others wrong.",
      },
      {
        kind: "question",
        title: "Retry, or wake someone?",
        body: "A scheduler can try a failed job again. For which failures does a second try, a few minutes later, have a fair chance? Pick all that apply.",
        question: {
          type: "choice",
          options: ["The database was restarting", "Column `kg` does not exist", "The network timed out", "A date in line 812 is `31/02`"],
          answer: [0, 2],
          hint: "Which of these can be different in five minutes, although nobody touched anything?",
        },
        explanation: "Restarts and timeouts pass. A missing column and an impossible date will be the same in five minutes. Retrying them only delays the message to a person. The retry lesson in the systems part has the details; for pipelines, add one rule: only retry loads that are idempotent.",
      },
      {
        kind: "question",
        title: "Two runs at once",
        body: "An hourly job usually takes 20 minutes. Today the source is slow and the 09:00 run is still going at 10:00. The scheduler starts the 10:00 run, and both now write the same partition. What is the most dependable protection?",
        question: {
          type: "choice",
          options: ["Give the job a bigger machine", "Allow only one active run of this job", "Start the job every two hours", "Retry whichever run fails"],
          answer: 1,
          feedback: { 0: "It helps until the next slow day.", 2: "Then a run of more than two hours has the same problem.", 3: "Neither may fail. They can both succeed and leave a mixture." },
          hint: "What has to be true at every moment, however slow the source is?",
        },
        explanation: "One run at a time means the 10:00 run waits its turn. Schedulers have a setting for it. Add a **timeout** too, so that a run that hangs forever does not block all the ones after it.",
      },
      {
        kind: "question",
        title: "How many days to repair?",
        body: "A bug went live before the nightly run of **3 June**. It was fixed on 9 June, before that night's run. Every nightly run loads the partition of its own date. How many partitions have to be loaded again?",
        question: { type: "number", answer: 6, hint: "List the nights that ran with the bug, first and last included." },
        explanation: "The nights of 3, 4, 5, 6, 7 and 8 June: six partitions. The run of 9 June already uses the fixed code. Then do the same for every table built from them.",
      },
      {
        kind: "question",
        title: "The next hour",
        body: "It is 08:10, and you have just learned that the royalties table is wrong. Put your next steps in order.",
        question: {
          type: "order",
          items: ["Tell the people who use it, and pause the payment job", "Find the first wrong table and the days it affects", "Fix the code, and test it on one day", "Backfill the affected days, then everything downstream", "Add a check that would have caught it"],
          hint: "What does more harm in the next ten minutes: the bug, or people acting on its numbers?",
        },
        explanation: "Limit the damage first. A message such as \"do not use this table until noon\" takes one minute. The last step is the one that gets skipped, and it is the one that stops the same bug from returning.",
      },
      {
        kind: "code",
        title: "Bad rows aside, up to a point",
        body:
          "One bad line should not stop a million good ones. But when half the lines are bad, the *file* is the problem, and loading the other half would be a silent failure.\n\nWrite `load_lines(lines, parse, max_bad)`. `parse(line)` returns a row, or raises `ValueError` for a bad line.\n\n- Return `(good, bad)`: the parsed rows, and a list of `(line, reason)` pairs, where the reason is the error's text.\n- If **more than** the share `max_bad` of the lines are bad (0.1 is 10%), raise `TooManyBad`.\n- No lines at all is suspicious too: raise `TooManyBad`.",
        language: "python",
        starter:
          'class TooManyBad(Exception):\n    pass\n\ndef load_lines(lines, parse, max_bad):\n    good = [parse(line) for line in lines]\n    return good, []\n\ndef seconds(line):\n    if not line.isdigit():\n        raise ValueError(f"not a number: {line}")\n    return int(line)\n\nprint(load_lines(["180", "201"], seconds, 0.5))\n',
        solution:
          'class TooManyBad(Exception):\n    pass\n\ndef load_lines(lines, parse, max_bad):\n    if not lines:\n        raise TooManyBad("the file is empty")\n    good, bad = [], []\n    for line in lines:\n        try:\n            good.append(parse(line))\n        except ValueError as error:\n            bad.append((line, str(error)))\n    if len(bad) / len(lines) > max_bad:\n        raise TooManyBad(f"{len(bad)} of {len(lines)} lines are bad")\n    return good, bad\n\ndef seconds(line):\n    if not line.isdigit():\n        raise ValueError(f"not a number: {line}")\n    return int(line)\n\nprint(load_lines(["180", "201"], seconds, 0.5))\n',
        tests: [
          { id: "aside", description: "a bad line is set aside with its reason", assertionCode: `def p(x):\n    if x == "??":\n        raise ValueError("no length")\n    return int(x)\ntry:\n    got = load_lines(["180", "??", "201", "95"], p, 0.5)\nexcept ValueError:\n    raise AssertionError("one bad line stopped the whole load. Catch the ValueError")\nassert got == ([180, 201, 95], [("??", "no length")]), f"got {got!r}"` },
          { id: "limit", description: "exactly at the limit is still allowed", assertionCode: `def p(x):\n    if x == "??":\n        raise ValueError("no length")\n    return int(x)\ntry:\n    good, bad = load_lines(["1", "??", "3", "4"], p, 0.25)\nexcept ValueError:\n    raise AssertionError("one bad line stopped the whole load. Catch the ValueError")\nexcept TooManyBad:\n    raise AssertionError("1 of 4 is exactly 25%, which is not more than 0.25")\nassert good == [1, 3, 4] and len(bad) == 1, f"got {good!r} and {bad!r}"` },
          { id: "too-many", description: "too many bad lines stop the load", assertionCode: `def p(x):\n    if x == "??":\n        raise ValueError("no length")\n    return int(x)\ntry:\n    got = load_lines(["??", "??", "3"], p, 0.5)\nexcept TooManyBad:\n    got = "stopped"\nexcept ValueError:\n    got = "crashed on the first bad line"\nassert got == "stopped", f"2 of 3 lines are bad, which is more than half; got {got!r}"` },
          { id: "empty", description: "an empty file does not count as success", assertionCode: `try:\n    got = load_lines([], int, 0.5)\nexcept TooManyBad:\n    got = "stopped"\nexcept ZeroDivisionError:\n    got = "a division by zero: check for an empty file first"\nassert got == "stopped", f"no lines should raise TooManyBad; got {got!r}"` },
        ],
        hints: ["Put `try: … except ValueError as error:` **inside** the loop, around one line. `str(error)` is its text.", "Deal with the empty list first. Then dividing by `len(lines)` is safe."],
      },
      {
        kind: "recap",
        points: [
          "Silent failures cost more than loud ones. Good checks turn silent into loud.",
          "Go upstream to the first wrong table with right inputs, then downstream to everything built from it.",
          "Retry what may pass on its own. Send people the rest.",
          "One active run per job, with a timeout.",
          "Warn the users first, then find, fix, backfill, and add the missing check.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 10. Running a pipeline ───────────────────────────────
  {
    id: "fnd-de-pipelines-10-running",
    title: "Running a pipeline: freshness, lineage and cost",
    summary: "What to measure once a pipeline is live, how to know who depends on a table, and where the money goes.",
    minutes: 14,
    xp: 95,
    level: "Professional",
    steps: [
      {
        kind: "explain",
        title: "Green is not the goal",
        body:
          "A train company does not ask whether the engine ran. It asks whether the passengers arrived on time.\n\nA pipeline that has been built has to be **run**, often for years. \"All jobs are green\" says that the engine is fine. Its users ask three other questions:\n\n- **Is it fresh?** **Freshness** is how old the newest data in a table is, right now.\n- **What does it touch?** **Lineage** is the map of which table is built from which, from the source to the last report.\n- **What does it cost?** Mostly the amount of data read and the time machines are running.\n\nMake the first one a promise: \"stock is never more than 1 hour old while we are open\". A promise with a number is a **service level objective**, or **SLO**. You can measure it, and you can also decide that something is good enough.",
      },
      {
        kind: "question",
        title: "Nine o'clock at the food bank",
        body: "A food bank plans its vans every morning. It is 09:00, and all three jobs finished without an error.",
        widget: {
          type: "iv-trace",
          props: {
            title: "Fresh, or just green?",
            frames: [
              {
                tables: { tables: [{ id: "t", title: "tables at 09:00", columns: ["name", "last run", "newest row", "limit"], rows: [{ id: "f1", cells: ["donations", "02:10", "01:50", "24 h"] }, { id: "f2", cells: ["stock", "08:55", "08:30", "1 h"] }, { id: "f3", cells: ["requests", "08:55", "05:00", "2 h"] }] }] },
                note: "`last run` is when the job succeeded. `newest row` is the newest data in the table.",
                pick: { prompt: "Which table breaks its promise? Tap it.", answer: "f3" },
              },
              { tables: { cells: [{ row: "f3", col: "newest row", role: "removed" }, { row: "f3", col: "last run", role: "sorted" }], badges: { f3: "4 h old" } }, note: "The job ran five minutes ago and found nothing new. The source stopped sending at 05:00." },
              { tables: { cells: [{ row: "f1", col: "newest row", role: "sorted" }, { row: "f2", col: "newest row", role: "sorted" }], badges: { f1: "7 h old", f2: "0.5 h old", f3: "4 h old" } }, note: "Donations are older, at 7 hours, and still fine. Age means nothing without the limit next to it." },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Find the table that is too old.", hint: "Work out 09:00 minus the newest row, then compare it with the limit." },
        explanation: "Measure freshness from the **data**, not from the job. A job that successfully copies nothing is green every time. In dbt you can declare such limits on a source with `warn_after` and `error_after`.",
      },
      {
        kind: "code",
        title: "A freshness report",
        body:
          "Table `feeds` has one row per table: its newest data and the promise.\n\n" +
          txt(`
feeds
 name      | newest           | max_hours
-----------+------------------+----------
 donations | 2026-06-08 23:00 | 24
 stock     | 2026-06-09 08:30 | 1
 requests  | 2026-06-09 05:00 | 2
 volunteers| 2026-06-07 09:00 | 24
 recipes   | NULL             | 24
`) +
          "\nIt is **2026-06-09 09:00**. Return `name` and `hours_old` (rounded to 1 decimal) for every table that is older than its `max_hours`. A table that has **never** been loaded (`newest` is NULL) belongs in the report too, with NULL as its age. Any order is fine.\n\nIn SQLite, `julianday('2026-06-09 09:00')` turns a time into a number of days, so the difference of two of them times 24 is in hours.",
        language: "sql",
        setup: `CREATE TABLE feeds (name TEXT, newest TEXT, max_hours INTEGER);
INSERT INTO feeds VALUES ('donations', '2026-06-08 23:00', 24), ('stock', '2026-06-09 08:30', 1), ('requests', '2026-06-09 05:00', 2), ('volunteers', '2026-06-07 09:00', 24), ('recipes', NULL, 24);`,
        starter: `SELECT name, max_hours AS hours_old
FROM feeds;
`,
        solution: `WITH ages AS (
  SELECT name, max_hours,
    ROUND((julianday('2026-06-09 09:00') - julianday(newest)) * 24, 1) AS hours_old
  FROM feeds
)
SELECT name, hours_old
FROM ages
WHERE hours_old > max_hours OR hours_old IS NULL;
`,
        tests: [
          { id: "late", description: "only the late tables are listed", assertionCode: `assertEqual(rows.map((r) => r.name).filter((n) => n !== "recipes").sort(), ["requests", "volunteers"], "requests and volunteers are past their limit. donations (10 h of 24) and stock (0.5 h of 1) are fine");` },
          { id: "hours", description: "ages are in hours", assertionCode: `const age = (n) => rows.filter((r) => r.name === n).map((r) => r.hours_old);\nassertEqual([age("requests"), age("volunteers")], [[4], [48]], "requests is 4 hours old and volunteers 48");` },
          { id: "never", description: "a table that was never loaded is listed, without an age", assertionCode: `assertEqual(rows.filter((r) => r.name === "recipes").map((r) => r.hours_old), [null], "recipes was never loaded. NULL > 24 is not true, so ask for it with IS NULL");` },
        ],
        hints: ["Compute the age in a CTE, then filter on it outside.", "`WHERE hours_old > max_hours OR hours_old IS NULL`"],
      },
      {
        kind: "question",
        title: "Before you change a table",
        body: "The food bank wants to replace the system behind **Deliveries**. Lineage answers the first question: who will notice?",
        widget: {
          type: "iv-trace",
          props: {
            title: "Lineage of the food bank",
            frames: [
              { graph: { ...FOOD, active: ["del"] }, note: "Arrows point from a table to what is built from it. Deliveries will change.", pick: { prompt: "At the bottom are two things people use. Which one will **not** notice? Tap it.", answer: "letters" } },
              { graph: { active: ["del"], roles: { compare: ["stock", "plan", "app"], sorted: ["letters"] }, activeEdges: [["del", "stock"], ["stock", "plan"], ["plan", "app"]] }, note: "Deliveries feeds Stock, then the van plan, then the driver app. Talk to the drivers before you start." },
              { graph: { active: ["app"], roles: { compare: ["plan", "stock", "need", "don", "del"] }, activeEdges: [["plan", "app"], ["stock", "plan"], ["need", "plan"], ["don", "stock"], ["del", "stock"]] }, note: "Read backwards, the same map helps with a complaint: a wrong address in the app can come from five tables." },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Follow the arrows from Deliveries.", hint: "Start at Deliveries and only go in the direction of the arrows." },
        explanation: "Forwards, lineage shows who is affected by a change. Backwards, it shows where a wrong number can come from. A drawing goes out of date within weeks, so let tools collect it. dbt knows it from the code, and **OpenLineage** is an open standard for jobs to report what they read and wrote.",
      },
      {
        kind: "question",
        title: "Where the money goes",
        body: "An hourly job builds today's stock report. It reads the whole `movements` table every time: 300 GB. The table has one partition per day, and one day is about 10 GB. How many GB **per day** would you save by reading only today's partition?",
        question: { type: "number", answer: 6960, unit: "GB", hint: "Work out the saving of one run first. Then: how many runs a day?" },
        explanation: "Each run reads 290 GB less, and there are 24 runs a day: 6,960 GB. Many cloud warehouses charge for data read or for running time, so this one filter may save more than a week of tuning. (The sizes are made up. The pattern is not.)",
      },
      {
        kind: "explain",
        title: "Three questions that save money",
        body:
          "Before you tune anything, ask in this order:\n\n1. **Does anyone use it?** A table nobody has read for three months can stop being built. Lineage and query logs tell you.\n2. **Does it have to run this often?** Hourly instead of daily is 24 times the runs. The promise decides, not habit.\n3. **Does it read more than it needs?** Filter on the partition, pick the columns you need, load increments and not everything.\n\nOnly then make the remaining work faster.\n\nAnd write down, for each important table, an **owner**, its promise, and what to do when it breaks. The page with those steps is a **runbook**. At 03:00, the person who reads it will not be the person who built the pipeline.",
      },
      {
        kind: "question",
        title: "Forty messages a night",
        body: "The team's channel gets about 40 warnings every night. Nearly all are harmless. Last week a real one was missed. What helps most?",
        question: {
          type: "choice",
          options: ["Send each warning twice, so it stands out", "Alert only when a promise is broken", "Have someone read all 40 every morning", "Turn the warnings off altogether"],
          answer: 1,
          feedback: { 0: "Eighty messages are easier to ignore than forty.", 2: "They will, for about two weeks.", 3: "Then nobody hears about the real one either." },
          hint: "Which messages should make a person get up?",
        },
        explanation: "An alert should mean that a person has to act now: a freshness promise is broken, or a check stopped the pipeline. The rest belongs in a daily summary. When every alert is real, people read them.",
      },
      {
        kind: "recap",
        points: [
          "Measure **freshness** from the newest data, not from the last successful run.",
          "A promise needs a number: \"never more than 1 hour old\" (an **SLO**).",
          "**Lineage**: forwards for \"who is affected?\", backwards for \"where does this come from?\".",
          "Save money in this order: stop unused work, run less often, read less, then tune.",
          "Every important table has an owner and a runbook, and alerts only when someone must act.",
          "Next: how to shape the tables themselves, so that questions are easy to answer.",
        ],
      },
    ],
  },
];
