import { webhookCallback } from "grammy";
import { after } from "next/server";
import { providersFromStoredKey } from "@/ai/providers/from-user-key";
import { createBot } from "@/bot/bot";
import { createTelegramChannel } from "@/channels/telegram";
import { linkTelegramByCode } from "@/db/accounts";
import { createChatRepo } from "@/db/chat-repo";
import { getDb } from "@/db/client";
import { createPlanRepo } from "@/db/plan-repo";
import { loadUserKey } from "@/db/roadmap-repo";

// The chat AI answers in after(), within this limit (giaidoan-chat-ai §3.1).
export const maxDuration = 60;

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
      getChat: (api) => ({
        repo: createChatRepo(getDb()),
        channel: createTelegramChannel(api),
        async getProviders(userId) {
          const stored = await loadUserKey(getDb(), userId);
          if (!stored) return "no_key";
          return providersFromStoredKey(stored) ?? "unreadable";
        },
        // Answer Telegram now, call the AI after the response is sent.
        defer: (task) => after(task),
        typing: async (chatId) => {
          await api.sendChatAction(chatId, "typing");
        },
        webUrl: process.env.APP_URL ? `${process.env.APP_URL.replace(/\/$/, "")}/setup` : null,
      }),
    });
    // grammY checks the X-Telegram-Bot-Api-Secret-Token header on every request (docs/03 §9).
    handler = webhookCallback(bot, "std/http", { secretToken });
  }
  return handler;
}

export async function POST(req: Request): Promise<Response> {
  return getHandler()(req);
}
