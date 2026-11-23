/**
 * Configuration check: which environment variables this deployment has.
 * Returns booleans only — never values — so it is safe to expose.
 */
import { connection } from "next/server";
export async function GET(): Promise<Response> {
  await connection(); // request-time, so it reflects the running deployment
  const has = (name: string) => Boolean(process.env[name]?.trim());
  return Response.json({
    database: has("DATABASE_URL"),
    supabaseAuth: has("NEXT_PUBLIC_SUPABASE_URL") && has("NEXT_PUBLIC_SUPABASE_ANON_KEY"),
    telegramBot: has("TELEGRAM_BOT_TOKEN") && has("TELEGRAM_WEBHOOK_SECRET"),
    telegramBotUsername: has("NEXT_PUBLIC_TELEGRAM_BOT_USERNAME"),
    cron: has("CRON_SECRET"),
    keyEncryption: has("KEY_ENCRYPTION_SECRET"),
  });
}
