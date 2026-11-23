/**
 * Closes earlier days (docs/giaidoan4.md §3.1, §8). Not at midnight: the evening message keeps its
 * buttons until the next morning message goes out (docs/01 §8).
 */
import type { MessageChannel } from "@/channels/types";
import { renderEveningMessage } from "@/copy/evening-message";
import { daysBetween } from "@/lib/time";
import type { PlanRepo } from "./plan-repo";

/**
 * A day before today is closed when today's morning message went out, or today's morning window
 * has passed (no message today, e.g. Telegram down), or it is older than yesterday.
 */
export function shouldCloseDay(args: {
  planDay: string;
  today: string;
  nowMinute: number;
  morningMinute: number | null;
  todayMorningSent: boolean;
  windowMinutes: number;
}): boolean {
  const age = daysBetween(args.planDay, args.today);
  if (age <= 0) return false;
  if (age > 1 || args.todayMorningSent || args.morningMinute == null) return true;
  return args.nowMinute >= args.morningMinute + args.windowMinutes;
}

export interface CloseRunSummary {
  closed: number;
  failed: number;
}

export async function closeOldDays(
  repo: PlanRepo,
  channel: MessageChannel,
  now: Date,
  morningWindowMinutes: number,
  log: (event: Record<string, unknown>) => void = defaultLog,
): Promise<CloseRunSummary> {
  const plans = await repo.findPlansToClose(now, morningWindowMinutes);
  const summary: CloseRunSummary = { closed: 0, failed: 0 };

  for (const p of plans) {
    try {
      if (!(await repo.closePlan(p.planId))) continue;
      summary.closed++;
      log({ event: "day_closed", planId: p.planId, day: p.dateKey });
    } catch (error) {
      summary.failed++;
      log({ event: "day_close_failed", planId: p.planId, error: errorName(error) });
      continue;
    }

    // The data is closed either way; editing an old message may fail (Telegram: 48 h limit).
    if (!p.chatId) continue;
    try {
      if (p.eveningMessageId) {
        const view = await repo.loadEveningView(p.planId);
        await channel.edit(p.chatId, p.eveningMessageId, renderEveningMessage(view));
      } else if (!p.eveningSent && p.morningMessageId) {
        await channel.removeButtons(p.chatId, p.morningMessageId);
      }
    } catch (error) {
      log({ event: "day_close_edit_failed", planId: p.planId, error: errorName(error) });
    }
  }
  return summary;
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : "unknown";
}

function defaultLog(event: Record<string, unknown>) {
  console.log(JSON.stringify(event));
}
