import type { ConceptLesson } from "../../learn/types.ts";

/** Fenced code blocks for lesson prose. */
const py = (code: string) => "~~~python\n" + code.trim() + "\n~~~";
const txt = (code: string) => "~~~text\n" + code.replace(/^\n+|\s+$/g, "") + "\n~~~";
/** Paragraphs of a step body. */
const P = (...parts: string[]) => parts.join("\n\n");

/** SQL check: the final SELECT must sort by itself (a lucky row order does not count). */
const ORDERED = String.raw`
let q = result.sql.replace(/--.*|\/\*[\s\S]*?\*\/|'[^']*'/g, " ");
while (/\([^()]*\)/.test(q)) q = q.replace(/\([^()]*\)/g, " ");
assert(/\border\s+by\b/i.test(q), "The rows came out in the right order by luck. End the query with ORDER BY lag DESC, part");`;

// ── trace data ──

/** 5. Donations and the messages sent for them. */
const DONORS = ["ana", "bo", "cy", "dee"];
const DONATIONS = DONORS.map((label, i) => ({ id: `d${i}`, label }));
const sms = (...names: string[]) => names.map((label, i) => ({ id: `t${i}`, label }));

/** 6. Toll records on three brokers. */
const toll = (broker: string, n: number, from?: string, since = 99) => Array.from({ length: n }, (_, i) => ({ id: `${broker}${i}`, label: `t${i}`, ...(from && i >= since ? { from: `${from}${i}` } : {}) }));

/** 7. Ride records in segments (by day), and battery readings to compact. */
const day = (offset: number, d: number) => ({ id: `r${offset}`, label: `day ${d}`, at: offset });
const battery = (offset: number, key: "s7" | "s9" | "s4", value: string) => ({ id: `b${offset}`, label: `${key} ${value}`, at: offset, tag: { s7: 1, s9: 2, s4: 3 }[key] });

/** Lessons 5 to 8 of "Kafka and event streams": delivery guarantees, replication, retention and compaction, Kafka in a pipeline. */
export const deKafkaLessonsB: ConceptLesson[] = [
  // ─────────────────────────────── 5. Offsets and guarantees ───────────────────────────────
  {
    id: "fnd-de-kafka-5-delivery",
    title: "Offsets and delivery guarantees",
    summary: "Commit before or after the work, what automatic commits really do, and exactly where exactly-once ends.",
    level: "Advanced",
    minutes: 15,
    xp: 90,
    steps: [
      {
        kind: "explain",
        title: "When do you move the bookmark?",
        body: P(
          "A charity thanks every donor with a text message. A worker reads donations from Kafka and sends the texts. After a crash, another worker must know where to go on. So the group's bookmark is stored on the brokers, as the **committed offset**: the next offset to read. Storing it is called a **commit**.",
          "The worker has two things to do for each donation: send the text, and commit. It cannot do both in the same instant, and a crash can come in between.",
          "- **Work first, then commit.** After a crash some work is done again. This is **at-least-once**: nothing is missed, some things happen twice.\n- **Commit first, then work.** After a crash some work is never done. This is **at-most-once**: nothing happens twice, some things are missed.",
          "Most pipelines choose at-least-once and make the repeat harmless. The lesson *At-least-once delivery and idempotent consumers* in the module *Too much at once* shows how that looks with an ordinary queue.",
        ),
      },
      {
        kind: "question",
        title: "Two orders, two accidents",
        body: "The same crash hits a worker of each kind. The lower row shows the text messages that were really sent.",
        widget: {
          type: "iv-trace",
          props: {
            title: "A crash between the two steps",
            frames: [
              {
                lanes: {
                  numbered: false,
                  lanes: [
                    { id: "log", label: "Donations", items: DONATIONS },
                    { id: "sms", label: "Texts", items: sms("ana", "bo", "cy") },
                  ],
                  markers: [{ lane: "log", at: 2, label: "committed: 2" }],
                },
                note: "**Work first.** The worker has sent three texts and committed offset 2. It crashes before it can commit 3.",
                pick: { prompt: "A new worker takes over. Which **donation** does it handle first? Tap it in the upper row.", answer: "d2" },
              },
              {
                lanes: { items: { sms: sms("ana", "bo", "cy", "cy") }, roles: { swap: ["t3"], compare: ["d2"] }, markers: [{ lane: "log", at: 2, label: "committed: 2" }] },
                note: "It starts at the committed offset, so cy is thanked a second time. A little awkward, but nobody is forgotten.",
              },
              {
                lanes: { items: { sms: sms("ana", "bo") }, markers: [{ lane: "log", at: 3, label: "committed: 3" }] },
                note: "**Commit first.** This worker has read cy and committed offset 3. It crashes before it sends cy's text.",
                pick: { prompt: "A new worker takes over. Which **donation** will never get a text? Tap it in the upper row.", answer: "d2" },
              },
              {
                lanes: { items: { sms: [...sms("ana", "bo"), { id: "t9", label: "dee" }] }, roles: { removed: ["d2"], swap: ["t9"] }, markers: [{ lane: "log", at: 4, label: "committed: 4" }] },
                note: "It starts at 3 with dee. cy is still in the log, but the group's bookmark is already past it.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer both picks.", hint: "The committed offset is the next one to read. Everything before it counts as done." },
        explanation: "Same crash, same record, opposite damage. The order of the two steps decides which one you get.",
      },
      {
        kind: "question",
        title: "Count the repeats",
        body: "Press **Poll**, then crash Consumer A without committing. **Predict** which records its partner will read again, and press **Poll** once more. Then open the **Practice** tab and answer two questions of this kind.",
        widget: { type: "viz-lab", props: { sim: "kafka-partitions", allow: ["poll", "commit", "crash"], practice: ["reread"] } },
        question: { type: "widget", goal: { practiceCorrect: 2 }, prompt: "Get 2 practice questions right.", hint: "Look only at the partitions of the consumer that crashed, and count the records marked read." },
        explanation: "The number is always **read − committed**, added up over the partitions of the crashed consumer. Committing more often makes it smaller, but it never reaches zero for certain.",
      },
      {
        kind: "explain",
        title: "The automatic commit",
        body: P(
          "By default `enable.auto.commit` is on, and the client commits every 5 seconds. What that means depends on the client:",
          "- **Java**: the commit happens inside `poll` and covers what earlier polls returned. If you finish each portion before you poll again, you have at-least-once.\n- **Python** (`confluent-kafka` 2.x): a background thread commits, and a message counts as done as soon as `poll` has **handed it to you**. A crash in the middle of the work can lose it.",
          "In Python, tell the client yourself what is finished:",
          py(`
consumer = Consumer({
    "bootstrap.servers": "broker1:9092",
    "group.id": "thanks",
    # I say myself what is done:
    "enable.auto.offset.store": False,
})
...
send_text(msg.value())
# done: include it in the next commit
consumer.store_offsets(message=msg)
`),
          "**A second default to know:** if a group has no committed offset yet, `auto.offset.reset` decides where it starts. The default `latest` skips everything that is already there. Choose `earliest` if you need the history.",
        ),
      },
      {
        kind: "question",
        title: "Caught by the default",
        body: "A Python worker uses the default settings. `poll` hands it the donation at offset 12. While it waits for the text service, the background thread commits. Then the machine loses power. What happens to donation 12?",
        question: {
          type: "choice",
          options: ["It is handled twice, because the work was not finished", "It is handled once: the broker noticed the crash in time", "Its partition stays blocked until somebody confirms offset 12", "It is never handled: the next worker starts at offset 13"],
          answer: 3,
          feedback: {
            0: "That would need a committed offset of 12. Here 13 is already committed.",
            1: "The broker does notice the missing heartbeats, but all it knows about the work is the committed offset.",
            2: "Offsets in a consumer group are only a bookmark. Nothing is confirmed one by one.",
          },
          hint: "The committed offset is the next one to read. What did the client store when it handed over message 12?",
        },
        explanation: "The client had marked 12 as done when it handed it over, and committed 13. This is at-most-once by accident. With `enable.auto.offset.store` off and `store_offsets` after the work, the next worker would start at 12.",
      },
      {
        kind: "explain",
        title: "Exactly once: where it holds, where it stops",
        body: P(
          "Kafka also has **transactions**. A program that reads from topics and writes to topics can put its output records **and** its new committed offsets into one transaction. Either both count or neither does. After a crash the unfinished output is marked as aborted, and the work is done again.",
          "For this the producer needs a `transactional.id`, and readers of the output need `isolation.level=read_committed`. That is the default in `confluent-kafka`. The Java client starts with `read_uncommitted`, which also shows aborted records.",
          "| What your program does | Covered? |\n| --- | --- |\n| Reads topic A, writes results to topic B | Yes, with a transaction |\n| Kafka Streams in `exactly_once_v2` mode | Yes, the same thing done for you |\n| Writes to a database | No |\n| Sends a text, calls a payment service | No |",
          "So the promise is about **records and offsets inside Kafka**. Your code may still run twice; only its output in Kafka counts once.",
          "Outside Kafka you need the other system's help:\n\n- store the results **and** the offset in one database transaction, or\n- make the write idempotent, for example an upsert by a unique id.",
          "A text message can do neither. There, at least once or at most once is all you can choose.",
        ),
      },
      {
        kind: "question",
        title: "Inside or outside?",
        body: "Four programs read the donations topic. Which one can be made exactly-once with Kafka transactions **alone**?",
        question: {
          type: "choice",
          options: ["One that writes each donation to a PostgreSQL table", "One that writes a running total per donor to a topic", "One that sends a thank-you e-mail for each donation", "One that charges each donor's card through a web service"],
          answer: 1,
          feedback: {
            0: "PostgreSQL does not take part in Kafka's transaction. Keep the offset in the same database transaction instead.",
            2: "An e-mail cannot be taken back when a transaction is aborted.",
            3: "The card service does not know about the transaction. It needs an idempotency key of its own.",
          },
          hint: "Where do its input, its output and its bookmark live?",
        },
        explanation: "Input, output and bookmark are all in Kafka, so one transaction covers them. Everyone who reads the totals must use `read_committed`.",
      },
      {
        kind: "question",
        title: "Read, process, write",
        body: "Complete the core of a transactional worker. The output and the bookmark must be stored together.",
        question: {
          type: "blanks",
          language: "python",
          code: `producer.init_transactions()
while True:
  producer.___()
  for msg in portion(consumer):
    producer.produce("totals",
      total_for(msg))
  mine = consumer.assignment()
  producer.___(
    consumer.position(mine),
    consumer.consumer_group_metadata())
  producer.___()`,
          answers: [["begin_transaction"], ["send_offsets_to_transaction"], ["commit_transaction"]],
          options: ["begin_transaction", "send_offsets_to_transaction", "commit_transaction", "store_offsets", "flush"],
          hint: "Open it, add the bookmark to it, close it. `store_offsets` belongs to the consumer.",
        },
        explanation: "`send_offsets_to_transaction` is the point of it all: the **producer** commits the consumer's offsets, inside the transaction. So the consumer needs `enable.auto.commit` off. A real program also calls `abort_transaction` when something fails, and goes back to the last committed offset.",
      },
      {
        kind: "code",
        title: "Exactly once in your own store",
        body: P(
          "The charity keeps totals per donor in a database, together with the next offset for each partition. Write `apply(db, partition, offset, donor, amount)`. Imagine that its body is one database transaction.",
          "- `db[\"totals\"]` maps a donor to the sum so far.\n- `db[\"next\"]` maps a partition to the next offset to apply. A missing partition means 0.",
          "If this record was applied before, change nothing and return `False`. Otherwise add the amount, move the bookmark and return `True`. Offsets can have gaps, so the next one may be larger than you expect.",
          py(`
db = {"totals": {}, "next": {}}
apply(db, 0, 0, "ana", 20)   # True
apply(db, 0, 0, "ana", 20)   # False
db["totals"]                 # {"ana": 20}
`),
        ),
        language: "python",
        starter: `def apply(db, partition, offset, donor, amount):
    totals = db["totals"]
    totals[donor] = totals.get(donor, 0) + amount
    # what if this record comes a second time?
`,
        solution: `def apply(db, partition, offset, donor, amount):
    if offset < db["next"].get(partition, 0):
        return False
    totals = db["totals"]
    totals[donor] = totals.get(donor, 0) + amount
    db["next"][partition] = offset + 1
    return True
`,
        tests: [
          { id: "t1", description: "a repeated record counts once", assertionCode: `_db = {"totals": {}, "next": {}}\n_r = [apply(_db, 0, 0, "ana", 20), apply(_db, 0, 1, "bo", 5), apply(_db, 0, 0, "ana", 20), apply(_db, 0, 1, "bo", 5)]\nassert _db["totals"] == {"ana": 20, "bo": 5}, f"offsets 0 and 1 came twice, so the totals stay ana 20, bo 5, got {_db['totals']}"\nassert _r == [True, True, False, False], f"return True for new records and False for repeats, got {_r}"` },
          { id: "t2", description: "the bookmark is the next offset", assertionCode: `_db = {"totals": {}, "next": {}}\napply(_db, 0, 0, "ana", 20)\napply(_db, 0, 1, "bo", 5)\nassert _db["next"] == {0: 2}, f"after offsets 0 and 1 the next one is 2, got {_db['next']}"` },
          { id: "t3", description: "partitions have their own offsets", assertionCode: `_db = {"totals": {}, "next": {}}\napply(_db, 0, 0, "ana", 20)\n_r = apply(_db, 1, 0, "cy", 7)\nassert _r is True and _db["totals"].get("cy") == 7, f"offset 0 of partition 1 is a different record from offset 0 of partition 0, got {_db}"` },
          { id: "t4", description: "the same gift twice is two gifts", assertionCode: `_db = {"totals": {}, "next": {}}\n_r = [apply(_db, 0, 0, "ana", 20), apply(_db, 0, 1, "ana", 20)]\nassert _db["totals"] == {"ana": 40} and _r == [True, True], f"ana really gave 20 twice (two offsets), so 40 is right, got {_db['totals']}"` },
          { id: "t5", description: "gaps in the offsets are normal", assertionCode: `_db = {"totals": {}, "next": {}}\n_r = [apply(_db, 0, 0, "ana", 20), apply(_db, 0, 3, "bo", 5), apply(_db, 0, 2, "eli", 9)]\nassert _r == [True, True, False], f"offset 3 after 0 is new, and 2 after 3 is old, got {_r}"\nassert _db["next"] == {0: 4}, f"after offset 3 the next one is 4, got {_db['next']}"` },
        ],
        hints: ["Compare the offset with the bookmark of its own partition: `db[\"next\"].get(partition, 0)`.", "A smaller offset has been applied already. Do not test for equality, or a gap would stop you for ever."],
      },
      {
        kind: "recap",
        points: [
          "The **committed offset** is the next one to read. A new owner starts there.",
          "Work then commit: **at least once**. Commit then work: **at most once**.",
          "In `confluent-kafka` 2.x automatic commits can lose a message. Turn off `enable.auto.offset.store` and call `store_offsets` after the work.",
          "Kafka transactions give **exactly once from topic to topic**, for readers with `read_committed`.",
          "They stop at Kafka's border. In a database, store results and offset together, or use idempotent writes.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 6. Replication ───────────────────────────────
  {
    id: "fnd-de-kafka-6-replication",
    title: "Replication, leaders and in-sync replicas",
    summary: "How a partition survives a broken broker, and what acks=all with min.insync.replicas does and does not promise.",
    level: "Advanced",
    minutes: 15,
    xp: 90,
    steps: [
      {
        kind: "explain",
        title: "Three copies of the ledger",
        body: P(
          "A toll bridge records every car. The records are money, so one computer is not enough. The operator keeps the same ledger on three. One clerk writes, and two others copy, line by line.",
          "Kafka does this for each partition. Every copy is a **replica**, each on a different broker. One replica is the **leader** and takes all writes. The others are **followers**: they keep fetching new records from the leader. The number of copies is the **replication factor**, usually 3 in production.",
          "Followers can fall behind. Those that keep up form the **in-sync replicas**, or **ISR**. The leader is always in it. A follower that has not caught up for 30 seconds (`replica.lag.time.max.ms`) is dropped from the ISR, and it may return once it has caught up.",
          "A record is **committed** when every replica in the ISR has it. Consumers only see committed records. The offset where the committed part ends is the **high watermark**.",
        ),
      },
      {
        kind: "question",
        title: "What can be read, who can lead",
        body: "One partition on three brokers. Step through a slow follower and a crash, and tap what each question asks for.",
        widget: {
          type: "iv-trace",
          props: {
            title: "Toll records on three brokers",
            frames: [
              {
                lanes: {
                  numbered: true,
                  lanes: [
                    { id: "b1", label: "Broker 1", sub: "leader", items: toll("x", 4) },
                    { id: "b2", label: "Broker 2", sub: "in sync", items: toll("y", 4) },
                    { id: "b3", label: "Broker 3", sub: "in sync", items: toll("z", 2) },
                  ],
                },
                note: "Broker 3 is a little behind, but it still counts as in sync.",
                pick: { prompt: "**On Broker 1**, tap the first record that consumers can **not** read yet.", answer: "x2" },
              },
              {
                lanes: { markers: [{ lane: "b1", at: 2, label: "high watermark" }], done: ["x2", "x3", "y2", "y3"] },
                note: "t2 is missing on Broker 3, so it is not committed. Two copies out of three are not enough while all three are in the ISR.",
              },
              {
                lanes: {
                  lanes: [
                    { id: "b1", label: "Broker 1", sub: "leader", items: toll("x", 4) },
                    { id: "b2", label: "Broker 2", sub: "in sync", items: toll("y", 4) },
                    { id: "b3", label: "Broker 3", sub: "out of ISR", items: toll("z", 2) },
                  ],
                  markers: [{ lane: "b1", at: 4, label: "high watermark" }],
                },
                note: "Broker 3 stays stuck for 30 seconds and leaves the ISR. The other two have everything, so the high watermark moves to 4.",
                pick: { prompt: "Now Broker 1 crashes. Which **broker** may take over as leader? Tap its row.", answer: "b2" },
              },
              {
                lanes: {
                  lanes: [
                    { id: "b1", label: "Broker 1", sub: "down", items: toll("x", 4) },
                    { id: "b2", label: "Broker 2", sub: "leader", items: toll("y", 4) },
                    { id: "b3", label: "Broker 3", sub: "out of ISR", items: toll("z", 2) },
                  ],
                  markers: [{ lane: "b2", at: 4, label: "high watermark" }],
                  done: ["x0", "x1", "x2", "x3"],
                  active: ["b2"],
                },
                note: "Broker 2 was in sync, so it has every committed record. Nothing is lost. With Broker 3 as leader, t2 and t3 would be gone.",
              },
              {
                lanes: {
                  lanes: [
                    { id: "b1", label: "Broker 1", sub: "down", items: toll("x", 4) },
                    { id: "b2", label: "Broker 2", sub: "leader", items: toll("y", 4) },
                    { id: "b3", label: "Broker 3", sub: "in sync", items: toll("z", 4, "y", 2) },
                  ],
                  markers: [{ lane: "b2", at: 4, label: "high watermark" }],
                  done: ["x0", "x1", "x2", "x3"],
                  roles: { swap: ["z2", "z3"] },
                },
                note: "Broker 3 fetches what it missed from the new leader and is back in the ISR.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer both picks.", hint: "Committed means: on every replica that is in the ISR. And only a member of the ISR may lead." },
        explanation: "The two rules fit together. Because a record only counts as committed when the whole ISR has it, any member of the ISR can lead without losing a committed record.",
      },
      {
        kind: "explain",
        title: "Reading the small print of acks=all",
        body: P(
          "Two settings work as a pair. With `acks=all` the producer waits for **every replica that is in the ISR right now**. The topic's `min.insync.replicas` says how small the ISR may get before such writes are refused, with the error *NotEnoughReplicas*.",
          "**What you get** when the answer comes: the record is in the log of every replica in the ISR, and that is at least `min.insync.replicas` brokers. So it survives the loss of any one of these brokers, as long as another one that has it is still in sync and can lead.",
          "**What you do not get:**",
          "- **Not \"all three have it\".** The ISR may have shrunk. With the default `min.insync.replicas=1` it can be the leader alone, and `acks=all` then means one copy.\n- **Not \"two are enough\".** A minimum of 2 does not mean the producer goes on after two copies. If three are in sync, it waits for three.\n- **Not \"it is on disk\".** The brokers answer when the record is in their log, which may still be in memory. If all of them lose power at the same moment, it can be gone. That is why the copies belong in different racks or data centres.\n- **Not \"safe whatever happens next\".** Say the ISR later shrinks to one broker, and that one loses power before the record is on its disk. When it comes back it may lead again, and the others cut their logs to match. Then the record is gone everywhere. Newer clusters guard better against this (see *eligible leader replicas* below).\n- **No answer is not a no.** After a timeout the record may or may not be stored.",
          "With `acks=1` the minimum does not refuse anything. But while the ISR is too small, consumers do not see the new records.",
        ),
      },
      {
        kind: "question",
        title: "How many copies?",
        body: "A topic has 3 replicas and `min.insync.replicas=2`. All three replicas are in sync. A producer sends a record with `acks=all`. On how many brokers is the record when the producer gets its answer?",
        question: { type: "number", answer: 3, unit: "brokers", hint: "Is `min.insync.replicas` the number to wait for, or the smallest ISR that is allowed?" },
        explanation: "`acks=all` waits for the whole ISR, and that is **3** at the moment. The 2 only matters when replicas drop out: with two in sync the writes continue, with one they are refused.",
      },
      {
        kind: "question",
        title: "Make Kafka lose a record",
        body: "In this lab the followers copy only when you tell them to. The top row shows what the producer was **told**. **Predict** how you can get a record that was confirmed and is lost all the same. Then do it with one message and one crash.",
        widget: {
          type: "viz-lab",
          props: { sim: "kafka-replication", input: "2", allow: ["produce", "crash", "fetch"], task: "One message, one crash: confirmed, and gone." },
        },
        question: {
          type: "widget",
          goal: { stateEquals: { leader: 2, isr: [2, 3], hw: 2, logs: ["m0 m1 m2", "m0 m1", "m0 m1"], up: [false, true, true], sent: ["acked", "acked", "lost"] } },
          prompt: "End with m2 confirmed and lost.",
          hint: "Set acks to 1, press Produce, then crash Broker 1. If you did something else first, press Reset.",
        },
        explanation: "With `acks=1` Broker 1 said \"stored\" while it had the only copy. Press Reset and try it with `acks=all`: the producer still has no answer when the leader dies, so it sends the message again to Broker 2.",
      },
      {
        kind: "question",
        title: "Room for a failure",
        body: "Three replicas, `min.insync.replicas=2`, and producers use `acks=all`. At most how many of the three brokers can be down while writes still succeed?",
        question: { type: "number", answer: 1, unit: "broker", hint: "At least two replicas must be in sync." },
        explanation: "**1.** That is why 3 and 2 are the usual pair: you can restart one broker at a time without stopping anyone. With a minimum of 3, a single restart stops all such writes. The broker defaults are 1 replica and a minimum of 1, so set both yourself.",
      },
      {
        kind: "question",
        title: "The night it went wrong",
        body: "A topic has 3 replicas and the default `min.insync.replicas`. Brokers 2 and 3 are down. A producer writes with `acks=all`. An hour later the disk of Broker 1 breaks for good. What is true?",
        question: {
          type: "choice",
          options: ["The write was confirmed, and now it is lost", "The write was refused, so the producer knew", "The write is safe: acks=all means three copies", "Brokers 2 and 3 copy it when they return"],
          answer: 0,
          feedback: {
            1: "That needs `min.insync.replicas=2`. With the default of 1, a leader on its own is enough.",
            2: "All means all that are in sync. Here that was one broker.",
            3: "They can only copy from the leader, and its disk is gone.",
          },
          hint: "Who was in the ISR when the producer got its answer?",
        },
        explanation: "The ISR had one member, so \"all\" was one copy. With `min.insync.replicas=2` the write would have been refused. The producer would have kept trying and then reported an error, which is unpleasant but honest.",
      },
      {
        kind: "explain",
        title: "When no in-sync replica is left",
        body: P(
          "If the last in-sync broker crashes, Kafka has two bad options.",
          "- **Wait** until that broker is back. The partition is offline, and nothing is lost as long as that broker's log is intact. This is the default.\n- Let a broker lead that is **behind**. The partition works again at once, but every record it lacks is gone, confirmed or not. This is an **unclean leader election**. It has to be allowed with `unclean.leader.election.enable`.",
          "For toll money you wait. For a stream of mouse movements you might not.",
          "Newer clusters are a little better off. Since Kafka 4.1 new clusters also keep track of **eligible leader replicas**: brokers that are out of the ISR but are known to have every committed record. They may lead too when nobody is left in the ISR, so a clean election is possible more often. It only helps with a minimum of 2 or more. A broker that lost power is taken off this list, because its log may have lost its end.",
          "**A sensible start for data you care about:** replication factor 3, `min.insync.replicas=2`, `acks=all`, idempotence on, unclean election off, and replicas in different racks or zones.",
        ),
      },
      {
        kind: "code",
        title: "Answer the producer",
        body: P(
          "You are the leader. A record has just been written at `offset` in your log. Write `answer(offset, acks, ends, isr, minimum)`:",
          "- `ends` maps each broker to its **log end**: the offset its next record will get. A broker with log end 5 has offsets 0 to 4.\n- `isr` lists the brokers that are in sync now, with the leader.\n- `acks` is `\"1\"` or `\"all\"`.",
          "Return `\"stored\"`, `\"waiting\"` or `\"refused\"`. With `acks=\"all\"` and an ISR smaller than `minimum`, refuse.",
          py(`
ends = {1: 5, 2: 5, 3: 4}
answer(4, "all", ends, [1, 2, 3], 2)
# "waiting": Broker 3 lacks offset 4
answer(4, "all", ends, [1, 2], 2)
# "stored"
`),
        ),
        language: "python",
        starter: `def answer(offset, acks, ends, isr, minimum):
    # refused? stored? or still waiting?
    pass
`,
        solution: `def answer(offset, acks, ends, isr, minimum):
    if acks == "1":
        return "stored"
    if len(isr) < minimum:
        return "refused"
    if all(ends[b] > offset for b in isr):
        return "stored"
    return "waiting"
`,
        tests: [
          { id: "t1", description: "wait for the whole ISR, not for the minimum", assertionCode: `_r = answer(4, "all", {1: 5, 2: 5, 3: 4}, [1, 2, 3], 2)\nassert _r == "waiting", f"two brokers have offset 4 and the minimum is 2, but Broker 3 is in sync and lacks it: waiting, got {_r!r}"\n_r = answer(4, "all", {1: 5, 2: 5, 3: 5}, [1, 2, 3], 2)\nassert _r == "stored", f"now all three in-sync brokers have it, got {_r!r}"` },
          { id: "t2", description: "brokers outside the ISR do not count", assertionCode: `_r = answer(4, "all", {1: 5, 2: 5, 3: 0}, [1, 2], 2)\nassert _r == "stored", f"Broker 3 is out of the ISR, so nobody waits for it, got {_r!r}"` },
          { id: "t3", description: "too few in sync", assertionCode: `_r = answer(4, "all", {1: 5, 2: 5, 3: 5}, [1], 2)\nassert _r == "refused", f"one in-sync replica is fewer than 2, got {_r!r}"\n_r = answer(4, "all", {1: 5, 2: 0, 3: 0}, [1], 1)\nassert _r == "stored", f"with a minimum of 1 the leader alone is enough, got {_r!r}"` },
          { id: "t4", description: "acks=1 asks only the leader", assertionCode: `_r = answer(4, "1", {1: 5, 2: 0, 3: 0}, [1], 2)\nassert _r == "stored", f"with acks=1 the leader answers at once and the minimum is not checked, got {_r!r}"` },
          { id: "t5", description: "log end 4 means offset 4 is missing", assertionCode: `_r = answer(4, "all", {1: 5, 2: 4}, [1, 2], 1)\nassert _r == "waiting", f"log end 4 means offsets 0 to 3 are there, so Broker 2 lacks offset 4, got {_r!r}"` },
        ],
        hints: ["Deal with acks=1 first: it never waits and is never refused here.", "A broker has the record when `ends[b] > offset`. Ask that of every broker in `isr`, and of nobody else."],
      },
      {
        kind: "recap",
        points: [
          "Each partition has one **leader** and some followers. The replicas that keep up are the **ISR**.",
          "Consumers read only below the **high watermark**: what the whole ISR has.",
          "`acks=all` waits for every replica in the ISR. `min.insync.replicas` is the smallest ISR that still accepts such writes.",
          "With the default minimum of 1, `acks=all` can mean a single copy. Use 3 replicas and a minimum of 2.",
          "By default only a replica with every committed record may lead. An **unclean** election trades data for uptime.",
          "An acknowledgement says the copies have it, not that it is on disk or that anyone has processed it.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 7. Retention and compaction ───────────────────────────────
  {
    id: "fnd-de-kafka-7-retention",
    title: "Retention and compaction",
    summary: "How old records leave: whole files by age or size, or everything but the latest value per key.",
    level: "Advanced",
    minutes: 13,
    xp: 80,
    steps: [
      {
        kind: "explain",
        title: "Shelves, not pages",
        body: P(
          "A scooter company writes every ride and every battery reading to Kafka. The disks would fill up, so old data has to go. Kafka does not pull out single pages. It clears whole shelves.",
          "Each partition is stored as a row of files called **segments**. New records go to the last one, the **active segment**. When it is big enough (1 GiB by default) or old enough, Kafka closes it and starts another.",
          "With `cleanup.policy=delete`, the default, a closed segment is deleted when\n\n- its **newest** record is older than `retention.ms` (7 days by default), or\n- the partition is larger than `retention.bytes` (no limit by default).",
          "So a record can live longer than the retention time, but its segment never goes too early. Whether anyone has read it plays no role.",
        ),
      },
      {
        kind: "question",
        title: "Which shelf goes?",
        body: "Three segments of the `rides` topic. Each block shows the day on which the record was written. The retention time is 7 days, and today is **day 12**.",
        widget: {
          type: "iv-trace",
          props: {
            title: "Deleting by age",
            frames: [
              {
                lanes: {
                  numbered: true,
                  lanes: [
                    { id: "g0", label: "Segment 1", items: [day(0, 1), day(1, 2), day(2, 3)] },
                    { id: "g1", label: "Segment 2", items: [day(3, 4), day(4, 5), day(5, 6)] },
                    { id: "g2", label: "Segment 3", sub: "active", items: [day(6, 9), day(7, 11)] },
                  ],
                },
                note: "Records older than 7 days are those written before day 5.",
                pick: { prompt: "Which **segment** may be deleted today? Tap its row.", answer: "g0" },
              },
              {
                lanes: {
                  lanes: [
                    { id: "g1", label: "Segment 2", items: [day(3, 4), day(4, 5), day(5, 6)] },
                    { id: "g2", label: "Segment 3", sub: "active", items: [day(6, 9), day(7, 11)] },
                  ],
                },
                note: "The newest record of Segment 1 was from day 3, which is 9 days ago. The log now starts at offset 3.",
                pick: { prompt: "One record is older than 7 days and still here. Tap it.", answer: "r3" },
              },
              {
                lanes: { roles: { compare: ["r3"], pivot: ["r5"] } },
                note: "Day 4 is 8 days ago, but its segment also holds day 6. The segment goes when day 6 is more than 7 days old.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer both picks.", hint: "Look at the newest record of each segment, not at the oldest." },
        explanation: "Dropping a whole file is one cheap operation, however many records it holds. The price is that the limit is not exact: \"at least 7 days\", not \"exactly 7 days\".",
      },
      {
        kind: "question",
        title: "Plan the disks",
        body: "The `rides` topic has 6 partitions, 3 replicas and `retention.bytes` set to 20 GB. About how many GB can it fill in the whole cluster?",
        question: { type: "number", answer: 360, unit: "GB", hint: "The limit counts for one partition, and every replica is a full copy." },
        explanation: "The limit is per partition, so 6 × 20 = 120 GB for one copy, and 3 copies make **360** GB. Leave some room on top: a segment is only removed when the rest is still at least as big as the limit.",
      },
      {
        kind: "explain",
        title: "Keep the latest value",
        body: P(
          "For battery levels the past is not important. What matters is the **latest** reading of each scooter, even if it is a month old. Deleting by age would throw it away.",
          "With `cleanup.policy=compact` Kafka works by **key**. In the background it rewrites closed segments and drops each record that has a newer one with the same key. This is **compaction**. What remains is at least the latest value for every key.",
          "To remove a key, write a record with that key and an empty (null) value: a **tombstone**. It removes the older values, and after `delete.retention.ms` (24 hours by default) a later cleaning may remove the tombstone too.",
          "This turns a topic into a table that a new program can load from the start. Kafka uses it itself: committed offsets live in a compacted topic called `__consumer_offsets`.",
          "**Pitfalls**\n\n- Old values stay until a cleaning runs, and the active segment is never cleaned. Readers must be ready to see several values for one key, and let the last one win.\n- Offsets do not change, so there are gaps.\n- It needs a key on every record.",
        ),
      },
      {
        kind: "question",
        title: "A cleaning, step by step",
        body: "Battery levels of scooters s7, s9 and s4. Scooter s9 was scrapped, so it got a tombstone (`null`).",
        widget: {
          type: "iv-trace",
          props: {
            title: "Compacting the battery topic",
            frames: [
              {
                lanes: {
                  numbered: true,
                  lanes: [
                    { id: "closed", label: "Closed segment", items: [battery(0, "s7", "80%"), battery(1, "s9", "55%"), battery(2, "s7", "64%"), battery(3, "s4", "90%"), battery(4, "s9", "null"), battery(5, "s7", "41%")] },
                    { id: "active", label: "Active segment", items: [battery(6, "s4", "72%")] },
                  ],
                },
                note: "The cleaner looks for the latest record of each key in the closed segment.",
                pick: { prompt: "Three records belong to **s7**. Which one stays? Tap it.", answer: "b5" },
              },
              {
                lanes: { roles: { removed: ["b0", "b1", "b2"], sorted: ["b3", "b4", "b5"] } },
                note: "80% and 64% are out of date, and so is s9's 55%. `s4 90%` stays for now: its newer value is in the active segment, which the cleaner does not look at.",
              },
              {
                lanes: { items: { closed: [battery(3, "s4", "90%"), battery(4, "s9", "null"), battery(5, "s7", "41%")] } },
                note: "Offsets 0, 1 and 2 are gone, and the others keep their numbers. Until the tombstone leaves, every reader can learn that s9 is gone.",
                pick: { prompt: "Two days later the closed segment is cleaned again. Which record can leave although no newer one replaced it? Tap it.", answer: "b4" },
              },
              {
                lanes: { items: { closed: [battery(3, "s4", "90%"), battery(5, "s7", "41%")] } },
                note: "The tombstone has done its job. A program that loads the topic now sees s4 and s7, and reads 72% for s4 last.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Answer both picks.", hint: "The largest offset of a key wins. A tombstone only has to stay for `delete.retention.ms`." },
        explanation: "Compaction never changes the order and never renumbers. It only leaves things out. A reader that was switched off for longer than 24 hours can miss a tombstone, and would then keep s9 for ever.",
      },
      {
        kind: "question",
        title: "Asking for a gap",
        body: "After a cleaning the partition holds offsets 3, 5 and 6. A consumer's committed offset is 4. What does its next poll return first?",
        question: {
          type: "choice",
          options: ["An error: offset 4 does not exist", "Offset 3, the last one before the gap", "Offset 5, the next one that exists", "Nothing, until a new record gets offset 4"],
          answer: 2,
          feedback: {
            0: "That happens only when the offset lies outside the log, for example after old segments were deleted.",
            1: "A consumer never goes back on its own.",
            3: "Offsets are never given out twice. The next new record gets 7.",
          },
          hint: "A committed offset means: start here, or at the first record after it.",
        },
        explanation: "An offset in a gap is still a valid position, and reading goes on at **5**. That is also why you should not compute \"how many records\" from offsets on a compacted topic.",
      },
      {
        kind: "question",
        title: "Which topic gets compacted?",
        body: "You may switch one of these topics to `compact`. For which one is that right?",
        question: {
          type: "choice",
          options: ["Every tap on the app's buttons, without a key", "The current position of each scooter, keyed by scooter", "All payments, keyed by customer, for the auditors", "Error messages of the servers, keyed by hour"],
          answer: 1,
          feedback: {
            0: "Without a key there is no \"latest per key\".",
            2: "Only the last payment of each customer would be left. The auditors want them all.",
            3: "You would keep one error message per hour. Errors are events, so delete them by age.",
          },
          hint: "In which topic does a newer record make the older one worthless?",
        },
        explanation: "Compaction suits **state** (\"what is true now\"): positions, prices, settings, a copy of a table. For **events** (\"what happened\") use deletion by time or size. `compact,delete` does both: the latest per key, and nothing older than the limit.",
      },
      {
        kind: "question",
        title: "Change the topic",
        body: "Complete the command that turns on compaction for the topic `scooters`.",
        question: {
          type: "blanks",
          language: "shell",
          code: `bin/kafka-configs.sh \\
  --bootstrap-server broker1:9092 \\
  --alter --entity-type ___ \\
  --entity-name ___ \\
  --add-config ___=___`,
          answers: [["topics"], ["scooters"], ["cleanup.policy"], ["compact"]],
          options: ["topics", "brokers", "scooters", "cleanup.policy", "retention.ms", "compact", "delete"],
          hint: "First what kind of thing you change, then its name, then setting=value.",
        },
        explanation: "The setting belongs to the topic and overrides the broker's default. It takes effect without a restart, and the cleaning runs later in the background.",
      },
      {
        kind: "code",
        title: "Write the cleaner",
        body: P(
          "Write `compact(log, active_from)`. `log` is a list of `(offset, key, value)` in order. Records with an offset of `active_from` or more are in the active segment. Leave them alone, and **do not look at them** when you decide what is out of date. From the older records keep only the last one of each key. Keep offsets and order. In this first cleaning, tombstones (value `None`) stay.",
          py(`
log = [(0, "s7", 80), (1, "s4", 90),
       (2, "s7", 41), (3, "s4", 72)]
compact(log, active_from=3)
# [(1, "s4", 90), (2, "s7", 41),
#  (3, "s4", 72)]
`),
        ),
        language: "python",
        starter: `def compact(log, active_from):
    # 1. find the last offset of each key in the closed part
    # 2. keep the records at those offsets, and the whole active part
    return log
`,
        solution: `def compact(log, active_from):
    last = {}
    for offset, key, value in log:
        if offset < active_from:
            last[key] = offset
    return [r for r in log if r[0] >= active_from or last[r[1]] == r[0]]
`,
        tests: [
          { id: "t1", description: "the latest per key stays", assertionCode: `_r = compact([(0, "s7", 80), (1, "s9", 55), (2, "s7", 64), (3, "s9", 50)], 4)\nassert _r == [(2, "s7", 64), (3, "s9", 50)], f"only the last record of s7 and of s9 should stay, got {_r}"` },
          { id: "t2", description: "the active segment is left alone", assertionCode: `_r = compact([(0, "s7", 80), (1, "s7", 41), (2, "s7", 40), (3, "s7", 39)], 2)\nassert _r == [(1, "s7", 41), (2, "s7", 40), (3, "s7", 39)], f"offsets 2 and 3 are active and both stay, and 1 is the last closed one, got {_r}"` },
          { id: "t3", description: "a newer value in the active part does not count", assertionCode: `_r = compact([(0, "s7", 80), (1, "s4", 90), (2, "s7", 41), (3, "s4", 72)], 3)\nassert _r == [(1, "s4", 90), (2, "s7", 41), (3, "s4", 72)], f"s4 at offset 1 stays, because its newer value is in the active segment, got {_r}"` },
          { id: "t4", description: "offset order, and tombstones", assertionCode: `_r = compact([(5, "a", 1), (8, "b", 1), (9, "a", None), (12, "b", 3)], 12)\nassert _r == [(8, "b", 1), (9, "a", None), (12, "b", 3)], f"offsets can have gaps: 5, 8 and 9 are closed and 12 is active. Keep the order, the old offsets and a's tombstone, got {_r}"` },
        ],
        hints: ["Go through the closed records once and remember, for each key, the offset you saw last. Later ones overwrite earlier ones.", "Then go through the log again. Keep a record if it is active, or if its offset is the one you remembered for its key."],
      },
      {
        kind: "recap",
        points: [
          "A partition is a row of **segments**. Deletion removes whole closed segments.",
          "`retention.ms` (7 days by default) looks at the newest record in a segment. `retention.bytes` is per partition and per replica.",
          "`cleanup.policy=compact` keeps at least the latest value per key. Offsets stay, with gaps.",
          "A **tombstone** (null value) deletes a key. It stays for at least 24 hours by default, so that readers can see it.",
          "Compact **state**, delete **events** by age.",
        ],
      },
    ],
  },

  // ─────────────────────────────── 8. Kafka in the pipeline ───────────────────────────────
  {
    id: "fnd-de-kafka-8-pipeline",
    title: "Kafka in the pipeline: lag, connectors, schemas",
    summary: "Getting data in and out without writing a program, noticing trouble early, and changing the format safely.",
    level: "Advanced",
    minutes: 14,
    xp: 90,
    steps: [
      {
        kind: "explain",
        title: "The pipe between two systems",
        body: P(
          "A city library keeps its loans in a PostgreSQL database. The analysts want them in the data warehouse within minutes, and the search team wants them too. If each team queried the database all day, it would suffer. So the changes go into a Kafka topic once, and everyone reads that.",
          "You rarely write the programs at the two ends yourself. **Kafka Connect** is a service that runs ready-made ones, called **connectors**. You only configure them:",
          "- A **source connector** brings data in. Debezium, for example, reads a database's change log and writes each insert, update and delete to a topic.\n- A **sink connector** takes data out: to a warehouse, to files, to a search index.",
          "A connector splits its work into **tasks** (`tasks.max`, 1 by default). The tasks of a sink share the partitions like a consumer group, so more tasks than partitions bring nothing.",
          "Sinks usually deliver at least once. Some reach exactly once by working together with the target system, so read the documentation of the connector you use.",
        ),
      },
      {
        kind: "question",
        title: "Read the lag report",
        body: "The command `kafka-consumer-groups.sh --describe` shows how far a group has come. This is the group that loads the warehouse. **Lag** is log end minus committed offset.",
        widget: {
          type: "iv-trace",
          props: {
            title: "Group warehouse, topic loans",
            frames: [
              {
                tables: { tables: [{ id: "g", title: "10:00", columns: ["part", "committed", "log end", "owner"], rows: [{ id: "p0", cells: [0, 12400, 12410, "w1"] }, { id: "p1", cells: [1, 5100, 9700, "w2"] }, { id: "p2", cells: [2, 7990, 8020, "w3"] }] }] },
                note: "Three partitions, three workers. The analysts complain that some loans are missing.",
                pick: { prompt: "Which partition is furthest behind? Tap its row.", answer: "p1" },
              },
              {
                tables: { tables: [{ id: "g", title: "10:00", columns: ["part", "committed", "log end", "lag"], rows: [{ id: "p0", cells: [0, 12400, 12410, 10] }, { id: "p1", cells: [1, 5100, 9700, 4600] }, { id: "p2", cells: [2, 7990, 8020, 30] }] }], cells: [{ row: "p1", col: "lag", role: "removed" }] },
                note: "The lag is 10, 4,600 and 30. The largest log end says nothing: Partition 0 simply has had the most records.",
              },
              {
                tables: {
                  tables: [
                    { id: "g", title: "10:00", columns: ["part", "committed", "log end", "lag"], rows: [{ id: "p0", cells: [0, 12400, 12410, 10] }, { id: "p1", cells: [1, 5100, 9700, 4600] }, { id: "p2", cells: [2, 7990, 8020, 30] }] },
                    { id: "h", title: "10:05", columns: ["part", "committed", "log end", "lag"], rows: [{ id: "q0", cells: [0, 12466, 12470, 4] }, { id: "q1", cells: [1, 5100, 9900, 4800] }, { id: "q2", cells: [2, 8095, 8100, 5] }] },
                  ],
                  cells: [{ row: "p1", col: "committed", role: "compare" }, { row: "q1", col: "committed", role: "compare" }],
                },
                note: "Five minutes later the others have moved on. Partition 1 is still at 5100. It is not slow, it is **stuck**.",
              },
            ],
          },
        },
        question: { type: "widget", goal: { picked: true }, prompt: "Find the partition with the largest lag, then step to the end.", hint: "Subtract the committed offset from the log end in each row." },
        explanation: "One number is not enough. Watch lag **over time**: steady is fine, slowly rising means too little capacity, and a committed offset that does not move means that something fails again and again.",
      },
      {
        kind: "question",
        title: "What do you do about it?",
        body: "Worker w2 is alive and keeps polling, but Partition 1 stays at offset 5100. Its log repeats the same error every few seconds. What helps?",
        question: {
          type: "choice",
          options: ["Start a fourth worker for the group", "Look at the record at offset 5100", "Add more partitions to the topic", "Shorten the retention time of the topic"],
          answer: 1,
          feedback: {
            0: "Three partitions keep three workers busy. A fourth would be idle, and even as a replacement it would meet the same record.",
            2: "Stored records stay where they are, and the old partition would still be stuck.",
            3: "Then the waiting loans would be deleted before anyone has read them.",
          },
          hint: "What do all the failed attempts have in common?",
        },
        explanation: "A record that always fails is called a **poison message**. It blocks its partition, because the bookmark cannot pass it. Fix the code, or put such records aside in a **dead letter** topic and go on.",
      },
      {
        kind: "question",
        title: "Will it catch up?",
        body: "After the repair a backlog of 120,000 records is waiting. 500 new records arrive per second, and the worker handles 800 per second. How many seconds until the lag is gone?",
        question: { type: "number", answer: 400, unit: "seconds", hint: "New records keep arriving while it works. By how much does the backlog shrink each second?" },
        explanation: "The backlog shrinks by 800 − 500 = 300 per second, and 120,000 ÷ 300 = **400** seconds. If the worker could only do 500, it would never catch up. And keep an eye on the retention time: lag that gets older than that is deleted unread.",
      },
      {
        kind: "explain",
        title: "Agree on the format",
        body: P(
          "To Kafka a value is only bytes. It does not notice when a producer renames `due` to `due_date`. The consumers do, at three in the morning.",
          "The usual cure is a **schema registry**: a separate service, not part of Apache Kafka itself. Producers register the **schema** (field names and types), and each message carries only a short schema id. Before a new version is accepted, the registry compares it with the previous one:",
          "| Mode | Promise | Upgrade first |\n| --- | --- | --- |\n| `BACKWARD` | new readers can read old data | consumers |\n| `FORWARD` | old readers can read new data | producers |\n| `FULL` | both | either |",
          "`BACKWARD` is the default in the Confluent Schema Registry. It suits Kafka, because a consumer that starts again from offset 0 meets old records. If those can be several versions old, use `BACKWARD_TRANSITIVE`: it compares the new version with **all** earlier ones, not only the last.",
          "Under `BACKWARD` you may remove a field or add one **with a default**. The reader fills in the default when an old record lacks the field.",
        ),
      },
      {
        kind: "question",
        title: "Which change is refused?",
        body: "The registry checks Avro schemas in `BACKWARD` mode. Which new version of the loan record does it refuse?",
        question: {
          type: "choice",
          options: ["It adds `note` with an empty text as default", "It removes the field `shelf`", "It only changes the description of a field", "It adds `branch` as a field without a default"],
          answer: 3,
          feedback: {
            0: "Old records have no `note`, and the reader uses the default.",
            1: "New readers ignore `shelf` when they find it in an old record.",
            2: "Descriptions do not matter for reading.",
          },
          hint: "Imagine a new reader that meets a record from last year.",
        },
        explanation: "An old record has no `branch`, and there is no default to fill in, so a new reader could not read last year's loans. Give the field a default, or start a new topic.",
      },
      {
        kind: "question",
        title: "Configure a sink",
        body: "This connector loads the topic `loans` into the warehouse. Records that cannot be read must not stop it: they go to the topic `dlq`. Complete it. (The class name is made up.)",
        question: {
          type: "blanks",
          language: "text",
          code: `name=loans-to-warehouse
connector.class=example.LoansSink
___=loans
___=3
errors.tolerance=___
errors.___.topic.name=dlq`,
          answers: [["topics"], ["tasks.max"], ["all"], ["deadletterqueue"]],
          options: ["topics", "group.id", "tasks.max", "all", "none", "deadletterqueue", "retries"],
          hint: "`none` is the default: the first bad record stops the task. The number is how many tasks may share the partitions.",
        },
        explanation: "With `errors.tolerance=all` the connector skips records it cannot convert, and the dead letter topic keeps them for you. Without that topic they would vanish quietly. Set an alarm on it: a dead letter topic that nobody reads is only a slower way to lose data.",
      },
      {
        kind: "code",
        title: "Your own lag report",
        body: P(
          "Every few minutes a job stores the offsets in two tables:",
          txt(`
ends
 part | first_offset | end_offset
------+--------------+-----------
 0    | 0            | 12410
 1    | 0            | 9700
 2    | 300          | 8020
 3    | 50           | 90

commits
 grp       | part | next_offset
-----------+------+------------
 warehouse | 0    | 12400
 warehouse | 1    | 5100
 warehouse | 2    | 7990
 search    | 0    | 12410
 search    | 3    | 90
`),
          "For the group `warehouse`, return `part` and `lag` for **every** partition. Partition 3 is new, and the group has not committed anything there. It will start at the first offset that still exists, so its lag is `end_offset - first_offset`. Put the largest lag first, and equal lags in order of `part`.",
        ),
        language: "sql",
        setup: `CREATE TABLE ends (part INTEGER PRIMARY KEY, first_offset INTEGER, end_offset INTEGER);
INSERT INTO ends VALUES (0, 0, 12410), (1, 0, 9700), (2, 300, 8020), (3, 50, 90);
CREATE TABLE commits (grp TEXT, part INTEGER, next_offset INTEGER);
INSERT INTO commits VALUES ('warehouse', 0, 12400), ('warehouse', 1, 5100), ('warehouse', 2, 7990), ('search', 0, 12410), ('search', 3, 90);`,
        starter: `SELECT e.part, e.end_offset AS lag
FROM ends e
JOIN commits c ON c.part = e.part;
`,
        solution: `SELECT e.part,
  e.end_offset - COALESCE(c.next_offset, e.first_offset) AS lag
FROM ends e
LEFT JOIN commits c ON c.part = e.part AND c.grp = 'warehouse'
ORDER BY lag DESC, e.part;
`,
        tests: [
          { id: "t1", description: "one row for each partition", assertionCode: `assertEqual(rows.map((r) => r.part).sort(), [0, 1, 2, 3], "Expected each partition exactly once. A partition without a commit must stay (LEFT JOIN, with the group in the ON clause), and the search group must not add rows");` },
          { id: "t2", description: "lag of the partitions with a commit", assertionCode: `const lag = (p) => rows.filter((r) => r.part === p).map((r) => r.lag);\nassertEqual([lag(0), lag(1), lag(2)], [[10], [4600], [30]], "Lag is end_offset minus next_offset of the warehouse group: 10, 4600 and 30");` },
          { id: "t3", description: "a partition nobody has committed", assertionCode: `assertEqual(rows.filter((r) => r.part === 3).map((r) => r.lag), [40], "Partition 3 starts at its first offset: 90 - 50 = 40");` },
          { id: "t4", description: "largest lag first", assertionCode: `assertEqual(rows.map((r) => r.part), [1, 3, 2, 0], "Sort by lag, largest first");` + ORDERED },
        ],
        hints: ["Start from `ends` and LEFT JOIN the commits. `c.grp = 'warehouse'` belongs in the ON clause: in WHERE it would remove partition 3 again.", "`COALESCE(c.next_offset, e.first_offset)` takes the first of the two that is not NULL."],
      },
      {
        kind: "recap",
        points: [
          "**Kafka Connect** runs ready-made source and sink connectors. You configure them instead of writing programs.",
          "Lag = log end − committed offset, per partition. Watch how it changes over time.",
          "Rising lag means too little capacity. A committed offset that stands still means something is stuck.",
          "Lag that gets older than the retention time is data you will never read.",
          "A **schema registry** refuses changes that would break readers. `BACKWARD`: new readers can read old data, so upgrade consumers first.",
          "Send records that cannot be handled to a **dead letter** topic, and watch it.",
        ],
      },
    ],
  },
];
