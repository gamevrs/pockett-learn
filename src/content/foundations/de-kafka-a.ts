import type { ConceptLesson } from "../../learn/types.ts";

/** Fenced Python block for lesson prose. */
const py = (code: string) => "~~~python\n" + code.trim() + "\n~~~";
/** Paragraphs of a step body. */
const P = (...parts: string[]) => parts.join("\n\n");

// ── trace data ──

/** 1. A harbour's arrival log: one block per ship. */
const ship = (id: number, label: string) => ({ id: `s${id}`, label });
const SHIPS = [ship(0, "Astra"), ship(1, "Bris"), ship(2, "Corsa"), ship(3, "Delta")];

/** 2. Parcel events: the sticker's animal is the key, the number counts that parcel's events. */
const parcel = (id: string, key: "fox" | "kit" | "owl" | "bee", n: number) => ({ id, label: `${key} ${n}`, tag: { fox: 1, kit: 2, owl: 3, bee: 4 }[key] });

/** 3. Meter readings on a time axis. */
const reading = (n: number, at: number) => ({ id: `r${n}`, label: `r${n}`, at });

/** 4. Uploaded photos in four partitions. */
const photos = (p: number, labels: string[]) => labels.map((label, i) => ({ id: `u${p}-${i}`, label }));
const uploads = (p: number, group: string) => ({ id: `p${p}`, label: `Partition ${p}`, group, items: photos(p, [["cat", "sea"], ["dog", "car", "sun"], ["hat", "bus"], ["sky"]][p]) });

/** Lessons 1 to 4 of "Kafka and event streams": the log, partitions and keys, producers, consumer groups. */
export const deKafkaLessonsA: ConceptLesson[] = [
  // ─────────────────────────────── 1. The log ───────────────────────────────
  {
    id: "fnd-de-kafka-1-log",
    title: "The log: append and offsets",
    summary: "Kafka's one basic idea: a list you only add to, where every reader keeps its own bookmark.",
    level: "Beginner",
    minutes: 11,
    xp: 60,
    steps: [
      {
        kind: "explain",
        title: "The harbour's logbook",
        body: P(
          "A harbour keeps a logbook. Each ship that arrives gets the next numbered line. Nobody inserts a line in the middle, and nobody rubs one out. The billing office and the arrivals board both read the book, each with its own bookmark. One reader's bookmark says nothing about the other's.",
          "That is a **log**: a list you only add to, at the end. Each entry is a **record** (also called an event or a message). Its line number is its **offset**: 0, 1, 2 and so on.",
          "**Kafka** is a group of servers, called **brokers**, that store logs like this one and hand them out over the network. A program that adds records is a **producer**. A program that reads them is a **consumer**.",
          "Use it when several systems need the same stream of events, each at its own speed: orders, clicks, sensor readings, changes in a database.",
        ),
      },
      {
        kind: "question",
        title: "Two readers, one log",
        body: "Two programs read the arrivals. An arrow shows the **next** offset each of them will read. Step through and tap what each question asks for.",
        widget: {
          type: "iv-trace",
          props: {
            title: "Every reader has its own bookmark",
            frames: [
              {
                lanes: {
                  numbered: true,
                  lanes: [{ id: "log", label: "Arrivals log", items: SHIPS }],
                  markers: [{ lane: "log", at: 3, label: "billing" }, { lane: "log", at: 1, label: "board" }],
                },
                note: "Billing has handled offsets 0 to 2. The arrivals board was switched off for a while and is behind.",
                pick: { prompt: "The board asks for its next record. Which ship does it get? Tap it.", answer: "s1" },
              },
              {
                lanes: { roles: { swap: ["s1"] }, markers: [{ lane: "log", at: 3, label: "billing" }, { lane: "log", at: 2, label: "board" }] },
                note: "The board gets Bris and its bookmark moves to 2. The record is still in the log, and billing's bookmark has not moved.",
              },
              {
                lanes: { items: { log: [...SHIPS, ship(4, "Elba")] }, markers: [{ lane: "log", at: 3, label: "billing" }, { lane: "log", at: 2, label: "board" }] },
                note: "Elba arrives. The producer appends it, and it gets offset 4.",
                pick: { prompt: "Now billing asks for its next record. Which ship does it get? Tap it.", answer: "s3" },
              },
              {
                lanes: { roles: { swap: ["s3"] }, markers: [{ lane: "log", at: 4, label: "billing" }, { lane: "log", at: 2, label: "board" }] },
                note: "Delta, at offset 3. A reader goes through the log in order and does not jump to the newest record.",
              },
              {
                lanes: { roles: { compare: ["s0"] }, markers: [{ lane: "log", at: 4, label: "billing" }, { lane: "log", at: 0, label: "board" }] },
                note: "The board had a display bug. Once it is fixed, its bookmark goes back to 0 and it reads everything again. Billing notices nothing.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer both picks.", hint: "The arrow points at the next record to read, not at the last one read." },
        explanation: "A read never changes the log. It only moves that reader's bookmark. So a new reader can start from the beginning, and a broken one can go back.",
      },
      {
        kind: "question",
        title: "After everyone has read it",
        body: "Billing reads Elba at offset 4, and the board has read it too. What happens to the record?",
        question: {
          type: "choice",
          options: ["It is deleted, so nobody bills the ship twice", "It is deleted as soon as the last reader has it", "It stays until its retention time is over", "It moves to an archive that only the brokers can read"],
          answer: 2,
          feedback: {
            0: "That is how a classic work queue behaves: a message goes away once it is done. A log does not.",
            1: "Kafka does not wait for readers. It does not even know how many there may still be: someone could start reading tomorrow.",
            3: "There is no such move. Any reader can still ask for offset 4.",
          },
          hint: "What would a third program, started next week, see?",
        },
        explanation: "How long records stay is a setting of the topic (**retention**, 7 days by default). It has nothing to do with who has read them. That is the main difference from a work queue, where handling a message removes it.",
      },
      {
        kind: "explain",
        title: "What a record looks like",
        body: P(
          "A record has a **value** (the content, stored as bytes), a **timestamp**, and optionally a **key** and some headers. The key says what the record is about, and the next lesson shows why it matters. Kafka gives the record its offset when it is stored.",
          py(`
from confluent_kafka import Producer

producer = Producer({
    "bootstrap.servers": "broker1:9092",
})
producer.produce(
    "arrivals",      # the log's name
    key="Elba",
    value='{"ship": "Elba", "berth": 7}',
)
producer.flush()     # wait until sent
`),
          "This is the real Python client. Kafka does not run in this page, so in the code steps of this module you build each idea in plain Python instead.",
          "**Pitfalls**\n\n- An offset is a position, not a clock and not a count of what is left. After old records are deleted, the first offset may be 5,000,000.\n- You cannot correct a record. You append a new one that says what is true now.\n- Many tutorials start a second system first, called ZooKeeper. Since Kafka 4.0 there is none: the brokers manage themselves (this is called KRaft).",
        ),
      },
      {
        kind: "question",
        title: "How far behind?",
        body: "A log holds offsets 0 to 41. A reader's bookmark says that its next offset is 30. How many records does it still have to read?",
        question: { type: "number", answer: 12, unit: "records", hint: "It still needs 30 and 41, and everything between them." },
        explanation: "Offsets 30 to 41 are 42 − 30 = **12** records. 42 is the **log end offset**: the number the next record will get. Log end minus bookmark is called **lag**, and it is the first number people look at when a stream feels slow.",
      },
      {
        kind: "question",
        title: "Fixing yesterday's mistake",
        body: "A report has added up fees wrongly since offset 9,000. Put the repair in order.",
        question: {
          type: "order",
          items: ["Stop the faulty reader", "Set its bookmark back to 9,000", "Start the corrected version", "It reads the old records again, then the new ones"],
          hint: "A bookmark can only be moved safely while nobody is using it.",
        },
        explanation: "This is called a **replay**. It works because reading removed nothing, as long as the records are still within the retention time. The report must also replace its old numbers, not add to them.",
      },
      {
        kind: "code",
        title: "Build a log",
        body: P(
          "Write a small log. `append(value)` stores the value at the end and returns its offset. `read(offset, limit)` returns up to `limit` records from `offset` on, as a list of `(offset, value)` pairs. Reading at the end gives an empty list.",
          py(`
log = Log()
log.append("Astra")   # 0
log.append("Bris")    # 1
log.read(1, 10)       # [(1, "Bris")]
`),
        ),
        language: "python",
        starter: `class Log:
    def __init__(self):
        self.records = []

    def append(self, value):
        # store the value and return its offset
        pass

    def read(self, offset, limit):
        # up to limit pairs (offset, value), starting at offset
        pass
`,
        solution: `class Log:
    def __init__(self):
        self.records = []

    def append(self, value):
        self.records.append(value)
        return len(self.records) - 1

    def read(self, offset, limit):
        chunk = self.records[offset:offset + limit]
        return [(offset + i, value) for i, value in enumerate(chunk)]
`,
        tests: [
          { id: "t1", description: "append returns the offset", assertionCode: `_l = Log()\n_r = [_l.append(v) for v in ("Astra", "Bris", "Astra")]\nassert _r == [0, 1, 2], f"three appends should return 0, 1, 2 (the same value may come twice), got {_r}"` },
          { id: "t2", description: "read from the middle, with a limit", assertionCode: `_l = Log()\nfor _v in "abcde":\n    _l.append(_v)\n_r = _l.read(1, 3)\nassert _r is not None and [tuple(x) for x in _r] == [(1, "b"), (2, "c"), (3, "d")], f"read(1, 3) of a, b, c, d, e should give offsets 1, 2 and 3 with their values, got {_r}"\n_r = _l.read(3, 10)\nassert [tuple(x) for x in _r] == [(3, "d"), (4, "e")], f"a limit past the end gives what is there, got {_r}"` },
          { id: "t3", description: "a second reader sees the same records", assertionCode: `_l = Log()\nfor _v in "abc":\n    _l.append(_v)\n_a = _l.read(0, 2)\n_b = _l.read(0, 2)\nassert _a and _a == _b, f"reading must not remove anything: the first read gave {_a}, the second {_b}"\n_r = _l.append("d")\nassert _r == 3, f"after three records the next offset is 3, whoever has read them, got {_r}"` },
          { id: "t4", description: "nothing new at the end", assertionCode: `_l = Log()\n_l.append("a")\n_r = _l.read(1, 5)\nassert _r == [], f"offset 1 does not exist yet, so the answer is an empty list, got {_r}"` },
        ],
        hints: ["The offset of a new record is the length of the list before you add it.", "A slice `records[offset:offset + limit]` never fails, even past the end. Then pair each value with its offset."],
      },
      {
        kind: "recap",
        points: [
          "A **log** is a list you only append to. A record's place in it is its **offset**.",
          "Reading removes nothing. Every reader keeps its own bookmark: the next offset to read.",
          "Records leave when their **retention** time is over, not when they have been read.",
          "Moving a bookmark back is a **replay**: how you repair a report or feed a new system.",
          "Lag = log end offset − bookmark.",
          "Kafka 4 runs without ZooKeeper.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 2. Partitions and keys ───────────────────────────────
  {
    id: "fnd-de-kafka-2-partitions-keys",
    title: "Topics, partitions and keys",
    summary: "How a topic is split over many logs, what order you still get, and why adding partitions is not harmless.",
    level: "Beginner",
    minutes: 13,
    xp: 70,
    steps: [
      {
        kind: "explain",
        title: "More than one line",
        body: P(
          "One log on one server can only take so many records per second. A parcel depot has the same problem with one conveyor belt, so it builds three. Now it must decide which belt each parcel's scans go on.",
          "In Kafka a named stream is a **topic**, and a topic is split into **partitions**. Each partition is a log of its own, with its own offsets from 0, and different brokers can store them. More partitions let more machines write and read at the same time.",
          "The price is order. Kafka keeps the order **inside a partition** and promises nothing **between** partitions.",
          "So related records must go to the same partition. That is the job of the **key**. The producer computes `hash(key) % partitions`. A **hash** turns text into a number, always the same number for the same text, so the same key always gives the same partition.",
        ),
      },
      {
        kind: "question",
        title: "Which belt?",
        body: "Each parcel has an animal sticker, and that is its key. The number after it counts that parcel's scans. To let you check by hand, this hash adds up letter positions (a = 1). Kafka uses a stronger one.",
        widget: {
          type: "iv-trace",
          props: {
            title: "Scans of four parcels",
            frames: [
              {
                lanes: {
                  numbered: true,
                  lanes: [
                    { id: "p0", label: "Partition 0", items: [parcel("f1", "fox", 1), parcel("f2", "fox", 2)] },
                    { id: "p1", label: "Partition 1", items: [parcel("k1", "kit", 1)] },
                    { id: "p2", label: "Partition 2", items: [parcel("o1", "owl", 1)] },
                  ],
                },
                note: "fox adds up to 45, kit to 40 and owl to 50. Divided by 3 they leave 0, 1 and 2.",
                pick: { prompt: "A first scan of **bee** arrives: 2 + 5 + 5 = 12. Which partition gets it? Tap it.", answer: "p0" },
              },
              {
                lanes: { items: { p0: [parcel("f1", "fox", 1), parcel("f2", "fox", 2), parcel("b1", "bee", 1)] }, roles: { swap: ["b1"] } },
                note: "12 % 3 = 0. Two keys may share a partition. That is normal: there are far more keys than partitions.",
              },
              {
                lanes: {
                  items: { p0: [parcel("f1", "fox", 1), parcel("f2", "fox", 2), parcel("b1", "bee", 1), parcel("f3", "fox", 3)], p2: [parcel("o1", "owl", 1), parcel("o2", "owl", 2)] },
                  roles: { swap: ["f3", "o2"] },
                },
                note: "Two more scans arrive. Now compare the blocks: some have a guaranteed order, others do not.",
                pick: { prompt: "**fox 3** is certain to be read after one of these: **kit 1**, **bee 1** or **owl 2**. Tap it.", answer: "b1" },
              },
              {
                lanes: { roles: { compare: ["b1", "f3"] } },
                note: "bee 1 and fox 3 share Partition 0, so everyone reads them in that order. kit 1 and owl 2 are elsewhere and may be read earlier or later.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer both picks.", hint: "Take the remainder after dividing by 3. For the second one, look for a neighbour in the same partition." },
        explanation: "The order that matters, fox 1 before fox 2 before fox 3, is safe because all three have the same key. Order between different parcels is lost, and nobody needs it.",
      },
      {
        kind: "explain",
        title: "Choosing a key",
        body: P(
          "Ask one question: **which records must stay in order?** Give those the same key.",
          "- Scans of a parcel: the parcel's number.\n- Changes to a customer's address: the customer's id.\n- Clicks that you only count: no key at all. Then the client sends a batch to one partition, the next batch to another, and the load spreads.",
          "**Pitfalls**\n\n- **Hot key.** If half of all records have the same key, one partition gets half of the work, and more partitions will not help.\n- **Too few different keys.** With the country as key and 40 partitions, most partitions may stay empty.\n- **Two clients, two hashes.** The Java client uses a murmur2 hash. The Python client `confluent-kafka` 2.x starts from CRC32 instead. If both write to one topic, the same key can land in two partitions. Set `\"partitioner\": \"murmur2_random\"` in Python to match Java.",
        ),
      },
      {
        kind: "question",
        title: "The key for a wallet",
        body: "A payment app writes `deposit` and `withdraw` events. The balance of a wallet must never be computed in the wrong order. What do you use as the key?",
        question: {
          type: "choice",
          options: ["The wallet id", "The event type", "The time of the event", "No key: Kafka orders by timestamp"],
          answer: 0,
          feedback: {
            1: "Then all deposits share one partition and all withdrawals another, and one wallet's events are split between them.",
            2: "Almost every record would get a different key, so one wallet's events would be scattered.",
            3: "Kafka never sorts. A partition is in the order in which records were appended, and between partitions there is no order.",
          },
          hint: "Which events must be read one after another?",
        },
        explanation: "All events of one wallet need the same key, so the key is the **wallet id**. There are many wallets, so the load spreads well too.",
      },
      {
        kind: "question",
        title: "One more partition",
        body: "The depot adds a fourth partition. The rule becomes `hash % 4`. The hashes are fox 45, kit 40, owl 50 and bee 12. **Predict** which of the four animals change partition, and where the scans that are already stored will be. Then add the partition, and produce one more `fox`. (The lab also shows who reads each partition. You can ignore that until lesson 4.)",
        widget: {
          type: "viz-lab",
          props: { sim: "kafka-partitions", input: "fox, kit, fox, owl, bee, kit, fox", allow: ["grow", "produce"], task: "Press **Add a partition**. Then type `fox` as the key and press **Produce**." },
        },
        question: { type: "widget", goal: { ran: "grow" }, prompt: "Add a partition and see which keys move.", hint: "45 % 3 = 0 and 45 % 4 = 1. Do the same for the other three." },
        explanation: "**fox** goes from 0 to 1 and **kit** from 1 to 0. **owl** stays at 2 and **bee** at 0. Kafka does not move what is already stored, so fox now has old scans in one partition and new ones in another. A reader may see the new scan first.",
      },
      {
        kind: "question",
        title: "What can you still do?",
        body: "A topic with 6 partitions holds wallet events, keyed by wallet id. It needs 12, and the order per wallet must survive. Which plan is safe?",
        question: {
          type: "choice",
          options: ["Add 6 partitions: old keys keep their old place", "Create a 12-partition topic, copy, then switch over", "Add 6 partitions, then ask Kafka to sort the old data", "Go to 12, and back to 6 if the order breaks"],
          answer: 1,
          feedback: {
            0: "The rule is hash % partitions. Once the count changes, a key's answer can change.",
            2: "Kafka has no such command. Stored records stay where they are.",
            3: "The number of partitions can go up but never down.",
          },
          hint: "In which plan is every record of a wallet placed by the same rule?",
        },
        explanation: "In a new topic all records, old and new, are placed with `% 12`, so each wallet is whole again. Writers and readers then switch over. This is why people choose the number of partitions with room to grow. If your keys need no order, adding partitions is fine.",
      },
      {
        kind: "code",
        title: "Write a partitioner",
        body: P(
          "Write `spread(events, n)`. `events` is a list of `(key, value)` pairs in the order they were sent. Return a list of `n` partitions. Each is a list of the pairs that belong there, in the order sent. Use `zlib.crc32(key.encode()) % n`.",
          py(`
events = [("fox", "in"), ("kit", "in"),
          ("fox", "out")]
spread(events, 3)
# [[],
#  [("kit", "in")],
#  [("fox", "in"), ("fox", "out")]]
`),
          "Python's own `hash()` will not do: for text it gives other numbers each time a program starts. Two producers would disagree.",
        ),
        language: "python",
        starter: `import zlib

def spread(events, n):
    partitions = []
    # one list per partition, then put each event where its key belongs
    return partitions
`,
        solution: `import zlib

def spread(events, n):
    partitions = [[] for _ in range(n)]
    for key, value in events:
        p = zlib.crc32(key.encode()) % n
        partitions[p].append((key, value))
    return partitions
`,
        tests: [
          { id: "t1", description: "the example", assertionCode: `_r = spread([("fox", "in"), ("kit", "in"), ("fox", "out")], 3)\nassert _r == [[], [("kit", "in")], [("fox", "in"), ("fox", "out")]], f"fox belongs in partition 2 and kit in partition 1, got {_r}"` },
          { id: "t2", description: "each key at its CRC32 place", assertionCode: `import zlib as _z\n_ev = [(k, i) for i, k in enumerate(["ana", "bo", "cy", "dee", "lou", "kim", "bo", "ana"])]\n_r = spread(_ev, 4)\nassert len(_r) == 4, f"expected 4 partitions, got {len(_r)}"\nfor _p, _part in enumerate(_r):\n    for _k, _v in _part:\n        _w = _z.crc32(_k.encode()) % 4\n        assert _w == _p, f"{_k} belongs in partition {_w} but is in {_p}. Use zlib.crc32, not hash() or a counter"\nassert sum(len(x) for x in _r) == 8, f"8 events went in, {sum(len(x) for x in _r)} came out"` },
          { id: "t3", description: "order is kept inside a partition", assertionCode: `_ev = [(k, i) for i, k in enumerate(["ana", "kim", "ana", "ana", "kim", "ana"])]\n_r = spread(_ev, 2)\n_got = [v for part in _r for k, v in part if k == "ana"]\nassert _got == [0, 2, 3, 5], f"ana's events were sent as 0, 2, 3, 5 but are stored as {_got}"` },
          { id: "t4", description: "empty partitions are there too", assertionCode: `_r = spread([], 5)\nassert _r == [[], [], [], [], []], f"a new topic with 5 partitions is five empty logs, got {_r}"` },
        ],
        hints: ["Start with `[[] for _ in range(n)]`. Writing `[[]] * n` would give the same list n times.", "For each pair, compute `p = zlib.crc32(key.encode()) % n` and append the pair to `partitions[p]`."],
      },
      {
        kind: "recap",
        points: [
          "A **topic** is split into **partitions**. Each one is a log with its own offsets.",
          "Order is kept inside a partition only. The same **key** means the same partition.",
          "Choose the key by asking which records must stay in order. Watch out for hot keys.",
          "Adding partitions changes `hash % n` for new records. Stored records stay where they are, so a key's history can split.",
          "The number of partitions can never go down.",
          "Different client libraries may hash differently. Check before two of them write to one topic.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 3. Producers ───────────────────────────────
  {
    id: "fnd-de-kafka-3-producers",
    title: "Producers: batching, acks and idempotence",
    summary: "Why records travel in batches, what an acknowledgement means, and how a retry avoids a duplicate.",
    level: "Intermediate",
    minutes: 14,
    xp: 80,
    steps: [
      {
        kind: "explain",
        title: "The van waits a moment",
        body: P(
          "A courier could drive off with every single letter. It is cheaper to wait a few minutes and take a bag. A Kafka producer does the same: it collects records that go to the same partition into a **batch** and sends them together.",
          "Two settings decide when a batch leaves, whichever comes first:\n\n- `batch.size`: the batch is full. The default is 16,384 bytes in the Java client and 1,000,000 in the Python client `confluent-kafka`.\n- `linger.ms`: the time is up. The default is **5 ms** in both (in Java since Kafka 4.0, before that it was 0).",
          "Bigger batches mean fewer requests and better compression, because a whole batch is compressed at once. `compression.type` is `none` by default, and `zstd` or `lz4` is an easy win for text such as JSON.",
          "When does this matter? When you send thousands of records per second. For ten records a minute, leave it alone.",
        ),
      },
      {
        kind: "question",
        title: "When does a batch leave?",
        body: "An electricity company collects meter readings, all for one partition. Here `linger.ms` is 5, and to keep the picture small a batch has room for only **4 records**.",
        widget: {
          type: "iv-trace",
          props: {
            title: "Batches on a time axis",
            frames: [
              {
                lanes: {
                  axis: { from: 0, to: 26, unit: "ms" },
                  lanes: [
                    { id: "in", label: "Readings", sub: "as they are produced", items: [reading(1, 1), reading(2, 3), reading(3, 5), reading(4, 10), reading(5, 12)] },
                    { id: "out", label: "Batches", sub: "with the number of records", items: [] },
                  ],
                },
                note: "r1 arrives at 1 ms and opens a batch. The 5 ms count from the **first** record of the batch.",
                pick: { prompt: "One of the later readings opens the second batch. Tap it.", answer: "r4" },
              },
              {
                lanes: { items: { out: [{ id: "b1", label: "3", at: 1, len: 5 }, { id: "b2", label: "2", at: 10, len: 5 }] }, roles: { swap: ["b1", "b2"] } },
                note: "The first batch leaves at 6 ms with r1, r2 and r3. r4 is too late for it. Five readings, two requests.",
              },
              {
                lanes: { items: { in: [reading(1, 1), reading(2, 3), reading(3, 5), reading(4, 10), reading(5, 12), reading(6, 20), reading(7, 21), reading(8, 22), reading(9, 23)] }, done: ["b1", "b2"] },
                note: "Now readings come quickly: one per millisecond from 20 ms on.",
                pick: { prompt: "The third batch does not wait the full 5 ms. Which reading makes it leave? Tap it.", answer: "r9" },
              },
              {
                lanes: { items: { out: [{ id: "b1", label: "3", at: 1, len: 5 }, { id: "b2", label: "2", at: 10, len: 5 }, { id: "b3", label: "4", at: 20, len: 3 }] }, roles: { swap: ["b3"] }, done: ["b1", "b2"] },
                note: "r9 is the fourth, so the batch is full and leaves after 3 ms. Under heavy load `linger.ms` costs nothing.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer both picks.", hint: "First: which reading comes after 1 + 5 = 6 ms? Then: count to four." },
        explanation: "A batch leaves when it is full or when its time is up. If the connection is busy it can wait longer and grow, so batches get bigger exactly when there is much to do.",
      },
      {
        kind: "question",
        title: "Count the requests",
        body: "Five readings for one partition arrive at 0, 3, 6, 7 and 20 ms. `linger.ms` is 5 and no batch gets full. How many batches are sent?",
        question: { type: "number", answer: 3, unit: "batches", hint: "The first batch opens at 0 and leaves at 5. Which reading opens the next one?" },
        explanation: "{0, 3} leaves at 5 ms, {6, 7} leaves at 11 ms, and {20} leaves at 25 ms: **3** batches. The last reading waits 5 ms for company that never comes. That is the price of lingering.",
      },
      {
        kind: "explain",
        title: "Who has to confirm?",
        body: P(
          "Each partition is stored on several brokers. One of them, the **leader**, takes the writes, and the others copy from it. The setting `acks` says when the producer may count a batch as sent:",
          "| `acks` | It goes on when | A crash can lose |\n| --- | --- | --- |\n| `0` | it has sent the bytes | anything, and you never hear of it |\n| `1` | the leader has stored it | what the leader had not yet passed on |\n| `all` | every copy that is in sync has it | far less: see lesson 6 |",
          "`all` is the default. If no answer comes, the client tries again by itself, for up to `delivery.timeout.ms` (by default 2 minutes in Java, 5 in Python). Only then does your program get an error.",
          "You get that error in a **callback**, not where you called `produce`:",
          py(`
def on_result(err, msg):
    if err is not None:
        # not stored, as far as we know
        save_for_later(msg.value())

producer.produce(
    "readings", key=meter, value=body,
    callback=on_result)
producer.poll(0)    # run ready callbacks
`),
          "**Pitfall:** a program that ends without `flush()` throws away the batches that are still waiting.",
        ),
      },
      {
        kind: "question",
        title: "The lost answer",
        body: "A retry is dangerous: maybe the batch **was** stored and only the answer got lost. An **idempotent** producer prevents the duplicate. It has an id, and it numbers its batches for each partition.",
        widget: {
          type: "iv-trace",
          props: {
            title: "Sending a batch twice",
            frames: [
              {
                lanes: {
                  lanes: [
                    { id: "prod", label: "Producer", sub: "id 7", items: [{ id: "s0", label: "21.4" }, { id: "s1", label: "21.7" }] },
                    { id: "part", label: "Leader", sub: "partition", items: [{ id: "l0", label: "21.4" }, { id: "l1", label: "21.7" }] },
                  ],
                  badges: { s0: "acked", s1: "no reply", l0: "seq 0", l1: "seq 1" },
                },
                note: "Both batches are stored. The connection broke before the second answer arrived, so the producer does not know.",
                pick: { prompt: "It sends 21.7 again, marked `id 7, seq 1`. Which block tells the leader that this is a repeat? Tap it.", answer: "l1" },
              },
              {
                lanes: { badges: { s0: "acked", s1: "acked", l0: "seq 0", l1: "seq 1" }, roles: { found: ["l1"] } },
                note: "The leader already has seq 1 from producer 7. It appends nothing and answers \"stored\". One reading, one record.",
              },
              {
                lanes: { items: { part: [{ id: "l0", label: "21.4" }, { id: "l1", label: "21.7" }, { id: "l2", label: "21.7", from: "s1" }] }, badges: { s0: "acked", s1: "acked" }, roles: { removed: ["l2"] } },
                note: "The same accident with idempotence off. Without numbers the retry looks like a new reading, and 21.7 is in the log twice.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Find the block the leader compares with.", hint: "The repeat carries the number seq 1." },
        explanation: P(
          "**Idempotent** means that doing it twice has the same effect as doing it once. In the Java client this is on by default. In the Python client `confluent-kafka` 2.x it is **off** by default, so set `enable.idempotence` yourself.",
          "The numbers also keep batches in order when several are on their way at once.",
        ),
      },
      {
        kind: "question",
        title: "What it does not catch",
        body: "Idempotence is on. In which case can the same reading still end up in the log twice?",
        question: {
          type: "choice",
          options: ["The answer was lost and the client sent the batch again", "The leader crashed and the client retried on the new leader", "The gateway restarted and its code sent the reading again", "Two batches were on their way and the first was retried"],
          answer: 2,
          feedback: {
            0: "That is exactly the case the sequence numbers were made for.",
            1: "The numbers are stored in the log with the records and copied to the other brokers, so the new leader can check them too.",
            3: "The client allows up to 5 unanswered requests, and the leader can still sort out repeats and order.",
          },
          hint: "Who gives out the sequence numbers, and does the client know that your code repeats itself?",
        },
        explanation: "When **your code** calls `produce` again, it is a new record with a new number, and after a restart the producer has a new id as well. If that can happen, put your own unique id in the record, so that a reader can drop the second one.",
      },
      {
        kind: "question",
        title: "Set up a careful producer",
        body: "Complete the settings for readings that must not get lost or doubled by a retry. The last line must make sure that everything has left before the program ends.",
        question: {
          type: "blanks",
          language: "python",
          code: `settings = {
  "bootstrap.servers": "b1:9092",
  "acks": "___",
  "___": True,
  "linger.ms": 20,
}
producer = Producer(settings)
producer.produce("readings",
  key=meter, value=body,
  callback=___)
producer.___()`,
          answers: [["all"], ["enable.idempotence"], ["on_result"], ["flush"]],
          options: ["all", "1", "enable.idempotence", "enable.auto.commit", "on_result", "body", "flush", "commit"],
          hint: "Idempotence needs the strongest acknowledgement. Committing is something consumers do.",
        },
        explanation: "`acks` = `all` is required for idempotence. `linger.ms` = 20 trades a little delay for bigger batches. `flush()` waits until every record is stored or has failed, and runs the callbacks.",
      },
      {
        kind: "code",
        title: "Pack the batches",
        body: P(
          "Write `batches(times, linger, room)`. `times` are the arrival times of records for one partition, in order. A batch opens with its first record. It takes records that arrive **before** `opening time + linger`, and at most `room` records. A record that arrives exactly when the time is up opens the next batch. Return the batches as lists of times.",
          py(`
batches([1, 3, 5, 10, 12], 5, 4)
# [[1, 3, 5], [10, 12]]
batches([20, 21, 22, 23, 24], 5, 4)
# [[20, 21, 22, 23], [24]]
`),
        ),
        language: "python",
        starter: `def batches(times, linger, room):
    result = []
    for t in times:
        # does t still fit in the last batch, or does it open a new one?
        pass
    return result
`,
        solution: `def batches(times, linger, room):
    result = []
    for t in times:
        if result and t < result[-1][0] + linger and len(result[-1]) < room:
            result[-1].append(t)
        else:
            result.append([t])
    return result
`,
        tests: [
          { id: "t1", description: "time is up", assertionCode: `_r = batches([1, 3, 5, 10, 12], 5, 4)\nassert _r == [[1, 3, 5], [10, 12]], f"the first batch is open from 1 to 6, so 10 opens a new one, got {_r}"` },
          { id: "t2", description: "a full batch leaves early", assertionCode: `_r = batches([20, 21, 22, 23, 24], 5, 4)\nassert _r == [[20, 21, 22, 23], [24]], f"there is room for 4, so 24 needs a new batch, got {_r}"` },
          { id: "t3", description: "the clock starts with the first record", assertionCode: `_r = batches([0, 3, 6, 9, 12], 5, 100)\nassert _r == [[0, 3], [6, 9], [12]], f"count 5 ms from the FIRST record of a batch, not from the latest one, got {_r}"` },
          { id: "t4", description: "exactly at the limit, and no lingering", assertionCode: `_r = batches([0, 5, 9], 5, 100)\nassert _r == [[0], [5, 9]], f"a record at 0 + 5 = 5 is too late for the first batch, got {_r}"\n_r = batches([1, 2, 2], 0, 100)\nassert _r == [[1], [2], [2]], f"with linger 0 every record leaves alone in this model, got {_r}"` },
        ],
        hints: ["`result[-1]` is the batch that is open, and `result[-1][0]` is the time it opened.", "Two conditions must hold to join it: `t < opened + linger`, and there is still room."],
      },
      {
        kind: "recap",
        points: [
          "Records for one partition travel in **batches**: sent when full (`batch.size`) or when `linger.ms` is up (5 ms by default).",
          "`acks=0` hopes, `acks=1` trusts the leader, `acks=all` waits for every in-sync copy. `all` is the default.",
          "The client retries by itself. Errors arrive in the **callback**.",
          "An **idempotent** producer numbers its batches, so a retry leaves no duplicate. In `confluent-kafka` 2.x you must turn it on.",
          "It cannot see that your own code sends the same thing twice.",
          "Call `flush()` before the program ends.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 4. Consumer groups ───────────────────────────────
  {
    id: "fnd-de-kafka-4-consumer-groups",
    title: "Consumer groups and rebalancing",
    summary: "How a team of readers shares the partitions, and what happens when someone joins, leaves or gets stuck.",
    level: "Intermediate",
    minutes: 13,
    xp: 80,
    steps: [
      {
        kind: "explain",
        title: "A team at the belts",
        body: P(
          "A photo service makes thumbnails of uploaded pictures. One worker is too slow, so it runs several copies of the same program. They must share the work: every photo once, none forgotten.",
          "In Kafka they form a **consumer group** by using the same `group.id`. Kafka gives each partition to **exactly one** member of the group. A member can have several partitions, but two members never share one. That is what keeps the order inside a partition.",
          "A different `group.id` is a different team. The *thumbnails* group and the *face detection* group both read every photo, each with its own bookmarks.",
          "**Remember the limit:** a group can never have more busy members than there are partitions. So the number of partitions decides how far you can scale the reading.",
        ),
      },
      {
        kind: "question",
        title: "One worker goes down",
        body: "The topic `uploads` has 4 partitions, and the group has three workers. Each heading shows what that worker reads.",
        widget: {
          type: "iv-trace",
          props: {
            title: "Who reads what",
            frames: [
              {
                lanes: { groups: ["Worker A", "Worker B", "Worker C"], lanes: [uploads(0, "Worker A"), uploads(3, "Worker A"), uploads(1, "Worker B"), uploads(2, "Worker C")] },
                note: "Four partitions over three workers: someone has two. The other two have one each.",
                pick: { prompt: "Worker C's computer dies. Which partition does nobody read now? Tap it.", answer: "p2" },
              },
              {
                lanes: { groups: ["Worker A", "Worker B", "No reader"], lanes: [uploads(0, "Worker A"), uploads(3, "Worker A"), uploads(1, "Worker B"), uploads(2, "No reader")], active: ["p2"] },
                note: "Kafka does not know yet. C's regular sign of life, its **heartbeat**, is missing. After 45 seconds (the default) C counts as gone.",
              },
              {
                lanes: { groups: ["Worker A", "Worker B"], lanes: [uploads(0, "Worker A"), uploads(3, "Worker A"), uploads(1, "Worker B"), uploads(2, "Worker B")], active: ["p2"] },
                note: "The group **rebalances**: B had the fewest, so it takes Partition 2 and starts at the group's bookmark.",
              },
              {
                lanes: { groups: ["Worker A", "Worker B", "Worker D", "Worker E"], lanes: [uploads(0, "Worker A"), uploads(1, "Worker B"), uploads(3, "Worker D"), uploads(2, "Worker E")], active: ["p3", "p2"] },
                note: "Two new workers join. A and B hand over one partition each. Partitions 0 and 1 stay where they are.",
              },
              {
                lanes: { groups: ["Worker A", "Worker B", "Worker D", "Worker E", "Worker F"], lanes: [uploads(0, "Worker A"), uploads(1, "Worker B"), uploads(3, "Worker D"), uploads(2, "Worker E")] },
                note: "A fifth worker, F, gets nothing. It is only a spare that can step in when another one stops.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Tap the partition without a reader, then step to the end.", hint: "Look under the heading Worker C." },
        explanation: "The records of Partition 2 were never in danger: they wait in the log. A crash costs time, not data. A worker that calls `close()` when it stops leaves at once, without the 45 seconds.",
      },
      {
        kind: "question",
        title: "How many are idle?",
        body: "A topic has 6 partitions. To catch up, someone starts 9 consumers with the same `group.id`. How many of them have nothing to do?",
        question: { type: "number", answer: 3, unit: "consumers", hint: "A partition is never shared inside a group." },
        explanation: "6 partitions keep 6 consumers busy, so 9 − 6 = **3** are idle. To use more, you need more partitions. Kafka 4.2 and later also have **share groups**, in which consumers do share a partition and confirm records one by one. They give up the order, so they suit independent jobs.",
      },
      {
        kind: "explain",
        title: "What a rebalance costs",
        body: P(
          "A rebalance happens when a member joins, leaves or goes silent, or when partitions are added. There are two protocols:",
          "- **classic**: the consumers work out the split among themselves. With its default settings everyone lets go of everything first, so the whole group pauses.\n- **consumer** (ready for production since Kafka 4.0): a broker, the **group coordinator**, computes the split. Only partitions that change hands pause. The others keep being read.",
          "In Kafka 4.4 clients still start with `classic`. You choose the new one with one line:",
          py(`
from confluent_kafka import Consumer

consumer = Consumer({
    "bootstrap.servers": "broker1:9092",
    "group.id": "thumbnails",
    # use the newer protocol
    "group.protocol": "consumer",
    # no bookmark yet? start at the oldest
    "auto.offset.reset": "earliest",
})
consumer.subscribe(["uploads"])
while True:
    msg = consumer.poll(1.0)  # up to 1 s
    if msg is None:
        continue             # nothing new
    if msg.error():
        raise RuntimeError(msg.error())
    make_thumbnail(msg.value())
`),
          "**Pitfall:** `poll` must be called again within `max.poll.interval.ms`, 5 minutes by default. A member that works longer than that on what it was given is treated as stuck, even if its heartbeats are fine.",
        ),
      },
      {
        kind: "question",
        title: "The slow worker",
        body: "With the Java client, `poll` hands over up to 500 records by default. Each photo takes 2 seconds, and the worker polls again only after all 500, almost 17 minutes later. What happens?",
        question: {
          type: "choice",
          options: ["Nothing: its heartbeats keep it in the group", "It is put out, and another worker starts the same photos", "The broker skips these photos and goes on", "The broker notices and sends it smaller portions from now on"],
          answer: 1,
          feedback: {
            0: "Heartbeats only prove that the process is alive. The poll limit exists to catch one that is alive but stuck.",
            2: "Kafka never skips on its own. The bookmark did not move, so the same records come again.",
            3: "The broker does not adapt. You set `max.poll.records` or the time limit yourself.",
          },
          hint: "Compare 17 minutes with `max.poll.interval.ms`.",
        },
        explanation: "After 5 minutes the member is out, and its partitions go to another one. That worker starts at the last bookmark, hits the same limit, and the group goes round in circles. Ask for fewer records per poll, or allow more time.",
      },
      {
        kind: "question",
        title: "Add workers until one is idle",
        body: "This group starts with two consumers, A and B, and three partitions. **Predict** how many you must add before one has nothing to read. Then try it, and watch which partitions change hands.",
        widget: { type: "viz-lab", props: { sim: "kafka-partitions", input: "lou, ana, bo, kim, ana, bo", allow: ["join"], task: "Press **Add a consumer** until one of them is idle, and stop there." } },
        question: {
          type: "widget",
          goal: { stateEquals: { logs: ["lou kim", "ana ana", "bo bo"], committed: [0, 0, 0], read: [0, 0, 0], owners: ["A", "B", "C"], members: ["A", "B", "C", "D"] } },
          prompt: "Stop as soon as one consumer is idle.",
          hint: "Three partitions can keep three consumers busy. If you added too many, press Reset.",
        },
        explanation: "**Two.** C takes one partition from A, who had two. D finds every partition taken. Only one partition moved in the whole story: a good split is even, and it moves as little as possible.",
      },
      {
        kind: "code",
        title: "Rebalance with few moves",
        body: P(
          "You are the group coordinator. Write `rebalance(owner, members)`. `owner[p]` is the member that reads partition `p` now, or `None`. `members` lists who is in the group now, at least one. Return the new list of owners so that",
          "1. every partition belongs to one of `members`,\n2. the numbers of partitions per member differ by at most 1,\n3. as few partitions as possible change hands.",
          py(`
owner = ["A", "B", "C", "A"]
rebalance(owner, ["A", "B"])
# ["A", "B", "B", "A"]
# C is gone, and only its partition moves
`),
          "When several answers are equally good, any of them is accepted.",
        ),
        language: "python",
        starter: `def rebalance(owner, members):
    new = list(owner)
    # 1. take partitions away from members that are gone
    # 2. give free partitions to whoever has the fewest
    # 3. while someone has 2 more than someone else, move one
    return None
`,
        solution: `def rebalance(owner, members):
    new = [m if m in members else None for m in owner]
    for p, m in enumerate(new):
        if m is None:
            new[p] = min(members, key=new.count)
    while True:
        least = min(members, key=new.count)
        most = max(members, key=new.count)
        if new.count(most) - new.count(least) <= 1:
            return new
        new[new.index(most)] = least
`,
        tests: [
          { id: "t1", description: "a member leaves", assertionCode: `_o = ["A", "B", "C", "A"]\n_r = rebalance(list(_o), ["A", "B"])\nassert _r == ["A", "B", "B", "A"], f"only C's partition needs a new reader, and B has the fewest, got {_r}"` },
          {
            id: "t2",
            description: "a member joins, and only what must move moves",
            assertionCode: `_o = ["A", "A", "A", "B", "B", "B"]\n_r = rebalance(list(_o), ["A", "B", "C"])\nassert _r is not None and len(_r) == 6 and all(m in ("A", "B", "C") for m in _r), f"every partition needs one of A, B, C, got {_r}"\nassert sorted(_r.count(m) for m in "ABC") == [2, 2, 2], f"6 partitions over 3 members is 2 each, got {_r}"\n_m = sum(a != b for a, b in zip(_o, _r))\nassert _m == 2, f"C needs 2 partitions, so 2 should change hands, but {_m} did: {_r}. Keep what is already fine instead of dealing everything out again"`,
          },
          { id: "t3", description: "a new group", assertionCode: `_r = rebalance([None] * 5, ["A", "B"])\nassert _r is not None and sorted((_r.count("A"), _r.count("B"))) == [2, 3], f"5 partitions over 2 members is 3 and 2, got {_r}"` },
          { id: "t4", description: "more members than partitions", assertionCode: `_r = rebalance(["A", "A"], ["A", "B", "C"])\nassert _r is not None and _r.count("A") == 1 and len(set(_r)) == 2, f"A keeps one partition, another member gets the other and one stays idle, got {_r}"` },
          { id: "t5", description: "someone leaves while someone joins", assertionCode: `_o = ["A", "B", "B", "C", "C"]\n_r = rebalance(list(_o), ["B", "C", "D"])\nassert _r is not None and all(m in ("B", "C", "D") for m in _r), f"A is gone, got {_r}"\nassert sorted(_r.count(m) for m in "BCD") == [1, 2, 2], f"5 partitions over 3 members is 2, 2 and 1, got {_r}"\n_m = sum(a != b for a, b in zip(_o, _r))\nassert _m == 1, f"giving A's partition to D is enough, but {_m} partitions moved: {_r}"` },
        ],
        hints: ["`new.count(m)` tells how many partitions a member has. `min(members, key=new.count)` finds the member with the fewest.", "First replace owners that are gone with `None`, then fill the gaps. Level out last: while the largest and the smallest count differ by more than 1, move one partition."],
      },
      {
        kind: "recap",
        points: [
          "Consumers with the same `group.id` share the partitions. Each partition has exactly one reader per group.",
          "Different groups are independent: each one reads everything.",
          "More members than partitions means idle members.",
          "Joins, crashes and silence cause a **rebalance**. With `group.protocol=consumer` only the partitions that move pause.",
          "A crashed member is noticed after 45 seconds by default. `close()` hands over at once.",
          "Poll again within 5 minutes (`max.poll.interval.ms`), or the group carries on without you.",
        ],
      },
    ],
  },
];
