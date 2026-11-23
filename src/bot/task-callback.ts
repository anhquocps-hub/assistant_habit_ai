/** Handles "Xong việc n" button presses on the morning message (docs/03 §9–10). */
import type { MessageChannel } from "@/channels/types";
import { taskCallbackCopy as copy } from "@/copy/bot";
import { renderMorningMessage } from "@/copy/morning-message";
import { parseCallback } from "@/lib/callback-data";
import type { PlanRepo } from "./plan-repo";

export interface CallbackInput {
  /** Chat the press came from (private chat id = the user's Telegram id). */
  chatId: string;
  /** Message the pressed button belongs to. */
  messageId: string;
  data: string;
}

/**
 * Returns the short text shown to the user as the callback answer.
 * `answerEarly`, if given, is called as soon as the DB is updated — before the message is
 * re-rendered — so the button's loading spinner stops quickly.
 */
export async function handleTaskCallback(
  repo: PlanRepo,
  channel: MessageChannel,
  input: CallbackInput,
  answerEarly?: (text: string) => Promise<void>,
): Promise<string> {
  const cb = parseCallback(input.data);
  if (!cb) return copy.invalid;

  // Looking the plan up by the pressing chat means a stranger can never reach someone else's plan.
  const plan = await repo.findPlanByChatAndDay(input.chatId, cb.dateKey);
  if (!plan) return copy.notFound;
  if (plan.morningMessageId !== input.messageId) return copy.stale;
  if (plan.status === "closed") return copy.locked;

  const result = await repo.setItemDone(plan.planId, cb.slot, cb.action === "done");
  if (result === "not_found") return copy.notFound;

  const answer = cb.action === "done" ? copy.done(cb.slot) : copy.undone(cb.slot);
  await answerEarly?.(answer);

  // Re-render even when unchanged, so a stale keyboard catches up with the real state.
  const view = await repo.loadMorningView(plan.planId);
  await channel.edit(input.chatId, input.messageId, renderMorningMessage(view));
  return answer;
}
