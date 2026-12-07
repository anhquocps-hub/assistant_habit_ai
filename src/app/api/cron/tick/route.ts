/**
 * Called every minute by Supabase pg_cron (scripts/sql/schedule-tick.sql). Protected by CRON_SECRET.
 * Runs morning messages, day closing and evening messages (src/bot/tick.ts).
 */
import { Api } from "grammy";
import { runTick } from "@/bot/tick";
import { createTelegramChannel } from "@/channels/telegram";
import { deleteOldChatMessages, deleteOldChatTraces, TRACE_KEEP_DAYS } from "@/db/chat-repo";
import { getDb } from "@/db/client";
import { createPlanRepo } from "@/db/plan-repo";
import { hasBearerSecret } from "@/lib/auth";

// Node.js runtime is the default (a `runtime` export is not allowed with cacheComponents).
export const maxDuration = 60;

export async function POST(req: Request): Promise<Response> {
  if (!hasBearerSecret(req, process.env.CRON_SECRET)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return Response.json({ error: "TELEGRAM_BOT_TOKEN missing" }, { status: 500 });

  const now = new Date();
  const result = await runTick(createPlanRepo(getDb()), createTelegramChannel(new Api(token)), now);
  try {
    await deleteOldChatMessages(getDb(), new Date(now.getTime() - CHAT_HISTORY_KEEP_MS));
    await deleteOldChatTraces(getDb(), new Date(now.getTime() - TRACE_KEEP_DAYS * DAY_MS));
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "chat_cleanup_failed",
        error: error instanceof Error ? error.name : "unknown",
      }),
    );
  }
  return Response.json(result);
}

/** Chat history is kept 7 days (giaidoan-chat-ai §8, decision 3). */
const DAY_MS = 24 * 60 * 60 * 1000;
const CHAT_HISTORY_KEEP_MS = 7 * DAY_MS;
