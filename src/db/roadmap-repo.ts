/** DB access for "Tạo lộ trình bằng AI" (giaidoan3.md B2). Every query is scoped to the user. */
import { and, asc, eq, isNull } from "drizzle-orm";
import type { GenerationRecord, GoalForAi } from "@/ai/propose";
import type { EncryptedSecret } from "@/lib/crypto";
import type { getDb } from "./client";
import { goals, llmKeys, roadmapGenerations, tasks } from "./schema";

type Db = ReturnType<typeof getDb>;

export interface StoredKey {
  provider: "anthropic" | "openai";
  encrypted: EncryptedSecret;
  baseUrl: string | null;
  model: string | null;
}

export async function loadUserKey(db: Db, userId: string): Promise<StoredKey | null> {
  const [k] = await db.select().from(llmKeys).where(eq(llmKeys.userId, userId)).limit(1);
  if (!k) return null;
  return {
    provider: k.provider as "anthropic" | "openai",
    encrypted: { ciphertext: k.ciphertext, iv: k.iv, authTag: k.authTag, keyVersion: k.keyVersion },
    baseUrl: k.baseUrl,
    model: k.model,
  };
}

/** The goal with its tasks in list order, plus its rank among the user's active goals. */
export async function loadGoalForAi(
  db: Db,
  userId: string,
  goalId: string,
): Promise<GoalForAi | null> {
  const userGoals = await db
    .select()
    .from(goals)
    .where(and(eq(goals.userId, userId), isNull(goals.deletedAt)))
    .orderBy(asc(goals.priority));
  const goal = userGoals.find((g) => g.id === goalId);
  if (!goal) return null;

  const active = userGoals.filter((g) => g.status === "active" && g.priority != null);
  const rank = goal.status === "active" ? active.findIndex((g) => g.id === goalId) : -1;

  const taskRows = await db
    .select()
    .from(tasks)
    .where(and(eq(tasks.goalId, goalId), eq(tasks.userId, userId), isNull(tasks.deletedAt)))
    .orderBy(asc(tasks.position));

  return {
    title: goal.title,
    deadline: goal.deadline,
    currentLevel: goal.currentLevel,
    rank: rank >= 0 ? rank : null,
    activeCount: active.length,
    tasks: taskRows
      .filter((t) => t.status !== "dropped")
      .map((t) => ({ title: t.title, minutes: t.estimatedMinutes, done: t.status === "done" })),
  };
}

export async function saveGeneration(
  db: Db,
  userId: string,
  goalId: string,
  record: GenerationRecord,
): Promise<void> {
  await db.insert(roadmapGenerations).values({
    userId,
    goalId,
    promptVersion: record.promptVersion,
    provider: record.provider === "anthropic" ? "anthropic" : "openai",
    model: record.model,
    rawOutput: record.rawOutput as object,
    validatedOutput: record.validatedOutput as object | null,
    error: record.error,
  });
}
