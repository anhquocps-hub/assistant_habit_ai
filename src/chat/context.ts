/**
 * The user's data as text for the chat AI, with short refs (giaidoan-chat-ai §3.2, §3.6).
 * The AI never sees ids; src/chat/apply-ops.ts resolves the same refs in the same order.
 * Every user-written name goes through quote(): one line, in «…» (giaidoan-chat-ai-2 §5).
 */
import { GOAL_STATUS_NAMES, daysList, dayName, formatDate } from "@/copy/chat";
import { formatDayTitle, itemTimeRange, type MorningMessageView } from "@/copy/morning-message";
import { formatHHmm } from "@/lib/time";
import type { ChatSetup } from "./apply-ops";
import { LEVEL_MAX, quote } from "./sanitize";

/** Pending tasks listed per goal; the rest are counted. */
export const MAX_PENDING_TASKS = 15;
const MAX_DONE_TASKS = 3;
const MAX_DROPPED_TASKS = 5;

export interface ChatContextInput {
  setup: ChatSetup;
  dateKey: string;
  minuteOfDay: number;
  /** Today's morning message, if it went out. */
  today: MorningMessageView | null;
}

export function renderChatContext({ setup, dateKey, minuteOfDay, today }: ChatContextInput) {
  const out: string[] = [];
  out.push(
    `Bây giờ: ${formatDayTitle(dateKey)} (${dateKey}), ${formatHHmm(minuteOfDay)}, múi giờ ${setup.timeZone}.`,
  );

  const p = setup.profile;
  out.push("", "## Hồ sơ");
  if (!p) {
    out.push("Chưa lưu hồ sơ (chưa đổi được giờ dậy, ngủ, tin sáng, tin tối).");
  } else {
    out.push(
      `Dậy ${formatHHmm(p.wakeMinute)}, ngủ ${formatHHmm(p.sleepMinute)}. ` +
        `Tin sáng ${formatHHmm(p.morningMessageMinute)}, tin tối ${formatHHmm(p.eveningMessageMinute)}. ` +
        `Giờ tập trung: ${
          p.focusStartMinute != null && p.focusEndMinute != null
            ? `${formatHHmm(p.focusStartMinute)}–${formatHHmm(p.focusEndMinute)}`
            : "không đặt"
        }. Một phiên ${p.sessionMinutes} phút.`,
    );
  }

  out.push("", "## Mục tiêu và danh sách việc (việc đầu danh sách được làm trước)");
  if (setup.goals.length === 0) out.push("Chưa có mục tiêu nào.");
  setup.goals.forEach((g, gi) => {
    const ref = `G${gi + 1}`;
    out.push(
      `${ref} [${GOAL_STATUS_NAMES[g.status]}] ${quote(g.title)} · hạn ${formatDate(g.deadline)}` +
        (g.currentLevel ? ` · trình độ: ${quote(g.currentLevel, LEVEL_MAX)}` : ""),
    );
    const numbered = g.tasks.map((t, ti) => ({ t, ref: `${ref}.T${ti + 1}` }));
    const done = numbered.filter((x) => x.t.done && !x.t.dropped);
    const pending = numbered.filter((x) => !x.t.done && !x.t.dropped);
    const dropped = numbered.filter((x) => x.t.dropped);
    if (done.length > MAX_DONE_TASKS)
      out.push(`  (${done.length - MAX_DONE_TASKS} việc đã xong khác)`);
    for (const { t, ref: r } of done.slice(-MAX_DONE_TASKS))
      out.push(`  ${r} [xong] ${quote(t.title)}`);
    for (const { t, ref: r } of pending.slice(0, MAX_PENDING_TASKS)) {
      const left = t.remainingMinutes < t.estimatedMinutes ? `, còn ${t.remainingMinutes}` : "";
      out.push(`  ${r} (${t.estimatedMinutes} phút${left}) ${quote(t.title)}`);
    }
    if (pending.length > MAX_PENDING_TASKS) {
      out.push(`  … còn ${pending.length - MAX_PENDING_TASKS} việc chưa làm nữa (xem trên web)`);
    }
    if (pending.length === 0) out.push("  (không còn việc nào chưa làm)");
    for (const { t, ref: r } of dropped.slice(-MAX_DROPPED_TASKS))
      out.push(`  ${r} [đã bỏ] ${quote(t.title)}`);
  });

  out.push("", "## Lịch tuần (giờ bận cố định, ví dụ giờ học, giờ làm)");
  if (setup.blocks.length === 0) out.push("Trống.");
  setup.blocks.forEach((b, i) => {
    const repeat = b.repeatWeeks > 1 ? ` (${b.repeatWeeks} tuần một lần)` : "";
    out.push(
      `B${i + 1} ${dayName(b.weekday)} ${formatHHmm(b.startMinute)}–${formatHHmm(b.endMinute)} ${quote(b.title)}${repeat}`,
    );
  });

  out.push("", "## Thói quen (tối đa 3)");
  if (setup.habits.length === 0) out.push("Chưa có.");
  setup.habits.forEach((h, i) => {
    const parts = [`H${i + 1} ${quote(h.title)}`];
    if (h.chainKey) parts.push("chuỗi ngủ sớm dậy sớm, giờ theo hồ sơ");
    if (h.minute != null) parts.push(formatHHmm(h.minute));
    if (h.durationMinutes > 0) parts.push(`${h.durationMinutes} phút`);
    parts.push(daysList(h.weekdays));
    out.push(parts.join(" · "));
  });

  out.push("", "## Hôm nay");
  if (!today || today.items.length === 0) {
    out.push("Chưa có tin sáng hoặc hôm nay không có việc nào.");
  } else {
    for (const item of today.items) {
      out.push(
        `Việc ${item.slot}: ${itemTimeRange(item)} ${quote(item.title)} (mục tiêu ${quote(item.goalTitle)})${item.done ? " [đã xong]" : ""}`,
      );
    }
  }

  return out.join("\n");
}
