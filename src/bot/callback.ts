/**
 * Handles button presses (docs/03 §9–10, docs/giaidoan4.md §3.2):
 * morning "Xong việc n", evening Xong/Hoãn/Bỏ, and habit ticks.
 *
 * Every press is checked again on the server: owner (plans are looked up by the pressing chat,
 * so a stranger never reaches someone else's data), day, the exact message, and locks.
 */
import type { MessageChannel } from "@/channels/types";
import { callbackCopy as copy } from "@/copy/bot";
import { renderEveningMessage } from "@/copy/evening-message";
import { renderMorningMessage } from "@/copy/morning-message";
import {
  parseCallback,
  type EveningCallback,
  type HabitCallback,
  type TaskCallback,
} from "@/lib/callback-data";
import { addDaysToDateKey } from "@/lib/time";
import type { PlanRepo } from "./plan-repo";

export interface CallbackInput {
  /** Chat the press came from (private chat id = the user's Telegram id). */
  chatId: string;
  /** Message the pressed button belongs to. */
  messageId: string;
  data: string;
}

type Answer = (text: string) => Promise<void>;

/**
 * Returns the short text shown to the user as the callback answer.
 * `answerEarly`, if given, is called as soon as the DB is updated — before the message is
 * re-rendered — so the button's loading spinner stops quickly.
 */
export async function handleCallback(
  repo: PlanRepo,
  channel: MessageChannel,
  input: CallbackInput,
  answerEarly?: Answer,
): Promise<string> {
  const cb = parseCallback(input.data);
  if (!cb) return copy.invalid;
  switch (cb.kind) {
    case "task":
      return onTask(repo, channel, input, cb, answerEarly);
    case "evening":
      return onEvening(repo, channel, input, cb, answerEarly);
    case "habit":
      return onHabit(repo, channel, input, cb, answerEarly);
    case "proposal":
      // Handled by src/bot/chat.ts (needs the chat repo); bot.ts routes it there first.
      return copy.invalid;
  }
}

async function onTask(
  repo: PlanRepo,
  channel: MessageChannel,
  input: CallbackInput,
  cb: TaskCallback,
  answerEarly?: Answer,
): Promise<string> {
  const plan = await repo.findPlanByChatAndDay(input.chatId, cb.dateKey);
  if (!plan) return copy.notFound;
  if (plan.morningMessageId !== input.messageId) return copy.stale;
  if (plan.status === "closed" || plan.morningLocked) return copy.locked;

  const result = await repo.setItemStatus(
    plan.planId,
    cb.slot,
    cb.action === "done" ? "done" : "pending",
  );
  if (result === "not_found") return copy.notFound;

  const answer = cb.action === "done" ? copy.done(cb.slot) : copy.undone(cb.slot);
  await answerEarly?.(answer);
  // Re-render even when unchanged, so a stale keyboard catches up with the real state.
  const view = await repo.loadMorningView(plan.planId);
  await channel.edit(input.chatId, input.messageId, renderMorningMessage(view));
  return answer;
}

async function onEvening(
  repo: PlanRepo,
  channel: MessageChannel,
  input: CallbackInput,
  cb: EveningCallback,
  answerEarly?: Answer,
): Promise<string> {
  const plan = await repo.findPlanByChatAndDay(input.chatId, cb.dateKey);
  if (!plan) return copy.notFound;
  if (plan.eveningMessageId !== input.messageId) return copy.stale;
  if (plan.status === "closed") return copy.eveningLocked;

  const result = await repo.setItemStatus(plan.planId, cb.slot, cb.target);
  if (result === "not_found") return copy.notFound;

  const answer = {
    done: copy.eveningDone,
    postponed: copy.postponed,
    dropped: copy.dropped,
    pending: copy.cleared,
  }[cb.target](cb.slot);
  await answerEarly?.(answer);
  const view = await repo.loadEveningView(plan.planId);
  await channel.edit(input.chatId, input.messageId, renderEveningMessage(view));
  return answer;
}

/**
 * A habit of day D is asked either on D's evening message or on D+1's morning message
 * ("Thói quen hôm qua"). The pressed message decides which one, and which lock applies.
 */
async function onHabit(
  repo: PlanRepo,
  channel: MessageChannel,
  input: CallbackInput,
  cb: HabitCallback,
  answerEarly?: Answer,
): Promise<string> {
  const log = await repo.findHabitLog(input.chatId, cb.logId);
  if (!log || log.dateKey !== cb.dateKey) return copy.notFound;

  const evening = await repo.findPlanByChatAndDay(input.chatId, cb.dateKey);
  if (evening && evening.eveningMessageId === input.messageId) {
    if (evening.status === "closed") return copy.eveningLocked;
    const answer = await setHabit(repo, cb, answerEarly);
    if (!answer) return copy.notFound;
    const view = await repo.loadEveningView(evening.planId);
    await channel.edit(input.chatId, input.messageId, renderEveningMessage(view));
    return answer;
  }

  const morning = await repo.findPlanByChatAndDay(input.chatId, addDaysToDateKey(cb.dateKey, 1));
  if (morning && morning.morningMessageId === input.messageId) {
    if (morning.status === "closed" || morning.morningLocked) return copy.locked;
    const answer = await setHabit(repo, cb, answerEarly);
    if (!answer) return copy.notFound;
    const view = await repo.loadMorningView(morning.planId);
    await channel.edit(input.chatId, input.messageId, renderMorningMessage(view));
    return answer;
  }

  return copy.stale;
}

async function setHabit(
  repo: PlanRepo,
  cb: HabitCallback,
  answerEarly?: Answer,
): Promise<string | null> {
  const result = await repo.setHabitLog(cb.logId, cb.target === "done");
  if (result === "not_found") return null;
  const answer = cb.target === "done" ? copy.habitDone : copy.habitUndone;
  await answerEarly?.(answer);
  return answer;
}
