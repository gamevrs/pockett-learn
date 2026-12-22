import type { ConceptLesson } from "../../learn/types.ts";

/** Fenced Python block for lesson prose. */
const py = (code: string) => "~~~python\n" + code.trim() + "\n~~~";
/** Fenced plain-text block (diagrams, tables). */
const txt = (code: string) => "~~~text\n" + code.replace(/^\n+|\s+$/g, "") + "\n~~~";
/** Paragraphs joined with blank lines. */
const P = (...paras: string[]) => paras.join("\n\n");

// ── Skip list: lanes as grid rows (top lane first), "H" is the head, "·" is no node on that lane ──
const SKIP0: (number | string)[][] = [
  ["H", "·", "·", "·", 17, "·", "·", "·"],
  ["H", "·", 8, "·", 17, "·", 26, "·"],
  ["H", 3, 8, 12, 17, 21, 26, 30],
];
const SKIP1: (number | string)[][] = [
  ["H", "·", "·", "·", 17, "·", "·", "·", "·"],
  ["H", "·", 8, "·", 17, "·", 24, 26, "·"],
  ["H", 3, 8, 12, 17, 21, 24, 26, 30],
];
const SKIP_CODE = [
  "node = head",
  "for lvl from top lane down to 0:",
  "    while node.next[lvl] and node.next[lvl].key < key:",
  "        node = node.next[lvl]",
  "    update[lvl] = node",
  "node = node.next[0]",
  "return node is not None and node.key == key",
];

const SKIP_SETUP = `import random

MAX_LEVEL = 16

class SkipNode:
    def __init__(self, key, height):
        self.key = key
        self.next = [None] * height

def random_level():
    level = 1
    while level < MAX_LEVEL and random.random() < 0.5:
        level += 1
    return level

def lanes(sl):
    out = []
    for lvl in range(MAX_LEVEL):
        lane, node = [], sl.head.next[lvl]
        while node is not None:
            lane.append(node.key)
            node = node.next[lvl]
        if not lane:
            break
        out.append(lane)
    return out

def lanes_problem(sl, keys):
    ls = lanes(sl)
    if not ls:
        return None if not keys else "the bottom lane is empty"
    if ls[0] != sorted(keys):
        return f"the bottom lane holds {ls[0][:8]}..., expected {sorted(keys)[:8]}..."
    for i, lane in enumerate(ls):
        if lane != sorted(lane):
            return f"lane {i} is not sorted"
        if i and not set(lane) <= set(ls[i - 1]):
            return f"lane {i} has a key that lane {i - 1} lacks"
    return None
`;

// ── Heap sort ──
const HS_CODE = [
  "def heap_sort(a):",
  "    n = len(a)",
  "    for i in range(n // 2 - 1, -1, -1):",
  "        sift_down(a, i, n)",
  "    for end in range(n - 1, 0, -1):",
  "        a[0], a[end] = a[end], a[0]",
  "        sift_down(a, 0, end)",
];

/** Lessons 4 and 5 of "Balanced search trees". */
export const ivBalancedLessonsB: ConceptLesson[] = [
  // ─────────────────────────────── 4. Skip lists ───────────────────────────────
  {
    id: "fnd-iv-balanced-4-skip-list",
    title: "Skip lists: express lanes by coin flip",
    summary: "A sorted linked list with random express lanes: expected O(log n) search, insert and delete without any rotations.",
    minutes: 14,
    xp: 90,
    level: "Advanced",
    steps: [
      {
        kind: "explain",
        title: "A linked list with express lanes",
        body: P(
          "Searching a sorted linked list is O(n): you can only step to the next node. A **skip list** adds express lanes on top. The bottom lane links every key; each lane above links a random subset of the lane below, roughly half as many keys each time.",
          "Each new key gets a **height** by flipping a coin: it always has level 1, and keeps going up a level while the coin says heads. About half the keys reach level 2, a quarter level 3, an eighth level 4, so with n keys there are about log₂ n lanes and 2n pointers in total.",
          txt(`
lane 3  H ----------------------> 17 ---------------------->
lane 2  H --------> 8 ----------> 17 ---------> 26 -------->
lane 1  H --> 3 --> 8 --> 12 ---> 17 --> 21 --> 26 --> 30 ->
`),
          "**Search** starts at the head on the top lane: move right while the next key is smaller than the target, otherwise drop down a lane. **Insert** does the same walk, remembering the last node on each lane (the `update` list), then flips coins for the new node's height and splices it in after those nodes. **Delete** unlinks it from each lane it is on. All three are **expected O(log n)**: no rotations, no rebalancing, only local pointer changes.",
          "This is why skip lists show up in real systems: Redis sorted sets, the in-memory tables of LevelDB and RocksDB, and Java's `ConcurrentSkipListMap`, where touching only a few neighbouring pointers makes lock-free versions practical.",
          "**How to spot it:** *design a skip list*, *a sorted set without a balanced tree*, *ordered map that many threads update*, *expected O(log n) with randomness*.",
          "**Pitfalls:** the bound is **expected**, not worst case (with very bad luck every key has height 1 and it is a plain list); cap the height (16 or 32 lanes is plenty); fill `update` on **every** lane during the walk, because the new node may be taller than any key so far, and then its predecessor on those lanes is the head; and decide up front whether duplicates are allowed.",
        ),
      },
      {
        kind: "question",
        title: "Find 21, then insert 24",
        body: "Rows are lanes, top lane first. `H` is the head and `·` means that key has no node on that lane. Tap where the search goes at each stop.",
        widget: {
          type: "iv-trace",
          props: {
            title: "Right while smaller, else down",
            lang: "text",
            frames: [
              { grid: SKIP0, cells: [{ r: 0, c: 0, tone: "active" }], code: SKIP_CODE, line: 1, note: "Find 21. Start at the head on the top lane. The next node on this lane is 17.", pick: { prompt: "17 < 21. Where does the search go?", answer: "0,4", on: "grid" } },
              { cells: [{ r: 0, c: 0, tone: "path" }, { r: 0, c: 4, tone: "active" }], line: 4, note: "Moved right to 17. Nothing follows 17 on the top lane.", pick: { prompt: "Tap where the search goes next.", answer: "1,4", on: "grid" } },
              { cells: [{ r: 0, c: 0, tone: "path" }, { r: 0, c: 4, tone: "path" }, { r: 1, c: 4, tone: "active" }], line: 3, note: "Dropped to lane 2 at 17. The next node on this lane is 26.", pick: { prompt: "26 > 21. Tap the next stop.", answer: "2,4", on: "grid" } },
              { cells: [{ r: 0, c: 0, tone: "path" }, { r: 0, c: 4, tone: "path" }, { r: 1, c: 4, tone: "path" }, { r: 2, c: 4, tone: "active" }], line: 6, note: "26 overshoots, so drop again: lane 1 at 17. Its next node is 21." },
              { cells: [{ r: 0, c: 0, tone: "path" }, { r: 0, c: 4, tone: "path" }, { r: 1, c: 4, tone: "path" }, { r: 2, c: 4, tone: "path" }, { r: 2, c: 5, tone: "active" }], line: 7, note: "Found 21, after looking at 17, 26 and 21. Walking lane 1 alone would have stepped through 3, 8, 12, 17 first." },
              { cells: [{ r: 1, c: 4, tone: "active" }, { r: 2, c: 5, tone: "active" }], line: 5, note: "Now insert 24. The same walk stops at 17 on lanes 3 and 2, and at 21 on lane 1: those are `update[2]`, `update[1]` and `update[0]`.", pick: { prompt: "The coin flips give 24 two levels. Whose lane-2 pointer must now point at 24?", answer: "1,4", on: "grid" } },
              { grid: SKIP1, cells: [{ r: 1, c: 6, tone: "active" }, { r: 2, c: 6, tone: "active" }, { r: 1, c: 4, tone: "path" }, { r: 2, c: 5, tone: "path" }], note: "24 is spliced in after 17 on lane 2 and after 21 on lane 1. Only those two pointers changed; nothing else moved." },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer the four picks.", hint: "On each lane, step right while the next key is smaller than the target; when it is not, go down in the same column." },
        explanation: "The search used the top lane to jump straight to 17, then dropped twice. Insertion reuses that walk: the last node on each lane is where the new node is spliced in, so an insert changes one pointer per level of the new node.",
      },
      {
        kind: "question",
        title: "Your own skip list",
        body: "The lab holds the skip list from the trace, built with fixed heights. Search it, then let the coins decide.",
        widget: {
          type: "viz-lab",
          props: {
            sim: "skip-list",
            input: "",
            ops: [
              { op: "add", params: { x: 3, levels: 1 } },
              { op: "add", params: { x: 8, levels: 2 } },
              { op: "add", params: { x: 12, levels: 1 } },
              { op: "add", params: { x: 17, levels: 3 } },
              { op: "add", params: { x: 21, levels: 1 } },
              { op: "add", params: { x: 26, levels: 2 } },
              { op: "add", params: { x: 30, levels: 1 } },
            ],
            allow: ["get", "add", "remove"],
            task: "**Get** 21 and count the stops (the lab numbers levels from 0 at the bottom). Add **24** with Levels 2 and check which links change. Then add keys with Levels 0 so the coins pick the height.",
          },
        },
        question: { type: "widget", goal: { ran: "get" }, prompt: "Run at least one get and step through the search.", hint: "Start on the top level at the head. Move right while the next key is smaller, otherwise drop down." },
        explanation: "The get repeats the trace: right to 17 on the top level, down twice, then 21. Adding 24 with two levels re-links exactly two pointers. Each search drops at most one level at a time and moves right about twice per level on average, which is where the expected O(log n) comes from.",
      },
      {
        kind: "question",
        title: "How tall do keys get?",
        body: "A skip list holds **64** keys and every coin is fair. On average, how many keys reach **lane 3 or higher**?",
        question: { type: "number", answer: 16, unit: "keys", hint: "Reaching lane 2 takes one heads; lane 3 takes two heads in a row." },
        explanation: "A key reaches lane 3 when its first two flips are heads: probability 1/2 × 1/2 = 1/4, and 64 / 4 = **16**. Each lane has about half the keys of the one below, so 64 keys need about log₂ 64 = 6 lanes.",
      },
      {
        kind: "question",
        title: "Why the threads like it",
        body: "Java ships a concurrent sorted map built on a skip list, not on a red-black tree. Which reason fits best?",
        question: {
          type: "choice",
          options: [
            "Its worst-case search is faster than a tree's",
            "It needs less memory than a red-black tree",
            "An insert changes only a few neighbouring pointers",
            "It keeps keys in insertion order",
          ],
          answer: 2,
          feedback: {
            0: "Its worst case is O(n), worse than a red-black tree's O(log n); the bound is only expected.",
            1: "About 2 pointers per key, coin-flip levels included: similar to a tree, not a reason to switch.",
            3: "A skip list keeps keys sorted, like a tree does.",
          },
          hint: "Think about what a red-black tree does after an insert, and how far up the tree that work can spread.",
        },
        explanation: "A skip list insert or delete only re-links the new node's neighbours, one pointer per lane. A balanced tree may recolour and rotate along the whole path to the root, which is hard to make safe for many threads at once. Local changes make lock-free skip lists practical.",
      },
      {
        kind: "question",
        title: "The search loop",
        body: "Fill in the walk that finds the last node before `key` on every lane.",
        question: {
          type: "blanks",
          language: "python",
          code: `node = head
for lvl in range(MAX_LEVEL - 1, -1, -1):
    while node.next[lvl] and node.next[lvl].key ___ key:
        node = node.next[___]
    update[lvl] = node
node = node.next[0]`,
          answers: [["<"], ["lvl"]],
          options: ["<", "<=", ">", "lvl", "0", "lvl - 1"],
          hint: "Move right only while the next key is still smaller than the target, and move along the lane you are on.",
        },
        explanation: "`<` stops just before the key (or the first bigger key), so `update[lvl]` is exactly the node to splice after. Moving along `node.next[lvl]` keeps the walk on the current lane; the `for` loop does the dropping down.",
      },
      {
        kind: "code",
        title: "Build a skip list",
        body: P(
          "Write the three methods of `SkipList`: `search(key)` returns whether the key is there, `add(key)` inserts it and returns `True` (or `False` if it was already there), and `erase(key)` removes it and returns whether it was there.",
          "Loaded for you: `MAX_LEVEL = 16`, `SkipNode(key, height)` with a `next` list of that length, `random_level()` (the coin flips), and for the tests `lanes(sl)` (the keys on each lane, bottom first) and `lanes_problem(sl, keys)`.",
          "Write a helper that does the walk and returns the `update` list (one node per lane, from lane 0 up). `add` and `erase` both start with it.",
        ),
        language: "python",
        setup: SKIP_SETUP,
        starter: `class SkipList:
    def __init__(self):
        self.head = SkipNode(None, MAX_LEVEL)

    def search(self, key):
        pass

    def add(self, key):
        pass

    def erase(self, key):
        pass
`,
        solution: `class SkipList:
    def __init__(self):
        self.head = SkipNode(None, MAX_LEVEL)

    def _walk(self, key):
        update = [self.head] * MAX_LEVEL
        node = self.head
        for lvl in range(MAX_LEVEL - 1, -1, -1):
            while node.next[lvl] and node.next[lvl].key < key:
                node = node.next[lvl]
            update[lvl] = node
        return update

    def search(self, key):
        node = self._walk(key)[0].next[0]
        return node is not None and node.key == key

    def add(self, key):
        update = self._walk(key)
        found = update[0].next[0]
        if found is not None and found.key == key:
            return False
        node = SkipNode(key, random_level())
        for lvl in range(len(node.next)):
            node.next[lvl] = update[lvl].next[lvl]
            update[lvl].next[lvl] = node
        return True

    def erase(self, key):
        update = self._walk(key)
        node = update[0].next[0]
        if node is None or node.key != key:
            return False
        for lvl in range(len(node.next)):
            update[lvl].next[lvl] = node.next[lvl]
        return True
`,
        tests: [
          { id: "t1", description: "add and search", assertionCode: `random.seed(1)
s = SkipList()
for k in (5, 1, 9):
    _r = s.add(k)
    assert _r is True, f"add({k}) on a new key should return True, got {_r}"
assert s.add(5) is False, "add(5) again should return False"
for k, want in ((1, True), (5, True), (9, True), (4, False), (10, False)):
    _r = s.search(k)
    assert _r is want, f"search({k}) should be {want}, got {_r}"
assert lanes(s)[0] == [1, 5, 9], f"the bottom lane should be [1, 5, 9], got {lanes(s)[:1]}"` },
          { id: "t2", description: "erase", assertionCode: `random.seed(2)
s = SkipList()
for k in (4, 2, 8, 6):
    s.add(k)
_r = s.erase(2)
assert _r is True, f"erase(2) should return True, got {_r}"
_r = s.erase(2)
assert _r is False, f"erase(2) a second time should return False, got {_r}"
assert s.search(2) is False, "2 was erased, so search(2) should be False"
_p = lanes_problem(s, [4, 6, 8])
assert _p is None, f"after erasing 2: {_p}"` },
          { id: "t3", description: "an empty list", assertionCode: `s = SkipList()
_r = s.search(3)
assert _r is False, f"search on an empty list should be False, got {_r}"
_r = s.erase(3)
assert _r is False, f"erase on an empty list should be False, got {_r}"` },
          { id: "t4", description: "1,000 keys, then erase half", assertionCode: `random.seed(7)
s = SkipList()
_keys = random.sample(range(5000), 1000)
for k in _keys:
    s.add(k)
_p = lanes_problem(s, _keys)
assert _p is None, f"after 1,000 adds: {_p}"
assert len(lanes(s)) >= 4, f"1,000 keys should use several lanes, got {len(lanes(s))}"
for k in _keys[::2]:
    assert s.erase(k) is True, f"erase({k}) should return True"
_p = lanes_problem(s, _keys[1::2])
assert _p is None, f"after erasing half: {_p}"
assert all(s.search(k) for k in _keys[1::2]) and not any(s.search(k) for k in _keys[::2]), "search disagrees with the keys left"` },
        ],
        hints: [
          "`_walk(key)`: `update = [self.head] * MAX_LEVEL`, then for each lane from the top, move right while `node.next[lvl].key < key` and store `update[lvl] = node`.",
          "`add`: if `update[0].next[0]` already holds the key return False; otherwise make `SkipNode(key, random_level())` and for each of its lanes set `node.next[lvl] = update[lvl].next[lvl]` and `update[lvl].next[lvl] = node`.",
        ],
      },
      {
        kind: "recap",
        points: [
          "A **skip list** is a sorted linked list plus random express lanes; each key's height comes from coin flips.",
          "Search: right while the next key is smaller, otherwise down. Insert and delete reuse that walk's `update` list.",
          "Expected O(log n) per operation and about 2n pointers, with no rotations; the worst case is O(n).",
          "Local pointer changes make it a favourite for concurrent and in-memory ordered maps.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 5. Heap sort ───────────────────────────────
  {
    id: "fnd-iv-balanced-5-heap-sort",
    title: "Heap sort, and why build-heap is O(n)",
    summary: "Turn an array into a max-heap in linear time, then pull the maximum to the end n times: O(n log n) in place.",
    minutes: 14,
    xp: 90,
    level: "Advanced",
    steps: [
      {
        kind: "explain",
        title: "Sorting with a heap, in place",
        body: P(
          "**Heap sort** uses a max-heap kept inside the array itself (children of index `i` at `2i + 1` and `2i + 2`). It has two phases:",
          "1. **Build** a max-heap: for every index from the last parent, `n // 2 - 1`, down to 0, **sift down** (swap with the bigger child while that child is bigger). Indexes from `n // 2` on are leaves and are already heaps.\n2. **Extract**: swap the maximum at index 0 with the last item of the heap, shrink the heap by one (the max is now in its final place), and sift the new root down. Repeat until the heap has one item.",
          "Every extraction costs O(log n), so the total is **O(n log n) in the worst case**, with **O(1) extra memory**. It is **not stable**, and it jumps around the array, so it is slower than quicksort in practice. Its use is as a guarantee: introsort (C++ `std::sort`) switches to heap sort when quicksort's recursion gets too deep.",
          "**Why the build is O(n), not O(n log n).** Sifting down from a node costs at most its height. Most nodes are near the bottom: half the nodes are leaves (cost 0), a quarter are one level up (cost at most 1), an eighth cost at most 2, and so on:",
          txt(`
work ≤ n/4·1 + n/8·2 + n/16·3 + ...
     = n · (1/4 + 2/8 + 3/16 + ...)
     = n · 1  (the series h/2^(h+1) sums to 1)
`),
          "Inserting the items one by one and sifting each **up** is O(n log n) instead: there, the many nodes at the bottom are the ones that travel the farthest.",
          "**How to spot it:** *sort in O(1) extra space with a worst-case guarantee*, *k largest* or *partial sort* (stop after k extractions: O(n + k log n)), *why is heapify linear*, or a question on which sorts are stable.",
          "**Pitfalls:** pass the **heap size** to sift-down so it never pulls back the sorted tail; use a max-heap for ascending order (a min-heap gives descending); and start the build at `n // 2 - 1`, not at 0 or n - 1.",
        ),
        widget: { type: "viz-lab", props: { sim: "heap", input: "3, 9, 2, 1, 4, 5", task: "Build a heap from these keys and compare it with inserting them one by one." } },
      },
      {
        kind: "question",
        title: "Build, then extract",
        body: "Step through heap sort on `[3, 9, 2, 1, 4, 5]` and answer the picks.",
        widget: {
          type: "iv-trace",
          props: {
            title: "Sift down from the last parent",
            frames: [
              { array: [3, 9, 2, 1, 4, 5], bars: true, code: HS_CODE, line: 3, note: "Build a max-heap in place. Indexes 3, 4 and 5 have no children, so they are already tiny heaps.", pick: { prompt: "Which index does the build loop start at?", answer: 2 } },
              { pointers: { i: 2 }, roles: { compare: [2, 5] }, line: 4, note: "Index 2 holds 2; its only child, index 5, holds 5. The child is bigger: swap." },
              { array: [3, 9, 5, 1, 4, 2], pointers: { i: 1 }, roles: { swap: [2, 5], compare: [1] }, line: 4, note: "Index 1 holds 9, bigger than both its children (1 and 4): nothing to do." },
              { pointers: { i: 0 }, roles: { compare: [0, 1, 2] }, line: 4, note: "Index 0 holds 3; its children hold 9 and 5.", pick: { prompt: "Which index does 3 swap with?", answer: 1 } },
              { array: [9, 3, 5, 1, 4, 2], pointers: { i: 0 }, roles: { swap: [0, 1], compare: [3, 4] }, line: 4, note: "3 swaps with the bigger child, 9, and keeps sinking: its new children hold 1 and 4." },
              { array: [9, 4, 5, 1, 3, 2], roles: { swap: [1, 4] }, line: 4, note: "3 swaps with 4 and reaches a leaf. Max-heap built with 3 swaps; the largest, 9, is at index 0." },
              { array: [2, 4, 5, 1, 3, 9], pointers: { end: 5 }, roles: { swap: [0, 5], sorted: [5] }, line: 6, note: "Swap the max to the end: 9 is in its final place, and the heap is now indexes 0 to 4.", pick: { prompt: "2 sinks from the root. Which index does it swap with?", answer: 2 } },
              { array: [5, 4, 2, 1, 3, 9], pointers: { end: 5 }, roles: { swap: [0, 2], sorted: [5] }, line: 7, note: "2 swaps with 5, the bigger child. Index 2's children would be 5 and 6, outside the heap, so it stops." },
              { array: [1, 2, 3, 4, 5, 9], roles: { sorted: [0, 1, 2, 3, 4, 5] }, line: 5, note: "Four more rounds each move the current max to the end of the heap. Sorted in place with O(1) extra memory." },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer the three picks.", hint: "The last parent is at n // 2 - 1. A sinking item always swaps with its bigger child." },
        explanation: "The build sifted down indexes 2, 1 and 0 (3 swaps in all), leaving 9 on top. Each extraction swaps the top to the end of the shrinking heap and sifts the new root down, so the sorted part grows from the right.",
      },
      {
        kind: "question",
        title: "Heap sort in the lab",
        body: "Run heap sort on your own input and watch the two phases.",
        widget: {
          type: "viz-lab",
          props: {
            sim: "heap-sort",
            input: "3, 9, 2, 1, 4, 5, 8, 7",
            task: "Run the sort. Count the swaps in the build phase, then try an input that is already sorted, and one in reverse.",
          },
        },
        question: { type: "widget", goal: { ran: "sort" }, prompt: "Run the sort and step through it.", hint: "The build phase ends when index 0 has been sifted down; from then on each round puts one item at the end." },
        explanation: "A reverse-sorted input is already a max-heap, so the build does no swaps. An ascending input makes the build work hard, yet it still costs fewer swaps than there are items.",
      },
      {
        kind: "question",
        title: "The most a build can cost",
        body: "A max-heap is built bottom-up from **1,023** items (a perfect tree of 10 levels). Each swap moves an item down one level. Find the largest number of swaps the build can make.",
        question: { type: "number", answer: 1013, unit: "swaps", hint: "A node can sink at most as many levels as it has below it: 512 leaves sink 0, 256 nodes at most 1, 128 at most 2, and so on up to the root, which can sink 9." },
        explanation: "256·1 + 128·2 + 64·3 + 32·4 + 16·5 + 8·6 + 4·7 + 2·8 + 1·9 = **1013**, which is n minus the number of levels. Inserting the same items one by one with sift-up can cost 8,194 swaps: the bottom levels hold most nodes, and there they travel the farthest.",
      },
      {
        kind: "question",
        title: "Heap sort's report card",
        body: "Which line describes heap sort correctly?",
        question: {
          type: "choice",
          options: [
            "O(n log n) worst case, O(1) extra space, not stable",
            "O(n log n) on average but O(n²) in the worst case",
            "O(n log n) worst case and stable, but needs O(n) space",
            "O(n) when the input is already sorted, like insertion sort",
          ],
          answer: 0,
          feedback: {
            1: "That is quicksort. Heap sort's bound holds for every input.",
            2: "That describes merge sort. Heap sort works inside the array and can reorder equal items.",
            3: "A sorted input still needs a build and n extractions: O(n log n).",
          },
          hint: "Think about where the heap lives, and what a swap to the far end of the array does to two equal items.",
        },
        explanation: "Heap sort is **O(n log n) for every input and sorts in place** (O(1) extra space). The long-distance swaps can change the order of equal items, so it is **not stable**, and they are also why it is slower than quicksort on real hardware.",
      },
      {
        kind: "question",
        title: "Complete heap sort",
        body: "Fill in two values: the **last index that has a child**, where the build loop starts, and the heap's size during extraction.",
        question: {
          type: "blanks",
          language: "python",
          code: `def heap_sort(a):
    n = len(a)
    for i in range(___, -1, -1):
        sift_down(a, i, n)
    for end in range(n - 1, 0, -1):
        a[0], a[end] = a[end], a[0]
        sift_down(a, 0, ___)`,
          answers: [["n // 2 - 1", "n//2 - 1", "n//2-1"], ["end"]],
          options: ["n // 2 - 1", "n // 2", "n - 1", "end", "end + 1", "n"],
          hint: "Index i has a child only if `2 * i + 1` is at most `n - 1`. During extraction the heap is everything before the item you just moved to the end.",
        },
        explanation: "The last parent is `n // 2 - 1` (its left child `2i + 1` is the last index or the one before). In round `end`, the heap is indexes 0 to `end - 1`, so its size is `end`: passing `n` would pull the sorted tail back into the heap.",
      },
      {
        kind: "code",
        title: "Count the build's swaps",
        body: P(
          "Write `build_heap_swaps(a)`: turn the list `a` into a **max-heap in place** with the bottom-up build, and return how many swaps it made. Only swap when a child is strictly bigger, and always swap with the bigger child.",
          py(`
a = [3, 9, 2, 1, 4, 5]
build_heap_swaps(a)   # 3
a                     # [9, 4, 5, 1, 3, 2]
`),
        ),
        language: "python",
        starter: `def build_heap_swaps(a):
    swaps = 0
    # for i from len(a) // 2 - 1 down to 0: sift a[i] down, counting swaps
    pass
`,
        solution: `def build_heap_swaps(a):
    n = len(a)
    swaps = 0
    for start in range(n // 2 - 1, -1, -1):
        i = start
        while True:
            big = i
            left, right = 2 * i + 1, 2 * i + 2
            if left < n and a[left] > a[big]:
                big = left
            if right < n and a[right] > a[big]:
                big = right
            if big == i:
                break
            a[i], a[big] = a[big], a[i]
            swaps += 1
            i = big
    return swaps
`,
        tests: [
          { id: "t1", description: "the trace", assertionCode: `a = [3, 9, 2, 1, 4, 5]
_r = build_heap_swaps(a)
assert _r == 3, f"expected 3 swaps, got {_r}"
assert a == [9, 4, 5, 1, 3, 2], f"expected the heap [9, 4, 5, 1, 3, 2], got {a}"` },
          { id: "t2", description: "already a heap, ties, tiny lists", assertionCode: `for a in ([9, 7, 8, 1, 2, 3], [5, 5, 5], [4], []):
    _before = list(a)
    _r = build_heap_swaps(a)
    assert _r == 0, f"{_before} is already a max-heap: expected 0 swaps, got {_r}"
    assert a == _before, f"{_before} should not change, got {a}"` },
          { id: "t3", description: "the worst case: 1,023 ascending items", assertionCode: `a = list(range(1023))
_r = build_heap_swaps(a)
assert _r == 1013, f"expected 1013 swaps, got {_r}"
assert all(a[(i - 1) // 2] >= a[i] for i in range(1, len(a))), "the result is not a max-heap"` },
          { id: "t4", description: "3,000 random items", assertionCode: `import random
a = [random.Random(i).randrange(500) for i in range(3000)]
_copy = sorted(a)
_r = build_heap_swaps(a)
assert isinstance(_r, int) and _r < 3000, f"a bottom-up build of 3,000 items makes fewer than 3,000 swaps, got {_r}"
assert sorted(a) == _copy, "the heap must hold the same items"
assert all(a[(i - 1) // 2] >= a[i] for i in range(1, len(a))), "the result is not a max-heap"` },
        ],
        hints: [
          "Loop `for start in range(n // 2 - 1, -1, -1)` and sift `start` down with an inner `while` loop.",
          "In the inner loop pick `big` among `i`, `2i + 1` and `2i + 2` (only those `< n`); stop if `big == i`, else swap, count, and set `i = big`.",
        ],
      },
      {
        kind: "code",
        title: "Heap sort",
        body: "Write `heap_sort(a)`: sort the list **in place** in ascending order using a max-heap, without `sorted`, `.sort()` or `heapq`. Write a `sift_down(a, i, size)` helper that only looks at indexes below `size`.",
        language: "python",
        starter: `def sift_down(a, i, size):
    pass

def heap_sort(a):
    pass
`,
        solution: `def sift_down(a, i, size):
    while True:
        big = i
        left, right = 2 * i + 1, 2 * i + 2
        if left < size and a[left] > a[big]:
            big = left
        if right < size and a[right] > a[big]:
            big = right
        if big == i:
            return
        a[i], a[big] = a[big], a[i]
        i = big

def heap_sort(a):
    n = len(a)
    for i in range(n // 2 - 1, -1, -1):
        sift_down(a, i, n)
    for end in range(n - 1, 0, -1):
        a[0], a[end] = a[end], a[0]
        sift_down(a, 0, end)
`,
        tests: [
          { id: "t1", description: "the trace's list", assertionCode: `a = [3, 9, 2, 1, 4, 5]
heap_sort(a)
assert a == [1, 2, 3, 4, 5, 9], f"expected [1, 2, 3, 4, 5, 9], got {a}"` },
          { id: "t2", description: "duplicates, negatives, tiny lists", assertionCode: `for a in ([5, -1, 5, 0, -1, 3], [2, 1], [7], []):
    _want = sorted(a)
    heap_sort(a)
    assert a == _want, f"expected {_want}, got {a}"` },
          { id: "t3", description: "sorted, reversed and 3,000 random items", assertionCode: `import random
for a in (list(range(500)), list(range(500, 0, -1)), [random.Random(i).randrange(1000) for i in range(3000)]):
    _want = sorted(a)
    heap_sort(a)
    assert a == _want, f"not sorted (first items {a[:6]})"` },
        ],
        hints: [
          "`sift_down` is the same loop as in the previous step, but bounded by `size` instead of `len(a)`.",
          "Build with `sift_down(a, i, n)` for `i` from `n // 2 - 1` down to 0, then for `end` from `n - 1` down to 1 swap `a[0]` and `a[end]` and call `sift_down(a, 0, end)`.",
        ],
      },
      {
        kind: "recap",
        points: [
          "**Heap sort**: build a max-heap in place, then swap the top to the end and sift down, n − 1 times.",
          "O(n log n) for every input, O(1) extra space, not stable, and slower than quicksort on real hardware.",
          "Bottom-up build is **O(n)**: most nodes are near the leaves and can only sink a level or two.",
          "Pass the heap size to sift-down, and start the build at `n // 2 - 1`.",
        ],
      },
    ],
  },
];
