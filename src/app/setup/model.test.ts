import { describe, expect, it } from "vitest";
import type { SetupData } from "@/db/setup-repo";
import {
  buildPreview,
  draftRemaining,
  fromSetupData,
  profileToInput,
  toPlannerInput,
} from "./model";

const data: SetupData = {
  email: "a@b.c",
  timeZone: "Asia/Ho_Chi_Minh",
  profile: null,
  goals: [
    {
      id: "g1",
      title: "IELTS",
      deadline: "2027-03-16",
      currentLevel: "4.0",
      status: "active",
      priority: 1,
      createdAt: "2026-11-20T00:00:00.000Z",
      tasks: [
        {
          id: "t1",
          title: "Viết Task 2",
          estimatedMinutes: 90,
          remainingMinutes: 90,
          done: false,
          isEstimate: false,
          dropped: false,
        },
        {
          id: "t2",
          title: "Nghe",
          estimatedMinutes: 50,
          remainingMinutes: 0,
          done: true,
          isEstimate: false,
          dropped: false,
        },
      ],
    },
    {
      id: "g2",
      title: "Guitar",
      deadline: "2027-06-01",
      currentLevel: "",
      status: "waiting",
      priority: null,
      createdAt: "2026-11-20T00:00:00.000Z",
      tasks: [
        {
          id: "t3",
          title: "Hợp âm",
          estimatedMinutes: 30,
          remainingMinutes: 30,
          done: false,
          isEstimate: false,
          dropped: false,
        },
      ],
    },
  ],
  blocks: [
    {
      weekday: 1,
      startMinute: 450,
      endMinute: 690,
      title: "Học",
      repeatWeeks: 1,
      anchorDate: null,
    },
  ],
  habits: [],
  telegram: { linked: false, code: null, codeExpiresAt: null },
  apiKey: null,
};

describe("setup model", () => {
  it("gives a new user sensible default times", () => {
    const s = fromSetupData(data);
    expect(s.profileSaved).toBe(false);
    expect(profileToInput(s.profile)).toMatchObject({
      wakeMinute: 360,
      sleepMinute: 1380,
      morningMessageMinute: 390,
      focusStartMinute: 420,
      focusEndMinute: 660,
      sessionMinutes: 50,
    });
  });

  it("feeds only active goals and pending tasks to the planner", () => {
    const input = toPlannerInput(fromSetupData(data), "2026-11-24");
    expect(input.goals.map((g) => g.title)).toEqual(["IELTS"]);
    expect(input.goals[0]!.pendingTasks.map((t) => t.title)).toEqual(["Viết Task 2"]);
    expect(input.goals[0]!.doneMinutes).toBe(50);
  });

  it("previews the same message the bot would send, avoiding the busy block", () => {
    const p = buildPreview(fromSetupData(data), "2026-11-24"); // Tuesday: class 07:30–11:30
    expect(p.view.items).toHaveLength(1);
    expect(p.view.items[0]).toMatchObject({ title: "Viết Task 2", minutes: 90, sessions: 2 });
    const start = p.view.items[0]!.startMinute;
    expect(start >= 690 + 10 || start + 100 <= 450 - 10).toBe(true);
    expect(p.overlay[0]).toMatchObject({ slot: 1, goalIndex: 0, spanMinutes: 100 });
  });

  it("treats an edited estimate like the server will", () => {
    expect(
      draftRemaining({
        key: "k",
        id: "x",
        title: "a",
        minutes: 60,
        done: false,
        remaining: 40,
        isEstimate: false,
        dropped: false,
      }),
    ).toBe(40);
    expect(
      draftRemaining({
        key: "k",
        id: null,
        title: "a",
        minutes: 60,
        done: false,
        remaining: null,
        isEstimate: false,
        dropped: false,
      }),
    ).toBe(60);
    expect(
      draftRemaining({
        key: "k",
        id: "x",
        title: "a",
        minutes: 60,
        done: true,
        remaining: 60,
        isEstimate: false,
        dropped: false,
      }),
    ).toBe(0);
  });

  it("leaves dropped tasks out of the plan, and previews the evening message", () => {
    const s = fromSetupData(data);
    s.goals[0]!.tasks[0]!.dropped = true;
    const p = buildPreview(s, "2026-11-24");
    expect(p.view.items.map((i) => i.title)).not.toContain("Viết Task 2");
    expect(p.evening.items.map((i) => i.title)).toEqual(p.view.items.map((i) => i.title));
    expect(p.evening.items.every((i) => i.status === "pending")).toBe(true);
    expect(p.evening.eveningMinute).toBe(21 * 60 + 30);
  });

  it("does not crash the preview on half-typed times", () => {
    const s = fromSetupData(data);
    s.profile.wake = "";
    expect(() => buildPreview(s, "2026-11-24")).not.toThrow();
  });
});
