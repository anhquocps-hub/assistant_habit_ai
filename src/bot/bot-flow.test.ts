import { describe, expect, it } from "vitest";
import { encodeTaskCallback } from "@/lib/callback-data";
import { goal, profile, task } from "@/planner/test-fixtures";
import { createFakeChannel, createFakeRepo } from "./fake-repo";
import { sendMorningMessages } from "./morning";
import { handleCallback } from "./callback";

const DAY = "2026-11-24";
const NOW = new Date("2026-11-24T00:00:00Z"); // 07:00 in Vietnam

function setup(opts: { failSend?: boolean } = {}) {
  const t1 = task(50, { id: "t1", title: "Viết bài Task 2" });
  const t2 = task(120, { id: "t2", title: "Code chức năng đăng nhập" });
  const { repo, plans, tasks } = createFakeRepo({
    users: [
      {
        userId: "u1",
        chatId: "111",
        timeZone: "Asia/Ho_Chi_Minh",
        morningMinute: 7 * 60,
        eveningMinute: 21 * 60 + 30,
      },
    ],
    input: {
      dateKey: DAY,
      profile: profile(),
      blocks: [],
      habits: [],
      goals: [goal("g1", 1, [t1]), goal("g2", 2, [t2])],
    },
    tasks: [
      { id: "t1", title: t1.title, goalTitle: "IELTS", estimatedMinutes: 50, remainingMinutes: 50 },
      {
        id: "t2",
        title: t2.title,
        goalTitle: "Đồ án",
        estimatedMinutes: 120,
        remainingMinutes: 120,
      },
    ],
  });
  const ch = createFakeChannel(opts);
  return { repo, plans, tasks, ...ch, log: () => {} };
}

describe("sendMorningMessages", () => {
  it("sends one message, stores its id, and never sends twice", async () => {
    const s = setup();
    expect(await sendMorningMessages(s.repo, s.channel, NOW, s.log)).toEqual({
      due: 1,
      sent: 1,
      skipped: 0,
      failed: 0,
    });
    expect(s.sent).toHaveLength(1);
    expect(s.sent[0]?.chatId).toBe("111");
    expect(s.sent[0]?.message.html).toContain("Viết bài Task 2");
    expect(s.plans[0]?.morningMessageId).toBe(s.sent[0]?.messageId);

    // Second tick in the same window: nothing due any more.
    expect((await sendMorningMessages(s.repo, s.channel, NOW, s.log)).sent).toBe(0);
    expect(s.sent).toHaveLength(1);
  });

  it("frees the day when sending fails so the next tick can retry", async () => {
    const s = setup({ failSend: true });
    expect((await sendMorningMessages(s.repo, s.channel, NOW, s.log)).failed).toBe(1);
    expect(s.plans).toHaveLength(0);
  });
});

describe("handleCallback", () => {
  async function sentPlan() {
    const s = setup();
    await sendMorningMessages(s.repo, s.channel, NOW, s.log);
    const messageId = s.sent[0]!.messageId;
    const press = (data: string, chatId = "111", msgId = messageId) =>
      handleCallback(s.repo, s.channel, { chatId, messageId: msgId, data });
    return { ...s, messageId, press };
  }

  it("ticks, edits the message in place, and un-ticks back to the same state", async () => {
    const s = await sentPlan();
    const slotOfT2 = s.plans[0]!.items.find((i) => i.taskId === "t2")!.slot;

    expect(await s.press(encodeTaskCallback(DAY, slotOfT2, "done"))).toBe(
      `Đã tick việc ${slotOfT2}.`,
    );
    // The 120-minute task is planned in full (3 sessions), so ticking finishes it.
    expect(s.tasks.get("t2")?.remainingMinutes).toBe(0);
    expect(s.edits.at(-1)?.message.html).toContain("<s>Code chức năng đăng nhập</s>");
    expect(s.edits.at(-1)?.message.html).toContain("3 phiên");
    expect(s.sent).toHaveLength(1); // no new message

    expect(await s.press(encodeTaskCallback(DAY, slotOfT2, "undo"))).toBe(
      `Đã bỏ tick việc ${slotOfT2}.`,
    );
    expect(s.tasks.get("t2")?.remainingMinutes).toBe(120);
  });

  it("answers the press before re-rendering the message", async () => {
    const s = await sentPlan();
    const order: string[] = [];
    const editsBefore = s.edits.length;
    await handleCallback(
      s.repo,
      {
        ...s.channel,
        edit: async (...args) => {
          order.push("edit");
          await s.channel.edit(...args);
        },
      },
      { chatId: "111", messageId: s.messageId, data: encodeTaskCallback(DAY, 1, "done") },
      async (text) => {
        order.push(`answer:${text}`);
      },
    );
    expect(order).toEqual(["answer:Đã tick việc 1.", "edit"]);
    expect(s.edits.length).toBe(editsBefore + 1);
  });

  it("applies a repeated press only once", async () => {
    const s = await sentPlan();
    const data = encodeTaskCallback(DAY, 1, "done");
    await s.press(data);
    const after = [...s.tasks.values()].map((t) => t.remainingMinutes);
    await s.press(data);
    expect([...s.tasks.values()].map((t) => t.remainingMinutes)).toEqual(after);
  });

  it("rejects strangers, other days, old messages, locked plans and garbage", async () => {
    const s = await sentPlan();
    expect(await s.press(encodeTaskCallback(DAY, 1, "done"), "999")).toMatch(/không tìm thấy/);
    expect(await s.press(encodeTaskCallback("2026-11-23", 1, "done"))).toMatch(/không tìm thấy/);
    expect(await s.press(encodeTaskCallback(DAY, 1, "done"), "111", "1")).toMatch(/đã cũ/);
    expect(await s.press("hello")).toMatch(/không còn dùng được/);

    s.plans[0]!.status = "closed";
    expect(await s.press(encodeTaskCallback(DAY, 1, "done"))).toMatch(/đã chốt/);
    expect([...s.tasks.values()].every((t) => t.remainingMinutes === t.estimatedMinutes)).toBe(
      true,
    );
  });

  it("returns not found for a slot that was not planned", async () => {
    const s = await sentPlan();
    expect(await s.press(encodeTaskCallback(DAY, 3, "done"))).toMatch(/không tìm thấy/);
  });
});
