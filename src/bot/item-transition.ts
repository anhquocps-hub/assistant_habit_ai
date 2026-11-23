/**
 * What happens to a task when one of its plan items changes status (docs/giaidoan4.md §3.2).
 * Pure, shared by the Drizzle repo and the in-memory fake so both behave the same.
 */
export type PlanItemStatus = "pending" | "done" | "postponed" | "dropped" | "unknown";
/** Statuses a user can set by pressing a button. */
export type PlanItemTarget = "pending" | "done" | "postponed" | "dropped";

export interface TaskState {
  estimatedMinutes: number;
  remainingMinutes: number;
  postponeCount: number;
  status: "pending" | "done" | "dropped";
}

/**
 * Leaves `from`, then enters `to`:
 * - done takes the item's minutes off the task (decision #9), leaving done gives them back;
 * - postponed counts once while the item stays postponed, so changing your mind never piles up;
 * - dropped removes the task from the roadmap (decision 1b), leaving dropped restores it.
 */
export function transitionTask(
  task: TaskState,
  itemMinutes: number,
  from: PlanItemStatus,
  to: PlanItemTarget,
): TaskState {
  let remaining = task.remainingMinutes;
  let postpones = task.postponeCount;

  if (from === "done") remaining = Math.min(task.estimatedMinutes, remaining + itemMinutes);
  if (from === "postponed") postpones = Math.max(0, postpones - 1);

  if (to === "done") remaining = Math.max(0, remaining - itemMinutes);
  if (to === "postponed") postpones += 1;

  return {
    estimatedMinutes: task.estimatedMinutes,
    remainingMinutes: remaining,
    postponeCount: postpones,
    status: to === "dropped" ? "dropped" : remaining === 0 ? "done" : "pending",
  };
}
