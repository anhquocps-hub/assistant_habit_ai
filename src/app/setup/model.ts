/**
 * Client-side draft of the setup data, and the bridge to the real planner for the live preview.
 * Pure: runs in the browser with the same planner and message code as the bot.
 */
import type { EveningMessageView } from "@/copy/evening-message";
import { renderFooter, renderReason, type MorningMessageView } from "@/copy/morning-message";
import type { SetupData } from "@/db/setup-repo";
import type { DayHabit, HabitDraft } from "@/lib/habits";
import type { ProfileInput } from "@/lib/setup-schemas";
import { formatHHmm, parseHHmm, toDateKey, weekdayOfDateKey, type Weekday } from "@/lib/time";
import type { GridBlock } from "@/lib/week-grid";
import { buildDailyPlan, type PlannerInput } from "@/planner/build";
import type { PlannerGoal, SessionMinutes } from "@/planner/types";

export interface ProfileDraft {
  timeZone: string;
  wake: string;
  sleep: string;
  morning: string;
  evening: string;
  focusStart: string;
  focusEnd: string;
  session: SessionMinutes;
}

export interface TaskDraft {
  key: string;
  id: string | null;
  title: string;
  minutes: number;
  done: boolean;
  /** Minutes still to do as last saved; null for new tasks. */
  remaining: number | null;
  /** AI-estimated minutes, not yet edited by the user. */
  isEstimate: boolean;
  /** Dropped from the roadmap with the evening "Bỏ" button; restorable. */
  dropped?: boolean;
}

export type GoalStatus = "active" | "waiting" | "paused" | "done";

export interface GoalDraft {
  key: string;
  id: string | null;
  title: string;
  deadline: string;
  currentLevel: string;
  status: GoalStatus;
  createdAt: string;
  tasks: TaskDraft[];
}

export interface BlockDraft extends GridBlock {
  key: string;
}

export interface HabitItem extends HabitDraft {
  id: string | null;
}

export interface SetupState {
  email: string;
  profileSaved: boolean;
  profile: ProfileDraft;
  goals: GoalDraft[];
  blocks: BlockDraft[];
  habits: HabitItem[];
  telegram: SetupData["telegram"];
  apiKey: SetupData["apiKey"];
}

export const newKey = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `k${Math.random().toString(36).slice(2)}`;

const hhmm = (m: number | null) => (m == null ? "" : formatHHmm(m));

export function fromSetupData(data: SetupData): SetupState {
  const p = data.profile;
  return {
    email: data.email,
    profileSaved: p != null,
    profile: {
      timeZone: data.timeZone,
      wake: hhmm(p?.wakeMinute ?? 360),
      sleep: hhmm(p?.sleepMinute ?? 1380),
      morning: hhmm(p?.morningMessageMinute ?? 390),
      evening: hhmm(p?.eveningMessageMinute ?? 1290),
      focusStart: p ? hhmm(p.focusStartMinute) : "07:00",
      focusEnd: p ? hhmm(p.focusEndMinute) : "11:00",
      session: (p?.sessionMinutes ?? 50) as SessionMinutes,
    },
    goals: data.goals.map((g) => ({
      key: g.id,
      id: g.id,
      title: g.title,
      deadline: g.deadline,
      currentLevel: g.currentLevel,
      status: g.status,
      createdAt: g.createdAt,
      tasks: g.tasks.map((t) => ({
        key: t.id,
        id: t.id,
        title: t.title,
        minutes: t.estimatedMinutes,
        done: t.done,
        remaining: t.remainingMinutes,
        isEstimate: t.isEstimate,
        dropped: t.dropped,
      })),
    })),
    blocks: data.blocks.map((b) => ({ ...b, weekday: b.weekday as Weekday, key: newKey() })),
    habits: data.habits.map((h) => ({ ...h, weekdays: h.weekdays as Weekday[] })),
    telegram: data.telegram,
    apiKey: data.apiKey,
  };
}

const toMinute = (s: string) => (s ? parseHHmm(s) : null);

export function profileToInput(p: ProfileDraft): ProfileInput {
  return {
    timeZone: p.timeZone,
    wakeMinute: parseHHmm(p.wake),
    sleepMinute: parseHHmm(p.sleep),
    morningMessageMinute: parseHHmm(p.morning),
    eveningMessageMinute: parseHHmm(p.evening),
    focusStartMinute: toMinute(p.focusStart),
    focusEndMinute: toMinute(p.focusEnd),
    sessionMinutes: p.session,
  };
}

export const activeGoals = (s: SetupState) => s.goals.filter((g) => g.status === "active");

/** Remaining minutes as the planner would see them after saving this draft. */
export function draftRemaining(t: TaskDraft): number {
  if (t.done) return 0;
  if (t.remaining == null || t.remaining === 0) return t.minutes;
  return Math.min(t.minutes, t.remaining);
}

function safeMinute(s: string, fallback: number) {
  try {
    return s ? parseHHmm(s) : fallback;
  } catch {
    return fallback;
  }
}

export function toPlannerInput(s: SetupState, dateKey: string): PlannerInput {
  const p = s.profile;
  const goals: PlannerGoal[] = activeGoals(s).map((g, i) => {
    // Like the bot: dropped tasks are out of the roadmap.
    const live = g.tasks.filter((t) => t.title.trim() && !t.dropped);
    return {
      id: g.key,
      title: g.title || "?",
      priority: (i + 1) as 1 | 2 | 3,
      startDate: toDateKey(new Date(g.createdAt), p.timeZone),
      deadline: g.deadline || dateKey,
      pendingTasks: live
        .filter((t) => !t.done && draftRemaining(t) > 0)
        .map((t, position) => ({
          id: t.key,
          title: t.title,
          estimatedMinutes: t.minutes,
          remainingMinutes: draftRemaining(t),
          position,
          postponeCount: 0,
        })),
      totalMinutes: live.reduce((sum, t) => sum + t.minutes, 0),
      doneMinutes: live.reduce((sum, t) => sum + (t.minutes - draftRemaining(t)), 0),
      // The preview does not know the send history; treat every goal as recently planned.
      daysSinceLastPlanned: 1,
    };
  });
  const focusStart = p.focusStart && p.focusEnd ? safeMinute(p.focusStart, 0) : null;
  const focusEnd = p.focusStart && p.focusEnd ? safeMinute(p.focusEnd, 0) : null;
  return {
    dateKey,
    profile: {
      wakeMinute: safeMinute(p.wake, 360),
      sleepMinute: safeMinute(p.sleep, 1380),
      focusStartMinute:
        focusStart != null && focusEnd != null && focusEnd > focusStart ? focusStart : null,
      focusEndMinute:
        focusStart != null && focusEnd != null && focusEnd > focusStart ? focusEnd : null,
      sessionMinutes: p.session,
    },
    blocks: s.blocks
      .filter((b) => b.endMinute > b.startMinute)
      .map((b) => ({
        weekday: b.weekday,
        startMinute: b.startMinute,
        endMinute: b.endMinute,
        repeatWeeks: b.repeatWeeks,
        anchorDate: b.anchorDate,
      })),
    habits: s.habits.map((h) => ({
      id: h.key,
      title: h.title,
      minute: h.minute,
      durationMinutes: h.durationMinutes,
      weekdays: h.weekdays,
    })),
    goals,
  };
}

export interface Preview {
  view: MorningMessageView;
  /** The same day's evening message, every item still "Chưa báo". */
  evening: EveningMessageView;
  /** Planned items for the week grid overlay: goal index (0..2) for the colour. */
  overlay: { slot: number; goalIndex: number; startMinute: number; spanMinutes: number }[];
}

/** Goal colour index (0..2) of each planned slot, for the preview's number circles. */
export function goalIndexBySlot(p: Preview): Record<number, number> {
  return Object.fromEntries(p.overlay.map((o) => [o.slot, o.goalIndex]));
}

export function buildPreview(s: SetupState, dateKey: string): Preview {
  const input = toPlannerInput(s, dateKey);
  const eveningMinute = safeMinute(s.profile.evening, 1290);
  const weekday = weekdayOfDateKey(dateKey);
  const dayHabits: DayHabit[] = s.habits
    .filter((h) => h.weekdays.includes(weekday))
    .map((h) => ({
      habitId: h.key,
      title: h.title,
      minute: h.minute,
      chainKey: h.chainKey,
      logId: null,
      done: false,
    }));
  let plan;
  try {
    plan = buildDailyPlan(input);
  } catch {
    return {
      view: { dateKey, items: [], habits: [], footer: "" },
      evening: { dateKey, items: [], habits: dayHabits, eveningMinute, locked: false },
      overlay: [],
    };
  }
  const goalIndex = new Map(input.goals.map((g, i) => [g.id, i]));
  const titles = new Map(
    activeGoals(s).flatMap((g) => g.tasks.map((t) => [t.key, t.title] as const)),
  );
  const goalTitles = Object.fromEntries(input.goals.map((g) => [g.id, g.title]));
  return {
    evening: {
      dateKey,
      eveningMinute,
      locked: false,
      habits: dayHabits,
      items: plan.items.map((i) => ({
        slot: i.slot,
        startMinute: i.startMinute,
        spanMinutes: i.spanMinutes,
        title: titles.get(i.taskId) ?? "?",
        goalTitle: goalTitles[i.goalId] ?? "?",
        status: "pending",
      })),
    },
    view: {
      dateKey,
      footer: renderFooter(plan, s.profile.session, goalTitles),
      habits: plan.habitsToday.map((h) => ({ title: h.title, minute: h.minute })),
      items: plan.items.map((i) => ({
        slot: i.slot,
        startMinute: i.startMinute,
        minutes: i.minutes,
        sessions: i.sessions,
        spanMinutes: i.spanMinutes,
        title: titles.get(i.taskId) ?? "?",
        goalTitle: goalTitles[i.goalId] ?? "?",
        reasonText: renderReason(i.reason),
        isPartial: i.isPartial,
        done: false,
      })),
    },
    overlay: plan.items.map((i) => ({
      slot: i.slot,
      goalIndex: goalIndex.get(i.goalId) ?? 0,
      startMinute: i.startMinute,
      spanMinutes: i.spanMinutes,
    })),
  };
}
