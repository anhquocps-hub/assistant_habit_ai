/** Users, Telegram linking, API keys, account deletion. Every write is scoped to one user. */
import { and, eq, gt, isNull } from "drizzle-orm";
import type { EncryptedSecret } from "@/lib/crypto";
import type { getDb } from "./client";
import { llmKeys, users } from "./schema";

type Db = ReturnType<typeof getDb>;

export interface AppUser {
  id: string;
  email: string;
  timeZone: string;
  telegramChatId: string | null;
}

/**
 * Finds the app user for a Supabase Auth user, linking by email the first time
 * (so a user created by scripts/seed-me.ts keeps its data), or creates one.
 */
export async function ensureAppUser(
  db: Db,
  authUserId: string,
  rawEmail: string,
): Promise<AppUser> {
  const email = rawEmail.trim().toLowerCase();
  const pick = {
    id: users.id,
    email: users.email,
    timeZone: users.timeZone,
    telegramChatId: users.telegramChatId,
  };

  const [byAuth] = await db.select(pick).from(users).where(eq(users.authUserId, authUserId));
  if (byAuth) return byAuth;

  const [linked] = await db
    .update(users)
    .set({ authUserId })
    .where(and(eq(users.email, email), isNull(users.authUserId)))
    .returning(pick);
  if (linked) return linked;

  const [created] = await db
    .insert(users)
    .values({ id: authUserId, authUserId, email })
    .onConflictDoNothing()
    .returning(pick);
  if (created) return created;

  // Lost a race with a parallel first request: read what the other one wrote.
  const [again] = await db.select(pick).from(users).where(eq(users.authUserId, authUserId));
  if (!again) throw new Error("could not create app user");
  return again;
}

export async function setLinkCode(db: Db, userId: string, code: string, expiresAt: Date) {
  await db
    .update(users)
    .set({ telegramLinkCode: code, telegramLinkCodeExpiresAt: expiresAt })
    .where(eq(users.id, userId));
}

export type LinkResult = { ok: true; userId: string } | { ok: false; reason: "invalid" };

/** Called by the bot on `/start CODE`. One Telegram chat belongs to one user at a time. */
export async function linkTelegramByCode(
  db: Db,
  code: string,
  chatId: string,
  now: Date,
): Promise<LinkResult> {
  return db.transaction(async (tx) => {
    const [user] = await tx
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.telegramLinkCode, code), gt(users.telegramLinkCodeExpiresAt, now)))
      .for("update");
    if (!user) return { ok: false, reason: "invalid" } as const;

    await tx.update(users).set({ telegramChatId: null }).where(eq(users.telegramChatId, chatId));
    await tx
      .update(users)
      .set({ telegramChatId: chatId, telegramLinkCode: null, telegramLinkCodeExpiresAt: null })
      .where(eq(users.id, user.id));
    return { ok: true, userId: user.id } as const;
  });
}

export async function unlinkTelegram(db: Db, userId: string) {
  await db
    .update(users)
    .set({ telegramChatId: null, telegramLinkCode: null, telegramLinkCodeExpiresAt: null })
    .where(eq(users.id, userId));
}

/** One key per user: saving replaces any previous key. */
export async function saveLlmKey(
  db: Db,
  userId: string,
  key: {
    provider: "anthropic" | "openai";
    encrypted: EncryptedSecret;
    last4: string;
    baseUrl: string | null;
    model: string | null;
  },
) {
  await db.transaction(async (tx) => {
    await tx.delete(llmKeys).where(eq(llmKeys.userId, userId));
    await tx.insert(llmKeys).values({
      userId,
      provider: key.provider,
      ciphertext: key.encrypted.ciphertext,
      iv: key.encrypted.iv,
      authTag: key.encrypted.authTag,
      keyVersion: key.encrypted.keyVersion,
      last4: key.last4,
      baseUrl: key.baseUrl,
      model: key.model,
    });
  });
}

export async function deleteLlmKey(db: Db, userId: string) {
  await db.delete(llmKeys).where(eq(llmKeys.userId, userId));
}

/** Removes the user and, by cascade, every row that belongs to them (docs/03 §9). */
export async function deleteAllUserData(db: Db, userId: string) {
  await db.delete(users).where(eq(users.id, userId));
}
