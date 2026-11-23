/**
 * Debug a button press against the REAL DB without touching Telegram (edits are printed, not sent).
 *   npx tsx scripts/debug-callback.ts <chatId> <messageId> <callback_data>
 * Example: npx tsx scripts/debug-callback.ts 6173727266 7 t:20261123:1:undo
 */
import { config } from "dotenv";
import { handleTaskCallback } from "../src/bot/task-callback";
import type { MessageChannel } from "../src/channels/types";
import { getDb } from "../src/db/client";
import { createPlanRepo } from "../src/db/plan-repo";

config({ path: [".env.local", ".env"], quiet: true });

async function main() {
  const [chatId, messageId, data] = process.argv.slice(2);
  if (!chatId || !messageId || !data)
    throw new Error("Usage: <chatId> <messageId> <callback_data>");
  const channel: MessageChannel = {
    async send() {
      throw new Error("send not expected");
    },
    async edit(_c, _m, message) {
      console.log("[edit] buttons:", JSON.stringify(message.buttons));
    },
    async removeButtons() {},
  };
  const started = Date.now();
  const answer = await handleTaskCallback(createPlanRepo(getDb()), channel, {
    chatId,
    messageId,
    data,
  });
  console.log(`[answer] ${answer}  (${Date.now() - started} ms)`);
  process.exit(0);
}

main().catch((error: unknown) => {
  console.error("LỖI:", error instanceof Error ? `${error.name}: ${error.message}` : error);
  process.exit(1);
});
