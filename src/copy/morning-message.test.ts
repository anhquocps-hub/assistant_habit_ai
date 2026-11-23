import { describe, expect, it } from "vitest";
import { parseCallback } from "@/lib/callback-data";
import {
  formatDayTitle,
  renderFooter,
  renderMorningMessage,
  renderReason,
  type MorningMessageView,
} from "./morning-message";

const view: MorningMessageView = {
  dateKey: "2026-11-24",
  items: [
    {
      slot: 1,
      startMinute: 7 * 60,
      minutes: 90,
      sessions: 2,
      spanMinutes: 100,
      title: "Viết 1 bài Writing Task 2",
      goalTitle: "Đạt IELTS 7.0",
      reasonText: "còn 112 ngày · ưu tiên 1",
      isPartial: false,
      done: false,
    },
    {
      slot: 2,
      startMinute: 8 * 60 + 50,
      minutes: 50,
      sessions: 1,
      spanMinutes: 50,
      title: "Code <Login> & test",
      goalTitle: "Đồ án",
      reasonText: "còn 60 ngày · ưu tiên 2",
      isPartial: true,
      done: true,
    },
  ],
  habits: [
    { title: "Đọc sách 20 phút", minute: 21 * 60 },
    { title: "Uống đủ nước", minute: null },
  ],
  footer: "Mình ưu tiên xếp vào giờ tập trung của bạn, mỗi phiên tối đa 50 phút.",
};

describe("renderMorningMessage", () => {
  const msg = renderMorningMessage(view);

  it("has the title with weekday and date", () => {
    expect(formatDayTitle("2026-11-24")).toBe("Thứ ba 24/11");
    expect(msg.html).toContain("<b>3 việc quan trọng nhất · Thứ ba 24/11</b>");
  });

  it("shows time, title, goal line, habits and footer", () => {
    // 90 work minutes in 2 sessions + one 10-minute break ends at 08:40.
    expect(msg.html).toContain("① <b>07:00–08:40</b> · Viết 1 bài Writing Task 2");
    expect(msg.html).toContain("<i>Đạt IELTS 7.0 · còn 112 ngày · ưu tiên 1</i>");
    expect(msg.html).toContain("<i>2 phiên, nghỉ 10 phút giữa các phiên</i>");
    expect(msg.html).toContain("21:00 · Đọc sách 20 phút");
    expect(msg.html).toContain("Uống đủ nước");
    expect(msg.html).toContain("mỗi phiên tối đa 50 phút");
  });

  it("escapes HTML in user text and marks done/partial items", () => {
    expect(msg.html).toContain("✓ <b>08:50–09:40</b> · <s>Code &lt;Login&gt; &amp; test</s>");
    expect(msg.html).toContain("hôm nay làm 50 phút, phần còn lại để hôm sau");
    // A single-session item has no session line.
    expect(msg.html.match(/phiên, nghỉ/g)).toHaveLength(1);
  });

  it("builds one button per item with the target action, under 64 bytes", () => {
    const row = msg.buttons?.[0] ?? [];
    expect(row.map((b) => b.label)).toEqual(["Xong việc 1", "✓ Việc 2"]);
    expect(parseCallback(row[0]!.data)).toEqual({
      kind: "task",
      dateKey: "2026-11-24",
      slot: 1,
      action: "done",
    });
    expect(parseCallback(row[1]!.data)).toMatchObject({ action: "undo" });
    for (const b of row) expect(new TextEncoder().encode(b.data).length).toBeLessThanOrEqual(64);
  });

  it("celebrates only when every item is done", () => {
    expect(msg.html).not.toContain("làm tốt lắm");
    const all = renderMorningMessage({
      ...view,
      items: view.items.map((i) => ({ ...i, done: true })),
    });
    expect(all.html).toContain("Xong cả 2 việc rồi");
  });

  it("asks yesterday's late habits, and drops all buttons once locked", () => {
    const logId = "0b5c2f1e-8d4a-4c3b-9e2f-1a2b3c4d5e6f";
    const withYesterday = renderMorningMessage({
      ...view,
      yesterday: {
        dateKey: "2026-11-23",
        eveningMinute: 21 * 60 + 30,
        habits: [
          // Before the evening message: already asked last night, not here.
          { habitId: "h1", title: "Đọc sách", minute: 21 * 60, chainKey: null, logId, done: true },
          {
            habitId: "h2",
            title: "Thiền",
            minute: 22 * 60 + 30,
            chainKey: null,
            logId,
            done: false,
          },
          // Not asked (no log row): no button.
          {
            habitId: "h3",
            title: "Giãn cơ",
            minute: 23 * 60,
            chainKey: null,
            logId: null,
            done: false,
          },
        ],
      },
    });
    expect(withYesterday.html).toContain("<b>Thói quen hôm qua</b>\n22:30 · Thiền");
    expect(withYesterday.html).not.toContain("Giãn cơ");
    expect(withYesterday.buttons?.[1]?.map((b) => b.label)).toEqual(["Hôm qua: Thiền"]);
    expect(parseCallback(withYesterday.buttons![1]![0]!.data)).toEqual({
      kind: "habit",
      dateKey: "2026-11-23",
      logId,
      target: "done",
    });

    const locked = renderMorningMessage({ ...view, locked: true });
    expect(locked.buttons).toEqual([]);
    expect(locked.html).toContain("Tin sáng đã chốt. Hãy cập nhật ở tin tối.");
  });

  it("has no buttons when nothing is planned", () => {
    const empty = renderMorningMessage({
      ...view,
      items: [],
      habits: [],
      footer: "Hôm nay lịch kín.",
    });
    expect(empty.buttons).toEqual([]);
    expect(empty.html).toContain("Hôm nay lịch kín.");
  });
});

describe("renderReason / renderFooter", () => {
  it("only mentions what matters", () => {
    expect(
      renderReason({ priority: 1, daysLeft: 60, behindPct: 2, postponeCount: 0, neglected: false }),
    ).toBe("còn 60 ngày · ưu tiên 1");
    expect(
      renderReason({ priority: 2, daysLeft: 5, behindPct: 12, postponeCount: 2, neglected: true }),
    ).toBe(
      "còn 5 ngày · ưu tiên 2 · chậm 12% so với kế hoạch · đã hoãn 2 lần · mấy hôm nay chưa đụng tới",
    );
  });

  it("explains short days and passed deadlines", () => {
    const footer = renderFooter(
      {
        notes: [
          { code: "fewer_items", planned: 1, wanted: 3 },
          { code: "deadline_passed", goalId: "g1" },
        ],
        scheduleStyle: "free",
      },
      25,
      { g1: "Chạy 10 km" },
    );
    expect(footer).toContain("không đủ chỗ cho 3 việc, mình chỉ xếp 1");
    expect(footer).toContain('"Chạy 10 km" đã qua hạn chót');
    expect(footer).toContain("mỗi phiên tối đa 25 phút");
  });
});

describe("parseCallback", () => {
  it("rejects malformed payloads", () => {
    for (const bad of [
      "",
      "t:2026112:1:done",
      "t:20261124:4:done",
      "t:20261124:1:drop",
      "t:20261332:1:done",
      "x:20261124:1:done",
    ]) {
      expect(parseCallback(bad)).toBeNull();
    }
  });
});
