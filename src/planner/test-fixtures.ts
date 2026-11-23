/** Builders for planner tests. Only imported by *.test.ts files. */
import { parseHHmm } from "@/lib/time";
import type { Weekday } from "@/lib/time";
import type { BusyBlock, PlannerGoal, PlannerHabit, PlannerProfile, PlannerTask } from "./types";

export const MONDAY = "2026-11-23"; // weekday 0
export const ALL_DAYS: Weekday[] = [0, 1, 2, 3, 4, 5, 6];

export const t = parseHHmm;

export function profile(overrides: Partial<PlannerProfile> = {}): PlannerProfile {
  return {
    wakeMinute: t("06:00"),
    sleepMinute: t("23:00"),
    focusStartMinute: t("07:00"),
    focusEndMinute: t("11:00"),
    sessionMinutes: 50,
    ...overrides,
  };
}

export function block(from: string, to: string, weekday: Weekday = 0): BusyBlock {
  return { weekday, startMinute: t(from), endMinute: t(to) };
}

export function habit(
  id: string,
  at: string | null,
  durationMinutes = 20,
  weekdays: Weekday[] = ALL_DAYS,
): PlannerHabit {
  return { id, title: id, minute: at == null ? null : t(at), durationMinutes, weekdays };
}

let taskSeq = 0;
export function task(minutes: number, overrides: Partial<PlannerTask> = {}): PlannerTask {
  taskSeq++;
  return {
    id: `task-${taskSeq}`,
    title: `Task ${taskSeq}`,
    estimatedMinutes: minutes,
    remainingMinutes: minutes,
    position: taskSeq,
    postponeCount: 0,
    ...overrides,
  };
}

export function goal(
  id: string,
  priority: 1 | 2 | 3,
  tasks: PlannerTask[],
  overrides: Partial<PlannerGoal> = {},
): PlannerGoal {
  const total = tasks.reduce((s, x) => s + x.estimatedMinutes, 0);
  return {
    id,
    title: id,
    priority,
    startDate: "2026-11-20",
    deadline: "2027-03-01",
    pendingTasks: tasks,
    totalMinutes: total,
    doneMinutes: 0,
    daysSinceLastPlanned: 1,
    ...overrides,
  };
}
