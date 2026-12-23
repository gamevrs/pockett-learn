import type { ConceptLesson } from "../../learn/types.ts";

/** Fenced plain-text block (tables the learner cannot see because they live in a hidden setup). */
const txt = (code: string) => "~~~text\n" + code.replace(/^\n+|\s+$/g, "") + "\n~~~";

type Cell = string | number | boolean | null;
/** A table row for a trace: id first, then one cell per column. */
const row = (id: string, ...cells: Cell[]) => ({ id, cells });
const table = (id: string, title: string, columns: string[], rows: ReturnType<typeof row>[], sub?: string) => ({ id, title, sub, columns, rows });

/** SQL checks run on SQLite 3.49 (sql.js 1.13) in the browser; the final SELECT must keep its ORDER BY when the task asks for one (an ORDER BY inside OVER (...) or a sub-query does not count). */
const needsOrderBy = (by: string) =>
  `let _q = result.sql.replace(/--.*$/gm, "");\nfor (let p = ""; p !== _q; ) { p = _q; _q = _q.replace(/\\([^()]*\\)/g, " "); }\nassert(/\\border\\s+by\\b/i.test(_q), "End the query with ORDER BY ${by}: only that guarantees the row order");`;

/** Moves the correct option (written first) to position `pos`, and renumbers the feedback to match. */
type Choice = { type: "choice"; options: string[]; answer: number; feedback?: Record<number, string>; hint?: string };
function place(q: Choice, pos: number): Choice {
  const options = q.options.slice(1);
  options.splice(pos, 0, q.options[0]);
  const feedback: Record<number, string> = {};
  for (const [k, v] of Object.entries(q.feedback ?? {})) feedback[Number(k) - 1 + (Number(k) - 1 >= pos ? 1 : 0)] = v;
  return { ...q, options, answer: pos, feedback };
}

export const deModelingLessonsA: ConceptLesson[] = [
  // ─────────────────────────────── 1. Grain ───────────────────────────────
  {
    id: "fnd-de-modeling-1-grain",
    title: "Grain: what one row means",
    summary: "Say in one sentence what a row stands for, and see what breaks when you mix two grains.",
    minutes: 14,
    xp: 80,
    level: "Beginner",
    steps: [
      {
        kind: "explain",
        title: "The first question about any table",
        body:
          "A bakery's till prints a receipt. Each receipt has several **lines** (a bun, a tea) and one tip. Ask a table \"what does one row mean?\" and you get its **grain**.\n\n" +
          "- `receipts`: one row per **receipt**.\n- `lines`: one row per **item on a receipt**.\n\n" +
          "Write the grain as a sentence before you write anything else: \"one row per receipt line\". Every column must then be true of *that* thing. A line has a price. A receipt has a tip. A tip on a line row is a column that belongs to a different grain.\n\n" +
          "**Why it matters:** counts and sums count rows. If a row means something other than what you think, every total is wrong, and nothing raises an error.\n\n" +
          "**How to spot it:** a number that is suspiciously high after a join, or `COUNT(*)` that does not match what the business calls an \"order\".",
      },
      {
        kind: "question",
        title: "Join two grains",
        body: "Two tables at two grains. Step through the join, then tap the row that counts a tip a second time.",
        widget: {
          type: "iv-trace",
          props: {
            lang: "sql",
            title: "Tips by receipt line",
            frames: [
              {
                tables: {
                  tables: [
                    table("rc", "receipts", ["receipt", "tip"], [row("rc1", "R1", 2), row("rc2", "R2", 0), row("rc3", "R3", 1)], "one row per receipt"),
                    table("ln", "lines", ["line", "receipt", "item", "price"], [row("l1", 1, "R1", "bun", 3), row("l2", 2, "R1", "tea", 2), row("l3", 3, "R2", "pie", 8), row("l4", 4, "R3", "bun", 3), row("l5", 5, "R3", "tea", 2)], "one row per line"),
                  ],
                },
                note: "The tips total 2 + 0 + 1 = 3. Now join every line to its receipt so we can total tips and prices together.",
              },
              {
                tables: {
                  tables: [
                    table("j", "lines joined to receipts", ["line", "receipt", "price", "tip"], [row("j1", 1, "R1", 3, 2), row("j2", 2, "R1", 2, 2), row("j3", 3, "R2", 8, 0), row("j4", 4, "R3", 3, 1), row("j5", 5, "R3", 2, 1)], "5 rows"),
                  ],
                },
                note: "The result has the grain of `lines`: one row per line, so 5 rows. Each receipt's tip is copied onto every one of its lines.",
                pick: { prompt: "R1's tip is 2. Which row adds R1's tip **a second time**? Tap it.", answer: "j2" },
              },
              {
                tables: { roles: { removed: ["j2", "j5"] } },
                vars: { "SUM(tip)": 6, "real tips": 3 },
                note: "`SUM(tip)` over these rows is 2 + 2 + 0 + 1 + 1 = 6. Receipts with two lines count their tip twice, so the total is double what the till took.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer the pick.", hint: "R1 has two lines. The first one counts the tip once; look for the second." },
        explanation: "Joining a receipt to its lines repeats the receipt's columns once per line. The grain of the result is the finer one (the line), so a receipt-level number summed over it is counted once per line.",
      },
      {
        kind: "question",
        title: "Pick the column that fits",
        body: "A table `lines` has the grain **one row per receipt line**. Which column belongs in it without causing trouble?",
        question: place({
          type: "choice",
          options: ["`price` of that line", "`tip` of the whole receipt", "`receipts_today`, the number of receipts that day", "`shop_manager`, the manager of the shop"],
          answer: 0,
          feedback: {
            1: "A tip belongs to the receipt, so it repeats on every line and sums too high.",
            2: "That is true of the whole day, not of one line. Summing it counts it once per line.",
            3: "True of the shop, so it repeats on every line of every receipt. Put it in a shop table.",
          },
          hint: "Ask: is this value different for each line of the same receipt?",
        }, 1),
        explanation: "Only the price changes from line to line. The others describe something bigger (receipt, day, shop) and would be repeated, which is harmless to read but wrong to add up.",
      },
      {
        kind: "question",
        title: "Count the rows",
        body: "A table `daily_shop_sales` has **one row per shop per day**, with a row for every combination. There are 3 shops and 4 days. How many rows does it have?",
        question: { type: "number", answer: 12, hint: "Every shop has a row for every day." },
        explanation: "3 shops × 4 days = 12. Stating the grain tells you the row count before you look, and tells you when a count is off: 13 rows would mean a duplicate.",
      },
      {
        kind: "question",
        title: "Change the grain with GROUP BY",
        body: "To get **one row per receipt** from `lines`, fill in the blanks.",
        question: {
          type: "blanks",
          language: "sql",
          code: "SELECT {{0}}, COUNT(*) AS n_lines, SUM(price) AS items\nFROM lines\nGROUP BY {{1}};",
          answers: [["receipt"], ["receipt"]],
          options: ["receipt", "receipt", "item", "line", "price"],
          hint: "The column that is the same for every line of one receipt.",
        },
        explanation: "`GROUP BY receipt` collapses all the lines of one receipt into one row, so the result's grain is the receipt. Whatever you select must be either grouped by or aggregated.",
      },
      {
        kind: "code",
        title: "One row per receipt, voids included",
        body:
          "The tables (hidden, shown here):\n\n" +
          txt(`
receipts: receipt | day        | tip
          R1      | 2026-05-01 | 2
          R2      | 2026-05-01 | 0
          R3      | 2026-05-02 | 1
          R4      | 2026-05-02 | 0
`) + "\n" + txt(`
lines: line | receipt | item | price
       1    | R1      | bun  | 3
       2    | R1      | tea  | 2
       3    | R2      | pie  | 8
       4    | R3      | bun  | 3
       5    | R3      | tea  | 2
       6    | R3      | pie  | 8
`) +
          "\nReturn one row per **receipt** with `receipt`, `day`, `items` (the sum of its line prices) and `n_lines` (how many lines). R4 was voided and has no lines: it must still appear, with 0 and 0. Order by `receipt`.",
        language: "sql",
        setup: `CREATE TABLE receipts (receipt TEXT PRIMARY KEY, day TEXT, tip INTEGER);
CREATE TABLE lines (line INTEGER PRIMARY KEY, receipt TEXT, item TEXT, price INTEGER);
INSERT INTO receipts VALUES ('R1', '2026-05-01', 2), ('R2', '2026-05-01', 0), ('R3', '2026-05-02', 1), ('R4', '2026-05-02', 0);
INSERT INTO lines VALUES (1, 'R1', 'bun', 3), (2, 'R1', 'tea', 2), (3, 'R2', 'pie', 8), (4, 'R3', 'bun', 3), (5, 'R3', 'tea', 2), (6, 'R3', 'pie', 8);`,
        starter: "SELECT receipt, price AS items\nFROM lines;\n",
        solution: `SELECT r.receipt, r.day,
  COALESCE(SUM(l.price), 0) AS items,
  COUNT(l.line) AS n_lines
FROM receipts r
LEFT JOIN lines l ON l.receipt = r.receipt
GROUP BY r.receipt, r.day
ORDER BY r.receipt;
`,
        tests: [
          { id: "t1", description: "one row per receipt, in order", assertionCode: `assertEqual(rows.map((r) => r.receipt), ["R1", "R2", "R3", "R4"], "Expected one row for each of R1, R2, R3, R4");` + needsOrderBy("receipt") },
          { id: "t2", description: "items and line counts", assertionCode: `assertEqual(rows.slice(0, 3).map((r) => [r.items, r.n_lines]), [[5, 2], [8, 1], [13, 3]], "R1 has 2 lines worth 5, R2 1 line worth 8, R3 3 lines worth 13");` },
          { id: "t3", description: "the voided receipt stays, with zeros", assertionCode: `const r4 = rows.find((r) => r.receipt === "R4");\nassert(r4 !== undefined, "R4 has no lines but must still appear: start from receipts and LEFT JOIN lines");\nassertEqual([r4.items, r4.n_lines], [0, 0], "R4 should show items 0 and n_lines 0. COUNT(*) would say 1; count a column of lines, and COALESCE the sum");` },
          { id: "t4", description: "day comes along", assertionCode: `assertEqual(rows.map((r) => r.day), ["2026-05-01", "2026-05-01", "2026-05-02", "2026-05-02"], "Include the receipt's day");` },
        ],
        hints: ["Start from `receipts`, because every receipt must appear. Then `LEFT JOIN lines`.", "`COUNT(l.line)` counts only real lines (NULLs are skipped); `COUNT(*)` counts the empty row too. `SUM` of nothing is NULL, so wrap it in `COALESCE(..., 0)`."],
      },
      {
        kind: "recap",
        points: [
          "**Grain** is what one row means. Write it as a sentence: \"one row per receipt line\".",
          "Every column must be true of that grain. A bigger thing's number (a tip, a daily total) repeats on every row and sums too high.",
          "A join gives the result the grain of the finer side. Count rows to check: the grain predicts the count.",
          "`GROUP BY` changes the grain. To keep rows that have nothing to count, start from the table that must be complete and `LEFT JOIN`.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 2. Keys ───────────────────────────────
  {
    id: "fnd-de-modeling-2-keys",
    title: "Keys: natural and surrogate",
    summary: "Why a code that looks unique gets reused, and why warehouses hand out their own numbers.",
    minutes: 15,
    xp: 85,
    level: "Beginner",
    steps: [
      {
        kind: "explain",
        title: "Two kinds of identity",
        body:
          "A city bike-share gives every docking station a code like `N7`. That code comes from the business: it is a **natural key** (also called a business key). Email addresses, ISBNs and order numbers are natural keys too.\n\n" +
          "A **surrogate key** is a number the warehouse makes up (1, 2, 3, …) that means nothing outside it.\n\n" +
          "Natural keys look safe until the business changes the rules: a code is reused for a new station, two systems number their customers from 1001, an email is edited, a company merges with another. A surrogate key never changes and is small, so it is the usual choice for the key that other tables join on.\n\n" +
          "You still **keep** the natural key as a column. New data arrives carrying it, and it is how you find the row to update.\n\n" +
          "**Pitfall:** a surrogate key does not stop duplicates. Two rows for the same station with different surrogate keys are two rows. Decide what makes a row \"the same\" and enforce that too.",
      },
      {
        kind: "question",
        title: "A code that was reused",
        body: "Trips store the station **code**. Step through what happens when the city reuses a code.",
        widget: {
          type: "iv-trace",
          props: {
            lang: "sql",
            title: "N7 gets a new meaning",
            frames: [
              {
                tables: {
                  tables: [
                    table("st", "stations", ["code", "name"], [row("a1", "N3", "Dock 3"), row("a2", "N7", "Elm St")]),
                    table("tr", "trips", ["trip", "code", "day"], [row("t1", 1, "N7", "04-02"), row("t2", 2, "N3", "04-10")]),
                  ],
                },
                note: "Trips join to stations on `code`. Trip 1 started at N7, Elm St, on 2 April.",
              },
              {
                tables: {
                  rows: {
                    st: [row("a1", "N3", "Dock 3"), row("a2", "N7", "Park Ave")],
                    tr: [row("t1", 1, "N7", "04-02"), row("t2", 2, "N3", "04-10"), row("t3", 3, "N7", "05-12")],
                  },
                  cells: [{ row: "a2", col: "name", role: "swap" }],
                },
                note: "Elm St closes. In May the city gives code N7 to a new station, Park Ave. The table has one row per code, so the name is overwritten.",
                pick: { prompt: "All three trips join on `code`. Which trip now reports the **wrong** station? Tap it.", answer: "t1" },
              },
              {
                tables: { roles: { removed: ["t1"], found: ["t3"] } },
                note: "Trip 1 was at Elm St but now says Park Ave. Trip 3, in May, is right. The code cannot tell the two N7s apart.",
              },
              {
                tables: {
                  tables: [
                    table("st", "stations", ["key", "code", "name"], [row("b1", 1, "N3", "Dock 3"), row("b2", 2, "N7", "Elm St"), row("b3", 3, "N7", "Park Ave")]),
                    table("tr", "trips", ["trip", "station_key", "day"], [row("u1", 1, 2, "04-02"), row("u2", 2, 1, "04-10"), row("u3", 3, 3, "05-12")]),
                  ],
                  roles: { found: ["b2", "b3"] },
                },
                note: "With a surrogate `key`, each station gets its own row, even when the code repeats. Trips store the key, so trip 1 still points at Elm St (key 2) and trip 3 at Park Ave (key 3).",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer the pick.", hint: "Look at the trip that happened before the code was reused." },
        explanation: "The join found the one row that carries `N7` today and applied it to every N7 trip, past and present. Only trip 1 was recorded at the old station. A key that can be reused cannot be the thing history points at.",
      },
      {
        kind: "question",
        title: "Which is the surrogate?",
        body: "Which of these columns is a **surrogate key**?",
        question: place({
          type: "choice",
          options: ["`customer_key`, a number the warehouse assigned on load", "`email`, the address the customer signed up with", "`order_number` printed on the invoice", "`isbn` of a book"],
          answer: 0,
          feedback: { 1: "Customers type it themselves and can change it. It is a natural key.", 2: "The business prints it. Natural.", 3: "Assigned by publishers, outside your system. Natural." },
          hint: "A surrogate means nothing outside the warehouse.",
        }, 2),
        explanation: "The warehouse invented `customer_key`. Everything else comes from the real world, so it can be reused, mistyped, or merged.",
      },
      {
        kind: "question",
        title: "Two systems, one number",
        body: "The web shop and the shop tills both have a customer 1001, and they are different people. You load both into one table. What fixes the clash best?",
        question: place({
          type: "choice",
          options: [
            "Give each row a surrogate key; keep `source` and `source_id`",
            "Drop the tills' customers so there is no clash",
            "Add 1000000 to the till numbers and hope no one passes it",
            "Use `customer_id` as the key and let the later row win",
          ],
          answer: 0,
          feedback: {
            1: "That throws away real customers.",
            2: "It works until the web shop reaches a million, and the rule is hidden in code.",
            3: "The later row overwrites a different person. Two customers become one.",
          },
          hint: "The identity should not depend on either system's numbering.",
        }, 0),
        explanation: "The surrogate key is the warehouse's own identity. `(source, source_id)` remains as the natural key, unique together, used to match incoming rows.",
      },
      {
        kind: "question",
        title: "Join on the key",
        body: "Fill in the join from `trips` to the station each trip started at.",
        question: {
          type: "blanks",
          language: "sql",
          code: "SELECT t.trip, s.name\nFROM trips t\nJOIN stations s ON s.{{0}} = t.{{1}};",
          answers: [["key"], ["station_key"]],
          options: ["key", "code", "station_key", "name"],
          hint: "Trips hold the surrogate key, not the code.",
        },
        explanation: "`stations.key` identifies one station row and `trips.station_key` stores it, so each trip matches exactly one row.",
      },
      {
        kind: "code",
        title: "Which station held the code that day?",
        body:
          "Old trips only stored the code. The station list keeps one row per station, with the dates it was open:\n\n" +
          txt(`
stations: key | code | name     | opened     | closed
          1   | N3   | Dock 3   | 2026-01-10 | NULL
          2   | N7   | Elm St   | 2026-01-10 | 2026-05-10
          3   | N7   | Park Ave | 2026-05-10 | NULL
`) + "\n" + txt(`
trips: trip | code | day
       1    | N7   | 2026-04-02
       2    | N3   | 2026-04-10
       3    | N7   | 2026-05-12
       4    | N7   | 2026-05-09
       5    | N7   | 2026-05-10
`) +
          "\nReturn `trip` and `name`: the station that held the trip's code **on the trip's day**. A station is open from `opened` up to but not including `closed` (NULL means still open). One row per trip, ordered by `trip`.",
        language: "sql",
        setup: `CREATE TABLE stations (key INTEGER PRIMARY KEY, code TEXT, name TEXT, opened TEXT, closed TEXT);
CREATE TABLE trips (trip INTEGER PRIMARY KEY, code TEXT, day TEXT);
INSERT INTO stations VALUES (1, 'N3', 'Dock 3', '2026-01-10', NULL), (2, 'N7', 'Elm St', '2026-01-10', '2026-05-10'), (3, 'N7', 'Park Ave', '2026-05-10', NULL);
INSERT INTO trips VALUES (1, 'N7', '2026-04-02'), (2, 'N3', '2026-04-10'), (3, 'N7', '2026-05-12'), (4, 'N7', '2026-05-09'), (5, 'N7', '2026-05-10');`,
        starter: "SELECT t.trip, s.name\nFROM trips t\nJOIN stations s ON s.code = t.code\nORDER BY t.trip;\n",
        solution: `SELECT t.trip, s.name
FROM trips t
JOIN stations s
  ON s.code = t.code
 AND s.opened <= t.day
 AND (s.closed IS NULL OR t.day < s.closed)
ORDER BY t.trip;
`,
        tests: [
          { id: "t1", description: "one row per trip", assertionCode: `assertEqual(rows.length, 5, "Expected 5 rows, one per trip. Joining on code alone matches every station that ever held N7, and comparing with <= closed matches two on the day it changed hands: " + rows.length + " rows came back");` },
          { id: "t2", description: "the right station for each trip", assertionCode: `assertEqual(rows.map((r) => r.name), ["Elm St", "Dock 3", "Park Ave", "Elm St", "Park Ave"], "Trips 1 and 4 happened while Elm St held N7 (trip 4 on 9 May, the day before it closed). Trip 5 is on 10 May, when Park Ave took the code over");` },
          { id: "t3", description: "ordered by trip", assertionCode: `assertEqual(rows.map((r) => r.trip), [1, 2, 3, 4, 5], "Order by trip");` + needsOrderBy("t.trip") },
        ],
        hints: ["The code alone matches two rows for N7. Add conditions on the dates to the `ON`.", "Open means `opened <= day` and (`closed IS NULL` or `day < closed`)."],
      },
      {
        kind: "recap",
        points: [
          "A **natural key** comes from the business (code, email, ISBN). It can be reused, edited, or clash across systems.",
          "A **surrogate key** is a meaningless number the warehouse assigns. Other tables join on it, so history keeps pointing at the right row.",
          "Keep the natural key as a column: it is how new data finds the row it belongs to.",
          "A surrogate key does not prevent duplicates. Decide what makes two rows the same and enforce it.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 3. Normalising ───────────────────────────────
  {
    id: "fnd-de-modeling-3-normalising",
    title: "Normalising, and why analysts denormalise",
    summary: "Store each fact once so updates are safe, then flatten it on purpose when people need to query it.",
    minutes: 15,
    xp: 85,
    level: "Beginner",
    steps: [
      {
        kind: "explain",
        title: "Say it once",
        body:
          "A school keeps one sheet for club sign-ups. Every row repeats the club's room and teacher. That causes three kinds of trouble, called **anomalies**:\n\n" +
          "- **Update**: the chess club moves rooms and someone fixes only some rows. Now the sheet disagrees with itself.\n- **Insert**: you cannot record a new club until a student signs up, because a row needs a student.\n- **Delete**: when the last student leaves a club, the club's room and teacher vanish too.\n\n" +
          "**Normalising** fixes this by giving each fact one home. In plain words, each column should describe the key, the whole key, and nothing but the key. Clubs get a `clubs` table (room, teacher) and sign-ups just point at a club.\n\n" +
          "**Why analysts denormalise:** a dashboard that has to join six tables on every click is slow and awkward, and warehouses handle repeated values well (repeats compress, and you read only the columns you ask for). So the source system stays normalised, and the warehouse builds **flat, denormalised** tables on purpose, rebuilt from the source so they cannot drift.\n\n" +
          "**Rule of thumb:** normalise where you write and change data; denormalise where you read and count it.",
      },
      {
        kind: "question",
        title: "One room, two answers",
        body: "Step through an update on the flat sheet, and then on the normalised tables.",
        widget: {
          type: "iv-trace",
          props: {
            lang: "sql",
            title: "The chess club changes room",
            frames: [
              {
                tables: {
                  tables: [table("sg", "signups (flat)", ["student", "club", "room"], [row("s1", "Ada", "chess", "R4"), row("s2", "Bo", "chess", "R4"), row("s3", "Cy", "choir", "R2")])],
                },
                note: "One row per student, with the club's room copied onto each row. Chess meets in R4 and has two students.",
              },
              {
                tables: {
                  rows: { sg: [row("s1", "Ada", "chess", "R7"), row("s2", "Bo", "chess", "R4"), row("s3", "Cy", "choir", "R2")] },
                  cells: [{ row: "s1", col: "room", role: "swap" }],
                },
                note: "Chess moves to R7. Someone edits Ada's row and forgets the rest.",
                pick: { prompt: "The sheet now disagrees with itself. Tap the row that still says chess meets in **R4**.", answer: "s2" },
              },
              {
                tables: {
                  tables: [
                    table("cl", "clubs", ["club", "room"], [row("c1", "chess", "R4"), row("c2", "choir", "R2")]),
                    table("sn", "signups", ["student", "club"], [row("n1", "Ada", "chess"), row("n2", "Bo", "chess"), row("n3", "Cy", "choir")]),
                  ],
                },
                note: "Normalised: the room is stored once, in `clubs`. Sign-ups only name the club.",
              },
              {
                tables: { rows: { cl: [row("c1", "chess", "R7"), row("c2", "choir", "R2")] }, cells: [{ row: "c1", col: "room", role: "swap" }] },
                note: "One UPDATE changes one row, and every student of chess is now in R7. It cannot disagree with itself.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer the pick.", hint: "Ada's row was changed. Which other chess row was not?" },
        explanation: "A fact stored on several rows needs several edits, and a missed one is an update anomaly. Stored once, there is nothing to miss.",
      },
      {
        kind: "question",
        title: "Which anomaly?",
        body: "In the flat sheet you cannot record that a new robotics club meets in R9 until a student signs up for it. Which anomaly is this?",
        question: place({ type: "choice", options: ["Insert anomaly", "Update anomaly", "Delete anomaly", "None: that is how a sheet works"], answer: 0, feedback: { 1: "Update anomalies are about changing a repeated value.", 2: "Delete anomalies are about losing facts when the last row goes.", 3: "A normalised `clubs` table can hold a club with no students." }, hint: "The problem is adding something that has no student yet." }, 2),
        explanation: "A club is a fact on its own, but the flat sheet can only hold it inside a sign-up row. That is the insert anomaly.",
      },
      {
        kind: "question",
        title: "Storing less",
        body: "40 students signed up for 5 clubs. The flat sheet stores the room on every row. After normalising, how many room values are stored in total?",
        question: { type: "number", answer: 5, hint: "Once each fact has one home, on how many rows does the chess room appear?" },
        explanation: "One room per club: 5, instead of 40 copies. That is the saving, and also the safety: 5 values to keep right instead of 40.",
      },
      {
        kind: "question",
        title: "Why flatten for analysis?",
        body: "The warehouse team builds one wide table joining members, clubs and rooms, even though it repeats values. Why is that reasonable?",
        question: place({
          type: "choice",
          options: [
            "It skips joins, and is rebuilt from the source, so it cannot drift",
            "Normalising is a mistake that analysts have corrected",
            "Wide tables are always faster to update",
            "It lets the warehouse edit the room in each row by hand",
          ],
          answer: 0,
          feedback: { 1: "Normalising protects writes. It is right for the source; analysis just has different needs.", 2: "Updates are the weak spot of a wide table. That is why it is rebuilt, not edited.", 3: "Hand edits would bring the anomalies back." },
          hint: "Think about who reads the table and who changes it.",
        }, 3),
        explanation: "The flat table is derived, not edited, so the anomalies have no way in. It trades repeated storage for simple, fast reading.",
      },
      {
        kind: "code",
        title: "Flatten three tables",
        body:
          "Normalised source:\n\n" +
          txt(`
members: id | name | club_id
        1  | Ada  | 1
        2  | Bo   | 1
        3  | Cy   | 2
        4  | Dee  | NULL
`) + "\n" + txt(`
clubs: id | name     | room_id      rooms: id | label | floor
       1  | chess    | 10                  10 | R7    | 2
       2  | choir    | 11                  11 | R2    | 1
       3  | robotics | 10
`) +
          "\nBuild the flat table: one row per **member** with `member`, `club`, `room` and `floor`. Dee has no club yet and must still be listed, with NULLs. Robotics has no members and must not appear. Order by `member`.",
        language: "sql",
        setup: `CREATE TABLE members (id INTEGER PRIMARY KEY, name TEXT, club_id INTEGER);
CREATE TABLE clubs (id INTEGER PRIMARY KEY, name TEXT, room_id INTEGER);
CREATE TABLE rooms (id INTEGER PRIMARY KEY, label TEXT, floor INTEGER);
INSERT INTO rooms VALUES (10, 'R7', 2), (11, 'R2', 1);
INSERT INTO clubs VALUES (1, 'chess', 10), (2, 'choir', 11), (3, 'robotics', 10);
INSERT INTO members VALUES (1, 'Ada', 1), (2, 'Bo', 1), (3, 'Cy', 2), (4, 'Dee', NULL);`,
        starter: "SELECT m.name AS member, c.name AS club\nFROM members m\nJOIN clubs c ON c.id = m.club_id\nORDER BY m.name;\n",
        solution: `SELECT m.name AS member, c.name AS club, r.label AS room, r.floor AS floor
FROM members m
LEFT JOIN clubs c ON c.id = m.club_id
LEFT JOIN rooms r ON r.id = c.room_id
ORDER BY m.name;
`,
        tests: [
          { id: "t1", description: "one row per member", assertionCode: `assertEqual(rows.map((r) => r.member), ["Ada", "Bo", "Cy", "Dee"], "Expect Ada, Bo, Cy and Dee, nobody else. Dee has no club but is still a member: LEFT JOIN from members");` + needsOrderBy("m.name") },
          { id: "t2", description: "club, room and floor filled in", assertionCode: `assertEqual(rows.slice(0, 3).map((r) => [r.club, r.room, r.floor]), [["chess", "R7", 2], ["chess", "R7", 2], ["choir", "R2", 1]], "Ada and Bo: chess, R7, floor 2. Cy: choir, R2, floor 1");` },
          { id: "t3", description: "Dee keeps NULLs", assertionCode: `const d = rows.find((r) => r.member === "Dee");\nassert(d !== undefined, "Dee is missing");\nassertEqual([d.club, d.room, d.floor], [null, null, null], "Dee has no club, so club, room and floor are NULL");` },
        ],
        hints: ["Start from `members` and use `LEFT JOIN` twice: to `clubs`, then from the club to `rooms`.", "The second join uses the club's `room_id`: `ON r.id = c.room_id`."],
      },
      {
        kind: "recap",
        points: [
          "Repeating a fact on many rows invites **update, insert and delete anomalies**. Normalising stores each fact once.",
          "Each column should describe the key, the whole key and nothing but the key.",
          "Keep the **source normalised** (safe to change) and make **denormalised** flat tables for reading (fast, simple), rebuilt from the source.",
          "Flattening with `LEFT JOIN` from the table that must be complete keeps rows whose parent is missing.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 4. Star schema ───────────────────────────────
  {
    id: "fnd-de-modeling-4-star",
    title: "Facts and dimensions: the star schema",
    summary: "Put the numbers you add up in one fact table, the things you slice by in dimensions, and join each once.",
    minutes: 16,
    xp: 90,
    level: "Intermediate",
    steps: [
      {
        kind: "explain",
        title: "Numbers in the middle, descriptions around them",
        body:
          "A cinema wants to ask: \"how much did we take **by** genre **by** weekday?\". Two kinds of columns are in that sentence.\n\n" +
          "- **Measures** are numbers you add up: ticket price, quantity. They live in a **fact table**, one row per thing that happened (the grain: \"one row per ticket sale\").\n- **Dimensions** describe the things you slice by: which film, which day, which screen. Each gets a small **dimension table** (`dim_film`, `dim_day`) with one row per film or per day.\n\n" +
          "The fact row holds a surrogate key for each dimension. Drawn with the fact in the middle and a dimension on each side, it looks like a star: a **star schema**. Any question is the fact joined to the dimensions it needs, one join each, then `GROUP BY` the descriptive columns.\n\n" +
          "A **snowflake** schema splits dimensions further (film → genre table). It saves little space and adds joins, so most warehouses stay with the plain star.\n\n" +
          "A **date dimension** is worth having even though a date is already in the fact: it carries weekday, month, holiday, fiscal quarter, so nobody recomputes them in every query.",
      },
      {
        kind: "question",
        title: "One join per dimension",
        body: "Follow one question through the star: revenue by genre and weekday.",
        widget: {
          type: "iv-trace",
          props: {
            lang: "sql",
            title: "Revenue by genre and weekday",
            frames: [
              {
                tables: {
                  tables: [
                    table("fact", "fact_ticket", ["ticket", "film_key", "day_key", "price"], [row("t1", 1, 1, 1, 9), row("t2", 2, 2, 2, 12), row("t3", 3, 1, 2, 12), row("t4", 4, 2, 2, 12)], "one row per ticket"),
                    table("film", "dim_film", ["film_key", "title", "genre"], [row("f1", 1, "Moon Rover", "scifi"), row("f2", 2, "Pie Wars", "comedy")]),
                    table("day", "dim_day", ["day_key", "weekday"], [row("d1", 1, "Fri"), row("d2", 2, "Sat")]),
                  ],
                },
                note: "Prices are in the fact table. Genre and weekday are in the dimensions, and the fact only holds their keys.",
                pick: { prompt: "Which `dim_film` row describes ticket **3**? Tap it.", answer: "f1" },
              },
              {
                tables: { roles: { compare: ["t3"], found: ["f1", "d2"] } },
                note: "Ticket 3 has `film_key` 1 and `day_key` 2: Moon Rover, a scifi film, on Saturday. One lookup per dimension, never a chain.",
              },
              {
                tables: {
                  tables: [
                    table("fact", "fact_ticket", ["ticket", "film_key", "day_key", "price"], [row("t1", 1, 1, 1, 9), row("t2", 2, 2, 2, 12), row("t3", 3, 1, 2, 12), row("t4", 4, 2, 2, 12)]),
                    table("out", "revenue", ["genre", "weekday", "revenue"], [row("r1", "comedy", "Sat", 24), row("r2", "scifi", "Fri", 9), row("r3", "scifi", "Sat", 12)]),
                  ],
                  roles: { swap: ["r1"] },
                },
                note: "Group by genre and weekday and add the prices: tickets 2 and 4 are both comedy on Saturday, 12 + 12 = 24.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer the pick.", hint: "Read ticket 3's `film_key`, then find that key in `dim_film`." },
        explanation: "The fact row stores only keys. Descriptions come from one lookup per dimension, which is why star queries stay simple and fast to write.",
      },
      {
        kind: "question",
        title: "Fact or dimension?",
        body: "Which column belongs in the **fact table** `fact_ticket` (one row per ticket sale)?",
        question: place({
          type: "choice",
          options: ["`price`, the amount paid", "`genre` of the film", "`weekday` of the show", "`film_title`"],
          answer: 0,
          feedback: { 1: "You group by genre; it describes the film. Dimension.", 2: "You slice by weekday. Put it in the day dimension.", 3: "A description of the film belongs to the film, not repeated on each ticket." },
          hint: "Which of these would you SUM?",
        }, 1),
        explanation: "Measures go in the fact. Anything you filter or group by describes a dimension and is stored once there.",
      },
      {
        kind: "question",
        title: "Design order",
        body: "Put the steps of designing a star schema in order.",
        question: { type: "order", items: ["Pick the business process (selling tickets)", "Declare the grain (one row per ticket sale)", "Choose the dimensions (film, day, screen)", "Choose the measures (price, quantity)"], hint: "You cannot choose dimensions until you know what one row is." },
        explanation: "The grain comes right after the process, because dimensions and measures must be true of that grain: a screen describes a ticket, a month's total does not.",
      },
      {
        kind: "question",
        title: "Group by the description",
        body: "Fill in the star query.",
        question: {
          type: "blanks",
          language: "sql",
          code: "SELECT d.genre, SUM(f.price) AS revenue\nFROM fact_ticket f\nJOIN dim_film d ON d.film_key = f.film_key\nGROUP BY {{0}};",
          answers: [["d.genre", "genre"]],
          options: ["d.genre", "f.price", "f.ticket", "d.film_key"],
          hint: "You want one row per genre.",
        },
        explanation: "The descriptive column from the dimension goes in `GROUP BY`; the measure from the fact is aggregated.",
      },
      {
        kind: "code",
        title: "Revenue by genre and weekday",
        body:
          "Tickets are sold in bundles, so the fact has a `qty`:\n\n" +
          txt(`
fact_ticket: ticket | film_key | day_key | qty | price
             1      | 1        | 1       | 2   | 9
             2      | 2        | 2       | 1   | 12
             3      | 1        | 2       | 3   | 12
             4      | 2        | 2       | 2   | 12
             5      | 3        | 1       | 1   | 10
`) + "\n" + txt(`
dim_film: film_key | genre      dim_day: day_key | weekday
          1        | scifi              1       | Fri
          2        | comedy             2       | Sat
          3        | horror
`) +
          "\n`price` is per ticket. Return `genre`, `weekday` and `revenue` (price times qty, added up), ordered by `genre`, then `weekday`.",
        language: "sql",
        setup: `CREATE TABLE dim_film (film_key INTEGER PRIMARY KEY, genre TEXT);
CREATE TABLE dim_day (day_key INTEGER PRIMARY KEY, weekday TEXT);
CREATE TABLE fact_ticket (ticket INTEGER PRIMARY KEY, film_key INTEGER, day_key INTEGER, qty INTEGER, price INTEGER);
INSERT INTO dim_film VALUES (1, 'scifi'), (2, 'comedy'), (3, 'horror');
INSERT INTO dim_day VALUES (1, 'Fri'), (2, 'Sat');
INSERT INTO fact_ticket VALUES (1, 1, 1, 2, 9), (2, 2, 2, 1, 12), (3, 1, 2, 3, 12), (4, 2, 2, 2, 12), (5, 3, 1, 1, 10);`,
        starter: "SELECT f.film_key AS genre, f.day_key AS weekday, SUM(f.price) AS revenue\nFROM fact_ticket f\nGROUP BY f.film_key, f.day_key;\n",
        solution: `SELECT fi.genre, d.weekday, SUM(f.price * f.qty) AS revenue
FROM fact_ticket f
JOIN dim_film fi ON fi.film_key = f.film_key
JOIN dim_day d ON d.day_key = f.day_key
GROUP BY fi.genre, d.weekday
ORDER BY fi.genre, d.weekday;
`,
        tests: [
          { id: "t1", description: "genre and weekday are the names, one row per pair", assertionCode: `assertEqual(rows.map((r) => [r.genre, r.weekday]), [["comedy", "Sat"], ["horror", "Fri"], ["scifi", "Fri"], ["scifi", "Sat"]], "Group by the genre and weekday from the dimensions. Expected comedy Sat, horror Fri, scifi Fri, scifi Sat");` + needsOrderBy("genre, weekday") },
          { id: "t2", description: "revenue counts the quantity", assertionCode: `assertEqual(rows.map((r) => r.revenue), [36, 10, 18, 36], "Revenue is price * qty added up: comedy Sat 12*1 + 12*2 = 36, scifi Sat 12*3 = 36. Adding only price ignores the bundles");` },
        ],
        hints: ["Join the fact to `dim_film` on `film_key` and to `dim_day` on `day_key`.", "Add up `f.price * f.qty`, not `f.price`."],
      },
      {
        kind: "recap",
        points: [
          "A **fact table** has one row per event at a declared grain and holds the measures you add up, plus a key per dimension.",
          "**Dimension tables** hold the descriptions you group and filter by, one row per film, day, customer.",
          "A **star schema** is a fact with one join to each dimension. A snowflake splits dimensions further and adds joins for little gain.",
          "Design order: process, grain, dimensions, measures. Add a date dimension so weekday and holidays are computed once.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 5. Kinds of fact tables ───────────────────────────────
  {
    id: "fnd-de-modeling-5-fact-kinds",
    title: "Kinds of fact tables",
    summary: "Transaction, periodic snapshot and accumulating snapshot: the three shapes a fact table takes, and when to use each.",
    minutes: 16,
    xp: 90,
    level: "Intermediate",
    steps: [
      {
        kind: "explain",
        title: "Events, levels and journeys",
        body:
          "A parcel warehouse scans a parcel each time something happens to it. Three questions need three shapes of fact table.\n\n" +
          "1. **Transaction fact**: one row per event, never changed after it is written. \"Parcel P1 was shipped on day 2.\" Best for counting and summing events, and the most detailed.\n2. **Periodic snapshot**: one row per thing per period, taking a photo at the end of each period. \"Stock of tea at the end of day 4.\" Use it for **levels** (stock, balances, headcount) that nothing records as an event, and where summing events from the beginning of time would be slow.\n3. **Accumulating snapshot**: one row per **journey**, with a column for each milestone, updated as the journey moves. \"Parcel P1: packed day 1, shipped day 2, delivered day 4.\" Use it to measure **time between steps**.\n\n" +
          "**Pitfalls:** do not add up a snapshot's levels across days (ten days of 5 in stock is not 50 items). And an accumulating row changes, so the load must update rows rather than only append.",
      },
      {
        kind: "question",
        title: "A parcel's row fills in",
        body: "Scans arrive one at a time. Watch the accumulating row for each parcel change, then predict where the next scan lands.",
        widget: {
          type: "iv-trace",
          props: {
            lang: "sql",
            title: "From scans to one row per parcel",
            frames: [
              {
                tables: {
                  tables: [
                    table("sc", "scans (transaction)", ["scan", "parcel", "step", "day"], [row("s1", 1, "P1", "packed", 1), row("s2", 2, "P2", "packed", 1)], "never updated"),
                    table("pf", "parcel_flow (accumulating)", ["parcel", "packed", "shipped", "delivered"], [row("pf1", "P1", 1, null, null), row("pf2", "P2", 1, null, null)], "one row per parcel"),
                  ],
                },
                note: "Each scan is a row in the transaction table. Each parcel also gets one row whose milestones start empty.",
              },
              {
                tables: {
                  rows: {
                    sc: [row("s1", 1, "P1", "packed", 1), row("s2", 2, "P2", "packed", 1), row("s3", 3, "P1", "shipped", 2)],
                    pf: [row("pf1", "P1", 1, 2, null), row("pf2", "P2", 1, null, null)],
                  },
                  roles: { swap: ["s3"] },
                  cells: [{ row: "pf1", col: "shipped", role: "swap" }],
                },
                note: "P1 is shipped on day 2. A scan row is appended, and P1's accumulating row has its `shipped` filled in.",
              },
              {
                tables: {
                  rows: {
                    sc: [row("s1", 1, "P1", "packed", 1), row("s2", 2, "P2", "packed", 1), row("s3", 3, "P1", "shipped", 2), row("s4", 4, "P1", "delivered", 4), row("s5", 5, "P2", "shipped", 3)],
                    pf: [row("pf1", "P1", 1, 2, 4), row("pf2", "P2", 1, null, null)],
                  },
                  roles: { swap: ["s5"] },
                  cells: [{ row: "pf1", col: "delivered", role: "swap" }],
                },
                note: "Two scans arrive: P1 delivered on day 4, and P2 shipped on day 3. P1's row is complete, and it took 3 days from packed to delivered.",
                pick: { prompt: "The new scan 5 says P2 was shipped. Which row of `parcel_flow` has to be **updated**? Tap it.", answer: "pf2" },
              },
              {
                tables: {
                  rows: { pf: [row("pf1", "P1", 1, 2, 4), row("pf2", "P2", 1, 3, null)] },
                  cells: [{ row: "pf2", col: "shipped", role: "swap" }],
                },
                note: "P2's `shipped` becomes 3. The scans stay as they are; only the accumulating row moves. `NULL` still means \"has not happened yet\".",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer the pick.", hint: "The scan names a parcel. Find that parcel's row in the lower table." },
        explanation: "The accumulating snapshot has one row per parcel, so a scan finds its parcel's row and fills the milestone. The transaction table only ever gains rows.",
      },
      {
        kind: "question",
        title: "Which shape?",
        body: "Finance wants the **balance of every account at the end of each day**. Nobody records \"the balance\" as an event. Which fact table fits?",
        question: place({ type: "choice", options: ["Periodic snapshot", "Transaction fact", "Accumulating snapshot", "A dimension table"], answer: 0, feedback: { 1: "It could be derived from transactions, but you would add up years of them for each query. A snapshot stores the level directly.", 2: "That is for a journey with milestones, one row per journey.", 3: "A dimension describes things. A balance is a measure that changes." }, hint: "The question is about a level at a moment, once per period." }, 0),
        explanation: "A level at the end of each period is exactly a periodic snapshot: one row per account per day.",
      },
      {
        kind: "question",
        title: "Time between steps",
        body: "You want the average number of days between **shipped** and **delivered**. Which table makes that easiest?",
        question: place({ type: "choice", options: ["Accumulating snapshot: subtract two columns", "The periodic snapshot of parcels per day", "A dimension of parcel colours", "None: it cannot be done"], answer: 0, feedback: { 1: "It shows counts per day, not each parcel's two dates.", 2: "A colour says nothing about timing.", 3: "From scans it is possible but needs a self-join; the accumulating row has both dates side by side." }, hint: "Where do the two dates sit in the same row?" }, 3),
        explanation: "`delivered - shipped` on one row. From transaction rows you would have to pair up two different rows for each parcel.",
      },
      {
        kind: "question",
        title: "How big is a snapshot?",
        body: "A periodic snapshot records the stock of **1,000 products** at the end of **every day for 30 days**, one row each, even when nothing moved. How many rows is that?",
        question: { type: "number", answer: 30000, hint: "One row per product per day." },
        explanation: "1,000 × 30 = 30,000. Snapshots grow with things × periods, whether or not anything changed. That is the price of a ready-made answer.",
      },
      {
        kind: "code",
        title: "Build a stock snapshot from movements",
        body:
          "`movements` records stock going in (+) and out (-):\n\n" +
          txt(`
movements: product | day | delta
           tea     | 1   | 10
           tea     | 1   | -3
           tea     | 2   | -2
           jam     | 1   | 5
           tea     | 4   | 6
           jam     | 4   | -5
`) +
          "\nBuild the periodic snapshot rows for the days that had movements: `product`, `day` and `stock`, the stock at the **end** of that day (all deltas up to and including it). One row per product per day, ordered by `product`, `day`. (A real snapshot would also fill the quiet days; here we keep it short.)",
        language: "sql",
        setup: `CREATE TABLE movements (product TEXT, day INTEGER, delta INTEGER);
INSERT INTO movements VALUES ('tea', 1, 10), ('tea', 1, -3), ('tea', 2, -2), ('jam', 1, 5), ('tea', 4, 6), ('jam', 4, -5);`,
        starter: "SELECT product, day, delta AS stock\nFROM movements\nORDER BY product, day;\n",
        solution: `WITH daily AS (
  SELECT product, day, SUM(delta) AS moved
  FROM movements
  GROUP BY product, day
)
SELECT product, day,
  SUM(moved) OVER (PARTITION BY product ORDER BY day) AS stock
FROM daily
ORDER BY product, day;
`,
        tests: [
          { id: "t1", description: "one row per product per day", assertionCode: `assertEqual(rows.map((r) => [r.product, r.day]), [["jam", 1], ["jam", 4], ["tea", 1], ["tea", 2], ["tea", 4]], "Expected jam 1, jam 4, tea 1, tea 2, tea 4: tea has two movements on day 1 but one row. Add them up per day first" ) ;` + needsOrderBy("product, day") },
          { id: "t2", description: "stock at the end of each day", assertionCode: `assertEqual(rows.map((r) => r.stock), [5, 0, 7, 5, 11], "End-of-day stock: jam 5 then 0; tea 10-3=7, then 5, then 11");` },
        ],
        hints: ["First collapse the movements to one row per product and day with `SUM(delta)`.", "Then a running total: `SUM(moved) OVER (PARTITION BY product ORDER BY day)`."],
      },
      {
        kind: "recap",
        points: [
          "**Transaction fact**: one immutable row per event. The detailed base for counts and sums.",
          "**Periodic snapshot**: one row per thing per period for levels (stock, balance). Never add a level up across periods.",
          "**Accumulating snapshot**: one row per journey with a column per milestone, updated as it progresses. Good for time between steps.",
          "A running total over daily changes turns movements into end-of-day levels. Collapse to the period first, or same-day rows repeat.",
        ],
      },
    ],
  },
];
