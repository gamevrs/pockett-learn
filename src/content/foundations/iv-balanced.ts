import type { Module } from "../../learn/types.ts";
import { ivBalancedLessonsA } from "./iv-balanced-a.ts";
import { ivBalancedLessonsB } from "./iv-balanced-b.ts";

export const ivBalancedModule: Module = {
  id: "iv-balanced",
  part: "interview",
  title: "Balanced search trees",
  blurb: "AVL rotations, 2-4 and B-trees, splay trees, skip lists, and heap sort with an O(n) build.",
  icon: "tree",
  lessons: [...ivBalancedLessonsA, ...ivBalancedLessonsB],
};
