/**
 * Goals for the viz-lab lesson widget, kept free of React so the content validator can use them.
 *   { ran: "insert" }              the learner ran that op at least once
 *   { stateEquals: [5, 3, 8] }     the sim's snapshot(state) equals this JSON value
 *   { practiceCorrect: 3 }         at least this many practice questions answered right
 * Several keys in one goal must all hold.
 */

export const VIZ_GOAL_KEYS = ["ran", "stateEquals", "practiceCorrect"] as const;

export interface VizLabState {
  /** Op ids the learner ran, in order (lesson pre-runs not included). */
  ran: string[];
  /** sim.snapshot(state), or null for sims without one. */
  snapshot: unknown;
  practiceCorrect: number;
}

/** JSON with object keys sorted, for comparing snapshots. */
export function stableJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stableJson).join(",")}]`;
  if (v && typeof v === "object") {
    return `{${Object.keys(v as Record<string, unknown>)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableJson((v as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v ?? null);
}

export function checkVizLab(state: unknown, goal: Record<string, unknown>): boolean {
  const s = state as VizLabState | undefined;
  if (!s) return false;
  if (!VIZ_GOAL_KEYS.some((k) => k in goal)) return false;
  if (typeof goal.ran === "string" && !s.ran.includes(goal.ran)) return false;
  if ("stateEquals" in goal && stableJson(s.snapshot) !== stableJson(goal.stateEquals)) return false;
  if (typeof goal.practiceCorrect === "number" && s.practiceCorrect < goal.practiceCorrect) return false;
  return true;
}
