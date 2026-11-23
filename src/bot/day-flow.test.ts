/** A whole day on the fake repo: morning → evening → next morning (docs/giaidoan4.md §5). */
import { describe, expect, it } from "vitest";
import {
  encodeEveningCallback,
  encodeHabitCallback,
  encodeTaskCallback,
  type EveningTarget,
  type Slot,
} from "@/lib/callback-data";
import { ALL_WEEKDAYS, SLEEP_WAKE_CHAIN } from "@/lib/habits";
import { goal, profile, task } from "@/planner/test-fixtures";
import { handleCallback } from "./callback";
import { shouldCloseDay } from "./close-day";
import { createFakeChannel, createFakeRepo } from "./fake-repo";
import { runTick } from "./tick";

const DAY1 = "2026-11-24";
const DAY2 = "2026-11-25";
// Vietnam is UTC+7.
const at = (day: string, hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCMinutes(h! * 60 + m! - 7 * 60);
  return d;
};

function setup(opts: { habits?: boolean; tasks?: boolean } = {}) {
  const withTasks = opts.tasks ?? true;
  const t1 = task(50, { id: "t1", title: "Viết bài Task 2" });
  const t2 = task(120, { id: "t2", title: "Code đăng nhập" });
  const t3 = task(40, { id: "t3", title: "Đọc tài liệu" });
  const fake = createFakeRepo({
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
      dateKey: DAY1,
      profile: profile(),
      blocks: [],
      habits: [],
      goals: withTasks ? [goal("g1", 1, [t1, t3]), goal("g2", 2, [t2])] : [],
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
      { id: "t3", title: t3.title, goalTitle: "IELTS", estimatedMinutes: 40, remainingMinutes: 40 },
    ],
    habits:
      opts.habits === false
        ? []
        : [
            { id: "h-read", title: "Đọc sách", minute: 21 * 60, weekdays: ALL_WEEKDAYS },
            {
              id: "h-wake",
              title: "Ngủ sớm, dậy sớm",
              minute: null,
              chainKey: SLEEP_WAKE_CHAIN,
              weekdays: ALL_WEEKDAYS,
            },
            { id: "h-zen", title: "Thiền", minute: 22 * 60 + 30, weekdays: ALL_WEEKDAYS },
          ],
  });
  const ch = createFakeChannel();
  const tick = (now: Date) => runTick(fake.repo, ch.channel, now, () => {});
  const press = (data: string, messageId: string, chatId = "111") =>
    handleCallback(fake.repo, ch.channel, { chatId, messageId, data });
  return { ...fake, ...ch, tick, press };
}

async function throughEvening() {
  const s = setup();
  await s.tick(at(DAY1, "07:00"));
  await s.tick(at(DAY1, "21:30"));
  const plan = s.plans[0]!;
  const evening = (slot: Slot, target: EveningTarget) =>
    s.press(encodeEveningCallback(DAY1, slot, target), plan.eveningMessageId!);
  return { ...s, plan, evening };
}

describe("evening message", () => {
  it("goes out once at the evening time and locks the morning message", async () => {
    const s = setup();
    await s.tick(at(DAY1, "07:00"));
    expect(s.sent).toHaveLength(1);

    // 21:00 is before the evening time: nothing.
    expect((await s.tick(at(DAY1, "21:00"))).evening.due).toBe(0);

    const r = await s.tick(at(DAY1, "21:30"));
    expect(r.evening).toMatchObject({ due: 1, sent: 1 });
    expect(s.sent).toHaveLength(2);
    expect(s.sent[1]!.message.html).toContain("Chốt ngày · Thứ ba 24/11");

    const plan = s.plans[0]!;
    expect(plan.eveningMessageId).toBe(s.sent[1]!.messageId);
    // The morning message was edited to its locked form.
    const lock = s.edits.find((e) => e.messageId === plan.morningMessageId)!;
    expect(lock.message.buttons).toEqual([]);
    expect(lock.message.html).toContain("Tin sáng đã chốt.");

    // Two more ticks in the window: no second message.
    await s.tick(at(DAY1, "21:31"));
    await s.tick(at(DAY1, "21:59"));
    expect(s.sent).toHaveLength(2);
  });

  it("is not sent without a morning plan, or after the 30-minute window", async () => {
    const s = setup();
    expect((await s.tick(at(DAY1, "21:30"))).evening.due).toBe(0);

    await s.tick(at(DAY1, "07:00"));
    expect((await s.tick(at(DAY1, "22:00"))).evening.due).toBe(0);
    expect(s.sent).toHaveLength(1);
  });

  it("is skipped when there is nothing to ask, but the morning still locks", async () => {
    const s = setup({ habits: false, tasks: false });
    await s.tick(at(DAY1, "07:00"));
    const r = await s.tick(at(DAY1, "21:30"));
    expect(r.evening).toMatchObject({ due: 1, sent: 0, empty: 1 });
    expect(s.sent).toHaveLength(1);
    expect(s.plans[0]!.eveningSentAt).not.toBeNull();
  });

  it("asks habits up to the evening time; later ones wait for the morning", async () => {
    const s = await throughEvening();
    const html = s.sent[1]!.message.html;
    expect(html).toContain("<b>Thói quen hôm nay:</b> Đọc sách · Dậy đúng giờ");
    expect(html).toContain("Hỏi ở tin sáng mai: 22:30 · Thiền");
    expect(s.logs.map((l) => l.habitId).sort()).toEqual(["h-read", "h-wake"]);
    expect(s.sent[1]!.message.buttons!.at(-1)!.map((b) => b.label)).toEqual([
      "Đọc sách",
      "Dậy đúng giờ",
    ]);
  });
});

describe("evening buttons", () => {
  it("Xong takes minutes off like the morning tick, and clearing gives them back", async () => {
    const s = await throughEvening();
    const item = s.plan.items.find((i) => i.taskId === "t2")!;
    expect(await s.evening(item.slot, "done")).toBe(`Đã ghi: xong việc ${item.slot}.`);
    expect(s.tasks.get("t2")!.remainingMinutes).toBe(0);
    expect(s.tasks.get("t2")!.status).toBe("done");
    expect(s.edits.at(-1)!.message.html).toContain("Đã xong");

    await s.evening(item.slot, "pending");
    expect(s.tasks.get("t2")).toMatchObject({ remainingMinutes: 120, status: "pending" });
  });

  it("counts a postpone once, however often the user changes their mind", async () => {
    const s = await throughEvening();
    const slot = s.plan.items[0]!.slot;
    const taskId = s.plan.items[0]!.taskId;
    await s.evening(slot, "postponed");
    await s.evening(slot, "postponed"); // repeated press
    expect(s.tasks.get(taskId)!.postponeCount).toBe(1);
    await s.evening(slot, "done");
    expect(s.tasks.get(taskId)!.postponeCount).toBe(0);
    await s.evening(slot, "postponed");
    expect(s.tasks.get(taskId)!.postponeCount).toBe(1);
    expect(s.tasks.get(taskId)!.remainingMinutes).toBe(s.tasks.get(taskId)!.estimatedMinutes);
  });

  it("Bỏ removes the task from the roadmap until cleared", async () => {
    const s = await throughEvening();
    const { slot, taskId } = s.plan.items[0]!;
    expect(await s.evening(slot, "dropped")).toMatch(/khôi phục được trên web/);
    expect(s.tasks.get(taskId)!.status).toBe("dropped");
    await s.evening(slot, "pending");
    expect(s.tasks.get(taskId)!.status).toBe("pending");

    await s.evening(slot, "dropped");
    await s.tick(at(DAY2, "07:00"));
    // The dropped task is not planned again.
    expect(s.plans[1]!.items.map((i) => i.taskId)).not.toContain(taskId);
  });

  it("refuses morning buttons once the evening went out", async () => {
    const s = await throughEvening();
    const before = [...s.tasks.values()].map((t) => t.remainingMinutes);
    expect(await s.press(encodeTaskCallback(DAY1, 1, "done"), s.plan.morningMessageId!)).toBe(
      "Tin sáng đã chốt. Hãy cập nhật ở tin tối.",
    );
    expect([...s.tasks.values()].map((t) => t.remainingMinutes)).toEqual(before);
  });

  it("rejects strangers, other messages, other days and garbage", async () => {
    const s = await throughEvening();
    const msg = s.plan.eveningMessageId!;
    expect(await s.press(encodeEveningCallback(DAY1, 1, "done"), msg, "999")).toMatch(
      /không tìm thấy/,
    );
    expect(await s.press(encodeEveningCallback(DAY1, 1, "done"), s.plan.morningMessageId!)).toMatch(
      /đã cũ/,
    );
    expect(await s.press(encodeEveningCallback(DAY2, 1, "done"), msg)).toMatch(/không tìm thấy/);
    expect(await s.press("e:20261124:1:q", msg)).toMatch(/không còn dùng được/);
    expect(s.plan.items.every((i) => i.status === "pending")).toBe(true);
  });
});

describe("habit buttons", () => {
  it("ticks and un-ticks on the evening message, and a repeat changes nothing", async () => {
    const s = await throughEvening();
    const log = s.logs.find((l) => l.habitId === "h-read")!;
    const msg = s.plan.eveningMessageId!;
    expect(await s.press(encodeHabitCallback(DAY1, log.id, "done"), msg)).toBe(
      "Đã tick thói quen.",
    );
    await s.press(encodeHabitCallback(DAY1, log.id, "done"), msg);
    expect(log.status).toBe("done");
    expect(s.edits.at(-1)!.message.html).toContain("✓ Đọc sách");
    await s.press(encodeHabitCallback(DAY1, log.id, "unknown"), msg);
    expect(log.status).toBe("unknown");
  });

  it("rejects a stranger and a wrong day", async () => {
    const s = await throughEvening();
    const log = s.logs[0]!;
    const msg = s.plan.eveningMessageId!;
    expect(await s.press(encodeHabitCallback(DAY1, log.id, "done"), msg, "999")).toMatch(
      /không tìm thấy/,
    );
    expect(await s.press(encodeHabitCallback(DAY2, log.id, "done"), msg)).toMatch(/không tìm thấy/);
    expect(log.status).toBe("unknown");
  });
});

describe("next morning", () => {
  it("closes yesterday: pending → unknown, evening message locked, buttons refused", async () => {
    const s = await throughEvening();
    const [a, b] = s.plan.items;
    await s.evening(a!.slot, "done");
    await s.evening(b!.slot, "postponed");

    // Midnight is not the end of the day: the evening buttons still work.
    await s.tick(at(DAY2, "00:30"));
    expect(s.plan.status).toBe("sent");

    const r = await s.tick(at(DAY2, "07:00"));
    expect(r.morning.sent).toBe(1);
    expect(r.close.closed).toBe(1);
    expect(s.plan.status).toBe("closed");
    expect(s.plan.items.map((i) => i.status)).toEqual(["done", "postponed", "unknown"]);
    expect(s.plan.items.some((i) => i.status === "pending")).toBe(false);

    const lock = s.edits.findLast((e) => e.messageId === s.plan.eveningMessageId)!;
    expect(lock.message.buttons).toEqual([]);
    expect(lock.message.html).toContain("Tin tối đã chốt.");
    expect(lock.message.html).toContain("Chưa rõ");

    expect(await s.evening(a!.slot, "pending")).toMatch(/Tin tối đã chốt/);
    expect(s.plan.items[0]!.status).toBe("done");
  });

  it("asks yesterday's late habit in the morning, until that evening goes out", async () => {
    const s = await throughEvening();
    await s.tick(at(DAY2, "07:00"));
    const zen = s.logs.find((l) => l.habitId === "h-zen" && l.dateKey === DAY1)!;
    const morning2 = s.sent[2]!;
    expect(morning2.message.html).toContain("<b>Thói quen hôm qua</b>\n22:30 · Thiền");
    const row = morning2.message.buttons!.at(-1)!;
    expect(row.map((b) => b.label)).toEqual(["Hôm qua: Thiền"]);

    expect(await s.press(row[0]!.data, morning2.messageId)).toBe("Đã tick thói quen.");
    expect(zen.status).toBe("done");
    // Pressing it on the closed evening message of yesterday is refused.
    expect(
      await s.press(encodeHabitCallback(DAY1, zen.id, "unknown"), s.plan.eveningMessageId!),
    ).toMatch(/Tin tối đã chốt/);

    await s.tick(at(DAY2, "21:30"));
    expect(await s.press(encodeHabitCallback(DAY1, zen.id, "unknown"), morning2.messageId)).toMatch(
      /Tin sáng đã chốt/,
    );
    expect(zen.status).toBe("done");
  });

  it("closes a day even when no morning message goes out the next day", async () => {
    const s = await throughEvening();
    s.state.failSend = true;
    await s.tick(at(DAY2, "07:00"));
    await s.tick(at(DAY2, "07:20"));
    expect(s.plan.status).toBe("sent");
    await s.tick(at(DAY2, "07:30"));
    expect(s.plan.status).toBe("closed");
  });
});

describe("shouldCloseDay", () => {
  const base = {
    planDay: DAY1,
    today: DAY2,
    nowMinute: 6 * 60,
    morningMinute: 7 * 60,
    todayMorningSent: false,
    windowMinutes: 30,
  };
  it("waits for the next morning, using the user's own dates", () => {
    expect(shouldCloseDay(base)).toBe(false);
    expect(shouldCloseDay({ ...base, todayMorningSent: true })).toBe(true);
    expect(shouldCloseDay({ ...base, nowMinute: 7 * 60 + 30 })).toBe(true);
    expect(shouldCloseDay({ ...base, planDay: "2026-11-23" })).toBe(true);
    expect(shouldCloseDay({ ...base, today: DAY1, todayMorningSent: true })).toBe(false);
  });
});
