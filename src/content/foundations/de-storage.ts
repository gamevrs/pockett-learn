import type { Module } from "../../learn/types.ts";
import { deStorageLessonsA } from "./de-storage-a.ts";
import { deStorageLessonsB } from "./de-storage-b.ts";

/** Module: storage: row and column files, Parquet, partitioning, compaction and table formats. Lesson ids: fnd-de-storage-<n>-<slug>. */
export const deStorageModule: Module = {
  id: "de-storage",
  part: "data-eng",
  title: "Files, lakes and warehouses",
  blurb: "Row and column layouts, compression, Parquet files, partitions, small files, clustering, and table formats such as Iceberg and Delta.",
  icon: "warehouse",
  lessons: [...deStorageLessonsA, ...deStorageLessonsB],
};
