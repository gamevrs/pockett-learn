import type { ConceptLesson } from "../../learn/types.ts";

/** Fenced Python block for lesson prose. */
const py = (code: string) => "~~~python\n" + code.trim() + "\n~~~";
/** Fenced plain-text block (diagrams, tables). */
const txt = (code: string) => "~~~text\n" + code.replace(/^\n+|\s+$/g, "") + "\n~~~";
/** Paragraphs joined with blank lines. */
const P = (...paras: string[]) => paras.join("\n\n");

const RESIZE_CODE = [
  "append key to buckets[hash(key) % m]",
  "n = n + 1",
  "if n / m > 0.75:",
  "    new = 2 * m empty buckets",
  "    for every key k in the old buckets:",
  "        append k to new[hash(k) % (2 * m)]",
  "    buckets, m = new, 2 * m",
];

// "PAPER TAPE GRAPE" with spaces drawn as "·"
const BM_TEXT = ["P", "A", "P", "E", "R", "·", "T", "A", "P", "E", "·", "G", "R", "A", "P", "E"];
const BM_CODE = [
  "last[c] = last index of c in pattern, or -1",
  "s = 0",
  "while s <= n - m:",
  "    j = m - 1",
  "    while j >= 0 and pattern[j] == text[s + j]: j -= 1",
  "    if j < 0: report s; s += 1",
  "    else: s += max(1, j - last[text[s + j]])",
];

/** Lessons 3 and 4 of "Hash tables inside out and string search". */
export const ivHashingLessonsB: ConceptLesson[] = [
  // ─────────────────────────────── 3. Load factor and resizing ───────────────────────────────
  {
    id: "fnd-iv-hashing-3-resizing",
    title: "Load factor, resizing and amortised O(1)",
    summary: "When a table gets too full, double it and rehash every key: one slow insert now and then, O(1) per insert overall.",
    minutes: 13,
    xp: 90,
    level: "Advanced",
    steps: [
      {
        kind: "explain",
        title: "Grow before it gets crowded",
        body: P(
          "A hash table is only O(1) while its **load factor** α = n / m (keys per bucket or slot) stays bounded. Chaining tables usually allow α up to about 0.75 to 1 (Java's `HashMap` uses 0.75); probing tables need more room, often 0.5 to 0.7, because misses slow down sharply as α approaches 1.",
          "When an insert pushes α over the limit, the table **resizes**: allocate a bigger array, usually about twice the size (often a prime near it), and **rehash** every key into it. Rehashing is needed because a key's bucket is `hash(key) % m`, and m just changed: copying the buckets over as they are would put keys where lookups never look.",
          "One insert that triggers a resize costs O(n). But after doubling, the next resize waits until n has doubled again. Add up all the moves over n inserts:",
          txt(`
resize at   1   2   4   8  ...  n/2   n
moves       1 + 2 + 4 + 8 + ... + n/2 + n   < 2n
`),
          "Under 2 moves per insert on average, so each insert is **O(1) amortised**: a slow step now and then, paid for by the many cheap ones before it. Python's `list.append` and every dynamic array use the same argument. Growing by a fixed amount (say +100 slots) breaks it: then there is a resize every 100 inserts and the total is O(n²).",
          "Shrinking works the same way in reverse, with a gap: grow when α passes 1 (say) but shrink only when it falls to 1/4. Shrinking at 1/2 would make a table at the boundary grow and shrink on every insert-delete pair (**thrashing**).",
          "**How to spot it:** *amortised*, *why is append O(1)*, *what happens when the hash map fills up*, *design a hash map* follow-ups, latency spikes in a cache.",
          "**Pitfalls:** rehash with the **new** size, not the old one; count tombstones as used when deciding to resize a probing table (and drop them while rehashing); and remember the O(n) pause: real-time systems (Redis, for one) rehash **incrementally**, moving a few buckets on each later operation.",
        ),
      },
      {
        kind: "question",
        title: "One insert too many",
        body: "A chained table with **4** buckets resizes when the load goes over **0.75**. Each cell lists a bucket's chain. Step through the insert of 14.",
        widget: {
          type: "iv-trace",
          props: {
            title: "Double and rehash",
            lang: "text",
            frames: [
              { array: ["", "5 9", "2", ""], vars: { n: 3, m: 4, load: "0.75" }, code: RESIZE_CODE, note: "3 keys in 4 buckets: load 0.75, right at the limit. Insert 14: 14 % 4 = 2." },
              { array: ["", "5 9", "2 14", ""], highlight: [2], vars: { n: 4, m: 4, load: "1.00" }, line: 3, note: "4 keys in 4 buckets: load 1.00 > 0.75. Time to double to 8 buckets and rehash every key." },
              { array: ["", "", "", "", "", "", "", ""], vars: { n: 4, m: 8, moved: 0 }, line: 4, note: "A fresh, empty table of 8 buckets. Each key's bucket is now `key % 8`. Bucket 1 held 5 and 9.", pick: { prompt: "9 % 8 = 1. Tap the bucket 9 goes to.", answer: 1 } },
              { array: ["", "9", "", "", "", "5", "", ""], roles: { swap: [1, 5] }, vars: { n: 4, m: 8, moved: 2 }, line: 6, note: "5 % 8 = 5, so 5 leaves its old partner behind: one old chain splits into two new ones. Next, 2 stays in bucket 2." },
              { array: ["", "9", "2", "", "", "5", "", ""], roles: { swap: [2] }, vars: { n: 4, m: 8, moved: 3 }, line: 6, note: "2 % 8 = 2. Last, 14, which was in bucket 2 next to 2.", pick: { prompt: "Tap the bucket 14 goes to.", answer: 6 } },
              { array: ["", "9", "2", "", "", "5", "14", ""], roles: { swap: [6] }, vars: { n: 4, m: 8, moved: 4 }, line: 7, note: "14 % 8 = 6. Every chain is now a single key, and the load is 0.50." },
              { roles: { sorted: [1, 2, 5, 6] }, vars: { n: 4, m: 8, load: "0.50" }, note: "That insert moved 4 keys. The next resize waits until the 7th key, and the one after that until the 13th: moves stay under 2 per insert." },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer the two picks.", hint: "After the resize the bucket is `key % 8`, not `key % 4`." },
        explanation: "Going over the load limit triggered a doubling. Every key was rehashed with the new size, so the old chain 5, 9 split across buckets 1 and 5, and 2, 14 split across 2 and 6. The resize cost O(n) once, then the table has room for as many keys again.",
      },
      {
        kind: "question",
        title: "Watch a table grow",
        body: "This lab's chained table starts with 5 buckets and grows to 11, then 23 (primes near double), when a new key would push the load over the max.",
        widget: {
          type: "viz-lab",
          props: {
            sim: "hash-chaining",
            input: "12, 7, 33",
            allow: ["insert", "find", "delete", "set-load"],
            task: "Insert keys until the table grows. Which key triggers it, and where does each old key move? Then reset, set the max load to **0.5** first, and see what happens straight away.",
          },
        },
        question: { type: "widget", goal: { ran: "insert" }, prompt: "Insert at least one key and step through it.", hint: "With 5 buckets and a max load of 0.75, how many keys fit before the next one is too many?" },
        explanation: "3 keys in 5 buckets is a load of 0.6. The 4th would make it 0.8, so the table grows to 11 buckets first and rehashes 12, 7 and 33 with `% 11`. On the starting table, lowering the max load to 0.5 forces a resize at once: 3 keys in 5 buckets is already 0.6.",
      },
      {
        kind: "question",
        title: "Count the copies",
        body: "A dynamic array starts with capacity **1** and doubles whenever it is full. You append **1,000** items. How many element copies do all the resizes make together?",
        question: { type: "number", answer: 1023, unit: "copies", hint: "Resizes happen when the array holding 1, 2, 4, … items is full. Each resize copies everything in the array." },
        explanation: "The array is full at 1, 2, 4, 8, …, 512 items, and each resize copies that many: 1 + 2 + 4 + … + 512 = **1023**, about 1 per append. With 1,000 appends that is O(1) amortised each; the last resize alone copied 512.",
      },
      {
        kind: "question",
        title: "Grow by a fixed amount?",
        body: "Instead of doubling, a table grows by **100 slots** each time it is full (and rehashes everything). What is the total rehashing work for n inserts?",
        question: {
          type: "choice",
          options: ["O(n), the same as doubling", "O(n log n)", "O(n²)", "O(n) amortised, as long as 100 is big"],
          answer: 2,
          feedback: {
            0: "Doubling works because each resize is twice as far apart as the last. Here they are always 100 inserts apart.",
            1: "There are about n / 100 resizes, and the later ones move close to n keys each.",
            3: "Any fixed step loses eventually: n / 100 resizes of up to n keys is still quadratic.",
          },
          hint: "How many resizes happen in n inserts, and how many keys does the last few of them move?",
        },
        explanation: "There is a resize every 100 inserts, about n / 100 in all, moving 100, 200, 300, … keys: roughly n² / 200 in total, **O(n²)**. Growing by a constant factor (×2, ×1.5) is what makes the total O(n).",
      },
      {
        kind: "question",
        title: "Rehash with the new size",
        body: "Complete `_resize` for a chained map whose buckets hold `[key, value]` pairs.",
        question: {
          type: "blanks",
          language: "python",
          code: `def _resize(self):
    old = self.buckets
    self.buckets = [[] for _ in range(2 * len(old))]
    for bucket in ___:
        for key, value in bucket:
            self.buckets[hash(key) % ___].append([key, value])`,
          answers: [["old"], ["len(self.buckets)"]],
          options: ["old", "self.buckets", "len(old)", "len(self.buckets)", "2", "bucket"],
          hint: "Walk the table you are leaving, and place each key the way a later lookup on the new table will look for it.",
        },
        explanation: "Loop over the **old** buckets, and place each key with `% len(self.buckets)`, the new size. Using `len(old)` would put every key back at its old index in a bigger table, where lookups (which use the new size) would miss about half of them.",
      },
      {
        kind: "code",
        title: "A map that grows",
        body: P(
          "Finish `ResizingMap`, a chained map that starts with **8** buckets. `put(key, value)` adds or updates; after adding a **new** key, if `size / capacity` is over **0.75**, double the buckets and rehash every key. `get` and `capacity()` are written for you. No `dict` or `set`.",
          py(`
m = ResizingMap()
for k in range(6):
    m.put(k, k)
m.capacity()    # 8: 6 / 8 = 0.75 is not over the limit
m.put(6, 6)
m.capacity()    # 16: 7 / 8 is over 0.75
`),
          "Compare with integers (`self.size * 4 > len(self.buckets) * 3`) to stay away from rounding.",
        ),
        language: "python",
        starter: `class ResizingMap:
    def __init__(self):
        self.buckets = [[] for _ in range(8)]
        self.size = 0

    def capacity(self):
        return len(self.buckets)

    def get(self, key, default=None):
        for k, v in self.buckets[hash(key) % len(self.buckets)]:
            if k == key:
                return v
        return default

    def put(self, key, value):
        pass

    def _resize(self):
        pass
`,
        solution: `class ResizingMap:
    def __init__(self):
        self.buckets = [[] for _ in range(8)]
        self.size = 0

    def capacity(self):
        return len(self.buckets)

    def get(self, key, default=None):
        for k, v in self.buckets[hash(key) % len(self.buckets)]:
            if k == key:
                return v
        return default

    def put(self, key, value):
        bucket = self.buckets[hash(key) % len(self.buckets)]
        for pair in bucket:
            if pair[0] == key:
                pair[1] = value
                return
        bucket.append([key, value])
        self.size += 1
        if self.size * 4 > len(self.buckets) * 3:
            self._resize()

    def _resize(self):
        old = self.buckets
        self.buckets = [[] for _ in range(2 * len(old))]
        for bucket in old:
            for key, value in bucket:
                self.buckets[hash(key) % len(self.buckets)].append([key, value])
`,
        tests: [
          { id: "t1", description: "6 keys fit, the 7th doubles", assertionCode: `m = ResizingMap()
for k in range(6):
    m.put(k, k * k)
assert m.capacity() == 8 and m.get(5) == 25, f"6 keys: capacity should stay 8 and get(5) be 25, got {m.capacity()} and {m.get(5)}"
m.put(6, 36)
assert m.capacity() == 16, f"the 7th key makes 7/8 > 0.75, so capacity should be 16, got {m.capacity()}"
_r = [m.get(k) for k in range(7)]
assert _r == [0, 1, 4, 9, 16, 25, 36], f"every key must survive the rehash, got {_r}"` },
          { id: "t2", description: "updates do not grow the table", assertionCode: `m = ResizingMap()
for i in range(100):
    m.put("same", i)
assert m.get("same") == 99, f"the last value put was 99, got {m.get('same')}"
assert m.size == 1 and m.capacity() == 8, f"one key, so size 1 and capacity 8, got {m.size} and {m.capacity()}"` },
          { id: "t3", description: "keys that collide in the old size but not the new", assertionCode: `m = ResizingMap()
for k in (1, 9, 17, 25, 33, 41, 49):
    m.put(k, str(k))
assert m.capacity() == 16, f"expected capacity 16 after 7 keys, got {m.capacity()}"
assert len(m.buckets[1]) == 4 and len(m.buckets[9]) == 3, f"with 16 buckets, 1, 17, 33, 49 share bucket 1 and 9, 25, 41 share bucket 9; got {len(m.buckets[1])} and {len(m.buckets[9])}"
assert all(m.get(k) == str(k) for k in (1, 9, 17, 25, 33, 41, 49)), "a key was lost in the rehash"` },
          { id: "t4", description: "5,000 keys", assertionCode: `m = ResizingMap()
for k in range(5000):
    m.put(k, k + 1)
assert m.capacity() == 8192, f"5,000 keys at load at most 0.75 need 8,192 buckets, got {m.capacity()}"
assert all(m.get(k) == k + 1 for k in range(0, 5000, 7)), "lookups after many resizes returned wrong values"` },
        ],
        hints: [
          "In `put`, update and return if the key is in its bucket; otherwise append, add 1 to `size`, and call `_resize()` if `self.size * 4 > len(self.buckets) * 3`.",
          "In `_resize`, keep `old = self.buckets`, make `2 * len(old)` empty lists, and re-insert every pair with `hash(key) % len(self.buckets)`.",
        ],
      },
      {
        kind: "recap",
        points: [
          "The **load factor** α = n / m decides speed; keep it under a limit (about 0.75 for chaining, lower for probing).",
          "Over the limit: allocate about twice the buckets and **rehash** every key with the new size.",
          "Doubling makes all resizes cost under 2n moves in total: **O(1) amortised** per insert. A fixed step is O(n²).",
          "Shrink later than you grow (at 1/4) to avoid thrashing; large tables can rehash incrementally.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 4. Boyer-Moore ───────────────────────────────
  {
    id: "fnd-iv-hashing-4-boyer-moore",
    title: "Boyer-Moore: search from the right, skip ahead",
    summary: "Compare the pattern right to left and use the mismatched letter to jump: often far fewer comparisons than there are letters.",
    minutes: 15,
    xp: 100,
    level: "Professional",
    steps: [
      {
        kind: "explain",
        title: "Let the mismatch tell you how far to jump",
        body: P(
          "Brute-force search tries every alignment of the pattern against the text and compares left to right. **Boyer-Moore** also slides the pattern along the text, but compares each alignment **right to left**, and when it hits a mismatch it uses the text letter it just read to slide the pattern as far as is safe.",
          "The **bad-character rule**: let `c` be the mismatched text letter and `j` the pattern position where it happened. Precompute `last[c]`, the last index of `c` in the pattern (or -1 if it is not there). Slide by `j - last[c]`, which lines that letter up with its last occurrence in the pattern; if that is not positive, slide by 1. A letter that is not in the pattern at all lets the pattern jump completely past it.",
          txt(`
text     ...R...         ...T...
pattern  GRAPE           GRAPE      T is not in GRAPE:
mismatch at E (j = 4)     the pattern jumps past it
last[R] = 1 -> shift 3
`),
          "The longer the pattern and the bigger the alphabet, the better it does: with a pattern of m letters that rarely appear in the text, it looks at only about **n / m** characters. That is why tools like `grep` and text editors use Boyer-Moore-style search. Its worst case with only the bad-character rule is O(n·m) (text `aaaa…`, pattern `baaa`); adding the **good-suffix rule** (shift so the part that already matched lines up with another copy of itself) brings it to O(n + m) with an extra refinement. **Horspool** is a popular simplification that always shifts by the text letter under the pattern's last position.",
          "**How to spot it:** *search a long pattern in a big text*, *find in file*, *sublinear search*, or a question comparing string-matching algorithms. In an interview, KMP or Z (lesson *String matching: KMP and the Z-function*) give a guaranteed O(n + m); Boyer-Moore is the one to explain when the question is about practical speed.",
          "**Pitfalls:** compare from the right, but the shift uses the **text** letter at the mismatch, not the pattern's; never shift by 0 or a negative amount (the `max(1, …)`); and after a full match, shift by at least 1 to look for overlapping matches.",
        ),
      },
      {
        kind: "question",
        title: "Find GRAPE",
        body: "The text is `PAPER TAPE GRAPE` (spaces shown as `·`). The shaded window is where the pattern GRAPE sits. Step through and answer the picks.",
        widget: {
          type: "iv-trace",
          props: {
            title: "Bad-character shifts",
            lang: "text",
            frames: [
              { array: BM_TEXT, range: [0, 4], code: BM_CODE, line: 4, vars: { s: 0, pattern: "GRAPE" }, note: "GRAPE sits under the first five letters. Boyer-Moore compares from the pattern's right end.", pick: { prompt: "Tap the first text letter it compares.", answer: 4 } },
              { range: [0, 4], pointers: { j: 4 }, roles: { compare: [4] }, line: 7, vars: { s: 0, "last[R]": 1 }, note: "`R` ≠ `E`. The last R in GRAPE is at index 1, so slide 4 − 1 = 3 places to line it up with this R.", pick: { prompt: "Tap where the window's right end lands now.", answer: 7 } },
              { range: [3, 7], pointers: { j: 7 }, roles: { compare: [7] }, line: 7, vars: { s: 3, "last[A]": 2 }, note: "Shift 3: `A` ≠ `E`. The last A in GRAPE is at index 2: slide 4 − 2 = 2." },
              { range: [5, 9], pointers: { j: 6 }, roles: { found: [7, 8, 9], compare: [6] }, line: 5, vars: { s: 5, "last[T]": -1 }, note: "Shift 5: E, P and A match from the right, then `T` ≠ `R` at j = 1. T is not in GRAPE at all.", pick: { prompt: "The pattern jumps past the T. Tap where the window's left end lands next.", answer: 7 } },
              { range: [7, 11], pointers: { j: 11 }, roles: { compare: [11] }, line: 7, vars: { s: 7, "last[G]": 0 }, note: "Shift 1 − (−1) = 2, to 7: `G` ≠ `E`. G is at index 0 of the pattern, so slide 4 − 0 = 4." },
              { range: [11, 15], roles: { found: [11, 12, 13, 14, 15] }, line: 6, vars: { s: 11, comparisons: 12 }, note: "Shift 11: all five letters match. Found at 11, after 5 alignments and 12 letter comparisons; brute force tries all 12 alignments." },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer the three picks.", hint: "Shift = j − last[c], where c is the text letter that mismatched and j is where in the pattern it happened (−1 if c is not in the pattern)." },
        explanation: "Each mismatch used the text letter to jump: R gave 3, A gave 2, T (absent) gave 2 past it, G gave 4. Only 5 of the 12 possible alignments were tried, and most were rejected after one comparison.",
      },
      {
        kind: "question",
        title: "Run it in the lab",
        body: "The lab runs Boyer-Moore on the same words without spaces. Run it, then try your own text and pattern.",
        widget: {
          type: "viz-lab",
          props: {
            sim: "boyer-moore",
            input: "papertapegrape grape",
            task: "Run the search and count the alignments. Then try a pattern whose letters never appear in the text, and the slow case `aaaaaaaaaa baa`.",
          },
        },
        question: { type: "widget", goal: { ran: "search" }, prompt: "Run the search and step through it.", hint: "At each mismatch, look up the text letter's last position in the pattern; the shift is how far it is from the mismatch." },
        explanation: "Patterns with letters the text lacks jump a whole pattern length at a time. `aaaaaaaaaa baa` is the bad case: each alignment matches two a's, fails on b, and can only move 1, so the work is close to n·m.",
      },
      {
        kind: "question",
        title: "Nothing in common",
        body: "The text is **1,000** copies of `x`. The pattern is `abcdefghij` (10 letters, no `x`). How many letter comparisons does Boyer-Moore with the bad-character rule make?",
        question: { type: "number", answer: 100, unit: "comparisons", hint: "Each alignment compares the pattern's last letter with an x, fails at once, and x is not in the pattern." },
        explanation: "Every alignment fails on its first comparison, and since `x` is not in the pattern the shift is 9 − (−1) = 10. The alignments start at 0, 10, …, 990: **100** comparisons for 1,000 letters. Brute force would make 991.",
      },
      {
        kind: "question",
        title: "The worst input",
        body: "With only the bad-character rule, which search makes Boyer-Moore do the most work per text letter?",
        question: {
          type: "choice",
          options: ["Text and pattern both use many different letters", "None of the pattern's letters appear in the text", "Text `aaaa…a`, pattern `baaa`", "The pattern occurs once, at the very end"],
          answer: 2,
          feedback: {
            0: "Many distinct letters usually mean long jumps: a mismatched letter's last occurrence tends to be far away.",
            1: "That is the best case: every alignment fails at once and the pattern jumps its whole length.",
            3: "Where the match sits hardly matters; the jumps before it are what count.",
          },
          hint: "Look for an input where each alignment matches almost the whole pattern and the mismatched letter still allows only a shift of 1.",
        },
        explanation: "Each alignment matches the three a's from the right, then fails on `b` against `a`. The mismatch is at j = 0 and the last `a` in the pattern is at 3, so the shift is max(1, 0 − 3) = 1: about 4 comparisons per text letter, O(n·m) overall. The good-suffix rule is what fixes this case.",
      },
      {
        kind: "question",
        title: "The shift",
        body: "Complete the inner loop and the bad-character shift. A text letter that isn't in the pattern must let the pattern jump completely past it.",
        question: {
          type: "blanks",
          language: "python",
          code: `while s <= n - m:
    j = m - 1
    while j >= 0 and pattern[j] == text[s + ___]:
        j -= 1
    if j < 0:
        matches.append(s)
        s += 1
    else:
        s += max(1, j - last.get(text[s + j], ___))`,
          answers: [["j"], ["-1"]],
          options: ["j", "m - 1", "s", "-1", "0", "m"],
          hint: "Pattern position j sits over text position s + j. A letter missing from the pattern counts as if it were just before the pattern's start.",
        },
        explanation: "`pattern[j]` is compared with `text[s + j]`, moving j left on each match. A letter not in the pattern has `last` = **-1**, so the shift is j + 1: the pattern moves entirely past that letter. `max(1, …)` stops a letter that occurs later in the pattern from moving it backwards.",
      },
      {
        kind: "code",
        title: "Boyer-Moore search",
        body: P(
          "Write `bm_search(text, pattern)` with the bad-character rule. Return a pair: the list of every index where the pattern starts (overlaps included), and the number of letter comparisons, counting one each time `pattern[j]` is compared with `text[s + j]`. After a full match, shift by 1.",
          py(`
bm_search("PAPER TAPE GRAPE", "GRAPE")   # ([11], 12)
bm_search("abababab", "abab")             # ([0, 2, 4], 14)
`),
        ),
        language: "python",
        starter: `def bm_search(text, pattern):
    last = {}       # letter -> its last index in pattern
    matches, comparisons = [], 0
    # build last, then slide the pattern using the bad-character rule
    pass
`,
        solution: `def bm_search(text, pattern):
    last = {}
    for i, c in enumerate(pattern):
        last[c] = i
    n, m = len(text), len(pattern)
    matches, comparisons = [], 0
    s = 0
    while s <= n - m:
        j = m - 1
        while j >= 0:
            comparisons += 1
            if pattern[j] != text[s + j]:
                break
            j -= 1
        if j < 0:
            matches.append(s)
            s += 1
        else:
            s += max(1, j - last.get(text[s + j], -1))
    return matches, comparisons
`,
        tests: [
          { id: "t1", description: "the trace", assertionCode: `_r = bm_search("PAPER TAPE GRAPE", "GRAPE")
assert _r == ([11], 12), f"expected ([11], 12), got {_r}"` },
          { id: "t2", description: "overlaps, short texts, one letter", assertionCode: `_r = bm_search("abababab", "abab")
assert _r == ([0, 2, 4], 14), f"expected ([0, 2, 4], 14), got {_r}"
_r = bm_search("ab", "abc")
assert _r == ([], 0), f"a pattern longer than the text: expected ([], 0), got {_r}"
_r = bm_search("aaaa", "a")
assert _r == ([0, 1, 2, 3], 4), f"expected ([0, 1, 2, 3], 4), got {_r}"` },
          { id: "t3", description: "big jumps and the slow case", assertionCode: `_r = bm_search("x" * 1000, "abcdefghij")
assert _r == ([], 100), f"every alignment fails at once and jumps 10: expected ([], 100), got {_r}"
_r = bm_search("a" * 10, "baaa")
assert _r == ([], 28), f"7 alignments of 4 comparisons each: expected ([], 28), got {_r}"` },
          { id: "t4", description: "300 random searches against brute force", assertionCode: `import random
_rng = random.Random(21)
for _ in range(300):
    text = "".join(_rng.choice("abc") for _ in range(_rng.randrange(1, 50)))
    pat = "".join(_rng.choice("abc") for _ in range(_rng.randrange(1, 5)))
    want = [i for i in range(len(text) - len(pat) + 1) if text[i:i + len(pat)] == pat]
    _r = bm_search(text, pat)
    assert _r is not None and _r[0] == want, f"bm_search({text!r}, {pat!r}) found {None if _r is None else _r[0]}, expected {want}"` },
        ],
        hints: [
          "`for i, c in enumerate(pattern): last[c] = i` keeps the **last** index of each letter.",
          "For each shift `s`, start at `j = m - 1` and move left while letters match, counting each comparison. A full match appends `s` and moves 1; a mismatch moves `max(1, j - last.get(text[s + j], -1))`.",
        ],
      },
      {
        kind: "recap",
        points: [
          "**Boyer-Moore** compares each alignment right to left and uses the mismatched text letter to jump ahead.",
          "Bad-character rule: shift `max(1, j − last[c])`, where `last[c]` is c's last index in the pattern or −1.",
          "Best case about n / m comparisons (long pattern, letters the text lacks); worst case O(n·m) without good suffix.",
          "Practical speed for long patterns; KMP or Z when the question needs a guaranteed O(n + m).",
        ],
      },
    ],
  },
];
