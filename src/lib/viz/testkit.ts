import type { OpRun } from "./run.ts";
import type { AnySim, Rng, VizDifficulty, VizQuestion } from "./types.ts";

/**
 * What scripts/test-viz.mjs hands a sim's own test file (src/lib/viz/sims/<category>/<slug>.test.ts):
 *
 *   import type { VizTestKit } from "../../testkit.ts";
 *   export default function test(t: VizTestKit) { ... }
 *
 * The runner has already checked the generic rules (inputs parse, every frame passes iv-trace validation, runs are
 * deterministic, practice questions are well-formed). The sim's file checks what is true of *this* algorithm, against
 * code written independently in the test (never by calling the sim's own helpers to get the expected answer).
 */
export interface VizTestKit {
  sim: AnySim;
  rng(seed: number): Rng;
  /** Seeds 1..n, for loops over random cases. */
  seeds(n: number): number[];
  /** Fails the test with `message` when `cond` is falsy. Collects failures; does not throw. */
  check(cond: unknown, message: string): void;
  /** Deep equality (JSON with sorted keys). */
  equal(actual: unknown, expected: unknown, message: string): void;
  /** Parse input text and init the state; throws if the text does not parse. */
  init(text: string): unknown;
  /** Run an op through runOp; every frame is validated with traceProblems, and a refused op (error) fails the test unless `allowError`. */
  run(state: unknown, opId: string, params?: Record<string, unknown>, allowError?: boolean): OpRun<unknown>;
  /** Generate one question per seed for a practice generator. */
  questions(practiceId: string, difficulty: VizDifficulty, count: number): VizQuestion[];
}
