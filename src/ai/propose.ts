/**
 * "Tạo lộ trình bằng AI" core (giaidoan3.md B2), independent of the DB and the web so it can be
 * tested with a fake provider. Returns a PROPOSAL only; nothing is saved to tasks here.
 */
import { MAX_EXISTING_TASKS, type ExistingTask } from "../../prompts/roadmap.v2";
import { daysBetween } from "@/lib/time";
import type { BusyBlock, PlannerHabit, PlannerProfile } from "@/planner/types";
import { weeklyFreeMinutes, weeklyMinutesForGoal } from "@/planner/weekly-capacity";
import type { LlmErrorKind, LlmProvider } from "./providers/types";
import { generateRoadmap, type RoadmapResult } from "./roadmap";

export const WEEKS_TO_PLAN = 2;

export interface GoalForAi {
  title: string;
  deadline: string;
  currentLevel: string | null;
  /** 0 = priority 1; null when the goal is not active. */
  rank: number | null;
  activeCount: number;
  /** All the goal's tasks in list order. */
  tasks: ExistingTask[];
}

export interface Schedule {
  profile: PlannerProfile;
  blocks: BusyBlock[];
  habits: PlannerHabit[];
}

export interface Proposal {
  tasks: { title: string; minutes: number; week: number }[];
  laterPhases: { title: string; purpose: string; minutes: number }[];
  assumptions: string[];
  feasibility: { status: string; requiredMinutes: number; capacityMinutes: number };
  weeklyMinutes: number;
}

/** What gets stored in roadmap_generations for every call, success or not. */
export interface GenerationRecord {
  promptVersion: string;
  provider: string;
  model: string;
  rawOutput: unknown;
  validatedOutput: unknown;
  error: string | null;
}

export type ProposeResult =
  | { ok: true; proposal: Proposal; record: GenerationRecord }
  | { ok: false; error: LlmErrorKind; record: GenerationRecord };

/**
 * At most MAX_EXISTING_TASKS tasks for context: the most recent done ones (up to half) and then
 * the pending ones from the top, keeping list order.
 */
export function pickExistingTasks(tasks: ExistingTask[]): ExistingTask[] {
  const max = MAX_EXISTING_TASKS;
  if (tasks.length <= max) return tasks;
  const doneIdx = tasks.flatMap((t, i) => (t.done ? [i] : []));
  const pendingIdx = tasks.flatMap((t, i) => (t.done ? [] : [i]));
  let keepDone = doneIdx.slice(-Math.floor(max / 2));
  const keepPending = pendingIdx.slice(0, max - keepDone.length);
  // Few pending tasks: give the free room back to recent done ones.
  if (keepDone.length + keepPending.length < max)
    keepDone = doneIdx.slice(-(max - keepPending.length));
  const keep = new Set([...keepDone, ...keepPending]);
  return tasks.filter((_, i) => keep.has(i));
}

export async function proposeRoadmap(args: {
  provider: LlmProvider;
  /** Tried once more when the first provider fails with a format problem (gateways without json_schema). */
  fallbackProvider?: LlmProvider;
  goal: GoalForAi;
  schedule: Schedule;
  today: string;
  note: string | null;
}): Promise<ProposeResult> {
  const { goal, schedule, today } = args;
  const weeklyFree = weeklyFreeMinutes(schedule.profile, schedule.blocks, schedule.habits, today);
  const weeklyMinutes = weeklyMinutesForGoal(weeklyFree, goal.rank, goal.activeCount);
  const input = {
    goalTitle: goal.title,
    deadline: goal.deadline,
    today,
    daysLeft: daysBetween(today, goal.deadline),
    currentLevel: goal.currentLevel,
    weeklyMinutesForGoal: weeklyMinutes,
    constraints: args.note,
    weeksToPlan: WEEKS_TO_PLAN as 2,
    existingTasks: pickExistingTasks(goal.tasks),
  };

  let provider = args.provider;
  // Web requests must finish in time: 2 tries on the main provider, 1 on the fallback.
  let result: RoadmapResult = await generateRoadmap(provider, input, { maxAttempts: 2 });
  if (
    !result.ok &&
    args.fallbackProvider &&
    (result.error === "unknown" || result.error === "schema_invalid")
  ) {
    provider = args.fallbackProvider;
    result = await generateRoadmap(provider, input, { maxAttempts: 1 });
  }

  const record: GenerationRecord = {
    promptVersion: result.promptVersion,
    provider: provider.id,
    model: result.model,
    rawOutput: result.attempts.map((a) => ({
      ok: a.ok,
      error: a.error ?? null,
      detail: a.detail ?? null,
      raw: a.raw ?? null,
      usage: a.usage ?? null,
    })),
    validatedOutput: result.ok ? result.roadmap : null,
    error: result.ok ? null : result.error,
  };

  if (!result.ok) return { ok: false, error: result.error, record };
  return {
    ok: true,
    record,
    proposal: {
      tasks: result.roadmap.tasks.map((t) => ({
        title: t.title,
        minutes: t.minutes,
        week: t.week,
      })),
      laterPhases: result.roadmap.later_phases.map((p) => ({
        title: p.title,
        purpose: p.purpose,
        minutes: p.estimated_minutes,
      })),
      assumptions: result.roadmap.assumptions,
      feasibility: {
        status: result.feasibility.status,
        requiredMinutes: result.feasibility.requiredMinutes,
        capacityMinutes: result.feasibility.capacityMinutes,
      },
      weeklyMinutes,
    },
  };
}
