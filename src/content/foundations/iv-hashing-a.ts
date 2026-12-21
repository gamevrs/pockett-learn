import type { ConceptLesson } from "../../learn/types.ts";

/** Fenced Python block for lesson prose. */
const py = (code: string) => "~~~python\n" + code.trim() + "\n~~~";
/** Fenced plain-text block (diagrams, tables). */
const txt = (code: string) => "~~~text\n" + code.replace(/^\n+|\s+$/g, "") + "\n~~~";
/** Paragraphs joined with blank lines. */
const P = (...paras: string[]) => paras.join("\n\n");

// ── Chaining: one grid row per bucket, the bucket label first, then the chain ──
const CH0: (number | string)[][] = [
  ["b0", 20, "", ""],
  ["b1", "", "", ""],
  ["b2", 12, 7, ""],
  ["b3", 3, "", ""],
  ["b4", "", "", ""],
];
const CH1: (number | string)[][] = [
  ["b0", 20, "", ""],
  ["b1", "", "", ""],
  ["b2", 12, 7, 17],
  ["b3", 3, "", ""],
  ["b4", "", "", ""],
];
const CH2: (number | string)[][] = [
  ["b0", 20, 10, ""],
  ["b1", "", "", ""],
  ["b2", 12, 7, 17],
  ["b3", 3, "", ""],
  ["b4", "", "", ""],
];
const CH3: (number | string)[][] = [
  ["b0", 20, 10, ""],
  ["b1", "", "", ""],
  ["b2", 12, 17, ""],
  ["b3", 3, "", ""],
  ["b4", "", "", ""],
];
const CHAIN_CODE = [
  "i = hash(key) % m",
  "for each entry in buckets[i]:",
  "    if entry.key == key: found it (update or return)",
  "append (key, value) to buckets[i]",
];

// ── Linear probing: m = 7, h(k) = k % 7 ──
const PROBE_CODE = [
  "i = hash(key) % m",
  "repeat at most m times:",
  "    if table[i] is empty: stop",
  "    if table[i] == key: found",
  "    (a tombstone: remember the first, keep going)",
  "    i = (i + 1) % m",
];

const PROBE_SETUP = `DELETED = object()   # the tombstone
`;

/** Lessons 1 and 2 of "Hash tables inside out and string search". */
export const ivHashingLessonsA: ConceptLesson[] = [
  // ─────────────────────────────── 1. Chaining ───────────────────────────────
  {
    id: "fnd-iv-hashing-1-chaining",
    title: "Collisions and separate chaining",
    summary: "Why two keys always end up in the same bucket eventually, and how a list per bucket keeps lookups O(1) on average.",
    minutes: 13,
    xp: 80,
    level: "Intermediate",
    steps: [
      {
        kind: "explain",
        title: "Many keys, few buckets",
        body: P(
          "A hash table keeps an array of **m buckets** and puts a key in bucket `hash(key) % m`. The hash function turns any key into a number quickly and always gives the same number for equal keys. Lookups jump straight to one bucket instead of searching everything.",
          "Two different keys landing in the same bucket is a **collision**, and collisions are certain: there are far more possible keys than buckets. They also come sooner than intuition says. With 365 buckets, 23 random keys already have a better-than-even chance that two share a bucket (the birthday problem).",
          "**Separate chaining** gives each bucket a small list (a chain). Insert hashes the key, scans that one chain for the key (to update its value if it is there) and otherwise appends. Find and delete scan the same chain.",
          txt(`
m = 5, hash(k) = k        keys 12, 7, 20, 3, 17, 10
b0: 20 -> 10
b1:
b2: 12 -> 7 -> 17
b3: 3
b4:
`),
          "With n keys spread evenly over m buckets, a chain holds **α = n / m** keys on average (the **load factor**), so a lookup costs O(1 + α). Keep α bounded (the next lessons grow the table) and every operation is **O(1) on average**. The worst case is all keys in one chain: O(n). Java's `HashMap` turns a chain longer than 8 into a small balanced tree to cap that at O(log n).",
          "**How to spot it:** *design a hash map / hash set* without the built-in one, *how does a dictionary work*, *what happens on a collision*, *why can a hash table be slow*.",
          "**Pitfalls:** check the chain before appending, or a repeated key gets stored twice; a weak hash plus an unlucky m (all keys multiples of 8 with m = 16) puts everything in a few buckets; keys must not change while they are in the table (their hash would change too); and in languages with negative hashes, `%` can give a negative index.",
        ),
      },
      {
        kind: "question",
        title: "Insert, find, delete",
        body: "Five buckets, and a number hashes to itself, so the bucket is `key % 5`. Tap a cell to answer each pick (bucket labels are in the first column).",
        widget: {
          type: "iv-trace",
          props: {
            title: "Separate chaining",
            lang: "text",
            frames: [
              { grid: CH0, code: CHAIN_CODE, note: "12 and 7 both have remainder 2, so they share bucket 2's chain. Next: insert 17.", pick: { prompt: "Which bucket does 17 go in? Tap its label.", answer: "2,0", on: "grid" } },
              { cells: [{ r: 2, c: 0, tone: "path" }, { r: 2, c: 1, tone: "active" }], line: 3, note: "17 % 5 = 2. Before appending, scan the chain for a 17 that is already there: 12 is not it." },
              { cells: [{ r: 2, c: 0, tone: "path" }, { r: 2, c: 1, tone: "path" }, { r: 2, c: 2, tone: "active" }], line: 3, note: "7 is not it either, and the chain ends. 17 is new." },
              { grid: CH1, cells: [{ r: 2, c: 3, tone: "active" }], line: 4, note: "Append 17 at the end of bucket 2's chain." },
              { grid: CH2, cells: [{ r: 0, c: 2, tone: "active" }], line: 4, note: "Insert 10: 10 % 5 = 0, so it joins 20. Now find 22.", pick: { prompt: "Tap the bucket find(22) looks in.", answer: "2,0", on: "grid" } },
              { cells: [{ r: 2, c: 0, tone: "path" }, { r: 2, c: 1, tone: "path" }, { r: 2, c: 2, tone: "path" }, { r: 2, c: 3, tone: "path" }], line: 2, note: "22 % 5 = 2: compare with 12, 7 and 17. No match, so 22 is not in the table after 3 comparisons. No other bucket is touched." },
              { cells: [{ r: 2, c: 0, tone: "path" }], line: 3, note: "Delete 7: scan bucket 2 until you find it.", pick: { prompt: "Tap the cell that gets unlinked.", answer: "2,2", on: "grid" } },
              { grid: CH3, cells: [{ r: 2, c: 2, tone: "active" }], note: "7 is unlinked and 17 moves up. Only bucket 2 changed: 6 keys became 5, and chains stay short as long as the load stays low." },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer the three picks.", hint: "The bucket is the remainder after dividing by 5; after that, only that one chain is scanned." },
        explanation: "Every operation hashes the key once and then works on a single chain. Insert scans for a copy before appending, find stops at a match or the end of the chain, and delete unlinks one entry. The cost is the chain's length, which averages n / m.",
      },
      {
        kind: "question",
        title: "Chains in the lab",
        body: "The lab holds the same six keys in five buckets (its max load is set to 2, so it does not grow). Find and delete keys.",
        widget: {
          type: "viz-lab",
          props: {
            sim: "hash-chaining",
            input: "",
            ops: [
              { op: "set-load", params: { load: "2" } },
              { op: "insert", params: { x: "12" } },
              { op: "insert", params: { x: "7" } },
              { op: "insert", params: { x: "20" } },
              { op: "insert", params: { x: "3" } },
              { op: "insert", params: { x: "17" } },
              { op: "insert", params: { x: "10" } },
            ],
            allow: ["insert", "find", "delete"],
            task: "Find **22** and count the comparisons. Then insert **27** and **32**: which chain grows, and how long is a failed find there now?",
          },
        },
        question: { type: "widget", goal: { ran: "find" }, prompt: "Run at least one find and step through it.", hint: "Work out key % 5 first; only that bucket's chain is scanned, front to back." },
        explanation: "27 and 32 both have remainder 2, so bucket 2 grows to 5 keys while buckets 1 and 4 stay empty. A failed find there scans all 5: an uneven spread is what makes a hash table slow.",
      },
      {
        kind: "question",
        title: "Average chain",
        body: "A table has **1,000** buckets and holds **3,000** keys, spread evenly by a good hash function. On average, how many keys does a **failed** lookup compare against?",
        question: { type: "number", answer: 3, unit: "keys", hint: "A failed lookup scans one whole chain. How many keys does an average chain hold?" },
        explanation: "The load factor is 3,000 / 1,000 = **3**, and a miss scans the whole chain of its bucket: 3 comparisons on average. A hit stops partway, about 1 + α/2. Both stay constant as long as the table grows with the keys.",
      },
      {
        kind: "question",
        title: "A bad combination",
        body: "Every key is a multiple of 8 (memory addresses, say), the table has **16** buckets, and the bucket is `key % 16`. What happens?",
        question: {
          type: "choice",
          options: ["The keys spread evenly over all 16 buckets", "Every key lands in bucket 0", "The keys use only buckets 0 and 8", "Each bucket gets exactly one key"],
          answer: 2,
          feedback: {
            0: "Try a few: 8, 16, 24, 32 give 8, 0, 8, 0.",
            1: "Odd multiples of 8 (8, 24, 40) leave remainder 8.",
            3: "There are many more keys than buckets, and the remainders repeat.",
          },
          hint: "Work out `key % 16` for 8, 16, 24 and 32.",
        },
        explanation: "A multiple of 8 leaves remainder 0 or 8 when divided by 16, so all keys share **two** chains of length n / 2: lookups become O(n). That is why real tables mix the hash's bits before taking the remainder, or use a prime number of buckets.",
      },
      {
        kind: "question",
        title: "Put, with updates",
        body: "Complete `put` for a chained table whose buckets hold `[key, value]` pairs.",
        question: {
          type: "blanks",
          language: "python",
          code: `def put(self, key, value):
    bucket = self.buckets[hash(key) % ___]
    for pair in bucket:
        if pair[0] == key:
            pair[1] = ___
            return
    bucket.append([key, value])`,
          answers: [["len(self.buckets)"], ["value"]],
          options: ["len(self.buckets)", "len(bucket)", "self.size", "value", "key", "pair"],
          hint: "The bucket index depends on how many buckets there are. If the key is already in the chain, its value is replaced.",
        },
        explanation: "The index is the hash modulo the number of buckets, `len(self.buckets)`. Finding the key in the chain means this is an **update**: overwrite `pair[1]` and stop, so the key is never stored twice. Only a new key is appended.",
      },
      {
        kind: "code",
        title: "A chained hash map",
        body: P(
          "Write `ChainedMap` with a fixed **8 buckets** (no resizing yet): `put(key, value)` adds or updates, `get(key, default=None)` returns the value or `default`, `remove(key)` deletes and returns whether the key was there, and `len(m)` counts the keys. Use `hash(key) % 8` for the bucket. No `dict` or `set` allowed.",
          py(`
m = ChainedMap()
m.put(0, "a"); m.put(8, "b")   # both in bucket 0
m.get(8)                       # "b"
m.remove(0)                    # True
len(m)                         # 1
`),
        ),
        language: "python",
        starter: `class ChainedMap:
    def __init__(self):
        self.buckets = [[] for _ in range(8)]
        self.size = 0

    def __len__(self):
        return self.size

    def put(self, key, value):
        pass

    def get(self, key, default=None):
        pass

    def remove(self, key):
        pass
`,
        solution: `class ChainedMap:
    def __init__(self):
        self.buckets = [[] for _ in range(8)]
        self.size = 0

    def __len__(self):
        return self.size

    def _bucket(self, key):
        return self.buckets[hash(key) % len(self.buckets)]

    def put(self, key, value):
        bucket = self._bucket(key)
        for pair in bucket:
            if pair[0] == key:
                pair[1] = value
                return
        bucket.append([key, value])
        self.size += 1

    def get(self, key, default=None):
        for k, v in self._bucket(key):
            if k == key:
                return v
        return default

    def remove(self, key):
        bucket = self._bucket(key)
        for i, pair in enumerate(bucket):
            if pair[0] == key:
                bucket.pop(i)
                self.size -= 1
                return True
        return False
`,
        tests: [
          { id: "t1", description: "put, get and update", assertionCode: `m = ChainedMap()
m.put("pear", 3)
m.put("fig", 5)
m.put("pear", 4)
_r = m.get("pear")
assert _r == 4, f"pear was updated to 4, got {_r}"
assert m.get("fig") == 5, f"fig should be 5, got {m.get('fig')}"
assert len(m) == 2, f"two distinct keys, so len should be 2, got {len(m)}"
assert m.get("kiwi", "none") == "none", "a missing key returns the default"` },
          { id: "t2", description: "three keys in one bucket", assertionCode: `m = ChainedMap()
for k in (0, 8, 16):
    m.put(k, k * 10)
assert len(m.buckets[0]) == 3, f"0, 8 and 16 all hash to bucket 0, but it holds {len(m.buckets[0])} entries"
_r = [m.get(k) for k in (0, 8, 16)]
assert _r == [0, 80, 160], f"expected [0, 80, 160], got {_r}"
_r = m.remove(8)
assert _r is True, f"remove(8) should return True, got {_r}"
assert m.get(8) is None and m.get(16) == 160, "after removing 8, 16 must still be found and 8 must be gone"
assert m.remove(8) is False and len(m) == 2, "removing 8 again returns False and len stays 2"` },
          { id: "t3", description: "2,000 keys", assertionCode: `m = ChainedMap()
for k in range(2000):
    m.put(k, -k)
for k in range(0, 2000, 2):
    m.remove(k)
assert len(m) == 1000, f"1,000 keys should be left, got {len(m)}"
assert all(m.get(k) == -k for k in range(1, 2000, 2)), "every odd key should still map to -key"
assert all(m.get(k) is None for k in range(0, 2000, 2)), "every even key was removed"` },
        ],
        hints: [
          "A helper `_bucket(key)` returning `self.buckets[hash(key) % len(self.buckets)]` keeps the three methods short.",
          "In `put`, scan the bucket for the key and overwrite its value; only append (and add 1 to `size`) when it was not there.",
        ],
      },
      {
        kind: "recap",
        points: [
          "A key goes in bucket `hash(key) % m`; **collisions** are unavoidable once there are more keys than buckets.",
          "**Separate chaining**: each bucket keeps a list; insert scans it (to update) and then appends.",
          "Average chain length is the **load factor** n / m, so operations are O(1 + α), O(n) in the worst case.",
          "A poor hash or an unlucky m (multiples of 8 into 16 buckets) crowds keys into a few chains.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 2. Open addressing ───────────────────────────────
  {
    id: "fnd-iv-hashing-2-open-addressing",
    title: "Open addressing, probing and tombstones",
    summary: "Keep every key in the array itself: linear, quadratic and double-hash probing, clustering, and deleting with tombstones.",
    minutes: 15,
    xp: 80,
    level: "Intermediate",
    steps: [
      {
        kind: "explain",
        title: "No chains: try the next slot",
        body: P(
          "**Open addressing** stores every key in the array itself, one per slot. If a key's home slot `hash(key) % m` is taken, it tries other slots in a fixed order, its **probe sequence**, until it finds the key or an empty slot:",
          txt(`
probe i (i = 0, 1, 2, ...)
linear      (home + i) % m
quadratic   (home + i*i) % m
double      (home + i * h2(key)) % m     h2 never 0
`),
          "**Linear probing** is the simplest and the friendliest to the CPU cache, but collisions grow **clusters**: runs of full slots that every key hashing into them has to walk past, and that grow faster the longer they get (primary clustering). **Quadratic probing** jumps further each time, which breaks up runs, but two keys with the same home still follow the same path (secondary clustering). **Double hashing** gives each key its own step size `h2(key)`, so even keys with the same home spread out. With m prime, a double-hash sequence visits every slot.",
          "**Deleting** needs care. Emptying a slot would cut every probe path that passed through it, and later searches would stop there and miss keys. Instead, mark the slot with a **tombstone**. Find walks past tombstones. Insert remembers the first tombstone it passes, but keeps probing to an empty slot to make sure the key is not already further on, and then reuses that tombstone.",
          "The load factor must stay below 1, and well below for good speed: a miss with linear probing costs about ½(1 + 1/(1 − α)²) probes, 2.5 at half full and 50 at 90% full. Python's `dict` uses open addressing with a scrambled probe order and resizes at two-thirds full.",
          "**How to spot it:** *design a hash set with only an array*, *cache-friendly hash table*, *lazy deletion*, *what goes wrong if you delete from a probing table*, *clustering*.",
          "**Pitfalls:** a find that stops at a tombstone misses keys; an insert that drops into the first tombstone without checking further stores duplicates; tombstones pile up and slow everything, so a rebuild (rehash into a fresh table) clears them; and a full table makes a naive probe loop forever, so cap it at m probes.",
        ),
      },
      {
        kind: "question",
        title: "Probe, delete, reuse",
        body: "Seven slots, `home = key % 7`, linear probing. `DEL` is a tombstone. Tap the slot for each pick.",
        widget: {
          type: "iv-trace",
          props: {
            title: "Linear probing with tombstones",
            lang: "text",
            frames: [
              { array: [null, null, null, 10, 17, null, null], code: PROBE_CODE, line: 1, note: "10 sits at home in slot 3. 17 also has home 3, so it moved on to slot 4. Insert 24: 24 % 7 = 3.", pick: { prompt: "Which slot does 24 land in?", answer: 5 } },
              { array: [null, null, null, 10, 17, 24, null], roles: { compare: [3, 4], swap: [5] }, line: 3, note: "Slots 3 and 4 are taken, so 24 lands in 5. Three keys with one home now form a run: a **cluster**." },
              { array: [null, null, null, 10, 17, 24, 6], roles: { swap: [6] }, line: 3, note: "6 % 7 = 6: free, so it goes straight in. Next, insert 13: 13 % 7 = 6, which is taken.", pick: { prompt: "Tap where 13 lands.", answer: 0 } },
              { array: [13, null, null, 10, 17, 24, 6], roles: { swap: [0] }, line: 6, note: "The probe wraps around past the end, to slot 0. Now delete 17." },
              { array: [13, null, null, 10, "DEL", 24, 6], roles: { removed: [4] }, note: "17's slot gets a tombstone, not an empty mark. Now find 24, starting at its home, slot 3.", pick: { prompt: "Where does find(24) stop?", answer: 5 } },
              { roles: { compare: [3, 4], found: [5] }, line: 4, note: "10 is not 24, DEL means keep going, and slot 5 holds 24. An empty slot 4 would have ended the search early and missed it." },
              { roles: { compare: [3, 5, 6, 0], pivot: [4] }, pointers: { empty: 1 }, line: 3, note: "Insert 38 (home 3): it passes 10, the tombstone at 4 (remembered), 24, 6 and 13, then reaches empty slot 1. So 38 is not already here.", pick: { prompt: "Tap the slot where 38 is stored.", answer: 4 } },
              { array: [13, null, null, 10, 38, 24, 6], roles: { swap: [4] }, note: "38 reuses the first tombstone on its path. Probing on to the empty slot first is what guarantees it is not stored twice." },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer the four picks.", hint: "Start at key % 7 and step one slot right (wrapping to 0) past every full slot. A DEL never stops a search." },
        explanation: "Linear probing walks right from the home slot. Deleting 17 left a tombstone so that 24, which had walked past slot 4, can still be found. The insert of 38 checked its whole path up to an empty slot and then put 38 into the first tombstone it had passed.",
      },
      {
        kind: "question",
        title: "Probing in the lab",
        body: "The lab starts from the same table (10, 17, 24, 6 inserted, then 17 deleted). Repeat the find and the insert, then switch the probing mode.",
        widget: {
          type: "viz-lab",
          props: {
            sim: "hash-probing",
            input: "10, 17, 24, 6",
            ops: [{ op: "delete", params: { x: 17 } }],
            allow: ["insert", "find", "delete", "set-mode"],
            task: "Find **24**, then insert **38**: does it reuse the tombstone? Then switch the probing to **quadratic** or **double hashing** and compare the probe paths with linear probing.",
          },
        },
        question: { type: "widget", goal: { ran: "insert" }, prompt: "Run at least one insert and step through its probes.", hint: "Watch for the dark DEL cell: an insert remembers it, keeps probing to an empty slot, then comes back." },
        explanation: "Linear probing makes every key with home 3 walk the same path 3, 4, 5, …, so the run keeps growing. Quadratic probing jumps 1, 4, 9 slots from home, and double hashing steps by an amount that depends on the key, so colliding keys stop queuing behind each other. Switching rebuilds the table, which also clears the tombstones.",
      },
      {
        kind: "question",
        title: "Quadratic probe order",
        body: "With quadratic probing in a table of **11** slots, a key's home is slot 3. Put the first five slots it tries in order.",
        question: { type: "order", items: ["3", "4", "7", "1", "8"], hint: "Probe i is (3 + i²) % 11 for i = 0, 1, 2, 3, 4." },
        explanation: "3 + 0 = 3, 3 + 1 = 4, 3 + 4 = 7, 3 + 9 = 12 → **1**, 3 + 16 = 19 → **8**. The gaps grow, so a run of full slots near home is left behind quickly. With m prime and the table at most half full, quadratic probing always finds a free slot.",
      },
      {
        kind: "question",
        title: "Double hashing",
        body: "A table of **11** slots uses double hashing with `h1(k) = k % 11` and `h2(k) = 7 - (k % 7)`. Slots 3 and 6 are taken; everything else is empty. Find the slot where key **25** ends up.",
        question: { type: "number", answer: 9, unit: "slot", hint: "h1(25) = 3 and h2(25) = 7 − 4 = 3. The probes are 3, 3 + 3, 3 + 6, … modulo 11." },
        explanation: "h1 = 25 % 11 = 3 and the step is h2 = 7 − (25 % 7) = 3, so the probes are 3 (taken), 6 (taken), **9** (free). Another key with home 3, say 14, has step 7 − 0 = 7 and probes 3, 10, 6, …: same home, different path.",
      },
      {
        kind: "question",
        title: "Find with tombstones",
        body: "Complete `find` for a linear-probing table where `None` is an empty slot and `DELETED` is a tombstone. (It assumes the table always has an empty slot.)",
        question: {
          type: "blanks",
          language: "python",
          code: `def find(table, key):
    i = hash(key) % len(table)
    while table[i] is not ___:
        if table[i] is not DELETED and table[i] == key:
            return i
        i = (i + 1) % ___
    return -1`,
          answers: [["None"], ["len(table)"]],
          options: ["None", "DELETED", "key", "len(table)", "i + 1", "len(key)"],
          hint: "Only a truly empty slot ends a search; a tombstone just gets skipped. The index wraps around the end of the table.",
        },
        explanation: "The loop stops at an **empty** slot (`None`), never at a tombstone, so keys that probed past a deleted slot are still found. `% len(table)` wraps the probe from the last slot back to 0.",
      },
      {
        kind: "code",
        title: "A probing hash set",
        body: P(
          "Write `LinearProbeSet` with linear probing over `self.table` (a list of `capacity` slots, `None` = empty): `add(key)` returns `True` if it added the key and `False` if it was already there, `contains(key)`, and `remove(key)` returns whether it removed the key. The home slot is `hash(key) % len(self.table)`.",
          "`remove` writes the tombstone `DELETED` (already defined). `add` must reuse the **first** tombstone on the key's path, but only after probing on to an empty slot shows the key is not further along. Never probe more than `len(self.table)` slots: a table full of keys and tombstones has no empty slot at all. No resizing is needed here.",
        ),
        language: "python",
        setup: PROBE_SETUP,
        starter: `class LinearProbeSet:
    def __init__(self, capacity=16):
        self.table = [None] * capacity
        self.size = 0

    def __len__(self):
        return self.size

    def add(self, key):
        pass

    def contains(self, key):
        pass

    def remove(self, key):
        pass
`,
        solution: `class LinearProbeSet:
    def __init__(self, capacity=16):
        self.table = [None] * capacity
        self.size = 0

    def __len__(self):
        return self.size

    def _probe(self, key):
        m = len(self.table)
        i = hash(key) % m
        free = None
        for _ in range(m):
            slot = self.table[i]
            if slot is None:
                return None, (i if free is None else free)
            if slot is DELETED:
                if free is None:
                    free = i
            elif slot == key:
                return i, None
            i = (i + 1) % m
        return None, free

    def add(self, key):
        at, free = self._probe(key)
        if at is not None:
            return False
        self.table[free] = key
        self.size += 1
        return True

    def contains(self, key):
        return self._probe(key)[0] is not None

    def remove(self, key):
        at, _ = self._probe(key)
        if at is None:
            return False
        self.table[at] = DELETED
        self.size -= 1
        return True
`,
        tests: [
          { id: "t1", description: "three keys with one home", assertionCode: `s = LinearProbeSet(16)
for k in (3, 19, 35):
    _r = s.add(k)
    assert _r is True, f"add({k}) should return True, got {_r}"
assert s.table[3:6] == [3, 19, 35], f"3, 19 and 35 all have home 3, so slots 3..5 should be [3, 19, 35], got {s.table[3:6]}"
assert s.add(19) is False and len(s) == 3, "adding 19 again returns False and len stays 3"
assert s.contains(35) is True and s.contains(51) is False, "contains(35) is True, contains(51) is False"` },
          { id: "t2", description: "a search walks past a tombstone", assertionCode: `s = LinearProbeSet(16)
for k in (3, 19, 35):
    s.add(k)
_r = s.remove(19)
assert _r is True, f"remove(19) should return True, got {_r}"
assert s.table[4] is DELETED, f"slot 4 should hold the tombstone DELETED, got {s.table[4]!r}"
assert s.contains(35) is True, "35 sits past the tombstone and must still be found"
assert s.contains(19) is False and s.remove(19) is False, "19 is gone"
assert len(s) == 2, f"len should be 2, got {len(s)}"` },
          { id: "t3", description: "reusing a tombstone without duplicates", assertionCode: `s = LinearProbeSet(16)
s.add(1)
s.add(17)
s.remove(1)
_r = s.add(17)
assert _r is False, f"17 is still in slot 2, past the tombstone in slot 1, so add(17) should return False, got {_r}"
assert s.table.count(17) == 1, f"17 must be stored once, table is {s.table[:4]}"
assert s.add(33) is True and s.table[1] == 33, f"33 (home 1) should reuse the tombstone in slot 1, got {s.table[:4]}"` },
          { id: "t4", description: "2,000 random adds and removes against a set", assertionCode: `import random
_rng = random.Random(9)
s = LinearProbeSet(16)
model = set()
for step in range(2000):
    k = _rng.randrange(12)
    if _rng.random() < 0.5:
        assert s.add(k) == (k not in model), f"step {step}: add({k}) returned the wrong value"
        model.add(k)
    else:
        assert s.remove(k) == (k in model), f"step {step}: remove({k}) returned the wrong value"
        model.discard(k)
    assert len(s) == len(model), f"step {step}: len is {len(s)}, expected {len(model)}"
assert all(s.contains(k) == (k in model) for k in range(40)), "contains disagrees with the set"` },
        ],
        hints: [
          "Write `_probe(key)` returning `(index of key or None, slot to insert into)`: walk at most m slots, remember the first `DELETED`, stop at `None` or at the key.",
          "At an empty slot the key is absent: insert into the remembered tombstone if there was one, else into that empty slot. If all m slots were probed, use the remembered tombstone.",
        ],
      },
      {
        kind: "recap",
        points: [
          "**Open addressing** keeps keys in the array: linear `home + i`, quadratic `home + i²`, double hashing `home + i·h2(key)`.",
          "Linear probing builds **clusters**; quadratic breaks up runs; double hashing gives each key its own step.",
          "Delete with a **tombstone**: searches walk past it, and inserts reuse it after checking the rest of the path.",
          "Keep the load well under 1 (misses get slow fast) and cap probe loops at m.",
        ],
      },
    ],
  },
];
