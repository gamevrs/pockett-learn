import type { ConceptLesson, Module } from "../../learn/types.ts";

/** Module: Spark: how a job is planned, split into tasks, shuffled, joined, recovered and tuned. Lesson ids: fnd-de-spark-<n>-<slug>. */
const lessons: ConceptLesson[] = [];

export const deSparkModule: Module = {
  id: "de-spark",
  part: "data-eng",
  title: "Spark",
  blurb: "Driver and executors, lazy plans, shuffles, partitions, joins, skew, memory, fault tolerance and streaming, up to sizing a cluster and reading the Spark UI.",
  icon: "server",
  lessons,
};
