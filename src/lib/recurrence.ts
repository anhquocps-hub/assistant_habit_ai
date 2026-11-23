/** Weekly blocks that repeat every 1, 2 or 3 weeks (decision 2026-11-23, docs/fix-ui-plan.md 13b). */
import { addDaysToDateKey, daysBetween, weekdayOfDateKey } from "./time";

export const REPEAT_OPTIONS = [1, 2, 3] as const;
export type RepeatWeeks = (typeof REPEAT_OPTIONS)[number];

export interface Recurring {
  repeatWeeks: number;
  /** Monday (date key) of a week the block happens in; ignored when repeatWeeks is 1. */
  anchorDate: string | null;
}

/** Monday of the week containing `dateKey`. */
export function mondayOf(dateKey: string): string {
  return addDaysToDateKey(dateKey, -weekdayOfDateKey(dateKey));
}

/** Whether a recurring block happens in the week of `dateKey`. Weeks before the start: no. */
export function occursInWeekOf(block: Recurring, dateKey: string): boolean {
  if (block.repeatWeeks <= 1 || !block.anchorDate) return true;
  const weeks = daysBetween(mondayOf(block.anchorDate), mondayOf(dateKey)) / 7;
  return weeks >= 0 && weeks % block.repeatWeeks === 0;
}
