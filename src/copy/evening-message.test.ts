import { describe, expect, it } from "vitest";
import { parseCallback } from "@/lib/callback-data";
import { SLEEP_WAKE_CHAIN } from "@/lib/habits";
import {
  hasEveningQuestions,
  renderEveningMessage,
  type EveningMessageView,
} from "./evening-message";

const LOG1 = "0b5c2f1e-8d4a-4c3b-9e2f-1a2b3c4d5e6f";
const LOG2 = "1b5c2f1e-8d4a-4c3b-9e2f-1a2b3c4d5e6f";

const view: EveningMessageView = {
  dateKey: "2026-11-24",
  eveningMinute: 21 * 60 + 30,
  locked: false,
  items: [
    {
      slot: 1,
      startMinute: 6 * 60 + 40,
      spanMinutes: 30,
      title: "Học 20 từ vựng",
      goalTitle: "IELTS",
      status: "done",
    },
    {
      slot: 2,
      startMinute: 11 * 60 + 40,
      spanMinutes: 45,
      title: "Phân tích <bài> mẫu",
      goalTitle: "IELTS",
      status: "pending",
    },
    {
      slot: 3,
      startMinute: 12 * 60 + 35,
      spanMinutes: 100,
      title: "Viết chương 3",
      goalTitle: "Đồ án",
      status: "postponed",
    },
  ],
  habits: [
    { habitId: "h1", title: "Đọc sách", minute: 21 * 60, chainKey: null, logId: LOG1, done: true },
    {
      habitId: "h2",
      title: "Ngủ sớm, dậy sớm",
      minute: null,
      chainKey: SLEEP_WAKE_CHAIN,
      logId: LOG2,
      done: false,
    },
    {
      habitId: "h3",
      title: "Thiền",
      minute: 22 * 60 + 30,
      chainKey: null,
      logId: null,
      done: false,
    },
  ],
};

describe("renderEveningMessage", () => {
  const msg = renderEveningMessage(view);

  it("sums up the day and tags every item", () => {
    expect(msg.html).toContain("<b>Chốt ngày · Thứ ba 24/11</b>");
    expect(msg.html).toContain("Hôm nay bạn xong 1/3 việc. Cập nhật nốt");
    expect(msg.html).toContain("✓ <b>06:40–07:10</b> · <s>Học 20 từ vựng</s> · <i>Đã xong</i>");
    expect(msg.html).toContain(
      "② <b>11:40–12:25</b> · Phân tích &lt;bài&gt; mẫu · <i>Chưa báo</i>",
    );
    expect(msg.html).toContain("· <i>Hoãn sang mai</i>");
  });

  it("asks tonight's habits and lists the later ones for tomorrow morning", () => {
    expect(msg.html).toContain("<b>Thói quen hôm nay:</b> ✓ Đọc sách · Dậy đúng giờ");
    expect(msg.html).toContain("Hỏi ở tin sáng mai: 22:30 · Thiền");
  });

  it("has one row of Xong/Hoãn/Bỏ per item; the chosen one shows ✓ and clears", () => {
    const rows = msg.buttons ?? [];
    expect(rows).toHaveLength(4);
    expect(rows[0]!.map((b) => b.label)).toEqual(["✓ Xong việc 1", "Hoãn việc 1", "Bỏ việc 1"]);
    expect(parseCallback(rows[0]![0]!.data)).toMatchObject({ slot: 1, target: "pending" });
    expect(parseCallback(rows[1]![2]!.data)).toMatchObject({ slot: 2, target: "dropped" });
    expect(rows[2]![1]!.label).toBe("✓ Hoãn việc 3");
    expect(rows[3]!.map((b) => b.label)).toEqual(["✓ Đọc sách", "Dậy đúng giờ"]);
    expect(parseCallback(rows[3]![1]!.data)).toEqual({
      kind: "habit",
      dateKey: "2026-11-24",
      logId: LOG2,
      target: "done",
    });
    for (const row of rows)
      for (const b of row) expect(new TextEncoder().encode(b.data).length).toBeLessThanOrEqual(64);
  });

  it("celebrates when everything is done", () => {
    const all = renderEveningMessage({
      ...view,
      items: view.items.map((i) => ({ ...i, status: "done" as const })),
    });
    expect(all.html).toContain("Hôm nay bạn xong cả 3 việc.");
    expect(all.html).toContain("Xong cả 3 việc rồi");
  });

  it("drops the buttons and shows unknown items once the day is closed", () => {
    const locked = renderEveningMessage({
      ...view,
      locked: true,
      items: view.items.map((i) => (i.status === "pending" ? { ...i, status: "unknown" } : i)),
    });
    expect(locked.buttons).toEqual([]);
    expect(locked.html).toContain("<i>Chưa rõ</i>");
    expect(locked.html).toContain("Tin tối đã chốt.");
    expect(locked.html).not.toContain("Cập nhật nốt");
  });

  it("knows when there is nothing to ask", () => {
    expect(hasEveningQuestions(view)).toBe(true);
    expect(hasEveningQuestions({ ...view, items: [], habits: [view.habits[2]!] })).toBe(false);
    expect(hasEveningQuestions({ ...view, items: [], habits: [view.habits[0]!] })).toBe(true);
  });
});
