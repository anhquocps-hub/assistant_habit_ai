/**
 * Called every minute by Supabase pg_cron (scripts/sql/schedule-tick.sql). Protected by CRON_SECRET.
 * Runs morning messages, day closing and evening messages (src/bot/tick.ts).
 */
import { Api } from "grammy";
import { runTick } from "@/bot/tick";
import { createTelegramChannel } from "@/channels/telegram";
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

  return Response.json(
    await runTick(createPlanRepo(getDb()), createTelegramChannel(new Api(token)), new Date()),
  );
}
