import {
  ROADMAP_PROMPT_VERSION,
  ROADMAP_SYSTEM_PROMPT,
  buildRoadmapUserMessage,
  type RoadmapPromptInput,
} from "../../prompts/roadmap.v2";
import {
  USABLE_FREE_TIME_RATIO,
  checkFeasibility,
  type FeasibilityResult,
} from "@/planner/feasibility";
import type { LlmErrorKind, LlmProvider, LlmUsage } from "./providers/types";
import { checkRoadmap, minutesByWeek, type RoadmapIssue } from "./roadmap-checks";
import { RoadmapOutputSchema, RoadmapSchema, type Roadmap } from "./roadmap-schema";

export function usableWeeklyMinutes(weeklyFreeMinutes: number): number {
  return Math.floor(weeklyFreeMinutes * USABLE_FREE_TIME_RATIO);
}

/** Call once, then retry at most twice on bad output (docs/03 §8). */
export const ROADMAP_MAX_ATTEMPTS = 3;
const RETRYABLE: LlmErrorKind[] = ["schema_invalid", "overloaded"];

export interface RoadmapAttempt {
  ok: boolean;
  error?: LlmErrorKind;
  detail?: string;
  raw?: unknown;
  usage?: LlmUsage;
}

export type RoadmapResult =
  | {
      ok: true;
      roadmap: Roadmap;
      issues: RoadmapIssue[];
      feasibility: FeasibilityResult;
      promptVersion: string;
      model: string;
      attempts: RoadmapAttempt[];
    }
  | {
      ok: false;
      error: LlmErrorKind;
      promptVersion: string;
      model: string;
      attempts: RoadmapAttempt[];
    };

export interface GenerateRoadmapOptions {
  effort?: "low" | "medium" | "high";
  /** Override ROADMAP_MAX_ATTEMPTS (the web uses 2 to stay within the request time limit). */
  maxAttempts?: number;
}

/**
 * Generates a 2–3 week roadmap. The result is a PROPOSAL: the caller must show it to the user
 * for review before saving tasks (docs/01 §11).
 */
export async function generateRoadmap(
  provider: LlmProvider,
  input: RoadmapPromptInput,
  options: GenerateRoadmapOptions = {},
): Promise<RoadmapResult> {
  const attempts: RoadmapAttempt[] = [];
  // The model plans against the USABLE budget (60–70% of free time, docs/01 §10), the same number
  // the feasibility check uses. `input.weeklyMinutesForGoal` is the raw free time.
  const weeklyBudget = usableWeeklyMinutes(input.weeklyMinutesForGoal);
  const user = buildRoadmapUserMessage({ ...input, weeklyMinutesForGoal: weeklyBudget });
  let lastError: LlmErrorKind = "unknown";
  let model = provider.model;

  const maxAttempts = options.maxAttempts ?? ROADMAP_MAX_ATTEMPTS;
  for (let i = 0; i < maxAttempts; i++) {
    const result = await provider.generate({
      system: ROADMAP_SYSTEM_PROMPT,
      user,
      schema: RoadmapOutputSchema,
      maxTokens: 16000,
      effort: options.effort,
    });
    model = result.model;

    if (!result.ok) {
      attempts.push({
        ok: false,
        error: result.error,
        detail: result.detail,
        raw: result.raw,
        usage: result.usage,
      });
      lastError = result.error;
      if (!RETRYABLE.includes(result.error)) break;
      continue;
    }

    const parsed = RoadmapSchema.safeParse(result.data);
    if (!parsed.success) {
      attempts.push({
        ok: false,
        error: "schema_invalid",
        detail: parsed.error.issues
          .slice(0, 3)
          .map((i) => `${i.path.join(".")}: ${i.message}`)
          .join("; "),
        raw: result.raw,
        usage: result.usage,
      });
      lastError = "schema_invalid";
      continue;
    }

    attempts.push({ ok: true, raw: result.raw, usage: result.usage });
    const roadmap = parsed.data;
    const byWeek = minutesByWeek(roadmap);
    return {
      ok: true,
      roadmap,
      issues: checkRoadmap(roadmap, weeklyBudget),
      feasibility: checkFeasibility({
        weeklyMinutesForGoal: input.weeklyMinutesForGoal,
        daysLeft: input.daysLeft,
        taskMinutes: roadmap.tasks.reduce((s, t) => s + t.minutes, 0),
        laterPhaseMinutes: roadmap.later_phases.reduce((s, p) => s + p.estimated_minutes, 0),
        taskMinutesByWeek: byWeek,
      }),
      promptVersion: ROADMAP_PROMPT_VERSION,
      model,
      attempts,
    };
  }

  return { ok: false, error: lastError, promptVersion: ROADMAP_PROMPT_VERSION, model, attempts };
}
