/**
 * Props of the `viz-lab` lesson widget: a Visual Lab simulator inside a lesson step. Free of React so the content
 * validator (scripts/validate-content.mjs) can check lesson data with vizLabProblems.
 *
 *   widget: { type: "viz-lab", props: { sim: "bst", input: "50, 30, 70", ops: [{ op: "insert", params: { x: 20 } }], allow: ["insert"] } }
 *   question: { type: "widget", goal: { stateEquals: [50, 30, 20, 70] }, prompt: "Insert keys until the tree matches…" }
 *
 * Goals (src/lib/viz/goals.ts): { ran: opId }, { stateEquals: json } (compared with sim.snapshot), { practiceCorrect: n }.
 */
import { VIZ_GOAL_KEYS } from "../../../lib/viz/goals.ts";
import { findOp, initFromText, resolveParams, runOp } from "../../../lib/viz/run.ts";
import type { AnySim } from "../../../lib/viz/types.ts";

export interface VizLabProps {
  /** The simulator's slug. */
  sim: string;
  /** Input text; defaults to the sim's default input. */
  input?: string;
  /** Ops run (silently) before the learner starts, e.g. to build a heap. Structures keep the result. */
  ops?: { op: string; params?: Record<string, unknown> }[];
  /** Only these op ids get buttons (default: all). */
  allow?: string[];
  /** Only these practice generator ids are served (default: all). */
  practice?: string[];
  /** Optional heading and instruction above the player (mini-markdown). */
  title?: string;
  task?: string;
}

const PROP_KEYS = ["sim", "input", "ops", "allow", "practice", "title", "task"];

/** Problems with a viz-lab widget and its goal, in plain words. `sims` is every registered sim. */
export function vizLabProblems(props: unknown, goal: Record<string, unknown> | null, sims: AnySim[]): string[] {
  const out: string[] = [];
  const p = props as Partial<VizLabProps> | undefined;
  if (!p || typeof p.sim !== "string") return ['viz-lab needs props.sim, a simulator slug (e.g. "bst")'];
  for (const k of Object.keys(p)) if (!PROP_KEYS.includes(k)) out.push(`viz-lab: unknown prop "${k}" (known: ${PROP_KEYS.join(", ")})`);
  const sim = sims.find((s) => s.slug === p.sim);
  if (!sim) return [...out, `viz-lab: no simulator "${p.sim}" (known: ${sims.map((s) => s.slug).join(", ")})`];
  const text = p.input ?? sim.input.default;
  const init = initFromText(sim, text);
  if (!init.ok) return [...out, `viz-lab: input ${JSON.stringify(text)} does not parse for ${sim.slug}: ${init.error}`];
  let state = init.state;
  for (const [i, r] of (p.ops ?? []).entries()) {
    const op = findOp(sim, r?.op);
    if (!op) {
      out.push(`viz-lab: ops[${i}] runs unknown op "${r?.op}" (known: ${sim.ops.map((o) => o.id).join(", ")})`);
      continue;
    }
    const checked = resolveParams(op, state, r.params ?? {});
    if (!checked.ok) {
      out.push(`viz-lab: ops[${i}] (${r.op}): ${checked.error}`);
      continue;
    }
    const ran = runOp(sim, state, r.op, r.params ?? {});
    if (ran.error) out.push(`viz-lab: ops[${i}] (${r.op}) is refused: ${ran.error}`);
    else if (sim.kind === "structure") state = ran.state;
  }
  for (const id of p.allow ?? []) if (!findOp(sim, id)) out.push(`viz-lab: allow lists unknown op "${id}"`);
  if (p.allow && p.allow.length === 0) out.push("viz-lab: allow is empty, so the learner has no buttons");
  for (const id of p.practice ?? []) if (!sim.practice.some((g) => g.id === id)) out.push(`viz-lab: practice lists unknown generator "${id}" (known: ${sim.practice.map((g) => g.id).join(", ")})`);
  if (goal) {
    const keys = Object.keys(goal);
    if (!keys.length || keys.some((k) => !(VIZ_GOAL_KEYS as readonly string[]).includes(k))) out.push(`viz-lab goals are { ran: opId }, { stateEquals: value } or { practiceCorrect: n } (got ${JSON.stringify(goal)})`);
    if (typeof goal.ran === "string") {
      if (!findOp(sim, goal.ran)) out.push(`viz-lab: goal ran "${goal.ran}" is not an op of ${sim.slug}`);
      else if (p.allow && !p.allow.includes(goal.ran)) out.push(`viz-lab: goal ran "${goal.ran}" is not in allow, so the learner can't run it`);
    } else if ("ran" in goal) out.push("viz-lab: goal ran must be an op id");
    if ("stateEquals" in goal && !sim.snapshot) out.push(`viz-lab: ${sim.slug} has no snapshot, so stateEquals can't be checked`);
    if ("practiceCorrect" in goal && !(Number.isInteger(goal.practiceCorrect) && (goal.practiceCorrect as number) >= 1)) out.push("viz-lab: goal practiceCorrect must be a whole number of at least 1");
  }
  return out;
}
