import type { ConceptLesson, Module } from "../../learn/types.ts";

/** Module: dbt: models, materializations, tests, macros, snapshots and deployment. Lesson ids: fnd-de-dbt-<n>-<slug>. */
const lessons: ConceptLesson[] = [];

export const deDbtModule: Module = {
  id: "de-dbt",
  part: "data-eng",
  title: "dbt: transformations as code",
  blurb: "Models and ref, materializations, incremental models, tests, Jinja and macros, snapshots, and shipping dbt with environments and CI.",
  icon: "layers",
  lessons,
};
