/**
 * Local bot test with long polling (no tunnel needed).
 * Usage: set TELEGRAM_BOT_TOKEN in .env.local, then `npm run bot:dev` and message the bot.
 *
 * Polling and webhook cannot run at the same time, so this removes any webhook first.
 * To switch to webhook mode later, run scripts/set-webhook.ts.
 */
import { config } from "dotenv";
import { createBot } from "../src/bot/bot";

config({ path: [".env.local", ".env"], quiet: true });

async function main() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error("TELEGRAM_BOT_TOKEN is not set in .env.local");

  const bot = createBot(token);
  await bot.api.deleteWebhook();
  const me = await bot.api.getMe();
  console.log(`Bot @${me.username} is polling. Send it /start in Telegram. Ctrl+C to stop.`);
  await bot.start();
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
