import type { VizCategoryId } from "./types.ts";

/** The hub's sections, in display order. A sim's `category` must be one of these ids. */
export const VIZ_CATEGORIES: readonly { id: VizCategoryId; title: string; blurb: string }[] = [
  { id: "lists", title: "Arrays and lists", blurb: "Linked lists, stacks, queues, deques and dynamic arrays." },
  { id: "trees", title: "Trees and heaps", blurb: "Search trees, balanced trees, heaps and tries." },
  { id: "hashing", title: "Hashing", blurb: "Hash tables, collision handling and hash functions." },
  { id: "sorting", title: "Sorting", blurb: "Comparison sorts and the counting family, pass by pass." },
  { id: "strings", title: "Strings", blurb: "Pattern matching and string algorithms." },
  { id: "graphs", title: "Graphs", blurb: "Traversals, shortest paths, spanning trees and orderings." },
  { id: "dp-recursion", title: "Recursion and DP", blurb: "Recursion trees, memoization and dynamic-programming tables." },
  { id: "ranges", title: "Range queries", blurb: "Prefix sums, segment trees, Fenwick trees and sparse tables." },
  { id: "geometry-math", title: "Geometry and math", blurb: "Convex hulls, sieves, number theory and bit tricks." },
  { id: "complexity", title: "Complexity", blurb: "How running time grows: compare growth rates and count steps." },
  { id: "data-systems", title: "Data systems", blurb: "How data pipelines, warehouses, Spark and Kafka move and store records." },
];

export const VIZ_CATEGORY_IDS: readonly VizCategoryId[] = VIZ_CATEGORIES.map((c) => c.id);

export function categoryTitle(id: string): string {
  return VIZ_CATEGORIES.find((c) => c.id === id)?.title ?? id;
}
