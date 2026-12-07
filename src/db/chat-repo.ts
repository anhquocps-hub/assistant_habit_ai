/** Drizzle implementation of ChatRepo (src/bot/chat-repo.ts). Every query is scoped to one user. */
import { and, desc, eq, gte, isNull, lt, or } from "drizzle-orm";
import { z } from "zod";
import { ChatOpSchema } from "@/ai/chat-schema";
import type { ChatRepo, StoredProposal } from "@/bot/chat-repo";
import type { ChatSetup } from "@/chat/apply-ops";
import type { Db } from "./client";
import { createPlanRepo } from "./plan-repo";
import { chatMessages, chatProposals, chatTraces, dailyPlans, users } from "./schema";
import {
  loadSetup,
  saveBlocks,
  saveGoals,
  saveHabits,
  saveProfile,
  saveTasks,
  type SetupData,
} from "./setup-repo";

const toChatSetup = (s: SetupData): ChatSetup => ({
  timeZone: s.timeZone,
  profile: s.profile,
  goals: s.goals,
  blocks: s.blocks,
  habits: s.habits,
});

const OpsSchema = z.array(ChatOpSchema);
const RefsSchema = z.record(z.string(), z.string());

export function createChatRepo(db: Db): ChatRepo {
  const toProposal = (row: typeof chatProposals.$inferSelect): StoredProposal => ({
    id: row.id,
    userId: row.userId,
    ops: OpsSchema.parse(row.ops),
    refs: RefsSchema.parse(row.refs),
    summary: row.summary,
    status: row.status,
    messageId: row.messageId,
    expiresAt: row.expiresAt,
    traceId: row.traceId,
  });

  return {
    async findUserByChat(chatId) {
      const [u] = await db
        .select({ userId: users.id, timeZone: users.timeZone })
        .from(users)
        .where(eq(users.telegramChatId, chatId))
        .limit(1);
      return u ?? null;
    },

    async recordIncoming(userId, updateId, text) {
      const rows = await db
        .insert(chatMessages)
        .values({ userId, role: "user", text, telegramUpdateId: updateId })
        .onConflictDoNothing({ target: chatMessages.telegramUpdateId })
        .returning({ id: chatMessages.id });
      return rows.length > 0;
    },

    async saveBotMessage(userId, text) {
      await db.insert(chatMessages).values({ userId, role: "bot", text });
    },

    async loadHistory(userId, since, limit) {
      const rows = await db
        .select({ role: chatMessages.role, text: chatMessages.text })
        .from(chatMessages)
        .where(and(eq(chatMessages.userId, userId), gte(chatMessages.createdAt, since)))
        .orderBy(desc(chatMessages.createdAt))
        .limit(limit);
      return rows.reverse();
    },

    async clearHistory(userId) {
      await db.delete(chatMessages).where(eq(chatMessages.userId, userId));
    },

    async tryLock(userId, now, until) {
      const rows = await db
        .update(users)
        .set({ chatBusyUntil: until })
        .where(
          and(eq(users.id, userId), or(isNull(users.chatBusyUntil), lt(users.chatBusyUntil, now))),
        )
        .returning({ id: users.id });
      return rows.length > 0;
    },

    async unlock(userId) {
      await db.update(users).set({ chatBusyUntil: null }).where(eq(users.id, userId));
    },

    async loadSetup(userId) {
      return toChatSetup(await loadSetup(db, userId));
    },

    async loadToday(userId, dateKey) {
      const [plan] = await db
        .select({ id: dailyPlans.id, morningMessageId: dailyPlans.morningMessageId })
        .from(dailyPlans)
        .where(and(eq(dailyPlans.userId, userId), eq(dailyPlans.day, dateKey)))
        .limit(1);
      if (!plan?.morningMessageId) return null;
      return createPlanRepo(db).loadMorningView(plan.id);
    },

    // Same order and functions as the web's Server Actions (src/app/setup/actions.ts), in one
    // transaction. Locking the user row makes a concurrent save (web or another press) wait, so
    // the freshness check and the writes see the same data.
    async saveIfFresh(userId, build) {
      return db.transaction(async (tx) => {
        await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("update");
        const changes = build(toChatSetup(await loadSetup(tx, userId)));
        if (!changes) return "stale";
        if (changes.profile) await saveProfile(tx, userId, changes.profile);
        const goalIds = changes.goals ? await saveGoals(tx, userId, changes.goals) : {};
        for (const [goalKey, list] of Object.entries(changes.tasks)) {
          const goalId = goalIds[goalKey] ?? (goalKey.startsWith("new-") ? undefined : goalKey);
          if (goalId) await saveTasks(tx, userId, goalId, list);
        }
        if (changes.blocks) await saveBlocks(tx, userId, changes.blocks);
        if (changes.habits) await saveHabits(tx, userId, changes.habits);
        return "saved";
      });
    },

    async createProposal(p) {
      const [row] = await db
        .insert(chatProposals)
        .values({
          userId: p.userId,
          ops: p.ops,
          refs: p.refs,
          summary: p.summary,
          expiresAt: p.expiresAt,
          traceId: p.traceId,
        })
        .returning({ id: chatProposals.id });
      return row!.id;
    },

    async setProposalMessage(id, messageId) {
      await db.update(chatProposals).set({ messageId }).where(eq(chatProposals.id, id));
    },

    async closeOpenProposals(userId) {
      const rows = await db
        .update(chatProposals)
        .set({ status: "cancelled" })
        .where(and(eq(chatProposals.userId, userId), eq(chatProposals.status, "pending")))
        .returning();
      return rows.map(toProposal);
    },

    async findProposal(chatId, id) {
      const [row] = await db
        .select({ p: chatProposals })
        .from(chatProposals)
        .innerJoin(users, eq(users.id, chatProposals.userId))
        .where(and(eq(chatProposals.id, id), eq(users.telegramChatId, chatId)))
        .limit(1);
      return row ? toProposal(row.p) : null;
    },

    async finishProposal(id, status) {
      const rows = await db
        .update(chatProposals)
        .set({ status })
        .where(and(eq(chatProposals.id, id), eq(chatProposals.status, "pending")))
        .returning({ id: chatProposals.id });
      return rows.length > 0;
    },

    async setProposalStatus(id, status) {
      await db.update(chatProposals).set({ status }).where(eq(chatProposals.id, id));
    },

    async saveTrace(t) {
      await db.insert(chatTraces).values(t).onConflictDoNothing({ target: chatTraces.id });
    },
  };
}

/** Traces are kept 90 days (giaidoan-chat-ai-2 §6.3). Called by the cron tick. */
export const TRACE_KEEP_DAYS = 90;
export async function deleteOldChatTraces(db: Db, before: Date): Promise<void> {
  await db.delete(chatTraces).where(lt(chatTraces.createdAt, before));
}

/** Chat history is kept 7 days (giaidoan-chat-ai §3.4). Called by the cron tick. */
export async function deleteOldChatMessages(db: Db, before: Date): Promise<void> {
  await db.delete(chatMessages).where(lt(chatMessages.createdAt, before));
}
