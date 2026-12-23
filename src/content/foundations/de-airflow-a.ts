import type { ConceptLesson } from "../../learn/types.ts";

/** Fenced Python block for lesson prose. */
const py = (code: string) => "~~~python\n" + code.trim() + "\n~~~";

/** Lessons 1 to 4 of "Orchestration with Airflow": why orchestrate, the DAG file, schedules and data intervals, the life of a task. Target: Airflow 3. */
export const deAirflowLessonsA: ConceptLesson[] = [
  // ─────────────────────────────── 1. Why orchestrate ───────────────────────────────
  {
    id: "fnd-de-airflow-1-why-orchestrate",
    title: "Why orchestrate: from cron to a DAG",
    summary: "What cron cannot do when jobs depend on each other, and what a DAG and an orchestrator add.",
    level: "Beginner",
    minutes: 10,
    xp: 50,
    steps: [
      {
        kind: "explain",
        title: "Three alarm clocks",
        body: "A network of tide gauges sends its readings to a server. Every night three jobs handle them, each started by **cron** (the clock-based job runner on Linux):\n\n" +
          "~~~text\n0  2 * * *  download_readings\n20 2 * * *  clean_readings\n0  3 * * *  publish_chart\n~~~\n\n" +
          "On a normal night the download takes 20 minutes, so it works. Each line only knows the **time**. It does not know whether the job before it finished, whether it worked, or what to do if it did not.\n\nThat gap is what an **orchestrator** fills. It runs jobs in the right order, starts each one when the ones it needs are done, retries the ones that fail, and shows you what happened. **Apache Airflow** is the most common one. You describe the jobs in Python, and Airflow runs them.\n\nThis module targets **Airflow 3**. Where Airflow 2 code, which you will meet in older projects, behaves differently, a note says so.",
      },
      {
        kind: "question",
        title: "The slow night",
        body: "Step through two versions of one slow night. Tonight the download takes 45 minutes instead of 20.",
        widget: {
          type: "iv-trace",
          props: {
            title: "One slow night, two ways to start jobs",
            frames: [
              {
                lanes: {
                  axis: { from: 0, to: 70, clock: "02:00" },
                  lanes: [
                    { id: "dl", label: "Download", items: [{ id: "d1", label: "download", at: 0, len: 20, tag: 1 }] },
                    { id: "cl", label: "Clean", items: [{ id: "c1", label: "clean", at: 20, len: 15, tag: 2 }] },
                    { id: "pu", label: "Publish", items: [{ id: "p1", label: "publish", at: 60, len: 5, tag: 3 }] },
                  ],
                },
                note: "A normal night with cron. Download ends at 02:20, exactly when clean starts. Publish waits for its 03:00 slot.",
              },
              {
                lanes: {
                  items: { dl: [{ id: "d1", label: "download", at: 0, len: 45, tag: 1 }] },
                  markers: [{ at: 20, label: "cron: clean" }],
                },
                note: "Tonight the download runs until 02:45. At 02:20 cron starts **clean** anyway, because the clock says so.",
                pick: { prompt: "One job is reading a half-finished file. Tap it.", answer: "c1" },
              },
              {
                lanes: {
                  items: {
                    dl: [{ id: "d1", label: "download", at: 0, len: 45, tag: 1 }],
                    cl: [{ id: "c1", label: "clean", at: 45, len: 15, tag: 2 }],
                    pu: [{ id: "p1", label: "publish", at: 60, len: 5, tag: 3 }],
                  },
                  markers: [{ at: 45, label: "download ok" }],
                },
                note: "With an orchestrator, clean starts when the download has **succeeded**, at 02:45. Publish follows at 03:00. If the download had failed, clean would never start.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer the pick.", hint: "Which job started before the job it needs had finished?" },
        explanation: "Cron starts a job by the clock, so a slow upstream job means the next one reads incomplete data and nobody is told. A dependency says \"start me when that one has succeeded\", which survives slow nights.",
      },
      {
        kind: "explain",
        title: "Tasks, DAGs and runs",
        body: "Airflow's words:\n\n- A **task** is one unit of work: download, clean, publish.\n- A **DAG** (directed acyclic graph) is the set of tasks plus the arrows that say what must finish first. *Directed* means arrows have a direction, and *acyclic* means no loops: a task can never end up waiting for itself.\n- A **DAG run** is one execution of the whole graph, for one night.\n- A **task instance** is one task inside one DAG run. It has a state: success, failed, and so on.\n\nAn orchestrator adds five things to plain scheduling: **order** (dependencies), **retries**, **visibility** (a page that shows every run and why one failed), **history** (you can look at last Tuesday), and **re-running** parts of the past. The orchestrator does not move big data itself. The tasks do the work, usually by telling a database or a Spark cluster to do it.",
      },
      {
        kind: "question",
        title: "Whose job is it?",
        body: "Which of these is the **orchestrator's** job, rather than something a task does?",
        question: {
          type: "choice",
          options: ["Joining two large tables", "Starting `clean` only after `download` has succeeded", "Computing the daily average of each gauge", "Compressing a CSV file"],
          answer: 1,
          feedback: {
            0: "That is the work of a task, running in a database or an engine.",
            2: "That is a task's computation.",
            3: "That is work a task does with its own code.",
          },
          hint: "The orchestrator decides when and in what order, not how the data is processed.",
        },
        explanation: "Order, timing, retries and bookkeeping belong to the orchestrator. The data work belongs to the tasks. That split keeps the orchestrator small and your tasks easy to test on their own.",
      },
      {
        kind: "question",
        title: "How many orders?",
        body: "A DAG has four tasks: **fetch** before **clean**, **fetch** before **count**, **clean** before **report**, and **count** before **report**. Find how many different orders respect every arrow.",
        question: { type: "number", answer: 2, hint: "Which task must come first, and which last? Then look at the two in the middle." },
        explanation: "**fetch** is always first and **report** always last. **clean** and **count** do not depend on each other, so they can go either way: 2 orders. Because they are independent, Airflow can also run them at the same time if it has room.",
      },
      {
        kind: "code",
        title: "Run tasks in dependency order",
        body: "Airflow does not run in your browser, so here you write the **idea** in plain Python. Write `run_pipeline(tasks, deps, failing)`. `tasks` lists the task names in **any** order, `deps` maps a task to the tasks it needs, and `failing` is a set of tasks that fail when they run.\n\nReturn a dict of each task's final state: `\"success\"`, `\"failed\"` (it ran and failed) or `\"upstream_failed\"` (it never ran, because a task it needs did not succeed).\n\n" +
          py(`
run_pipeline(
    ["clean", "download"],
    {"clean": ["download"]},
    {"download"},
)
# {"download": "failed",
#  "clean": "upstream_failed"}
`),
        language: "python",
        starter: `def run_pipeline(tasks, deps, failing):
    states = {}
    # run a task only after every task it needs is done
    return states
`,
        solution: `def run_pipeline(tasks, deps, failing):
    states = {}

    def settle(task):
        if task in states:
            return states[task]
        needs = [settle(d) for d in deps.get(task, [])]
        if any(s != "success" for s in needs):
            states[task] = "upstream_failed"
        elif task in failing:
            states[task] = "failed"
        else:
            states[task] = "success"
        return states[task]

    for task in tasks:
        settle(task)
    return states
`,
        tests: [
          { id: "t1", description: "everything works, tasks listed out of order", assertionCode: `_r = run_pipeline(["publish", "clean", "download"], {"clean": ["download"], "publish": ["clean"]}, set())\nassert _r == {"publish": "success", "clean": "success", "download": "success"}, f"nothing fails, so all three succeed, got {_r}"` },
          { id: "t2", description: "a failure stops everything below it", assertionCode: `_r = run_pipeline(["download", "clean", "publish"], {"clean": ["download"], "publish": ["clean"]}, {"download"})\nassert _r == {"download": "failed", "clean": "upstream_failed", "publish": "upstream_failed"}, f"clean and publish never run when download fails, got {_r}"` },
          { id: "t3", description: "an independent branch still succeeds", assertionCode: `_r = run_pipeline(["a", "b", "c", "d"], {"c": ["a"], "d": ["b"]}, {"a"})\nassert _r == {"a": "failed", "b": "success", "c": "upstream_failed", "d": "success"}, f"b and d do not depend on a, so they succeed, got {_r}"` },
          { id: "t4", description: "a join needs all of its upstream tasks", assertionCode: `_r = run_pipeline(["x", "y", "join"], {"join": ["x", "y"]}, {"y"})\nassert _r.get("join") == "upstream_failed", f"join needs both x and y, and y failed, got {_r}"\nassert _r.get("x") == "success", f"x has nothing to do with the failure, got {_r}"` },
        ],
        hints: ["Write a helper that finds a task's state by first finding the states of the tasks it needs (a recursive call).", "A task whose upstream tasks are not all `success` becomes `upstream_failed` without being run. Store each state so it is only worked out once."],
      },
      {
        kind: "recap",
        points: [
          "Cron starts jobs by the clock. It does not know about dependencies, failures or slow upstream jobs.",
          "An **orchestrator** runs tasks in dependency order, retries them, and keeps a history. Tasks do the data work.",
          "A **DAG** is tasks plus arrows, with no loops. A **DAG run** is one execution of it.",
          "When a task fails, the tasks below it do not run: they end as `upstream_failed`. Independent branches carry on.",
          "This module targets Airflow 3; notes mark what changed from Airflow 2.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 2. Anatomy of a DAG file ───────────────────────────────
  {
    id: "fnd-de-airflow-2-dag-file",
    title: "Anatomy of a DAG file",
    summary: "A DAG file is Python that Airflow reads over and over: imports in Airflow 3, @dag and @task, operators, and what must stay out of the top level.",
    level: "Beginner",
    minutes: 12,
    xp: 60,
    steps: [
      {
        kind: "explain",
        title: "A DAG is a Python file",
        body: "A library wants a daily list of overdue books. In Airflow 3 that is a Python file in the DAGs folder:\n\n" +
          py(`
import pendulum
from airflow.sdk import dag, task


@dag(
    schedule="@daily",
    start_date=pendulum.datetime(
        2026, 1, 1, tz="UTC"
    ),
    catchup=False,
    tags=["library"],
)
def overdue_digest():
    @task
    def find_overdue():
        return ["B-104", "B-221"]

    @task
    def send_digest(book_ids):
        print(
            f"{len(book_ids)} "
            "books overdue"
        )

    send_digest(find_overdue())


overdue_digest()
`) +
          "\n\n`@dag` turns the function into a **DAG**, `@task` turns each function into a **task**, and passing `find_overdue()`'s result into `send_digest` both hands over the data and makes `send_digest` wait. The last line **calls** the function. Airflow only finds DAGs that are objects at the top level of the file.\n\n`@dag`, `@task` and `DAG` come from **`airflow.sdk`**, the package for writing DAGs in Airflow 3.",
      },
      {
        kind: "explain",
        title: "Operators and the >> arrow",
        body: "You can also build tasks from ready-made **operators**, classes for common jobs such as running a shell command, and join them with `>>` (\"runs before\"):\n\n" +
          py(`
import pendulum
from airflow.sdk import DAG
from airflow.providers.standard.operators.bash import (
    BashOperator,
)

with DAG(
    dag_id="nightly_backup",
    schedule="@daily",
    start_date=pendulum.datetime(
        2026, 1, 1, tz="UTC"
    ),
    catchup=False,
) as dag:
    dump = BashOperator(
        task_id="dump",
        bash_command=(
            "pg_dump shop "
            "> /tmp/shop.sql"
        ),
    )
    upload = BashOperator(
        task_id="upload",
        bash_command=(
            "cp /tmp/shop.sql /backups/"
        ),
    )
    prune = BashOperator(
        task_id="prune",
        bash_command=(
            "find /backups "
            "-mtime +30 -delete"
        ),
    )

    dump >> upload >> prune
`) +
          "\n\n`dump >> [upload, prune]` would run both after `dump`. A task needs a unique `task_id`; a DAG needs a unique `dag_id`. The `with DAG(...)` block adds every task made inside it to that DAG.\n\n**Airflow 2 note:** `BashOperator` used to be imported from `airflow.operators.bash`, and `DAG` from `airflow`. Airflow 3 moved the common operators and sensors into the **standard provider** (`airflow.providers.standard`) and `DAG` into `airflow.sdk`. The old paths are deprecated, so a lot of older code needs only its import lines changed.",
      },
      {
        kind: "question",
        title: "Update the imports",
        body: "Fill in the Airflow 3 import lines.",
        question: {
          type: "blanks",
          language: "python",
          code: `from airflow.___ import dag, task
from airflow.providers.___.operators.bash import (
    BashOperator,
)`,
          answers: [["sdk"], ["standard"]],
          options: ["sdk", "standard", "core", "decorators", "operators"],
          hint: "The first one is the package for authoring DAGs; the second is the provider that holds the everyday operators.",
        },
        explanation: "`airflow.sdk` is where you author DAGs in Airflow 3. `BashOperator` and the other everyday operators live in the **standard provider**, which is installed separately from the core and versioned on its own.",
      },
      {
        kind: "explain",
        title: "The file is read, not run",
        body: "Airflow does not wait for a run to look at your DAG file. A separate process, the **dag processor**, keeps **parsing** it, which means importing it and looking at which DAG objects come out. The scheduler plans runs from that result. Later a **worker** imports the file as well, and runs the function of the one task it was given.\n\nThe processor re-reads each file often. By default it waits at least 30 seconds between two parses of the same file (the setting is `min_file_process_interval`), and it gives a file 30 seconds to import (`dagbag_import_timeout`).\n\nSo **anything at the top level of the file, and anything in the body of the `@dag` function outside a task, runs on every parse** (and again each time a worker loads the file for a task), not once per night. A slow query or an API call there runs every half minute, and a slow import can make the whole DAG disappear from the screen.",
      },
      {
        kind: "question",
        title: "Who runs the top-level code?",
        body: "A file calls a vendor API at its top level (outside any task) and the DAG runs once a day. Step through 90 seconds of parsing.",
        widget: {
          type: "iv-trace",
          props: {
            title: "Parsing and running the same file",
            frames: [
              {
                lanes: {
                  axis: { from: 0, to: 90, unit: "s" },
                  lanes: [
                    { id: "parse", label: "Dag processor", sub: "parses the file", items: [{ id: "q1", label: "parse", at: 0, len: 4, tag: 1 }] },
                    { id: "work", label: "Worker", sub: "runs tasks", items: [] },
                  ],
                },
                note: "The processor parses the file. The API call at the top of the file runs as part of the import.",
              },
              {
                lanes: {
                  items: { parse: [{ id: "q1", label: "parse", at: 0, len: 4, tag: 1 }, { id: "q2", label: "parse", at: 30, len: 4, tag: 1 }, { id: "q3", label: "parse", at: 60, len: 4, tag: 1 }] },
                },
                note: "30 seconds later it parses again, and again. Nobody has asked for a run: the worker lane is still empty.",
                pick: { prompt: "Which lane has run the vendor API call three times by now? Tap it.", answer: "parse" },
              },
              {
                lanes: {
                  items: { work: [{ id: "w1", label: "send_digest", at: 70, len: 10, tag: 2 }] },
                },
                note: "At 70 s a run is due. The worker loads the file once more and runs the task. The task's own code ran once, the top-level code four times.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer the pick.", hint: "Which process imports the file?" },
        explanation: "The dag processor imports the file again and again, so top-level code runs at every parse, whether or not a run is due. Work that must happen once per run belongs inside a task.",
      },
      {
        kind: "question",
        title: "Where does the call go?",
        body: "Your DAG needs today's exchange rates from a web API. Where does the call belong?",
        question: {
          type: "choice",
          options: ["At the top level of the file, so the data is ready", "Inside a `@task` function", "In the `@dag` function, outside any task", "In `default_args`"],
          answer: 1,
          feedback: {
            0: "The top level runs at every parse, around twice a minute, even when nothing is scheduled.",
            2: "The body of the `@dag` function also runs at parse time, to build the graph. Only the task functions wait for a run.",
            3: "`default_args` is a plain dict of settings for the tasks. It is evaluated at parse time too.",
          },
          hint: "Which code runs only when a task instance runs?",
        },
        explanation: "Only a task's function waits for a run. Everything else in the file is evaluated every time the file is imported, so keep it cheap and free of side effects.",
      },
      {
        kind: "code",
        title: "Make >> work",
        body: "The `>>` in `dump >> upload` is the Python operator **right shift**, which a class can redefine with `__rshift__`. Airflow does that so tasks read left to right. Build a tiny version.\n\nComplete `Task`: `a >> b` must record `b` in `a.downstream`, and **return `b`** so that `a >> b >> c` chains. `a >> [b, c]` records both and returns the list. `[a, b] >> c` also works: Python calls `c.__rrshift__([a, b])`.\n\n" +
          py(`
a, b, c = Task("a"), Task("b"), Task("c")
a >> b >> c
a.downstream    # [b]
b.downstream    # [c]
`),
        language: "python",
        starter: `class Task:
    def __init__(self, name):
        self.name = name
        self.downstream = []

    def __rshift__(self, other):
        pass

    def __rrshift__(self, other):
        pass
`,
        solution: `class Task:
    def __init__(self, name):
        self.name = name
        self.downstream = []

    def __rshift__(self, other):
        targets = other if isinstance(other, list) else [other]
        for t in targets:
            self.downstream.append(t)
        return other

    def __rrshift__(self, other):
        sources = other if isinstance(other, list) else [other]
        for s in sources:
            s.downstream.append(self)
        return self
`,
        tests: [
          { id: "t1", description: "a chain", assertionCode: `a, b, c = Task("a"), Task("b"), Task("c")\n_r = a >> b >> c\nassert a.downstream == [b], f"a >> b should put b downstream of a, got {[t.name for t in a.downstream]}"\nassert b.downstream == [c], f"in a >> b >> c, c belongs after b (not after a): got {[t.name for t in b.downstream]}"\nassert _r is c, "a chain returns its last task"` },
          { id: "t2", description: "fan-out to a list", assertionCode: `a, b, c = Task("a"), Task("b"), Task("c")\n_r = a >> [b, c]\nassert a.downstream == [b, c], f"both b and c run after a, each as its own entry, got {[getattr(t, 'name', t) for t in a.downstream]}"\nassert _r == [b, c], "a >> [b, c] returns the list"` },
          { id: "t3", description: "fan-in from a list", assertionCode: `a, b, c = Task("a"), Task("b"), Task("c")\n_r = [a, b] >> c\nassert a.downstream == [c] and b.downstream == [c], "both a and b run before c"\nassert _r is c, "[a, b] >> c returns c"` },
          { id: "t4", description: "a diamond in one line", assertionCode: `s, x, y, e = Task("s"), Task("x"), Task("y"), Task("e")\ns >> [x, y] >> e\nassert s.downstream == [x, y], "s starts x and y, each as its own entry"\nassert x.downstream == [e] and y.downstream == [e], "x and y both feed e"` },
        ],
        hints: ["`__rshift__(self, other)` is called for `self >> other`. Add each target to `self.downstream`, then return `other`.", "`other` may be a single task or a list. Wrap a single task in a list so one loop handles both."],
      },
      {
        kind: "explain",
        title: "Reading Airflow 2 code",
        body: "You will meet older DAG files. These are the differences you will see first. The imports change like this:\n\n" +
          py(`
# Airflow 2 file
from airflow import DAG
from airflow.decorators import dag, task
from airflow.operators.bash import (
    BashOperator,
)

# Airflow 3
from airflow.sdk import DAG
from airflow.sdk import dag, task
from airflow.providers.standard.operators.bash import (
    BashOperator,
)
`) +
          "\n\nThe rest, as pairs:\n\n- `schedule_interval=\"@daily\"` becomes `schedule=\"@daily\"`. There is one `schedule` argument; `schedule_interval` and `timetable` are gone.\n- `context[\"execution_date\"]` becomes `logical_date`. `execution_date` is no longer in the task context.\n- `catchup` defaulted to on; it now defaults to **off**.\n\nThe next lessons explain the last three. Airflow 3 also removed SubDAGs (use task groups) and SLAs (replaced by deadline alerts), and tasks can no longer open the Airflow database directly.",
      },
      {
        kind: "question",
        title: "Old or new?",
        body: "Which of these DAG snippets is written for **Airflow 3**?",
        question: {
          type: "choice",
          options: [
            "`from airflow.decorators import dag` and `schedule_interval=\"@daily\"`",
            "`from airflow.sdk import dag` and `schedule=\"@daily\"`",
            "`from airflow import DAG` and `context[\"execution_date\"]`",
            "`from airflow.operators.bash import BashOperator` in a task body",
          ],
          answer: 1,
          feedback: {
            0: "Both halves are Airflow 2: `airflow.decorators` is deprecated and `schedule_interval` no longer exists.",
            2: "`execution_date` is gone from the task context in Airflow 3; use `logical_date`.",
            3: "The old operator path is deprecated: BashOperator moved to `airflow.providers.standard.operators.bash`.",
          },
          hint: "Look for the `airflow.sdk` import and the single `schedule` argument.",
        },
        explanation: "Airflow 3 authors DAGs with `airflow.sdk`, takes one `schedule` argument, and reads `logical_date` where old code read `execution_date`.",
      },
      {
        kind: "recap",
        points: [
          "A DAG file is Python. `@dag` and `@task` (or `DAG` and operators) come from `airflow.sdk` in Airflow 3.",
          "The everyday operators such as `BashOperator` live in `airflow.providers.standard`.",
          "`a >> b` means a runs before b. `a >> [b, c]` fans out and `[a, b] >> c` fans in.",
          "The dag processor **parses** the file again and again (by default at least every 30 s). Top-level code runs at every parse; put real work inside tasks.",
          "Airflow 2 code differs in imports, `schedule_interval`, `execution_date` and the `catchup` default.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 3. Schedules and data intervals ───────────────────────────────
  {
    id: "fnd-de-airflow-3-schedules-intervals",
    title: "Schedules and data intervals",
    summary: "When a run starts and which slice of data it owns: Airflow 3's trigger timetable, the data interval timetable, logical_date and catchup.",
    level: "Intermediate",
    minutes: 14,
    xp: 80,
    steps: [
      {
        kind: "explain",
        title: "Two questions, not one",
        body: "A bike-share company counts rides per day. A daily run raises two separate questions:\n\n1. **When** does the run start? That is the **schedule**.\n2. **Which slice of data** does it own? That is the **data interval**: a start and an end, like \"2 March 00:00 to 3 March 00:00\".\n\nThe second question is why reruns work: a run for 2 March should process 2 March's rides, whether it runs on the 3rd or a month later.\n\nA rule of thumb that helps: **data for a period can only be complete after the period ended**. Monday's rides are all in on Tuesday morning, so a job that counts Monday's rides cannot start before Tuesday 00:00.\n\nA DAG gets its timing from one argument, `schedule`: a cron string such as `\"0 0 * * *\"`, a preset such as `\"@daily\"`, a `timedelta`, a **timetable** object, or a list of assets (a later lesson). It defaults to `None`, which means \"run only when triggered by hand or by an API call\".",
      },
      {
        kind: "question",
        title: "Two timetables, one cron string",
        body: "Airflow turns a schedule into a **timetable**, the rule that makes run times and data intervals. Compare the two timetables for \"daily at midnight\". Step through both.",
        widget: {
          type: "iv-trace",
          props: {
            title: "Which run owns Monday's rides?",
            frames: [
              {
                lanes: {
                  axis: { from: 0, to: 4, ticks: [[0, "Mon"], [1, "Tue"], [2, "Wed"], [3, "Thu"], [4, "Fri"]] },
                  lanes: [
                    { id: "data", label: "Rides", sub: "one block per day", items: [{ id: "mon", label: "Mon rides", at: 0, len: 1, tag: 1 }, { id: "tue", label: "Tue rides", at: 1, len: 1, tag: 2 }] },
                    { id: "runs", label: "Runs", sub: "data interval timetable", items: [{ id: "r1", label: "run 1", at: 1 }, { id: "r2", label: "run 2", at: 2 }] },
                  ],
                },
                note: "The data interval timetable. Each run owns one finished day. Run 1 starts when Monday ends and owns Monday: interval Mon 00:00 to Tue 00:00.",
                pick: { prompt: "Which run processes **Monday's** rides? Tap it.", answer: "r1" },
              },
              {
                lanes: {
                  lanes: [
                    { id: "data", label: "Rides", sub: "one block per day", items: [{ id: "mon", label: "Mon rides", at: 0, len: 1, tag: 1 }, { id: "tue", label: "Tue rides", at: 1, len: 1, tag: 2 }] },
                    { id: "runs", label: "Runs", sub: "trigger timetable", items: [{ id: "r1", label: "run 1", at: 0 }, { id: "r2", label: "run 2", at: 1 }, { id: "r3", label: "run 3", at: 2 }] },
                  ],
                },
                note: "The trigger timetable starts a run **at** each midnight, with start = end = that midnight. Run 1 starts Monday 00:00, before any Monday ride exists.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer the pick.", hint: "Data for Monday is complete when Monday has ended." },
        explanation: "With contiguous data intervals, the run that owns a day starts when the day ends. A trigger timetable only says \"run now\", and your code decides which day's data it means.",
      },
      {
        kind: "explain",
        title: "What Airflow 3 does by default",
        body: "This is the biggest change from Airflow 2 in this module.\n\n- **Airflow 2:** a cron string or `timedelta` gave a **data interval** timetable. A run for Monday started on Tuesday 00:00, and its `execution_date` was Monday 00:00.\n- **Airflow 3:** a cron string such as `\"@daily\"` gives a **trigger** timetable (`CronTriggerTimetable`) by default. The run starts **at** the cron time, and `data_interval_start` equals `data_interval_end`. A bare `timedelta` becomes a `DeltaTriggerTimetable` in the same way.\n\nThe settings behind it are `create_cron_data_intervals` and, for a `timedelta`, `create_delta_data_intervals`. Both are `False` by default in Airflow 3. If your code means \"the day that just ended\", say so with a data interval timetable:\n\n" +
          py(`
import pendulum
from airflow.sdk import (
    dag,
    CronDataIntervalTimetable,
)


@dag(
    schedule=CronDataIntervalTimetable(
        "0 0 * * *", timezone="UTC"
    ),
    start_date=pendulum.datetime(
        2026, 1, 1, tz="UTC"
    ),
    catchup=False,
)
def daily_rides(): ...


daily_rides()
`) +
          "\n\n`timezone` is required: it says whose midnight you mean.\n\nFour timestamps on a scheduled run are worth keeping apart: **`data_interval_start`** and **`data_interval_end`**, **`logical_date`** (for both timetables above it equals `data_interval_start`), and **`run_after`**, when the run became eligible to start. For a data interval timetable, `run_after` equals `data_interval_end`.\n\n**Manual runs:** if you trigger a run by hand, do not assume its data interval is built from the `logical_date` you typed in. If you need that date, read `logical_date`. In Airflow 3 a run can also have **no** logical date: a manual run started without one, or a run started by an asset (a later lesson). Then `logical_date`, `ds`, `data_interval_start` and `data_interval_end` are missing from the task context, and `context[\"logical_date\"]` raises a `KeyError`. `run_after` is always there, on the DAG run.",
      },
      {
        kind: "question",
        title: "The default in Airflow 3",
        body: "A DAG in Airflow 3 says only `schedule=\"@daily\"`. Which statement is true?",
        question: {
          type: "choice",
          options: ["A run starts at midnight, and its data interval start equals its end", "A run starts at midnight and owns the day that just ended, as in Airflow 2", "A run starts at noon, once the data has arrived", "Nothing runs until you trigger it by hand"],
          answer: 0,
          feedback: {
            1: "That is the data interval timetable, the Airflow 2 default for cron strings. In Airflow 3 you ask for it with `CronDataIntervalTimetable`.",
            2: "`@daily` means midnight, not noon.",
            3: "That is what `schedule=None` means. A cron preset does create runs.",
          },
          hint: "Think about the `create_cron_data_intervals` setting and its Airflow 3 default.",
        },
        explanation: "Airflow 3 reads a bare cron string as a **trigger** timetable: one moment per run, zero-width interval. Old DAGs that used `{{ data_interval_start }}` and `{{ data_interval_end }}` to pick their day need an explicit data interval timetable, or code that works out the day itself.",
      },
      {
        kind: "explain",
        title: "start_date and catchup",
        body: "`start_date` is the earliest time the scheduler will create a run for. It is not when tasks start running, and not necessarily the first logical date.\n\n**catchup** decides what happens to schedule times you missed (the DAG was new, or paused). In Airflow 3 it is **off** by default (the setting is `catchup_by_default`, now `False`; in Airflow 2 it was on). With `catchup=False` and a start date far in the past, you get no flood of old runs, only the most recent one. With `catchup=True` the scheduler creates a run for every missed time since the last one, in order, up to `max_active_runs`.\n\nThat is why almost every DAG you see sets `catchup=False` explicitly. The last lesson of this module is about catchup and backfills.",
      },
      {
        kind: "question",
        title: "Which day, which midnight?",
        body: "A DAG uses the **data interval** timetable, daily at midnight. The run that processes the rides of **4 March** starts at midnight at the start of March ___. Find the day of the month.",
        question: { type: "number", answer: 5, hint: "The run starts when the interval ends." },
        explanation: "The interval for 4 March is 4 March 00:00 to 5 March 00:00, and the run starts at the end of it: 5 March 00:00. Its `logical_date` is 4 March 00:00, the interval start, so the run \"for 4 March\" happens on the 5th.",
      },
      {
        kind: "question",
        title: "Pick the timetable",
        body: "Fill in the DAG that processes each finished day with a contiguous data interval.",
        question: {
          type: "blanks",
          language: "python",
          code: `from airflow.sdk import (
    dag,
    CronDataIntervalTimetable,
    CronTriggerTimetable,
)

@dag(
    schedule=___(
        "0 0 * * *", timezone="UTC"
    ),
    catchup=___,
)
def daily_rides(): ...`,
          answers: [["CronDataIntervalTimetable"], ["False"]],
          options: ["CronDataIntervalTimetable", "CronTriggerTimetable", "False", "True"],
          hint: "Which timetable gives each run a start and an end?",
        },
        explanation: "`CronDataIntervalTimetable` gives each run the window between two cron times. `catchup=False` keeps a new or paused DAG from creating every missed run at once.",
      },
      {
        kind: "code",
        title: "The window of a run",
        body: "Write `data_interval(run_after, timetable)`. `run_after` is an ISO date such as `\"2026-03-05\"` (midnight). `timetable` is `\"interval\"` for a daily data interval timetable or `\"trigger\"` for a daily trigger timetable. Return `(start, end)` as ISO date strings.\n\n- `\"interval\"`: the window is the **previous** day up to `run_after`.\n- `\"trigger\"`: the window has no width, so start and end are both `run_after`.\n- Anything else: raise `ValueError`.\n\n" +
          py(`
data_interval("2026-03-05", "interval")
# ("2026-03-04", "2026-03-05")
data_interval("2026-03-05", "trigger")
# ("2026-03-05", "2026-03-05")
`),
        language: "python",
        starter: `from datetime import date, timedelta


def data_interval(run_after, timetable):
    end = date.fromisoformat(run_after)
    return None
`,
        solution: `from datetime import date, timedelta


def data_interval(run_after, timetable):
    end = date.fromisoformat(run_after)
    if timetable == "interval":
        return ((end - timedelta(days=1)).isoformat(), end.isoformat())
    if timetable == "trigger":
        return (end.isoformat(), end.isoformat())
    raise ValueError(f"unknown timetable {timetable!r}")
`,
        tests: [
          { id: "t1", description: "a data interval run covers the day before", assertionCode: `_r = data_interval("2026-03-05", "interval")\nassert _r == ("2026-03-04", "2026-03-05"), f"the run on 5 March owns 4 March, got {_r}"` },
          { id: "t2", description: "a trigger run has no width", assertionCode: `_r = data_interval("2026-03-05", "trigger")\nassert _r == ("2026-03-05", "2026-03-05"), f"start and end are the same moment, got {_r}"` },
          { id: "t3", description: "month boundaries", assertionCode: `_r = data_interval("2026-03-01", "interval")\nassert _r == ("2026-02-28", "2026-03-01"), f"the day before 1 March 2026 is 28 February, got {_r}"\n_r = data_interval("2024-03-01", "interval")\nassert _r == ("2024-02-29", "2024-03-01"), f"2024 is a leap year, got {_r}"` },
          { id: "t4", description: "unknown timetable", assertionCode: `try:\n    data_interval("2026-03-05", "weekly")\n    _ok = False\nexcept ValueError:\n    _ok = True\nassert _ok, "an unknown timetable should raise ValueError"` },
        ],
        hints: ["`date.fromisoformat` gives a date; subtract `timedelta(days=1)` for the day before; `.isoformat()` turns it back into text.", "Use `if` for each of the two timetables, and `raise ValueError(...)` after them."],
      },
      {
        kind: "recap",
        points: [
          "A schedule answers **when**; the data interval answers **which slice of data**. Data for a period is complete only after the period ended.",
          "Airflow 3: a cron string is a **trigger** timetable (run at the time, interval start = end). Airflow 2 made a data interval by default.",
          "For \"the day that just ended\" use `CronDataIntervalTimetable`. Its `run_after` is the interval end; `logical_date` is the interval start.",
          "`catchup` is off by default in Airflow 3 (on in Airflow 2). `schedule` defaults to `None`; `schedule_interval` and `execution_date` are gone.",
          "For a manual run, read `logical_date` and do not assume the interval matches it. Manual and asset-triggered runs may have no logical date or interval at all.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 4. The life of a task ───────────────────────────────
  {
    id: "fnd-de-airflow-4-task-life",
    title: "The life of a task: states, retries, trigger rules",
    summary: "The states a task passes through, how retries work, and the trigger rules that decide when a task may run after a failure.",
    level: "Intermediate",
    minutes: 15,
    xp: 90,
    steps: [
      {
        kind: "explain",
        title: "A task has a state",
        body: "A sheet-music service scans pages and runs OCR on them. Every task instance (one task in one run) has a **state**, and the state is what the Airflow UI shows. The ones you will use most:\n\n| State | Meaning |\n| --- | --- |\n| `scheduled` | Its dependencies are met; it waits for a free slot |\n| `queued` | Handed to an executor, waiting for a worker |\n| `running` | Executing on a worker |\n| `success` | Finished without errors |\n| `failed` | Hit an error and has no retries left |\n| `up_for_retry` | Failed, but has retries left: it will run again |\n| `upstream_failed` | Never ran: a task it needs failed |\n| `skipped` | Skipped by branching or on purpose |\n\nThere are also `up_for_reschedule` and `deferred` (waiting without holding a worker slot, the topic of the sensors lesson) and `removed` (the task vanished from the DAG).\n\n`success`, `failed`, `upstream_failed` and `skipped` are **final**. A DAG run takes its own state from its **leaf** tasks, the ones nothing waits for: it is `success` if they all succeeded or were skipped, and `failed` if any of them is `failed` or `upstream_failed`.",
      },
      {
        kind: "question",
        title: "After a failure",
        body: "A task fails on its first try. It was set up with `retries=2`. Step through the state names and tap the one it moves to.",
        widget: {
          type: "iv-trace",
          props: {
            title: "A task that fails with retries left",
            frames: [
              {
                lanes: {
                  lanes: [
                    { id: "path", label: "States so far", items: [{ id: "s1", label: "scheduled" }, { id: "s2", label: "queued" }, { id: "s3", label: "running" }] },
                  ],
                },
                note: "The task goes `scheduled`, then `queued`, then `running`. The code raises an error on the first try.",
              },
              {
                lanes: {
                  lanes: [
                    { id: "path", label: "States so far", items: [{ id: "s1", label: "scheduled" }, { id: "s2", label: "queued" }, { id: "s3", label: "running" }] },
                    { id: "next", label: "Next state?", items: [{ id: "n1", label: "failed" }, { id: "n2", label: "up_for_retry" }, { id: "n3", label: "skipped" }, { id: "n4", label: "success" }] },
                  ],
                },
                note: "`retries=2` means two more tries are allowed, three in all.",
                pick: { prompt: "Which state does the failed try move to? Tap it.", answer: "n2" },
              },
              {
                lanes: {
                  lanes: [
                    { id: "path", label: "States so far", items: [{ id: "s1", label: "scheduled" }, { id: "s2", label: "queued" }, { id: "s3", label: "running" }, { id: "s4", label: "up_for_retry" }, { id: "s5", label: "running" }] },
                  ],
                },
                note: "It waits for `retry_delay`, then is scheduled and queued again (not drawn here) and runs. Only when the last try also fails does it become `failed`.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer the pick.", hint: "Does the task have tries left?" },
        explanation: "A failed try with retries left is `up_for_retry`, not `failed`. `failed` is final: it means the task gave up.",
      },
      {
        kind: "explain",
        title: "Retries, delays and timeouts",
        body: "Retries are set per task, or for the whole DAG through `default_args`:\n\n" +
          py(`
from datetime import timedelta
import pendulum
from airflow.sdk import dag, task


@dag(
    schedule="@daily",
    start_date=pendulum.datetime(
        2026, 1, 1, tz="UTC"
    ),
    catchup=False,
    default_args={
        "retries": 2,
        "retry_delay": timedelta(
            minutes=5
        ),
    },
)
def sheet_music():
    @task(
        execution_timeout=timedelta(
            minutes=30
        )
    )
    def ocr_page(): ...

    ocr_page()


sheet_music()
`) +
          "\n\n- `retries` is the number of **extra** tries, so `retries=2` allows 3 attempts. The installation-wide default (`default_task_retries`) is **0**, and `default_task_retry_delay` is 300 seconds. `retry_exponential_backoff` makes each delay longer than the last.\n- `execution_timeout` caps one run of the task and raises a timeout error if it is exceeded. By default there is none.\n- Two exceptions steer a task from inside: `AirflowSkipException` marks it `skipped`, and `AirflowFailException` marks it `failed` right away, **ignoring remaining retries**: use it when trying again cannot help, such as a missing password.\n\nRetries only make sense if the task is safe to run twice. That is the **idempotency** idea from the data pipelines module.",
      },
      {
        kind: "question",
        title: "Predict the run",
        body: "Scan, OCR and tagging for a score. Here is the DAG as `task:minutes after upstream`: `scan:3, ocr:4 after scan, tag:2 after scan, index:2 after ocr tag, notify:1 after index`. There are **2 worker slots**. The `ocr` task fails on its first try, with `retries=1` and `retry_delay` of 1 minute, and works on the retry. How many minutes does the whole run take?",
        widget: {
          type: "viz-lab",
          props: { sim: "dag-scheduler", input: "scan:3, ocr:4 after scan, tag:2 after scan, index:2 after ocr tag, notify:1 after index", allow: ["run"], practice: ["join-rule"], title: "Check your answer: set Task that fails to ocr, then run" },
          after: true,
        },
        question: { type: "number", answer: 15, hint: "scan ends at 3. ocr (4 min) fails at 7, waits 1 minute, runs again from 8. index needs both ocr and tag." },
        explanation: "scan takes 0 to 3. At 3, ocr and tag start together. tag ends at 5, ocr fails at 7 and becomes `up_for_retry`. After the 1-minute delay it runs again from 8 to 12. index runs 12 to 14, notify 14 to 15: **15 minutes**. Without the failure it would be 10, so the retry cost 4 minutes of the run plus the minute of waiting.",
      },
      {
        kind: "explain",
        title: "Trigger rules",
        body: "By default a task runs only when **every upstream task succeeded**. That rule is called `all_success`, and it is why a failure turns everything below it into `upstream_failed`. A **trigger rule** changes the condition. The ones you will meet:\n\n| Rule | The task runs when |\n| --- | --- |\n| `all_success` (default) | all upstream tasks succeeded |\n| `all_failed` | all upstream tasks are `failed` or `upstream_failed` |\n| `all_done` | all upstream tasks have finished, in any state |\n| `one_success` | at least one upstream task succeeded, without waiting for the rest |\n| `one_failed` | at least one upstream task failed, without waiting for the rest |\n| `none_failed` | all finished, none `failed` or `upstream_failed` (succeeded or skipped is fine) |\n| `none_failed_min_one_success` | all finished, none failed, and at least one succeeded |\n| `none_skipped` | all finished, none `skipped` |\n| `always` | no dependencies at all: it can run any time |\n\n(The docs also list `all_done_min_one_success`, `all_done_setup_success`, `all_skipped` and `one_done`.) The typical use is a **cleanup** or **notify** task that must run whether the work passed or not:\n\n" +
          py(`
from airflow.sdk import task, TriggerRule


@task(trigger_rule=TriggerRule.ALL_DONE)
def drop_temp_tables(): ...
`) +
          "\n\n**Airflow 3 note:** `TriggerRule` is imported from `airflow.sdk`.",
      },
      {
        kind: "question",
        title: "A cleanup that always runs",
        body: "A `load` task writes into a staging table, and a `cleanup` task drops it. Cleanup must run **after** load finishes, **whether load worked or not**. Which trigger rule?",
        question: {
          type: "choice",
          options: ["`all_success`", "`all_done`", "`one_failed`", "`always`"],
          answer: 1,
          feedback: {
            0: "With the default rule, a failed load makes cleanup `upstream_failed`, so the staging table stays.",
            2: "That runs cleanup only after a failure, and it does not wait for the rest. After a success it would not run.",
            3: "`always` ignores the dependencies: cleanup could start while load is still running.",
          },
          hint: "You want a rule that waits for load to finish but does not care how it ended.",
        },
        explanation: "`all_done` waits until every upstream task has finished in **any** state, then runs. `always` runs at any time, even before load is finished.",
      },
      {
        kind: "question",
        title: "Try the rules in the lab",
        body: "Two branches, `fast` and `slow`, join in `join`. Make a branch fail and change the rule for joins. Then answer two practice questions.",
        widget: {
          type: "viz-lab",
          props: { sim: "dag-scheduler", input: "start:1, fast:1 after start, slow:6 after start, join:2 after fast slow", allow: ["run"], practice: ["join-rule", "first-in-line"] },
        },
        question: { type: "widget", goal: { practiceCorrect: 2 }, prompt: "Answer two practice questions correctly.", hint: "A rule only looks at the final states of the upstream tasks. `all_done` accepts any final state." },
        explanation: "A run can end `success` even though a task failed, when the join has the rule `all_done` and the leaf task succeeds. The run state comes from the leaf tasks only, so decide which tasks are leaves on purpose.",
      },
      {
        kind: "code",
        title: "Decide with a trigger rule",
        body: "Write `decide(rule, upstream)`, the check the scheduler makes for a task. `upstream` is a list of the states of its upstream tasks: `\"success\"`, `\"failed\"`, `\"upstream_failed\"` or `\"running\"` (not finished yet). Return:\n\n- `\"run\"` when the rule is met,\n- `\"wait\"` when it might still be met once running tasks finish,\n- `\"never\"` when it can no longer be met.\n\nSupport `all_success`, `all_done`, `one_success` and `all_failed`. Both `failed` and `upstream_failed` count as failed for the rules that look at failures.\n\n" +
          py(`
# "wait"
decide(
    "all_success", ["success", "running"]
)
# "run"
decide(
    "one_success", ["success", "running"]
)
`),
        language: "python",
        starter: `def decide(rule, upstream):
    ok = upstream.count("success")
    bad = upstream.count("failed") + upstream.count("upstream_failed")
    return None
`,
        solution: `def decide(rule, upstream):
    ok = upstream.count("success")
    bad = upstream.count("failed") + upstream.count("upstream_failed")
    n = len(upstream)
    if rule == "all_success":
        if bad:
            return "never"
        return "run" if ok == n else "wait"
    if rule == "all_done":
        return "run" if ok + bad == n else "wait"
    if rule == "one_success":
        if ok:
            return "run"
        return "never" if bad == n else "wait"
    if rule == "all_failed":
        if ok:
            return "never"
        return "run" if bad == n else "wait"
    raise ValueError(rule)
`,
        tests: [
          { id: "t1", description: "all_success", assertionCode: `assert decide("all_success", ["success", "success"]) == "run", "both upstream tasks succeeded"\nassert decide("all_success", ["success", "running"]) == "wait", "one is still running"\n_r = decide("all_success", ["failed", "running"])\nassert _r == "never", f"one failure is enough, even while the other still runs: got {_r}"` },
          { id: "t2", description: "all_done ignores how they ended", assertionCode: `assert decide("all_done", ["failed", "success"]) == "run", "both are finished, in any state"\nassert decide("all_done", ["upstream_failed", "failed"]) == "run", "failed states are finished states too"\n_r = decide("all_done", ["failed", "running"])\nassert _r == "wait", f"a running task is not done yet, got {_r}"` },
          { id: "t3", description: "one_success does not wait for the rest", assertionCode: `_r = decide("one_success", ["success", "running"])\nassert _r == "run", f"one success is enough, got {_r}"\nassert decide("one_success", ["failed", "running"]) == "wait", "a success may still come"\nassert decide("one_success", ["failed", "upstream_failed"]) == "never", "no success can come now"` },
          { id: "t4", description: "all_failed", assertionCode: `assert decide("all_failed", ["failed", "upstream_failed"]) == "run", "every upstream task failed"\nassert decide("all_failed", ["failed", "success"]) == "never", "a success means the rule can never hold"\nassert decide("all_failed", ["failed", "running"]) == "wait", "the running one may still fail"` },
        ],
        hints: ["Count the successes and the failures first (`upstream.count(...)`). Compare the counts with `len(upstream)`.", "For each rule ask two questions: is it met now (`run`)? If not, can finishing tasks still make it true (`wait`) or not (`never`)?"],
      },
      {
        kind: "recap",
        points: [
          "A task instance moves through `scheduled`, `queued`, `running` to `success`, `failed`, `up_for_retry`, `upstream_failed` or `skipped`.",
          "`retries=2` means 3 tries in all. The default is 0 retries. `AirflowFailException` fails a task at once, ignoring retries.",
          "The default trigger rule `all_success` makes a failure spread downstream as `upstream_failed`. `all_done` runs a task after any outcome.",
          "A DAG run's state comes from its **leaf** tasks, so a green run can hide a failed task.",
          "In Airflow 3 import `TriggerRule` from `airflow.sdk`. SLAs were removed in favour of deadline alerts.",
        ],
      },
    ],
  },
];
