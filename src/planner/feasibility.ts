/**
 * Feasibility check for a roadmap (docs/01 §11): compare the minutes a roadmap needs with the
 * free minutes the user really has until the deadline. Pure function, no AI.
 */

/** Only 60–70% of free time is ever filled (docs/01 §10). */
export const USABLE_FREE_TIME_RATIO = 0.65;
/** Required/capacity above this ratio is reported as "tight". */
export const TIGHT_RATIO = 0.85;
/**
 * "Insufficient" only when the roadmap needs more than capacity + 10%: AI estimates are rough and
 * phase totals often round up to whole weeks (giaidoan0.md 2b: most false alarms were 1–10% over).
 */
export const INSUFFICIENT_RATIO = 1.1;

export type FeasibilityStatus = "ok" | "tight" | "insufficient" | "deadline_passed";

export interface FeasibilityInput {
  /** Free minutes per week for this goal (already split between active goals). */
  weeklyMinutesForGoal: number;
  daysLeft: number;
  /** Minutes of the detailed near-term tasks. */
  taskMinutes: number;
  /** Minutes of the later phases (rough AI estimates). */
  laterPhaseMinutes: number;
  /** Detailed tasks grouped by week index (1-based) -> minutes. */
  taskMinutesByWeek: Record<number, number>;
}

export interface FeasibilityResult {
  status: FeasibilityStatus;
  requiredMinutes: number;
  capacityMinutes: number;
  /** requiredMinutes / capacityMinutes; Infinity when capacity is 0. */
  ratio: number;
  /** Weeks whose detailed tasks exceed the weekly budget. */
  overloadedWeeks: number[];
}

export function checkFeasibility(input: FeasibilityInput): FeasibilityResult {
  const requiredMinutes = input.taskMinutes + input.laterPhaseMinutes;
  const weeklyUsable = Math.floor(input.weeklyMinutesForGoal * USABLE_FREE_TIME_RATIO);
  const capacityMinutes = Math.max(0, Math.floor((input.daysLeft / 7) * weeklyUsable));
  const ratio = capacityMinutes === 0 ? Infinity : requiredMinutes / capacityMinutes;

  const overloadedWeeks = Object.entries(input.taskMinutesByWeek)
    .filter(([, minutes]) => minutes > weeklyUsable)
    .map(([week]) => Number(week))
    .sort((a, b) => a - b);

  let status: FeasibilityStatus;
  if (input.daysLeft <= 0) status = "deadline_passed";
  else if (ratio > INSUFFICIENT_RATIO) status = "insufficient";
  else if (ratio > TIGHT_RATIO || overloadedWeeks.length > 0) status = "tight";
  else status = "ok";

  return { status, requiredMinutes, capacityMinutes, ratio, overloadedWeeks };
}
