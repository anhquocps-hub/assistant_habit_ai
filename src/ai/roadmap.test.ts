import { describe, expect, it } from "vitest";
import { buildRoadmapUserMessage } from "../../prompts/roadmap.v1";
import type { GenerateResult, LlmProvider } from "./providers/types";
import { generateRoadmap, ROADMAP_MAX_ATTEMPTS } from "./roadmap";
import { checkRoadmap } from "./roadmap-checks";
import type { Roadmap } from "./roadmap-schema";

const input = {
  goalTitle: "Đạt IELTS 7.0",
  deadline: "2027-03-16",
  today: "2026-11-23",
  daysLeft: 113,
  currentLevel: "Đang 5.5",
  weeklyMinutesForGoal: 420,
  constraints: null,
  weeksToPlan: 2 as const,
};

const goodRoadmap: Roadmap = {
  tasks: [
    { title: "Làm 1 đề Listening Cambridge 15, chấm và ghi lỗi", minutes: 60, week: 1 },
    { title: "Viết 1 bài Writing Task 2 chủ đề môi trường", minutes: 50, week: 1 },
    { title: "Học 20 từ vựng chủ đề giáo dục bằng thẻ", minutes: 30, week: 2 },
  ],
  later_phases: [{ title: "Luyện đề", purpose: "Làm đề đủ 4 kỹ năng", estimated_minutes: 2000 }],
  assumptions: [],
};

/** Fake provider that returns queued results in order. */
function fakeProvider(results: GenerateResult<unknown>[]): LlmProvider & { calls: number } {
  const p = {
    id: "anthropic" as const,
    model: "fake",
    calls: 0,
    async generate<T>(): Promise<GenerateResult<T>> {
      const r = results[Math.min(p.calls, results.length - 1)];
      p.calls++;
      return r as GenerateResult<T>;
    },
  };
  return p;
}

const usage = { inputTokens: 100, outputTokens: 200 };

describe("buildRoadmapUserMessage", () => {
  it("includes every input and handles missing values", () => {
    const msg = buildRoadmapUserMessage({ ...input, currentLevel: null });
    expect(msg).toContain("Đạt IELTS 7.0");
    expect(msg).toContain("còn 113 ngày");
    expect(msg).toContain("420");
    expect(msg).toContain("chưa rõ");
    expect(msg).toContain("Ràng buộc: không có");
  });
});

describe("generateRoadmap", () => {
  it("returns a validated roadmap with checks and feasibility", async () => {
    const provider = fakeProvider([{ ok: true, data: goodRoadmap, raw: {}, model: "fake", usage }]);
    const r = await generateRoadmap(provider, input);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.roadmap.tasks).toHaveLength(3);
    expect(r.feasibility.status).toBe("ok");
    expect(r.promptVersion).toBe("roadmap.v1");
  });

  it("retries on schema-invalid output, at most the max attempts", async () => {
    const bad = {
      ok: true,
      data: { tasks: [], later_phases: [], assumptions: [] },
      raw: {},
      model: "fake",
      usage,
    };
    const provider = fakeProvider([bad as GenerateResult<unknown>]);
    const r = await generateRoadmap(provider, input);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toBe("schema_invalid");
    expect(provider.calls).toBe(ROADMAP_MAX_ATTEMPTS);
  });

  it("succeeds when a retry returns valid output", async () => {
    const provider = fakeProvider([
      { ok: false, error: "schema_invalid", model: "fake" },
      { ok: true, data: goodRoadmap, raw: {}, model: "fake", usage },
    ]);
    const r = await generateRoadmap(provider, input);
    expect(r.ok).toBe(true);
    expect(provider.calls).toBe(2);
  });

  it("does not retry on an invalid key", async () => {
    const provider = fakeProvider([{ ok: false, error: "invalid_key", model: "fake" }]);
    const r = await generateRoadmap(provider, input);
    expect(r.ok).toBe(false);
    expect(provider.calls).toBe(1);
  });
});

describe("checkRoadmap", () => {
  it("finds no issues in a good roadmap", () => {
    expect(checkRoadmap(goodRoadmap, 420)).toEqual([]);
  });

  it("flags long, vague, duplicate, unaccented and over-budget tasks", () => {
    const codes = checkRoadmap(
      {
        ...goodRoadmap,
        tasks: [
          { title: "Luyện Writing", minutes: 200, week: 2 },
          { title: "Luyện Writing", minutes: 450, week: 1 },
          { title: "Do practice test", minutes: 10, week: 1 },
        ],
      },
      420,
    ).map((i) => i.code);
    expect(codes).toEqual(
      expect.arrayContaining([
        "task_too_long",
        "vague_title",
        "duplicate_title",
        "weeks_out_of_order",
        "missing_diacritics",
        "task_too_short",
        "week_over_budget",
      ]),
    );
  });
});
