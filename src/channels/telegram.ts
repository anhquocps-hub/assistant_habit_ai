import { Api, GrammyError, InlineKeyboard } from "grammy";
import type { MessageChannel, OutgoingMessage } from "./types";

export function createTelegramChannel(api: Api): MessageChannel {
  return {
    async send(chatId, message) {
      const sent = await api.sendMessage(chatId, message.html, {
        parse_mode: "HTML",
        reply_markup: toKeyboard(message),
        link_preview_options: { is_disabled: true },
      });
      return { messageId: String(sent.message_id) };
    },

    async edit(chatId, messageId, message) {
      try {
        await api.editMessageText(chatId, Number(messageId), message.html, {
          parse_mode: "HTML",
          reply_markup: toKeyboard(message) ?? new InlineKeyboard(),
          link_preview_options: { is_disabled: true },
        });
      } catch (error) {
        // Editing to identical content is a no-op for us (e.g. a repeated button press).
        if (isNotModified(error)) return;
        throw error;
      }
    },

    async removeButtons(chatId, messageId) {
      try {
        await api.editMessageReplyMarkup(chatId, Number(messageId), {
          reply_markup: new InlineKeyboard(),
        });
      } catch (error) {
        if (isNotModified(error)) return;
        throw error;
      }
    },
  };
}

function toKeyboard(message: OutgoingMessage): InlineKeyboard | undefined {
  const rows = message.buttons?.filter((r) => r.length > 0) ?? [];
  if (rows.length === 0) return undefined;
  return InlineKeyboard.from(
    rows.map((row) => row.map((b) => InlineKeyboard.text(b.label, b.data))),
  );
}

function isNotModified(error: unknown): boolean {
  return error instanceof GrammyError && /message is not modified/i.test(error.description);
}
