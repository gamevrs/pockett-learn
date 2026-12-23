import type { ConceptLesson } from "../../learn/types.ts";

const sql = (code: string) => "~~~sql\n" + code.trim() + "\n~~~";
const yaml = (code: string) => "~~~yaml\n" + code.trim() + "\n~~~";
const txt = (code: string) => "~~~text\n" + code.replace(/^\n+|\s+$/g, "") + "\n~~~";

/** Rows of the library's raw_loans table in the trace of lesson 1. */
const loan = (n: number, member: string, due: string, back: string | null) => ({ id: `l${n}`, cells: [n, member, due, back] });
const LOANS = [loan(1, "ana", "03-01", "03-02"), loan(2, "bo", "03-05", null), loan(3, "cy", "03-12", null), loan(4, "dee", "03-08", "03-07"), loan(5, "ed", "03-20", null)];
const LOAN_COLS = ["loan_id", "member", "due_on", "returned_on"];

/** The refs of the bike-share project, the default project of the dbt-build simulator. */
const BIKE_REFS = `
stg_rides    source raw.rides
stg_docks    source raw.docks
stg_users    source raw.users
fct_rides    ref stg_rides, ref stg_docks
daily_rides  ref fct_rides
dim_users    ref stg_users
user_stats   ref fct_rides, ref dim_users
`;

export const deDbtLessonsA: ConceptLesson[] = [
  // ─────────────────────────────── 1. What dbt does ───────────────────────────────
  {
    id: "fnd-de-dbt-1-what-dbt-does",
    title: "What dbt does",
    summary: "dbt turns SELECT statements in files into tables and views, in the right order, with tests.",
    minutes: 12,
    xp: 70,
    level: "Beginner",
    steps: [
      {
        kind: "explain",
        title: "A cookbook for the warehouse",
        body:
          "A library keeps its loans in a database. Another tool copies those rows into the data warehouse every night, as they are: messy, one table per app table. Nobody can answer \"who has overdue books?\" from them without writing a careful query.\n\n" +
          "**dbt** (data build tool) is for the next step, the **T** in ELT: it **transforms data that is already in the warehouse**. You write each transformation as one `SELECT` in its own `.sql` file. That file is a **model**. dbt does the rest:\n\n" +
          "- wraps the SELECT in `create view` or `create table`,\n- works out which model needs which, and runs them **parents first**,\n- runs **tests** you declare, and builds documentation from the same files.\n\n" +
          "dbt does not move data out of the warehouse, and it does not load it either. The warehouse runs every query; dbt only sends the right SQL in the right order. Your whole project is plain text, so it lives in Git and gets reviewed like code.\n\n" +
          txt(`
loans_project/
  dbt_project.yml     settings
  models/
    overdue_loans.sql   one model
    schema.yml          docs, tests
`) +
          "\n`dbt build` runs the models and their tests together. dbt has two major versions in use today: v1 (written in Python, long known as dbt Core) and v2 (written in Rust, first announced as the Fusion engine). They read the same kind of project. The last lesson of this module compares them.",
      },
      {
        kind: "question",
        title: "From a file to a view",
        body: "Step through what dbt does with one model. When it stops, tap the answer.",
        widget: {
          type: "iv-trace",
          props: {
            lang: "sql",
            title: "models/overdue_loans.sql",
            frames: [
              {
                code: ["select loan_id, member, due_on", "from raw_loans", "where returned_on is null", "  and due_on < '2026-03-10'"],
                line: 3,
                tables: { tables: [{ id: "raw", title: "raw_loans", sub: "loaded by another tool", columns: LOAN_COLS, rows: LOANS }] },
                note: "A model is one SELECT in a file. This one lists loans that are still out and were due before today, 10 March.",
                pick: { prompt: "Only one loan is overdue. Tap its row.", answer: "l2" },
              },
              {
                code: ["create view analytics.overdue_loans as (", "  select loan_id, member, due_on", "  from raw_loans", "  where returned_on is null", "    and due_on < '2026-03-10'", ");"],
                line: 1,
                tables: {
                  tables: [
                    { id: "raw", title: "raw_loans", sub: "loaded by another tool", columns: LOAN_COLS, rows: LOANS },
                    { id: "view", title: "overdue_loans", sub: "view", columns: ["loan_id", "member", "due_on"], rows: [{ id: "o2", cells: [2, "bo", "03-05"] }] },
                  ],
                  roles: { swap: ["o2"] },
                },
                note: "dbt wraps your SELECT in `create view`. You never write that line yourself, and you can change it to `create table` by changing one setting.",
              },
              {
                code: ["select loan_id", "from analytics.overdue_loans", "group by loan_id", "having count(*) > 1"],
                line: 4,
                note: "Then the tests you declared run. `unique` on `loan_id` is also a SELECT. It looks for repeated ids, and it **passes when it returns no rows**. Here it returns none.",
              },
              {
                code: ["create view analytics.overdue_loans as (", "  select loan_id, member, due_on", "  from raw_loans", "  where returned_on is null", "    and due_on < '2026-03-10'", ");"],
                line: 1,
                tables: {
                  rows: {
                    raw: [...LOANS, loan(6, "fay", "03-09", null)],
                    view: [
                      { id: "o2", cells: [2, "bo", "03-05"] },
                      { id: "o6", cells: [6, "fay", "03-09"] },
                    ],
                  },
                  roles: { swap: ["o6"] },
                  badges: { l6: "new" },
                },
                note: "Tomorrow a new late loan lands (loan 6). A view stores no rows: it runs its SELECT every time someone reads it, so fay shows up with no rebuild.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer the pick.", hint: "Overdue means not returned yet (`returned_on` is empty) and due before 10 March." },
        explanation: "Loan 2 is out and due on 5 March. Loan 3 and 5 are still out but not due yet; loans 1 and 4 are back. The SELECT is the model, and dbt supplies the `create view` around it.",
      },
      {
        kind: "question",
        title: "Which job is dbt's?",
        body: "A teammate says \"dbt will get our loan data into the warehouse\". Which sentence describes what dbt really does?",
        question: {
          type: "choice",
          options: ["It copies rows from the app's database into the warehouse", "It runs your SELECT statements inside the warehouse, in order", "It stores the tables on dbt's servers and queries them there", "It translates your SQL into Python so it runs faster"],
          answer: 1,
          feedback: {
            0: "That is extract and load, which another tool does. dbt starts after the raw tables exist.",
            2: "The tables live in your own warehouse. dbt only sends it SQL.",
            3: "There is no translation: the warehouse runs the SQL you wrote.",
          },
          hint: "dbt is the T in ELT. Where does the data already sit when dbt starts?",
        },
        explanation: "dbt transforms data that is already in your warehouse. It compiles your project to SQL, sends it to the warehouse in dependency order, and checks the results with tests.",
      },
      {
        kind: "question",
        title: "A dbt run, in order",
        body: "Put the steps of `dbt build` in the order they happen.",
        question: {
          type: "order",
          items: ["Read the project files and find every ref", "Work out which model must be built before which", "Wrap a model's SELECT in create view or create table", "Send that statement to the warehouse", "Run that model's tests, before its children start"],
          hint: "dbt cannot run a model before it knows what the model depends on.",
        },
        explanation: "dbt first learns the dependencies, because the run order comes from them. Only then does it go through the models, parents first. For each one it generates the `create` statement, sends it, and runs that model's tests before any child is built.",
      },
      {
        kind: "question",
        title: "The line dbt adds",
        body: "Fill in the statement dbt sends to the warehouse for the model.",
        question: {
          type: "blanks",
          language: "sql",
          code: `___ view analytics.overdue_loans ___ (
  select loan_id, member, due_on
  from raw_loans
  where returned_on is null
);`,
          answers: [["create"], ["as"]],
          options: ["create", "as", "select", "drop", "with", "insert"],
          hint: "It makes a new view, and the view is defined as the SELECT in parentheses.",
        },
        explanation: "`create view … as (select …)`. A view is a saved query: the model's SELECT is the whole definition, so dbt only has to add the name and the wrapper.",
      },
      {
        kind: "code",
        title: "Write the model",
        body:
          "Here the model you write is just the SELECT that dbt would wrap. The table `raw_loans` exists. Write the SQL of a model called `overdue_by_member`: for every member with at least one **overdue** loan (still out, and due **before** `2026-03-10`) return `member` and `overdue_count`. Row order does not matter.\n\n" +
          "This browser runs a plain SQL engine, not dbt: you write the SQL that dbt would send, and the lesson checks its result.",
        language: "sql",
        setup: `CREATE TABLE raw_loans (loan_id INTEGER, member TEXT, due_on TEXT, returned_on TEXT);
INSERT INTO raw_loans VALUES (1, 'ana', '2026-03-01', '2026-03-02'), (2, 'bo', '2026-03-05', NULL), (3, 'cy', '2026-03-12', NULL), (4, 'dee', '2026-03-08', '2026-03-07'), (5, 'bo', '2026-03-02', NULL), (6, 'ana', '2026-03-09', NULL), (7, 'ed', '2026-03-10', NULL), (8, 'ana', '2026-03-03', '2026-03-04');`,
        starter: `select member, count(*) as overdue_count
from raw_loans
group by member;
`,
        solution: `select member, count(*) as overdue_count
from raw_loans
where returned_on is null
  and due_on < '2026-03-10'
group by member;
`,
        tests: [
          { id: "t1", description: "members with overdue loans", assertionCode: `const got = rows.map((r) => r.member + ":" + r.overdue_count).sort();\nassertEqual(got, ["ana:1", "bo:2"], "Expected ana:1 and bo:2. Count only loans that are still out and due before 2026-03-10");` },
          { id: "t2", description: "returned loans do not count", assertionCode: `const ana = rows.find((r) => r.member === "ana");\nassert(ana !== undefined && ana.overdue_count === 1, "ana has 3 loans but only loan 6 is overdue: 1 and 8 came back (returned_on is not empty)");` },
          { id: "t3", description: "due today is not overdue", assertionCode: `assert(!rows.some((r) => r.member === "ed"), "ed's loan is due on 2026-03-10, today. It is overdue only after that day, so use <, not <=");\nassert(!rows.some((r) => r.member === "cy"), "cy's loan is not due yet");` },
        ],
        hints: ["A loan that is out has `returned_on IS NULL`. Comparing with `= NULL` never matches.", "Filter with WHERE first, then GROUP BY member and COUNT(*)."],
      },
      {
        kind: "recap",
        points: [
          "dbt is the **T** of ELT: it transforms data already in the warehouse. Another tool loads it.",
          "A **model** is one SELECT in a `.sql` file. dbt wraps it in `create view` or `create table`.",
          "dbt finds which model needs which, builds **parents first**, and runs **tests** you declare. A test passes when its query returns no rows.",
          "The warehouse does all the work, and the whole project is text you keep in Git.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 2. Models, sources and ref ───────────────────────────────
  {
    id: "fnd-de-dbt-2-models-sources-ref",
    title: "Models, sources and ref",
    summary: "source() and ref() name your tables, record who depends on whom, and give dbt its run order.",
    minutes: 15,
    xp: 80,
    level: "Beginner",
    steps: [
      {
        kind: "explain",
        title: "Never type a table name",
        body:
          "A bike-share company has raw tables for rides, docks and users. Ana and Raj both work on the same dbt project. If a model said `from analytics.stg_rides`, Ana's test run would read, and build on top of, **production** tables. So dbt gives you two functions instead of table names:\n\n" +
          "- `{{ source('raw', 'rides') }}` points at a raw table that another tool loads. You declare it once in YAML.\n- `{{ ref('stg_rides') }}` points at another **model** in the project.\n\n" +
          yaml(`
sources:
  - name: raw
    tables:
      - name: rides
      - name: docks
`) +
          "\nThe `{{ … }}` parts are Jinja, a templating language that dbt fills in before the SQL is sent (lesson 6). Each call does two jobs:\n\n1. **It writes the right name.** In Ana's dev run `ref('stg_rides')` becomes her own schema, say `dbt_ana.stg_rides`; in the production job it becomes `analytics.stg_rides`. The schema comes from the *target* the run uses.\n2. **It records a dependency.** From all the refs dbt draws the **DAG** (a graph with arrows and no loops) and builds models parents first. A project whose refs make a loop is refused.\n\n" +
          "Teams often name layers by prefix: `stg_` cleans one source table, `fct_` and `dim_` model facts and dimensions, and later models build reports from those. That is a habit, not a rule dbt enforces.",
      },
      {
        kind: "question",
        title: "Which table does ref read?",
        body: "Two copies of `stg_rides` exist. Step through, and answer when it stops.",
        widget: {
          type: "iv-trace",
          props: {
            lang: "sql",
            title: "One ref, two environments",
            frames: [
              {
                code: ["select dock_id, sum(minutes) as minutes", "from {{ ref('stg_rides') }}", "group by dock_id"],
                line: 2,
                tables: {
                  tables: [
                    {
                      id: "rel",
                      title: "tables in the warehouse",
                      columns: ["schema", "table"],
                      rows: [
                        { id: "dev", cells: ["dbt_ana", "stg_rides"] },
                        { id: "prod", cells: ["analytics", "stg_rides"] },
                      ],
                    },
                  ],
                },
                note: "Ana runs `dbt run` on her laptop. Her target schema is `dbt_ana`; the production job's is `analytics`.",
                pick: { prompt: "Which `stg_rides` does Ana's run read? Tap its row.", answer: "dev" },
              },
              {
                code: ["select dock_id, sum(minutes) as minutes", "from dbt_ana.stg_rides", "group by dock_id"],
                line: 2,
                tables: { roles: { swap: ["dev"] } },
                note: "dbt swaps the ref for the name in Ana's own schema. Production is not touched.",
              },
              {
                code: ["select dock_id, sum(minutes) as minutes", "from analytics.stg_rides", "group by dock_id"],
                line: 2,
                tables: { roles: { swap: ["prod"] } },
                note: "The same file, run by the production job, compiles to the production name. Nobody edited the SQL.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer the pick.", hint: "The schema comes from the target of the run, and Ana's target is her own schema." },
        explanation: "`ref` looks up the model in the current target. The file is identical in every environment, so a developer can test changes safely and the same code goes to production.",
      },
      {
        kind: "question",
        title: "What can only start after fct_rides?",
        body:
          "The project's refs:\n\n" +
          txt(BIKE_REFS) +
          "\nWhich models have to wait until `fct_rides` has finished? Pick all of them, then watch the build.",
        widget: { type: "viz-lab", props: { sim: "dbt-build", allow: ["build"], task: "Press **Build** and follow the order. Sources are the `raw_` boxes: dbt reads them, it does not build them." }, live: true, after: true },
        question: {
          type: "choice",
          options: ["stg_docks", "daily_rides", "dim_users", "user_stats"],
          answer: [1, 3],
          feedback: { 0: "`stg_docks` is a parent of `fct_rides`, so it runs before it.", 2: "`dim_users` depends only on `stg_users`. It can run before, after or at the same time." },
          hint: "Follow the arrows out of fct_rides: which models ref it, directly or through another model?",
        },
        explanation: "`daily_rides` refs it directly, and `user_stats` too. `dim_users` is on a separate branch, so with several threads it can run at the same time as `fct_rides`.",
      },
      {
        kind: "question",
        title: "Select with a plus",
        body:
          "`dbt build --select +fct_rides` builds a model **and everything upstream of it** (a `+` after the name would add everything downstream). The same project:\n\n" +
          txt(BIKE_REFS) +
          "\nHow many **models** does the command build? Sources are not built.",
        widget: { type: "viz-lab", props: { sim: "dbt-build", allow: ["select"], task: "Type `+fct_rides` as the selector, press **Select**, and count." }, live: true, after: true },
        question: { type: "number", answer: 3, hint: "List the nodes upstream of fct_rides, then leave out the ones that start with raw_." },
        explanation: "`+fct_rides` picks `fct_rides`, `stg_rides`, `stg_docks` and the two sources behind them: 5 nodes, of which 3 are models. The sources already exist in the warehouse.",
      },
      {
        kind: "question",
        title: "Name the function",
        body: "A model joins a staging model to a raw table. Fill in the two function names.",
        question: {
          type: "blanks",
          language: "sql",
          code: `select r.ride_id, d.dock_name
from {{ ___('stg_rides') }} r
join {{ ___('raw', 'docks') }} d
  on d.dock_id = r.dock_id`,
          answers: [["ref"], ["source"]],
          options: ["ref", "source", "this", "config", "var"],
          hint: "One names another model in this project; the other names a raw table declared in a sources YAML.",
        },
        explanation: "`ref` takes one name, a model. `source` takes two, the source and the table. Both put an arrow in the DAG, so dbt builds `stg_rides` before this model.",
      },
      {
        kind: "question",
        title: "Why not just write the table name?",
        body: "A colleague proposes replacing every `ref('stg_rides')` with `analytics.stg_rides`: \"it is shorter, and it works\". What goes wrong?",
        question: {
          type: "choice",
          options: ["It runs slower, because the warehouse cannot cache plain names", "dbt refuses plain table names and the project fails to parse", "Dev runs read production tables, and dbt loses the build order", "The model can no longer be tested with data tests"],
          answer: 2,
          feedback: { 0: "Speed is not the issue: the SQL is the same.", 1: "dbt accepts it, which is the trap. It just cannot see what you meant.", 3: "Tests still work. What breaks is the environment switch and the run order." },
          hint: "Think about the two jobs of ref: the name per environment, and the arrow in the DAG.",
        },
        explanation: "A hard-coded name is plain text to dbt. It will not change per environment, and no arrow is drawn, so dbt may build this model before the table it reads exists.",
      },
      {
        kind: "code",
        title: "Write the compiled SQL",
        body:
          "The model `dock_minutes` is: `from {{ ref('stg_docks') }} d left join {{ ref('stg_rides') }} r on r.dock_id = d.dock_id`. Both staging models already exist as tables. Write the SQL it compiles to: `dock_name` and `total_minutes` (the sum of ride minutes) for **every** dock. A dock nobody used shows `0`, not NULL. Row order does not matter.\n\nA plain SQL engine runs this: you write what dbt would send after replacing the refs.",
        language: "sql",
        setup: `CREATE TABLE stg_docks (dock_id INTEGER, dock_name TEXT);
INSERT INTO stg_docks VALUES (1, 'Pier'), (2, 'Mill'), (3, 'Park');
CREATE TABLE stg_rides (ride_id INTEGER, dock_id INTEGER, minutes INTEGER);
INSERT INTO stg_rides VALUES (1, 1, 12), (2, 1, 8), (3, 2, 30), (4, 2, 9), (5, 1, 15);`,
        starter: `select d.dock_name, sum(r.minutes) as total_minutes
from stg_docks d
join stg_rides r on r.dock_id = d.dock_id
group by d.dock_name;
`,
        solution: `select d.dock_name, coalesce(sum(r.minutes), 0) as total_minutes
from stg_docks d
left join stg_rides r on r.dock_id = d.dock_id
group by d.dock_name;
`,
        tests: [
          { id: "t1", description: "totals per dock", assertionCode: `const got = Object.fromEntries(rows.map((r) => [r.dock_name, r.total_minutes]));\nassertEqual(got, { Pier: 35, Mill: 39, Park: 0 }, "Pier is 12 + 8 + 15 = 35, Mill is 30 + 9 = 39, and Park has no rides, so 0");` },
          { id: "t2", description: "every dock appears", assertionCode: `assert(rows.length === 3, "There are 3 docks, so 3 rows. A dock with no rides still needs a row (a left join keeps it)");` },
          { id: "t3", description: "an unused dock is 0, not NULL", assertionCode: `const park = rows.find((r) => r.dock_name === "Park");\nassert(park !== undefined && park.total_minutes === 0, "Park has no rides: total_minutes should be 0. SUM of nothing is NULL, so wrap it in COALESCE");` },
        ],
        hints: ["Start from the docks and LEFT JOIN the rides, so a dock without rides is kept with NULLs.", "`SUM` over no rows is NULL. `COALESCE(x, 0)` turns it into 0."],
      },
      {
        kind: "recap",
        points: [
          "`source('raw', 'rides')` names a table loaded by another tool; declare it once in YAML. `ref('model')` names another model.",
          "Each call writes the right schema for the **target** (dev, CI or prod) and adds an **arrow** to the DAG.",
          "dbt builds parents first, and may run independent branches at the same time. A loop of refs is refused.",
          "`--select +model` adds everything upstream, `model+` everything downstream. Sources are read, never built.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 3. Materializations ───────────────────────────────
  {
    id: "fnd-de-dbt-3-materializations",
    title: "Materializations: view, table, ephemeral",
    summary: "How a model is stored decides who pays: every reader, every build, or nobody at all.",
    minutes: 14,
    xp: 80,
    level: "Intermediate",
    steps: [
      {
        kind: "explain",
        title: "Pay at read time or at build time",
        body:
          "A cinema has a `tickets` table. A model counts tickets per film. dbt can store that result in different ways, called **materializations**. They trade freshness against speed:\n\n" +
          "- **`view`** (the default): `create view`, a saved query. The cost lands on every reader, every time.\n- **`table`**: `create table as`, which stores the rows. The cost lands on the build, and rows go stale until the next run.\n- **`incremental`**: adds or updates only new rows (next lesson). The cost lands on the build, but a smaller one.\n- **`ephemeral`**: stores nothing; pastes the SELECT into models that use it as a CTE. The cost lands on whoever uses it.\n\n" +
          "(Databases also offer *materialized views*, which the warehouse refreshes by itself. dbt can manage those on some platforms.)\n\nYou set it in three places, and the most specific wins:\n\n" +
          yaml(`
# dbt_project.yml: for whole folders
models:
  cinema:
    staging:
      +materialized: view
    marts:
      +materialized: table
`) +
          "\nor in the model file with `{{ config(materialized='table') }}`, or in a `config:` block in the model's YAML. A common path: start with views, move a model to a table when readers wait too long, and to incremental when rebuilding the table takes too long.\n\n**Ephemeral caveats:** you cannot select from it directly, it cannot be used in `run-operation` macros, and many of them make errors hard to debug. Use it for light cleanup used by one or two models.",
      },
      {
        kind: "question",
        title: "Which one is stale?",
        body: "The same SELECT is saved as a view and as a table. A new ticket arrives. Step through, and answer when it stops.",
        widget: {
          type: "iv-trace",
          props: {
            lang: "sql",
            title: "films_sold: a view and a table",
            frames: [
              {
                code: ["select film, count(*) as sold", "from tickets", "group by film"],
                line: 1,
                tables: {
                  tables: [
                    { id: "src", title: "tickets", columns: ["id", "film"], rows: [{ id: "k1", cells: [1, "Dune"] }, { id: "k2", cells: [2, "Dune"] }, { id: "k3", cells: [3, "Heat"] }] },
                    { id: "view", title: "films_view", sub: "view", columns: ["film", "sold"], rows: [{ id: "v1", cells: ["Dune", 2] }, { id: "v2", cells: ["Heat", 1] }] },
                    { id: "table", title: "films_table", sub: "table", columns: ["film", "sold"], rows: [{ id: "t1", cells: ["Dune", 2] }, { id: "t2", cells: ["Heat", 1] }] },
                  ],
                },
                note: "Both were built a moment ago, so both say Dune 2, Heat 1. The table holds stored rows. The view holds only the query.",
              },
              {
                tables: {
                  rows: { src: [{ id: "k1", cells: [1, "Dune"] }, { id: "k2", cells: [2, "Dune"] }, { id: "k3", cells: [3, "Heat"] }, { id: "k4", cells: [4, "Dune"] }] },
                  badges: { k4: "new" },
                },
                note: "A third Dune ticket is sold. dbt has not run again.",
                pick: { prompt: "Someone now reads both. Which row will **still** show the old count? Tap it.", answer: "t1" },
              },
              {
                tables: {
                  rows: { view: [{ id: "v1", cells: ["Dune", 3] }, { id: "v2", cells: ["Heat", 1] }] },
                  cells: [{ row: "v1", col: "sold", role: "swap" }],
                  badges: { t1: "stale" },
                },
                note: "Reading the view ran its SELECT on the current tickets: Dune 3. The table still returns the rows stored at the last build, until `dbt run` rebuilds it.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer the pick.", hint: "Which of the two stores rows, and which one stores only the question?" },
        explanation: "A view is always current but repeats the work for each reader. A table answers instantly but only knows what the last build saw. Choosing is choosing who waits: the reader, or the data.",
      },
      {
        kind: "question",
        title: "Pick the materialization",
        body: "`stg_tickets` only renames three columns. It is used by exactly one other model, nobody queries it directly, and the team wants **no extra object** in the warehouse for it. Which materialization fits?",
        question: {
          type: "choice",
          options: ["ephemeral", "table", "incremental", "view"],
          answer: 0,
          feedback: { 1: "A table works, but you would store a copy of the data just to rename columns.", 2: "Incremental is for big models that take too long to rebuild. A rename is not that.", 3: "A view is a common choice for a rename, but it is an object in the warehouse, and the team wants none." },
          hint: "Which one leaves nothing in the warehouse?",
        },
        explanation: "Ephemeral fits light, early steps used by one or two models and never queried directly: the SELECT is pasted into the model that uses it. (Without the wish for no extra object, a plain view would be just as reasonable.)",
      },
      {
        kind: "question",
        title: "Slow dashboards",
        body: "A dashboard reads `film_stats`, a view on `films_clean`, a view on `tickets_clean`, a view on 400 million raw tickets. Every refresh takes minutes. What is the simplest fix?",
        question: {
          type: "choice",
          options: ["Add `unique` tests on every model", "Make `film_stats` a table, so it is computed once per build", "Make every view ephemeral, so nothing is stored", "Run `dbt run` every second"],
          answer: 1,
          feedback: { 0: "Tests check data. They do not speed up a query.", 2: "An ephemeral model is not in the warehouse at all, so the dashboard would have nothing to read. The work would not shrink either.", 3: "That would rerun everything constantly, and the readers would still wait on the views between runs." },
          hint: "Where does the work happen each time a dashboard refreshes?",
        },
        explanation: "A stack of views re-runs every layer for each reader. Storing the result at the top (a table, or incremental when the build gets slow) moves that work to the scheduled build.",
      },
      {
        kind: "question",
        title: "Objects created",
        body: "`paid_tickets` is **ephemeral** and three models use it. How many tables or views does dbt create in the warehouse for `paid_tickets` itself?",
        question: { type: "number", answer: 0, hint: "An ephemeral model is pasted into the models that ref it, as a CTE." },
        explanation: "None. Each of the three models gets the SELECT as a CTE (dbt names it `__dbt__cte__paid_tickets`). The warehouse never sees an object with that name.",
      },
      {
        kind: "question",
        title: "Folder defaults",
        body: "Staging models are cheap renames, so they should be stored as nothing heavier than a saved query. Marts are read by dashboards all day, so their rows should be stored. Fill in the project file.",
        question: {
          type: "blanks",
          language: "yaml",
          code: `models:
  cinema:
    staging:
      +materialized: ___
    marts:
      +materialized: ___`,
          answers: [["view"], ["table"]],
          options: ["view", "table", "incremental", "ephemeral"],
          hint: "Which one saves the query, and which one saves the rows?",
        },
        explanation: "`+materialized` under a folder name sets the default for every model in it. A single model can still override it with its own config.",
      },
      {
        kind: "code",
        title: "Paste the ephemeral model in",
        body:
          "`paid_tickets` is ephemeral: `select * from tickets where status = 'paid'`. The model `film_revenue` is `select film, sum(price) as revenue from {{ ref('paid_tickets') }} group by film`.\n\nWrite the SQL dbt sends for `film_revenue`: there is **no** `paid_tickets` table, so the logic must be inside your query. Return `film` and `revenue`. Row order does not matter. (A plain SQL engine runs it; dbt's name for the pasted CTE would be `__dbt__cte__paid_tickets`.)",
        language: "sql",
        setup: `CREATE TABLE tickets (ticket_id INTEGER, film TEXT, price INTEGER, status TEXT);
INSERT INTO tickets VALUES (1, 'Dune', 12, 'paid'), (2, 'Dune', 12, 'paid'), (3, 'Dune', 12, 'refunded'), (4, 'Heat', 10, 'paid'), (5, 'Heat', 10, 'refunded'), (6, 'Alien', 9, 'paid'), (7, 'Alien', 9, 'paid'), (8, 'Alien', 9, 'paid'), (9, 'Cats', 9, 'refunded');`,
        starter: `select film, sum(price) as revenue
from tickets
group by film;
`,
        solution: `with __dbt__cte__paid_tickets as (
  select * from tickets where status = 'paid'
)
select film, sum(price) as revenue
from __dbt__cte__paid_tickets
group by film;
`,
        tests: [
          { id: "t1", description: "revenue of paid tickets", assertionCode: `const got = Object.fromEntries(rows.map((r) => [r.film, r.revenue]));\nassertEqual(got, { Dune: 24, Heat: 10, Alien: 27 }, "Only paid tickets count: Dune 2 x 12, Heat 1 x 10, Alien 3 x 9");` },
          { id: "t2", description: "refunded-only film is absent", assertionCode: `assert(!rows.some((r) => r.film === "Cats"), "Cats has only a refunded ticket, so it has no paid tickets and must not appear");` },
        ],
        hints: ["Put the filter `status = 'paid'` in a `WITH paid_tickets AS (…)` before the main SELECT.", "The refunded tickets must be filtered out **before** the sum, not subtracted afterwards."],
      },
      {
        kind: "recap",
        points: [
          "A **view** stores the query (always fresh, each reader pays). A **table** stores the rows (fast, stale until the next run).",
          "**Incremental** updates only new rows; **ephemeral** stores nothing and is pasted into its users as a CTE.",
          "Default is `view`. Set `+materialized` for a folder in `dbt_project.yml`, or `config()` in one model.",
          "Start light, and move a model to a heavier materialization only when readers or builds get too slow.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 4. Incremental models ───────────────────────────────
  {
    id: "fnd-de-dbt-4-incremental",
    title: "Incremental models",
    summary: "Process only new rows with is_incremental(), a unique_key and a strategy, and handle late data.",
    minutes: 17,
    xp: 100,
    level: "Intermediate",
    steps: [
      {
        kind: "explain",
        title: "Do only the new work",
        body:
          "A smart thermostat sends a reading every few minutes, and `daily_kwh` adds them up per day. Rebuilding the whole table each night re-reads years of data to add one day. An **incremental** model builds the table once, then each run **adds or updates only the recent rows**.\n\n" +
          sql(`
{{ config(
    materialized='incremental',
    unique_key='day'
) }}

select day, sum(kwh) as kwh
from {{ ref('stg_readings') }}
{% if is_incremental() %}
  where day >= (
    select max(day) from {{ this }}
  )
{% endif %}
group by day
`) +
          "\n- `{{ this }}` is the model's own table.\n- `is_incremental()` is true when **all three** hold: the table already exists, you did **not** pass `--full-refresh`, and the model is configured `incremental`. The first run is therefore a full build; later runs apply the `where`.\n- The SQL must be valid both ways. `--full-refresh` drops the table and rebuilds everything.\n\n" +
          "The filter uses `>=`, not `>`. The latest day may have been only partly loaded when the last run happened, and its late readings must be counted. Re-selecting that day means it comes out **twice** unless the model knows which rows to replace. That is the job of `unique_key`: rows whose key already exists are updated instead of added. Without a key, most adapters simply append.\n\n" +
          "The **incremental strategy** decides how the rows are written: `append` (just insert), `merge` (update matching keys, insert the rest), `delete+insert` (delete matching keys, then insert), `insert_overwrite` (replace whole partitions) and `microbatch` (time slices). Which of them exist depends on the adapter. Check the support table in dbt's docs for yours.",
      },
      {
        kind: "question",
        title: "Late readings, twice",
        body: "Follow the second run of the model. Answer when it stops.",
        widget: {
          type: "iv-trace",
          props: {
            lang: "sql",
            title: "daily_kwh, run 2",
            frames: [
              {
                code: ["select day, sum(kwh) as kwh", "from raw_readings", "where day >= (select max(day)", "              from daily_kwh)", "group by day"],
                line: 1,
                tables: {
                  tables: [
                    { id: "raw", title: "raw_readings", columns: ["id", "day", "kwh"], rows: [{ id: "r1", cells: [1, "03-01", 2] }, { id: "r2", cells: [2, "03-01", 3] }, { id: "r3", cells: [3, "03-02", 4] }] },
                    { id: "out", title: "daily_kwh", sub: "the target", columns: ["day", "kwh"], rows: [{ id: "d1", cells: ["03-01", 5] }, { id: "d2", cells: ["03-02", 4] }] },
                  ],
                },
                note: "Run 1 built everything: 03-01 is 2 + 3 = 5, and 03-02 had only one reading so far, 4.",
              },
              {
                tables: {
                  rows: { raw: [{ id: "r1", cells: [1, "03-01", 2] }, { id: "r2", cells: [2, "03-01", 3] }, { id: "r3", cells: [3, "03-02", 4] }, { id: "r4", cells: [4, "03-02", 6] }, { id: "r5", cells: [5, "03-03", 2] }] },
                  badges: { r4: "late", r5: "new" },
                },
                note: "More arrives: a late reading for 03-02 (6 kWh) and the first one for 03-03 (2 kWh).",
              },
              {
                line: 3,
                note: "Run 2 is incremental. The latest day in the table is 03-02, so it re-reads every raw row from **03-02 on**.",
                tables: { roles: { compare: ["r3", "r4", "r5"] } },
                pick: { prompt: "The model has `unique_key='day'` and the merge strategy. Which existing row of `daily_kwh` gets replaced? Tap it.", answer: "d2" },
              },
              {
                line: 1,
                tables: {
                  rows: { out: [{ id: "d1", cells: ["03-01", 5] }, { id: "d2", cells: ["03-02", 10] }, { id: "d3", cells: ["03-03", 2] }] },
                  roles: { swap: ["d2", "d3"] },
                  badges: { d3: "new" },
                },
                note: "03-02 is recomputed from all its readings: 4 + 6 = 10, and replaces the old row. 03-03 is inserted. 03-01 was never touched.",
              },
              {
                tables: {
                  rows: { out: [{ id: "d1", cells: ["03-01", 5] }, { id: "d2", cells: ["03-02", 4] }, { id: "d4", cells: ["03-02", 10] }, { id: "d3", cells: ["03-03", 2] }] },
                  roles: { removed: ["d2"] },
                  badges: { d2: "stale", d4: "repeat" },
                },
                note: "Without a `unique_key` the strategy appends: 03-02 now has two rows, 4 and 10. Anything that sums the table counts the day twice.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer the pick.", hint: "The merge matches on `day`. Which stored row has the day that run 2 recomputes?" },
        explanation: "Merge matches on the key: the new row for 03-02 replaces the old partial one. That only works because the filter re-reads the whole last day (`>=`) and the key says which row it replaces. A reading that arrives for an even older day, say 03-01, would still be missed. Teams that expect those re-read the last few days, or run a full refresh now and then.",
      },
      {
        kind: "question",
        title: "When is it incremental?",
        body: "`is_incremental()` returns true only under some conditions. Pick **all** that must hold.",
        question: {
          type: "choice",
          options: ["The model's table already exists", "`--full-refresh` was not passed", "The model is configured as incremental", "The model has a `unique_key`", "The source has new rows"],
          answer: [0, 1, 2],
          feedback: { 3: "A key changes how rows are written. `is_incremental()` does not look for one.", 4: "dbt does not check for new data. Your `where` does the filtering." },
          hint: "Think about the very first run, and about what `--full-refresh` is for.",
        },
        explanation: "Table exists, no full refresh, and the model is incremental. That is why the first run builds everything, and why a full refresh is the way to rebuild from scratch.",
      },
      {
        kind: "question",
        title: "A strategy the adapter lacks",
        body: "dbt's incremental strategies are not the same on every warehouse. According to dbt's documented support table, which one does **dbt-postgres** not support?",
        question: {
          type: "choice",
          options: ["append", "merge", "delete+insert", "insert_overwrite"],
          answer: 3,
          feedback: { 0: "Postgres supports append.", 1: "Postgres supports merge in the table.", 2: "Postgres supports delete+insert, the usual choice when a key is not strictly unique." },
          hint: "One of them replaces whole partitions, and Postgres tables are not partitioned that way by dbt.",
        },
        explanation: "`insert_overwrite` is listed for adapters such as Spark, BigQuery, Databricks, Snowflake and Athena, not Postgres. On Postgres you would use `merge` or `delete+insert` with a key. Support changes with versions, so always check the table for your adapter.",
      },
      {
        kind: "question",
        title: "Write the incremental model",
        body: "Fill in the config and the incremental block.",
        question: {
          type: "blanks",
          language: "sql",
          code: `{{ config(
    materialized='___',
    unique_key='day'
) }}

select day, sum(kwh) as kwh
from {{ ref('stg_readings') }}
{% if ___() %}
  where day >= (
    select max(day) from {{ ___ }}
  )
{% endif %}
group by day`,
          answers: [["incremental"], ["is_incremental"], ["this"]],
          options: ["incremental", "table", "is_incremental", "is_full_refresh", "this", "ref"],
          hint: "The model reads its own table to find the last day it holds.",
        },
        explanation: "`{{ this }}` is the model's own table, and `is_incremental()` keeps the filter out of the first run, when that table does not exist yet.",
      },
      {
        kind: "question",
        title: "Microbatch",
        body: "A newer strategy, `microbatch`, splits a run into time batches (hour, day, month or year). You set `event_time`, `begin` and `batch_size`. Do you still write `is_incremental()` in a microbatch model?",
        question: {
          type: "choice",
          options: ["Yes, or the whole table is rebuilt every run", "No: dbt filters inputs with an `event_time` by itself", "Yes, but only in the first batch", "No, microbatch models cannot read other models"],
          answer: 1,
          feedback: { 0: "That is the old way. Microbatch removes that boilerplate.", 2: "There is no first-batch special case in the model file.", 3: "They can. Upstream models with an `event_time` are filtered automatically; others are read in full for each batch." },
          hint: "You write the query as if for one batch. Who decides which batch?",
        },
        explanation: "The model returns exactly one batch of rows, and dbt narrows every upstream model that has an `event_time` to that window. Failed batches can be retried alone with `dbt retry`. It needs dbt 1.9 or newer.",
      },
      {
        kind: "code",
        title: "The SELECT of run 2",
        body:
          "The table `daily_kwh` holds run 1's result (03-01: 5, 03-02: 4, a partial day) and `raw_readings` holds everything so far. Write the SELECT that dbt sends on the **incremental** run: for every day **from the latest day already in `daily_kwh` onward**, return `day` and `kwh` (the sum of all its readings). Read the latest day from `daily_kwh`; do not type a date. A plain SQL engine runs it. Row order does not matter.",
        language: "sql",
        setup: `CREATE TABLE raw_readings (id INTEGER, day TEXT, kwh INTEGER);
INSERT INTO raw_readings VALUES (1, '2026-03-01', 2), (2, '2026-03-01', 3), (3, '2026-03-02', 4), (4, '2026-03-02', 6), (5, '2026-03-03', 2);
CREATE TABLE daily_kwh (day TEXT, kwh INTEGER);
INSERT INTO daily_kwh VALUES ('2026-03-01', 5), ('2026-03-02', 4);`,
        starter: `select day, sum(kwh) as kwh
from raw_readings
group by day;
`,
        solution: `select day, sum(kwh) as kwh
from raw_readings
where day >= (select max(day) from daily_kwh)
group by day;
`,
        tests: [
          { id: "t1", description: "only the last day and newer", assertionCode: `assert(rows.length === 2, "Expected 2 days (03-02 and 03-03). 03-01 is already done and must not be read again");` },
          { id: "t2", description: "the partial day is recomputed in full", assertionCode: `assertEqual(rows.map((r) => r.day + ":" + r.kwh).sort(), ["2026-03-02:10", "2026-03-03:2"], "03-02 should be 4 + 6 = 10: re-read the whole latest day, not only the new rows (use >=, not >). 03-03 is new with 2");` },
          { id: "t3", description: "the latest day comes from the table", assertionCode: `assert(/daily_kwh/i.test(result.sql), "Read the latest day from daily_kwh with a subquery instead of typing a date");` },
        ],
        hints: ["The filter is `where day >= (select max(day) from daily_kwh)`.", "With `>` you would skip the late reading of 03-02. With a filter on new ids you would sum only part of the day."],
      },
      {
        kind: "recap",
        points: [
          "An **incremental** model builds the table once, then each run processes only recent rows, using `is_incremental()` and `{{ this }}`.",
          "`is_incremental()` is true only when the table exists, no `--full-refresh` is passed, and the model is incremental.",
          "`unique_key` makes the strategy replace matching rows. Without it most adapters append, and re-read rows appear twice.",
          "Re-read the latest day (`>=`) to catch late rows. Which strategies exist depends on the adapter. Microbatch needs no `is_incremental()`.",
          "`on_schema_change` is `ignore` by default: a new column is not added until you change it or run `--full-refresh`.",
        ],
      },
    ],
  },
];
