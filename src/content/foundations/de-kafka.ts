import type { ConceptLesson, Module } from "../../learn/types.ts";
import { deKafkaLessonsA } from "./de-kafka-a.ts";
import { deKafkaLessonsB } from "./de-kafka-b.ts";

/** Module: Kafka: the log, partitions, producers, consumer groups, delivery guarantees and replication. Lesson ids: fnd-de-kafka-<n>-<slug>. */
const lessons: ConceptLesson[] = [...deKafkaLessonsA, ...deKafkaLessonsB];

export const deKafkaModule: Module = {
  id: "de-kafka",
  part: "data-eng",
  title: "Kafka and event streams",
  blurb: "The log and its offsets, partitions and keys, producers, consumer groups, delivery guarantees, replication, retention and compaction.",
  icon: "rows",
  lessons,
};
