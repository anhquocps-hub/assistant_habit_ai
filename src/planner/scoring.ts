/** Step 2 of the daily plan: pick up to 3 tasks (docs/01 §9). Weights are starting values. */
import { daysBetween } from "@/lib/time";
import type { Candidate, PickReason, PlanNote, PlannerGoal } from "./types";

export const MAX_ITEMS_PER_DAY = 3;
export const MAX_ITEMS_PER_GOAL = 2;
/** A goal not planned for this many days jumps the queue. */
export const NEGLECT_DAYS = 3;

export const PRIORITY_POINTS: Record<1 | 2 | 3, number> = { 1: 30, 2: 20, 3: 10 };
export const MAX_BEHIND_POINTS = 40;
export const POINTS_PER_POSTPONE = 5;
export const MAX_POSTPONE_POINTS = 15;
export const DEADLINE_WEEK_POINTS = 15; // <= 7 days left
export const DEADLINE_MONTH_POINTS = 8; // <= 30 days left
export const SECOND_TASK_PENALTY = 20;

export interface Selection {
  picked: Candidate[];
  notes: PlanNote[];
}

/** Expected progress (0..1) by time elapsed between start and deadline. */
export function expectedProgress(goal: PlannerGoal, today: string): number {
  const total = daysBetween(goal.startDate, goal.deadline);
  if (total <= 0) return 1;
  return clamp(daysBetween(goal.startDate, today) / total, 0, 1);
}

export function actualProgress(goal: PlannerGoal): number {
  return goal.totalMinutes > 0 ? clamp(goal.doneMinutes / goal.totalMinutes, 0, 1) : 0;
}

export function buildReason(goal: PlannerGoal, postponeCount: number, today: string): PickReason {
  const behind = (expectedProgress(goal, today) - actualProgress(goal)) * 100;
  const neglected =
    goal.daysSinceLastPlanned == null
      ? daysBetween(goal.startDate, today) >= NEGLECT_DAYS
      : goal.daysSinceLastPlanned >= NEGLECT_DAYS;
  return {
    priority: goal.priority,
    daysLeft: daysBetween(today, goal.deadline),
    behindPct: Math.round(clamp(behind, 0, 100)),
    postponeCount,
    neglected,
  };
}

export function scoreOf(reason: PickReason, rankInGoal: number): number {
  const behind = Math.min(reason.behindPct, MAX_BEHIND_POINTS);
  const postpone = Math.min(reason.postponeCount * POINTS_PER_POSTPONE, MAX_POSTPONE_POINTS);
  const deadline =
    reason.daysLeft <= 7 ? DEADLINE_WEEK_POINTS : reason.daysLeft <= 30 ? DEADLINE_MONTH_POINTS : 0;
  return (
    PRIORITY_POINTS[reason.priority] +
    behind +
    postpone +
    deadline -
    rankInGoal * SECOND_TASK_PENALTY
  );
}

/**
 * Candidates: the first pending task of every active goal; the second one too when there are
 * fewer than 3 goals. Neglected goals come first, then by score.
 */
export function selectTasks(goals: PlannerGoal[], today: string): Selection {
  const notes: PlanNote[] = [];
  const live = goals.filter((g) => {
    if (daysBetween(today, g.deadline) < 0) {
      notes.push({ code: "deadline_passed", goalId: g.id });
      return false;
    }
    return g.pendingTasks.length > 0;
  });

  const perGoal = live.length < MAX_ITEMS_PER_DAY ? MAX_ITEMS_PER_GOAL : 1;
  const candidates: Candidate[] = [];
  for (const goal of live) {
    goal.pendingTasks.slice(0, perGoal).forEach((task, rankInGoal) => {
      const reason = buildReason(goal, task.postponeCount, today);
      candidates.push({ task, goal, reason, rankInGoal, score: scoreOf(reason, rankInGoal) });
    });
  }

  candidates.sort(
    (a, b) =>
      Number(b.reason.neglected && b.rankInGoal === 0) -
        Number(a.reason.neglected && a.rankInGoal === 0) ||
      b.score - a.score ||
      a.goal.priority - b.goal.priority ||
      a.rankInGoal - b.rankInGoal,
  );

  const picked: Candidate[] = [];
  const countByGoal = new Map<string, number>();
  for (const c of candidates) {
    if (picked.length >= MAX_ITEMS_PER_DAY) break;
    const n = countByGoal.get(c.goal.id) ?? 0;
    if (n >= MAX_ITEMS_PER_GOAL) continue;
    // A second task never comes before the goal's first one.
    if (c.rankInGoal > 0 && n === 0) continue;
    picked.push(c);
    countByGoal.set(c.goal.id, n + 1);
  }

  if (picked.length === 0) notes.push({ code: "no_tasks" });
  return { picked, notes };
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}
