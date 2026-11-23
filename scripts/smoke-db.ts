/**
 * Smoke test of the real DB queries (src/db/plan-repo.ts) against DATABASE_URL.
 * Creates a temporary user, runs a whole day (plan, tick, evening, habits, postpone, drop,
 * close), then deletes it. Sends nothing to Telegram.
 *
 *   npx tsx scripts/smoke-db.ts
 */
import { randomUUID } from "node:crypto";
import { config } from "dotenv";
import { eq } from "drizzle-orm";
import { renderEveningMessage } from "../src/copy/evening-message";
import { renderFooter, renderMorningMessage, renderReason } from "../src/copy/morning-message";
import { getDb } from "../src/db/client";
import { createPlanRepo } from "../src/db/plan-repo";
import { blocks, goals, habits, profiles, tasks, users } from "../src/db/schema";
import { addDaysToDateKey, parseHHmm, toDateKey, zonedToInstant } from "../src/lib/time";
import { buildDailyPlan } from "../src/planner/build";

config({ path: [".env.local", ".env"], quiet: true });

const TZ = "Asia/Ho_Chi_Minh";

function check(cond: unknown, label: string) {
  if (!cond) throw new Error(`FAILED: ${label}`);
  console.log(`  ✓ ${label}`);
}

async function main() {
  const db = getDb();
  const repo = createPlanRepo(db);
  const userId = randomUUID();
  const chatId = `smoke-${Date.now()}`;
  const today = toDateKey(new Date(), TZ);

  try {
    await db
      .insert(users)
      .values({ id: userId, email: `${chatId}@smoke.local`, telegramChatId: chatId, timeZone: TZ });
    await db.insert(profiles).values({
      userId,
      wakeMinute: parseHHmm("06:00"),
      sleepMinute: parseHHmm("23:00"),
      morningMessageMinute: parseHHmm("06:30"),
      eveningMessageMinute: parseHHmm("21:30"),
      focusStartMinute: parseHHmm("07:00"),
      focusEndMinute: parseHHmm("11:00"),
      sessionMinutes: 50,
    });
    await db
      .insert(blocks)
      .values({ userId, weekday: 0, startMinute: 780, endMinute: 1020, title: "Học" });
    await db.insert(habits).values({
      userId,
      title: "Đọc sách",
      minute: 1260,
      durationMinutes: 20,
      weekdays: [0, 1, 2, 3, 4, 5, 6],
      position: 0,
    });
    const [g1] = await db
      .insert(goals)
      .values({ userId, title: "IELTS", deadline: "2027-03-16", priority: 1, status: "active" })
      .returning();
    const [g2] = await db
      .insert(goals)
      .values({ userId, title: "Đồ án", deadline: "2027-01-22", priority: 2, status: "active" })
      .returning();
    await db.insert(tasks).values([
      {
        userId,
        goalId: g1!.id,
        title: "Viết Task 2",
        estimatedMinutes: 60,
        remainingMinutes: 60,
        position: 0,
      },
      {
        userId,
        goalId: g1!.id,
        title: "Nghe 1 đề",
        estimatedMinutes: 50,
        remainingMinutes: 50,
        position: 1,
      },
      {
        userId,
        goalId: g2!.id,
        title: "Viết chương 3",
        estimatedMinutes: 120,
        remainingMinutes: 120,
        position: 0,
      },
    ]);
    console.log("Đã tạo người dùng thử tạm thời.");

    const due = await repo.findUsersDueForMorning(
      zonedToInstant(today, parseHHmm("06:40"), TZ),
      30,
    );
    check(
      due.some((u) => u.userId === userId && u.dateKey === today),
      "findUsersDueForMorning: đến giờ thì có trong danh sách",
    );
    const notDue = await repo.findUsersDueForMorning(
      zonedToInstant(today, parseHHmm("08:00"), TZ),
      30,
    );
    check(
      !notDue.some((u) => u.userId === userId),
      "findUsersDueForMorning: quá cửa sổ 30 phút thì không",
    );

    const loaded = await repo.loadPlannerInput(userId, today, TZ);
    check(loaded.input.goals.length === 2, "loadPlannerInput: đọc đủ 2 mục tiêu");
    const plan = buildDailyPlan(loaded.input);
    check(plan.items.length > 0, `buildDailyPlan: xếp được ${plan.items.length} việc`);

    const planId = await repo.createDailyPlan({
      userId,
      dateKey: today,
      footer: renderFooter(plan, loaded.sessionMinutes, loaded.goalTitles),
      items: plan.items.map((i) => ({
        slot: i.slot,
        taskId: i.taskId,
        startMinute: i.startMinute,
        minutes: i.minutes,
        sessions: i.sessions,
        reason: renderReason(i.reason),
      })),
    });
    check(planId, "createDailyPlan: ghi được kế hoạch");
    const again = await repo.createDailyPlan({ userId, dateKey: today, footer: "", items: [] });
    check(again === null, "createDailyPlan: lần thứ hai cùng ngày bị chặn (không gửi trùng)");

    await repo.setMorningMessage(planId!, "4242", new Date());
    const ref = await repo.findPlanByChatAndDay(chatId, today);
    check(ref?.morningMessageId === "4242", "findPlanByChatAndDay: tìm thấy theo chat id");
    check(
      (await repo.findPlanByChatAndDay("someone-else", today)) === null,
      "findPlanByChatAndDay: người lạ không thấy",
    );

    const item = plan.items[0]!;
    const taskRow = async (id = item.taskId) =>
      (await db.select().from(tasks).where(eq(tasks.id, id)))[0]!;
    const before = (await taskRow()).remainingMinutes;
    check(
      (await repo.setItemStatus(planId!, item.slot, "done")) === "changed",
      "setItemStatus: tick",
    );
    check(
      (await repo.setItemStatus(planId!, item.slot, "done")) === "unchanged",
      "setItemStatus: tick lần hai không đổi gì",
    );
    const afterTick = (await taskRow()).remainingMinutes;
    check(
      afterTick === Math.max(0, before - item.minutes),
      `remaining_minutes giảm ${before} → ${afterTick}`,
    );

    const view = await repo.loadMorningView(planId!);
    const html = renderMorningMessage(view).html;
    check(
      view.items.find((i) => i.slot === item.slot)?.done,
      "loadMorningView: việc đã tick hiện là xong",
    );
    check(html.includes("Đọc sách"), "loadMorningView: có thói quen hôm nay");
    check(!view.locked, "loadMorningView: tin sáng chưa khóa");

    check(
      (await repo.setItemStatus(planId!, item.slot, "pending")) === "changed",
      "setItemStatus: bỏ tick",
    );
    check((await taskRow()).remainingMinutes === before, "remaining_minutes trả về như cũ");
    if (plan.items.length < 3) {
      check(
        (await repo.setItemStatus(planId!, 3, "done")) === "not_found",
        "setItemStatus: việc không có trong kế hoạch",
      );
    }

    // ---- Evening (phase 4)
    const evening = zonedToInstant(today, parseHHmm("21:40"), TZ);
    check(
      (await repo.findUsersDueForEvening(evening, 30)).some(
        (u) => u.planId === planId && u.morningMessageId === "4242",
      ),
      "findUsersDueForEvening: đến giờ tin tối thì có",
    );
    check(await repo.claimEvening(planId!, evening), "claimEvening: lần đầu được");
    check(!(await repo.claimEvening(planId!, evening)), "claimEvening: lần hai bị chặn");
    check(
      (await repo.findPlanByChatAndDay(chatId, today))?.morningLocked === true,
      "tin sáng tính là đã khóa",
    );
    check(
      !(await repo.findUsersDueForEvening(evening, 30)).some((u) => u.planId === planId),
      "findUsersDueForEvening: đã gửi thì không còn",
    );

    const day = await repo.loadDayHabits(userId, today);
    check(
      day.eveningMinute === parseHHmm("21:30") && day.habits.length === 1,
      "loadDayHabits: giờ tin tối và thói quen hôm nay",
    );
    await repo.ensureHabitLogs(userId, today, [day.habits[0]!.habitId]);
    await repo.ensureHabitLogs(userId, today, [day.habits[0]!.habitId]);
    const logId = (await repo.loadDayHabits(userId, today)).habits[0]!.logId;
    check(logId, "ensureHabitLogs: tạo dòng nhật ký, gọi hai lần không lỗi");
    check((await repo.findHabitLog(chatId, logId!))?.dateKey === today, "findHabitLog: đúng chủ");
    check(
      (await repo.findHabitLog("someone-else", logId!)) === null,
      "findHabitLog: người lạ không thấy",
    );
    check((await repo.setHabitLog(logId!, true)) === "changed", "setHabitLog: tick");
    check((await repo.setHabitLog(logId!, true)) === "unchanged", "setHabitLog: tick lần hai");

    await repo.setEveningMessage(planId!, "4343");
    await repo.setItemStatus(planId!, item.slot, "postponed");
    await repo.setItemStatus(planId!, item.slot, "done");
    await repo.setItemStatus(planId!, item.slot, "postponed");
    check((await taskRow()).postponeCount === 1, "postpone_count = 1 sau Hoãn → Xong → Hoãn");
    check((await taskRow()).remainingMinutes === before, "Hoãn không trừ phút");

    const other = plan.items[1];
    if (other) {
      await repo.setItemStatus(planId!, other.slot, "dropped");
      check((await taskRow(other.taskId)).status === "dropped", "Bỏ: task chuyển sang dropped");
      const replanned = await repo.loadPlannerInput(userId, today, TZ);
      check(
        !replanned.input.goals.some((g) => g.pendingTasks.some((t) => t.id === other.taskId)),
        "Bỏ: việc không được xếp lại",
      );
    }
    const evHtml = renderEveningMessage(await repo.loadEveningView(planId!)).html;
    check(
      evHtml.includes("Hoãn sang mai") && evHtml.includes("✓ Đọc sách"),
      "loadEveningView: thẻ trạng thái và thói quen đã tick",
    );

    // ---- Closing the day next morning
    const tomorrow = addDaysToDateKey(today, 1);
    check(
      !(await repo.findPlansToClose(zonedToInstant(tomorrow, parseHHmm("06:00"), TZ), 30)).some(
        (p) => p.planId === planId,
      ),
      "findPlansToClose: trước giờ tin sáng hôm sau thì chưa chốt",
    );
    check(
      (await repo.findPlansToClose(zonedToInstant(tomorrow, parseHHmm("07:05"), TZ), 30)).some(
        (p) => p.planId === planId && p.eveningMessageId === "4343",
      ),
      "findPlansToClose: qua khung giờ tin sáng thì chốt",
    );
    check(await repo.closePlan(planId!), "closePlan");
    check(!(await repo.closePlan(planId!)), "closePlan: lần hai không làm gì");
    const closed = await repo.loadEveningView(planId!);
    check(closed.locked, "tin tối đã khóa");
    check(
      closed.items.every((i) => i.status !== "pending"),
      `không còn pending: ${closed.items.map((i) => i.status).join(", ")}`,
    );

    console.log("\nTẤT CẢ ĐẠT.");
  } finally {
    await db.delete(users).where(eq(users.id, userId)); // cascades to everything
    console.log("Đã xóa người dùng thử.");
    process.exit(process.exitCode ?? 0);
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
