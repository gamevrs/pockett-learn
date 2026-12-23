import type { ConceptLesson } from "../../learn/types.ts";

const sql = (code: string) => "~~~sql\n" + code.trim() + "\n~~~";
const yaml = (code: string) => "~~~yaml\n" + code.trim() + "\n~~~";
const txt = (code: string) => "~~~text\n" + code.trim() + "\n~~~";
const sh = (code: string) => "~~~shell\n" + code.trim() + "\n~~~";

/** The refs of the bike-share project of lesson 2, the default project of the dbt-build simulator. */
const BIKE_REFS = `
stg_rides    source raw.rides
stg_docks    source raw.docks
stg_users    source raw.users
fct_rides    ref stg_rides, ref stg_docks
daily_rides  ref fct_rides
dim_users    ref stg_users
user_stats   ref fct_rides, ref dim_users
`;

const APPT_YAML = [
  "models:",
  "  - name: appointments",
  "    columns:",
  "      - name: appointment_id",
  "        data_tests: [unique, not_null]",
  "      - name: patient_id",
  "        data_tests: [not_null]",
  "      - name: status",
  "        data_tests:",
  "          - accepted_values:",
  "              arguments:",
  "                values: [new, done]",
];
const APPT_ROWS = [
  { id: "a1", cells: [101, "P7", "new"] },
  { id: "a2", cells: [102, "P9", "done"] },
  { id: "a3", cells: [102, "P9", "done"] },
  { id: "a4", cells: [103, null, "new"] },
  { id: "a5", cells: [104, "P2", "no_show"] },
];
const APPT_TABLE = { id: "t", title: "appointments", columns: ["appointment_id", "patient_id", "status"], rows: APPT_ROWS };

const SALES_MODEL = [
  "{% set channels = ['web', 'app', 'store'] %}",
  "select order_day,",
  "{% for c in channels %}",
  "  sum(case when channel = '{{ c }}'",
  "      then amount end) as {{ c }}_sales,",
  "{% endfor %}",
  "  sum(amount) as total",
  "from {{ ref('stg_sales') }}",
  "group by 1",
];
const CHANNELS = (marks: string[] = []) => ({
  tables: [{ id: "ch", title: "channels", sub: "the Jinja list", columns: ["pass", "c"], rows: [{ id: "c1", cells: [1, "web"] }, { id: "c2", cells: [2, "app"] }, { id: "c3", cells: [3, "store"] }] }],
  roles: { compare: marks },
});

const snap = (n: number, price: number, from: string, to: string | null) => ({ id: `s${n}`, cells: ["P1", price, from, to] });
const SNAP_COLS = ["id", "price", "valid_from", "valid_to"];
const SNAP_YAML = ["snapshots:", "  - name: product_prices", "    relation: source('shop', 'products')", "    config:", "      unique_key: id", "      strategy: timestamp", "      updated_at: updated_at"];

export const deDbtLessonsB: ConceptLesson[] = [
  // ─────────────────────────────── 5. Tests ───────────────────────────────
  {
    id: "fnd-de-dbt-5-tests",
    title: "Tests: data tests and unit tests",
    summary: "Generic and singular data tests check the data, unit tests check your logic, and a failure stops what depends on it.",
    minutes: 17,
    xp: 100,
    level: "Intermediate",
    steps: [
      {
        kind: "explain",
        title: "Two kinds of \"is it right?\"",
        body:
          "A clinic's `appointments` model feeds the front-desk screen. Two different things can be wrong with it: **the data** (an id repeated, a patient missing) or **your logic** (a bug in the SQL). dbt has a test for each.\n\n" +
          "**Data tests** run on the real table after it is built. Each one is a SELECT that returns the **bad rows**: zero rows means pass. There are two kinds:\n\n" +
          "- **Generic** tests you declare in YAML. Four ship with dbt: `unique`, `not_null`, `accepted_values` and `relationships` (a foreign key points at a real row).\n- **Singular** tests: one `.sql` file in `tests/` holding a SELECT that returns failing rows.\n\n" +
          yaml(`
models:
- name: appointments
  columns:
  - name: status
    data_tests:
    - accepted_values:
        arguments:
          values: [new, done]
        config:
          severity: warn
          where: created_on > '2026-01-01'
`) +
          "\nThe key is `data_tests` (older projects write `tests`; both work, but not in the same place). Inputs of a test go under `arguments` from dbt 1.10.5, and v2 requires it. Options like `severity` (`error` or `warn`) and `where` go under `config`.\n\n" +
          "**Unit tests** (dbt 1.8 and newer) run on **fixed rows you write in the YAML**, before the model is built. They check the SQL logic, such as a CASE expression or a join, with no real data:\n\n" +
          yaml(`
unit_tests:
  - name: test_cancelled_is_not_late
    model: fct_visits
    given:
      - input: ref('stg_visits')
        rows:
          - visit_id: 1
            status: cancelled
            minutes_late: 40
    expect:
      rows:
        - {visit_id: 1, is_late: false}
`) +
          "\nIn `dbt build` a model with unit tests runs them first, builds the model only if they pass, and then runs its data tests. A **failing test also skips everything downstream** of that model, so bad data does not spread.",
      },
      {
        kind: "question",
        title: "Which rows break which test?",
        body: "Four data tests are declared on the model. Step through, and answer when it stops.",
        widget: {
          type: "iv-trace",
          props: {
            lang: "yaml",
            title: "Four tests on appointments",
            frames: [
              { code: APPT_YAML, line: 7, tables: { tables: [APPT_TABLE] }, note: "`not_null` on `patient_id` becomes a SELECT of rows where `patient_id is null`.", pick: { prompt: "Which row will that test return? Tap it.", answer: "a4" } },
              { line: 7, tables: { roles: { removed: ["a4"] }, badges: { a4: "null" } }, note: "Appointment 103 has no patient. The test returns 1 row, so it **fails**." },
              { line: 5, tables: { roles: { removed: ["a2", "a3"] }, badges: { a2: "repeat", a3: "repeat" } }, note: "`unique` on `appointment_id` groups by id and keeps groups bigger than 1. Id 102 appears twice, so it fails." },
              { line: 5, tables: { roles: { swap: ["a1", "a2", "a3", "a4", "a5"] } }, note: "`not_null` on `appointment_id` finds no missing ids: it returns no rows and **passes**." },
              { line: 12, tables: { roles: { removed: ["a5"] }, badges: { a5: "bad" } }, note: "`accepted_values` allows only new and done. `no_show` is not in the list, so it fails." },
              { tables: { roles: { removed: ["a2", "a3", "a4", "a5"] } }, note: "4 tests ran: 1 passed and 3 failed. In `dbt build`, models that use `appointments` are now skipped." },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer the pick.", hint: "A `not_null` test looks for an empty value in that one column." },
        explanation: "Each test is a query that returns the offending rows, so the number of returned rows is the number of failures. The same idea powers singular tests: you write the SELECT yourself.",
      },
      {
        kind: "question",
        title: "A failure holds back the rest",
        body:
          "The refs of a bike-share project:\n\n" +
          txt(BIKE_REFS) +
          "\nA `unique` test on `stg_rides` fails with severity `error` during `dbt build`. How many models are skipped?",
        widget: { type: "viz-lab", props: { sim: "dbt-build", allow: ["build"], task: "Press **Build**: a test on `stg_rides` fails by default. Then try **A test fails (warn)**." }, live: true, after: true },
        question: { type: "number", answer: 3, hint: "Follow the arrows out of stg_rides. Models on other branches carry on." },
        explanation: "`fct_rides`, `daily_rides` and `user_stats` are skipped: each depends on `stg_rides`, directly or through another model. The user branch (`stg_users`, `dim_users`) and `stg_docks` build normally. With severity `warn`, nothing would be skipped.",
      },
      {
        kind: "question",
        title: "Unit test or data test?",
        body: "A new CASE expression decides whether a visit counts as \"late\". You want to be sure it is right for a cancelled visit that was 40 minutes late, before any real data is loaded. Which test?",
        question: {
          type: "choice",
          options: ["A unit test with exact input rows and the expected output", "A `not_null` test on the `is_late` column", "A `relationships` test to the patients model", "An `accepted_values` test on `status`"],
          answer: 0,
          feedback: { 1: "That only proves `is_late` is filled in, not that it is right.", 2: "That checks a foreign key in real data, not the CASE logic.", 3: "That checks the values stored, not what the expression does to a specific case." },
          hint: "Which test lets you choose the input rows yourself?",
        },
        explanation: "Data tests look at what is actually in the table. A unit test feeds the model a few rows you invented and compares the output with the rows you expect, so it can check a case that real data may not contain yet.",
      },
      {
        kind: "question",
        title: "Fill in the unit test",
        body: "Write the unit test for the model `fct_visits`: given one input row from `stg_visits`, expect one output row.",
        question: {
          type: "blanks",
          language: "yaml",
          code: `unit_tests:
  - name: test_late_flag
    model: ___
    given:
      - input: ___('stg_visits')
        rows:
          - visit_id: 1
            minutes_late: 20
    ___:
      rows:
        - {visit_id: 1, is_late: true}`,
          answers: [["fct_visits"], ["ref"], ["expect"]],
          options: ["fct_visits", "stg_visits", "ref", "source", "expect", "given"],
          hint: "`model` names the model under test, `input` names what it reads, and the last key holds the output you want.",
        },
        explanation: "`model` is the model being tested, each `input` is a `ref()` or `source()` it reads, and `expect` holds the rows it must return. Unit tests do not replace data tests: they check logic on static input, not the real data.",
      },
      {
        kind: "code",
        title: "Write a singular test",
        body:
          "A singular test is one SELECT that returns **failing rows**. A visit is broken if its patient does not exist in `patients`, or if it **ended before it started**. A visit still in progress has no `ended_at` (NULL), and one that ended in the same minute it started is fine. Return the `visit_id` of every broken visit. A plain SQL engine runs this; in dbt the file would be `tests/assert_visits_are_sane.sql`.",
        language: "sql",
        setup: `CREATE TABLE patients (patient_id TEXT);
INSERT INTO patients VALUES ('p1'), ('p2');
CREATE TABLE visits (visit_id INTEGER, patient_id TEXT, started_at TEXT, ended_at TEXT);
INSERT INTO visits VALUES (1, 'p1', '09:00', '09:30'), (2, 'p2', '10:00', '09:45'), (3, 'p9', '11:00', '11:20'), (4, 'p1', '12:00', NULL), (5, 'p2', '13:00', '13:00');`,
        starter: `select visit_id
from visits
where 1 = 0;
`,
        solution: `select v.visit_id
from visits v
left join patients p on p.patient_id = v.patient_id
where p.patient_id is null
   or v.ended_at < v.started_at;
`,
        tests: [
          { id: "t1", description: "returns exactly the broken visits", assertionCode: `assertEqual(rows.map((r) => r.visit_id).sort(), [2, 3], "Visit 2 ends before it starts and visit 3 has no patient. Those are the only two broken visits");` },
          { id: "t2", description: "open and instant visits pass", assertionCode: `assert(rows.length > 0, "The test must return the broken visits (2 and 3)");\nassert(!rows.some((r) => r.visit_id === 4 || r.visit_id === 5), "Visit 4 is still open (NULL end) and visit 5 ends when it starts: both are fine");` },
          { id: "t3", description: "an unknown patient is caught", assertionCode: `assert(rows.some((r) => r.visit_id === 3), "Visit 3 belongs to patient p9, who is not in patients. An inner join would drop it: use a left join and look for the missing match");` },
        ],
        hints: ["Join to `patients` with a LEFT JOIN, so a visit without a patient is kept and its patient columns are NULL.", "A NULL `ended_at` makes the comparison unknown, so it is not returned. That is what you want here."],
      },
      {
        kind: "recap",
        points: [
          "A **data test** is a SELECT that returns the bad rows: zero rows means pass. Generic tests go in YAML under `data_tests`, singular ones are `.sql` files in `tests/`.",
          "The built-in generic tests are `unique`, `not_null`, `accepted_values` and `relationships`. Test inputs go under `arguments`, options such as `severity` and `where` under `config`.",
          "A **unit test** checks your SQL logic on rows you write, before the model is built (dbt 1.8 and newer). It does not replace data tests.",
          "In `dbt build` a failing test skips the models downstream of it. A test with `severity: warn` reports but does not block.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 6. Jinja and macros ───────────────────────────────
  {
    id: "fnd-de-dbt-6-jinja-macros",
    title: "Jinja and macros",
    summary: "A templating step that runs before the SQL is sent: loops, variables and reusable macros, and what they compile to.",
    minutes: 16,
    xp: 90,
    level: "Advanced",
    steps: [
      {
        kind: "explain",
        title: "Text that writes SQL",
        body:
          "A ticketing company wants one column per sales channel: web, app, store. Writing three nearly identical `sum(case when …)` lines is easy; writing thirty, and keeping them in sync, is not. dbt files can use **Jinja**, a templating language that **writes the SQL for you before it is sent**:\n\n" +
          "- `{{ … }}` is an **expression**. It prints a value or calls a function such as `ref`.\n- `{% … %}` is a **statement**: `set`, `for`, `if`, `macro`. It prints nothing.\n- `{# … #}` is a **comment**. It is removed completely.\n\n" +
          "The order matters: dbt renders the Jinja first, which gives plain SQL, and **only then** does the warehouse see anything. The compiled SQL is saved in `target/compiled/`; look there when a model misbehaves.\n\n" +
          "A **macro** is a reusable function written in Jinja, defined in a `.sql` file under `macros/`:\n\n" +
          sql(`
{% macro minutes_to_hours(
    col, places=1
) %}
  round({{ col }} / 60.0, {{ places }})
{% endmacro %}

-- in a model:
select {{ minutes_to_hours(
    'duration_min'
) }} as hours
`) +
          "\nTwo traps. String arguments need quotes inside `{{ }}`; without them Jinja looks for a variable and finds nothing. And the SQL comment `--` is **not** a Jinja comment: the Jinja inside it still runs. dbt's own advice is to favour readability over avoiding every repeated line.",
      },
      {
        kind: "question",
        title: "Watch the loop",
        body: "Step through how the loop writes the query. Answer when it stops.",
        widget: {
          type: "iv-trace",
          props: {
            lang: "sql",
            title: "models/sales_by_channel.sql",
            frames: [
              { code: SALES_MODEL, line: 3, tables: CHANNELS(["c1"]), note: "Pass 1: `{{ c }}` stands for **web**, so lines 4 and 5 are written once with that name." },
              { code: SALES_MODEL, line: 3, tables: CHANNELS(), note: "Pass 2 starts. The loop picks the next item of the list.", pick: { prompt: "What does `{{ c }}` stand for in this pass? Tap it.", answer: "c2" } },
              { code: SALES_MODEL, line: 4, tables: CHANNELS(["c2"]), note: "`{{ c }}` is **app**: the text becomes `channel = 'app'` and the column name `app_sales`." },
              { code: SALES_MODEL, line: 4, tables: CHANNELS(["c3"]), note: "Pass 3 does the same for **store**. The list is finished, so the loop ends." },
              {
                code: ["select order_day,", "  sum(case when channel = 'web'", "      then amount end) as web_sales,", "  sum(case when channel = 'app'", "      then amount end) as app_sales,", "  sum(case when channel = 'store'", "      then amount end) as store_sales,", "  sum(amount) as total", "from analytics.stg_sales", "group by 1"],
                line: 1,
                tables: CHANNELS(),
                note: "This is what the warehouse receives: plain SQL, with `ref` replaced by a table name. Adding a fourth channel to the list adds a fourth column.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer the pick.", hint: "The loop goes through the list in order: web, app, store." },
        explanation: "The Jinja never reaches the warehouse. It is a text generator: the loop runs three times and prints three blocks of SQL.",
      },
      {
        kind: "question",
        title: "When does Jinja run?",
        body: "Which sentence about Jinja in a dbt model is true?",
        question: {
          type: "choice",
          options: ["The warehouse runs the Jinja while the query executes", "dbt renders it to plain SQL first, then sends that SQL", "It runs after the rows come back, to format them", "It only runs when a dashboard reads the model"],
          answer: 1,
          feedback: { 0: "The warehouse only understands SQL. It never sees a `{% for %}`.", 2: "Jinja has nothing to do with the result rows. It produces the query text.", 3: "Rendering happens in dbt at compile time, once per run." },
          hint: "What would the warehouse say if it received `{% for c in channels %}`?",
        },
        explanation: "Rendering is a text step on dbt's side. That is also why a loop like this one cannot see your rows: it writes the query before the query runs. (A macro can first ask the warehouse something with `run_query`.)",
      },
      {
        kind: "question",
        title: "How many columns?",
        body: "The `channels` list grows to **4** names. The query still starts with `select order_day,` and ends with `sum(amount) as total`. How many columns does the compiled SELECT return?",
        question: { type: "number", answer: 6, hint: "One column for the day, one per channel, and the total." },
        explanation: "1 (`order_day`) + 4 channels + 1 (`total`) = 6. The loop body adds one column per list item.",
      },
      {
        kind: "question",
        title: "A comment that vanishes",
        body: "You want to keep an old line in the file for later, but it must not run and must not count as a dependency. Which one leaves **nothing** behind?",
        question: {
          type: "choice",
          options: ["`-- from {{ ref('old_orders') }}`", "`{# from {{ ref('old_orders') }} #}`", "`/* from {{ ref('old_orders') }} */`", "`// from {{ ref('old_orders') }}`"],
          answer: 1,
          feedback: {
            0: "A `--` comment is SQL. Jinja still runs inside it, so the ref is resolved and the dependency is recorded.",
            2: "Also a SQL comment: Jinja still renders the ref inside it.",
            3: "`//` means nothing to Jinja, so the ref is still rendered. In most warehouses it is not a SQL comment either, and the query fails.",
          },
          hint: "Only one of them is a Jinja comment, removed before anything else happens.",
        },
        explanation: "`{# … #}` is removed during rendering, so the ref inside is never evaluated. SQL comments survive rendering, and the Jinja inside them still executes.",
      },
      {
        kind: "question",
        title: "Define and call a macro",
        body: "Complete the macro and its call.",
        question: {
          type: "blanks",
          language: "sql",
          code: `{% ___ minutes_to_hours(
    col, places=1
) %}
  round({{ col }} / 60.0, {{ places }})
{% ___ %}

select {{ ___(
    'duration_min'
) }} as hours
from {{ ref('stg_calls') }}`,
          answers: [["macro"], ["endmacro"], ["minutes_to_hours"]],
          options: ["macro", "endmacro", "minutes_to_hours", "set", "endfor", "ref"],
          hint: "A definition opens with a keyword and closes with `end` plus the same keyword; the call uses the macro's name.",
        },
        explanation: "The definition lives in `macros/`, the call prints the compiled expression: `round(duration_min / 60.0, 1)`. The quotes around `duration_min` matter, because it is a text argument and not a Jinja variable.",
      },
      {
        kind: "code",
        title: "Write what the loop compiles to",
        body:
          "Here is the data behind the loop: `stg_sales(order_day, channel, amount)`. Write the SQL that the model compiles to for the list `['web', 'app', 'store']`: `order_day`, then `web_sales`, `app_sales` and `store_sales` (0 when there were none), and `total`, the sum of **all** sales of the day, including channels that are not in the list. One row per day, any order. A plain SQL engine runs it.",
        language: "sql",
        setup: `CREATE TABLE stg_sales (order_day TEXT, channel TEXT, amount INTEGER);
INSERT INTO stg_sales VALUES ('2026-03-01', 'web', 10), ('2026-03-01', 'app', 5), ('2026-03-01', 'kiosk', 3), ('2026-03-02', 'store', 8), ('2026-03-02', 'web', 4), ('2026-03-02', 'web', 6);`,
        starter: `select order_day, sum(amount) as total
from stg_sales
group by order_day;
`,
        solution: `select order_day,
  sum(case when channel = 'web' then amount else 0 end) as web_sales,
  sum(case when channel = 'app' then amount else 0 end) as app_sales,
  sum(case when channel = 'store' then amount else 0 end) as store_sales,
  sum(amount) as total
from stg_sales
group by order_day;
`,
        tests: [
          { id: "t1", description: "one column per channel", assertionCode: `const cols = Object.keys(rows[0] ?? {});\nassertEqual(cols, ["order_day", "web_sales", "app_sales", "store_sales", "total"], "The columns should be order_day, web_sales, app_sales, store_sales, total, in that order");` },
          { id: "t2", description: "channel sums", assertionCode: `const by = Object.fromEntries(rows.map((r) => [r.order_day, [r.web_sales ?? 0, r.app_sales ?? 0, r.store_sales ?? 0]]));\nassertEqual(by, { "2026-03-01": [10, 5, 0], "2026-03-02": [10, 0, 8] }, "03-01: web 10, app 5, store 0. 03-02: web 4 + 6 = 10, app 0, store 8");` },
          { id: "t3", description: "total counts every channel", assertionCode: `assert(rows.length > 0 && "web_sales" in rows[0], "Add the channel columns first");\nconst t = Object.fromEntries(rows.map((r) => [r.order_day, r.total]));\nassertEqual(t, { "2026-03-01": 18, "2026-03-02": 18 }, "total is the sum of every sale of the day: 03-01 has a 3 from the 'kiosk' channel, which is not in the list, so web + app + store would give 15");` },
        ],
        hints: ["Each channel column is `sum(case when channel = '…' then amount else 0 end)`.", "`total` is `sum(amount)` over all rows, not the sum of your three new columns."],
      },
      {
        kind: "recap",
        points: [
          "Jinja is a text step: `{{ }}` prints, `{% %}` does things (`set`, `for`, `if`, `macro`), `{# #}` is a comment that disappears.",
          "dbt renders the Jinja first and sends only **plain SQL**. The result is saved in `target/compiled/`.",
          "A **macro** is a function in a `.sql` file under `macros/`. Text arguments need quotes in `{{ }}`.",
          "A `--` comment is still SQL: the Jinja inside it still runs. Use `{# #}` to switch code off.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 7. Snapshots, seeds and docs ───────────────────────────────
  {
    id: "fnd-de-dbt-7-snapshots-seeds-docs",
    title: "Snapshots, seeds and docs",
    summary: "Keep the history of rows that get overwritten, load small CSV lookups, and describe every model.",
    minutes: 17,
    xp: 100,
    level: "Advanced",
    steps: [
      {
        kind: "explain",
        title: "Remembering what was overwritten",
        body:
          "A shop's `products` table holds the **current** price. When the price changes, the old value is gone, so a report for last month would use today's price. A dbt **snapshot** records those changes: each run compares the source with its own table and keeps one row per version, with the period it was valid. (If you have read the modeling module, this is a slowly changing dimension of type 2, built for you.)\n\n" +
          yaml(`
snapshots:
  - name: product_prices
    relation: source('shop', 'products')
    config:
      unique_key: id
      strategy: timestamp
      updated_at: updated_at
`) +
          "\n- `unique_key` says which rows are \"the same product\".\n- Strategy **timestamp** trusts a column the source updates on every change. Strategy **check** compares the values of `check_cols` instead, for sources without such a column.\n- dbt adds `dbt_valid_from` and `dbt_valid_to`. The current row has `dbt_valid_to` = NULL, or the date you set with `dbt_valid_to_current`.\n- `hard_deletes` decides what happens to rows that disappear from the source: `ignore` (the default), `invalidate`, or `new_record`.\n\n" +
          "YAML-configured snapshots are the style from dbt 1.9; older projects wrote a `{% snapshot %}` block in a `.sql` file. You run them with `dbt snapshot`, usually on a schedule. **A snapshot only sees the source at the moment it runs.**\n\n" +
          "Two smaller tools live beside models. **Seeds** are small CSV files in `seeds/` that `dbt seed` loads as tables: good for stable lookups like country codes, wrong for big or private data. **Docs** come from the `description:` fields in your YAML; `dbt docs generate` builds a site with the lineage graph.",
      },
      {
        kind: "question",
        title: "Three snapshot runs",
        body: "Follow the price of one product through three snapshot runs. Answer when it stops.",
        widget: {
          type: "iv-trace",
          props: {
            lang: "yaml",
            title: "product_prices snapshot",
            frames: [
              {
                code: SNAP_YAML,
                line: 6,
                tables: {
                  tables: [
                    { id: "src", title: "products", sub: "source", columns: ["id", "price", "updated_at"], rows: [{ id: "p1", cells: ["P1", 10, "03-01"] }] },
                    { id: "snap", title: "product_prices", sub: "snapshot", columns: SNAP_COLS, rows: [snap(1, 10, "03-01", null)] },
                  ],
                  roles: { swap: ["s1"] },
                },
                note: "Run 1 (1 March): the product is new to the snapshot, so it gets a row that is valid from its `updated_at`, with no end.",
              },
              {
                tables: { rows: { src: [{ id: "p1", cells: ["P1", 12, "03-02"] }] }, roles: { swap: ["p1"] } },
                note: "The shop changes the price to 12 on 2 March. The snapshot has not run yet.",
                pick: { prompt: "Run 2 sees the new `updated_at`. Which snapshot row gets an end date? Tap it.", answer: "s1" },
              },
              {
                tables: { rows: { snap: [snap(1, 10, "03-01", "03-02"), snap(2, 12, "03-02", null)] }, roles: { swap: ["s2"] }, done: ["s1"] },
                note: "The old row is closed on 03-02, the day the new version began, and a new current row starts. Both periods are now answerable.",
              },
              {
                tables: { rows: { src: [{ id: "p1", cells: ["P1", 18, "03-04"] }] }, roles: { swap: ["p1"] } },
                note: "On 3 March the price goes to 15. On 4 March it goes to 18. Nobody ran the snapshot in between, and the source keeps only the latest value.",
              },
              {
                tables: { rows: { snap: [snap(1, 10, "03-01", "03-02"), snap(2, 12, "03-02", "03-04"), snap(3, 18, "03-04", null)] }, roles: { swap: ["s3"] }, done: ["s1", "s2"] },
                note: "Run 3 (5 March) closes the 12 and adds the 18. There is no row for 15: the snapshot cannot record what it never saw.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer the pick.", hint: "Only one snapshot row is current, and it holds the old price." },
        explanation: "A snapshot closes the current row when the source's `updated_at` moves on, and opens a new one. History is as fine as your schedule.",
      },
      {
        kind: "question",
        title: "Two changes, one run",
        body: "A price is changed twice between two snapshot runs (10 to 15 to 18). How many **new** rows does the next run add to the snapshot?",
        question: { type: "number", answer: 1, hint: "The snapshot compares the source with its own table, once per run." },
        explanation: "One. The run sees 18 against a stored 10 and records that single change. The 15 is lost for good, so run snapshots more often than the data changes, and prefer sources that keep their own history.",
      },
      {
        kind: "question",
        title: "What belongs in seeds/?",
        body: "Which file is a good fit for `seeds/`, loaded with `dbt seed`?",
        question: {
          type: "choice",
          options: ["`region_codes.csv`: a 12-row table mapping codes to region names", "`orders_export.csv`: 4 million raw orders from the shop's database", "`customers.csv`: names and emails of real customers", "`passwords.csv`: staff logins for the dashboards"],
          answer: 0,
          feedback: { 1: "Loading large files with seeds is not performant. That is raw data for an ingestion tool.", 2: "Seeds live in Git, where personal data does not belong.", 3: "Never. Secrets and personal data stay out of the repository." },
          hint: "Seeds are small, static and safe to keep in version control.",
        },
        explanation: "Seeds suit small data that changes rarely and is fine to review in a pull request, such as lookup tables. Big or sensitive data is loaded by other tools.",
      },
      {
        kind: "question",
        title: "Configure the snapshot",
        body: "The `products` table has an `updated_at` column that the shop updates on every change. Finish the snapshot.",
        question: {
          type: "blanks",
          language: "yaml",
          code: `snapshots:
  - name: product_prices
    relation: source('shop', 'products')
    config:
      unique_key: ___
      strategy: ___
      updated_at: ___`,
          answers: [["id"], ["timestamp"], ["updated_at"]],
          options: ["id", "price", "timestamp", "check", "updated_at", "dbt_valid_from"],
          hint: "The key names the product. The strategy that trusts a change-time column is the one named after time.",
        },
        explanation: "`unique_key` matches rows across runs, `timestamp` compares `updated_at` and `updated_at` names the column. For a source without such a column you would use `strategy: check` with `check_cols`.",
      },
      {
        kind: "code",
        title: "What was the price on 2 March?",
        body:
          "Here is the snapshot table `product_prices_snapshot` with its `dbt_valid_from` and `dbt_valid_to` columns. Each version is valid from `dbt_valid_from` **up to, but not including,** `dbt_valid_to`. Write a query that returns `id` and `price` of every product **as of `2026-03-02`**, one row per product. A product that did not exist yet on that date must not appear. Row order does not matter.",
        language: "sql",
        setup: `CREATE TABLE product_prices_snapshot (id TEXT, price INTEGER, dbt_valid_from TEXT, dbt_valid_to TEXT);
INSERT INTO product_prices_snapshot VALUES ('P1', 10, '2026-03-01', '2026-03-02'), ('P1', 12, '2026-03-02', '2026-03-04'), ('P1', 18, '2026-03-04', NULL), ('P2', 5, '2026-03-01', NULL), ('P3', 7, '2026-03-03', NULL);`,
        starter: `select id, price
from product_prices_snapshot;
`,
        solution: `select id, price
from product_prices_snapshot
where dbt_valid_from <= '2026-03-02'
  and (dbt_valid_to > '2026-03-02' or dbt_valid_to is null);
`,
        tests: [
          { id: "t1", description: "the price of each product on that day", assertionCode: `const got = Object.fromEntries(rows.map((r) => [r.id, r.price]));\nassertEqual(got, { P1: 12, P2: 5 }, "On 2 March P1 costs 12 (the 10 ended that day) and P2 costs 5");` },
          { id: "t2", description: "one row per product", assertionCode: `assert(rows.length === 2, "Expected one row each for P1 and P2. A version that ends on 2 March is no longer valid on 2 March: dbt_valid_to is excluded");` },
          { id: "t3", description: "a later product is not there yet", assertionCode: `assert(rows.length > 0 && !rows.some((r) => r.id === "P3"), "P3 starts on 3 March, so it should not appear for 2 March");` },
        ],
        hints: ["A version is valid when `dbt_valid_from <= date` and the date is before `dbt_valid_to`.", "The current version has `dbt_valid_to` NULL, so check for NULL as well."],
      },
      {
        kind: "recap",
        points: [
          "A **snapshot** keeps one row per version of a changing source row, with `dbt_valid_from` and `dbt_valid_to` (NULL, or your chosen date, for the current one).",
          "Configure it in YAML: `unique_key`, `strategy` (`timestamp` with `updated_at`, or `check` with `check_cols`) and `hard_deletes`.",
          "It only sees the source when `dbt snapshot` runs: two changes between runs leave one new row.",
          "An as-of query uses `valid_from <= d` and `d < valid_to` (or NULL). **Seeds** are small CSVs for stable lookups; **docs** come from `description:` fields.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 8. Shipping dbt ───────────────────────────────
  {
    id: "fnd-de-dbt-8-shipping",
    title: "Shipping dbt: environments, CI and slim builds",
    summary: "Dev, CI and prod schemas, state:modified with defer for fast pull-request checks, and what changes from dbt v1 to v2.",
    minutes: 19,
    xp: 120,
    level: "Professional",
    steps: [
      {
        kind: "explain",
        title: "Test on a pull request without rebuilding the world",
        body:
          "A newsroom's analytics project has hundreds of models. When Maya opens a pull request that changes one of them, checking it by rebuilding everything would take hours and cost money. dbt solves this with **environments** and **state**.\n\n" +
          "**Environments.** The same code runs against different **targets**: `dev` (a developer's laptop, with a personal schema such as `dbt_maya`), `ci` (one temporary schema per pull request) and `prod`. On the command line the targets live in `profiles.yml`. A model's schema is the target schema, plus a custom schema if you set one: by default `dbt_maya` and `+schema: marketing` give `dbt_maya_marketing`. A common custom rule uses the custom schema alone in production and the personal schema everywhere else.\n\n" +
          "**State.** Every run writes `manifest.json`, a description of the whole project. Keep production's manifest, and later runs can compare themselves with it:\n\n" +
          sh(`
dbt build \\
  --select "state:modified+" \\
  --defer \\
  --state prod-artifacts
`) +
          "\n- `state:modified` is every **new** node, plus every node whose definition changed (SQL or config, or a macro it uses). Changing only `tags` or `meta` does not count.\n- The `+` adds everything downstream, because a changed model can break its children.\n- `--defer` fixes the missing parents: a model you did **not** select is read from the manifest's environment (production) if it does not exist in your schema. Ephemeral models are never deferred. `--favor-state` prefers the manifest's version even when your schema has one.\n\n" +
          "This is the **slim CI** pattern. Use `state:modified` for pull requests and merges, not for scheduled production runs: it detects code changes, never data changes, and it would build nothing on a quiet day.",
      },
      {
        kind: "question",
        title: "Which models does CI read from prod?",
        body:
          "The bike-share project again:\n\n" +
          txt(BIKE_REFS) +
          "\nA pull request edits only `fct_rides`. CI runs `dbt build --select state:modified+ --defer --state prod-artifacts` into an empty schema. How many different **models** does it read from production?\n\nPredict first. Then try it in the simulator that appears: type `fct_rides` under **Changed models**, use the selector `state:modified+`, tick **Defer to prod** and press **Build**.",
        widget: { type: "viz-lab", props: { sim: "dbt-build", allow: ["build"], task: "Changed models: `fct_rides`. Selector: `state:modified+`. Pick **nothing** under *Something breaks in*, then compare with and without **Defer to prod**." }, live: true, after: true },
        question: { type: "number", answer: 3, hint: "Selected: fct_rides and its descendants. Count the parent models of those that are not selected. Sources do not count." },
        explanation: "Selected: `fct_rides`, `daily_rides` and `user_stats`. Their unselected parent models are `stg_rides` and `stg_docks` (for fct_rides) and `dim_users` (for user_stats): 3. Without `--defer`, `fct_rides` would look for them in the empty CI schema and fail, and its children would be skipped.",
      },
      {
        kind: "question",
        title: "Comparing two manifests",
        body: "Maya's pull request edits `fct_rides` and adds a new model `rides_hour` that refs it. Follow how dbt decides what to build.",
        widget: {
          type: "iv-trace",
          props: {
            title: "state:modified+",
            frames: [
              {
                tables: {
                  tables: [
                    { id: "prod", title: "prod manifest", columns: ["model", "checksum"], rows: [{ id: "p1", cells: ["stg_rides", "a1"] }, { id: "p2", cells: ["fct_rides", "b2"] }, { id: "p3", cells: ["daily_rides", "c3"] }] },
                    { id: "pr", title: "PR manifest", columns: ["model", "checksum"], rows: [{ id: "r1", cells: ["stg_rides", "a1"] }, { id: "r2", cells: ["fct_rides", "b9"] }, { id: "r3", cells: ["daily_rides", "c3"] }, { id: "r4", cells: ["rides_hour", "d4"] }] },
                  ],
                },
                note: "dbt compares the project in the PR with the manifest saved from the last production run, model by model.",
                pick: { prompt: "One model in the PR has no row in the prod manifest at all. dbt still counts it as modified. Tap it.", answer: "r4" },
              },
              {
                tables: { roles: { swap: ["r2", "r4"] }, badges: { r2: "edited", r4: "new" } },
                note: "`state:modified` is every new model plus every model whose checksum changed: `fct_rides` and `rides_hour`.",
              },
              {
                tables: {
                  tables: [
                    { id: "prod", title: "prod manifest", columns: ["model", "checksum"], rows: [{ id: "p1", cells: ["stg_rides", "a1"] }, { id: "p2", cells: ["fct_rides", "b2"] }, { id: "p3", cells: ["daily_rides", "c3"] }] },
                    { id: "pr", title: "PR manifest", columns: ["model", "checksum"], rows: [{ id: "r1", cells: ["stg_rides", "a1"] }, { id: "r2", cells: ["fct_rides", "b9"] }, { id: "r3", cells: ["daily_rides", "c3"] }, { id: "r4", cells: ["rides_hour", "d4"] }] },
                  ],
                  roles: { found: ["r2", "r3", "r4"] },
                  done: ["r1"],
                  badges: { r2: "edited", r3: "child", r4: "new" },
                },
                note: "The `+` adds children: `daily_rides` refs `fct_rides`, so it is rebuilt too. `stg_rides` is untouched and is not built.",
              },
              {
                tables: { roles: { found: ["r2", "r3", "r4"], pivot: ["r1"] }, badges: { r1: "prod", r2: "edited", r3: "child", r4: "new" } },
                note: "`fct_rides` reads `stg_rides`, which is neither selected nor in the CI schema. With `--defer`, that ref points at production's `stg_rides`.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer the pick.", hint: "Look at the model that appears only in the PR column." },
        explanation: "A new node is \"modified\" because it is different from anything in the state. Build selects 3 models, reads one from production, and leaves every other model alone.",
      },
      {
        kind: "question",
        title: "Which schema?",
        body: "Maya's target schema is `dbt_maya`. A model has `+schema: marketing`, and the project uses dbt's default `generate_schema_name`. Where does the model go?",
        question: {
          type: "choice",
          options: ["`marketing`", "`dbt_maya`", "`dbt_maya_marketing`", "`analytics_marketing`"],
          answer: 2,
          feedback: { 0: "That is a common production setup, but it needs a custom `generate_schema_name`. The default would let every developer overwrite each other.", 1: "That ignores the custom schema, which only a customised macro does.", 3: "`analytics` would only appear if the target schema were `analytics`." },
          hint: "The default joins the target schema and the custom schema with an underscore.",
        },
        explanation: "The default is `<target_schema>_<custom_schema>`. Every developer therefore gets their own copy of each custom schema, and nobody overwrites anybody. Production can use a macro that drops the prefix.",
      },
      {
        kind: "question",
        title: "dbt v1 and dbt v2",
        body: "Two major versions of dbt are in use: **v1** (written in Python, long known as dbt Core) and **v2** (written in Rust, first announced as the Fusion engine). Today `pip install dbt` gives you v2. Which statement is true?",
        question: {
          type: "choice",
          options: ["v2 can check SQL before it runs, and is stricter about YAML keys", "v2 needs every model rewritten in Rust", "`state:modified` and `--defer` only work in v1", "v1 parses SQL itself, so it checks column types without a warehouse"],
          answer: 0,
          feedback: { 1: "Models stay SQL, Jinja and YAML. Only the program that runs them changed.", 2: "Both write a compatible manifest, so state and defer work across the two.", 3: "That is v2's static analysis. v1 renders the SQL as text and lets the warehouse find the errors." },
          hint: "One of the two versions understands SQL itself instead of only filling in templates.",
        },
        explanation: "dbt v2 is a single Rust program, with no Python needed. It understands SQL ahead of time (static analysis), reports misspelled configs and missing macros at parse time, and drops features that v1 had deprecated. v1 is still supported, and v2 does not have every adapter yet. Check the current docs before you choose. Older articles say *dbt Core* and *Fusion* for v1 and v2.",
      },
      {
        kind: "question",
        title: "The CI command",
        body: "Complete the slim CI command.",
        question: {
          type: "blanks",
          language: "shell",
          code: `dbt build \\
  --select ___ \\
  --___ \\
  --state prod-artifacts`,
          answers: [["state:modified+", "\"state:modified+\""], ["defer"]],
          options: ["state:modified", "state:modified+", "defer", "full-refresh", "exclude", "favor-state"],
          hint: "Select what changed plus what depends on it, and read unselected parents from the other environment.",
        },
        explanation: "`state:modified+` picks the changed models and their descendants, `--defer` points unselected refs at production, and `--state` says where the production manifest is.",
      },
      {
        kind: "code",
        title: "The idea behind state:modified+",
        body:
          "dbt does not run in your browser. This step is the **idea** of `state:modified+`, written in plain Python. Write `slim_selection(prod, pr, edges)`:\n\n- `prod` and `pr` map each model name to its checksum, for the production manifest and the pull request.\n- `edges` lists `(parent, child)` pairs of the PR project.\n\nReturn a sorted list of the models to build: every model that is **new or has a different checksum**, plus **all of their descendants**. A model that exists only in `prod` is gone, and is ignored.",
        language: "python",
        starter: `def slim_selection(prod, pr, edges):
    # 1. which models are new or changed?
    # 2. add everything downstream of them
    return None
`,
        solution: `def slim_selection(prod, pr, edges):
    children = {}
    for parent, child in edges:
        children.setdefault(parent, []).append(child)
    modified = [m for m, c in pr.items() if prod.get(m) != c]
    picked = set(modified)
    stack = list(modified)
    while stack:
        m = stack.pop()
        for c in children.get(m, []):
            if c not in picked:
                picked.add(c)
                stack.append(c)
    return sorted(picked)
`,
        tests: [
          { id: "t1", description: "a changed model and everything below it", assertionCode: `_r = slim_selection({"a": 1, "b": 1, "c": 1, "d": 1}, {"a": 1, "b": 2, "c": 1, "d": 1}, [("a", "b"), ("b", "c"), ("c", "d")])\nassert _r == ["b", "c", "d"], f"b changed, so b and its children c and d are built, but not its parent a. Got {_r}"` },
          { id: "t2", description: "a new model counts as modified", assertionCode: `_r = slim_selection({"a": 1}, {"a": 1, "n": 5}, [("a", "n")])\nassert _r == ["n"], f"n is not in the production manifest, so it is modified. a is unchanged. Got {_r}"` },
          { id: "t3", description: "siblings and parents stay out", assertionCode: `_r = slim_selection({"a": 1, "b": 1, "c": 1}, {"a": 1, "b": 2, "c": 1}, [("a", "b"), ("a", "c")])\nassert _r == ["b"], f"only b changed, and it has no children: a and c are not built. Got {_r}"` },
          { id: "t4", description: "each model once, sorted", assertionCode: `_r = slim_selection({"a": 1, "b": 1, "c": 1, "d": 1}, {"a": 2, "b": 1, "c": 1, "d": 1}, [("a", "b"), ("a", "c"), ("b", "d"), ("c", "d")])\nassert _r == ["a", "b", "c", "d"], f"d is reached through b and c but is built once. Expected a sorted list, got {_r}"` },
          { id: "t5", description: "removed models and no changes", assertionCode: `_r = slim_selection({"a": 1, "z": 1}, {"a": 1}, [])\nassert _r == [], f"z exists only in prod (it was deleted) and a is unchanged, so there is nothing to build. Got {_r}"` },
        ],
        hints: ["A model is modified when \`prod.get(name) != checksum\`. A name missing from \`prod\` gives None, which differs from any checksum.", "Walk down from the modified models with a stack and a set of models already picked, so a diamond does not add a model twice."],
      },
      {
        kind: "recap",
        points: [
          "The same code runs against **targets**: dev (a personal schema), CI (one schema per pull request) and prod. Schema = target schema, plus `_custom` by default.",
          "`state:modified` compares the project with a saved `manifest.json`: new nodes plus changed ones (tags and meta do not count). A `+` adds descendants.",
          "`--defer --state <dir>` reads unselected parents from the other environment, so a PR build only builds what it changed.",
          "Use state selection for CI and merge jobs, not for scheduled production builds. It sees code changes, not data changes.",
          "dbt v1 (Python, long known as dbt Core) and dbt v2 (Rust, first announced as Fusion) read the same kind of project. v2 adds static analysis and is stricter, and the two share a compatible manifest.",
        ],
      },
    ],
  },
];
