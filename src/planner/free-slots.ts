/** Step 1 of the daily plan: free time left in a day (docs/01 §10). */
import { MINUTES_PER_DAY, PLAN_ROUNDING_MINUTES, ceilToStep, floorToStep } from "@/lib/time";
import type { Weekday } from "@/lib/time";
import { occursInWeekOf } from "@/lib/recurrence";
import type { BusyBlock, PlannerHabit, PlannerProfile, Slot } from "./types";

/** Buffer kept around every busy block and habit. */
export const BUFFER_MINUTES = 10;
/** Gaps shorter than this are ignored. */
export const MIN_SLOT_MINUTES = 25;
/** Habits saved without a duration still take this long. */
export const DEFAULT_HABIT_MINUTES = 15;

/**
 * `dateKey` (optional) is the day being planned: blocks repeating every 2 or 3 weeks only count
 * in their weeks. Without it every block counts (the week grid's "this weekday" view).
 */
export function computeFreeSlots(
  profile: PlannerProfile,
  blocks: BusyBlock[],
  habits: PlannerHabit[],
  weekday: Weekday,
  dateKey?: string,
): Slot[] {
  const dayStart = profile.wakeMinute;
  // Sleeping after midnight (or at the same minute) means the day runs until 24:00.
  const dayEnd = profile.sleepMinute > profile.wakeMinute ? profile.sleepMinute : MINUTES_PER_DAY;

  const busy: Slot[] = [
    ...blocks
      .filter(
        (b) =>
          b.weekday === weekday &&
          (dateKey == null ||
            occursInWeekOf(
              { repeatWeeks: b.repeatWeeks ?? 1, anchorDate: b.anchorDate ?? null },
              dateKey,
            )),
      )
      .map((b) => ({ start: b.startMinute, end: b.endMinute })),
    ...habits
      .filter((h) => h.minute != null && h.weekdays.includes(weekday))
      .map((h) => ({
        start: h.minute!,
        end: h.minute! + (h.durationMinutes > 0 ? h.durationMinutes : DEFAULT_HABIT_MINUTES),
      })),
  ].map((b) => ({ start: b.start - BUFFER_MINUTES, end: b.end + BUFFER_MINUTES }));

  return subtract({ start: dayStart, end: dayEnd }, busy)
    .map((s) => ({
      start: ceilToStep(s.start, PLAN_ROUNDING_MINUTES),
      end: floorToStep(s.end, PLAN_ROUNDING_MINUTES),
    }))
    .filter((s) => s.end - s.start >= MIN_SLOT_MINUTES);
}

export function totalMinutes(slots: Slot[]): number {
  return slots.reduce((sum, s) => sum + (s.end - s.start), 0);
}

/** Removes every busy interval from `range`; returns the remaining pieces in order. */
export function subtract(range: Slot, busy: Slot[]): Slot[] {
  const sorted = [...busy].sort((a, b) => a.start - b.start);
  const out: Slot[] = [];
  let cursor = range.start;
  for (const b of sorted) {
    if (b.end <= cursor) continue;
    if (b.start >= range.end) break;
    if (b.start > cursor) out.push({ start: cursor, end: Math.min(b.start, range.end) });
    cursor = Math.max(cursor, b.end);
    if (cursor >= range.end) break;
  }
  if (cursor < range.end) out.push({ start: cursor, end: range.end });
  return out;
}
