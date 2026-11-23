import { describe, expect, it } from "vitest";
import { block, habit, profile, t } from "./test-fixtures";
import { goalShare, weeklyFreeMinutes, weeklyMinutesForGoal } from "./weekly-capacity";

describe("weeklyFreeMinutes", () => {
  it("adds up 7 days of free time", () => {
    // 06:00–23:00 every day = 1020 min/day.
    expect(weeklyFreeMinutes(profile(), [], [], "2026-11-23")).toBe(7 * 1020);
  });

  it("subtracts blocks and habits on their days", () => {
    const busyMonday = block("08:00", "12:00", 0); // 4h + 2×10 min buffer
    const free = weeklyFreeMinutes(
      profile(),
      [busyMonday],
      [habit("read", "21:00", 20, [0, 1])],
      "2026-11-23",
    );
    expect(free).toBe(7 * 1020 - 260 - 2 * 40);
  });

  it("counts a block repeating every 2 weeks only in its weeks", () => {
    const every2 = { ...block("06:00", "23:00", 2), repeatWeeks: 2, anchorDate: "2026-11-23" };
    expect(weeklyFreeMinutes(profile(), [every2], [], "2026-11-23")).toBe(6 * 1020);
    expect(weeklyFreeMinutes(profile(), [every2], [], "2026-11-30")).toBe(7 * 1020);
  });

  it("starts from any day, not only Monday", () => {
    const fromWed = weeklyFreeMinutes(profile({ sleepMinute: t("22:00") }), [], [], "2026-11-25");
    expect(fromWed).toBe(7 * 960);
  });
});

describe("goalShare", () => {
  it("splits 50/30/20 with three goals, 5:3 with two, 100% with one", () => {
    expect([0, 1, 2].map((r) => goalShare(r, 3))).toEqual([0.5, 0.3, 0.2]);
    expect([0, 1].map((r) => goalShare(r, 2))).toEqual([0.625, 0.375]);
    expect(goalShare(0, 1)).toBe(1);
  });

  it("treats a goal that is not active as the last one", () => {
    expect(goalShare(null, 2)).toBe(0.2);
    expect(goalShare(null, 0)).toBe(1);
    expect(goalShare(null, 3)).toBe(0.2);
  });

  it("rounds the minutes down", () => {
    expect(weeklyMinutesForGoal(1001, 1, 3)).toBe(300);
  });
});
