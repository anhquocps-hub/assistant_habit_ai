/**
 * Smoke test of the web setup data layer against the real DB (no browser, no Telegram):
 * account linking by email, the 4 setup steps, Telegram link codes, API key storage, deletion.
 *
 *   npx tsx scripts/smoke-setup.ts
 */
import { randomUUID } from "node:crypto";
import { config } from "dotenv";
import { eq } from "drizzle-orm";
import {
  deleteAllUserData,
  ensureAppUser,
  linkTelegramByCode,
  saveLlmKey,
  setLinkCode,
} from "../src/db/accounts";
import { proposeRoadmap } from "../src/ai/propose";
import type { GenerateResult } from "../src/ai/providers/types";
import { getDb } from "../src/db/client";
import { loadGoalForAi, loadUserKey, saveGeneration } from "../src/db/roadmap-repo";
import { createPlanRepo } from "../src/db/plan-repo";
import { llmKeys, roadmapGenerations, tasks, users } from "../src/db/schema";
import {
  loadSetup,
  saveBlocks,
  saveGoals,
  saveHabits,
  saveProfile,
  saveTasks,
} from "../src/db/setup-repo";
import { decryptSecret, encryptSecret } from "../src/lib/crypto";
import { buildDailyPlan } from "../src/planner/build";

config({ path: [".env.local", ".env"], quiet: true });

function check(cond: unknown, label: string) {
  if (!cond) throw new Error(`FAILED: ${label}`);
  console.log(`  ✓ ${label}`);
}

async function main() {
  const db = getDb();
  const tag = `smoke-${Date.now()}`;
  const email = `${tag}@smoke.local`;
  const seededId = randomUUID();
  const authId = randomUUID();
  const ids: string[] = [seededId, authId];

  try {
    // A user created by a script (like seed-me.ts), not yet linked to Supabase Auth.
    await db.insert(users).values({ id: seededId, email, timeZone: "Asia/Ho_Chi_Minh" });
    const u = await ensureAppUser(db, authId, email.toUpperCase());
    check(u.id === seededId, "ensureAppUser: nối theo email, giữ nguyên users.id cũ");
    check(
      (await ensureAppUser(db, authId, email)).id === seededId,
      "ensureAppUser: lần sau tìm theo auth id",
    );
    const fresh = await ensureAppUser(db, randomUUID(), `${tag}-new@smoke.local`);
    ids.push(fresh.id);
    check(fresh.id !== seededId, "ensureAppUser: email mới thì tạo người dùng mới");

    await saveProfile(db, u.id, {
      timeZone: "Asia/Ho_Chi_Minh",
      wakeMinute: 360,
      sleepMinute: 1380,
      morningMessageMinute: 390,
      eveningMessageMinute: 1290,
      focusStartMinute: 420,
      focusEndMinute: 660,
      sessionMinutes: 50,
    });
    await saveProfile(db, u.id, {
      timeZone: "Asia/Ho_Chi_Minh",
      wakeMinute: 330,
      sleepMinute: 1380,
      morningMessageMinute: 390,
      eveningMessageMinute: 1290,
      focusStartMinute: null,
      focusEndMinute: null,
      sessionMinutes: 25,
    });
    check((await loadSetup(db, u.id)).profile?.wakeMinute === 330, "saveProfile: lưu và cập nhật");

    const g = await saveGoals(db, u.id, [
      {
        id: null,
        key: "a",
        title: "IELTS",
        deadline: "2027-03-16",
        currentLevel: "4.0",
        status: "active",
      },
      {
        id: null,
        key: "b",
        title: "Đồ án",
        deadline: "2027-01-22",
        currentLevel: "",
        status: "active",
      },
      {
        id: null,
        key: "c",
        title: "Guitar",
        deadline: "2027-06-01",
        currentLevel: "",
        status: "waiting",
      },
    ]);
    // Reorder (swap priorities) must not trip the unique (user, priority) index.
    await saveGoals(db, u.id, [
      {
        id: g.b!,
        key: "b",
        title: "Đồ án",
        deadline: "2027-01-22",
        currentLevel: "",
        status: "active",
      },
      {
        id: g.a!,
        key: "a",
        title: "IELTS",
        deadline: "2027-03-16",
        currentLevel: "4.0",
        status: "active",
      },
      {
        id: g.c!,
        key: "c",
        title: "Guitar",
        deadline: "2027-06-01",
        currentLevel: "",
        status: "waiting",
      },
    ]);
    let setup = await loadSetup(db, u.id);
    check(
      setup.goals[0]?.title === "Đồ án" && setup.goals[0]?.priority === 1,
      "saveGoals: đổi thứ tự ưu tiên được",
    );
    check(
      setup.goals.find((x) => x.title === "Guitar")?.priority === null,
      "saveGoals: mục tiêu chờ không có ưu tiên",
    );

    const t1 = await saveTasks(db, u.id, g.a!, [
      {
        id: null,
        key: "x",
        title: "Writing",
        estimatedMinutes: 60,
        done: false,
        isEstimate: false,
        dropped: false,
      },
      {
        id: null,
        key: "y",
        title: "Listening",
        estimatedMinutes: 50,
        done: true,
        isEstimate: false,
        dropped: false,
      },
    ]);
    await db.update(tasks).set({ remainingMinutes: 40 }).where(eq(tasks.id, t1.x!)); // 20 minutes done
    await saveTasks(db, u.id, g.a!, [
      {
        id: t1.x!,
        key: "x",
        title: "Writing Task 2",
        estimatedMinutes: 90,
        done: false,
        isEstimate: false,
        dropped: false,
      },
    ]);
    setup = await loadSetup(db, u.id);
    const ielts = setup.goals.find((x) => x.title === "IELTS")!;
    check(ielts.tasks.length === 1, "saveTasks: việc bị bỏ khỏi danh sách thì xóa mềm");
    check(
      ielts.tasks[0]?.remainingMinutes === 70,
      "saveTasks: đổi số phút giữ phần đã làm (90 − 20 = 70)",
    );

    let wrongGoal = false;
    try {
      await saveTasks(db, fresh.id, g.a!, []);
    } catch {
      wrongGoal = true;
    }
    check(wrongGoal, "saveTasks: người khác không sửa được việc của mục tiêu này");

    await saveBlocks(db, u.id, [
      {
        weekday: 0,
        startMinute: 780,
        endMinute: 1020,
        title: "Học",
        repeatWeeks: 1,
        anchorDate: null,
      },
    ]);
    await saveBlocks(db, u.id, [
      {
        weekday: 1,
        startMinute: 450,
        endMinute: 690,
        title: "Học",
        repeatWeeks: 1,
        anchorDate: null,
      },
      {
        weekday: 3,
        startMinute: 450,
        endMinute: 690,
        title: "Học",
        repeatWeeks: 1,
        anchorDate: null,
      },
    ]);
    check((await loadSetup(db, u.id)).blocks.length === 2, "saveBlocks: thay toàn bộ danh sách");

    const h = await saveHabits(db, u.id, [
      {
        id: null,
        key: "r",
        title: "Đọc sách",
        minute: 1260,
        durationMinutes: 20,
        weekdays: [0, 1, 2, 3, 4, 5, 6],
        chainKey: null,
      },
      {
        id: null,
        key: "s",
        title: "Ngủ sớm → dậy sớm",
        minute: null,
        durationMinutes: 0,
        weekdays: [0, 1, 2, 3, 4, 5, 6],
        chainKey: "sleep_wake",
      },
    ]);
    await saveHabits(db, u.id, [
      {
        id: h.r!,
        key: "r",
        title: "Đọc sách 20 phút",
        minute: 1260,
        durationMinutes: 20,
        weekdays: [0, 2, 4],
        chainKey: null,
      },
    ]);
    setup = await loadSetup(db, u.id);
    check(
      setup.habits.length === 1 && setup.habits[0]!.title === "Đọc sách 20 phút",
      "saveHabits: sửa và xóa mềm",
    );

    const loaded = await createPlanRepo(db).loadPlannerInput(
      u.id,
      "2026-11-24",
      "Asia/Ho_Chi_Minh",
    );
    const plan = buildDailyPlan(loaded.input);
    check(
      plan.items.length > 0,
      `bot đọc được dữ liệu web: xếp ${plan.items.length} việc cho 24/11`,
    );

    const future = new Date(Date.now() + 15 * 60_000);
    await setLinkCode(db, u.id, "ABC234", future);
    check(
      (await linkTelegramByCode(db, "WRONG9", "777", new Date())).ok === false,
      "linkTelegramByCode: mã sai bị từ chối",
    );
    check(
      (await linkTelegramByCode(db, "ABC234", `${tag}-chat`, new Date())).ok,
      "linkTelegramByCode: mã đúng thì nối",
    );
    check((await loadSetup(db, u.id)).telegram.linked, "loadSetup: thấy đã kết nối");
    check(
      (await linkTelegramByCode(db, "ABC234", "888", new Date())).ok === false,
      "linkTelegramByCode: mã chỉ dùng một lần",
    );
    await setLinkCode(db, u.id, "XYZ789", new Date(Date.now() - 1000));
    check(
      (await linkTelegramByCode(db, "XYZ789", "999", new Date())).ok === false,
      "linkTelegramByCode: mã hết hạn bị từ chối",
    );

    const secret = Buffer.alloc(32, 3).toString("base64");
    await saveLlmKey(db, u.id, {
      provider: "openai",
      encrypted: encryptSecret("sk-smoke-abcdef123456", secret),
      last4: "3456",
      baseUrl: "https://gateway.example/v1",
      model: "m",
    });
    const [row] = await db.select().from(llmKeys).where(eq(llmKeys.userId, u.id));
    check(row && !row.ciphertext.includes("sk-smoke"), "saveLlmKey: DB chỉ có bản mã hóa");
    check(
      row && decryptSecret({ ...row, authTag: row.authTag }, secret) === "sk-smoke-abcdef123456",
      "saveLlmKey: giải mã đúng",
    );
    const summary = (await loadSetup(db, u.id)).apiKey;
    check(
      summary?.last4 === "3456" && !("ciphertext" in (summary ?? {})),
      "loadSetup: chỉ trả 4 ký tự cuối, không trả key",
    );

    // ---- Phase 3: estimate flag, AI goal context, generation log (fake model, no cost) ----
    await saveTasks(db, u.id, g.a!, [
      {
        id: null,
        key: "e1",
        title: "Việc AI đề xuất",
        estimatedMinutes: 45,
        done: false,
        isEstimate: true,
        dropped: false,
      },
    ]);
    const est = (await loadSetup(db, u.id)).goals.find((x) => x.id === g.a)!.tasks[0]!;
    check(est.isEstimate === true, "saveTasks: lưu được cờ 'ước tính'");

    // ---- Phase 4: a task dropped in the evening is listed and can be restored ----
    const dropTask = (dropped: boolean) =>
      saveTasks(db, u.id, g.a!, [{ ...est, key: est.id, done: false, dropped }]);
    await dropTask(true);
    const dropped = (await loadSetup(db, u.id)).goals.find((x) => x.id === g.a)!.tasks[0]!;
    check(dropped.dropped && dropped.id === est.id, "saveTasks/loadSetup: giữ việc đã bỏ");
    await dropTask(false);
    const back = (await loadSetup(db, u.id)).goals.find((x) => x.id === g.a)!.tasks[0]!;
    check(!back.dropped && back.remainingMinutes === 45, "Khôi phục: việc trở lại như cũ");

    const forAi = await loadGoalForAi(db, u.id, g.a!);
    check(
      forAi?.rank === 1 && forAi.activeCount === 2,
      "loadGoalForAi: đúng thứ hạng (ưu tiên 2 trên 2 mục tiêu)",
    );
    check(
      (await loadGoalForAi(db, fresh.id, g.a!)) === null,
      "loadGoalForAi: người khác không đọc được mục tiêu này",
    );
    check(
      (await loadUserKey(db, u.id))?.baseUrl === "https://gateway.example/v1",
      "loadUserKey: đọc được key đã lưu",
    );

    const fake = {
      id: "openai" as const,
      model: "fake",
      async generate<T>(): Promise<GenerateResult<T>> {
        return {
          ok: true,
          model: "fake",
          raw: {},
          usage: { inputTokens: 1, outputTokens: 1 },
          data: {
            tasks: [{ title: "Viết 1 đoạn mở bài Task 2", minutes: 40, week: 1 }],
            later_phases: [{ title: "Luyện đề", purpose: "Đủ 4 kỹ năng", estimated_minutes: 600 }],
            assumptions: [],
          } as T,
        };
      },
    };
    const schedule = (
      await createPlanRepo(db).loadPlannerInput(u.id, "2026-11-24", "Asia/Ho_Chi_Minh")
    ).input;
    const proposed = await proposeRoadmap({
      provider: fake,
      goal: forAi!,
      schedule,
      today: "2026-11-24",
      note: null,
    });
    check(
      proposed.ok && proposed.proposal.weeklyMinutes > 0,
      "proposeRoadmap: tính giờ rảnh từ lịch thật trong DB",
    );
    await saveGeneration(db, u.id, g.a!, proposed.record);
    const gens = await db
      .select()
      .from(roadmapGenerations)
      .where(eq(roadmapGenerations.userId, u.id));
    check(
      gens.length === 1 && gens[0]!.promptVersion === "roadmap.v2",
      "saveGeneration: ghi lịch sử với phiên bản prompt",
    );

    await deleteAllUserData(db, u.id);
    check(
      (await db.select().from(users).where(eq(users.id, u.id))).length === 0,
      "deleteAllUserData: xóa sạch",
    );
    console.log("\nTẤT CẢ ĐẠT.");
  } finally {
    for (const id of ids) await db.delete(users).where(eq(users.id, id));
    console.log("Đã dọn người dùng thử.");
    process.exit(process.exitCode ?? 0);
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
