/**
 * Free time per week, and each goal's share of it (giaidoan3.md B1, decision 23/11:
 * 50/30/20 by priority; 5:3 with two goals; 100% with one). Pure.
 */
import { addDaysToDateKey, weekdayOfDateKey } from "@/lib/time";
import { computeFreeSlots, totalMinutes } from "./free-slots";
import type { BusyBlock, PlannerHabit, PlannerProfile } from "./types";

export const PRIORITY_SHARES: Record<number, number[]> = {
  1: [1],
  2: [0.625, 0.375],
  3: [0.5, 0.3, 0.2],
};

/** Total free minutes over the 7 days starting at `fromDateKey` (repeating blocks respected). */
export function weeklyFreeMinutes(
  profile: PlannerProfile,
  blocks: BusyBlock[],
  habits: PlannerHabit[],
  fromDateKey: string,
): number {
  let sum = 0;
  for (let i = 0; i < 7; i++) {
    const day = addDaysToDateKey(fromDateKey, i);
    sum += totalMinutes(computeFreeSlots(profile, blocks, habits, weekdayOfDateKey(day), day));
  }
  return sum;
}

/**
 * Share of free time for the goal at `rank` (0 = priority 1) among `activeCount` active goals.
 * A goal that is not active yet is treated as if it were added last.
 */
export function goalShare(rank: number | null, activeCount: number): number {
  if (rank == null) {
    const n = Math.min(3, activeCount + 1);
    return PRIORITY_SHARES[n]!.at(-1)!;
  }
  const n = Math.min(3, Math.max(1, activeCount));
  return PRIORITY_SHARES[n]![Math.min(rank, n - 1)]!;
}

export function weeklyMinutesForGoal(weeklyFree: number, rank: number | null, activeCount: number) {
  return Math.floor(weeklyFree * goalShare(rank, activeCount));
}
