import { describe, expect, it } from "vitest";
import { buildDailyPlan, type PlannerInput } from "./build";
import { fitIntoSlots } from "./fit";
import { selectTasks } from "./scoring";
import { MONDAY, block, goal, habit, profile, t, task } from "./test-fixtures";
import { validatePlan } from "./validate";

function input(overrides: Partial<PlannerInput> = {}): PlannerInput {
  return {
    dateKey: MONDAY,
    profile: profile(),
    blocks: [],
    habits: [],
    goals: [goal("a", 1, [task(50), task(50)]), goal("b", 2, [task(50)]), goal("c", 3, [task(50)])],
    ...overrides,
  };
}

function overlaps(items: { startMinute: number; minutes: number }[]): boolean {
  const s = [...items].sort((a, b) => a.startMinute - b.startMinute);
  return s.some((x, i) => i > 0 && x.startMinute < s[i - 1]!.startMinute + s[i - 1]!.minutes);
}

describe("buildDailyPlan", () => {
  it("plans 3 tasks on a normal day, numbered in time order, inside the focus window", () => {
    const plan = buildDailyPlan(input({ blocks: [block("13:00", "17:00")] }));
    expect(plan.items).toHaveLength(3);
    expect(plan.items.map((i) => i.slot)).toEqual([1, 2, 3]);
    expect(overlaps(plan.items)).toBe(false);
    // Priority 1 goal gets the first focus slot.
    expect(plan.items[0]).toMatchObject({ goalId: "a", startMinute: t("07:00"), minutes: 50 });
    expect(plan.scheduleStyle).toBe("focus");
    expect(
      plan.items.every(
        (i) => i.startMinute + i.minutes <= t("13:00") - 10 || i.startMinute >= t("17:10"),
      ),
    ).toBe(true);
  });

  it("never schedules on top of busy blocks or habits", () => {
    const plan = buildDailyPlan(
      input({
        blocks: [block("06:00", "12:00"), block("12:50", "18:00")],
        habits: [habit("read", "19:00", 30)],
      }),
    );
    for (const i of plan.items) {
      const end = i.startMinute + i.minutes;
      expect(i.startMinute).toBeGreaterThanOrEqual(t("18:10"));
      expect(end <= t("18:50") || i.startMinute >= t("19:40")).toBe(true);
    }
    expect(overlaps(plan.items)).toBe(false);
  });

  it("plans nothing on a fully booked day and says so", () => {
    const plan = buildDailyPlan(input({ blocks: [block("06:00", "23:00")] }));
    expect(plan.items).toEqual([]);
    expect(plan.notes).toContainEqual({ code: "no_free_time" });
    expect(plan.scheduleStyle).toBe("none");
  });

  it("plans fewer tasks when free time is short, instead of squeezing", () => {
    // Free: 06:00–07:20 only (80 min) -> budget 50 min -> one 50-minute task.
    const plan = buildDailyPlan(input({ blocks: [block("07:30", "23:00")] }));
    expect(plan.items).toHaveLength(1);
    expect(plan.notes).toContainEqual({ code: "fewer_items", planned: 1, wanted: 3 });
  });

  it("time-boxes a task longer than the session", () => {
    const plan = buildDailyPlan(input({ goals: [goal("a", 1, [task(120)])] }));
    expect(plan.items[0]).toMatchObject({ minutes: 50, isPartial: true });
  });

  it("time-boxes a task longer than any free gap", () => {
    const plan = buildDailyPlan(
      input({
        profile: profile({ sessionMinutes: 90, focusStartMinute: null, focusEndMinute: null }),
        blocks: [block("06:40", "23:00")],
        goals: [goal("a", 1, [task(90)])],
      }),
    );
    // Free 06:00–06:30 (30 min), budget 15 -> below the 25-minute minimum: nothing planned.
    expect(plan.items).toEqual([]);
    const roomier = buildDailyPlan(
      input({
        profile: profile({ sessionMinutes: 90, focusStartMinute: null, focusEndMinute: null }),
        blocks: [block("07:20", "08:00"), block("09:00", "23:00")],
        goals: [goal("a", 1, [task(90)])],
      }),
    );
    // Free 06:00–07:10 (70) + 08:10–08:50 (40) = 110, budget 70 -> 70 of 90 minutes.
    expect(roomier.items[0]).toMatchObject({
      startMinute: t("06:00"),
      minutes: 70,
      isPartial: true,
    });
  });

  it("keeps short tasks whole", () => {
    const plan = buildDailyPlan(input({ goals: [goal("a", 1, [task(15), task(20)])] }));
    expect(plan.items.map((i) => i.minutes).sort()).toEqual([15, 20]);
    expect(plan.items.every((i) => !i.isPartial)).toBe(true);
  });

  it("works across a sleep time after midnight", () => {
    const plan = buildDailyPlan(
      input({ profile: profile({ sleepMinute: t("01:00") }), blocks: [block("06:00", "20:00")] }),
    );
    expect(plan.items.length).toBeGreaterThan(0);
    expect(plan.items.every((i) => i.startMinute + i.minutes <= 1440)).toBe(true);
  });

  it("lists today's habits in time order, untimed last", () => {
    const plan = buildDailyPlan(
      input({
        habits: [habit("water", null), habit("read", "21:00"), habit("run", "06:00", 30, [2])],
      }),
    );
    expect(plan.habitsToday.map((h) => h.id)).toEqual(["read", "water"]);
  });

  it("never exceeds the 65% budget", () => {
    const plan = buildDailyPlan(input({ profile: profile({ sessionMinutes: 90 }) }));
    const used = plan.items.reduce((s, i) => s + i.minutes, 0);
    expect(used).toBeLessThanOrEqual(plan.budgetMinutes);
  });

  it("is deterministic", () => {
    const same = input();
    expect(buildDailyPlan(structuredClone(same))).toEqual(buildDailyPlan(structuredClone(same)));
  });
});

describe("validatePlan", () => {
  it("accepts what the fitter produces and rejects overlaps", () => {
    const slots = [{ start: t("06:00"), end: t("12:00") }];
    const { picked } = selectTasks([goal("a", 1, [task(50), task(50)])], MONDAY);
    const { items, budgetMinutes } = fitIntoSlots(picked, slots, profile());
    expect(validatePlan(items, slots, budgetMinutes).ok).toBe(true);

    const bad = items.map((i) => ({ ...i, startMinute: t("07:00") }));
    const result = validatePlan(bad, slots, budgetMinutes);
    expect(result.ok).toBe(false);
    expect(result.errors.join()).toMatch(/overlaps/);
  });

  it("rejects items outside free time or over budget", () => {
    const slots = [{ start: t("06:00"), end: t("07:00") }];
    const item = {
      slot: 1 as const,
      taskId: "x",
      goalId: "g",
      startMinute: t("06:30"),
      minutes: 60,
      isPartial: false,
      inFocusWindow: false,
      reason: {
        priority: 1 as const,
        daysLeft: 10,
        behindPct: 0,
        postponeCount: 0,
        neglected: false,
      },
    };
    const r = validatePlan([item], slots, 30);
    expect(r.errors.join()).toMatch(/outside free time/);
    expect(r.errors.join()).toMatch(/exceeds budget/);
  });
});
