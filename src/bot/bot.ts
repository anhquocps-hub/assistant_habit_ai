import { Bot } from "grammy";
import { botCopy } from "@/copy/bot";

/**
 * Builds the Telegram bot with its handlers. Phase 0: only /start and a fallback reply,
 * to verify sending and receiving. Callback handling comes in phase 1.
 */
export function createBot(token: string): Bot {
  const bot = new Bot(token);

  bot.command("start", (ctx) => ctx.reply(botCopy.start));
  bot.on("message:text", (ctx) => ctx.reply(botCopy.ping));

  bot.catch((err) => {
    // Log only ids and error codes, never message content (docs/03 §9).
    console.error(
      JSON.stringify({
        event: "bot_error",
        updateId: err.ctx.update.update_id,
        error: err.error instanceof Error ? err.error.name : "unknown",
      }),
    );
  });

  return bot;
}
