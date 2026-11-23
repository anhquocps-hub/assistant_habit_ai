/**
 * Points the Telegram bot at this app's webhook.
 * Usage: npx tsx scripts/set-webhook.ts https://<your-tunnel-or-domain>
 * Needs TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET in .env.local.
 */
import { config } from "dotenv";
import { Api } from "grammy";

config({ path: [".env.local", ".env"], quiet: true });

async function main() {
  const baseUrl = process.argv[2];
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!baseUrl || !token || !secret) {
    throw new Error(
      "Usage: npx tsx scripts/set-webhook.ts <base-url> (needs TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET)",
    );
  }

  const url = `${baseUrl.replace(/\/$/, "")}/api/telegram/webhook`;
  const api = new Api(token);
  await api.setWebhook(url, {
    secret_token: secret,
    allowed_updates: ["message", "callback_query"],
  });
  const info = await api.getWebhookInfo();
  console.log(`Webhook set: ${info.url} (pending updates: ${info.pending_update_count})`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
