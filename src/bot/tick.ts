/**
 * One cron tick, in a fixed order (docs/giaidoan4.md §4 step 7): morning messages, then close
 * earlier days (so a day closes in the same tick its next morning goes out), then evening messages.
 */
import type { MessageChannel } from "@/channels/types";
import { closeOldDays } from "./close-day";
import { sendEveningMessages } from "./evening";
import { MORNING_WINDOW_MINUTES, sendMorningMessages } from "./morning";
import type { PlanRepo } from "./plan-repo";

export async function runTick(
  repo: PlanRepo,
  channel: MessageChannel,
  now: Date,
  log?: (event: Record<string, unknown>) => void,
) {
  const morning = await sendMorningMessages(repo, channel, now, log);
  const close = await closeOldDays(repo, channel, now, MORNING_WINDOW_MINUTES, log);
  const evening = await sendEveningMessages(repo, channel, now, log);
  return { morning, close, evening };
}
