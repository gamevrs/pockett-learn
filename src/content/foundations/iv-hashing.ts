import type { ConceptLesson, Module } from "../../learn/types.ts";

const lessons: ConceptLesson[] = [];

export const ivHashingModule: Module = {
  id: "iv-hashing",
  part: "interview",
  title: "Hash tables inside out and string search",
  blurb: "Chaining, open addressing with probing and tombstones, load factor and resizing, and Boyer-Moore search.",
  icon: "binary",
  lessons,
};
