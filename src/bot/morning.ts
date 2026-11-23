/** Sends the morning message to every user who is due (called by /api/cron/tick each minute). */
import type { MessageChannel } from "@/channels/types";
import { renderFooter, renderMorningMessage, renderReason } from "@/copy/morning-message";
import { buildDailyPlan } from "@/planner/build";
import type { DueUser, PlanRepo } from "./plan-repo";

/** A late cron run may still send within this many minutes after the user's morning time. */
export const MORNING_WINDOW_MINUTES = 30;

export interface MorningRunSummary {
  due: number;
  sent: number;
  skipped: number;
  failed: number;
}

export async function sendMorningMessages(
  repo: PlanRepo,
  channel: MessageChannel,
  now: Date,
  log: (event: Record<string, unknown>) => void = defaultLog,
): Promise<MorningRunSummary> {
  const due = await repo.findUsersDueForMorning(now, MORNING_WINDOW_MINUTES);
  const summary: MorningRunSummary = { due: due.length, sent: 0, skipped: 0, failed: 0 };

  for (const user of due) {
    try {
      const outcome = await sendOne(repo, channel, user, now);
      summary[outcome]++;
      log({ event: `morning_${outcome}`, userId: user.userId, day: user.dateKey });
    } catch (error) {
      summary.failed++;
      log({
        event: "morning_failed",
        userId: user.userId,
        day: user.dateKey,
        error: error instanceof Error ? error.name : "unknown",
      });
    }
  }
  return summary;
}

async function sendOne(
  repo: PlanRepo,
  channel: MessageChannel,
  user: DueUser,
  now: Date,
): Promise<"sent" | "skipped"> {
  const loaded = await repo.loadPlannerInput(user.userId, user.dateKey, user.timeZone);
  const plan = buildDailyPlan(loaded.input);

  // Write first: the unique (user_id, day) index makes a second concurrent run a no-op.
  const planId = await repo.createDailyPlan({
    userId: user.userId,
    dateKey: user.dateKey,
    footer: renderFooter(plan, loaded.sessionMinutes, loaded.goalTitles),
    items: plan.items.map((i) => ({
      slot: i.slot,
      taskId: i.taskId,
      startMinute: i.startMinute,
      minutes: i.minutes,
      sessions: i.sessions,
      reason: renderReason(i.reason),
    })),
  });
  if (!planId) return "skipped";

  try {
    const view = await repo.loadMorningView(planId);
    const sent = await channel.send(user.chatId, renderMorningMessage(view));
    await repo.setMorningMessage(planId, sent.messageId, now);
    return "sent";
  } catch (error) {
    // Free the day so the next tick (still inside the window) can retry.
    await repo.deleteDailyPlan(planId);
    throw error;
  }
}

function defaultLog(event: Record<string, unknown>) {
  console.log(JSON.stringify(event));
}
