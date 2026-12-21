import type { Module } from "../../learn/types.ts";
import { ivHardLessonsA } from "./iv-hard-a.ts";
import { ivHardLessonsB } from "./iv-hard-b.ts";

/** Module: recursion trees and the master theorem, convex hulls, polygons, NP-completeness and approximation. */
export const ivHardModule: Module = {
  id: "iv-hard",
  part: "interview",
  title: "Recursion, geometry and hard problems",
  blurb: "Recursion trees and the master theorem, convex hulls, polygons, NP-completeness and approximation.",
  icon: "atom",
  lessons: [...ivHardLessonsA, ...ivHardLessonsB],
};
