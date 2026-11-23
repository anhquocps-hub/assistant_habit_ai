/**
 * Channel-agnostic message shape (docs/04 §6). Telegram now, Zalo later: core code builds an
 * OutgoingMessage and never talks to a channel SDK directly.
 */
export interface MessageButton {
  label: string;
  /** Opaque payload returned when pressed (Telegram callback_data, max 64 bytes). */
  data: string;
}

export interface OutgoingMessage {
  /** Text with a small HTML subset: <b>, <i>. Channels without HTML strip the tags. */
  html: string;
  /** Rows of buttons. Empty or missing = no keyboard. */
  buttons?: MessageButton[][];
}

export interface SentMessage {
  messageId: string;
}

export interface MessageChannel {
  send(chatId: string, message: OutgoingMessage): Promise<SentMessage>;
  edit(chatId: string, messageId: string, message: OutgoingMessage): Promise<void>;
  removeButtons(chatId: string, messageId: string): Promise<void>;
}
