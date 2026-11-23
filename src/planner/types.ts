/**
 * Planner input/output types. Plain data only: minutes since 00:00, date keys "YYYY-MM-DD".
 * The planner never touches the DB, Telegram or AI (docs/03 §2), and returns codes rather than
 * user-facing text; src/copy turns codes into Vietnamese.
 */
import type { Weekday } from "@/lib/time";

export type SessionMinutes = 25 | 50 | 90;

export interface PlannerProfile {
  wakeMinute: number;
  sleepMinute: number;
  focusStartMinute: number | null;
  focusEndMinute: number | null;
  sessionMinutes: SessionMinutes;
}

export interface BusyBlock {
  weekday: Weekday;
  startMinute: number;
  endMinute: number;
  /** 1 (default) = every week, 2 or 3 = every 2 or 3 weeks starting from anchorDate's week. */
  repeatWeeks?: number;
  anchorDate?: string | null;
}

export interface PlannerHabit {
  id: string;
  title: string;
  /** Time of day, or null for habits without a fixed time. */
  minute: number | null;
  durationMinutes: number;
  weekdays: Weekday[];
}

export interface PlannerTask {
  id: string;
  title: string;
  estimatedMinutes: number;
  remainingMinutes: number;
  position: number;
  postponeCount: number;
}

export interface PlannerGoal {
  id: string;
  title: string;
  priority: 1 | 2 | 3;
  /** Date key the goal started (used for expected progress). */
  startDate: string;
  deadline: string;
  /** Pending tasks, ordered by position. The first one is the goal's candidate. */
  pendingTasks: PlannerTask[];
  /** Sum of estimated minutes of all non-dropped tasks. */
  totalMinutes: number;
  /** Minutes already done across all non-dropped tasks. */
  doneMinutes: number;
  /** Days since a task of this goal was last planned, or null if never. */
  daysSinceLastPlanned: number | null;
}

export interface Slot {
  start: number;
  end: number;
}

/** Why a task was picked; rendered to text by src/copy. */
export interface PickReason {
  priority: 1 | 2 | 3;
  daysLeft: number;
  /** Percentage points behind the expected progress (0 when on track). */
  behindPct: number;
  postponeCount: number;
  /** True when the goal was not planned for NEGLECT_DAYS days. */
  neglected: boolean;
}

export interface Candidate {
  task: PlannerTask;
  goal: PlannerGoal;
  score: number;
  reason: PickReason;
  /** 0 = the goal's first pending task, 1 = second. */
  rankInGoal: number;
}

export interface PlannedItem {
  /** 1..3 in time order: the number shown in the message and in callback_data. */
  slot: 1 | 2 | 3;
  taskId: string;
  goalId: string;
  startMinute: number;
  /** Work minutes (breaks not included). */
  minutes: number;
  /** Number of work sessions the minutes are split into. */
  sessions: number;
  /** Wall-clock length: work + breaks between sessions. The item ends at startMinute + spanMinutes. */
  spanMinutes: number;
  /** True when only part of the task fits today (time-boxed). */
  isPartial: boolean;
  inFocusWindow: boolean;
  reason: PickReason;
}

export type PlanNote =
  | { code: "no_free_time" }
  | { code: "fewer_items"; planned: number; wanted: number }
  | { code: "no_tasks" }
  | { code: "deadline_passed"; goalId: string };

export interface DailyPlanResult {
  dateKey: string;
  weekday: Weekday;
  items: PlannedItem[];
  freeSlots: Slot[];
  freeMinutes: number;
  budgetMinutes: number;
  habitsToday: PlannerHabit[];
  notes: PlanNote[];
  /** "focus" when at least one item sits in the focus window, otherwise "free". */
  scheduleStyle: "focus" | "free" | "none";
}
