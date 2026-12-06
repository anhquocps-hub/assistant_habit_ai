/** Text for the quick commands /homnay, /muctieu, /lich (giaidoan-chat-ai §3.7). Pure. */
import type { ChatSetup } from "@/chat/apply-ops";
import { GOAL_STATUS_NAMES, chatCopy, dayName, esc, formatDate } from "@/copy/chat";
import { renderMorningMessage, type MorningMessageView } from "@/copy/morning-message";
import { formatHHmm } from "@/lib/time";

/** Today's morning message as text only: its buttons belong to the original message. */
export function renderToday(view: MorningMessageView): string {
  return renderMorningMessage(view).html;
}

export function renderGoalsList(setup: ChatSetup): string {
  if (setup.goals.length === 0) return esc(chatCopy.noGoals);
  const lines = ["<b>Mục tiêu của bạn</b>", ""];
  for (const g of setup.goals) {
    const open = g.tasks.filter((t) => !t.done && !t.dropped);
    const minutes = open.reduce((s, t) => s + t.remainingMinutes, 0);
    lines.push(
      `<b>${esc(g.title)}</b> · ${GOAL_STATUS_NAMES[g.status]} · hạn ${formatDate(g.deadline)}`,
    );
    lines.push(`    còn ${open.length} việc, khoảng ${Math.round(minutes / 60)} giờ`);
    const next = open[0];
    if (next) lines.push(`    <i>việc tiếp theo: ${esc(next.title)}</i>`);
  }
  return lines.join("\n");
}

export function renderBlocksList(setup: ChatSetup): string {
  if (setup.blocks.length === 0) return esc(chatCopy.noBlocks);
  const lines = ["<b>Lịch tuần</b>"];
  let day = -1;
  for (const b of setup.blocks) {
    if (b.weekday !== day) {
      day = b.weekday;
      lines.push("", `<b>${dayName(day)}</b>`);
    }
    const repeat = b.repeatWeeks > 1 ? ` (${b.repeatWeeks} tuần một lần)` : "";
    lines.push(
      `${formatHHmm(b.startMinute)}–${formatHHmm(b.endMinute)} · ${esc(b.title)}${repeat}`,
    );
  }
  return lines.join("\n");
}
