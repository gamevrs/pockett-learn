import type { Module } from "../../learn/types.ts";
import { ivFlowsLessonsA } from "./iv-flows-a.ts";
import { ivFlowsLessonsB } from "./iv-flows-b.ts";

/** Module: advanced interview graphs. Floyd-Warshall, maximum flow and minimum cut, bipartite matching, tortoise and hare. */
export const ivFlowsModule: Module = {
  id: "iv-flows",
  part: "interview",
  title: "Advanced graphs: all pairs, flows and matching",
  blurb: "Floyd-Warshall, maximum flow and minimum cut, bipartite matching, and finding cycles with two pointers.",
  icon: "network",
  lessons: [...ivFlowsLessonsA, ...ivFlowsLessonsB],
};
