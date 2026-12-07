/**
 * Smoke test of the Telegram chat AI against the real DB (giaidoan-chat-ai §4 step 11).
 * The AI and Telegram are faked; storage, proposals and saving are real. Creates a temporary user
 * and deletes it at the end.
 *
 *   npx tsx scripts/smoke-chat.ts
 */
import { randomUUID } from "node:crypto";
import { config } from "dotenv";
import { eq } from "drizzle-orm";
import { op, type ChatOutput } from "../src/ai/chat-schema";
import type { LlmProvider } from "../src/ai/providers/types";
import { handleChatText, handleProposalPress, type ChatDeps } from "../src/bot/chat";
import { createFakeChannel } from "../src/bot/fake-repo";
import { sampleSetup } from "../src/chat/test-fixtures";
import { chatCopy } from "../src/copy/chat";
import { deleteAllUserData } from "../src/db/accounts";
import { createChatRepo, deleteOldChatMessages } from "../src/db/chat-repo";
import { getDb } from "../src/db/client";
import { chatMessages, chatProposals, chatTraces, users } from "../src/db/schema";
import {
  loadSetup,
  saveBlocks,
  saveGoals,
  saveHabits,
  saveProfile,
  saveTasks,
} from "../src/db/setup-repo";
import { parseCallback, type ProposalCallback } from "../src/lib/callback-data";

config({ path: [".env.local", ".env"], quiet: true });

function check(cond: unknown, label: string) {
  if (!cond) throw new Error(`FAILED: ${label}`);
  console.log(`  ✓ ${label}`);
}

async function main() {
  const db = getDb();
  const userId = randomUUID();
  const chatId = `smoke-${Date.now()}`;
  const answers: ChatOutput[] = [];
  const provider: LlmProvider = {
    id: "openai",
    model: "fake",
    async generate() {
      const data = answers.shift();
      if (!data) throw new Error("no answer queued");
      return {
        ok: true,
        data,
        raw: null,
        model: "fake",
        usage: { inputTokens: 0, outputTokens: 0 },
      } as never;
    },
  };
  const ch = createFakeChannel();
  const repo = createChatRepo(db);
  const deps: ChatDeps = {
    repo,
    channel: ch.channel,
    getProviders: async () => ({ provider }),
    defer: () => {},
    webUrl: null,
    log: () => {},
  };
  const pending: Promise<void>[] = [];
  deps.defer = (task) => pending.push(task());
  let update = 0;
  const send = async (text: string) => {
    await handleChatText(deps, { chatId, updateId: `${chatId}-${++update}`, text });
    await Promise.all(pending.splice(0));
  };
  const lastPreview = () => {
    const m = [...ch.sent].reverse().find((s) => s.message.buttons?.length)!;
    return {
      messageId: m.messageId,
      apply: parseCallback(m.message.buttons![0]![0]!.data) as ProposalCallback,
    };
  };

  try {
    // A user with the sample data.
    await db
      .insert(users)
      .values({ id: userId, email: `${chatId}@smoke.local`, telegramChatId: chatId });
    const s = sampleSetup();
    await saveProfile(db, userId, { timeZone: s.timeZone, ...s.profile! });
    const goalIds = await saveGoals(
      db,
      userId,
      s.goals.map((g) => ({
        id: null,
        key: g.id,
        title: g.title,
        deadline: g.deadline,
        currentLevel: g.currentLevel,
        status: g.status,
      })),
    );
    for (const g of s.goals) {
      await saveTasks(
        db,
        userId,
        goalIds[g.id]!,
        g.tasks.map((t) => ({
          id: null,
          key: t.id,
          title: t.title,
          estimatedMinutes: t.estimatedMinutes,
          done: t.done,
          isEstimate: false,
          dropped: false,
        })),
      );
    }
    await saveBlocks(db, userId, s.blocks);
    await saveHabits(
      db,
      userId,
      s.habits.map((h) => ({ ...h, id: null })),
    );
    console.log("Dữ liệu mẫu đã tạo.");

    // Dedupe and lock.
    check(await repo.recordIncoming(userId, `${chatId}-x`, "a"), "recordIncoming: lần đầu ghi");
    check(
      !(await repo.recordIncoming(userId, `${chatId}-x`, "a")),
      "recordIncoming: update trùng bị bỏ qua",
    );
    const now = new Date();
    check(
      await repo.tryLock(userId, now, new Date(now.getTime() + 60_000)),
      "tryLock: lấy được khóa",
    );
    check(
      !(await repo.tryLock(userId, now, new Date(now.getTime() + 60_000))),
      "tryLock: lần hai bị chặn",
    );
    await repo.unlock(userId);
    check(
      await repo.tryLock(userId, now, new Date(now.getTime() + 1)),
      "unlock: lấy lại được khóa",
    );
    await repo.unlock(userId);

    // A proposal with every kind of change, applied on the real DB.
    answers.push({
      reply: "Mình sẽ đổi nhiều thứ.",
      ops: [
        op("block.update", { ref: "B1", start: "21:00", end: "22:00" }),
        op("habit.delete", { ref: "H2" }),
        op("task.moveTop", { ref: "G1.T3" }),
        op("goal.add", { title: "Chạy 10 km", deadline: "2027-05-01", status: "waiting" }),
        op("task.add", { ref: "G3", title: "Chạy thử 3 km", minutes: 30 }),
        op("profile.set", { field: "morning", start: "07:00" }),
      ],
    });
    await send("đổi nhiều thứ");
    let p = lastPreview();
    check(
      (await loadSetup(db, userId)).blocks[0]?.startMinute === 1200,
      "chưa bấm thì DB chưa đổi",
    );
    check(
      (await handleProposalPress(deps, { chatId, messageId: p.messageId }, p.apply)) ===
        chatCopy.toastApplied,
      "bấm Áp dụng",
    );
    const after = await loadSetup(db, userId);
    check(
      after.blocks.find((b) => b.title === "Học tiếng Anh")?.startMinute === 1260,
      "lịch tuần đã dời",
    );
    check(after.habits.length === 1 && after.habits[0]?.title === "Đọc sách", "thói quen đã xóa");
    check(after.goals[0]?.tasks[0]?.title === "Luyện nghe Section 3", "việc đã lên đầu");
    const run = after.goals.find((g) => g.title === "Chạy 10 km");
    check(
      run?.status === "waiting" && run.tasks[0]?.title === "Chạy thử 3 km",
      "mục tiêu mới có việc",
    );
    check(after.profile?.morningMessageMinute === 420, "giờ tin sáng đã đổi");
    check(
      (await handleProposalPress(deps, { chatId, messageId: p.messageId }, p.apply)) ===
        chatCopy.toastDone,
      "bấm lại không áp dụng lần hai",
    );

    // Stale: the habit list changes between preview and press.
    answers.push({ reply: "Mình sẽ xóa đọc sách.", ops: [op("habit.delete", { ref: "H1" })] });
    await send("bỏ đọc sách");
    p = lastPreview();
    await saveHabits(db, userId, [
      {
        id: null,
        key: "x",
        title: "Thiền",
        minute: null,
        durationMinutes: 10,
        weekdays: [0],
        chainKey: null,
      },
    ]);
    check(
      (await handleProposalPress(deps, { chatId, messageId: p.messageId }, p.apply)) ===
        chatCopy.toastStale,
      "dữ liệu đổi giữa chừng thì không ghi đè",
    );
    check((await loadSetup(db, userId)).habits[0]?.title === "Thiền", "thói quen mới vẫn còn");

    // All-or-nothing (giaidoan-chat-ai-2 §4): the week blocks are saved first, then the habits
    // fail (an id that is not a uuid). The blocks must be rolled back too.
    const beforeFail = await loadSetup(db, userId);
    let threw = false;
    try {
      await repo.saveIfFresh(userId, () => ({
        tasks: {},
        blocks: [
          {
            weekday: 1,
            startMinute: 360,
            endMinute: 420,
            title: "Không được lưu",
            repeatWeeks: 1,
            anchorDate: null,
          },
        ],
        habits: [
          {
            id: "not-a-uuid",
            key: "bad",
            title: "Lỗi",
            minute: null,
            durationMinutes: 10,
            weekdays: [1],
            chainKey: null,
          },
        ],
      }));
    } catch {
      threw = true;
    }
    const afterFail = await loadSetup(db, userId);
    check(threw, "lưu thói quen lỗi thì báo lỗi");
    check(
      JSON.stringify(afterFail.blocks) === JSON.stringify(beforeFail.blocks),
      "lưu lỗi giữa chừng: lịch tuần không đổi (đã hoàn lại)",
    );
    check(
      JSON.stringify(afterFail.habits) === JSON.stringify(beforeFail.habits),
      "lưu lỗi giữa chừng: thói quen không đổi",
    );

    // Traces (giaidoan-chat-ai-2 §6): written for every message and press, linked, no text.
    const traces = await db.select().from(chatTraces).where(eq(chatTraces.userId, userId));
    const outcomes = traces.map((t) => `${t.kind}:${t.outcome}`);
    check(outcomes.includes("message:proposal"), "trace: tin nhắn tạo đề xuất");
    check(outcomes.includes("press:applied"), "trace: bấm Áp dụng");
    check(outcomes.includes("press:stale"), "trace: dữ liệu cũ");
    const firstPress = traces.find((t) => t.outcome === "applied")!;
    check(
      traces.some((t) => t.id === firstPress.parentId && t.kind === "message"),
      "trace: lần bấm nối về tin nhắn",
    );
    check(!JSON.stringify(traces).includes("đổi nhiều thứ"), "trace: không chứa nội dung tin");

    const history = await repo.loadHistory(userId, new Date(0), 50);
    check(
      history.some((h) => h.role === "bot"),
      "lịch sử chat có tin của bot",
    );
    // Same cutoff as the cron (7 days). created_at is set explicitly so a local clock that differs
    // from the DB clock does not matter, and other users' messages are never touched.
    const day = 24 * 60 * 60 * 1000;
    await db.insert(chatMessages).values({
      userId,
      role: "user",
      text: "tin cũ",
      createdAt: new Date(Date.now() - 8 * day),
    });
    const before = (await db.select().from(chatMessages).where(eq(chatMessages.userId, userId)))
      .length;
    await deleteOldChatMessages(db, new Date(Date.now() - 7 * day));
    const left = await db.select().from(chatMessages).where(eq(chatMessages.userId, userId));
    check(
      left.length === before - 1 && !left.some((m) => m.text === "tin cũ"),
      "xóa tin cũ hơn 7 ngày, giữ tin mới",
    );
  } finally {
    await deleteAllUserData(db, userId);
    const left = await db.select().from(chatProposals).where(eq(chatProposals.userId, userId));
    const leftTraces = await db.select().from(chatTraces).where(eq(chatTraces.userId, userId));
    console.log(
      left.length === 0 && leftTraces.length === 0
        ? "Đã xóa người dùng thử (kể cả trace)."
        : "CHÚ Ý: còn dữ liệu thử",
    );
  }
  console.log("\nSmoke chat: tất cả đạt.");
  process.exit(0);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
