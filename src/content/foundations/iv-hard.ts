import type { ConceptLesson, Module } from "../../learn/types.ts";

const lessons: ConceptLesson[] = [];

export const ivHardModule: Module = {
  id: "iv-hard",
  part: "interview",
  title: "Recursion, geometry and hard problems",
  blurb: "Recursion trees and the master theorem, convex hulls, polygons, NP-completeness and approximation.",
  icon: "atom",
  lessons,
};
