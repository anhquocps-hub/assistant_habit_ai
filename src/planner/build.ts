/** The planner entry point: one pure call that builds a day's plan. */
import { weekdayOfDateKey } from "@/lib/time";
import { fitIntoSlots } from "./fit";
import { computeFreeSlots, totalMinutes } from "./free-slots";
import { selectTasks } from "./scoring";
import type {
  BusyBlock,
  DailyPlanResult,
  PlanNote,
  PlannerGoal,
  PlannerHabit,
  PlannerProfile,
} from "./types";
import { validatePlan } from "./validate";

export interface PlannerInput {
  dateKey: string;
  profile: PlannerProfile;
  blocks: BusyBlock[];
  habits: PlannerHabit[];
  goals: PlannerGoal[];
}

export class PlannerError extends Error {
  constructor(public readonly errors: string[]) {
    super(`Invalid plan: ${errors.join("; ")}`);
    this.name = "PlannerError";
  }
}

export function buildDailyPlan(input: PlannerInput): DailyPlanResult {
  const weekday = weekdayOfDateKey(input.dateKey);
  const freeSlots = computeFreeSlots(
    input.profile,
    input.blocks,
    input.habits,
    weekday,
    input.dateKey,
  );
  const selection = selectTasks(input.goals, input.dateKey);
  const { items, budgetMinutes } = fitIntoSlots(selection.picked, freeSlots, input.profile);

  // The fitter should never produce an invalid plan; if it does, refuse to send it.
  const check = validatePlan(items, freeSlots, budgetMinutes);
  if (!check.ok) throw new PlannerError(check.errors);

  const notes: PlanNote[] = [...selection.notes];
  if (freeSlots.length === 0 && selection.picked.length > 0) notes.push({ code: "no_free_time" });
  else if (items.length < selection.picked.length) {
    notes.push({ code: "fewer_items", planned: items.length, wanted: selection.picked.length });
  }

  const habitsToday = input.habits
    .filter((h) => h.weekdays.includes(weekday))
    .sort((a, b) => (a.minute ?? 9999) - (b.minute ?? 9999));

  return {
    dateKey: input.dateKey,
    weekday,
    items,
    freeSlots,
    freeMinutes: totalMinutes(freeSlots),
    budgetMinutes,
    habitsToday,
    notes,
    scheduleStyle:
      items.length === 0 ? "none" : items.some((i) => i.inFocusWindow) ? "focus" : "free",
  };
}
