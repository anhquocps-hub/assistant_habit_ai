import { Bot } from "grammy";
import { createTelegramChannel } from "@/channels/telegram";
import { botCopy, taskCallbackCopy } from "@/copy/bot";
import { normalizeLinkCode } from "@/lib/link-code";
import type { PlanRepo } from "./plan-repo";
import { handleTaskCallback } from "./task-callback";

export type LinkByCode = (
  code: string,
  chatId: string,
) => Promise<{ ok: true } | { ok: false; reason: string }>;

export interface BotDeps {
  /** Lazy so /start works without a DB. */
  getRepo?: () => PlanRepo;
  /** Links a chat to the account that generated the code (setup step 4). */
  linkByCode?: LinkByCode;
}

/** Handles `/start` and `/start CODE` (deep link t.me/<bot>?start=CODE). Exported for tests. */
export async function handleStart(
  payload: string,
  chatId: string,
  linkByCode: LinkByCode | undefined,
): Promise<string> {
  const raw = payload.trim();
  if (!raw) return botCopy.start;
  const code = normalizeLinkCode(raw);
  if (!code || !linkByCode) return botCopy.linkInvalid;
  const result = await linkByCode(code, chatId);
  return result.ok ? botCopy.linked : botCopy.linkInvalid;
}

export function createBot(token: string, deps: BotDeps = {}): Bot {
  const bot = new Bot(token);

  bot.command("start", async (ctx) => {
    await ctx.reply(await handleStart(ctx.match, String(ctx.chat.id), deps.linkByCode));
  });
  // Dev helper: tells you your chat id.
  bot.command("id", (ctx) => ctx.reply(botCopy.chatId(String(ctx.chat.id))));

  bot.on("callback_query:data", async (ctx) => {
    const message = ctx.callbackQuery.message;
    if (!deps.getRepo || !message) {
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
        deps.getRepo(),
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
