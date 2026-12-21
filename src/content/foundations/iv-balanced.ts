import type { ConceptLesson, Module } from "../../learn/types.ts";

const lessons: ConceptLesson[] = [];

export const ivBalancedModule: Module = {
  id: "iv-balanced",
  part: "interview",
  title: "Balanced search trees",
  blurb: "AVL rotations, 2-4 and B-trees, splay trees, skip lists, and heap sort with an O(n) build.",
  icon: "tree",
  lessons,
};
