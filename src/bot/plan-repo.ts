/**
 * What the bot needs from storage. The real implementation is src/db/plan-repo.ts;
 * tests use an in-memory fake, so bot logic is tested without a database.
 */
import type { MorningMessageView } from "@/copy/morning-message";
import type { PlannerInput } from "@/planner/build";

export interface DueUser {
  userId: string;
  chatId: string;
  timeZone: string;
  /** The user's local date when the check ran. */
  dateKey: string;
}

export interface LoadedPlannerInput {
  input: PlannerInput;
  sessionMinutes: number;
  goalTitles: Record<string, string>;
  taskTitles: Record<string, string>;
}

export interface NewPlanItem {
  slot: 1 | 2 | 3;
  taskId: string;
  startMinute: number;
  minutes: number;
  sessions: number;
  reason: string;
}

export interface PlanRef {
  planId: string;
  userId: string;
  status: "sent" | "closed";
  morningMessageId: string | null;
}

export type SetDoneResult = "changed" | "unchanged" | "not_found";

export interface PlanRepo {
  /** Linked users whose morning time is within the send window and who have no plan today. */
  findUsersDueForMorning(now: Date, windowMinutes: number): Promise<DueUser[]>;
  loadPlannerInput(userId: string, dateKey: string, timeZone: string): Promise<LoadedPlannerInput>;
  /** Returns the new plan id, or null if a plan for that day already exists. */
  createDailyPlan(args: {
    userId: string;
    dateKey: string;
    footer: string;
    items: NewPlanItem[];
  }): Promise<string | null>;
  deleteDailyPlan(planId: string): Promise<void>;
  setMorningMessage(planId: string, messageId: string, sentAt: Date): Promise<void>;
  findPlanByChatAndDay(chatId: string, dateKey: string): Promise<PlanRef | null>;
  /** Sets one item to done (true) or back to pending (false); adjusts the task's remaining minutes. */
  setItemDone(planId: string, slot: 1 | 2 | 3, done: boolean): Promise<SetDoneResult>;
  loadMorningView(planId: string): Promise<MorningMessageView>;
}
