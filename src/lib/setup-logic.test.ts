import { describe, expect, it } from "vitest";
import { completeness } from "./completeness";
import {
  applySuggestion,
  eveningTimeAfter,
  habitSuggestions,
  habitsAfterEvening,
  sleepMinutes,
  type HabitDraft,
} from "./habits";
import { parseHHmm as t } from "./time";
import {
  GRID_END,
  blockBox,
  isValidBlock,
  minuteAtOffset,
  moveBlock,
  newBlockAt,
  resizeBlock,
} from "./week-grid";

describe("week grid", () => {
  it("maps pixels to minutes (28px per hour from 06:00)", () => {
    expect(minuteAtOffset(0)).toBe(t("06:00"));
    expect(minuteAtOffset(28 * 3)).toBe(t("09:00"));
    expect(minuteAtOffset(-50)).toBe(t("06:00"));
    expect(minuteAtOffset(99999)).toBe(GRID_END);
  });

  it("creates a one-hour block snapped to 15 minutes, kept inside the grid", () => {
    expect(newBlockAt(2, t("09:08"), "Mới")).toMatchObject({
      weekday: 2,
      startMinute: t("09:15"),
      endMinute: t("10:15"),
    });
    expect(newBlockAt(0, t("23:50"), "Mới")).toMatchObject({
      startMinute: t("23:00"),
      endMinute: GRID_END,
    });
  });

  it("moves a block keeping its length and grab point, across days", () => {
    const b = {
      weekday: 0 as const,
      startMinute: t("08:00"),
      endMinute: t("10:00"),
      title: "Học",
      repeatWeeks: 1,
      anchorDate: null,
    };
    expect(moveBlock(b, 3, t("13:20"), 30)).toMatchObject({
      weekday: 3,
      startMinute: t("12:45"),
      endMinute: t("14:45"),
    });
    expect(moveBlock(b, 0, t("23:50"), 0)).toMatchObject({
      startMinute: t("22:00"),
      endMinute: GRID_END,
    });
  });

  it("resizes but never below 15 minutes", () => {
    const b = {
      weekday: 0 as const,
      startMinute: t("08:00"),
      endMinute: t("09:00"),
      title: "Học",
      repeatWeeks: 1,
      anchorDate: null,
    };
    expect(resizeBlock(b, t("10:22")).endMinute).toBe(t("10:15"));
    expect(resizeBlock(b, t("07:00")).endMinute).toBe(t("08:15"));
  });

  it("computes the box and validates", () => {
    expect(blockBox(t("07:00"), t("08:30"))).toEqual({ top: 28, height: 42 });
    expect(blockBox(t("05:00"), t("06:30")).top).toBe(0);
    expect(isValidBlock({ startMinute: 600, endMinute: 600 })).toBe(false);
  });
});

const h = (
  key: string,
  title: string,
  at: string | null,
  dur = 20,
  days = [0, 1, 2, 3, 4, 5, 6],
): HabitDraft => ({
  key,
  title,
  minute: at ? t(at) : null,
  durationMinutes: dur,
  weekdays: days as HabitDraft["weekdays"],
  chainKey: null,
});

describe("habits", () => {
  it("suggests the sleep → wake chain and near habits", () => {
    const s = habitSuggestions([
      h("a", "Ngủ sớm", "22:30", 0),
      h("b", "Dậy sớm", "05:30", 0),
      h("c", "Đọc sách", "21:00", 20),
      h("d", "Thiền", "21:30", 10),
    ]);
    expect(s).toContainEqual({ type: "chain", sleepKey: "a", wakeKey: "b" });
    expect(s).toContainEqual({ type: "near", firstKey: "c", secondKey: "d", gap: 10 });
  });

  it("does not suggest merging habits on different days or far apart", () => {
    expect(
      habitSuggestions([h("a", "Chạy", "06:00", 30, [0]), h("b", "Đọc", "06:40", 20, [1])]),
    ).toEqual([]);
    expect(habitSuggestions([h("a", "Chạy", "06:00", 30), h("b", "Đọc", "08:00", 20)])).toEqual([]);
  });

  it("merges a chain into one habit and moves the times to the profile", () => {
    const r = applySuggestion(
      [h("a", "Ngủ sớm", "22:30", 0), h("x", "Đọc", "21:00"), h("b", "Dậy sớm", "05:30", 0)],
      { type: "chain", sleepKey: "a", wakeKey: "b" },
      "new",
      "Ngủ sớm → dậy sớm",
    );
    expect(r.habits.map((x) => x.title)).toEqual(["Ngủ sớm → dậy sớm", "Đọc"]);
    expect(r.habits[0]).toMatchObject({ minute: null, chainKey: "sleep_wake" });
    expect(r.profilePatch).toEqual({ sleepMinute: t("22:30"), wakeMinute: t("05:30") });
  });

  it("merges near habits into 'A, rồi B' covering both", () => {
    const r = applySuggestion(
      [h("c", "Đọc sách", "21:00", 20), h("d", "Thiền", "21:30", 10)],
      { type: "near", firstKey: "c", secondKey: "d", gap: 10 },
      "n",
      "",
    );
    expect(r.habits).toEqual([
      expect.objectContaining({
        title: "Đọc sách, rồi Thiền",
        minute: t("21:00"),
        durationMinutes: 40,
      }),
    ]);
  });

  it("finds habits after the evening message and proposes a later evening time", () => {
    const late = habitsAfterEvening(
      [h("a", "Đọc", "22:00", 20), h("b", "Chạy", "06:00")],
      t("21:30"),
    );
    expect(late.map((x) => x.key)).toEqual(["a"]);
    expect(eveningTimeAfter(late[0]!)).toBe(t("22:30"));
  });

  it("computes sleep length across midnight", () => {
    expect(sleepMinutes(t("23:00"), t("06:00"))).toBe(7 * 60);
    expect(sleepMinutes(t("00:30"), t("05:30"))).toBe(5 * 60);
  });
});

describe("completeness", () => {
  const base = {
    profileSaved: true,
    goals: [{ title: "IELTS", deadline: "2027-03-16", currentLevel: "4.0", taskCount: 3 }],
    blockCount: 2,
    habitCount: 1,
    telegramLinked: true,
  };

  it("is 100% when everything is there", () => {
    expect(completeness(base)).toEqual({ pct: 100, hint: { code: "done" } });
  });

  it("points to the first missing piece", () => {
    const r = completeness({
      ...base,
      goals: [{ ...base.goals[0]!, taskCount: 0 }],
      telegramLinked: false,
    });
    expect(r.hint).toEqual({ code: "goal_tasks", n: 1 });
    expect(r.pct).toBe(78); // 7 of 9 checks pass
    expect(completeness({ ...base, profileSaved: false, goals: [] }).hint).toEqual({
      code: "profile",
    });
  });
});
