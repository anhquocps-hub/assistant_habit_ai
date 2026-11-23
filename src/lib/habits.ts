/**
 * Habit rules for setup step 4 (docs/01 §4, docs/02 §8): max 3, merge suggestions,
 * the sleep → wake chain, and habits that fall after the evening message.
 */
import { MINUTES_PER_DAY, PLAN_ROUNDING_MINUTES, ceilToStep, type Weekday } from "./time";

export const MAX_HABITS = 3;
export const NEAR_HABITS_MINUTES = 45;
export const SLEEP_WAKE_CHAIN = "sleep_wake";
export const MIN_SLEEP_MINUTES = 7 * 60;
export const ALL_WEEKDAYS: Weekday[] = [0, 1, 2, 3, 4, 5, 6];

export interface HabitDraft {
  /** Stable client key (DB id once saved). */
  key: string;
  title: string;
  minute: number | null;
  durationMinutes: number;
  weekdays: Weekday[];
  chainKey: string | null;
}

export type HabitSuggestion =
  | { type: "chain"; sleepKey: string; wakeKey: string }
  | { type: "near"; firstKey: string; secondKey: string; gap: number };

const isSleep = (t: string) => /ngủ/i.test(t);
const isWake = (t: string) => /dậy|thức/i.test(t);

export function habitSuggestions(habits: HabitDraft[]): HabitSuggestion[] {
  const out: HabitSuggestion[] = [];
  const free = habits.filter((h) => !h.chainKey);
  for (let i = 0; i < free.length; i++) {
    for (let j = i + 1; j < free.length; j++) {
      const a = free[i]!;
      const b = free[j]!;
      if (isSleep(a.title) && isWake(b.title)) {
        out.push({ type: "chain", sleepKey: a.key, wakeKey: b.key });
        continue;
      }
      if (isSleep(b.title) && isWake(a.title)) {
        out.push({ type: "chain", sleepKey: b.key, wakeKey: a.key });
        continue;
      }
      if (a.minute == null || b.minute == null) continue;
      if (!a.weekdays.some((d) => b.weekdays.includes(d))) continue;
      const [first, second] = a.minute <= b.minute ? [a, b] : [b, a];
      const gap = second.minute! - (first.minute! + first.durationMinutes);
      if (gap >= 0 && gap <= NEAR_HABITS_MINUTES) {
        out.push({ type: "near", firstKey: first.key, secondKey: second.key, gap });
      }
    }
  }
  return out;
}

export interface MergeResult {
  habits: HabitDraft[];
  /** For a sleep/wake chain: the habit times become the profile's sleep and wake times. */
  profilePatch?: { sleepMinute?: number; wakeMinute?: number };
}

export function applySuggestion(
  habits: HabitDraft[],
  s: HabitSuggestion,
  newKey: string,
  chainTitle: string,
): MergeResult {
  if (s.type === "chain") {
    const sleep = habits.find((h) => h.key === s.sleepKey);
    const wake = habits.find((h) => h.key === s.wakeKey);
    const at = Math.min(
      habits.findIndex((h) => h.key === s.sleepKey),
      habits.findIndex((h) => h.key === s.wakeKey),
    );
    const rest = habits.filter((h) => h.key !== s.sleepKey && h.key !== s.wakeKey);
    rest.splice(at, 0, {
      key: newKey,
      title: chainTitle,
      minute: null,
      durationMinutes: 0,
      weekdays: ALL_WEEKDAYS,
      chainKey: SLEEP_WAKE_CHAIN,
    });
    const profilePatch: MergeResult["profilePatch"] = {};
    if (sleep?.minute != null) profilePatch.sleepMinute = sleep.minute;
    if (wake?.minute != null) profilePatch.wakeMinute = wake.minute;
    return { habits: rest, profilePatch };
  }

  const first = habits.find((h) => h.key === s.firstKey)!;
  const second = habits.find((h) => h.key === s.secondKey)!;
  const shared = first.weekdays.filter((d) => second.weekdays.includes(d));
  const at = Math.min(habits.indexOf(first), habits.indexOf(second));
  const rest = habits.filter((h) => h !== first && h !== second);
  rest.splice(at, 0, {
    key: newKey,
    title: `${first.title}, rồi ${second.title}`,
    minute: first.minute,
    durationMinutes: second.minute! + second.durationMinutes - first.minute!,
    weekdays: shared,
    chainKey: null,
  });
  return { habits: rest };
}

/**
 * A timed habit after the evening message is asked about in the next morning's "Hôm qua" row;
 * every other habit (no time, earlier, or the sleep → wake chain) is asked in the evening.
 */
export function isAskedNextMorning(
  h: { minute: number | null; chainKey: string | null },
  eveningMinute: number,
): boolean {
  return !h.chainKey && h.minute != null && h.minute > eveningMinute;
}

/** Timed habits that happen after the evening message, so they will be asked about next morning. */
export function habitsAfterEvening(habits: HabitDraft[], eveningMinute: number): HabitDraft[] {
  return habits.filter((h) => isAskedNextMorning(h, eveningMinute));
}

/** One habit on one day, with its log row once the bot has asked about it. */
export interface DayHabit {
  habitId: string;
  title: string;
  minute: number | null;
  chainKey: string | null;
  /** habit_logs.id; null until the habit is asked about. */
  logId: string | null;
  done: boolean;
}

/** Splits a day's habits into those asked in that evening and those asked the next morning. */
export function splitDayHabits(
  habits: DayHabit[],
  eveningMinute: number,
): { evening: DayHabit[]; nextMorning: DayHabit[] } {
  return {
    evening: habits.filter((h) => !isAskedNextMorning(h, eveningMinute)),
    nextMorning: habits.filter((h) => isAskedNextMorning(h, eveningMinute)),
  };
}

/** Evening time that would cover a late habit: just after it ends, capped before midnight. */
export function eveningTimeAfter(habit: HabitDraft): number {
  return Math.min(
    MINUTES_PER_DAY - PLAN_ROUNDING_MINUTES,
    ceilToStep(habit.minute! + habit.durationMinutes + 10, PLAN_ROUNDING_MINUTES),
  );
}

export function sleepMinutes(sleepMinute: number, wakeMinute: number): number {
  return (wakeMinute - sleepMinute + MINUTES_PER_DAY) % MINUTES_PER_DAY;
}
