import { webhookCallback } from "grammy";
import { createBot } from "@/bot/bot";

let handler: ((req: Request) => Promise<Response>) | undefined;

function getHandler() {
  if (!handler) {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    const secretToken = process.env.TELEGRAM_WEBHOOK_SECRET;
    if (!token || !secretToken) {
      throw new Error("TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET must be set");
    }
    // grammY checks the X-Telegram-Bot-Api-Secret-Token header on every request (docs/03 §9).
    handler = webhookCallback(createBot(token), "std/http", { secretToken });
  }
  return handler;
}

export async function POST(req: Request): Promise<Response> {
  return getHandler()(req);
}
