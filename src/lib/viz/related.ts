/**
 * "Related lessons" on /visualize/<slug>: sim slug → Foundations lesson ids (fnd-…), shown in this order.
 * Only the lead edits this file. scripts/validate-content.mjs checks every slug and lesson id exists.
 */
export const RELATED_LESSONS: Record<string, string[]> = {
  // lists
  "array-list": ["fnd-dsa-3-arrays-lists", "fnd-iv-arrays-1-array", "fnd-iv-hashing-3-resizing"],
  "singly-linked-list": ["fnd-dsa-3-arrays-lists", "fnd-iv-pointers-7-linked-list"],
  "doubly-linked-list": ["fnd-iv-pointers-8-doubly-linked-list", "fnd-iv-ranges-3-design", "fnd-dsa-3-arrays-lists"],
  "circular-linked-list": ["fnd-iv-pointers-7-linked-list", "fnd-iv-pointers-5-queue", "fnd-iv-arrays-6-simulation"],
  stack: ["fnd-dsa-4-stacks-queues", "fnd-iv-pointers-3-stack", "fnd-iv-pointers-4-monotonic-stack"],
  queue: ["fnd-dsa-4-stacks-queues", "fnd-iv-pointers-5-queue", "fnd-dsa-9-graphs"],
  deque: ["fnd-iv-pointers-6-monotonic-queue", "fnd-iv-pointers-5-queue", "fnd-dsa-4-stacks-queues"],

  // trees
  bst: ["fnd-dsa-8-trees", "fnd-iv-trees-6-bst", "fnd-iv-trees-2-binary-tree", "fnd-iv-trees-9-ordered-set"],
  avl: ["fnd-iv-balanced-1-avl", "fnd-iv-trees-9-ordered-set", "fnd-iv-trees-6-bst"],
  "two-four-tree": ["fnd-iv-balanced-2-b-tree", "fnd-data-1-index-btree", "fnd-iv-trees-9-ordered-set"],
  "splay-tree": ["fnd-iv-balanced-3-splay-tree", "fnd-iv-trees-6-bst"],
  "skip-list": ["fnd-iv-balanced-4-skip-list", "fnd-iv-trees-9-ordered-set", "fnd-iv-math-7-randomized"],
  heap: ["fnd-iv-trees-7-heap", "fnd-iv-balanced-5-heap-sort", "fnd-iv-ranges-5-data-stream", "fnd-iv-graphs-4-shortest-path"],
  trie: ["fnd-iv-trees-8-trie", "fnd-iv-trees-1-tree"],

  // hashing
  "hash-chaining": ["fnd-iv-hashing-1-chaining", "fnd-dsa-5-hash-maps", "fnd-iv-hashing-3-resizing", "fnd-iv-arrays-3-hash-table"],
  "hash-probing": ["fnd-iv-hashing-2-open-addressing", "fnd-iv-hashing-3-resizing", "fnd-dsa-5-hash-maps"],

  // sorting
  "bubble-sort": ["fnd-dsa-7-sorting", "fnd-iv-sorting-1-sorting"],
  "cocktail-sort": ["fnd-dsa-7-sorting", "fnd-iv-sorting-1-sorting"],
  "selection-sort": ["fnd-dsa-7-sorting", "fnd-iv-sorting-1-sorting"],
  "insertion-sort": ["fnd-dsa-7-sorting", "fnd-iv-sorting-1-sorting"],
  "shell-sort": ["fnd-dsa-7-sorting", "fnd-iv-sorting-1-sorting"],
  "merge-sort": ["fnd-iv-sorting-2-merge-sort", "fnd-dsa-7-sorting", "fnd-iv-sorting-8-divide-and-conquer", "fnd-iv-hard-1-recursion-trees"],
  "quick-sort": ["fnd-iv-sorting-3-quickselect", "fnd-iv-math-7-randomized", "fnd-iv-sorting-8-divide-and-conquer", "fnd-dsa-7-sorting"],
  quickselect: ["fnd-iv-sorting-3-quickselect", "fnd-iv-math-7-randomized"],
  "heap-sort": ["fnd-iv-balanced-5-heap-sort", "fnd-iv-trees-7-heap", "fnd-iv-sorting-1-sorting"],
  "counting-sort": ["fnd-iv-sorting-4-counting-sort", "fnd-iv-arrays-4-counting", "fnd-iv-sorting-6-radix-sort"],
  "lsd-radix-sort": ["fnd-iv-sorting-6-radix-sort", "fnd-iv-sorting-4-counting-sort", "fnd-iv-sorting-5-bucket-sort"],

  // strings
  "brute-force-match": ["fnd-iv-strings-3-kmp", "fnd-iv-strings-2-rolling-hash", "fnd-iv-hashing-4-boyer-moore"],
  kmp: ["fnd-iv-strings-3-kmp"],
  "z-function": ["fnd-iv-strings-3-kmp"],
  "rabin-karp": ["fnd-iv-strings-2-rolling-hash", "fnd-iv-strings-1-hash-function"],
  "boyer-moore": ["fnd-iv-hashing-4-boyer-moore", "fnd-iv-strings-3-kmp"],
  "suffix-array": ["fnd-iv-strings-4-suffix-array", "fnd-iv-strings-2-rolling-hash"],

  // graphs
  "graph-representations": ["fnd-iv-graphs-1-graph-theory", "fnd-dsa-9-graphs"],
  bfs: ["fnd-dsa-9-graphs", "fnd-iv-trees-5-bfs", "fnd-iv-graphs-1-graph-theory", "fnd-iv-graphs-4-shortest-path"],
  dfs: ["fnd-iv-trees-4-dfs", "fnd-iv-graphs-1-graph-theory", "fnd-iv-graphs-2-topological-sort", "fnd-iv-graphs-7-bridges"],
  "topological-sort": ["fnd-iv-graphs-2-topological-sort"],
  "union-find": ["fnd-iv-graphs-3-union-find", "fnd-iv-graphs-5-spanning-tree", "fnd-iv-graphs-1-graph-theory"],
  dijkstra: ["fnd-iv-graphs-4-shortest-path", "fnd-iv-trees-7-heap"],
  "bellman-ford": ["fnd-iv-graphs-4-shortest-path", "fnd-iv-flows-1-floyd-warshall"],
  "floyd-warshall": ["fnd-iv-flows-1-floyd-warshall", "fnd-iv-graphs-4-shortest-path"],
  kruskal: ["fnd-iv-graphs-5-spanning-tree", "fnd-iv-graphs-3-union-find"],
  prim: ["fnd-iv-graphs-5-spanning-tree", "fnd-iv-trees-7-heap"],
  scc: ["fnd-iv-graphs-6-strongly-connected", "fnd-iv-graphs-2-topological-sort"],
  "bridges-articulation": ["fnd-iv-graphs-7-bridges"],
  "eulerian-path": ["fnd-iv-graphs-8-eulerian"],
  "max-flow": ["fnd-iv-flows-2-max-flow", "fnd-iv-flows-3-bipartite-matching"],
  "bipartite-matching": ["fnd-iv-flows-3-bipartite-matching", "fnd-iv-flows-2-max-flow"],

  // dynamic programming and recursion
  "recursion-tree": ["fnd-iv-hard-1-recursion-trees", "fnd-iv-dp-1-memoization", "fnd-iv-sorting-8-divide-and-conquer", "fnd-iv-math-1-math"],
  "coin-change": ["fnd-iv-dp-2-dp-1d", "fnd-iv-dp-4-greedy", "fnd-iv-dp-1-memoization"],
  "knapsack-01": ["fnd-iv-dp-3-dp-2d", "fnd-iv-dp-7-meet-in-the-middle"],
  lcs: ["fnd-iv-dp-3-dp-2d"],
  "edit-distance": ["fnd-iv-dp-3-dp-2d"],
  lis: ["fnd-iv-dp-2-dp-1d", "fnd-iv-sorting-7-binary-search"],

  // ranges
  "segment-tree": ["fnd-iv-ranges-1-segment-tree", "fnd-iv-ranges-2-fenwick"],
  "fenwick-tree": ["fnd-iv-ranges-2-fenwick", "fnd-iv-arrays-8-prefix-sum", "fnd-iv-ranges-1-segment-tree"],

  // geometry and maths
  bitmask: ["fnd-iv-math-2-bits", "fnd-iv-dp-6-bitmask", "fnd-iv-arrays-5-enumeration"],
  gcd: ["fnd-iv-math-3-number-theory"],
  sieve: ["fnd-iv-math-3-number-theory"],
  "cycle-finding": ["fnd-iv-flows-4-cycle-finding", "fnd-iv-pointers-7-linked-list"],
  "convex-hull": ["fnd-iv-hard-2-convex-hull", "fnd-iv-math-5-geometry"],
  polygon: ["fnd-iv-hard-3-polygons", "fnd-iv-math-5-geometry"],

  // hard problems and design
  "lru-cache": ["fnd-iv-ranges-3-design", "fnd-iv-pointers-8-doubly-linked-list", "fnd-iv-javascript-4-memoize"],
  "np-reductions": ["fnd-iv-hard-4-np-completeness", "fnd-iv-hard-5-approximation"],
  tsp: ["fnd-iv-hard-5-approximation", "fnd-iv-dp-6-bitmask", "fnd-iv-hard-4-np-completeness"],
  "vertex-cover": ["fnd-iv-hard-5-approximation", "fnd-iv-hard-4-np-completeness"],

  // data systems
  "incremental-load": ["fnd-de-pipelines-5-idempotent", "fnd-de-pipelines-6-late", "fnd-de-pipelines-3-ingestion", "fnd-rel-7-idempotency"],
  "cdc-stream": ["fnd-de-pipelines-3-ingestion", "fnd-data-9-outbox", "fnd-trf-10-delivery"],
  scd2: ["fnd-de-modeling-6-scd", "fnd-de-modeling-2-keys"],
  sessionize: ["fnd-de-modeling-7-sessions"],
  "row-vs-column": ["fnd-de-storage-1-rows-or-columns", "fnd-de-storage-3-parquet"],
  "table-snapshots": ["fnd-de-storage-7-table-formats", "fnd-de-storage-5-small-files"],
  shuffle: ["fnd-de-spark-3-shuffle", "fnd-de-spark-4-partitions"],
  "spark-join": ["fnd-de-spark-5-joins"],
  "data-skew": ["fnd-de-spark-6-skew", "fnd-de-spark-7-aqe"],
  "stream-windows": ["fnd-de-spark-12-streaming", "fnd-de-pipelines-6-late"],
  "kafka-partitions": ["fnd-de-kafka-2-partitions-keys", "fnd-de-kafka-4-consumer-groups", "fnd-de-kafka-5-delivery"],
  "kafka-replication": ["fnd-de-kafka-6-replication", "fnd-de-kafka-3-producers"],
  "dag-scheduler": ["fnd-de-airflow-4-task-life", "fnd-de-airflow-7-executors-pools"],
  "dbt-build": ["fnd-de-dbt-2-models-sources-ref", "fnd-de-dbt-5-tests", "fnd-de-dbt-8-shipping"],
};
