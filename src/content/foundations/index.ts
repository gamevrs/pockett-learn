import { trackLessons, type ConceptLesson, type Module, type Track } from "../../learn/types.ts";
import { bitsModule } from "./bits.ts";
import { programsModule } from "./programs.ts";
import { oopModule } from "./oop.ts";
import { patternsModule } from "./patterns.ts";
import { computerModule } from "./computer.ts";
import { assemblyModule } from "./assembly.ts";
import { cModule } from "./c.ts";
import { unixModule } from "./unix.ts";
import { networkModule } from "./network.ts";
import { cpuModule } from "./cpu.ts";
import { memoryModule } from "./memory.ts";
import { gpuModule } from "./gpu.ts";
import { circuitsModule } from "./circuits.ts";
import { analogModule } from "./analog.ts";
import { digitalModule } from "./digital.ts";
import { pcbModule } from "./pcb.ts";
import { embeddedModule } from "./embedded.ts";
import { productsModule } from "./products.ts";
import { semisModule } from "./semis.ts";
import { chipdesignModule } from "./chipdesign.ts";
import { dsaModule } from "./dsa.ts";
import { observabilityModule } from "./observability.ts";
import { reliabilityModule } from "./reliability.ts";
import { trafficModule } from "./traffic.ts";
import { cachingModule } from "./caching.ts";
import { dataModule } from "./data.ts";
import { shippingModule } from "./shipping.ts";
import { securityModule } from "./security.ts";
import { aiSystemsModule } from "./ai-systems.ts";
import { ivArraysModule } from "./iv-arrays.ts";
import { ivPointersModule } from "./iv-pointers.ts";
import { ivSortingModule } from "./iv-sorting.ts";
import { ivTreesModule } from "./iv-trees.ts";
import { ivGraphsModule } from "./iv-graphs.ts";
import { ivDpModule } from "./iv-dp.ts";
import { ivMathModule } from "./iv-math.ts";
import { ivStringsModule } from "./iv-strings.ts";
import { ivRangesModule } from "./iv-ranges.ts";
import { ivDatabaseModule } from "./iv-database.ts";
import { ivShellModule } from "./iv-shell.ts";
import { ivConcurrencyModule } from "./iv-concurrency.ts";
import { ivJavascriptModule } from "./iv-javascript.ts";
import { ivPandasModule } from "./iv-pandas.ts";
import { ivBalancedModule } from "./iv-balanced.ts";
import { ivHashingModule } from "./iv-hashing.ts";
import { ivFlowsModule } from "./iv-flows.ts";
import { ivHardModule } from "./iv-hard.ts";
import { dePipelinesModule } from "./de-pipelines.ts";
import { deModelingModule } from "./de-modeling.ts";
import { deStorageModule } from "./de-storage.ts";
import { deSparkModule } from "./de-spark.ts";
import { deKafkaModule } from "./de-kafka.ts";
import { deAirflowModule } from "./de-airflow.ts";
import { deDbtModule } from "./de-dbt.ts";

/** The Foundations track: from a single bit to design patterns, every step interactive. */
export const FOUNDATIONS: Track = {
  slug: "foundations",
  title: "Foundations",
  tagline: "How code really works, from a single bit to the systems behind the apps you use.",
  parts: [
    { id: "start", title: "Start here: bits, the computer and your first programs", blurb: "Begin with a single bit, meet the computer that runs everything, then write your first programs in Python." },
    { id: "hood", title: "Under the hood: assembly, C, the OS and the network", blurb: "Go below Python: the machine's own language, a small and speedy language called C, the operating system, and how computers talk to each other." },
    {
      id: "hardware",
      title: "Hardware: how the CPU, memory and GPU really work",
      blurb: "From logic gates to pipelines, caches, virtual memory and GPU kernels: how the machine runs your code fast, from beginner to professional.",
    },
    {
      id: "electronics",
      title: "Electronics: from a circuit to a finished product",
      blurb:
        "Voltage and current, the parts every circuit is made of, digital logic from transistors, designing a PCB, programming the chips on it, and taking a real product from idea to shelf.",
    },
    {
      id: "semiconductors",
      title: "Semiconductors: how chips are designed and made",
      blurb: "Why silicon conducts, how a transistor switches, how a chip is drawn in code, checked, laid out and manufactured, then packaged and tested.",
    },
    { id: "building", title: "Building well: data structures, OOP and patterns", blurb: "Learn how to organise data, shape code into objects, and reuse ideas that good programmers have trusted for years." },
    {
      id: "interview",
      title: "Interview practice: every coding-interview topic",
      blurb:
        "Every topic coding interviews ask about, from arrays and two pointers to graphs, dynamic programming and SQL. Watch each idea run step by step, predict the next move, then write the solution yourself and have it checked.",
    },
    {
      id: "data-eng",
      title: "Data engineering: pipelines, warehouses and streams",
      blurb:
        "How data gets from the apps that make it to the people who use it: pipelines, data models, storage formats, Spark, Kafka, Airflow and dbt. Watch records move, predict where they land, then build the idea yourself.",
    },
    { id: "systems", title: "How production systems work", blurb: "Timeouts, retries, rate limits, caches, databases, deploys, observability, security and AI systems: what it takes for software to survive real traffic." },
  ],
  modules: [
    bitsModule,
    computerModule,
    programsModule,
    assemblyModule,
    cModule,
    unixModule,
    networkModule,
    cpuModule,
    memoryModule,
    gpuModule,
    circuitsModule,
    analogModule,
    digitalModule,
    pcbModule,
    embeddedModule,
    productsModule,
    semisModule,
    chipdesignModule,
    dsaModule,
    oopModule,
    patternsModule,
    ivArraysModule,
    ivPointersModule,
    ivSortingModule,
    ivTreesModule,
    ivGraphsModule,
    ivDpModule,
    ivMathModule,
    ivStringsModule,
    ivRangesModule,
    ivBalancedModule,
    ivHashingModule,
    ivFlowsModule,
    ivHardModule,
    ivDatabaseModule,
    ivShellModule,
    ivConcurrencyModule,
    ivJavascriptModule,
    ivPandasModule,
    dePipelinesModule,
    deModelingModule,
    deStorageModule,
    deSparkModule,
    deKafkaModule,
    deAirflowModule,
    deDbtModule,
    reliabilityModule,
    trafficModule,
    cachingModule,
    dataModule,
    shippingModule,
    observabilityModule,
    securityModule,
    aiSystemsModule,
  ],
};

export interface ConceptContext {
  lesson: ConceptLesson;
  module: Module;
  index: number;
  total: number;
  prev: ConceptLesson | null;
  next: ConceptLesson | null;
}

export function getConceptContext(lessonId: string): ConceptContext | undefined {
  const lessons = trackLessons(FOUNDATIONS);
  const index = lessons.findIndex((l) => l.id === lessonId);
  if (index < 0) return undefined;
  const owner = FOUNDATIONS.modules.find((m) => m.lessons.some((l) => l.id === lessonId))!;
  return { lesson: lessons[index], module: owner, index, total: lessons.length, prev: lessons[index - 1] ?? null, next: lessons[index + 1] ?? null };
}
