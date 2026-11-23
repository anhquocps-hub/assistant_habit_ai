/**
 * What the bot needs from storage. The real implementation is src/db/plan-repo.ts;
 * tests use an in-memory fake, so bot logic is tested without a database.
 */
import type { EveningMessageView } from "@/copy/evening-message";
import type { MorningMessageView } from "@/copy/morning-message";
import type { Slot } from "@/lib/callback-data";
import type { DayHabit } from "@/lib/habits";
import type { PlannerInput } from "@/planner/build";
import type { PlanItemTarget } from "./item-transition";

export interface DueUser {
  userId: string;
  chatId: string;
  timeZone: string;
  /** The user's local date when the check ran. */
  dateKey: string;
}

export interface EveningDue {
  userId: string;
  chatId: string;
  dateKey: string;
  planId: string;
  morningMessageId: string | null;
}

export interface PlanToClose {
  planId: string;
  chatId: string | null;
  dateKey: string;
  morningMessageId: string | null;
  eveningMessageId: string | null;
  eveningSent: boolean;
}

export interface LoadedPlannerInput {
  input: PlannerInput;
  sessionMinutes: number;
  goalTitles: Record<string, string>;
  taskTitles: Record<string, string>;
}

export interface NewPlanItem {
  slot: Slot;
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
  eveningMessageId: string | null;
  /** The evening message went out (or was skipped): morning buttons no longer count. */
  morningLocked: boolean;
}

export interface HabitLogRef {
  logId: string;
  userId: string;
  dateKey: string;
}

export type ChangeResult = "changed" | "unchanged" | "not_found";

export interface PlanRepo {
  // Morning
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
  loadMorningView(planId: string): Promise<MorningMessageView>;

  // Buttons
  findPlanByChatAndDay(chatId: string, dateKey: string): Promise<PlanRef | null>;
  hasPlan(userId: string, dateKey: string): Promise<boolean>;
  /**
   * Moves one item to a new status and updates its task (minutes left, postpone count,
   * dropped) with transitionTask, in one transaction with row locks.
   */
  setItemStatus(planId: string, slot: Slot, target: PlanItemTarget): Promise<ChangeResult>;

  // Evening
  /** Linked users whose evening time is within the window, with today's plan still open. */
  findUsersDueForEvening(now: Date, windowMinutes: number): Promise<EveningDue[]>;
  /** Marks the evening as sent (locks the morning). False if another run already did. */
  claimEvening(planId: string, now: Date): Promise<boolean>;
  /** Undoes claimEvening after a failed send so the next tick can retry. */
  releaseEvening(planId: string): Promise<void>;
  setEveningMessage(planId: string, messageId: string): Promise<void>;
  loadEveningView(planId: string): Promise<EveningMessageView>;

  // Habits
  loadDayHabits(
    userId: string,
    dateKey: string,
  ): Promise<{ eveningMinute: number; habits: DayHabit[] }>;
  /** Creates `unknown` log rows (no-op when they exist). */
  ensureHabitLogs(userId: string, dateKey: string, habitIds: string[]): Promise<void>;
  /** Finds a habit log owned by the user linked to this chat. */
  findHabitLog(chatId: string, logId: string): Promise<HabitLogRef | null>;
  setHabitLog(logId: string, done: boolean): Promise<ChangeResult>;

  // Closing a day
  /** Open plans of earlier days that should be closed now (docs/giaidoan4.md §8). */
  findPlansToClose(now: Date, morningWindowMinutes: number): Promise<PlanToClose[]>;
  /** pending items → unknown, plan → closed. False if it was already closed. */
  closePlan(planId: string): Promise<boolean>;
}
