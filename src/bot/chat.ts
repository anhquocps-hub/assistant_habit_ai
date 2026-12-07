/**
 * Telegram chat with AI (giaidoan-chat-ai §3.1): free text → AI reply, or a preview of changes
 * with "Áp dụng" / "Hủy". Nothing is saved until the user presses "Áp dụng", and then the ops are
 * applied again to fresh data with the same checks as the web.
 *
 * Logs carry ids, outcomes and timings only, never message text or keys (docs/03 §9).
 */
import { buildChatUserMessage } from "../../prompts/chat.v1";
import type { UserProviders } from "@/ai/providers/from-user-key";
import type { MessageChannel } from "@/channels/types";
import { applyErrorText, applyOps, isEmpty, sameRefs } from "@/chat/apply-ops";
import { askChat } from "@/chat/ask";
import { renderChatContext } from "@/chat/context";
import { chatAiErrorCopy, chatCopy as copy, renderPreviewHtml, withNote, esc } from "@/copy/chat";
import { encodeProposalCallback, type ProposalCallback } from "@/lib/callback-data";
import { toDateKey, toMinuteOfDay } from "@/lib/time";
import type { ChatRepo, ChatUser, StoredProposal } from "./chat-repo";
import { renderBlocksList, renderGoalsList, renderToday } from "./chat-commands";

export const MAX_MESSAGE_LENGTH = 1000;
export const HISTORY_LIMIT = 10;
const HISTORY_WINDOW_MS = 24 * 60 * 60 * 1000;
/** Longer than the AI timeout, so a crashed run frees the lock by itself. */
const LOCK_MS = 90_000;
export const PROPOSAL_TTL_MS = 30 * 60 * 1000;

export type ProvidersLookup = UserProviders | "no_key" | "unreadable";

export interface ChatDeps {
  repo: ChatRepo;
  channel: MessageChannel;
  getProviders(userId: string): Promise<ProvidersLookup>;
  /** Runs the slow part after the webhook has answered (Next's after()); tests just await it. */
  defer(task: () => Promise<void>): void;
  typing?(chatId: string): Promise<void>;
  now?(): Date;
  webUrl: string | null;
  aiTimeoutMs?: number;
  log?(event: Record<string, unknown>): void;
}

const nowOf = (deps: ChatDeps) => deps.now?.() ?? new Date();
const logOf = (deps: ChatDeps) => deps.log ?? ((e) => console.log(JSON.stringify(e)));

async function say(deps: ChatDeps, chatId: string, html: string) {
  await deps.channel.send(chatId, { html });
}

export interface IncomingText {
  chatId: string;
  updateId: string;
  text: string;
}

export async function handleChatText(deps: ChatDeps, msg: IncomingText): Promise<void> {
  const { repo } = deps;
  const user = await repo.findUserByChat(msg.chatId);
  if (!user) return say(deps, msg.chatId, esc(copy.notLinked));

  const text = msg.text.trim();
  if (!text) return;
  if (text.length > MAX_MESSAGE_LENGTH) return say(deps, msg.chatId, esc(copy.tooLong));

  // Telegram resends an update it thinks we missed: handle each one once.
  if (!(await repo.recordIncoming(user.userId, msg.updateId, text))) return;

  const providers = await deps.getProviders(user.userId);
  if (providers === "no_key") return say(deps, msg.chatId, esc(copy.noKey(deps.webUrl)));
  if (providers === "unreadable") return say(deps, msg.chatId, esc(copy.keyUnreadable));

  const now = nowOf(deps);
  if (!(await repo.tryLock(user.userId, now, new Date(now.getTime() + LOCK_MS)))) {
    return say(deps, msg.chatId, esc(copy.busy));
  }

  await deps.typing?.(msg.chatId).catch(() => {});
  deps.defer(async () => {
    try {
      await runChat(deps, user, msg.chatId, text, providers);
    } catch (error) {
      logOf(deps)({
        event: "chat_failed",
        userId: user.userId,
        error: error instanceof Error ? error.name : "unknown",
      });
      await say(deps, msg.chatId, esc(copy.error)).catch(() => {});
    } finally {
      await repo.unlock(user.userId).catch(() => {});
    }
  });
}

async function runChat(
  deps: ChatDeps,
  user: ChatUser,
  chatId: string,
  text: string,
  providers: UserProviders,
): Promise<void> {
  const { repo } = deps;
  const now = nowOf(deps);
  const dateKey = toDateKey(now, user.timeZone);
  const [setup, today, history] = await Promise.all([
    repo.loadSetup(user.userId),
    repo.loadToday(user.userId, dateKey),
    repo.loadHistory(user.userId, new Date(now.getTime() - HISTORY_WINDOW_MS), HISTORY_LIMIT + 1),
  ]);
  // The newest history row is the message being answered.
  const earlier = history.at(-1)?.role === "user" ? history.slice(0, -1) : history;

  const prompt = buildChatUserMessage({
    context: renderChatContext({
      setup,
      dateKey,
      minuteOfDay: toMinuteOfDay(now, user.timeZone),
      today,
    }),
    history: earlier.slice(-HISTORY_LIMIT),
    message: text,
  });

  const started = Date.now();
  const result = await askChat(providers, prompt, deps.aiTimeoutMs);
  const log = logOf(deps);
  const logResult = (outcome: string, extra: Record<string, unknown> = {}) =>
    log({
      event: "chat_answered",
      userId: user.userId,
      outcome,
      ms: Date.now() - started,
      ...extra,
    });

  if (!result.ok) {
    logResult("ai_error", { error: result.error, detail: result.detail ?? null });
    return say(deps, chatId, esc(chatAiErrorCopy[result.error]));
  }

  const { reply, ops } = result.data;
  const replyText = reply.trim() || "Mình chưa hiểu ý bạn, bạn nói rõ hơn nhé.";
  if (ops.length === 0) {
    logResult("reply");
    await say(deps, chatId, esc(replyText));
    await repo.saveBotMessage(user.userId, replyText);
    return;
  }

  const applied = applyOps(setup, ops);
  if (!applied.ok) {
    logResult("ops_rejected", { error: applied.error, ops: ops.length });
    const why = applyErrorText(applied.error, applied.detail);
    await say(deps, chatId, esc(why));
    await repo.saveBotMessage(user.userId, why);
    return;
  }
  if (isEmpty(applied.changes)) {
    logResult("ops_noop", { ops: ops.length });
    const same = "Dữ liệu đã đúng như vậy rồi, không cần đổi gì.";
    await say(deps, chatId, esc(same));
    await repo.saveBotMessage(user.userId, same);
    return;
  }

  // One open proposal at a time: older ones lose their buttons.
  for (const old of await repo.closeOpenProposals(user.userId)) {
    if (old.messageId) {
      await deps.channel
        .edit(chatId, old.messageId, { html: withNote(old.summary, copy.replacedNote) })
        .catch(() => {});
    }
  }

  const summary = renderPreviewHtml(replyText, applied.lines);
  const id = await repo.createProposal({
    userId: user.userId,
    ops,
    refs: applied.refs,
    summary,
    expiresAt: new Date(nowOf(deps).getTime() + PROPOSAL_TTL_MS),
  });
  try {
    const sent = await deps.channel.send(chatId, {
      html: summary,
      buttons: [
        [
          { label: copy.apply, data: encodeProposalCallback(id, true) },
          { label: copy.cancel, data: encodeProposalCallback(id, false) },
        ],
      ],
    });
    await repo.setProposalMessage(id, sent.messageId);
  } catch (error) {
    await repo.setProposalStatus(id, "failed");
    throw error;
  }
  logResult("proposal", { ops: ops.length, changes: applied.lines.length });
  await repo.saveBotMessage(
    user.userId,
    `${replyText}\n${applied.lines.map((l) => `- ${l}`).join("\n")}\n${copy.proposedNote}`,
  );
}

export interface ProposalPress {
  chatId: string;
  messageId: string;
}

/** Returns the toast text. Every check is done again on the server. */
export async function handleProposalPress(
  deps: ChatDeps,
  press: ProposalPress,
  cb: ProposalCallback,
): Promise<string> {
  const { repo } = deps;
  const p = await repo.findProposal(press.chatId, cb.proposalId);
  if (!p || p.messageId !== press.messageId) return copy.toastDone;
  if (p.status !== "pending") return copy.toastDone;

  const finish = (note: string) =>
    deps.channel.edit(press.chatId, press.messageId, { html: withNote(p.summary, note) });

  if (p.expiresAt.getTime() < nowOf(deps).getTime()) {
    if (await repo.finishProposal(p.id, "expired")) await finish(copy.expiredNote);
    return copy.toastExpired;
  }

  if (!cb.apply) {
    if (!(await repo.finishProposal(p.id, "cancelled"))) return copy.toastDone;
    await finish(copy.cancelledNote);
    return copy.toastCancelled;
  }

  // Claim first so two quick presses never apply twice.
  if (!(await repo.finishProposal(p.id, "applied"))) return copy.toastDone;
  return applyClaimed(deps, press, p, finish);
}

async function applyClaimed(
  deps: ChatDeps,
  press: ProposalPress,
  p: StoredProposal,
  finish: (note: string) => Promise<void>,
): Promise<string> {
  const { repo } = deps;
  // The ops are applied again to data read inside the save transaction: if anything they touch
  // changed since the preview, nothing is written.
  let saved: "saved" | "stale";
  try {
    saved = await repo.saveIfFresh(p.userId, (fresh) => {
      const again = applyOps(fresh, p.ops);
      return again.ok && sameRefs(p.refs, again.refs) ? again.changes : null;
    });
  } catch (error) {
    await repo.setProposalStatus(p.id, "failed");
    logOf(deps)({
      event: "proposal_save_failed",
      userId: p.userId,
      error: error instanceof Error ? error.name : "unknown",
    });
    await finish(copy.failedNote);
    return copy.toastFailed;
  }
  if (saved === "stale") {
    await repo.setProposalStatus(p.id, "failed");
    await finish(copy.staleNote);
    logOf(deps)({ event: "proposal_stale", userId: p.userId });
    return copy.toastStale;
  }
  await finish(copy.appliedNote);
  await repo.saveBotMessage(p.userId, "(Bạn đã bấm Áp dụng, thay đổi đã được lưu.)");
  logOf(deps)({ event: "proposal_applied", userId: p.userId, ops: p.ops.length });
  return copy.toastApplied;
}

/** Quick commands: no AI call, no key needed (giaidoan-chat-ai §3.7). */
export type ChatCommand = "homnay" | "muctieu" | "lich" | "quen" | "web";
export const CHAT_COMMANDS: ChatCommand[] = ["homnay", "muctieu", "lich", "quen", "web"];

export async function handleChatCommand(
  deps: ChatDeps,
  chatId: string,
  command: ChatCommand,
): Promise<void> {
  if (command === "web") return say(deps, chatId, esc(copy.web(deps.webUrl)));
  const user = await deps.repo.findUserByChat(chatId);
  if (!user) return say(deps, chatId, esc(copy.notLinked));

  switch (command) {
    case "homnay": {
      const view = await deps.repo.loadToday(user.userId, toDateKey(nowOf(deps), user.timeZone));
      return say(deps, chatId, view ? renderToday(view) : esc(copy.noPlanToday));
    }
    case "muctieu":
      return say(deps, chatId, renderGoalsList(await deps.repo.loadSetup(user.userId)));
    case "lich":
      return say(deps, chatId, renderBlocksList(await deps.repo.loadSetup(user.userId)));
    case "quen":
      await deps.repo.clearHistory(user.userId);
      return say(deps, chatId, esc(copy.forgot));
  }
}
