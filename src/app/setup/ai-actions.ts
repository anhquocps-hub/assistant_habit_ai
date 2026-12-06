"use server";
/**
 * "Tạo lộ trình bằng AI" (giaidoan3.md B2). Uses the USER's own key (docs/03 §8), decrypted only
 * for this call and never logged. Returns a proposal; nothing is written to tasks here.
 */
import { z } from "zod";
import { proposeRoadmap, type Proposal } from "@/ai/propose";
import { providersFromStoredKey } from "@/ai/providers/from-user-key";
import { getDb } from "@/db/client";
import { createPlanRepo } from "@/db/plan-repo";
import { loadGoalForAi, loadUserKey, saveGeneration } from "@/db/roadmap-repo";
import { toDateKey } from "@/lib/time";
import { requireUser } from "@/server/session";
import type { ActionResult } from "./actions";

const InputSchema = z.object({
  goalId: z.string().uuid(),
  note: z.string().trim().max(1000).nullable(),
});

export async function generateRoadmapAction(input: unknown): Promise<ActionResult<Proposal>> {
  const user = await requireUser();
  const parsed = InputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const { goalId, note } = parsed.data;
  const db = getDb();

  const goal = await loadGoalForAi(db, user.id, goalId);
  if (!goal) return { ok: false, error: "goal_not_found" };
  const stored = await loadUserKey(db, user.id);
  if (!stored) return { ok: false, error: "no_key" };

  const providers = providersFromStoredKey(stored);
  if (!providers) return { ok: false, error: "key_unreadable" };
  const { provider, fallbackProvider } = providers;

  const today = toDateKey(new Date(), user.timeZone);
  let schedule;
  try {
    schedule = (await createPlanRepo(db).loadPlannerInput(user.id, today, user.timeZone)).input;
  } catch {
    // No saved profile yet: free time cannot be computed.
    return { ok: false, error: "no_profile" };
  }

  const started = Date.now();
  const result = await proposeRoadmap({
    provider,
    fallbackProvider,
    goal,
    schedule: { profile: schedule.profile, blocks: schedule.blocks, habits: schedule.habits },
    today,
    note,
  });

  try {
    await saveGeneration(db, user.id, goalId, result.record);
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "roadmap_record_failed",
        error: error instanceof Error ? error.name : "unknown",
      }),
    );
  }
  // Ids, timing and outcome only — never goal text or the key (docs/03 §9, §12).
  console.log(
    JSON.stringify({
      event: "roadmap_generated",
      userId: user.id,
      ok: result.ok,
      error: result.ok ? null : result.error,
      ms: Date.now() - started,
      provider: result.record.provider,
    }),
  );

  return result.ok
    ? { ok: true, data: result.proposal }
    : { ok: false, error: `ai_${result.error}` };
}
