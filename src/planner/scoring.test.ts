import { describe, expect, it } from "vitest";
import { buildReason, scoreOf, selectTasks } from "./scoring";
import { MONDAY, goal, task } from "./test-fixtures";

describe("buildReason / scoreOf", () => {
  it("counts priority, behind schedule, postpones and a near deadline", () => {
    // Started 2026-11-01, deadline 2026-11-30: on 11-23 expected ~76% done, actual 10%.
    const g = goal("a", 1, [task(60)], {
      startDate: "2026-11-01",
      deadline: "2026-11-30",
      totalMinutes: 1000,
      doneMinutes: 100,
    });
    const r = buildReason(g, 2, MONDAY);
    expect(r.daysLeft).toBe(7);
    expect(r.behindPct).toBe(66);
    // 30 (priority 1) + 40 (behind, capped) + 10 (2 postpones) + 15 (<= 7 days)
    expect(scoreOf(r, 0)).toBe(95);
    expect(scoreOf(r, 1)).toBe(75);
  });

  it("is not behind when ahead of schedule", () => {
    const g = goal("a", 3, [task(60)], { totalMinutes: 100, doneMinutes: 90 });
    expect(buildReason(g, 0, MONDAY).behindPct).toBe(0);
  });
});

describe("selectTasks", () => {
  it("picks the first pending task of each of 3 goals", () => {
    const goals = [
      goal("a", 1, [task(50), task(50)]),
      goal("b", 2, [task(50)]),
      goal("c", 3, [task(50)]),
    ];
    const { picked } = selectTasks(goals, MONDAY);
    expect(picked.map((c) => c.goal.id).sort()).toEqual(["a", "b", "c"]);
    expect(picked.every((c) => c.rankInGoal === 0)).toBe(true);
  });

  it("takes at most 2 tasks from the only goal", () => {
    const { picked } = selectTasks([goal("a", 1, [task(30), task(30), task(30)])], MONDAY);
    expect(picked).toHaveLength(2);
    expect(picked.map((c) => c.rankInGoal)).toEqual([0, 1]);
  });

  it("puts a goal neglected for 3 days first even with a low score", () => {
    const goals = [
      goal("a", 1, [task(50)], { daysSinceLastPlanned: 0 }),
      goal("b", 2, [task(50)], { daysSinceLastPlanned: 0 }),
      goal("c", 3, [task(50)], { daysSinceLastPlanned: 3 }),
      goal("d", 1, [task(50)], { daysSinceLastPlanned: 0 }),
    ];
    const { picked } = selectTasks(goals, MONDAY);
    expect(picked[0]?.goal.id).toBe("c");
    expect(picked[0]?.reason.neglected).toBe(true);
  });

  it("skips goals past their deadline and reports them", () => {
    const { picked, notes } = selectTasks(
      [goal("old", 1, [task(50)], { deadline: "2026-11-01" }), goal("ok", 2, [task(50), task(50)])],
      MONDAY,
    );
    expect(picked.map((c) => c.goal.id)).toEqual(["ok", "ok"]);
    expect(notes).toContainEqual({ code: "deadline_passed", goalId: "old" });
  });

  it("reports when there is nothing to do", () => {
    expect(selectTasks([goal("empty", 1, [])], MONDAY).notes).toContainEqual({ code: "no_tasks" });
    expect(selectTasks([], MONDAY).picked).toEqual([]);
  });

  it("is deterministic", () => {
    const goals = [goal("a", 2, [task(50)]), goal("b", 2, [task(50)]), goal("c", 2, [task(50)])];
    const first = selectTasks(goals, MONDAY).picked.map((c) => c.task.id);
    expect(selectTasks(goals, MONDAY).picked.map((c) => c.task.id)).toEqual(first);
  });
});
