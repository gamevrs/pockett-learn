import type { Module } from "../../learn/types.ts";
import { deModelingLessonsA } from "./de-modeling-a.ts";
import { deModelingLessonsB } from "./de-modeling-b.ts";

/** Module: data modeling: grain, keys, facts and dimensions, history, events, nested data and double counting. Lesson ids: fnd-de-modeling-<n>-<slug>. */
export const deModelingModule: Module = {
  id: "de-modeling",
  part: "data-eng",
  title: "Data modeling",
  blurb: "What one row means, keys, star schemas, fact tables, slowly changing dimensions, sessions, nested data and the traps that count things twice.",
  icon: "table",
  lessons: [...deModelingLessonsA, ...deModelingLessonsB],
};
