/**
 * Step 3 of the daily plan: give each picked task a time (docs/01 §10).
 *
 * A task is planned for its FULL remaining minutes. The session length (25/50/90) is the work
 * rhythm, not a cap: a 90-minute task with 50-minute sessions becomes 50 + 40 with a short
 * break between, in one block. A task is only cut (time-boxed) when no free gap is long enough
 * or the daily budget runs out (decision 2026-11-23, see docs/decisions.md).
 */
import { PLAN_ROUNDING_MINUTES, ceilToStep, floorToStep } from "@/lib/time";
import { MIN_SLOT_MINUTES, totalMinutes } from "./free-slots";
import { USABLE_FREE_TIME_RATIO } from "./feasibility";
import type { Candidate, PlannedItem, PlannerProfile, Slot } from "./types";

/** Short break kept between two planned tasks. */
export const GAP_BETWEEN_TASKS = 10;
/** Break between two sessions of the same task. */
export const SESSION_BREAK_MINUTES = 10;
/** Leftover pieces shorter than this are dropped after placing a task. */
const MIN_LEFTOVER = 15;

export interface FitResult {
  items: PlannedItem[];
  budgetMinutes: number;
}

/** Only 60–70% of free time is ever filled with work (docs/01 §10). Breaks are not counted. */
export function dailyBudget(slots: Slot[]): number {
  return floorToStep(totalMinutes(slots) * USABLE_FREE_TIME_RATIO, PLAN_ROUNDING_MINUTES);
}

export function sessionsFor(workMinutes: number, sessionMinutes: number): number {
  return Math.max(1, Math.ceil(workMinutes / sessionMinutes));
}

/** Wall-clock length of `workMinutes` split into sessions with breaks between them. */
export function spanFor(workMinutes: number, sessionMinutes: number): number {
  return workMinutes + (sessionsFor(workMinutes, sessionMinutes) - 1) * SESSION_BREAK_MINUTES;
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
    const desired = Math.min(c.task.remainingMinutes, budgetLeft);
    // Shortest acceptable length: the whole task if it is short, otherwise one 25-minute block.
    const need = Math.min(c.task.remainingMinutes, MIN_SLOT_MINUTES);
    if (desired <= 0 || desired < need) continue;

    const spot = findSpot(free, desired, need, profile);
    if (!spot) continue;

    const sessions = sessionsFor(spot.minutes, profile.sessionMinutes);
    const spanMinutes = spanFor(spot.minutes, profile.sessionMinutes);
    placed.push({
      taskId: c.task.id,
      goalId: c.goal.id,
      startMinute: spot.start,
      minutes: spot.minutes,
      sessions,
      spanMinutes,
      isPartial: spot.minutes < c.task.remainingMinutes,
      inFocusWindow: isInFocus(spot.start, profile),
      reason: c.reason,
    });
    budgetLeft -= spot.minutes;
    free = consume(free, spot.start, spot.start + spanMinutes);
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

function findSpot(free: Slot[], work: number, need: number, profile: PlannerProfile): Spot | null {
  const span = spanFor(work, profile.sessionMinutes);
  // 1. Inside the focus window, full length.
  if (profile.focusStartMinute != null && profile.focusEndMinute != null) {
    for (const s of free) {
      const start = ceilToStep(Math.max(s.start, profile.focusStartMinute), PLAN_ROUNDING_MINUTES);
      if (start < profile.focusEndMinute && start + span <= s.end) return { start, minutes: work };
    }
  }
  // 2. Earliest gap that fits the full length.
  for (const s of free) {
    if (s.end - s.start >= span) return { start: s.start, minutes: work };
  }
  // 3. Time-box: as much as fits in the largest gap, if at least the minimum.
  const largest = [...free].sort((a, b) => b.end - b.start - (a.end - a.start))[0];
  if (largest) {
    const minutes = maxWorkWithin(largest.end - largest.start, work, profile.sessionMinutes);
    if (minutes >= need) return { start: largest.start, minutes };
  }
  return null;
}

/** Most work minutes (≤ cap, 5-minute steps) whose sessions + breaks fit in `available`. */
function maxWorkWithin(available: number, cap: number, sessionMinutes: number): number {
  if (spanFor(cap, sessionMinutes) <= available) return cap;
  for (let w = floorToStep(cap - 1, PLAN_ROUNDING_MINUTES); w > 0; w -= PLAN_ROUNDING_MINUTES) {
    if (spanFor(w, sessionMinutes) <= available) return w;
  }
  return 0;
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
