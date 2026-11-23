import { describe, expect, it } from "vitest";
import { checkFeasibility } from "./feasibility";

const base = {
  weeklyMinutesForGoal: 600, // usable: 390/week
  daysLeft: 70, // 10 weeks -> capacity 3900
  taskMinutes: 700,
  laterPhaseMinutes: 2000,
  taskMinutesByWeek: { 1: 350, 2: 350 },
};

describe("checkFeasibility", () => {
  it("is ok when required minutes fit comfortably", () => {
    const r = checkFeasibility(base);
    expect(r.capacityMinutes).toBe(3900);
    expect(r.requiredMinutes).toBe(2700);
    expect(r.status).toBe("ok");
    expect(r.overloadedWeeks).toEqual([]);
  });

  it("is tight when close to capacity", () => {
    expect(checkFeasibility({ ...base, laterPhaseMinutes: 2900 }).status).toBe("tight");
  });

  it("is tight when one week is overloaded even if the total fits", () => {
    const r = checkFeasibility({ ...base, taskMinutesByWeek: { 1: 500, 2: 200 } });
    expect(r.status).toBe("tight");
    expect(r.overloadedWeeks).toEqual([1]);
  });

  it("treats up to 10% over capacity as tight, not insufficient", () => {
    // capacity 3900; 4290 is exactly +10%.
    expect(checkFeasibility({ ...base, laterPhaseMinutes: 4290 - 700 }).status).toBe("tight");
    expect(checkFeasibility({ ...base, laterPhaseMinutes: 4300 - 700 }).status).toBe(
      "insufficient",
    );
  });

  it("is insufficient when required exceeds capacity", () => {
    expect(checkFeasibility({ ...base, laterPhaseMinutes: 5000 }).status).toBe("insufficient");
  });

  it("handles a passed deadline", () => {
    const r = checkFeasibility({ ...base, daysLeft: 0 });
    expect(r.status).toBe("deadline_passed");
    expect(r.capacityMinutes).toBe(0);
  });

  it("handles zero free time", () => {
    const r = checkFeasibility({ ...base, weeklyMinutesForGoal: 0 });
    expect(r.ratio).toBe(Infinity);
    expect(r.status).toBe("insufficient");
  });
});
