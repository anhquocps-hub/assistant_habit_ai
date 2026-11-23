/** Step 3 of the daily plan: give each picked task a time (docs/01 §10). */
import { PLAN_ROUNDING_MINUTES, ceilToStep, floorToStep } from "@/lib/time";
import { MIN_SLOT_MINUTES, totalMinutes } from "./free-slots";
import { USABLE_FREE_TIME_RATIO } from "./feasibility";
import type { Candidate, PlannedItem, PlannerProfile, Slot } from "./types";

/** Short break kept between two planned tasks. */
export const GAP_BETWEEN_TASKS = 10;
/** Leftover pieces shorter than this are dropped after placing a task. */
const MIN_LEFTOVER = 15;

export interface FitResult {
  items: PlannedItem[];
  budgetMinutes: number;
}

/** Only 60–70% of free time is ever filled (docs/01 §10). */
export function dailyBudget(slots: Slot[]): number {
  return floorToStep(totalMinutes(slots) * USABLE_FREE_TIME_RATIO, PLAN_ROUNDING_MINUTES);
}

export function fitIntoSlots(
  picked: Candidate[],
  slots: Slot[],
  profile: PlannerProfile,
): FitResult {
  const budgetMinutes = dailyBudget(slots);
  let budgetLeft = budgetMinutes;
  let free = slots.map((s) => ({ ...s }));
  const placed: Omit<PlannedItem, "slot">[] = [];

  // Higher-priority goals get first pick of the focus window.
  const order = [...picked].sort((a, b) => a.goal.priority - b.goal.priority || b.score - a.score);

  for (const c of order) {
    const desired = Math.min(c.task.remainingMinutes, profile.sessionMinutes);
    if (desired <= 0) continue;
    // Shortest acceptable length: the whole task if it is short, otherwise one 25-minute block.
    const need = Math.min(desired, MIN_SLOT_MINUTES);
    const maxLen = Math.min(desired, budgetLeft);
    if (maxLen < need) continue;

    const spot = findSpot(free, maxLen, need, profile);
    if (!spot) continue;

    placed.push({
      taskId: c.task.id,
      goalId: c.goal.id,
      startMinute: spot.start,
      minutes: spot.minutes,
      isPartial: spot.minutes < c.task.remainingMinutes,
      inFocusWindow: isInFocus(spot.start, profile),
      reason: c.reason,
    });
    budgetLeft -= spot.minutes;
    free = consume(free, spot.start, spot.start + spot.minutes);
  }

  const items = placed
    .sort((a, b) => a.startMinute - b.startMinute)
    .map((p, i) => ({ ...p, slot: (i + 1) as 1 | 2 | 3 }));
  return { items, budgetMinutes };
}

interface Spot {
  start: number;
  minutes: number;
}

function findSpot(free: Slot[], len: number, need: number, profile: PlannerProfile): Spot | null {
  // 1. Inside the focus window, full length.
  if (profile.focusStartMinute != null && profile.focusEndMinute != null) {
    for (const s of free) {
      const start = ceilToStep(Math.max(s.start, profile.focusStartMinute), PLAN_ROUNDING_MINUTES);
      if (start < profile.focusEndMinute && start + len <= s.end) return { start, minutes: len };
    }
  }
  // 2. Earliest gap that fits the full length.
  for (const s of free) {
    if (s.end - s.start >= len) return { start: s.start, minutes: len };
  }
  // 3. Time-box: the largest gap that still fits the minimum.
  const largest = [...free].sort((a, b) => b.end - b.start - (a.end - a.start))[0];
  if (largest && largest.end - largest.start >= need) {
    const minutes = floorToStep(largest.end - largest.start, PLAN_ROUNDING_MINUTES);
    if (minutes >= need) return { start: largest.start, minutes: Math.min(minutes, len) };
  }
  return null;
}

/** Removes [start, end) plus a short break on both sides from the free list. */
function consume(free: Slot[], start: number, end: number): Slot[] {
  const out: Slot[] = [];
  for (const s of free) {
    if (end <= s.start || start >= s.end) {
      out.push(s);
      continue;
    }
    const before = { start: s.start, end: start - GAP_BETWEEN_TASKS };
    const after = { start: end + GAP_BETWEEN_TASKS, end: s.end };
    if (before.end - before.start >= MIN_LEFTOVER) out.push(before);
    if (after.end - after.start >= MIN_LEFTOVER) out.push(after);
  }
  return out;
}

function isInFocus(start: number, profile: PlannerProfile): boolean {
  return (
    profile.focusStartMinute != null &&
    profile.focusEndMinute != null &&
    start >= profile.focusStartMinute &&
    start < profile.focusEndMinute
  );
}
