/** Sends the evening "Chốt ngày" message and locks the morning one (docs/giaidoan4.md §3). */
import type { MessageChannel } from "@/channels/types";
import { eveningHabits, hasEveningQuestions, renderEveningMessage } from "@/copy/evening-message";
import { renderMorningMessage } from "@/copy/morning-message";
import type { EveningDue, PlanRepo } from "./plan-repo";

export const EVENING_WINDOW_MINUTES = 30;

export interface EveningRunSummary {
  due: number;
  sent: number;
  /** Nothing to ask tonight: no message, but the morning is locked. */
  empty: number;
  skipped: number;
  failed: number;
}

export async function sendEveningMessages(
  repo: PlanRepo,
  channel: MessageChannel,
  now: Date,
  log: (event: Record<string, unknown>) => void = defaultLog,
): Promise<EveningRunSummary> {
  const due = await repo.findUsersDueForEvening(now, EVENING_WINDOW_MINUTES);
  const summary: EveningRunSummary = { due: due.length, sent: 0, empty: 0, skipped: 0, failed: 0 };

  for (const user of due) {
    try {
      const outcome = await sendOne(repo, channel, user, now, log);
      summary[outcome]++;
      log({ event: `evening_${outcome}`, userId: user.userId, day: user.dateKey });
    } catch (error) {
      summary.failed++;
      log({
        event: "evening_failed",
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
  user: EveningDue,
  now: Date,
  log: (event: Record<string, unknown>) => void,
): Promise<"sent" | "empty" | "skipped"> {
  // Claim first: a second concurrent run gets false and sends nothing.
  if (!(await repo.claimEvening(user.planId, now))) return "skipped";

  let outcome: "sent" | "empty";
  try {
    // Habits asked tonight need a log row before their buttons can point at it.
    const day = await repo.loadDayHabits(user.userId, user.dateKey);
    const asked = eveningHabits({ habits: day.habits, eveningMinute: day.eveningMinute }).evening;
    await repo.ensureHabitLogs(
      user.userId,
      user.dateKey,
      asked.map((h) => h.habitId),
    );

    const view = await repo.loadEveningView(user.planId);
    if (hasEveningQuestions(view)) {
      const sent = await channel.send(user.chatId, renderEveningMessage(view));
      await repo.setEveningMessage(user.planId, sent.messageId);
      outcome = "sent";
    } else {
      outcome = "empty";
    }
  } catch (error) {
    // Unlock the morning so the next tick (still inside the window) can retry.
    await repo.releaseEvening(user.planId);
    throw error;
  }

  await lockMorning(repo, channel, user, outcome === "sent", log);
  return outcome;
}

/** Morning buttons stop counting once the evening went out; reflect that in the message. */
async function lockMorning(
  repo: PlanRepo,
  channel: MessageChannel,
  user: EveningDue,
  eveningSent: boolean,
  log: (event: Record<string, unknown>) => void,
) {
  if (!user.morningMessageId) return;
  try {
    if (eveningSent) {
      const view = await repo.loadMorningView(user.planId);
      await channel.edit(user.chatId, user.morningMessageId, renderMorningMessage(view));
    } else {
      await channel.removeButtons(user.chatId, user.morningMessageId);
    }
  } catch (error) {
    // The server already refuses morning presses; a stale keyboard is only cosmetic.
    log({
      event: "morning_lock_failed",
      userId: user.userId,
      error: error instanceof Error ? error.name : "unknown",
    });
  }
}

function defaultLog(event: Record<string, unknown>) {
  console.log(JSON.stringify(event));
}
