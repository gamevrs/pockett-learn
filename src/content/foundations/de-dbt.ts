import type { ConceptLesson, Module } from "../../learn/types.ts";
import { deDbtLessonsA } from "./de-dbt-a.ts";
import { deDbtLessonsB } from "./de-dbt-b.ts";

/** Module: dbt: models, materializations, tests, macros, snapshots and deployment. Lesson ids: fnd-de-dbt-<n>-<slug>. */
const lessons: ConceptLesson[] = [...deDbtLessonsA, ...deDbtLessonsB];

export const deDbtModule: Module = {
  id: "de-dbt",
  part: "data-eng",
  title: "dbt: transformations as code",
  blurb: "Models and ref, materializations, incremental models, tests, Jinja and macros, snapshots, and shipping dbt with environments and CI.",
  icon: "layers",
  lessons,
};
