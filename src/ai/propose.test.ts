import { describe, expect, it } from "vitest";
import { profile } from "@/planner/test-fixtures";
import { pickExistingTasks, proposeRoadmap, type GoalForAi } from "./propose";
import type { GenerateRequest, GenerateResult, LlmProvider } from "./providers/types";

const roadmap = {
  tasks: [
    { title: "Học 20 từ vựng chủ đề giáo dục", minutes: 30, week: 1 },
    { title: "Viết 1 đoạn thân bài Task 2", minutes: 50, week: 2 },
  ],
  later_phases: [{ title: "Luyện đề", purpose: "Làm đề đủ 4 kỹ năng", estimated_minutes: 600 }],
  assumptions: ["Thi IELTS Academic"],
};

function provider(results: GenerateResult<unknown>[], id: "openai" | "anthropic" = "openai") {
  const p = {
    id,
    model: "m",
    calls: [] as string[],
    async generate<T>(req: GenerateRequest<T>): Promise<GenerateResult<T>> {
      p.calls.push(req.user);
      return results[Math.min(p.calls.length - 1, results.length - 1)] as GenerateResult<T>;
    },
  };
  return p satisfies LlmProvider;
}

const usage = { inputTokens: 1, outputTokens: 1 };
const goal: GoalForAi = {
  title: "Đạt IELTS 7.0",
  deadline: "2027-03-16",
  currentLevel: "4.0",
  rank: 0,
  activeCount: 2,
  tasks: [
    { title: "Làm bài kiểm tra đầu vào", minutes: 90, done: true },
    { title: "Nghe 1 đề", minutes: 50, done: false },
  ],
};
const schedule = { profile: profile(), blocks: [], habits: [] };

describe("proposeRoadmap", () => {
  it("uses the goal's share of real free time and sends the existing tasks", async () => {
    const p = provider([{ ok: true, data: roadmap, raw: {}, model: "m", usage }]);
    const r = await proposeRoadmap({
      provider: p,
      goal,
      schedule,
      today: "2026-11-24",
      note: "chỉ học buổi tối",
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // 7 × 1020 free minutes × 62.5% (first of two goals).
    expect(r.proposal.weeklyMinutes).toBe(Math.floor(7 * 1020 * 0.625));
    expect(r.proposal.tasks).toHaveLength(2);
    expect(r.proposal.laterPhases[0]).toEqual({
      title: "Luyện đề",
      purpose: "Làm đề đủ 4 kỹ năng",
      minutes: 600,
    });
    const sent = p.calls[0]!;
    expect(sent).toContain("[đã xong] Làm bài kiểm tra đầu vào (90 phút)");
    expect(sent).toContain("chỉ học buổi tối");
    expect(r.record).toMatchObject({
      promptVersion: "roadmap.v2",
      provider: "openai",
      error: null,
    });
  });

  it("falls back to a second provider when the first cannot produce the format", async () => {
    const first = provider([{ ok: false, error: "unknown", model: "m" }]);
    const second = provider([{ ok: true, data: roadmap, raw: {}, model: "m2", usage }]);
    const r = await proposeRoadmap({
      provider: first,
      fallbackProvider: second,
      goal,
      schedule,
      today: "2026-11-24",
      note: null,
    });
    expect(r.ok).toBe(true);
    expect(second.calls).toHaveLength(1);
  });

  it("does not fall back on a bad key, and records the failure", async () => {
    const first = provider([{ ok: false, error: "invalid_key", model: "m" }]);
    const second = provider([{ ok: true, data: roadmap, raw: {}, model: "m2", usage }]);
    const r = await proposeRoadmap({
      provider: first,
      fallbackProvider: second,
      goal,
      schedule,
      today: "2026-11-24",
      note: null,
    });
    expect(r).toMatchObject({
      ok: false,
      error: "invalid_key",
      record: { error: "invalid_key", validatedOutput: null },
    });
    expect(second.calls).toHaveLength(0);
  });
});

describe("pickExistingTasks", () => {
  const make = (done: number, pending: number) => [
    ...Array.from({ length: done }, (_, i) => ({ title: `D${i}`, minutes: 30, done: true })),
    ...Array.from({ length: pending }, (_, i) => ({ title: `P${i}`, minutes: 30, done: false })),
  ];

  it("keeps everything when there are 20 or fewer", () => {
    expect(pickExistingTasks(make(5, 5))).toHaveLength(10);
  });

  it("keeps the last 10 done and the first 10 pending", () => {
    const r = pickExistingTasks(make(30, 30)).map((t) => t.title);
    expect(r).toHaveLength(20);
    expect(r.slice(0, 10)).toEqual(Array.from({ length: 10 }, (_, i) => `D${20 + i}`));
    expect(r.slice(10)).toEqual(Array.from({ length: 10 }, (_, i) => `P${i}`));
  });

  it("fills with more recent done tasks when few are pending", () => {
    const r = pickExistingTasks(make(30, 3)).map((t) => t.title);
    expect(r).toHaveLength(20);
    expect(r.filter((t) => t.startsWith("P"))).toEqual(["P0", "P1", "P2"]);
    expect(r[0]).toBe("D13");
  });
});
