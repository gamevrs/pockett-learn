import type { ConceptLesson } from "../../learn/types.ts";

/** Fenced plain-text block (tables the learner cannot see because they live in a hidden setup). */
const txt = (code: string) => "~~~text\n" + code.replace(/^\n+|\s+$/g, "") + "\n~~~";

type Cell = string | number | boolean | null;
const row = (id: string, ...cells: Cell[]) => ({ id, cells });
const table = (id: string, title: string, columns: string[], rows: ReturnType<typeof row>[], sub?: string) => ({ id, title, sub, columns, rows });
/** The outermost query must end with ORDER BY: one inside OVER (...) or a sub-query does not count. */
const needsOrderBy = (by: string) =>
  `let _q = result.sql.replace(/--.*$/gm, "");\nfor (let p = ""; p !== _q; ) { p = _q; _q = _q.replace(/\\([^()]*\\)/g, " "); }\nassert(/\\border\\s+by\\b/i.test(_q), "End the query with ORDER BY ${by}: only that guarantees the row order");`;

type Choice = { type: "choice"; options: string[]; answer: number; feedback?: Record<number, string>; hint?: string };
/** Moves the correct option (written first) to position `pos`, and renumbers the feedback to match. */
function place(q: Choice, pos: number): Choice {
  const options = q.options.slice(1);
  options.splice(pos, 0, q.options[0]);
  const feedback: Record<number, string> = {};
  for (const [k, v] of Object.entries(q.feedback ?? {})) feedback[Number(k) - 1 + (Number(k) - 1 >= pos ? 1 : 0)] = v;
  return { ...q, options, answer: pos, feedback };
}

export const deModelingLessonsB: ConceptLesson[] = [
  // ─────────────────────────────── 6. Slowly changing dimensions ───────────────────────────────
  {
    id: "fnd-de-modeling-6-scd",
    title: "Slowly changing dimensions",
    summary: "What to do when a customer moves: overwrite, add a row with dates, or add a column. And how to ask about the past.",
    minutes: 18,
    xp: 100,
    level: "Intermediate",
    steps: [
      {
        kind: "explain",
        title: "People move, reports must not change",
        body:
          "A gym keeps `dim_member` with each member's home city. Ana moves from Lisbon to Porto. What should the table do? That is the **slowly changing dimension** (SCD) question: descriptions change rarely, but old facts should still be described as they were.\n\n" +
          "- **Type 1: overwrite.** Lisbon becomes Porto. Simple, but last year's report now says Porto. Right when history does not matter or the old value was simply a typo.\n- **Type 2: add a row.** Close the old row by giving it an end date and add a new row that starts that day. History is complete. This is the one you will build most.\n- **Type 3: add a column.** Keep `city` and `prev_city`. Cheap, but it only remembers one change back.\n\n" +
          "A type 2 row has `valid_from` and `valid_to`. A common choice, and the one used here, is that a row is valid from `valid_from` **up to but not including** `valid_to`, so one row ends exactly when the next begins. `valid_to` is NULL on the current row.\n\n" +
          "To ask about the past you do an **as-of lookup**: the row where `valid_from <= day` and (`valid_to` is NULL or `day < valid_to`). Tools help: dbt's snapshots build a type 2 table and add `dbt_valid_from` and `dbt_valid_to` columns, with `dbt_valid_to` NULL for current rows by default.",
      },
      {
        kind: "question",
        title: "Close one row, open another",
        body: "Step through a move in a type 2 table.",
        widget: {
          type: "iv-trace",
          props: {
            lang: "sql",
            title: "Bo moves from Oslo to Rome on day 20",
            frames: [
              {
                tables: {
                  tables: [table("dim", "dim_member", ["key", "member", "city", "from", "to"], [row("k1", 1, "ana", "Lisbon", 1, null), row("k2", 2, "bo", "Oslo", 3, null)], "type 2")],
                },
                note: "One current row per member: `to` is NULL while a row is current.",
                pick: { prompt: "Bo moves to Rome on day 20. Which existing row has to be **closed**? Tap it.", answer: "k2" },
              },
              {
                tables: {
                  rows: { dim: [row("k1", 1, "ana", "Lisbon", 1, null), row("k2", 2, "bo", "Oslo", 3, 20), row("k3", 3, "bo", "Rome", 20, null)] },
                  done: ["k2"],
                  roles: { swap: ["k3"] },
                  cells: [{ row: "k2", col: "to", role: "swap" }],
                  badges: { k3: "new" },
                },
                note: "Oslo's row gets `to` = 20 and Rome's row starts on day 20. Nothing is lost, and the rows touch without a gap or overlap.",
              },
              {
                tables: { roles: { found: ["k2"] } },
                note: "Day 12 as-of: 3 <= 12 and 12 < 20, so bo lived in Oslo. Day 20 belongs to the Rome row, because `to` is not included.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer the pick.", hint: "Closed means it is no longer the current row. Which of bo's rows is current?" },
        explanation: "Only a current row can be closed, and bo's current row is the Oslo one. Ana did not move, so her row stays open.",
      },
      {
        kind: "question",
        title: "Predict, then try the three types",
        body: "Ana lives in Lisbon from day 1, moves to Porto on day 9 and to Oslo on day 20. A report asks where she lived on **day 5**. Which tables answer **Lisbon**?",
        widget: {
          type: "viz-lab",
          props: { sim: "scd2", input: "ana:Lisbon@1, bo:Oslo@3, ana:Porto@9, ana:Oslo@20", allow: ["apply", "as-of"], task: "Press **As of a day**, choose ana, set the day to 5 and compare the three tables." },
          after: true,
        },
        question: place(
          {
            type: "choice",
            options: ["Only type 2", "Type 2 and type 3", "All three", "Only type 1"],
            answer: 0,
            feedback: {
              1: "Type 3 keeps one previous city, Porto, because the last move was to Oslo. Lisbon is two moves back.",
              2: "Type 1 holds only the newest city, Oslo.",
              3: "Type 1 holds only the newest city, Oslo, so it is wrong here.",
            },
            hint: "Type 1 keeps the newest city. Type 3 keeps the newest and the one before.",
          },
          2,
        ),
        explanation: "Type 1 says Oslo and type 3 says Porto (its `prev`), because only type 2 kept Lisbon. With just one move, type 3 would have answered correctly: its memory is one step deep.",
      },
      {
        kind: "question",
        title: "On the boundary",
        body: "A row for bo says Oslo with `valid_from` 3 and `valid_to` 20. The next row says Rome from 20. Which row answers for **day 20**?",
        question: place(
          {
            type: "choice",
            options: ["Rome: `valid_to` is not included", "Oslo: 20 is within 3 to 20", "Both of them", "Neither: day 20 is a gap"],
            answer: 0,
            feedback: { 1: "With `from <= day < to` the end day belongs to the next row.", 2: "That is the double count `BETWEEN from AND to` gives: both rows match. Half-open ranges prevent it.", 3: "The next row starts on 20, so there is no gap." },
            hint: "The row is valid up to but not including its end.",
          },
          1,
        ),
        explanation: "`from <= day < to` is half-open, so every day belongs to exactly one row. `BETWEEN from AND to` includes both ends and matches two rows on the boundary.",
      },
      {
        kind: "question",
        title: "The as-of condition",
        body: "Fill in the condition that finds the row valid on day 12.",
        question: {
          type: "blanks",
          language: "sql",
          code: "SELECT city FROM dim_member\nWHERE member = 'bo'\n  AND valid_from {{0}} 12\n  AND (valid_to IS NULL OR 12 {{1}} valid_to);",
          answers: [["<="], ["<"]],
          options: ["<=", "<", ">", ">="],
          hint: "It started on or before day 12, and it ends after day 12.",
        },
        explanation: "The row must have started (`valid_from <= 12`) and not yet ended (`12 < valid_to`), or still be open (`valid_to IS NULL`).",
      },
      {
        kind: "code",
        title: "Build the history from a change log",
        body:
          "A source system only tells you what changed and when:\n\n" +
          txt(`
changes: member | city   | day
         ana    | Lisbon | 1
         bo     | Oslo   | 3
         ana    | Porto  | 9
         cy     | Rome   | 12
         ana    | Oslo   | 20
         cy     | Bonn   | 25
`) +
          "\nReturn the type 2 rows: `member`, `city`, `valid_from` (the change's day) and `valid_to` (the day of that member's **next** change, NULL for the latest). Order by `member`, `valid_from`.",
        language: "sql",
        setup: `CREATE TABLE changes (member TEXT, city TEXT, day INTEGER);
INSERT INTO changes VALUES ('ana', 'Oslo', 20), ('bo', 'Oslo', 3), ('ana', 'Lisbon', 1), ('cy', 'Rome', 12), ('ana', 'Porto', 9), ('cy', 'Bonn', 25);`,
        starter: "SELECT member, city, day\nFROM changes;\n",
        solution: `SELECT member, city, day AS valid_from,
  LEAD(day) OVER (PARTITION BY member ORDER BY day) AS valid_to
FROM changes
ORDER BY member, valid_from;
`,
        tests: [
          { id: "t1", description: "one row per change, in order", assertionCode: `assertEqual(rows.map((r) => [r.member, r.valid_from]), [["ana", 1], ["ana", 9], ["ana", 20], ["bo", 3], ["cy", 12], ["cy", 25]], "Six rows, ordered by member then valid_from");` + needsOrderBy("member, valid_from") },
          { id: "t2", description: "each row ends when the next one for the same member starts", assertionCode: `assertEqual(rows.map((r) => r.valid_to), [9, 20, null, null, 25, null], "valid_to is the same member's next day: ana 9 and 20, bo NULL, cy 25. If cy got a value from ana's rows, partition by member");` },
        ],
        hints: ["`LEAD(day)` reads the next row's `day` in the window's order.", "Use `PARTITION BY member` so each member's last row gets NULL, not the next member's first day."],
      },
      {
        kind: "code",
        title: "Which city at the time of the order?",
        body:
          "Now the history table exists, and `orders` should be described with the city the member had **when they ordered**:\n\n" +
          txt(`
dim_member: member | city   | valid_from | valid_to
            ana    | Lisbon | 1          | 9
            ana    | Porto  | 9          | 20
            ana    | Oslo   | 20         | NULL
            bo     | Oslo   | 3          | NULL
            cy     | Rome   | 12         | NULL
`) + "\n" +
          txt(`
orders: id | member | day
        1  | ana    | 5
        2  | ana    | 9
        3  | ana    | 25
        4  | bo     | 10
        5  | cy     | 12
`) +
          "\nReturn `id` and `city`: the city valid on the order's day (rows are valid from `valid_from` up to but not including `valid_to`). One row per order, ordered by `id`.",
        language: "sql",
        setup: `CREATE TABLE dim_member (member TEXT, city TEXT, valid_from INTEGER, valid_to INTEGER);
CREATE TABLE orders (id INTEGER PRIMARY KEY, member TEXT, day INTEGER);
INSERT INTO dim_member VALUES ('ana', 'Lisbon', 1, 9), ('ana', 'Porto', 9, 20), ('ana', 'Oslo', 20, NULL), ('bo', 'Oslo', 3, NULL), ('cy', 'Rome', 12, NULL);
INSERT INTO orders VALUES (1, 'ana', 5), (2, 'ana', 9), (3, 'ana', 25), (4, 'bo', 10), (5, 'cy', 12);`,
        starter: "SELECT o.id, d.city\nFROM orders o\nJOIN dim_member d ON d.member = o.member\nORDER BY o.id;\n",
        solution: `SELECT o.id, d.city
FROM orders o
JOIN dim_member d
  ON d.member = o.member
 AND d.valid_from <= o.day
 AND (d.valid_to IS NULL OR o.day < d.valid_to)
ORDER BY o.id;
`,
        tests: [
          { id: "t1", description: "one row per order", assertionCode: `assertEqual(rows.length, 5, "Expected 5 rows, one per order. Joining on member alone matches every version, and BETWEEN matches two rows on the day a row changes: " + rows.length + " rows came back");` },
          { id: "t2", description: "the city at the time", assertionCode: `assertEqual(rows.map((r) => r.city), ["Lisbon", "Porto", "Oslo", "Oslo", "Rome"], "Order 2 is on day 9, when Porto began, so Porto. Order 5 is on day 12, the day cy's Rome row begins");` + needsOrderBy("o.id") },
        ],
        hints: ["Join on the member and add the date conditions in the same `ON`.", "Half-open: `valid_from <= day` and (`valid_to IS NULL` or `day < valid_to`)."],
      },
      {
        kind: "recap",
        points: [
          "**Type 1** overwrites (no history). **Type 2** closes the old row and adds a new one with dates (full history). **Type 3** adds a `prev` column (one step of history).",
          "Use half-open ranges, `valid_from <= day < valid_to`, with NULL `valid_to` on the current row, so every day matches exactly one row.",
          "An **as-of join** puts the date conditions in the `ON`. Without them, a join to a type 2 table multiplies rows.",
          "`LEAD` over each member's changes turns a change log into type 2 rows. dbt snapshots build such a table for you by comparing the source at each run, so they miss a value that came and went between two runs.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 7. Event data and sessions ───────────────────────────────
  {
    id: "fnd-de-modeling-7-sessions",
    title: "Event data and sessions",
    summary: "Turn a stream of page views into visits with a gap rule, in SQL.",
    minutes: 18,
    xp: 100,
    level: "Intermediate",
    steps: [
      {
        kind: "explain",
        title: "Clicks are facts, visits are made up",
        body:
          "A recipe site logs every page view as an **event**: who (`visitor`), what happened, and when (`ts`). Events are append-only facts at the grain \"one row per thing that happened\", and you never edit them.\n\n" +
          "But people ask about **visits**: \"how long did people stay?\", \"how many pages per visit?\". The log has no visit id, because a browser cannot know when you leave. So you define one: a **session** is a run of one visitor's events where each follows the last within a **gap** (for example 30 minutes; the right number depends on the product). More than the gap of silence starts a new session.\n\n" +
          "In SQL this takes three steps, all window functions:\n\n" +
          "1. `LAG(ts)` finds each event's previous event for the same visitor.\n2. Flag it with 1 if there is no previous event or the gap is **more than** the limit, else 0.\n3. A running `SUM` of the flags numbers the sessions 1, 2, 3 within each visitor.\n\n" +
          "Use **event time** (when it happened on the device), not the time it reached your system, or a late batch will cut sessions in the wrong places.",
      },
      {
        kind: "question",
        title: "Three columns to a session id",
        body: "Follow one visitor's views through the three steps with a gap limit of 15 minutes.",
        widget: {
          type: "iv-trace",
          props: {
            lang: "sql",
            title: "LAG, flag, running sum",
            frames: [
              {
                code: ["WITH g AS (SELECT minute,", "  minute - LAG(minute) OVER w AS gap", "  FROM views WINDOW w AS (ORDER BY minute)),", "f AS (SELECT *, gap IS NULL OR gap > 15", "  AS new FROM g)", "SELECT *, SUM(new) OVER (ORDER BY minute)", "  AS session FROM f;"],
                line: 1,
                tables: { tables: [table("v", "views of ana", ["minute", "gap", "new", "session"], [row("e1", 0, null, null, null), row("e2", 5, null, null, null), row("e3", 12, null, null, null), row("e4", 50, null, null, null), row("e5", 58, null, null, null)])] },
                note: "Five page views, as minutes since 09:00, already in time order.",
              },
              {
                line: 2,
                tables: { rows: { v: [row("e1", 0, null, null, null), row("e2", 5, 5, null, null), row("e3", 12, 7, null, null), row("e4", 50, 38, null, null), row("e5", 58, 8, null, null)] } },
                note: "`gap` is the minutes since the previous view. The first view has none, so NULL.",
                pick: { prompt: "A new session starts when the gap is more than 15. Which view starts one (besides the first)? Tap it.", answer: "e4" },
              },
              {
                line: 4,
                tables: { rows: { v: [row("e1", 0, null, 1, null), row("e2", 5, 5, 0, null), row("e3", 12, 7, 0, null), row("e4", 50, 38, 1, null), row("e5", 58, 8, 0, null)] }, roles: { swap: ["e1", "e4"] } },
                note: "The flag is 1 on the first view and on the view after the 38-minute silence, 0 otherwise.",
              },
              {
                line: 6,
                tables: { rows: { v: [row("e1", 0, null, 1, 1), row("e2", 5, 5, 0, 1), row("e3", 12, 7, 0, 1), row("e4", 50, 38, 1, 2), row("e5", 58, 8, 0, 2)] }, roles: { found: ["e1", "e2", "e3"], compare: ["e4", "e5"] } },
                note: "A running total of the flags is the session number: 1, 1, 1, 2, 2. Three views in the first visit, two in the second.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer the pick.", hint: "Look for the gap that is larger than 15." },
        explanation: "Only view 4 follows a gap longer than 15 minutes (38). The others are 5, 7 and 8 minutes after the view before them.",
      },
      {
        kind: "question",
        title: "Predict, then run it",
        body: "Visitor ana viewed at minutes 0, 30, 60 and 91. Visitor bo viewed at 5 and 35. A new session starts after **more than 30** minutes of quiet. How many sessions in total?",
        widget: {
          type: "viz-lab",
          props: { sim: "sessionize", input: "ana@0, ana@30, ana@60, ana@91, bo@5, bo@35", allow: ["sessionize"], task: "Set the gap to 30 and press **Sessionize**." },
          after: true,
        },
        question: { type: "number", answer: 3, hint: "A gap of exactly 30 does not start a new session. Write down each visitor's gaps, then count one session per visitor plus one per gap that is too long." },
        explanation: "ana's gaps are 30, 30 and 31, so only the last one splits: 2 sessions. bo's single gap is exactly 30, which stays together: 1 session. Total 3. The boundary rule (more than, not at least) matters.",
      },
      {
        kind: "question",
        title: "A longer or shorter gap",
        body: "You change the gap from 30 minutes to 5 minutes on the same data. What happens to the number of sessions?",
        question: place(
          {
            type: "choice",
            options: ["It can only stay the same or go up", "It can only stay the same or go down", "It stays exactly the same", "It goes down, because sessions get shorter"],
            answer: 0,
            feedback: { 1: "A shorter gap splits more, never merges.", 2: "Any gap between 5 and 30 minutes now splits, so it usually changes.", 3: "Shorter sessions means more of them." },
            hint: "Every gap that was split at 30 is also split at 5.",
          },
          1,
        ),
        explanation: "A gap bigger than 30 is also bigger than 5, so every old split remains, and some new ones appear. Choose the gap from how your visitors behave, not by guessing.",
      },
      {
        kind: "question",
        title: "Which time?",
        body: "A phone was offline on a train. It uploads its views an hour later, each stamped with when it really happened. Which time should the sessions use?",
        question: place(
          {
            type: "choice",
            options: ["Event time, rebuilding sessions for late events", "Upload time, because it is in order", "Either: sessions do not depend on time", "The time the nightly job ran"],
            answer: 0,
            feedback: { 1: "Upload time puts the whole offline trip into one instant and merges separate visits.", 2: "A gap rule is entirely about time.", 3: "That is the same everywhere in a batch, so every gap would be 0." },
            hint: "Which time describes what the visitor actually did?",
          },
          3,
        ),
        explanation: "Sessions describe behaviour, so use event time. Late events mean a session may change after you computed it, so rebuild the visitor's recent sessions when late data lands.",
      },
      {
        kind: "question",
        title: "The new-session flag",
        body: "Complete the flag for a 30-minute gap.",
        question: {
          type: "blanks",
          language: "sql",
          code: "CASE WHEN prev IS {{0}}\n       OR ts - prev {{1}} 30\n     THEN 1 ELSE 0 END",
          answers: [["NULL"], [">"]],
          options: ["NULL", ">", ">=", "0"],
          hint: "The first event has no previous one. A gap of exactly 30 stays in the session.",
        },
        explanation: "`prev IS NULL` marks the visitor's first event, and `ts - prev > 30` marks the end of a long silence. `>=` would split on exactly 30.",
      },
      {
        kind: "code",
        title: "Sessions in SQL",
        body:
          "Page views, with `ts` as minutes since midnight:\n\n" +
          txt(`
views: visitor | ts
       ana     | 0
       ana     | 10
       ana     | 40
       ana     | 75
       ana     | 80
       bo      | 5
       bo      | 100
       bo      | 130
       cy      | 7
`) +
          "\nA new session starts when a visitor's silence is **more than 30 minutes**. Return one row per session: `visitor`, `session` (1, 2, … within the visitor), `views` (how many), `first_ts` and `last_ts`. Order by `visitor`, `session`. The rows are stored in no particular order.",
        language: "sql",
        setup: `CREATE TABLE views (visitor TEXT, ts INTEGER);
INSERT INTO views VALUES ('bo', 130), ('ana', 40), ('cy', 7), ('ana', 0), ('bo', 5), ('ana', 80), ('ana', 10), ('bo', 100), ('ana', 75);`,
        starter: "SELECT visitor, 1 AS session, COUNT(*) AS views, MIN(ts) AS first_ts, MAX(ts) AS last_ts\nFROM views\nGROUP BY visitor\nORDER BY visitor;\n",
        solution: `WITH flagged AS (
  SELECT visitor, ts,
    CASE WHEN LAG(ts) OVER (PARTITION BY visitor ORDER BY ts) IS NULL
           OR ts - LAG(ts) OVER (PARTITION BY visitor ORDER BY ts) > 30
         THEN 1 ELSE 0 END AS is_new
  FROM views
), numbered AS (
  SELECT visitor, ts,
    SUM(is_new) OVER (PARTITION BY visitor ORDER BY ts) AS session
  FROM flagged
)
SELECT visitor, session, COUNT(*) AS views, MIN(ts) AS first_ts, MAX(ts) AS last_ts
FROM numbered
GROUP BY visitor, session
ORDER BY visitor, session;
`,
        tests: [
          { id: "t1", description: "one row per session", assertionCode: `assertEqual(rows.map((r) => [r.visitor, r.session]), [["ana", 1], ["ana", 2], ["bo", 1], ["bo", 2], ["cy", 1]], "ana has 2 sessions, bo 2, cy 1");` + needsOrderBy("visitor, session") },
          { id: "t2", description: "views per session", assertionCode: `assertEqual(rows.map((r) => r.views), [3, 2, 1, 2, 1], "Session sizes: ana 3 and 2, bo 1 and 2, cy 1");` },
          { id: "t3", description: "a gap of exactly 30 stays together", assertionCode: `const a1 = rows[0];\nassertEqual([a1.first_ts, a1.last_ts], [0, 40], "ana's views at 10 and 40 are exactly 30 apart: same session. Split only when the gap is MORE than 30");\nconst b2 = rows[3];\nassertEqual([b2.first_ts, b2.last_ts], [100, 130], "bo's views at 100 and 130 are exactly 30 apart");` },
        ],
        hints: ["Three steps: flag the first view and each view after a long gap, number the sessions with a running `SUM` of the flags, then group.", "Use `LAG(ts) OVER (PARTITION BY visitor ORDER BY ts)` and compare with `> 30`, not `>= 30`."],
      },
      {
        kind: "recap",
        points: [
          "Events are append-only facts. Visits are not in the data, so you **derive** them with a rule.",
          "**Sessionizing**: `LAG` finds the previous event, a flag marks a first event or a gap above the limit, and a running `SUM` of flags is the session number.",
          "State the boundary (more than the gap, not at least) and keep to it. The gap itself is a product decision.",
          "Use event time, and expect late events to change recent sessions.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 8. Nested data ───────────────────────────────
  {
    id: "fnd-de-modeling-8-nested",
    title: "Nested data: arrays and structs",
    summary: "Keep a one-to-many inside one row, and learn what unnesting does to the grain.",
    minutes: 16,
    xp: 95,
    level: "Advanced",
    steps: [
      {
        kind: "explain",
        title: "A row that holds a list",
        body:
          "A web shop's order arrives as JSON: an id, a customer and a **list of items**, each item having a `sku` and a `qty`. You can split it into `orders` and `order_items` tables (a join, one row per item), or keep it whole.\n\n" +
          "Many warehouses support **nested data** natively. A column can be an **ARRAY** (a list of values) or a **STRUCT** (a record with named fields), and an array of structs holds the items. BigQuery and Spark have these types, and Parquet stores them. Benefits: one row per order stays the grain, the list travels with its order, no join is needed.\n\n" +
          "The cost shows when you must work **inside** the list. To count items per sku you **unnest** (BigQuery `UNNEST`, Spark `explode`): one output row per element. That changes the grain from \"one row per order\" to \"one row per item\", and order-level columns repeat on each row (see the grain lesson). It also **drops orders whose list is empty**, unless you ask to keep them (BigQuery `LEFT JOIN UNNEST`, Spark `explode_outer` or `LATERAL VIEW OUTER`).\n\n" +
          "This course's SQL runs on SQLite, which has no array type, so the lists here are JSON text and you unnest with `json_each`. The ideas are the same.",
      },
      {
        kind: "question",
        title: "Unnest changes the grain",
        body: "Unnest the item lists, and find the order that goes missing.",
        widget: {
          type: "iv-trace",
          props: {
            lang: "sql",
            title: "One row per order, then one per item",
            frames: [
              {
                tables: { tables: [table("o", "orders", ["order", "items"], [row("o1", 1, "[tea, bun]"), row("o2", 2, "[pie]"), row("o3", 3, "[]")], "3 rows")] },
                note: "Three orders, one row each. Order 3 has an empty list. Each cell holds a list.",
              },
              {
                tables: {
                  tables: [
                    table("o", "orders", ["order", "items"], [row("o1", 1, "[tea, bun]"), row("o2", 2, "[pie]"), row("o3", 3, "[]")], "3 rows"),
                    table("u", "unnested", ["order", "item"], [row("u1", 1, "tea"), row("u2", 1, "bun"), row("u3", 2, "pie")], "plain join"),
                  ],
                },
                note: "Unnesting gives one row per item: 3 rows. The grain is now the item, and order 1 appears twice.",
                pick: { prompt: "One order is **missing** from the unnested result. Tap it in the `orders` table.", answer: "o3" },
              },
              {
                tables: {
                  rows: { u: [row("u1", 1, "tea"), row("u2", 1, "bun"), row("u3", 2, "pie"), row("u4", 3, null)] },
                  roles: { swap: ["u4"] },
                },
                note: "Keeping empty lists (an outer unnest) adds one row with NULL for order 3: 4 rows. Now no order is lost.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer the pick.", hint: "Which order has nothing to unnest?" },
        explanation: "An ordinary unnest produces a row per element, so an empty list produces none and the order vanishes. An outer unnest adds a NULL row for it. Pick the one that fits the question you are asking.",
      },
      {
        kind: "question",
        title: "Count the rows",
        body: "Four orders have 2, 3, 0 and 1 items. You unnest them with an **outer** unnest that keeps empty lists. How many rows result?",
        question: { type: "number", answer: 7, hint: "Orders with no items still produce one row." },
        explanation: "2 + 3 + 1 + 1 = 7: the empty order contributes one NULL row. A plain unnest gives 6, and your order count is off by one if you count rows.",
      },
      {
        kind: "question",
        title: "Reaching into a struct",
        body: "In a column `items` each element is `{\"sku\": \"tea\", \"qty\": 2}`. In SQLite, which expression reads the `qty` of an element `j.value`?",
        question: place(
          {
            type: "choice",
            options: ["`json_extract(j.value, '$.qty')`", "`j.value.qty`", "`json_each(j.value, qty)`", "`j.value[qty]`"],
            answer: 0,
            feedback: { 1: "Dot access is how BigQuery and Spark read struct fields. SQLite needs a JSON function with a path.", 2: "`json_each` produces rows, it does not read one field.", 3: "SQLite has no array or struct indexing on text." },
            hint: "JSON paths start with `$`.",
          },
          3,
        ),
        explanation: "`json_extract(value, '$.qty')` (or `value ->> '$.qty'`) reads a field of a JSON object. In BigQuery or Spark a struct field is read with a dot, like `item.qty`.",
      },
      {
        kind: "question",
        title: "Keep the empty ones",
        body: "Fill in the unnest that keeps an order even when its list is empty.",
        question: {
          type: "blanks",
          language: "sql",
          code: "SELECT o.id, j.value AS tag\nFROM orders o\n{{0}} JOIN json_each(o.tags) j ON 1;",
          answers: [["LEFT"]],
          options: ["LEFT", "INNER", "CROSS", "RIGHT"],
          hint: "Which join keeps the row on the left when the right side has nothing?",
        },
        explanation: "`LEFT JOIN` keeps the order with NULLs when `json_each` returns no rows. A comma or `INNER` join drops it, as `UNNEST` does in BigQuery.",
      },
      {
        kind: "code",
        title: "One row per item, empty orders kept",
        body:
          "Orders with their items as JSON:\n\n" +
          txt(`
orders: id | cust | items
        1  | ana  | [{"sku":"tea","qty":2},{"sku":"bun","qty":1}]
        2  | bo   | [{"sku":"pie","qty":3}]
        3  | cy   | []
`) +
          "\nReturn `id`, `sku` and `qty`: one row per item. Order 3 has no items and must still appear once, with NULL `sku` and `qty`. Order by `id`, then `sku`.",
        language: "sql",
        setup: `CREATE TABLE orders (id INTEGER PRIMARY KEY, cust TEXT, items TEXT);
INSERT INTO orders VALUES (1, 'ana', '[{"sku":"tea","qty":2},{"sku":"bun","qty":1}]'), (2, 'bo', '[{"sku":"pie","qty":3}]'), (3, 'cy', '[]');`,
        starter: "SELECT id, items AS sku, 0 AS qty\nFROM orders\nORDER BY id;\n",
        solution: `SELECT o.id,
  json_extract(j.value, '$.sku') AS sku,
  json_extract(j.value, '$.qty') AS qty
FROM orders o
LEFT JOIN json_each(o.items) j ON 1
ORDER BY o.id, sku;
`,
        tests: [
          { id: "t1", description: "one row per item", assertionCode: `assertEqual(rows.map((r) => r.id), [1, 1, 2, 3], "Expected 4 rows: two for order 1, one each for orders 2 and 3");` + needsOrderBy("id, sku") },
          { id: "t2", description: "sku and qty are read out of each item", assertionCode: `assertEqual(rows.slice(0, 3).map((r) => [r.sku, r.qty]), [["bun", 1], ["tea", 2], ["pie", 3]], "Read sku and qty from each element, e.g. json_extract(j.value, '$.sku')");` },
          { id: "t3", description: "the empty order is kept with NULLs", assertionCode: `const c = rows.find((r) => r.id === 3);\nassert(c !== undefined, "Order 3 has no items, but it must appear once. A plain join with json_each drops it: use LEFT JOIN");\nassertEqual([c.sku, c.qty], [null, null], "Order 3 should have NULL sku and NULL qty");` },
        ],
        hints: ["`json_each(o.items)` gives one row per element, with the element in its `value` column. It also has a column called `id`, so write `o.id` for the order's.", "To keep orders whose list is empty, `LEFT JOIN json_each(o.items) j ON 1`."],
      },
      {
        kind: "recap",
        points: [
          "**Arrays** (lists) and **structs** (records with named fields) keep a one-to-many inside one row. BigQuery, Spark and Parquet support them; SQLite uses JSON text.",
          "Nesting keeps the grain at the parent and avoids a join. Working inside the list means **unnesting**, which makes the grain one row per element.",
          "A plain unnest drops rows with empty or NULL lists. Use the outer form (`LEFT JOIN UNNEST`, `explode_outer`, `LEFT JOIN json_each`) to keep them.",
          "Parent columns repeat on every unnested row: do not sum them (see the next lessons).",
        ],
      },
    ],
  },

  // ─────────────────────────────── 9. Aggregates and one big table ───────────────────────────────
  {
    id: "fnd-de-modeling-9-aggregates",
    title: "Aggregates and one big table",
    summary: "Pre-compute for speed, and know which numbers survive being rolled up.",
    minutes: 16,
    xp: 95,
    level: "Advanced",
    steps: [
      {
        kind: "explain",
        title: "Fast answers, and the numbers that break",
        body:
          "A coffee-van chain's dashboard asks the same question all day: sales per van per day. Scanning every sale each time is slow, so a job builds an **aggregate table** (a rollup) at a coarser grain: one row per van per day with `orders` and `revenue`. The dashboard reads that small table.\n\n" +
          "A second shortcut is the **one big table** (OBT): the fact joined to all its dimensions in advance, so analysts never write a join. It is easy to use and fast to scan in a columnar warehouse, at the price of repeated values and a rebuild whenever a dimension changes.\n\n" +
          "The trap: not every number can be rolled up.\n\n" +
          "- **Additive**: revenue, orders. Add them up over any grouping.\n- **Non-additive**: averages, ratios, percentages. Do not average averages. Store the parts (`SUM` and `COUNT`) and divide at the end.\n- **Distinct counts**: unique visitors per day cannot be summed to a week, because someone visiting on two days counts twice. Keep the detail, or store a **sketch**: a small summary that can be merged across days and estimates the count, such as HyperLogLog.\n\n" +
          "Name an aggregate's grain in its table name (`agg_van_day`), keep the detailed table, and rebuild the aggregate from it.",
      },
      {
        kind: "question",
        title: "Unique visitors do not add up",
        body: "The daily table says 2 visitors on Monday and 2 on Tuesday. Find the problem with adding them.",
        widget: {
          type: "iv-trace",
          props: {
            lang: "sql",
            title: "Unique visitors in a week",
            frames: [
              {
                tables: { tables: [table("raw", "visits", ["visit", "day", "visitor"], [row("v1", 1, "Mon", "ana"), row("v2", 2, "Mon", "bo"), row("v3", 3, "Tue", "ana"), row("v4", 4, "Tue", "cy")])] },
                note: "Four visits over two days, by three different people: ana, bo and cy.",
              },
              {
                tables: {
                  tables: [
                    table("raw", "visits", ["visit", "day", "visitor"], [row("v1", 1, "Mon", "ana"), row("v2", 2, "Mon", "bo"), row("v3", 3, "Tue", "ana"), row("v4", 4, "Tue", "cy")]),
                    table("agg", "agg_daily", ["day", "visitors"], [row("a1", "Mon", 2), row("a2", "Tue", 2)], "unique per day"),
                  ],
                },
                note: "The aggregate counts distinct visitors per day: 2 and 2. Adding them gives 4 unique visitors for the week.",
                pick: { prompt: "Only 3 people visited. Which visit adds someone **who already counted** on an earlier day? Tap it.", answer: "v3" },
              },
              {
                tables: { roles: { removed: ["v3"] } },
                vars: { "sum of daily": 4, "real week": 3 },
                note: "ana is in Monday's 2 and in Tuesday's 2. Summing counted her twice. The daily number has lost who the visitors were, so the week cannot be rebuilt from it.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer the pick.", hint: "Which person appears on both days?" },
        explanation: "Distinct counts are not additive: the same person lands in several buckets. To get weekly uniques you must count distinct visitors over the week's raw rows (or keep a sketch per day that can be merged).",
      },
      {
        kind: "question",
        title: "Average of averages",
        body: "Van A sold 10 coffees at an average price of 3. Van B sold 30 coffees at an average price of 5. What is the true average price per coffee over both vans?",
        question: { type: "number", answer: 4.5, hint: "Work out the total money, then divide by the total number of coffees." },
        explanation: "Money: 10 × 3 + 30 × 5 = 180. Coffees: 40. 180 / 40 = 4.5. The plain average of 3 and 5 is 4, which ignores that van B sold three times as much. Store the sum and the count, not just the average.",
      },
      {
        kind: "question",
        title: "Which rolls up?",
        body: "Which of these daily numbers can safely be **added** to get a weekly number?",
        question: place(
          {
            type: "choice",
            options: ["Revenue in the day", "Average order value", "Unique customers", "Conversion rate"],
            answer: 0,
            feedback: { 1: "An average depends on how many orders each day had.", 2: "A customer who came on two days is counted twice.", 3: "A ratio of two counts needs both counts, not the ratio." },
            hint: "Think about which one, if you only knew the daily value, you could still total.",
          },
          1,
        ),
        explanation: "Only additive measures roll up. For the others keep the parts they are built from: sum and count for an average, the two counts for a rate, the visitor ids (or a sketch) for uniques.",
      },
      {
        kind: "question",
        title: "Weighted average",
        body: "Complete the weekly average price from daily rows that hold `orders` and `avg_order`.",
        question: {
          type: "blanks",
          language: "sql",
          code: "SELECT van, SUM(orders * avg_order) * 1.0 / {{0}}(orders) AS avg_order\nFROM agg_van_day\nGROUP BY van;",
          answers: [["SUM"]],
          options: ["SUM", "AVG", "COUNT", "MAX"],
          hint: "The weights are the number of orders: add them up.",
        },
        explanation: "`SUM(orders * avg_order)` is the total money and `SUM(orders)` the total orders, so the quotient is the true average. `AVG(avg_order)` would count a 2-order day the same as a 200-order day.",
      },
      {
        kind: "code",
        title: "A weekly average that is correct",
        body:
          "The nightly job stored one row per van per day:\n\n" +
          txt(`
agg_van_day: van | day | orders | avg_order
             A   | 1   | 10     | 3.0
             A   | 2   | 30     | 5.0
             B   | 1   | 20     | 4.0
             B   | 2   | 60     | 2.0
             C   | 1   | 5      | 2.0
`) +
          "\nReturn one row per van with `van`, `orders` (all its orders) and `avg_order` (the true average over all its orders). Order by `van`.",
        language: "sql",
        setup: `CREATE TABLE agg_van_day (van TEXT, day INTEGER, orders INTEGER, avg_order REAL);
INSERT INTO agg_van_day VALUES ('A', 1, 10, 3.0), ('A', 2, 30, 5.0), ('B', 1, 20, 4.0), ('B', 2, 60, 2.0), ('C', 1, 5, 2.0);`,
        starter: "SELECT van, orders, avg_order\nFROM agg_van_day\nORDER BY van;\n",
        solution: `SELECT van,
  SUM(orders) AS orders,
  SUM(orders * avg_order) * 1.0 / SUM(orders) AS avg_order
FROM agg_van_day
GROUP BY van
ORDER BY van;
`,
        tests: [
          { id: "t1", description: "one row per van with total orders", assertionCode: `assertEqual(rows.map((r) => [r.van, r.orders]), [["A", 40], ["B", 80], ["C", 5]], "Total orders: A 40, B 80, C 5");` + needsOrderBy("van") },
          { id: "t2", description: "van A is a weighted average", assertionCode: `const a = rows.find((r) => r.van === "A");\nassert(a !== undefined && Math.abs(a.avg_order - 4.5) < 0.001, "Van A: (10*3 + 30*5) / 40 = 4.5. AVG(avg_order) gives 4.0 because it gives both days equal weight");` },
          { id: "t3", description: "other vans", assertionCode: `const b = rows.find((r) => r.van === "B");\nconst c = rows.find((r) => r.van === "C");\nassert(b !== undefined && Math.abs(b.avg_order - 2.5) < 0.001, "Van B: (20*4 + 60*2) / 80 = 2.5");\nassert(c !== undefined && Math.abs(c.avg_order - 2) < 0.001, "Van C has one day, so its average stays 2.0");` },
        ],
        hints: ["The total money is `SUM(orders * avg_order)`.", "Divide it by `SUM(orders)`. If both sides were whole numbers, SQLite would drop the decimals: multiplying by 1.0 first prevents that."],
      },
      {
        kind: "recap",
        points: [
          "An **aggregate table** stores a coarser grain for speed. Name the grain, keep the detail, rebuild from it.",
          "A **one big table** pre-joins the fact and its dimensions: simple to query, with repeated values and a rebuild on change.",
          "Additive measures (revenue, orders) roll up. **Averages and rates** need their parts (sum and count). **Distinct counts** need the detail or a sketch.",
          "Never average averages: weight them by how many things each one covers.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 10. Fan-out ───────────────────────────────
  {
    id: "fnd-de-modeling-10-fan-out",
    title: "Fan-out and other double-counting traps",
    summary: "Find the join that counts a total twice, and fix it by aggregating before you join.",
    minutes: 20,
    xp: 120,
    level: "Professional",
    steps: [
      {
        kind: "explain",
        title: "The total that is too big",
        body:
          "You join `orders` to `items` to report revenue per customer, and the number is bigger than the finance system's. No error, just a wrong total. This is **fan-out**.\n\n" +
          "`orders` is at the grain \"one row per order\" and carries `total`. `items` has several rows per order. Joining them gives the grain of `items`, so an order with 3 items appears 3 times and its `total` is added 3 times.\n\n" +
          "It gets worse with two many-sides. Join a customer's orders **and** tickets and you get every order paired with every ticket (3 orders and 2 tickets make 6 rows). Each order's amount is counted twice and each ticket once per order. This is called a **chasm trap**.\n\n" +
          "Other ways to the same bug: a dimension table that has two rows for one key (a type 2 table joined without date conditions), or a join key that is not unique on the side you thought was unique.\n\n" +
          "**Defences:** know the grain of each side before joining; aggregate each many-side down to the one-side's grain **first**, then join; check every total against its source; and test that keys really are unique (dbt's `unique` test does this). `SUM(DISTINCT amount)` looks like a fix but is not: two different orders with the same amount collapse into one.",
      },
      {
        kind: "question",
        title: "Make the total come out wrong, and find the row",
        body: "Join `orders` to `items` and add up the totals. Watch the number, then tap the row that is responsible for the extra money.",
        widget: {
          type: "iv-trace",
          props: {
            lang: "sql",
            title: "Revenue over all orders",
            frames: [
              {
                code: ["SELECT SUM(o.total) AS revenue", "FROM orders o", "LEFT JOIN items i ON i.order_id = o.id;"],
                line: 1,
                tables: {
                  tables: [
                    table("o", "orders", ["id", "cust", "total"], [row("o1", 1, "ana", 30), row("o2", 2, "ana", 30), row("o3", 3, "bo", 20)], "one row per order"),
                    table("i", "items", ["item", "order_id", "sku"], [row("i1", 1, 1, "tea"), row("i2", 2, 1, "bun"), row("i3", 3, 2, "pie")], "one row per item"),
                  ],
                },
                vars: { "real revenue": 80 },
                note: "The orders add up to 30 + 30 + 20 = **80**. Now join each order to its items and sum `total`.",
              },
              {
                line: 3,
                tables: {
                  tables: [table("j", "orders joined to items", ["id", "cust", "total", "sku"], [row("j1", 1, "ana", 30, "tea"), row("j2", 1, "ana", 30, "bun"), row("j3", 2, "ana", 30, "pie"), row("j4", 3, "bo", 20, null)], "4 rows")],
                },
                vars: { "real revenue": 80 },
                note: "The result has one row per item, plus one for order 3, which has no items. Four rows, from three orders.",
                pick: { prompt: "The total should be 80. Read from the top and tap the row that adds a **30 already counted** to the sum.", answer: "j2" },
              },
              {
                tables: { roles: { removed: ["j2"], compare: ["j1"] } },
                vars: { "real revenue": 80, "SUM(total)": 110 },
                note: "`SUM(o.total)` = 30 + 30 + 30 + 20 = **110**, not 80. Order 1 has two items, so its 30 is counted twice. The second row, the bun line, is the extra.",
              },
              {
                code: ["SELECT SUM(o.total) AS revenue", "FROM orders o", "LEFT JOIN (SELECT order_id, COUNT(*) AS n", "            FROM items GROUP BY order_id) i", "  ON i.order_id = o.id;"],
                line: 3,
                tables: {
                  tables: [table("j", "orders joined to item counts", ["id", "cust", "total", "n"], [row("k1", 1, "ana", 30, 2), row("k2", 2, "ana", 30, 1), row("k3", 3, "bo", 20, null)], "3 rows")],
                },
                vars: { "real revenue": 80, "SUM(total)": 80 },
                note: "Count the items per order first. Now each order has one row, so its total is counted once: 80. The join no longer changes the grain.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer the pick.", hint: "Which order has two item rows? The second of them is the one that adds its total again." },
        explanation: "The first row of an order is a fair use of its total. Each further item row repeats it. Aggregating the items to one row per order before joining keeps the grain, and the total stays right.",
      },
      {
        kind: "question",
        title: "Two many-sides",
        body: "A customer has 3 orders of 10 each and 2 support tickets. You join customers to orders and to tickets and add up the order amounts. What total do you get? (The truth is 30.)",
        question: { type: "number", answer: 60, hint: "Each order row is repeated once per ticket." },
        explanation: "The join pairs every order with every ticket: 3 × 2 = 6 rows, each carrying 10, so 60. The tickets, which have nothing to do with the amounts, doubled the total.",
      },
      {
        kind: "question",
        title: "A tempting fix",
        body: "Ana has two orders, both of 30. Someone \"fixes\" the fan-out with `SUM(DISTINCT total)`. Why is that wrong?",
        question: place(
          {
            type: "choice",
            options: ["Equal totals collapse into one", "DISTINCT is not allowed inside SUM", "It counts the item rows too", "It is slow on a warehouse"],
            answer: 0,
            feedback: { 1: "It is allowed. It just does the wrong thing here.", 2: "It removes repeated values, which is why it hides the repetition, but not the way you want.", 3: "Speed is not the problem. The answer is wrong." },
            hint: "DISTINCT works on values, not on orders.",
          },
          0,
        ),
        explanation: "`SUM(DISTINCT total)` over 30, 30, 30 gives 30, not 60, because it removes equal **values**, not repeated **rows**. The fix has to work on orders, by joining at the right grain.",
      },
      {
        kind: "question",
        title: "Fix it in order",
        body: "Put the steps of a safe fix in order.",
        question: { type: "order", items: ["Write down the grain of each table", "Aggregate the many-side to the one-side's key", "Join the aggregated result to the one-side", "Compare the total with the source's total"], hint: "You cannot aggregate to a key before you know the grains. Check the answer last." },
        explanation: "Grains first, so you see the mismatch. Pre-aggregate the many-side, then join: one row per order again. Finally reconcile with the source. A total that disagrees is a fan-out until proven otherwise.",
      },
      {
        kind: "question",
        title: "Aggregate before the join",
        body: "Fill in the sub-query that gives one row per order.",
        question: {
          type: "blanks",
          language: "sql",
          code: "LEFT JOIN (\n  SELECT order_id, COUNT(*) AS n\n  FROM items\n  GROUP BY {{0}}\n) i ON i.order_id = o.id",
          answers: [["order_id"]],
          options: ["order_id", "item", "sku", "n"],
          hint: "The join key of the many-side, so that there is one row per order.",
        },
        explanation: "Grouping by `order_id` makes the sub-query unique on the join key, so the join cannot multiply rows.",
      },
      {
        kind: "code",
        title: "Revenue and items per customer",
        body:
          "Orders carry the money, items are the lines of each order:\n\n" +
          txt(`
orders: id | cust | total
        1  | ana  | 30
        2  | ana  | 30
        3  | bo   | 20
        4  | cy   | 15
`) +
          "\n" +
          txt(`
items: order_id | sku
       1        | tea
       1        | bun
       2        | pie
       2        | tea
       2        | jam
`) +
          "\nReturn one row per customer: `cust`, `revenue` (the sum of their order totals, each counted once) and `n_items` (how many item lines). Customers with no items show 0. Order by `cust`.",
        language: "sql",
        setup: `CREATE TABLE orders (id INTEGER PRIMARY KEY, cust TEXT, total INTEGER);
CREATE TABLE items (order_id INTEGER, sku TEXT);
INSERT INTO orders VALUES (1, 'ana', 30), (2, 'ana', 30), (3, 'bo', 20), (4, 'cy', 15);
INSERT INTO items VALUES (1, 'tea'), (1, 'bun'), (2, 'pie'), (2, 'tea'), (2, 'jam');`,
        starter: "SELECT SUM(o.total) AS revenue, COUNT(i.sku) AS n_items\nFROM orders o\nLEFT JOIN items i ON i.order_id = o.id;\n",
        solution: `SELECT o.cust,
  SUM(o.total) AS revenue,
  COALESCE(SUM(i.n), 0) AS n_items
FROM orders o
LEFT JOIN (
  SELECT order_id, COUNT(*) AS n
  FROM items
  GROUP BY order_id
) i ON i.order_id = o.id
GROUP BY o.cust
ORDER BY o.cust;
`,
        tests: [
          { id: "t1", description: "one row per customer", assertionCode: `assertEqual(rows.map((r) => r.cust), ["ana", "bo", "cy"], "One row each for ana, bo and cy");` + needsOrderBy("o.cust") },
          { id: "t2", description: "revenue counts each order once", assertionCode: `const ana = rows.find((r) => r.cust === "ana");\nassert(ana !== undefined, "No row for ana: return one row per customer, with cust");\nassert(ana.revenue !== 150, "ana's revenue is 150: her orders were repeated once per item (30*2 + 30*3). Aggregate the items per order before joining");\nassert(ana.revenue !== 30, "ana's revenue is 30: SUM(DISTINCT total) merged her two equal orders");\nassertEqual(rows.map((r) => r.revenue), [60, 20, 15], "Revenue: ana 30 + 30 = 60, bo 20, cy 15");` },
          { id: "t3", description: "item lines are counted too", assertionCode: `assertEqual(rows.map((r) => r.n_items), [5, 0, 0], "ana's orders have 2 + 3 = 5 item lines; bo and cy have none, so 0");` },
        ],
        hints: ["Count the items per order in a sub-query first: one row per `order_id`.", "Join that sub-query to `orders`, then sum `o.total` and the counts per customer. Use `COALESCE` for customers with no items."],
      },
      {
        kind: "recap",
        points: [
          "**Fan-out**: joining a one-side to a many-side repeats the one-side's columns, so a total on the one-side is counted once per match.",
          "With two many-sides (**chasm trap**) every pair multiplies: 3 orders and 2 tickets give 6 rows.",
          "Fix it by **aggregating the many-side to the join key first**, then joining. Do not reach for `SUM(DISTINCT)`: it merges equal values.",
          "Know each table's grain, check unique keys, and reconcile every total with its source. A total that is too big is a fan-out until proven otherwise.",
        ],
      },
    ],
  },
];
