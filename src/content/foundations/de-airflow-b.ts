import type { ConceptLesson } from "../../learn/types.ts";

/** Fenced Python block for lesson prose. */
const py = (code: string) => "~~~python\n" + code.trim() + "\n~~~";

/** Lessons 5 to 8 of "Orchestration with Airflow": passing data, sensors and assets, executors and pools, backfills. Target: Airflow 3. */
export const deAirflowLessonsB: ConceptLesson[] = [
  // ─────────────────────────────── 5. Passing data between tasks ───────────────────────────────
  {
    id: "fnd-de-airflow-5-passing-data",
    title: "Passing data between tasks",
    summary: "TaskFlow return values, XComs, multiple outputs and what to pass instead of a big table.",
    level: "Intermediate",
    minutes: 12,
    xp: 70,
    steps: [
      {
        kind: "explain",
        title: "Tasks do not share memory",
        body: "A weather network gathers readings, summarises them, and publishes the summary. In a plain Python script the three steps share variables. In Airflow they cannot: each task may run on a different machine, minutes or hours apart, and may be retried alone.\n\nSo Airflow stores small values between tasks. Such a stored value is an **XCom** (\"cross-communication\"). It is saved by **task id** and **key**, in Airflow's metadata database by default.\n\nWith the TaskFlow style you rarely see it. A task's **return value** is saved as an XCom (under the key `return_value`), and passing the call's result to another task loads it:\n\n" +
          py(`
import pendulum
from airflow.sdk import dag, task


@dag(
    schedule="@daily",
    start_date=pendulum.datetime(
        2026, 1, 1, tz="UTC"
    ),
    catchup=False,
)
def station_summary():
    @task
    def extract():
        return (
            "s3://weather-tmp/2026-03-05"
            "/readings.csv"
        )

    @task(multiple_outputs=True)
    def summarise(path: str):
        return {
            "rows": 118,
            "avg_temp": 11.4,
        }

    @task
    def publish(rows, avg_temp):
        print(
            f"{rows} readings, "
            f"average {avg_temp} C"
        )

    stats = summarise(extract())
    publish(
        stats["rows"], stats["avg_temp"]
    )


station_summary()
`) +
          "\n\n`multiple_outputs=True` says the function returns a dictionary whose keys should each be stored as an XCom of their own (next to the whole dictionary), so `stats[\"rows\"]` reads just that one. Notice what `extract` returns: a **path**, not the data.",
      },
      {
        kind: "question",
        title: "Where did the value go?",
        body: "Step through the XCom rows after each task, and tap the row `publish` will read.",
        widget: {
          type: "iv-trace",
          props: {
            title: "XCom rows during a run",
            frames: [
              {
                tables: { tables: [{ id: "xcom", title: "xcom", sub: "metadata database", columns: ["task_id", "key", "value"], rows: [{ id: "x1", cells: ["extract", "return_value", "s3://…/readings.csv"] }] }] },
                note: "`extract` finished and returned a path. Airflow saved it as a row.",
              },
              {
                tables: {
                  rows: {
                    xcom: [
                      { id: "x1", cells: ["extract", "return_value", "s3://…/readings.csv"] },
                      { id: "x2", cells: ["summarise", "rows", 118] },
                      { id: "x3", cells: ["summarise", "avg_temp", 11.4] },
                      { id: "x4", cells: ["summarise", "return_value", "{rows, avg_temp}"] },
                    ],
                  },
                  roles: { swap: ["x2", "x3", "x4"] },
                },
                note: "`summarise` read x1 through its `path` argument. Its dictionary was saved as one row per key, plus one row with the whole dictionary.",
                pick: { prompt: "`publish(stats[\"rows\"], ...)` needs the number of readings. Tap the row that holds **just that number**.", answer: "x2" },
              },
              {
                tables: { roles: { found: ["x2", "x3"] } },
                note: "`publish` loads x2 and x3, and the arguments `rows` and `avg_temp` come out as plain numbers.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer the pick.", hint: "The row is found by the task that made it and the key." },
        explanation: "An XCom is found by task id and key. With `multiple_outputs=True` each dictionary key gets its own row, so a downstream task can ask for one key. The whole dictionary is still there under `return_value`.",
      },
      {
        kind: "question",
        title: "What not to pass",
        body: "Which of these is a **bad** return value for a task?",
        question: {
          type: "choice",
          options: ["A file path in object storage", "The number of rows loaded", "A 2 GB pandas DataFrame", "A dict with three numbers"],
          answer: 2,
          feedback: {
            0: "A path is the right way to hand big data to the next task.",
            1: "A count is tiny: perfect for an XCom.",
            3: "Three numbers are small and serialise well.",
          },
          hint: "XComs live in the metadata database, which every scheduler decision also uses.",
        },
        explanation: "XComs are meant for **small** values. The default backend stores them in the metadata database, so a huge frame would bloat the database that the scheduler depends on. Write big data to storage (a table, object storage) and pass its **address**: a path, a table name, a partition.",
      },
      {
        kind: "explain",
        title: "Pushing and pulling by hand",
        body: "Older operators and classic code use the task context. `get_current_context()` (from `airflow.sdk`) gives access to the running task instance, which can push and pull:\n\n" +
          py(`
from airflow.sdk import (
    task,
    get_current_context,
)


@task
def publish():
    ti = get_current_context()["ti"]
    # key defaults to "return_value"
    path = ti.xcom_pull(task_ids="extract")
    rows = ti.xcom_pull(
        task_ids="summarise", key="rows"
    )
    ti.xcom_push(
        key="published_rows", value=rows
    )
`) +
          "\n\nThree things to know:\n\n- **Always pass `task_ids`.** In Airflow 3, `xcom_pull()` with no `task_ids` pulls only from the **current** task. Airflow 2 code that relied on the old behaviour breaks.\n- **A retry clears the task's XComs.** If a task fails, its XComs are cleared on each retry, so you cannot keep progress between tries (or between pokes of a sensor) in XCom.\n- **Tasks cannot open the Airflow database.** Airflow 3 removed direct database access from task code. Go through XComs, Variables, or the Airflow Python client instead.",
      },
      {
        kind: "question",
        title: "Fill in the summary task",
        body: "Complete the task that returns several values.",
        question: {
          type: "blanks",
          language: "python",
          code: `@task(___=True)
def stats():
    return {"low": 3, "high": 9}

s = stats()
report(s["___"])`,
          answers: [["multiple_outputs"], ["high", "low"]],
          options: ["multiple_outputs", "do_xcom_push", "high", "low", "return_value"],
          hint: "The first blank is the setting that splits a dictionary into one XCom per key.",
        },
        explanation: "`multiple_outputs=True` stores `low` and `high` as separate XComs, so `s[\"high\"]` can load just one. Without it the dictionary is a single XCom under `return_value`.",
      },
      {
        kind: "question",
        title: "A failed try",
        body: "A task pushes the XCom `{\"done\": 40}`, then raises an error. It has a retry left. What does the retry find in XCom for that task?",
        question: {
          type: "choice",
          options: ["The value `{\"done\": 40}`, so it can continue", "Nothing: its XComs were cleared when the retry started", "The value, but marked as stale", "An empty dictionary"],
          answer: 1,
          feedback: {
            0: "That would be a handy checkpoint, but Airflow clears the task's XComs for each retry.",
            2: "There is no stale marker. The rows are removed.",
            3: "There is no row at all, so a pull returns nothing.",
          },
          hint: "Think about why a retry must start from a clean state.",
        },
        explanation: "If a task fails, its XComs are cleared on each retry. Keep progress somewhere you control, such as a table with a \"processed up to\" row, not in XCom.",
      },
      {
        kind: "code",
        title: "A tiny XCom store",
        body: "Airflow does not run here, so build the **idea**. Write `XComStore`:\n\n- `push(task_id, value, key=\"return_value\")` saves a value.\n- `pull(task_ids, key=\"return_value\")` gives the value saved by that task with that key, or `None` when there is none.\n- `push_result(task_id, result, multiple_outputs=False)` saves `result` under `return_value`. With `multiple_outputs=True` and a dict, it also saves each item under its own key.\n- `clear_task(task_id)` removes **every** key of that task (what a retry does).\n\n" +
          py(`
store = XComStore()
store.push_result(
    "summarise",
    {"rows": 118},
    multiple_outputs=True,
)
store.pull("summarise", key="rows")
# 118
`),
        language: "python",
        starter: `class XComStore:
    def __init__(self):
        self.rows = {}

    def push(self, task_id, value, key="return_value"):
        pass

    def pull(self, task_ids, key="return_value"):
        return None

    def push_result(self, task_id, result, multiple_outputs=False):
        pass

    def clear_task(self, task_id):
        pass
`,
        solution: `class XComStore:
    def __init__(self):
        self.rows = {}

    def push(self, task_id, value, key="return_value"):
        self.rows[(task_id, key)] = value

    def pull(self, task_ids, key="return_value"):
        return self.rows.get((task_ids, key))

    def push_result(self, task_id, result, multiple_outputs=False):
        self.push(task_id, result)
        if multiple_outputs and isinstance(result, dict):
            for k, v in result.items():
                self.push(task_id, v, key=k)

    def clear_task(self, task_id):
        for task, key in list(self.rows):
            if task == task_id:
                del self.rows[(task, key)]
`,
        tests: [
          { id: "t1", description: "default key", assertionCode: `s = XComStore()\ns.push("extract", "s3://x/readings.csv")\n_r = s.pull("extract")\nassert _r == "s3://x/readings.csv", f"pull should find the value pushed under the default key, got {_r}"\nassert s.pull("other") is None, "a task that pushed nothing gives None"` },
          { id: "t2", description: "keys and tasks are separate", assertionCode: `s = XComStore()\ns.push("a", 1, key="rows")\ns.push("a", 2, key="avg")\ns.push("b", 3, key="rows")\nassert s.pull("a", key="rows") == 1, "task a, key rows"\nassert s.pull("a", key="avg") == 2, "task a, key avg"\nassert s.pull("b", key="rows") == 3, f"task b has its own rows, got {s.pull('b', key='rows')}"` },
          { id: "t3", description: "multiple outputs", assertionCode: `s = XComStore()\ns.push_result("summarise", {"rows": 118, "avg_temp": 11.4}, multiple_outputs=True)\nassert s.pull("summarise", key="rows") == 118, "each dict key gets its own XCom"\nassert s.pull("summarise", key="avg_temp") == 11.4, "avg_temp too"\nassert s.pull("summarise") == {"rows": 118, "avg_temp": 11.4}, "the whole dict is still there under return_value"\ns.push_result("count", {"n": 5})\nassert s.pull("count") == {"n": 5}, "without multiple_outputs the dict is one value"\nassert s.pull("count", key="n") is None, "and its keys are not split out"` },
          { id: "t4", description: "a retry clears every key of the task", assertionCode: `s = XComStore()\ns.push("load", 40, key="done")\ns.push_result("load", {"x": 1}, multiple_outputs=True)\ns.push("other", 7)\ns.clear_task("load")\nassert s.pull("load", key="done") is None and s.pull("load", key="x") is None and s.pull("load") is None, "all of load's XComs are gone"\nassert s.pull("other") == 7, "other tasks keep theirs"` },
        ],
        hints: ["Keep one dict, with the pair `(task_id, key)` as the key.", "`clear_task` has to remove every pair whose task matches: loop over `list(self.rows)` so you can delete while looping."],
      },
      {
        kind: "recap",
        points: [
          "Tasks do not share memory, so Airflow stores small values between them as **XComs**, found by task id and key.",
          "A TaskFlow task's return value is an XCom (`return_value`). `multiple_outputs=True` splits a dict into one XCom per key.",
          "Pass **addresses** (a path, a table name, a partition), not data. XComs live in the metadata database by default.",
          "A retry clears the task's XComs. Do not use them to keep progress.",
          "Airflow 3: `xcom_pull()` without `task_ids` pulls only from the current task, and task code cannot use the Airflow database directly.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 6. Sensors, assets and waiting ───────────────────────────────
  {
    id: "fnd-de-airflow-6-sensors-assets",
    title: "Sensors, assets and waiting",
    summary: "Waiting for a file without hogging a worker: poke, reschedule and deferrable sensors, and DAGs that run when an asset is updated.",
    level: "Advanced",
    minutes: 14,
    xp: 90,
    steps: [
      {
        kind: "explain",
        title: "Waiting is a task too",
        body: "A price vendor drops `prices.csv` into a folder some time after midnight, never at the same minute. Your DAG should start the moment the file is there. A **sensor** is a task whose whole job is to check a condition again and again until it is true (then it succeeds) or a **timeout** passes (then it fails).\n\n" +
          py(`
from airflow.providers.standard.sensors.filesystem import (
    FileSensor,
)

wait_for_prices = FileSensor(
    task_id="wait_for_prices",
    filepath="/data/inbox/prices.csv",
    # check every 60 s (the default)
    poke_interval=60,
    # give up after 3 hours
    timeout=60 * 60 * 3,
    mode="reschedule",
)
`) +
          "\n\n`poke_interval` is the seconds between checks, 60 by default. `timeout` is **7 days** by default (the setting is `default_timeout` in `[sensors]`), a long time to learn that a file is missing, so set your own. `FileSensor` also looks up a **connection**, a named record in Airflow that says where a system is. The default name is `fs_default`, of type *File (path)*, and the sensor fails if nobody has created it. `soft_fail=True` marks the sensor `skipped` instead of `failed` on timeout.\n\nThe important setting is `mode`, because a worker slot is scarce.",
      },
      {
        kind: "question",
        title: "Poke or reschedule",
        body: "A cluster has **one worker slot**. A sensor checks every 10 minutes for a file that arrives at minute 40. A small job, `other`, is ready at minute 1. Compare the two modes.",
        widget: {
          type: "iv-trace",
          props: {
            title: "One slot, two sensor modes",
            frames: [
              {
                lanes: {
                  axis: { from: 0, to: 60, unit: "min" },
                  lanes: [
                    {
                      id: "slot",
                      label: "Worker slot",
                      items: [
                        { id: "sens", label: "sensor", at: 0, len: 40, tag: 1 },
                        { id: "ld", label: "load", at: 40, len: 5, tag: 2 },
                        { id: "o1", label: "other", at: 45, len: 8, tag: 3 },
                      ],
                    },
                  ],
                  markers: [{ at: 40, label: "file arrives" }],
                },
                note: "`mode=\"poke\"` (the default): the sensor keeps the slot for its whole wait. `other` could not start until minute 45.",
                pick: { prompt: "Which job could have run at minute 10 if the sensor let go of its slot? Tap it.", answer: "o1" },
              },
              {
                lanes: {
                  items: {
                    slot: [
                      { id: "s1", label: "poke", at: 0, len: 1, tag: 1 },
                      { id: "o1", label: "other", at: 1, len: 8, tag: 3 },
                      { id: "s2", label: "poke", at: 10, len: 1, tag: 1 },
                      { id: "s3", label: "poke", at: 20, len: 1, tag: 1 },
                      { id: "s4", label: "poke", at: 30, len: 1, tag: 1 },
                      { id: "s5", label: "poke", at: 40, len: 1, tag: 1 },
                      { id: "ld", label: "load", at: 41, len: 5, tag: 2 },
                    ],
                  },
                  markers: [{ at: 40, label: "file arrives" }],
                },
                note: "`mode=\"reschedule\"`: the sensor holds the slot for each 1-minute check only (state `up_for_reschedule` in between). `other` runs at once and `load` starts at 41.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer the pick.", hint: "In poke mode the sensor occupies the slot all the time." },
        explanation: "A poking sensor sits on a worker slot doing almost nothing. Five of them can fill five slots and starve real work. In `reschedule` mode the slot is held only during each check: 5 minutes of slot time instead of 40.",
      },
      {
        kind: "explain",
        title: "Three ways to wait",
        body: "| Mode | Holds a worker slot? | Good for |\n| --- | --- | --- |\n| `poke` (default) | the whole wait | checks every few seconds that finish soon |\n| `reschedule` | only during each check | checks every minute or more |\n| deferrable | no, a **triggerer** process waits | many long waits |\n\nThe docs' guideline: `poke` for checks every second, `reschedule` for checks every minute. A **deferrable** sensor hands the wait to the **triggerer**, a separate process that watches many conditions at once with async code (the task shows as `deferred`). It costs you one more process to run. Many sensors have a deferrable version, such as `FileSensor` in the standard provider.\n\n**Airflow 3 note:** `ExternalTaskSensor`, `FileSensor` and the other common sensors live in `airflow.providers.standard`, and `BaseSensorOperator`, the class for your own, is imported from `airflow.sdk`.",
      },
      {
        kind: "question",
        title: "Which mode?",
        body: "A sensor checks a vendor's folder **every 15 minutes**, and your cluster is busy. Which mode fits?",
        question: {
          type: "choice",
          options: ["`poke`, for the lowest latency", "`reschedule`, or a deferrable sensor", "`poke` with `poke_interval=1`", "No sensor: a task that loops forever"],
          answer: 1,
          feedback: {
            0: "A poking sensor holds a slot through 15-minute gaps, doing nothing.",
            2: "Checking every second only makes the vendor's server work harder, and still holds the slot.",
            3: "A loop in a task is a poking sensor without the timeout, retries or state.",
          },
          hint: "Long gaps between checks are exactly when holding a slot is wasteful.",
        },
        explanation: "With 15 minutes between checks, a slot held in `poke` mode idles for 14 of every 15 minutes. `reschedule` frees it between checks, and a deferrable sensor frees it and the worker entirely.",
      },
      {
        kind: "explain",
        title: "Assets: wait for data, not for a clock",
        body: "Sometimes the right trigger is not a time but an event: \"when the cleaned prices are updated, build the report\". Airflow 3 calls the data that tasks produce an **asset** (Airflow 2 called it a *dataset*). A task says it updates one with `outlets`, and another DAG uses the asset as its **schedule**:\n\n" +
          py(`
import pendulum
from airflow.sdk import Asset, dag, task

prices = Asset(
    name="prices_clean",
    uri="s3://lake/prices/clean.parquet",
)


@dag(
    schedule="@daily",
    start_date=pendulum.datetime(
        2026, 1, 1, tz="UTC"
    ),
    catchup=False,
)
def make_prices():
    @task(outlets=[prices])
    def clean():
        ...

    clean()


make_prices()


@dag(
    schedule=[prices],
    start_date=pendulum.datetime(
        2026, 1, 1, tz="UTC"
    ),
)
def build_report():
    @task
    def report():
        ...

    report()


build_report()
`) +
          "\n\nWhen `clean` succeeds, Airflow records an **asset event** and `build_report` gets a run. That run was not started by a clock, so it has **no `logical_date` and no data interval**: reading them from the task context raises a `KeyError`. A DAG that lists several assets runs only after **all** of them have been updated at least once since its last run. If one asset is updated three times first, you still get one run. Conditions combine with `&` and `|`: `schedule=(a & b)`, `schedule=(a | (b & c))`.\n\nA shorter form, `@asset(uri=..., schedule=\"@daily\")`, creates the asset, the DAG and the task from one function. An **`AssetWatcher`** can also turn an outside event (a message arriving, for instance) into an asset update.\n\n**Airflow 2 note:** `Dataset`, `DatasetAlias` and friends became `Asset`, `AssetAlias`, `AssetAll` and `AssetAny`.",
      },
      {
        kind: "question",
        title: "How many reports?",
        body: "`build_report` has `schedule=[prices, fx_rates]`. During one day `prices` is updated 3 times and `fx_rates` once, and `build_report` has not run yet today. How many runs does it get?",
        question: { type: "number", answer: 1, hint: "The DAG waits until every listed asset has been updated since its last run." },
        explanation: "It runs when **all** assets have been updated at least once since its last run, and then it has consumed those updates. Three `prices` events before the first `fx_rates` one count as a single \"prices is ready\": **1 run**. Updates after that start the next round.",
      },
      {
        kind: "code",
        title: "When does the consumer run?",
        body: "Write the idea of asset scheduling. `asset_runs(events, needs)` takes the names of updated assets in arrival order (`events`) and the set of assets the DAG needs (`needs`). Return the list of event **indexes** at which a run is created. A run is created when every needed asset has been updated at least once since the last run; then the count starts again. Events for other assets are ignored.\n\n" +
          py(`
asset_runs(
    ["prices", "prices", "fx"],
    {"prices", "fx"},
)
# [2]
asset_runs(
    ["prices", "fx", "prices", "fx"],
    {"prices", "fx"},
)
# [1, 3]
`),
        language: "python",
        starter: `def asset_runs(events, needs):
    runs = []
    # remember which needed assets were updated since the last run
    return None
`,
        solution: `def asset_runs(events, needs):
    runs = []
    waiting = set(needs)
    for i, name in enumerate(events):
        waiting.discard(name)
        if not waiting:
            runs.append(i)
            waiting = set(needs)
    return runs
`,
        tests: [
          { id: "t1", description: "repeats before the last asset still make one run", assertionCode: `_r = asset_runs(["prices", "prices", "fx"], {"prices", "fx"})\nassert _r == [2], f"prices twice then fx is a single run, at event 2: got {_r}"` },
          { id: "t2", description: "round after round", assertionCode: `_r = asset_runs(["prices", "fx", "prices", "fx", "fx"], {"prices", "fx"})\nassert _r == [1, 3], f"each round needs a fresh update of both: got {_r}"\n_r = asset_runs(["prices", "prices", "fx", "fx"], {"prices", "fx"})\nassert _r == [2], f"the run at event 2 used up both prices updates, so the second fx still waits for a new one: got {_r}"` },
          { id: "t3", description: "other assets are ignored", assertionCode: `_r = asset_runs(["logs", "prices", "logs", "fx"], {"prices", "fx"})\nassert _r == [3], f"only prices and fx count: got {_r}"` },
          { id: "t4", description: "one needed asset: every update runs", assertionCode: `_r = asset_runs(["a", "a", "b"], {"a"})\nassert _r == [0, 1], f"with one needed asset each update is a run: got {_r}"\nassert asset_runs(["fx", "fx", "fx"], {"prices", "fx"}) == [], "prices never arrived"` },
        ],
        hints: ["Keep a set of the assets you are still waiting for. Remove each event's name from it.", "When the set becomes empty, record the index and refill the set from `needs`."],
      },
      {
        kind: "recap",
        points: [
          "A **sensor** is a task that checks a condition until it holds or a `timeout` passes. Set a timeout: the default is 7 days.",
          "`poke` holds a worker slot for the whole wait, `reschedule` only during each check, and a **deferrable** sensor hands the wait to the triggerer.",
          "An **asset** is data a task produces (`outlets=[...]`). A DAG with `schedule=[asset]` runs when it is updated; with several assets it waits for all of them, then runs once.",
          "Airflow 2 `Dataset` became `Asset`. Common sensors moved to `airflow.providers.standard`.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 7. Executors, pools and parallelism ───────────────────────────────
  {
    id: "fnd-de-airflow-7-executors-pools",
    title: "Executors, pools and parallelism",
    summary: "The parts of an Airflow installation, the limits that cap how many tasks run at once, and how priority decides who goes first.",
    level: "Advanced",
    minutes: 14,
    xp: 90,
    steps: [
      {
        kind: "explain",
        title: "Who does what",
        body: "A photo-print shop runs hundreds of small jobs a night. Before limits make sense, here are the parts of an Airflow installation:\n\n| Part | Job |\n| --- | --- |\n| **dag processor** | parses the DAG files |\n| **scheduler** | decides which task instances are ready and hands them to the executor |\n| **executor** | the way tasks get to workers. Its logic runs inside the scheduler process |\n| **workers** | run the tasks |\n| **triggerer** | waits for deferred tasks with async code |\n| **API server** | the UI and the API |\n| **metadata database** | the state of every DAG, run and task |\n\nThe **executor** is a setting (`executor` in the `[core]` section; the default is `LocalExecutor`):\n\n- **LocalExecutor** runs tasks in processes that the scheduler starts on its own machine: the simplest choice.\n- **CeleryExecutor** puts tasks on a queue, and long-lived workers pull from it.\n- **KubernetesExecutor** starts a container (a pod) for each task.\n\nSince Airflow 2.10 you can configure several executors and pick one per task. Airflow 3 removed the hybrid `LocalKubernetesExecutor` and `CeleryKubernetesExecutor`; use multiple executors instead. In Airflow 3, task code also no longer talks to the metadata database directly.",
      },
      {
        kind: "explain",
        title: "Four limits, one winner",
        body: "A ready task runs only when **every** limit allows it. These are the main ones, with their default values:\n\n- **Tasks running at once, per scheduler.** Setting: `parallelism` in `[core]`. Default: **32**.\n- **Tasks running at once in one DAG run.** Setting: `max_active_tasks_per_dag`. Default: **16**.\n- **Runs of one DAG at once.** Setting: `max_active_runs_per_dag`. Default: **16**.\n- **Slots in the `default_pool`.** Setting: `default_pool_task_slot_count`. Default: **128**.\n\nMost installations have one scheduler, so `parallelism` is the limit for everything. With two schedulers it is 64.\n\nA **pool** is a named set of slots that tasks share. A task takes one slot (more with `pool_slots`). Tasks use `default_pool` unless you give them another, which is how you protect a fragile system: a pool `vendor_api` with 3 slots means never more than 3 tasks hit that API together, however many workers you have.\n\n" +
          py(`
from airflow.sdk import task


@task(
    pool="vendor_api",
    pool_slots=1,
    priority_weight=5,
)
def fetch_page(page):
    ...
`) +
          "\n\nPools are managed in the UI under Admin, Pools. When a pool is full, runnable tasks wait in the `scheduled` state; a pool with `-1` slots is unlimited.",
      },
      {
        kind: "question",
        title: "Count the slots",
        body: "A shop has one scheduler and 10 DAGs. Each DAG has one run, with 20 tasks ready right now. Every task uses the `default_pool` and one slot. The settings are the defaults above, and the workers are not a limit. Find how many tasks run at the same time.",
        question: { type: "number", answer: 32, hint: "Work out what each limit would allow on its own, then take the smallest." },
        explanation: "Each DAG run may run 16 tasks, so up to 160 could start, and the pool has 128 slots. But `parallelism` allows only 32 task instances at once for the one scheduler: **32**. The tightest limit wins.",
      },
      {
        kind: "question",
        title: "Stuck in scheduled",
        body: "Several tasks have been `scheduled` for an hour, workers are idle, and the DAG is not paused. What is the most likely cause?",
        question: {
          type: "choice",
          options: ["The pool they use has no free slots", "The tasks are `up_for_retry`", "The DAG file has a syntax error", "The retries are set too high"],
          answer: 0,
          feedback: {
            1: "A task waiting for a retry shows `up_for_retry`, not `scheduled`.",
            2: "A broken file would make the DAG disappear or show an import error. These tasks already exist.",
            3: "Retries only matter after a failure.",
          },
          hint: "When a pool is full, runnable tasks stay `scheduled`.",
        },
        explanation: "`scheduled` means \"dependencies met, waiting for a slot\". With idle workers, the slot that is missing is a **pool** slot (or a DAG or installation limit). Sensors in `poke` mode, which hold a slot while they wait, are a classic way to use them all up.",
      },
      {
        kind: "question",
        title: "Predict the fan-out",
        body: "A DAG fetches once, then four tasks run in parallel (3 minutes each), then one merges. As `task:minutes after upstream`: `fetch:1, a:3 after fetch, b:3 after fetch, c:3 after fetch, d:3 after fetch, merge:1 after a b c d`. With only **2 worker slots** and nothing failing, how many minutes does the run take?",
        widget: {
          type: "viz-lab",
          props: { sim: "dag-scheduler", input: "fetch:1, a:3 after fetch, b:3 after fetch, c:3 after fetch, d:3 after fetch, merge:1 after a b c d", allow: ["run"], title: "Run it with 1, 2 and 4 slots" },
          after: true,
        },
        question: { type: "number", answer: 8, hint: "fetch takes 1 minute. Then the four 3-minute tasks go two at a time. Then merge." },
        explanation: "fetch 0 to 1. a and b run 1 to 4, then c and d run 4 to 7, then merge 7 to 8: **8 minutes**. With 4 slots it would be 5 (the longest chain: 1 + 3 + 1), and with 1 slot 14. More slots help until you reach the **critical path**.",
      },
      {
        kind: "explain",
        title: "Who goes first",
        body: "When more tasks are ready than slots are free, **priority** decides. Each task has a `priority_weight` (default 1). The default `weight_rule`, `downstream`, makes a task's effective weight its own weight plus the weights of **all of its downstream descendants**, so a task with a long chain behind it goes before a leaf. Starting the long chain early keeps the whole run short.\n\nThe lab uses the same idea: the ready task with the most tasks downstream starts first (ties go to the one listed first; Airflow does not promise an order for ties). In the lab, ready tasks that find no free worker slot show as `queued`; when a pool or `parallelism` is the limit, Airflow keeps them `scheduled` instead. Change `priority_weight` or `weight_rule` (`upstream`, `absolute`) on a task when you know better.",
      },
      {
        kind: "question",
        title: "Priority in the lab",
        body: "Run a few DAGs, then answer two practice questions about who starts first and what a join does.",
        widget: {
          type: "viz-lab",
          props: { sim: "dag-scheduler", input: "start:1, fast:1 after start, slow:6 after start, join:2 after fast slow", allow: ["run"], practice: ["first-in-line", "fastest"] },
        },
        question: { type: "widget", goal: { practiceCorrect: 2 }, prompt: "Answer two practice questions correctly.", hint: "The default priority counts the tasks downstream, directly or not." },
        explanation: "Priority counts every descendant, not only direct children, and only matters when tasks compete for slots. The fastest possible run is the longest chain by minutes, whatever the number of slots.",
      },
      {
        kind: "code",
        title: "Pick the next tasks",
        body: "Write `next_tasks(deps, ready, free)`. `deps` maps each task to the tasks it waits for (a task missing from `deps` has none). `ready` lists the tasks that may start, in listing order. `free` is the number of free slots. Return the tasks to start now: the ones with the **most tasks downstream** (directly or not) first, ties in the order of `ready`, at most `free` of them.\n\n" +
          py(`
deps = {"b": ["a"], "c": ["a"], "d": ["b"]}
next_tasks(deps, ["c", "b"], 1)
# ["b"]: d waits for b
`),
        language: "python",
        starter: `def next_tasks(deps, ready, free):
    return None
`,
        solution: `def next_tasks(deps, ready, free):
    below = {t: set() for t in ready}
    for task in ready:
        frontier = [task]
        while frontier:
            u = frontier.pop()
            for t, needs in deps.items():
                if u in needs and t not in below[task]:
                    below[task].add(t)
                    frontier.append(t)
    order = sorted(ready, key=lambda t: -len(below[t]))
    return order[:free]
`,
        tests: [
          { id: "t1", description: "the task with a chain behind it goes first", assertionCode: `deps = {"b": ["a"], "c": ["a"], "d": ["b"]}\n_r = next_tasks(deps, ["c", "b"], 1)\nassert _r == ["b"], f"d waits for b, nothing waits for c, so b first: got {_r}"` },
          { id: "t2", description: "downstream means all descendants", assertionCode: `deps = {"p": ["x"], "q": ["x"], "z": ["y"], "w": ["z"], "v": ["w"]}\n_r = next_tasks(deps, ["x", "y"], 1)\nassert _r == ["y"], f"y has 3 tasks behind it (z, w, v), x only 2: got {_r}"` },
          { id: "t3", description: "ties keep the listing order, and only free slots are filled", assertionCode: `deps = {"m": ["a", "b", "c"]}\n_r = next_tasks(deps, ["c", "a", "b"], 2)\nassert _r == ["c", "a"], f"a, b and c each have 1 task behind them: ties keep the given order, got {_r}"` },
          { id: "t4", description: "no free slot, no start", assertionCode: `_r = next_tasks({"b": ["a"]}, ["a"], 0)\nassert _r == [], f"with no free slot nothing starts: got {_r}"\n_r = next_tasks({}, ["a", "b"], 5)\nassert _r == ["a", "b"], f"fewer ready tasks than slots: all start in order, got {_r}"` },
          { id: "t5", description: "a task reached by two paths counts once", assertionCode: `deps = {"p": ["x"], "q": ["x"], "end": ["p", "q"], "k": ["y"], "l": ["k"], "m": ["l"]}\n_r = next_tasks(deps, ["y", "x"], 1)\nassert _r == ["y"], f"x has p, q and end behind it (3, end counts once), y has k, l and m (3): a tie, so y, listed first, wins. Got {_r}"` },
        ],
        hints: ["For each ready task, collect every task that waits for it, then for those, and so on (a loop over a `frontier` list).", "`sorted` is stable, so sorting by `-len(below[t])` keeps ties in their original order."],
      },
      {
        kind: "recap",
        points: [
          "The scheduler decides, the **executor** hands tasks to workers (Local, Celery or Kubernetes), and the metadata database holds the state.",
          "A task runs only when every limit allows it: `parallelism` (32 per scheduler), `max_active_tasks_per_dag` (16 per DAG run), `max_active_runs_per_dag` (16) and its **pool** (`default_pool` has 128 slots).",
          "A full pool leaves runnable tasks `scheduled`. Use a small pool to protect a fragile system.",
          "More slots speed a DAG up only to its **critical path**, the longest chain by time.",
          "Priority: `priority_weight` (default 1) with `weight_rule=downstream` favours tasks with long chains behind them.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 8. Backfills and catch-up ───────────────────────────────
  {
    id: "fnd-de-airflow-8-backfills",
    title: "Backfills and catch-up",
    summary: "Running the past: catchup, the Airflow 3 backfill command and reprocess behaviours, idempotent tasks, and a checklist for Airflow 2 code.",
    level: "Advanced",
    minutes: 15,
    xp: 100,
    steps: [
      {
        kind: "explain",
        title: "Running the past",
        body: "A tram operator counts passengers per day. Two things send a DAG back in time:\n\n- **Catchup**: the scheduler fills in schedule times it missed (a new DAG, or a paused one). In Airflow 3 it is **off by default**. With `catchup=True` it creates a run for each missed time since the last run, in order, up to `max_active_runs`.\n- **Backfill**: you ask for a historical range on purpose, after fixing a bug or adding a source. In Airflow 3 it is a command:\n\n" +
          "~~~shell\nairflow backfill create \\\n    --dag-id tram_daily \\\n    --from-date 2026-03-01 \\\n    --to-date 2026-03-05 \\\n    --reprocess-behavior failed \\\n    --max-active-runs 3\n~~~\n\n" +
          "The runs follow the DAG's schedule, so a daily DAG gets one run per day in the range. `--run-backwards` does the newest days first. `--max-active-runs` caps how many of the backfill's runs go at once, apart from the DAG's own `max_active_runs`. A dry run lists the dates that would be considered.\n\n**Airflow 2 note:** the command was `airflow dags backfill`. Airflow 3 documents `airflow backfill create` and a backfill form in the UI.",
      },
      {
        kind: "question",
        title: "What about the runs that exist?",
        body: "A range may contain days that already ran. `--reprocess-behavior` decides what happens to them: `none` (only missing runs), `failed` (missing and failed ones) or `completed` (every run, finished ones too). A day that already has a run does not get a second one: Airflow clears the old run and runs it again. A day whose latest run is still running or queued is never started again. Step through a range of five days.",
        widget: {
          type: "iv-trace",
          props: {
            title: "tram_daily, backfill 03-01 to 03-05",
            frames: [
              {
                tables: {
                  tables: [
                    {
                      id: "runs",
                      title: "dag runs",
                      sub: "tram_daily",
                      columns: ["date", "state"],
                      rows: [
                        { id: "r1", cells: ["03-01", "success"] },
                        { id: "r2", cells: ["03-02", "failed"] },
                        { id: "r3", cells: ["03-03", "no run"] },
                        { id: "r4", cells: ["03-04", "running"] },
                        { id: "r5", cells: ["03-05", "success"] },
                      ],
                    },
                  ],
                },
                note: "Five days. Day 3 never ran, day 2 failed, day 4 is running right now.",
                pick: { prompt: "With `--reprocess-behavior none`, which day does the backfill run? Tap it.", answer: "r3" },
              },
              {
                tables: {
                  rows: {
                    runs: [
                      { id: "r1", cells: ["03-01", "success"] },
                      { id: "r2", cells: ["03-02", "failed"] },
                      { id: "r3", cells: ["03-03", "queued"] },
                      { id: "r4", cells: ["03-04", "running"] },
                      { id: "r5", cells: ["03-05", "success"] },
                    ],
                  },
                  badges: { r3: "new" },
                  roles: { swap: ["r3"] },
                },
                note: "`none` fills only the gap. The failed day stays failed, and the running day is left alone.",
                pick: { prompt: "With `failed`, the backfill runs one more day. Tap it.", answer: "r2" },
              },
              {
                tables: {
                  rows: {
                    runs: [
                      { id: "r1", cells: ["03-01", "success"] },
                      { id: "r2", cells: ["03-02", "queued"] },
                      { id: "r3", cells: ["03-03", "queued"] },
                      { id: "r4", cells: ["03-04", "running"] },
                      { id: "r5", cells: ["03-05", "success"] },
                    ],
                  },
                  badges: { r2: "again", r3: "new" },
                  roles: { swap: ["r2", "r3"] },
                },
                note: "`failed` adds the failed day to the missing one: its old run is cleared and queued again. Successful days stay as they are.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer both picks.", hint: "`none` means no run at all exists for the date. `failed` also includes runs that ended failed." },
        explanation: "`none` creates runs only for dates with no run. `failed` adds the dates whose run failed. `completed` also re-runs the ones that succeeded. A date whose run is still running or queued is skipped under all three.",
      },
      {
        kind: "question",
        title: "Everything again",
        body: "Use the same five days (03-01 success, 03-02 failed, 03-03 no run, 03-04 running, 03-05 success). Find how many of these days `--reprocess-behavior completed` runs.",
        question: { type: "number", answer: 4, hint: "It covers missing, failed and successful days, but never one that is still running." },
        explanation: "03-01, 03-02, 03-03 and 03-05: **4**. 03-03 gets its first run and the other three are cleared and run again. 03-04 is still running, so it is left alone under every behaviour.",
      },
      {
        kind: "explain",
        title: "A backfill only works on idempotent tasks",
        body: "A backfill runs your tasks again for old dates, so each run must produce the same result whenever it runs and however often (the **idempotent** loads of the data pipelines module). A task that appends the day's rows with `INSERT` doubles them the second time. One that **replaces the day's partition**, or merges by key, does not.\n\nThe day has to come from the run, not from the clock:\n\n" +
          py(`
from airflow.sdk import (
    task,
    get_current_context,
)


@task
def load_day():
    ctx = get_current_context()
    start = ctx["data_interval_start"]
    end = ctx["data_interval_end"]
    # delete the rows with
    # start <= ts < end,
    # then insert the day again
    ...
`) +
          "\n\nBecause a backfill creates runs by the DAG's schedule, the timetable matters here. With the Airflow 3 default trigger timetable, `data_interval_start` equals `data_interval_end`, so the code above would delete and load nothing. Use a data interval timetable (lesson 3), or compute \"the day before `logical_date`\" on purpose. A run without a logical date (started by an asset, or by hand without one) has neither key, so `ctx[\"data_interval_start\"]` stops with a `KeyError`: better than loading the wrong day.\n\nAvoid `datetime.now()` and `date.today()` inside tasks: they give today's date in a run meant for March.",
      },
      {
        kind: "question",
        title: "A backfill that doubles",
        body: "A task appends the day's rows with a plain `INSERT`, no delete. You backfill 03-01 to 03-05 with `--reprocess-behavior completed`, and days 1 to 3 had already succeeded. What happens?",
        question: {
          type: "choice",
          options: ["Days 1 to 3 now have their rows twice", "Airflow detects the rows already exist and skips them", "The backfill fails on day 1 with a duplicate error", "Nothing changes: completed runs are never re-run"],
          answer: 0,
          feedback: {
            1: "Airflow knows run states, not what your task wrote.",
            2: "Plain inserts only fail if the table has a unique key that you did not describe.",
            3: "That is `none`. `completed` re-runs finished runs.",
          },
          hint: "What does `completed` do to days that already succeeded?",
        },
        explanation: "The orchestrator tracks the *state of runs*, not your data. If a rerun adds rows instead of replacing the day's rows, every rerun duplicates them. Make the task replace or merge, and a backfill becomes safe.",
      },
      {
        kind: "question",
        title: "The command",
        body: "Complete the command that re-runs the days that **failed or never ran** in March.",
        question: {
          type: "blanks",
          language: "shell",
          code: `airflow ___ create \\
    --dag-id tram_daily \\
    --from-date 2026-03-01 \\
    --to-date 2026-03-31 \\
    --reprocess-behavior ___`,
          answers: [["backfill"], ["failed"]],
          options: ["backfill", "dags backfill", "failed", "none", "completed"],
          hint: "In Airflow 3 `backfill` is its own command group, and one behaviour means \"missing plus failed\".",
        },
        explanation: "`airflow backfill create` is the Airflow 3 form (Airflow 2 used `airflow dags backfill`). `--reprocess-behavior failed` covers missing and failed runs and leaves successful ones alone.",
      },
      {
        kind: "code",
        title: "Plan a backfill",
        body: "Write `plan_backfill(existing, dates, behavior, backwards=False)`. `existing` maps an ISO date to the state of its latest run (`\"success\"`, `\"failed\"`, `\"running\"` or `\"queued\"`); a date missing from it has no run. `dates` is the range in ascending order. Return the dates the backfill runs, in order (newest first when `backwards` is true):\n\n- a date whose run is `running` or `queued` is never included;\n- `\"none\"`: only dates with no run;\n- `\"failed\"`: dates with no run or a failed run;\n- `\"completed\"`: dates with no run, a failed run or a successful one.\n\n" +
          py(`
plan_backfill(
    {"03-02": "failed"},
    ["03-01", "03-02"],
    "failed",
)
# ["03-01", "03-02"]
`),
        language: "python",
        starter: `def plan_backfill(existing, dates, behavior, backwards=False):
    return None
`,
        solution: `def plan_backfill(existing, dates, behavior, backwards=False):
    redo = {"none": set(), "failed": {"failed"}, "completed": {"failed", "success"}}[behavior]
    out = []
    for d in dates:
        state = existing.get(d)
        if state is None or state in redo:
            out.append(d)
    return out[::-1] if backwards else out
`,
        tests: [
          { id: "t1", description: "none fills only the gaps", assertionCode: `ex = {"03-01": "success", "03-02": "failed", "03-04": "running", "03-05": "success"}\n_r = plan_backfill(ex, ["03-01", "03-02", "03-03", "03-04", "03-05"], "none")\nassert _r == ["03-03"], f"only 03-03 has no run: got {_r}"` },
          { id: "t2", description: "failed adds the failed runs", assertionCode: `ex = {"03-01": "success", "03-02": "failed", "03-04": "running", "03-05": "success"}\n_r = plan_backfill(ex, ["03-01", "03-02", "03-03", "03-04", "03-05"], "failed")\nassert _r == ["03-02", "03-03"], f"missing plus failed: got {_r}"` },
          { id: "t3", description: "completed re-runs finished runs but never a running one", assertionCode: `ex = {"03-01": "success", "03-02": "failed", "03-04": "running", "03-05": "success", "03-06": "queued"}\n_r = plan_backfill(ex, ["03-01", "03-02", "03-03", "03-04", "03-05", "03-06"], "completed")\nassert _r == ["03-01", "03-02", "03-03", "03-05"], f"03-04 is running and 03-06 is queued, so they are left alone: got {_r}"` },
          { id: "t4", description: "newest first", assertionCode: `_r = plan_backfill({}, ["03-01", "03-02", "03-03"], "none", backwards=True)\nassert _r == ["03-03", "03-02", "03-01"], f"backwards starts with the newest day: got {_r}"` },
        ],
        hints: ["Look up each date with `existing.get(date)`; `None` means no run exists.", "Make a set of the states that each behaviour re-runs, and test `state in that_set`. A running state is never in any set."],
      },
      {
        kind: "explain",
        title: "Reading an Airflow 2 DAG in an Airflow 3 world",
        body: "When you open a DAG written for Airflow 2, check these first. The imports:\n\n" +
          py(`
# In older code
from airflow import DAG
from airflow.decorators import dag, task
from airflow.operators.bash import (
    BashOperator,
)

# In Airflow 3
from airflow.sdk import DAG, dag, task
from airflow.providers.standard.operators.bash import (
    BashOperator,
)
`) +
          "\n\nEverything else, as pairs of old and new:\n\n- `schedule_interval=` and `timetable=` become one argument, `schedule=`.\n- A cron string meant \"the day that just ended\". Now a cron string is a **trigger** timetable; use `CronDataIntervalTimetable` for contiguous intervals.\n- `catchup` was on unless set; now it is off unless set.\n- `execution_date`, `next_ds`, `prev_execution_date` and `yesterday_ds` are not in the task context any more; use `logical_date` and the data interval.\n- `xcom_pull()` with no `task_ids` now pulls only from the current task: pass `task_ids`.\n- `Dataset` and `DatasetAlias` became `Asset` and `AssetAlias`.\n- SubDAGs and SLAs are removed: use task groups and assets, and deadline alerts.\n- `airflow dags backfill` became `airflow backfill create`.\n- Tasks using the Airflow database or `/api/v1` get no direct database access; the REST API is `/api/v2`.\n- `LocalKubernetesExecutor` and `CeleryKubernetesExecutor` are removed: configure multiple executors.\n\nMost of these are small edits. The one that changes **what data a run processes** is the timetable, so check that one with a test run first.",
      },
      {
        kind: "recap",
        points: [
          "**Catchup** fills schedule times a DAG missed. It is off by default in Airflow 3 (it was on in Airflow 2).",
          "A **backfill** reruns a chosen range: `airflow backfill create --dag-id ... --from-date ... --to-date ... --reprocess-behavior none|failed|completed`.",
          "A date whose run is still running or queued is never started again, whatever the behaviour.",
          "Backfills are only safe for **idempotent** tasks that replace or merge the interval, and take the date from the run, not the clock.",
          "Runs follow the DAG's timetable, so check the data interval of your timetable before you backfill.",
        ],
      },
    ],
  },
];
