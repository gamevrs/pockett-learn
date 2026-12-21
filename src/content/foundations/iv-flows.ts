import type { ConceptLesson, Module } from "../../learn/types.ts";

const lessons: ConceptLesson[] = [];

export const ivFlowsModule: Module = {
  id: "iv-flows",
  part: "interview",
  title: "Advanced graphs: all pairs, flows and matching",
  blurb: "Floyd-Warshall, maximum flow and minimum cut, bipartite matching, and finding cycles with two pointers.",
  icon: "network",
  lessons,
};
