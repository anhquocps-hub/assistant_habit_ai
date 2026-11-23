/** Drizzle implementation of PlanRepo. Every query filters by user (docs/03 §7). */
import { and, asc, eq, inArray, isNotNull, isNull, lt, max, sql } from "drizzle-orm";
import type { DueUser, PlanRepo, PlanRef } from "@/bot/plan-repo";
import type { MorningMessageView } from "@/copy/morning-message";
import {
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
import { blocks, dailyPlans, goals, habits, planItems, profiles, tasks, users } from "./schema";

type Db = ReturnType<typeof getDb>;

export function createPlanRepo(db: Db): PlanRepo {
  return {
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
        })
        .from(dailyPlans)
        .innerJoin(users, eq(users.id, dailyPlans.userId))
        .where(and(eq(users.telegramChatId, chatId), eq(dailyPlans.day, dateKey)))
        .limit(1);
      return (row as PlanRef | undefined) ?? null;
    },

    async setItemDone(planId, slot, done) {
      return db.transaction(async (tx) => {
        // Row locks keep two quick presses from both applying.
        const [item] = await tx
          .select()
          .from(planItems)
          .where(and(eq(planItems.dailyPlanId, planId), eq(planItems.slot, slot)))
          .for("update");
        if (!item) return "not_found";

        const target = done ? "done" : "pending";
        if (item.status === target) return "unchanged";

        const [task] = await tx
          .select()
          .from(tasks)
          .where(and(eq(tasks.id, item.taskId), eq(tasks.userId, item.userId)))
          .for("update");
        if (!task) return "not_found";

        // Decision #9: a done (possibly time-boxed) item takes its minutes off the task.
        const remaining = done
          ? Math.max(0, task.remainingMinutes - item.minutes)
          : Math.min(task.estimatedMinutes, task.remainingMinutes + item.minutes);

        await tx.update(planItems).set({ status: target }).where(eq(planItems.id, item.id));
        await tx
          .update(tasks)
          .set({ remainingMinutes: remaining, status: remaining === 0 ? "done" : "pending" })
          .where(eq(tasks.id, task.id));
        return "changed";
      });
    },

    async loadMorningView(planId): Promise<MorningMessageView> {
      const [plan] = await db.select().from(dailyPlans).where(eq(dailyPlans.id, planId));
      if (!plan) throw new Error("plan not found");

      // Items and habits are independent: fetch them in parallel.
      const weekday = weekdayOfDateKey(plan.day);
      const [itemRows, habitRows] = await Promise.all([
        db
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
          .where(and(eq(planItems.dailyPlanId, planId), eq(planItems.userId, plan.userId)))
          .orderBy(asc(planItems.slot)),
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
      ]);

      return {
        dateKey: plan.day,
        footer: plan.scheduleNote ?? "",
        habits: habitRows,
        items: itemRows.map((r) => ({
          slot: r.slot as 1 | 2 | 3,
          startMinute: r.startMinute,
          minutes: r.minutes,
          sessions: r.sessions,
          spanMinutes: r.minutes + (r.sessions - 1) * SESSION_BREAK_MINUTES,
          title: r.title,
          goalTitle: r.goalTitle,
          reasonText: r.reason,
          isPartial: r.minutes < r.estimated,
          done: r.status === "done",
        })),
      };
    },
  };
}
