import { describe, expect, it } from "vitest";
import { computeFreeSlots, subtract, totalMinutes } from "./free-slots";
import { block, habit, profile, t } from "./test-fixtures";

describe("subtract", () => {
  it("removes overlapping and nested intervals", () => {
    expect(
      subtract({ start: 0, end: 100 }, [
        { start: 10, end: 20 },
        { start: 15, end: 30 },
        { start: 50, end: 60 },
        { start: 55, end: 58 },
      ]),
    ).toEqual([
      { start: 0, end: 10 },
      { start: 30, end: 50 },
      { start: 60, end: 100 },
    ]);
  });

  it("ignores intervals outside the range", () => {
    expect(
      subtract({ start: 10, end: 20 }, [
        { start: 0, end: 5 },
        { start: 25, end: 30 },
      ]),
    ).toEqual([{ start: 10, end: 20 }]);
  });
});

describe("computeFreeSlots", () => {
  it("returns the waking day when nothing is busy", () => {
    expect(computeFreeSlots(profile(), [], [], 0)).toEqual([
      { start: t("06:00"), end: t("23:00") },
    ]);
  });

  it("subtracts blocks with a 10-minute buffer and drops short gaps", () => {
    const slots = computeFreeSlots(
      profile(),
      [block("07:00", "11:30"), block("13:00", "17:00"), block("11:50", "12:40")],
      [],
      0,
    );
    // 06:00–06:50 · (11:40–11:40 gone) · (12:50–12:50 gone) · 17:10–23:00
    expect(slots).toEqual([
      { start: t("06:00"), end: t("06:50") },
      { start: t("17:10"), end: t("23:00") },
    ]);
  });

  it("only uses blocks of the same weekday", () => {
    const slots = computeFreeSlots(profile(), [block("08:00", "20:00", 1)], [], 0);
    expect(totalMinutes(slots)).toBe(17 * 60);
  });

  it("subtracts timed habits on their days only; untimed habits take no time", () => {
    const slots = computeFreeSlots(
      profile(),
      [],
      [habit("read", "21:00", 20, [0]), habit("gym", "18:00", 60, [2]), habit("water", null)],
      0,
    );
    expect(slots).toEqual([
      { start: t("06:00"), end: t("20:50") },
      { start: t("21:30"), end: t("23:00") },
    ]);
  });

  it("gives a habit without a duration a default length", () => {
    const slots = computeFreeSlots(profile(), [], [habit("pray", "12:00", 0)], 0);
    expect(slots[0]?.end).toBe(t("11:50"));
    expect(slots[1]?.start).toBe(t("12:25"));
  });

  it("runs until midnight when sleep time is after midnight", () => {
    const slots = computeFreeSlots(profile({ sleepMinute: t("00:30") }), [], [], 0);
    expect(slots).toEqual([{ start: t("06:00"), end: 1440 }]);
  });

  it("handles a block that runs to midnight", () => {
    const slots = computeFreeSlots(
      profile({ sleepMinute: t("01:00") }),
      [block("22:00", "23:59")],
      [],
      0,
    );
    expect(slots.at(-1)?.end).toBe(t("21:50"));
  });

  it("rounds to 5-minute steps inward", () => {
    const slots = computeFreeSlots(profile(), [block("09:03", "10:02")], [], 0);
    expect(slots).toEqual([
      { start: t("06:00"), end: t("08:50") },
      { start: t("10:15"), end: t("23:00") },
    ]);
  });

  it("returns nothing for a fully booked day", () => {
    expect(computeFreeSlots(profile(), [block("06:00", "23:00")], [], 0)).toEqual([]);
  });
});
