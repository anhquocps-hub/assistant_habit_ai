import { Bot } from "grammy";
import { createTelegramChannel } from "@/channels/telegram";
import { botCopy, taskCallbackCopy } from "@/copy/bot";
import type { PlanRepo } from "./plan-repo";
import { handleTaskCallback } from "./task-callback";

/**
 * Builds the Telegram bot with its handlers. `getRepo` is lazy so /start works without a DB.
 */
export function createBot(token: string, getRepo?: () => PlanRepo): Bot {
  const bot = new Bot(token);

  bot.command("start", (ctx) => ctx.reply(botCopy.start));
  // Dev helper for phase 1 seeding: tells you your chat id.
  bot.command("id", (ctx) => ctx.reply(botCopy.chatId(String(ctx.chat.id))));

  bot.on("callback_query:data", async (ctx) => {
    const message = ctx.callbackQuery.message;
    if (!getRepo || !message) {
      await ctx.answerCallbackQuery({ text: taskCallbackCopy.invalid });
      return;
    }
    // A callback can be answered only once: answer early when possible, else at the end.
    let answered = false;
    const answer = async (text: string) => {
      if (answered) return;
      answered = true;
      await ctx.answerCallbackQuery({ text });
    };
    try {
      const text = await handleTaskCallback(
        getRepo(),
        createTelegramChannel(ctx.api),
        {
          chatId: String(message.chat.id),
          messageId: String(message.message_id),
          data: ctx.callbackQuery.data,
        },
        answer,
      );
      await answer(text);
    } catch (error) {
      logError("callback_failed", ctx.update.update_id, error);
      await answer(taskCallbackCopy.error);
    }
  });

  bot.on("message:text", (ctx) => ctx.reply(botCopy.ping));

  bot.catch((err) => logError("bot_error", err.ctx.update.update_id, err.error));
  return bot;
}

// Log only ids and error names, never message content (docs/03 §9).
function logError(event: string, updateId: number, error: unknown) {
  console.error(
    JSON.stringify({ event, updateId, error: error instanceof Error ? error.name : "unknown" }),
  );
}
