import { webhookCallback } from "grammy";
import { createBot } from "@/bot/bot";
import { linkTelegramByCode } from "@/db/accounts";
import { getDb } from "@/db/client";
import { createPlanRepo } from "@/db/plan-repo";

let handler: ((req: Request) => Promise<Response>) | undefined;

function getHandler() {
  if (!handler) {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    const secretToken = process.env.TELEGRAM_WEBHOOK_SECRET;
    if (!token || !secretToken) {
      throw new Error("TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET must be set");
    }
    const bot = createBot(token, {
      getRepo: () => createPlanRepo(getDb()),
      linkByCode: (code, chatId) => linkTelegramByCode(getDb(), code, chatId, new Date()),
    });
    // grammY checks the X-Telegram-Bot-Api-Secret-Token header on every request (docs/03 §9).
    handler = webhookCallback(bot, "std/http", { secretToken });
  }
  return handler;
}

export async function POST(req: Request): Promise<Response> {
  return getHandler()(req);
}
