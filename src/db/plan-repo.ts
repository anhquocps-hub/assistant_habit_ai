/** Drizzle implementation of PlanRepo. Every query filters by user (docs/03 §7). */
import { and, asc, eq, inArray, isNotNull, isNull, lt, max, ne, sql } from "drizzle-orm";
import { shouldCloseDay } from "@/bot/close-day";
import { transitionTask } from "@/bot/item-transition";
import type { EveningDue, PlanRef, PlanRepo, PlanToClose, DueUser } from "@/bot/plan-repo";
import type { EveningMessageView } from "@/copy/evening-message";
import type { MorningMessageView } from "@/copy/morning-message";
import type { Slot } from "@/lib/callback-data";
import type { DayHabit } from "@/lib/habits";
import {
  addDaysToDateKey,
  daysBetween,
  isWithinWindow,
  toDateKey,
  toMinuteOfDay,
  weekdayOfDateKey,
  type Weekday,
} from "@/lib/time";
import { SESSION_BREAK_MINUTES } from "@/planner/fit";
import type { PlannerGoal, SessionMinutes } from "@/planner/types";
import type { getDb } from "./client";
import {
  blocks,
  dailyPlans,
  goals,
  habitLogs,
  habits,
  planItems,
  profiles,
  tasks,
  users,
} from "./schema";

type Db = ReturnType<typeof getDb>;

export function createPlanRepo(db: Db): PlanRepo {
  const repo: PlanRepo = {
    async findUsersDueForMorning(now, windowMinutes) {
      const rows = await db
        .select({
          userId: users.id,
          chatId: users.telegramChatId,
          timeZone: users.timeZone,
          morningMinute: profiles.morningMessageMinute,
        })
        .from(users)
        .innerJoin(profiles, eq(profiles.userId, users.id))
        .where(isNotNull(users.telegramChatId));

      const due: DueUser[] = [];
      for (const r of rows) {
        if (!isWithinWindow(toMinuteOfDay(now, r.timeZone), r.morningMinute, windowMinutes))
          continue;
        const dateKey = toDateKey(now, r.timeZone);
        const existing = await db
          .select({ id: dailyPlans.id })
          .from(dailyPlans)
          .where(and(eq(dailyPlans.userId, r.userId), eq(dailyPlans.day, dateKey)))
          .limit(1);
        if (existing.length === 0) {
          due.push({ userId: r.userId, chatId: r.chatId!, timeZone: r.timeZone, dateKey });
        }
      }
      return due;
    },

    async loadPlannerInput(userId, dateKey, timeZone) {
      const [profile] = await db.select().from(profiles).where(eq(profiles.userId, userId));
      if (!profile) throw new Error("profile not found");

      const [blockRows, habitRows, goalRows] = await Promise.all([
        db.select().from(blocks).where(eq(blocks.userId, userId)),
        db
          .select()
          .from(habits)
          .where(
            and(eq(habits.userId, userId), eq(habits.status, "active"), isNull(habits.deletedAt)),
          ),
        db
          .select()
          .from(goals)
          .where(
            and(
              eq(goals.userId, userId),
              eq(goals.status, "active"),
              isNull(goals.deletedAt),
              isNotNull(goals.priority),
            ),
          ),
      ]);

      const goalIds = goalRows.map((g) => g.id);
      const taskRows = goalIds.length
        ? await db
            .select()
            .from(tasks)
            .where(and(inArray(tasks.goalId, goalIds), isNull(tasks.deletedAt)))
            .orderBy(asc(tasks.position))
        : [];

      // Last day each goal had a task planned (before today).
      const lastPlanned = goalIds.length
        ? await db
            .select({ goalId: tasks.goalId, lastDay: max(dailyPlans.day) })
            .from(planItems)
            .innerJoin(dailyPlans, eq(dailyPlans.id, planItems.dailyPlanId))
            .innerJoin(tasks, eq(tasks.id, planItems.taskId))
            .where(
              and(
                eq(planItems.userId, userId),
                inArray(tasks.goalId, goalIds),
                lt(dailyPlans.day, dateKey),
              ),
            )
            .groupBy(tasks.goalId)
        : [];
      const lastByGoal = new Map(lastPlanned.map((r) => [r.goalId, r.lastDay]));

      const plannerGoals: PlannerGoal[] = goalRows.map((g) => {
        const own = taskRows.filter((t) => t.goalId === g.id && t.status !== "dropped");
        const last = lastByGoal.get(g.id);
        return {
          id: g.id,
          title: g.title,
          priority: g.priority as 1 | 2 | 3,
          startDate: toDateKey(g.createdAt, timeZone),
          deadline: g.deadline,
          pendingTasks: own
            .filter((t) => t.status === "pending" && t.remainingMinutes > 0)
            .map((t) => ({
              id: t.id,
              title: t.title,
              estimatedMinutes: t.estimatedMinutes,
              remainingMinutes: t.remainingMinutes,
              position: t.position,
              postponeCount: t.postponeCount,
            })),
          totalMinutes: own.reduce((s, t) => s + t.estimatedMinutes, 0),
          doneMinutes: own.reduce((s, t) => s + (t.estimatedMinutes - t.remainingMinutes), 0),
          daysSinceLastPlanned: last ? daysBetween(last, dateKey) : null,
        };
      });

      return {
        input: {
          dateKey,
          profile: {
            wakeMinute: profile.wakeMinute,
            sleepMinute: profile.sleepMinute,
            focusStartMinute: profile.focusStartMinute,
            focusEndMinute: profile.focusEndMinute,
            sessionMinutes: profile.sessionMinutes as SessionMinutes,
          },
          blocks: blockRows.map((b) => ({
            weekday: b.weekday as Weekday,
            startMinute: b.startMinute,
            endMinute: b.endMinute,
            repeatWeeks: b.repeatWeeks,
            anchorDate: b.anchorDate,
          })),
          habits: habitRows.map((h) => ({
            id: h.id,
            title: h.title,
            minute: h.minute,
            durationMinutes: h.durationMinutes,
            weekdays: h.weekdays as Weekday[],
          })),
          goals: plannerGoals,
        },
        sessionMinutes: profile.sessionMinutes,
        goalTitles: Object.fromEntries(goalRows.map((g) => [g.id, g.title])),
        taskTitles: Object.fromEntries(taskRows.map((t) => [t.id, t.title])),
      };
    },

    async createDailyPlan({ userId, dateKey, footer, items }) {
      return db.transaction(async (tx) => {
        const [plan] = await tx
          .insert(dailyPlans)
          .values({ userId, day: dateKey, status: "sent", scheduleNote: footer })
          .onConflictDoNothing({ target: [dailyPlans.userId, dailyPlans.day] })
          .returning({ id: dailyPlans.id });
        if (!plan) return null;
        if (items.length > 0) {
          await tx.insert(planItems).values(
            items.map((i) => ({
              userId,
              dailyPlanId: plan.id,
              taskId: i.taskId,
              slot: i.slot,
              startMinute: i.startMinute,
              minutes: i.minutes,
              sessions: i.sessions,
              reason: i.reason,
            })),
          );
        }
        return plan.id;
      });
    },

    async deleteDailyPlan(planId) {
      await db.delete(dailyPlans).where(eq(dailyPlans.id, planId));
    },

    async setMorningMessage(planId, messageId, sentAt) {
      await db
        .update(dailyPlans)
        .set({ morningMessageId: messageId, morningSentAt: sentAt })
        .where(eq(dailyPlans.id, planId));
    },

    async findPlanByChatAndDay(chatId, dateKey) {
      const [row] = await db
        .select({
          planId: dailyPlans.id,
          userId: dailyPlans.userId,
          status: dailyPlans.status,
          morningMessageId: dailyPlans.morningMessageId,
          eveningMessageId: dailyPlans.eveningMessageId,
          eveningSentAt: dailyPlans.eveningSentAt,
        })
        .from(dailyPlans)
        .innerJoin(users, eq(users.id, dailyPlans.userId))
        .where(and(eq(users.telegramChatId, chatId), eq(dailyPlans.day, dateKey)))
        .limit(1);
      if (!row) return null;
      const { eveningSentAt, ...rest } = row;
      return { ...rest, morningLocked: eveningSentAt != null } satisfies PlanRef;
    },

    async hasPlan(userId, dateKey) {
      const rows = await db
        .select({ id: dailyPlans.id })
        .from(dailyPlans)
        .where(and(eq(dailyPlans.userId, userId), eq(dailyPlans.day, dateKey)))
        .limit(1);
      return rows.length > 0;
    },

    async setItemStatus(planId, slot, target) {
      return db.transaction(async (tx) => {
        // Row locks keep two quick presses from both applying.
        const [item] = await tx
          .select()
          .from(planItems)
          .where(and(eq(planItems.dailyPlanId, planId), eq(planItems.slot, slot)))
          .for("update");
        if (!item) return "not_found";
        if (item.status === target) return "unchanged";

        const [task] = await tx
          .select()
          .from(tasks)
          .where(and(eq(tasks.id, item.taskId), eq(tasks.userId, item.userId)))
          .for("update");
        if (!task) return "not_found";

        const next = transitionTask(task, item.minutes, item.status, target);
        await tx.update(planItems).set({ status: target }).where(eq(planItems.id, item.id));
        await tx
          .update(tasks)
          .set({
            remainingMinutes: next.remainingMinutes,
            postponeCount: next.postponeCount,
            status: next.status,
          })
          .where(eq(tasks.id, task.id));
        return "changed";
      });
    },

    async findUsersDueForEvening(now, windowMinutes) {
      const rows = await db
        .select({
          userId: users.id,
          chatId: users.telegramChatId,
          timeZone: users.timeZone,
          eveningMinute: profiles.eveningMessageMinute,
        })
        .from(users)
        .innerJoin(profiles, eq(profiles.userId, users.id))
        .where(isNotNull(users.telegramChatId));

      const due: EveningDue[] = [];
      for (const r of rows) {
        if (!isWithinWindow(toMinuteOfDay(now, r.timeZone), r.eveningMinute, windowMinutes))
          continue;
        const dateKey = toDateKey(now, r.timeZone);
        const [plan] = await db
          .select({ id: dailyPlans.id, morningMessageId: dailyPlans.morningMessageId })
          .from(dailyPlans)
          .where(
            and(
              eq(dailyPlans.userId, r.userId),
              eq(dailyPlans.day, dateKey),
              eq(dailyPlans.status, "sent"),
              isNull(dailyPlans.eveningSentAt),
            ),
          )
          .limit(1);
        if (plan) {
          due.push({
            userId: r.userId,
            chatId: r.chatId!,
            dateKey,
            planId: plan.id,
            morningMessageId: plan.morningMessageId,
          });
        }
      }
      return due;
    },

    async claimEvening(planId, now) {
      const rows = await db
        .update(dailyPlans)
        .set({ eveningSentAt: now })
        .where(
          and(
            eq(dailyPlans.id, planId),
            eq(dailyPlans.status, "sent"),
            isNull(dailyPlans.eveningSentAt),
          ),
        )
        .returning({ id: dailyPlans.id });
      return rows.length > 0;
    },

    async releaseEvening(planId) {
      await db
        .update(dailyPlans)
        .set({ eveningSentAt: null, eveningMessageId: null })
        .where(eq(dailyPlans.id, planId));
    },

    async setEveningMessage(planId, messageId) {
      await db
        .update(dailyPlans)
        .set({ eveningMessageId: messageId })
        .where(eq(dailyPlans.id, planId));
    },

    async loadEveningView(planId): Promise<EveningMessageView> {
      const [plan] = await db.select().from(dailyPlans).where(eq(dailyPlans.id, planId));
      if (!plan) throw new Error("plan not found");
      const [itemRows, day] = await Promise.all([
        loadItems(planId, plan.userId),
        repo.loadDayHabits(plan.userId, plan.day),
      ]);
      return {
        dateKey: plan.day,
        items: itemRows.map((r) => ({
          slot: r.slot as Slot,
          startMinute: r.startMinute,
          spanMinutes: spanOf(r),
          title: r.title,
          goalTitle: r.goalTitle,
          status: r.status,
        })),
        habits: day.habits,
        eveningMinute: day.eveningMinute,
        locked: plan.status === "closed",
      };
    },

    async loadDayHabits(userId, dateKey) {
      const weekday = weekdayOfDateKey(dateKey);
      const [[profile], rows] = await Promise.all([
        db
          .select({ eveningMinute: profiles.eveningMessageMinute })
          .from(profiles)
          .where(eq(profiles.userId, userId)),
        db
          .select({
            habitId: habits.id,
            title: habits.title,
            minute: habits.minute,
            chainKey: habits.chainKey,
            logId: habitLogs.id,
            logStatus: habitLogs.status,
          })
          .from(habits)
          .leftJoin(habitLogs, and(eq(habitLogs.habitId, habits.id), eq(habitLogs.day, dateKey)))
          .where(
            and(
              eq(habits.userId, userId),
              eq(habits.status, "active"),
              isNull(habits.deletedAt),
              sql`${weekday} = any(${habits.weekdays})`,
            ),
          )
          .orderBy(asc(habits.position)),
      ]);
      if (!profile) throw new Error("profile not found");
      return {
        eveningMinute: profile.eveningMinute,
        habits: rows.map((r): DayHabit => ({
          habitId: r.habitId,
          title: r.title,
          minute: r.minute,
          chainKey: r.chainKey,
          logId: r.logId,
          done: r.logStatus === "done",
        })),
      };
    },

    async ensureHabitLogs(userId, dateKey, habitIds) {
      if (habitIds.length === 0) return;
      await db
        .insert(habitLogs)
        .values(habitIds.map((habitId) => ({ userId, habitId, day: dateKey })))
        .onConflictDoNothing({ target: [habitLogs.habitId, habitLogs.day] });
    },

    async findHabitLog(chatId, logId) {
      const [row] = await db
        .select({ logId: habitLogs.id, userId: habitLogs.userId, dateKey: habitLogs.day })
        .from(habitLogs)
        .innerJoin(users, eq(users.id, habitLogs.userId))
        .where(and(eq(users.telegramChatId, chatId), eq(habitLogs.id, logId)))
        .limit(1);
      return row ?? null;
    },

    async setHabitLog(logId, done) {
      const target = done ? "done" : "unknown";
      const changed = await db
        .update(habitLogs)
        .set({ status: target })
        .where(and(eq(habitLogs.id, logId), ne(habitLogs.status, target)))
        .returning({ id: habitLogs.id });
      if (changed.length > 0) return "changed";
      const exists = await db
        .select({ id: habitLogs.id })
        .from(habitLogs)
        .where(eq(habitLogs.id, logId));
      return exists.length > 0 ? "unchanged" : "not_found";
    },

    async findPlansToClose(now, morningWindowMinutes) {
      const rows = await db
        .select({
          planId: dailyPlans.id,
          userId: dailyPlans.userId,
          dateKey: dailyPlans.day,
          morningMessageId: dailyPlans.morningMessageId,
          eveningMessageId: dailyPlans.eveningMessageId,
          eveningSentAt: dailyPlans.eveningSentAt,
          chatId: users.telegramChatId,
          timeZone: users.timeZone,
          morningMinute: profiles.morningMessageMinute,
        })
        .from(dailyPlans)
        .innerJoin(users, eq(users.id, dailyPlans.userId))
        .leftJoin(profiles, eq(profiles.userId, users.id))
        .where(eq(dailyPlans.status, "sent"));

      const out: PlanToClose[] = [];
      for (const r of rows) {
        const today = toDateKey(now, r.timeZone);
        if (r.dateKey >= today) continue;
        const [todayPlan] = await db
          .select({ morningSentAt: dailyPlans.morningSentAt })
          .from(dailyPlans)
          .where(and(eq(dailyPlans.userId, r.userId), eq(dailyPlans.day, today)))
          .limit(1);
        const close = shouldCloseDay({
          planDay: r.dateKey,
          today,
          nowMinute: toMinuteOfDay(now, r.timeZone),
          morningMinute: r.morningMinute,
          todayMorningSent: todayPlan?.morningSentAt != null,
          windowMinutes: morningWindowMinutes,
        });
        if (!close) continue;
        out.push({
          planId: r.planId,
          chatId: r.chatId,
          dateKey: r.dateKey,
          morningMessageId: r.morningMessageId,
          eveningMessageId: r.eveningMessageId,
          eveningSent: r.eveningSentAt != null,
        });
      }
      return out;
    },

    async closePlan(planId) {
      return db.transaction(async (tx) => {
        const closed = await tx
          .update(dailyPlans)
          .set({ status: "closed" })
          .where(and(eq(dailyPlans.id, planId), eq(dailyPlans.status, "sent")))
          .returning({ id: dailyPlans.id });
        if (closed.length === 0) return false;
        // Never "dropped": a press nobody made is "unknown" (docs/01 §8).
        await tx
          .update(planItems)
          .set({ status: "unknown" })
          .where(and(eq(planItems.dailyPlanId, planId), eq(planItems.status, "pending")));
        return true;
      });
    },

    async loadMorningView(planId): Promise<MorningMessageView> {
      const [plan] = await db.select().from(dailyPlans).where(eq(dailyPlans.id, planId));
      if (!plan) throw new Error("plan not found");

      // Items, habits and yesterday's late habits are independent: fetch them in parallel.
      const weekday = weekdayOfDateKey(plan.day);
      const yesterdayKey = addDaysToDateKey(plan.day, -1);
      const [itemRows, habitRows, yesterday] = await Promise.all([
        loadItems(planId, plan.userId),
        db
          .select({ title: habits.title, minute: habits.minute })
          .from(habits)
          .where(
            and(
              eq(habits.userId, plan.userId),
              eq(habits.status, "active"),
              isNull(habits.deletedAt),
              sql`${weekday} = any(${habits.weekdays})`,
            ),
          )
          .orderBy(sql`${habits.minute} asc nulls last`),
        repo.loadDayHabits(plan.userId, yesterdayKey),
      ]);

      return {
        dateKey: plan.day,
        footer: plan.scheduleNote ?? "",
        habits: habitRows,
        items: itemRows.map((r) => ({
          slot: r.slot as Slot,
          startMinute: r.startMinute,
          minutes: r.minutes,
          sessions: r.sessions,
          spanMinutes: spanOf(r),
          title: r.title,
          goalTitle: r.goalTitle,
          reasonText: r.reason,
          isPartial: r.minutes < r.estimated,
          done: r.status === "done",
        })),
        yesterday: { dateKey: yesterdayKey, ...yesterday },
        locked: plan.eveningSentAt != null,
      };
    },
  };

  function loadItems(planId: string, userId: string) {
    return db
      .select({
        slot: planItems.slot,
        startMinute: planItems.startMinute,
        minutes: planItems.minutes,
        sessions: planItems.sessions,
        status: planItems.status,
        reason: planItems.reason,
        title: tasks.title,
        estimated: tasks.estimatedMinutes,
        goalTitle: goals.title,
      })
      .from(planItems)
      .innerJoin(tasks, eq(tasks.id, planItems.taskId))
      .innerJoin(goals, eq(goals.id, tasks.goalId))
      .where(and(eq(planItems.dailyPlanId, planId), eq(planItems.userId, userId)))
      .orderBy(asc(planItems.slot));
  }

  return repo;
}

function spanOf(r: { minutes: number; sessions: number }): number {
  return r.minutes + (r.sessions - 1) * SESSION_BREAK_MINUTES;
}
