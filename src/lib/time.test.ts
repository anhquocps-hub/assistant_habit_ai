import { describe, expect, it } from "vitest";
import {
  addDaysToDateKey,
  ceilToStep,
  daysBetween,
  floorToStep,
  formatHHmm,
  fromCompactDateKey,
  isValidTimeZone,
  isWithinWindow,
  parseHHmm,
  roundToStep,
  toCompactDateKey,
  toDateKey,
  toMinuteOfDay,
  toWeekday,
  weekdayOfDateKey,
  zonedToInstant,
} from "./time";

const VN = "Asia/Ho_Chi_Minh"; // UTC+7, no DST
const NY = "America/New_York"; // has DST

describe("HH:mm", () => {
  it("parses and formats", () => {
    expect(parseHHmm("00:00")).toBe(0);
    expect(parseHHmm("07:30")).toBe(450);
    expect(parseHHmm("23:59")).toBe(1439);
    expect(formatHHmm(450)).toBe("07:30");
    expect(formatHHmm(1440)).toBe("24:00");
  });

  it("rejects invalid values", () => {
    expect(() => parseHHmm("24:00")).toThrow();
    expect(() => parseHHmm("7:30")).toThrow();
    expect(() => parseHHmm("07:60")).toThrow();
    expect(() => formatHHmm(-1)).toThrow();
    expect(() => formatHHmm(1441)).toThrow();
    expect(() => formatHHmm(1.5)).toThrow();
  });
});

describe("rounding", () => {
  it("rounds to steps", () => {
    expect(roundToStep(452, 5)).toBe(450);
    expect(roundToStep(453, 5)).toBe(455);
    expect(ceilToStep(451, 5)).toBe(455);
    expect(floorToStep(459, 5)).toBe(455);
    expect(roundToStep(458, 15)).toBe(465);
  });
});

describe("time zone conversions", () => {
  it("uses the user's zone, not the server's, near midnight", () => {
    // 2026-11-22 17:30 UTC = 2026-11-23 00:30 in Vietnam.
    const instant = new Date("2026-11-22T17:30:00Z");
    expect(toDateKey(instant, VN)).toBe("2026-11-23");
    expect(toMinuteOfDay(instant, VN)).toBe(30);
    expect(toDateKey(instant, "UTC")).toBe("2026-11-22");
  });

  it("weekday 0 is Monday", () => {
    const mondayVN = new Date("2026-11-23T01:00:00Z"); // Mon 08:00 in VN
    expect(toWeekday(mondayVN, VN)).toBe(0);
    const sundayLateUTC = new Date("2026-11-22T18:00:00Z"); // Sun in UTC, Mon 01:00 in VN
    expect(toWeekday(sundayLateUTC, "UTC")).toBe(6);
    expect(toWeekday(sundayLateUTC, VN)).toBe(0);
    expect(weekdayOfDateKey("2026-11-23")).toBe(0);
    expect(weekdayOfDateKey("2026-11-22")).toBe(6);
  });

  it("converts local wall-clock time to an instant", () => {
    expect(zonedToInstant("2026-11-23", 7 * 60, VN).toISOString()).toBe("2026-11-23T00:00:00.000Z");
    expect(zonedToInstant("2026-11-23", 1440, VN).toISOString()).toBe("2026-11-23T17:00:00.000Z");
  });

  it("handles DST shifts", () => {
    // New York: EDT (UTC-4) in July, EST (UTC-5) in December.
    expect(zonedToInstant("2026-07-01", 9 * 60, NY).toISOString()).toBe("2026-07-01T13:00:00.000Z");
    expect(zonedToInstant("2026-12-01", 9 * 60, NY).toISOString()).toBe("2026-12-01T14:00:00.000Z");
  });
});

describe("date keys", () => {
  it("adds days across month and year boundaries", () => {
    expect(addDaysToDateKey("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDaysToDateKey("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDaysToDateKey("2028-03-01", -1)).toBe("2028-02-29");
  });

  it("counts days between", () => {
    expect(daysBetween("2026-11-23", "2027-03-16")).toBe(113);
    expect(daysBetween("2026-11-23", "2026-11-20")).toBe(-3);
  });

  it("round-trips compact keys for callback_data", () => {
    expect(toCompactDateKey("2026-11-23")).toBe("20261123");
    expect(fromCompactDateKey("20261123")).toBe("2026-11-23");
    expect(() => fromCompactDateKey("20261332")).toThrow();
    expect(() => toCompactDateKey("2026-02-30")).toThrow();
  });

  it("checks a send window, including across midnight", () => {
    expect(isWithinWindow(390, 390, 30)).toBe(true);
    expect(isWithinWindow(419, 390, 30)).toBe(true);
    expect(isWithinWindow(420, 390, 30)).toBe(false);
    expect(isWithinWindow(389, 390, 30)).toBe(false);
    expect(isWithinWindow(5, 1430, 30)).toBe(true);
  });

  it("validates time zones", () => {
    expect(isValidTimeZone(VN)).toBe(true);
    expect(isValidTimeZone("Mars/Olympus")).toBe(false);
  });
});
