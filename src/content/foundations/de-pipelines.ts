import type { ConceptLesson, Module } from "../../learn/types.ts";

/** Module: pipelines: moving data on a schedule or as a stream, loading it safely more than once, checking it, and keeping it fresh. Lesson ids: fnd-de-pipelines-<n>-<slug>. */
const lessons: ConceptLesson[] = [];

export const dePipelinesModule: Module = {
  id: "de-pipelines",
  part: "data-eng",
  title: "Data pipelines",
  blurb: "Batch and streaming, incremental loads and change data capture, storage layers, backfills, late data, quality checks and schema changes.",
  icon: "workflow",
  lessons,
};
