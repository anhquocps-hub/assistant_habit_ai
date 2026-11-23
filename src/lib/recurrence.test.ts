import { describe, expect, it } from "vitest";
import { mondayOf, occursInWeekOf } from "./recurrence";

describe("recurrence", () => {
  it("finds the Monday of a week", () => {
    expect(mondayOf("2026-11-23")).toBe("2026-11-23"); // Monday
    expect(mondayOf("2026-11-29")).toBe("2026-11-23"); // Sunday
    expect(mondayOf("2026-12-02")).toBe("2026-11-30");
  });

  it("weekly blocks happen every week", () => {
    expect(occursInWeekOf({ repeatWeeks: 1, anchorDate: null }, "2027-05-05")).toBe(true);
  });

  it("every 2 weeks: anchor week, then every other week, never before the start", () => {
    const b = { repeatWeeks: 2, anchorDate: "2026-11-23" };
    expect(occursInWeekOf(b, "2026-11-24")).toBe(true);
    expect(occursInWeekOf(b, "2026-12-01")).toBe(false);
    expect(occursInWeekOf(b, "2026-12-09")).toBe(true);
    expect(occursInWeekOf(b, "2026-11-17")).toBe(false);
  });

  it("every 3 weeks, anchored on any day of the start week", () => {
    const b = { repeatWeeks: 3, anchorDate: "2026-11-26" }; // Thursday -> week of 23/11
    expect(occursInWeekOf(b, "2026-11-23")).toBe(true);
    expect(occursInWeekOf(b, "2026-11-30")).toBe(false);
    expect(occursInWeekOf(b, "2026-12-07")).toBe(false);
    expect(occursInWeekOf(b, "2026-12-14")).toBe(true);
  });

  it("works across a year boundary", () => {
    const b = { repeatWeeks: 2, anchorDate: "2026-12-28" };
    expect(occursInWeekOf(b, "2027-01-11")).toBe(true);
    expect(occursInWeekOf(b, "2027-01-04")).toBe(false);
  });
});
