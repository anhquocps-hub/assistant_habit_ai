import { describe, expect, it } from "vitest";
import { parseLooseTime, stepTime } from "./time-input";

describe("parseLooseTime", () => {
  it("accepts the usual ways people type a time", () => {
    expect(parseLooseTime("18")).toBe("18:00");
    expect(parseLooseTime("7")).toBe("07:00");
    expect(parseLooseTime("1800")).toBe("18:00");
    expect(parseLooseTime("930")).toBe("09:30");
    expect(parseLooseTime("9:5")).toBe("09:05");
    expect(parseLooseTime("18:00")).toBe("18:00");
    expect(parseLooseTime("18.30")).toBe("18:30");
    expect(parseLooseTime("18h30")).toBe("18:30");
    expect(parseLooseTime(" 06:45 ")).toBe("06:45");
  });

  it("returns empty for empty and null for nonsense", () => {
    expect(parseLooseTime("")).toBe("");
    expect(parseLooseTime("24:00")).toBeNull();
    expect(parseLooseTime("18:60")).toBeNull();
    expect(parseLooseTime("abc")).toBeNull();
    expect(parseLooseTime("12345")).toBeNull();
  });
});

describe("stepTime", () => {
  it("moves by minutes and wraps around midnight", () => {
    expect(stepTime("18:00", 5)).toBe("18:05");
    expect(stepTime("00:00", -5)).toBe("23:55");
    expect(stepTime("", 5)).toBe("00:05");
  });
});
