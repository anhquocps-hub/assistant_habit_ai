/**
 * Telegram chat with AI (giaidoan-chat-ai §3.1): free text → AI reply, or a preview of changes
 * with "Áp dụng" / "Hủy". Nothing is saved until the user presses "Áp dụng", and then the ops are
 * applied again to fresh data with the same checks as the web.
 *
 * Every message, command and press writes one trace (giaidoan-chat-ai-2 §6): codes, numbers and
 * timings only. Logs carry ids and outcomes, never message text or keys (docs/03 §9).
 */
import { CHAT_PROMPT_VERSION, buildChatUserMessage } from "../../prompts/chat.v2";
import type { UserProviders } from "@/ai/providers/from-user-key";
import type { MessageChannel } from "@/channels/types";
import { applyErrorText, applyOps, isEmpty, sameRefs } from "@/chat/apply-ops";
import { askChat } from "@/chat/ask";
import { renderChatContext } from "@/chat/context";
import { Trace } from "@/chat/trace";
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

/**
 * Writes the trace after the user got the answer. Never throws: a trace must not break a reply.
 * One JSON log line carries the same id, to find the DB row from a Vercel log and back.
 */
async function flushTrace(deps: ChatDeps, trace: Trace): Promise<void> {
  const r = trace.record();
  const log = logOf(deps);
  log({
    event: "chat_trace",
    id: r.id,
    kind: r.kind,
    outcome: r.outcome,
    code: r.errorCode,
    ms: r.totalMs,
  });
  try {
    await deps.repo.saveTrace(r);
  } catch (error) {
    log({
      event: "chat_trace_save_failed",
      id: r.id,
      error: error instanceof Error ? error.name : "unknown",
    });
  }
}

/**
 * Only the code part of a provider error ("HTTP 429 rate_limit_exceeded", "APIConnectionError").
 * The message after it comes from the gateway and could echo what was sent, so it is dropped.
 */
export function errorHead(detail: string | undefined): string | null {
  const m = /^((?:HTTP \d{3}|[A-Za-z]*Error)(?: [A-Za-z0-9_.-]{1,60})?)(?::|$)/.exec(detail ?? "");
  return m ? m[1]! : null;
}

export interface IncomingText {
  chatId: string;
  updateId: string;
  text: string;
}

export async function handleChatText(deps: ChatDeps, msg: IncomingText): Promise<void> {
  const trace = new Trace("message").set({ promptVersion: CHAT_PROMPT_VERSION });
  try {
    await receive(deps, msg, trace);
  } catch (error) {
    trace.end("failed", "exception");
    throw error;
  } finally {
    // An empty message is not worth a trace; the deferred part writes its own.
    if (!trace.deferred && trace.ended) await flushTrace(deps, trace);
  }
}

async function receive(deps: ChatDeps, msg: IncomingText, trace: Trace): Promise<void> {
  const { repo } = deps;
  const user = await trace.step("find", () => repo.findUserByChat(msg.chatId));
  if (!user) {
    trace.end("not_linked");
    return say(deps, msg.chatId, esc(copy.notLinked));
  }
  trace.set({ userId: user.userId });

  const text = msg.text.trim();
  if (!text) return;
  if (text.length > MAX_MESSAGE_LENGTH) {
    trace.end("too_long");
    return say(deps, msg.chatId, esc(copy.tooLong));
  }

  // Telegram resends an update it thinks we missed: handle each one once.
  const fresh = await trace.step("dedupe", () =>
    repo.recordIncoming(user.userId, msg.updateId, text),
  );
  if (!fresh) {
    trace.end("duplicate");
    return;
  }

  const providers = await trace.step("key", () => deps.getProviders(user.userId));
  if (providers === "no_key") {
    trace.end("no_key");
    return say(deps, msg.chatId, esc(copy.noKey(deps.webUrl)));
  }
  if (providers === "unreadable") {
    trace.end("no_key", "key_unreadable");
    return say(deps, msg.chatId, esc(copy.keyUnreadable));
  }
  trace.set({ provider: providers.kind ?? null });

  const now = nowOf(deps);
  const locked = await trace.step("lock", () =>
    repo.tryLock(user.userId, now, new Date(now.getTime() + LOCK_MS)),
  );
  if (!locked) {
    trace.end("busy");
    return say(deps, msg.chatId, esc(copy.busy));
  }

  await deps.typing?.(msg.chatId).catch(() => {});
  trace.deferred = true;
  deps.defer(async () => {
    try {
      await runChat(deps, user, msg.chatId, text, providers, trace);
    } catch (error) {
      trace.end("failed", "exception");
      logOf(deps)({
        event: "chat_failed",
        trace: trace.id,
        error: error instanceof Error ? error.name : "unknown",
      });
      await say(deps, msg.chatId, esc(copy.error)).catch(() => {});
    } finally {
      await repo.unlock(user.userId).catch(() => {});
      await flushTrace(deps, trace);
    }
  });
}

async function runChat(
  deps: ChatDeps,
  user: ChatUser,
  chatId: string,
  text: string,
  providers: UserProviders,
  trace: Trace,
): Promise<void> {
  const { repo } = deps;
  const now = nowOf(deps);
  const dateKey = toDateKey(now, user.timeZone);
  const [setup, today, history] = await trace.step("load", () =>
    Promise.all([
      repo.loadSetup(user.userId),
      repo.loadToday(user.userId, dateKey),
      repo.loadHistory(user.userId, new Date(now.getTime() - HISTORY_WINDOW_MS), HISTORY_LIMIT + 1),
    ]),
  );
  // The newest history row is the message being answered.
  const earlier = (history.at(-1)?.role === "user" ? history.slice(0, -1) : history).slice(
    -HISTORY_LIMIT,
  );
  trace.set({ historyLen: earlier.length });

  const prompt = buildChatUserMessage({
    context: renderChatContext({
      setup,
      dateKey,
      minuteOfDay: toMinuteOfDay(now, user.timeZone),
      today,
    }),
    history: earlier,
    message: text,
  });

  const result = await trace.step(
    "ai",
    () => askChat(providers, prompt, deps.aiTimeoutMs),
    (r) => ({ ok: r.ok, code: r.ok ? null : r.error }),
  );
  trace.set({ model: result.model, aiAttempts: result.attempts }).setUsage(result.usage);

  if (!result.ok) {
    trace.end("ai_error", result.error);
    logOf(deps)({ event: "chat_ai_error", trace: trace.id, detail: errorHead(result.detail) });
    return say(deps, chatId, esc(chatAiErrorCopy[result.error]));
  }

  const { reply, ops } = result.data;
  trace.setOps(ops);
  const replyText = reply.trim() || "Mình chưa hiểu ý bạn, bạn nói rõ hơn nhé.";
  if (ops.length === 0) {
    trace.end("reply");
    await trace.step("send", () => say(deps, chatId, esc(replyText)));
    await repo.saveBotMessage(user.userId, replyText);
    return;
  }

  const applied = await trace.step(
    "apply",
    async () => applyOps(setup, ops),
    (r) => ({ ok: r.ok, code: r.ok ? null : r.error }),
  );
  if (!applied.ok) {
    trace.end("invalid", applied.error);
    const why = applyErrorText(applied.error, applied.detail);
    await trace.step("send", () => say(deps, chatId, esc(why)));
    await repo.saveBotMessage(user.userId, why);
    return;
  }
  if (isEmpty(applied.changes)) {
    trace.end("noop");
    const same = "Dữ liệu đã đúng như vậy rồi, không cần đổi gì.";
    await trace.step("send", () => say(deps, chatId, esc(same)));
    await repo.saveBotMessage(user.userId, same);
    return;
  }

  // One open proposal at a time: older ones lose their buttons.
  const summary = renderPreviewHtml(replyText, applied.lines);
  const id = await trace.step("propose", async () => {
    for (const old of await repo.closeOpenProposals(user.userId)) {
      if (old.messageId) {
        await deps.channel
          .edit(chatId, old.messageId, { html: withNote(old.summary, copy.replacedNote) })
          .catch(() => {});
      }
    }
    return repo.createProposal({
      userId: user.userId,
      ops,
      refs: applied.refs,
      summary,
      expiresAt: new Date(nowOf(deps).getTime() + PROPOSAL_TTL_MS),
      traceId: trace.id,
    });
  });
  trace.set({ proposalId: id });
  try {
    const sent = await trace.step("send", () =>
      deps.channel.send(chatId, {
        html: summary,
        buttons: [
          [
            { label: copy.apply, data: encodeProposalCallback(id, true) },
            { label: copy.cancel, data: encodeProposalCallback(id, false) },
          ],
        ],
      }),
    );
    await repo.setProposalMessage(id, sent.messageId);
  } catch (error) {
    await repo.setProposalStatus(id, "failed");
    trace.end("failed", "send_failed");
    throw error;
  }
  trace.end("proposal");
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
  const trace = new Trace("press");
  try {
    return await pressed(deps, press, cb, trace);
  } catch (error) {
    trace.end("failed", "exception");
    throw error;
  } finally {
    // Presses on a gone or already-handled proposal are not worth a trace.
    if (trace.ended) await flushTrace(deps, trace);
  }
}

async function pressed(
  deps: ChatDeps,
  press: ProposalPress,
  cb: ProposalCallback,
  trace: Trace,
): Promise<string> {
  const { repo } = deps;
  const p = await repo.findProposal(press.chatId, cb.proposalId);
  if (!p || p.messageId !== press.messageId) return copy.toastDone;
  if (p.status !== "pending") return copy.toastDone;
  trace
    .set({ userId: p.userId, parentId: p.traceId, proposalId: p.id, promptVersion: null })
    .setOps(p.ops);

  const finish = (note: string) =>
    trace.step("edit", () =>
      deps.channel.edit(press.chatId, press.messageId, { html: withNote(p.summary, note) }),
    );

  if (p.expiresAt.getTime() < nowOf(deps).getTime()) {
    if (await repo.finishProposal(p.id, "expired")) {
      trace.end("expired");
      await finish(copy.expiredNote);
    }
    return copy.toastExpired;
  }

  if (!cb.apply) {
    if (!(await repo.finishProposal(p.id, "cancelled"))) return copy.toastDone;
    trace.end("cancelled");
    await finish(copy.cancelledNote);
    return copy.toastCancelled;
  }

  // Claim first so two quick presses never apply twice.
  if (!(await repo.finishProposal(p.id, "applied"))) return copy.toastDone;
  return applyClaimed(deps, p, finish, trace);
}

async function applyClaimed(
  deps: ChatDeps,
  p: StoredProposal,
  finish: (note: string) => Promise<void>,
  trace: Trace,
): Promise<string> {
  const { repo } = deps;
  // The ops are applied again to data read inside the save transaction: if anything they touch
  // changed since the preview, nothing is written.
  let saved: "saved" | "stale";
  try {
    saved = await trace.step("save", () =>
      repo.saveIfFresh(p.userId, (fresh) => {
        const again = applyOps(fresh, p.ops);
        return again.ok && sameRefs(p.refs, again.refs) ? again.changes : null;
      }),
    );
  } catch (error) {
    logOf(deps)({
      event: "chat_save_failed",
      trace: trace.id,
      error: error instanceof Error ? error.name : "unknown",
    });
    await repo.setProposalStatus(p.id, "failed");
    trace.end("failed", "save_failed");
    await finish(copy.failedNote);
    return copy.toastFailed;
  }
  if (saved === "stale") {
    await repo.setProposalStatus(p.id, "failed");
    trace.end("stale");
    await finish(copy.staleNote);
    return copy.toastStale;
  }
  trace.end("applied");
  await finish(copy.appliedNote);
  await repo.saveBotMessage(p.userId, "(Bạn đã bấm Áp dụng, thay đổi đã được lưu.)");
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
  const trace = new Trace("command");
  try {
    await trace.step(command, () => runCommand(deps, chatId, command, trace));
    trace.end("command");
  } catch (error) {
    trace.end("failed", "exception");
    throw error;
  } finally {
    await flushTrace(deps, trace);
  }
}

async function runCommand(
  deps: ChatDeps,
  chatId: string,
  command: ChatCommand,
  trace: Trace,
): Promise<void> {
  if (command === "web") return say(deps, chatId, esc(copy.web(deps.webUrl)));
  const user = await deps.repo.findUserByChat(chatId);
  if (!user) {
    trace.end("not_linked");
    return say(deps, chatId, esc(copy.notLinked));
  }
  trace.set({ userId: user.userId });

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
