/**
 * What the Telegram chat needs from storage (giaidoan-chat-ai §3.4). The real implementation is
 * src/db/chat-repo.ts; tests use src/bot/fake-chat-repo.ts.
 */
import type { ChatOp } from "@/ai/chat-schema";
import type { AppliedChanges, ChatSetup } from "@/chat/apply-ops";
import type { TraceRecord } from "@/chat/trace";
import type { MorningMessageView } from "@/copy/morning-message";
import type { ChatHistoryItem } from "../../prompts/chat.v2";

export interface ChatUser {
  userId: string;
  timeZone: string;
}

export type ProposalStatus = "pending" | "applied" | "cancelled" | "expired" | "failed";

export interface StoredProposal {
  id: string;
  userId: string;
  ops: ChatOp[];
  refs: Record<string, string>;
  summary: string;
  status: ProposalStatus;
  messageId: string | null;
  expiresAt: Date;
  /** Trace of the message that created it (giaidoan-chat-ai-2 §6). */
  traceId: string | null;
}

export interface ChatRepo {
  /** The user linked to this Telegram chat. */
  findUserByChat(chatId: string): Promise<ChatUser | null>;
  /** Saves an incoming message. False when this Telegram update was already handled. */
  recordIncoming(userId: string, updateId: string, text: string): Promise<boolean>;
  saveBotMessage(userId: string, text: string): Promise<void>;
  /** Most recent messages since `since`, oldest first. */
  loadHistory(userId: string, since: Date, limit: number): Promise<ChatHistoryItem[]>;
  clearHistory(userId: string): Promise<void>;

  /** Takes the per-user AI lock until `until`. False when a call is already running. */
  tryLock(userId: string, now: Date, until: Date): Promise<boolean>;
  unlock(userId: string): Promise<void>;

  loadSetup(userId: string): Promise<ChatSetup>;
  /** Today's morning message (no buttons needed), or null if none went out. */
  loadToday(userId: string, dateKey: string): Promise<MorningMessageView | null>;
  /**
   * All-or-nothing save (giaidoan-chat-ai-2 §4): locks the user, reads fresh data, asks `build` for
   * the changes, and saves every part in ONE transaction. "stale" when `build` refuses the fresh
   * data (nothing is written). Throws (and writes nothing) when a save fails.
   */
  saveIfFresh(
    userId: string,
    build: (fresh: ChatSetup) => AppliedChanges | null,
  ): Promise<"saved" | "stale">;

  createProposal(p: {
    userId: string;
    ops: ChatOp[];
    refs: Record<string, string>;
    summary: string;
    expiresAt: Date;
    traceId: string | null;
  }): Promise<string>;
  setProposalMessage(id: string, messageId: string): Promise<void>;
  /** Marks the user's pending proposals cancelled and returns them (to remove their buttons). */
  closeOpenProposals(userId: string): Promise<StoredProposal[]>;
  /** A proposal owned by the user linked to this chat. */
  findProposal(chatId: string, id: string): Promise<StoredProposal | null>;
  /** pending → status, atomically. False if it was no longer pending. */
  finishProposal(id: string, status: Exclude<ProposalStatus, "pending">): Promise<boolean>;
  /** Unconditional status change (after a claimed proposal could not be applied). */
  setProposalStatus(id: string, status: ProposalStatus): Promise<void>;

  /** Stores one trace (no text inside, see src/chat/trace.ts). */
  saveTrace(trace: TraceRecord): Promise<void>;
}
