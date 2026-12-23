import type { ConceptLesson, Module } from "../../learn/types.ts";

/** Module: Airflow: DAGs, schedules, task states, sensors, executors and backfills. Lesson ids: fnd-de-airflow-<n>-<slug>. */
const lessons: ConceptLesson[] = [];

export const deAirflowModule: Module = {
  id: "de-airflow",
  part: "data-eng",
  title: "Orchestration with Airflow",
  blurb: "From cron to a DAG, schedules and data intervals, retries, passing data, sensors, executors and pools, backfills and catch-up.",
  icon: "calendar",
  lessons,
};
