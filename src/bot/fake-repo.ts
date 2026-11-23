/** In-memory PlanRepo and MessageChannel for bot tests. Only imported by *.test.ts files. */
import { randomUUID } from "node:crypto";
import type { MessageChannel, OutgoingMessage } from "@/channels/types";
import type { EveningMessageView } from "@/copy/evening-message";
import type { MorningMessageView } from "@/copy/morning-message";
import type { DayHabit } from "@/lib/habits";
import {
  addDaysToDateKey,
  isWithinWindow,
  toDateKey,
  toMinuteOfDay,
  weekdayOfDateKey,
  type Weekday,
} from "@/lib/time";
import type { PlannerInput } from "@/planner/build";
import { SESSION_BREAK_MINUTES } from "@/planner/fit";
import { shouldCloseDay } from "./close-day";
import { transitionTask, type PlanItemStatus, type TaskState } from "./item-transition";
import type { NewPlanItem, PlanRepo } from "./plan-repo";

export interface FakeUser {
  userId: string;
  chatId: string;
  timeZone: string;
  morningMinute: number;
  eveningMinute: number;
}

export interface FakeTask extends Partial<Pick<TaskState, "postponeCount" | "status">> {
  id: string;
  title: string;
  goalTitle: string;
  estimatedMinutes: number;
  remainingMinutes: number;
}

export interface FakeHabit {
  id: string;
  title: string;
  minute: number | null;
  chainKey?: string | null;
  weekdays: Weekday[];
}

export interface FakePlan {
  id: string;
  userId: string;
  chatId: string;
  dateKey: string;
  status: "sent" | "closed";
  morningMessageId: string | null;
  eveningMessageId: string | null;
  morningSentAt: Date | null;
  eveningSentAt: Date | null;
  footer: string;
  items: (NewPlanItem & { status: PlanItemStatus })[];
}

export interface FakeHabitLog {
  id: string;
  userId: string;
  habitId: string;
  dateKey: string;
  status: "done" | "unknown";
}

export function createFakeRepo(opts: {
  users: FakeUser[];
  input: PlannerInput;
  tasks: FakeTask[];
  habits?: FakeHabit[];
}) {
  const plans: FakePlan[] = [];
  const logs: FakeHabitLog[] = [];
  const habits = opts.habits ?? [];
  const tasks = new Map(
    opts.tasks.map((t) => [
      t.id,
      { postponeCount: 0, status: "pending" as TaskState["status"], ...t },
    ]),
  );
  let seq = 0;

  const user = (userId: string) => opts.users.find((u) => u.userId === userId)!;
  const plan = (planId: string) => plans.find((p) => p.id === planId)!;

  const repo: PlanRepo = {
    async findUsersDueForMorning(now, windowMinutes) {
      return opts.users
        .filter((u) =>
          isWithinWindow(toMinuteOfDay(now, u.timeZone), u.morningMinute, windowMinutes),
        )
        .map((u) => ({ ...u, dateKey: toDateKey(now, u.timeZone) }))
        .filter((u) => !plans.some((p) => p.userId === u.userId && p.dateKey === u.dateKey))
        .map(({ userId, chatId, timeZone, dateKey }) => ({ userId, chatId, timeZone, dateKey }));
    },
    async loadPlannerInput(userId, dateKey) {
      // Like the DB: dropped tasks and finished tasks are never offered again.
      const input = structuredClone(opts.input);
      input.dateKey = dateKey;
      for (const g of input.goals) {
        g.pendingTasks = g.pendingTasks
          .map((t) => {
            const live = tasks.get(t.id);
            return live
              ? { ...t, remainingMinutes: live.remainingMinutes, postponeCount: live.postponeCount }
              : t;
          })
          .filter((t) => {
            const live = tasks.get(t.id);
            return !live || (live.status === "pending" && live.remainingMinutes > 0);
          });
      }
      return {
        input,
        sessionMinutes: opts.input.profile.sessionMinutes,
        goalTitles: {},
        taskTitles: {},
      };
    },
    async createDailyPlan({ userId, dateKey, footer, items }) {
      if (plans.some((p) => p.userId === userId && p.dateKey === dateKey)) return null;
      const id = `plan-${++seq}`;
      plans.push({
        id,
        userId,
        chatId: user(userId).chatId,
        dateKey,
        status: "sent",
        morningMessageId: null,
        eveningMessageId: null,
        morningSentAt: null,
        eveningSentAt: null,
        footer,
        items: items.map((i) => ({ ...i, status: "pending" })),
      });
      return id;
    },
    async deleteDailyPlan(planId) {
      const i = plans.findIndex((p) => p.id === planId);
      if (i >= 0) plans.splice(i, 1);
    },
    async setMorningMessage(planId, messageId, sentAt) {
      const p = plan(planId);
      p.morningMessageId = messageId;
      p.morningSentAt = sentAt;
    },
    async loadMorningView(planId): Promise<MorningMessageView> {
      const p = plan(planId);
      const weekday = weekdayOfDateKey(p.dateKey);
      const yesterdayKey = addDaysToDateKey(p.dateKey, -1);
      return {
        dateKey: p.dateKey,
        footer: p.footer,
        habits: habits
          .filter((h) => h.weekdays.includes(weekday))
          .map((h) => ({ title: h.title, minute: h.minute })),
        items: p.items.map((i) => {
          const t = tasks.get(i.taskId)!;
          return {
            slot: i.slot,
            startMinute: i.startMinute,
            minutes: i.minutes,
            sessions: i.sessions,
            spanMinutes: i.minutes + (i.sessions - 1) * SESSION_BREAK_MINUTES,
            title: t.title,
            goalTitle: t.goalTitle,
            reasonText: i.reason,
            isPartial: i.minutes < t.estimatedMinutes,
            done: i.status === "done",
          };
        }),
        yesterday: { dateKey: yesterdayKey, ...(await repo.loadDayHabits(p.userId, yesterdayKey)) },
        locked: p.eveningSentAt != null,
      };
    },

    async findPlanByChatAndDay(chatId, dateKey) {
      const p = plans.find((x) => x.chatId === chatId && x.dateKey === dateKey);
      return p
        ? {
            planId: p.id,
            userId: p.userId,
            status: p.status,
            morningMessageId: p.morningMessageId,
            eveningMessageId: p.eveningMessageId,
            morningLocked: p.eveningSentAt != null,
          }
        : null;
    },
    async hasPlan(userId, dateKey) {
      return plans.some((p) => p.userId === userId && p.dateKey === dateKey);
    },
    async setItemStatus(planId, slot, target) {
      const item = plans.find((p) => p.id === planId)?.items.find((i) => i.slot === slot);
      if (!item) return "not_found";
      if (item.status === target) return "unchanged";
      const task = tasks.get(item.taskId)!;
      Object.assign(task, transitionTask(task, item.minutes, item.status, target));
      item.status = target;
      return "changed";
    },

    async findUsersDueForEvening(now, windowMinutes) {
      return opts.users.flatMap((u) => {
        if (!isWithinWindow(toMinuteOfDay(now, u.timeZone), u.eveningMinute, windowMinutes))
          return [];
        const dateKey = toDateKey(now, u.timeZone);
        const p = plans.find(
          (x) =>
            x.userId === u.userId &&
            x.dateKey === dateKey &&
            x.status === "sent" &&
            x.eveningSentAt == null,
        );
        return p
          ? [
              {
                userId: u.userId,
                chatId: u.chatId,
                dateKey,
                planId: p.id,
                morningMessageId: p.morningMessageId,
              },
            ]
          : [];
      });
    },
    async claimEvening(planId, now) {
      const p = plan(planId);
      if (p.status !== "sent" || p.eveningSentAt) return false;
      p.eveningSentAt = now;
      return true;
    },
    async releaseEvening(planId) {
      const p = plan(planId);
      p.eveningSentAt = null;
      p.eveningMessageId = null;
    },
    async setEveningMessage(planId, messageId) {
      plan(planId).eveningMessageId = messageId;
    },
    async loadEveningView(planId): Promise<EveningMessageView> {
      const p = plan(planId);
      const day = await repo.loadDayHabits(p.userId, p.dateKey);
      return {
        dateKey: p.dateKey,
        items: p.items.map((i) => {
          const t = tasks.get(i.taskId)!;
          return {
            slot: i.slot,
            startMinute: i.startMinute,
            spanMinutes: i.minutes + (i.sessions - 1) * SESSION_BREAK_MINUTES,
            title: t.title,
            goalTitle: t.goalTitle,
            status: i.status,
          };
        }),
        habits: day.habits,
        eveningMinute: day.eveningMinute,
        locked: p.status === "closed",
      };
    },

    async loadDayHabits(userId, dateKey) {
      const weekday = weekdayOfDateKey(dateKey);
      return {
        eveningMinute: user(userId).eveningMinute,
        habits: habits
          .filter((h) => h.weekdays.includes(weekday))
          .map((h): DayHabit => {
            const log = logs.find(
              (l) => l.userId === userId && l.habitId === h.id && l.dateKey === dateKey,
            );
            return {
              habitId: h.id,
              title: h.title,
              minute: h.minute,
              chainKey: h.chainKey ?? null,
              logId: log?.id ?? null,
              done: log?.status === "done",
            };
          }),
      };
    },
    async ensureHabitLogs(userId, dateKey, habitIds) {
      for (const habitId of habitIds) {
        if (logs.some((l) => l.habitId === habitId && l.dateKey === dateKey)) continue;
        logs.push({ id: randomUUID(), userId, habitId, dateKey, status: "unknown" });
      }
    },
    async findHabitLog(chatId, logId) {
      const l = logs.find((x) => x.id === logId);
      if (!l || user(l.userId).chatId !== chatId) return null;
      return { logId: l.id, userId: l.userId, dateKey: l.dateKey };
    },
    async setHabitLog(logId, done) {
      const l = logs.find((x) => x.id === logId);
      if (!l) return "not_found";
      const target = done ? "done" : "unknown";
      if (l.status === target) return "unchanged";
      l.status = target;
      return "changed";
    },

    async findPlansToClose(now, morningWindowMinutes) {
      return plans
        .filter((p) => {
          if (p.status !== "sent") return false;
          const u = user(p.userId);
          const today = toDateKey(now, u.timeZone);
          return shouldCloseDay({
            planDay: p.dateKey,
            today,
            nowMinute: toMinuteOfDay(now, u.timeZone),
            morningMinute: u.morningMinute,
            todayMorningSent: plans.some(
              (x) => x.userId === p.userId && x.dateKey === today && x.morningSentAt != null,
            ),
            windowMinutes: morningWindowMinutes,
          });
        })
        .map((p) => ({
          planId: p.id,
          chatId: p.chatId,
          dateKey: p.dateKey,
          morningMessageId: p.morningMessageId,
          eveningMessageId: p.eveningMessageId,
          eveningSent: p.eveningSentAt != null,
        }));
    },
    async closePlan(planId) {
      const p = plan(planId);
      if (p.status !== "sent") return false;
      p.status = "closed";
      for (const i of p.items) if (i.status === "pending") i.status = "unknown";
      return true;
    },
  };

  return { repo, plans, tasks, logs };
}

export function createFakeChannel(opts: { failSend?: boolean } = {}) {
  const sent: { chatId: string; message: OutgoingMessage; messageId: string }[] = [];
  const edits: { chatId: string; messageId: string; message: OutgoingMessage }[] = [];
  const removed: { chatId: string; messageId: string }[] = [];
  let seq = 100;
  const state = { failSend: opts.failSend ?? false };
  const channel: MessageChannel = {
    async send(chatId, message) {
      if (state.failSend) throw new Error("network down");
      const messageId = String(++seq);
      sent.push({ chatId, message, messageId });
      return { messageId };
    },
    async edit(chatId, messageId, message) {
      edits.push({ chatId, messageId, message });
    },
    async removeButtons(chatId, messageId) {
      removed.push({ chatId, messageId });
    },
  };
  return { channel, sent, edits, removed, state };
}
