"use server";
/**
 * Server Actions for the setup page. Each one verifies the session (requireUser), validates
 * its input with Zod (docs/03 §5), and touches only that user's rows.
 * Errors are returned as codes; src/copy/web.ts turns them into Vietnamese.
 */
import { redirect } from "next/navigation";
import { checkApiKey } from "@/ai/key-check";
import { getDb } from "@/db/client";
import {
  deleteAllUserData,
  deleteLlmKey,
  saveLlmKey,
  setLinkCode,
  unlinkTelegram,
} from "@/db/accounts";
import { saveBlocks, saveGoals, saveHabits, saveProfile, saveTasks } from "@/db/setup-repo";
import { encryptSecret, lastFour } from "@/lib/crypto";
import { validateGatewayUrl } from "@/lib/gateway-url";
import { generateLinkCode, linkCodeExpiry } from "@/lib/link-code";
import {
  ApiKeySchema,
  BlocksSchema,
  GoalsStepSchema,
  HabitsStepSchema,
  ProfileSchema,
} from "@/lib/setup-schemas";
import { requireUser } from "@/server/session";
import { createSupabaseServer } from "@/server/supabase";
import { eq } from "drizzle-orm";
import { users } from "@/db/schema";

export type ActionResult<T = null> = { ok: true; data: T } | { ok: false; error: string };

function invalid(issues: { message: string }[]): { ok: false; error: string } {
  return { ok: false, error: issues[0]?.message ?? "invalid" };
}

function logFailure(action: string, error: unknown) {
  // Ids and error names only, never user content (docs/03 §9).
  console.error(
    JSON.stringify({
      event: "action_failed",
      action,
      error: error instanceof Error ? error.name : "unknown",
    }),
  );
}

export async function saveProfileAction(input: unknown): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = ProfileSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error.issues);
  try {
    await saveProfile(getDb(), user.id, parsed.data);
    return { ok: true, data: null };
  } catch (error) {
    logFailure("saveProfile", error);
    return { ok: false, error: "server" };
  }
}

/** Step 2 in ONE request: the goal list, then every goal's task list. */
export async function saveGoalsStepAction(
  input: unknown,
): Promise<ActionResult<{ goalIds: Record<string, string>; taskIds: Record<string, string> }>> {
  const user = await requireUser();
  const parsed = GoalsStepSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error.issues);
  try {
    // One transaction: a failed task list never leaves the goal list half saved.
    const data = await getDb().transaction(async (tx) => {
      const goalIds = await saveGoals(tx, user.id, parsed.data.goals);
      const taskIds: Record<string, string> = {};
      for (const [goalKey, tasks] of Object.entries(parsed.data.tasks)) {
        const goalId = goalIds[goalKey];
        if (goalId) Object.assign(taskIds, await saveTasks(tx, user.id, goalId, tasks));
      }
      return { goalIds, taskIds };
    });
    return { ok: true, data };
  } catch (error) {
    logFailure("saveGoalsStep", error);
    return { ok: false, error: "server" };
  }
}

export async function saveBlocksAction(input: unknown): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = BlocksSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error.issues);
  try {
    await saveBlocks(getDb(), user.id, parsed.data);
    return { ok: true, data: null };
  } catch (error) {
    logFailure("saveBlocks", error);
    return { ok: false, error: "server" };
  }
}

/** Step 4 in ONE request: the profile (merging sleep/wake changes it) and the habits. */
export async function saveHabitsStepAction(
  input: unknown,
): Promise<ActionResult<Record<string, string>>> {
  const user = await requireUser();
  const parsed = HabitsStepSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error.issues);
  try {
    const data = await getDb().transaction(async (tx) => {
      await saveProfile(tx, user.id, parsed.data.profile);
      return saveHabits(tx, user.id, parsed.data.habits);
    });
    return { ok: true, data };
  } catch (error) {
    logFailure("saveHabitsStep", error);
    return { ok: false, error: "server" };
  }
}

export async function createLinkCodeAction(): Promise<
  ActionResult<{ code: string; expiresAt: string }>
> {
  const user = await requireUser();
  const code = generateLinkCode();
  const expiresAt = linkCodeExpiry(new Date());
  await setLinkCode(getDb(), user.id, code, expiresAt);
  return { ok: true, data: { code, expiresAt: expiresAt.toISOString() } };
}

export async function telegramStatusAction(): Promise<ActionResult<{ linked: boolean }>> {
  const user = await requireUser();
  const [row] = await getDb()
    .select({ chatId: users.telegramChatId })
    .from(users)
    .where(eq(users.id, user.id));
  return { ok: true, data: { linked: row?.chatId != null } };
}

export async function unlinkTelegramAction(): Promise<ActionResult> {
  const user = await requireUser();
  await unlinkTelegram(getDb(), user.id);
  return { ok: true, data: null };
}

export async function saveApiKeyAction(input: unknown): Promise<
  ActionResult<{
    provider: "anthropic" | "openai";
    last4: string;
    baseUrl: string | null;
    model: string | null;
  }>
> {
  const user = await requireUser();
  const parsed = ApiKeySchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error.issues);
  const { provider, apiKey, model } = parsed.data;

  let baseUrl: string | null = null;
  if (provider === "openai_compatible") {
    const check = await validateGatewayUrl(parsed.data.baseUrl ?? "");
    if (!check.ok) return { ok: false, error: `gateway_${check.error}` };
    baseUrl = check.url;
  }
  const dbProvider = provider === "anthropic" ? "anthropic" : "openai";

  const test = await checkApiKey(dbProvider, apiKey, baseUrl);
  if (!test.ok) return { ok: false, error: `key_${test.error}` };

  try {
    const saved = {
      provider: dbProvider,
      last4: lastFour(apiKey),
      baseUrl,
      model: model || null,
    } as const;
    await saveLlmKey(getDb(), user.id, { ...saved, encrypted: encryptSecret(apiKey) });
    return { ok: true, data: saved };
  } catch (error) {
    logFailure("saveApiKey", error);
    return { ok: false, error: "server" };
  }
}

export async function deleteApiKeyAction(): Promise<ActionResult> {
  const user = await requireUser();
  await deleteLlmKey(getDb(), user.id);
  return { ok: true, data: null };
}

export async function signOutAction() {
  const supabase = await createSupabaseServer();
  await supabase.auth.signOut();
  redirect("/");
}

export async function deleteAllDataAction(confirmation: string): Promise<ActionResult> {
  const user = await requireUser();
  if (confirmation.trim().toUpperCase() !== "XÓA") return { ok: false, error: "confirm" };
  await deleteAllUserData(getDb(), user.id);
  const supabase = await createSupabaseServer();
  await supabase.auth.signOut();
  redirect("/?deleted=1");
}
