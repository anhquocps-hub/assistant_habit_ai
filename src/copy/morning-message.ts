/**
 * Morning message (docs/01 §8, docs/02 §9). Pure: used by the bot and, later, the web preview.
 * Voice: docs/02 §10 — "bạn"/"mình", short, no emoji; ✓ is the only status mark.
 */
import type { MessageButton, OutgoingMessage } from "@/channels/types";
import { encodeHabitCallback, encodeTaskCallback } from "@/lib/callback-data";
import { SLEEP_WAKE_CHAIN, splitDayHabits, type DayHabit } from "@/lib/habits";
import { formatHHmm, weekdayOfDateKey } from "@/lib/time";
import { SESSION_BREAK_MINUTES } from "@/planner/fit";
import type { DailyPlanResult, PickReason, PlanNote } from "@/planner/types";

export const WEEKDAY_NAMES = [
  "Thứ hai",
  "Thứ ba",
  "Thứ tư",
  "Thứ năm",
  "Thứ sáu",
  "Thứ bảy",
  "Chủ nhật",
] as const;

const NUMBER_MARKS = ["①", "②", "③"] as const;

export interface MorningItemView {
  slot: 1 | 2 | 3;
  startMinute: number;
  /** Work minutes. */
  minutes: number;
  sessions: number;
  /** Work + breaks; the item ends at startMinute + spanMinutes. */
  spanMinutes: number;
  title: string;
  goalTitle: string;
  /** Pre-rendered reason line (stored in plan_items.reason). */
  reasonText: string;
  isPartial: boolean;
  done: boolean;
}

export interface MorningMessageView {
  dateKey: string;
  items: MorningItemView[];
  habits: { title: string; minute: number | null }[];
  /** Pre-rendered footer (stored in daily_plans.schedule_note). */
  footer: string;
  /**
   * Yesterday's habits timed after the evening message, asked here (decision phase 4, 2).
   * Only habits with a log row get a button.
   */
  yesterday?: { dateKey: string; eveningMinute: number; habits: DayHabit[] };
  /** True once the evening message went out: no buttons, a short note instead. */
  locked?: boolean;
}

export const MORNING_LOCKED_NOTE = "Tin sáng đã chốt. Hãy cập nhật ở tin tối.";
export const YESTERDAY_HEADING = "Thói quen hôm qua";

/** "Thứ hai 24/11" */
export function formatDayTitle(dateKey: string): string {
  const [, m, d] = dateKey.split("-");
  return `${WEEKDAY_NAMES[weekdayOfDateKey(dateKey)]} ${d}/${m}`;
}

export function renderReason(reason: PickReason): string {
  const parts = [`còn ${reason.daysLeft} ngày`, `ưu tiên ${reason.priority}`];
  if (reason.behindPct >= 5) parts.push(`chậm ${reason.behindPct}% so với kế hoạch`);
  if (reason.postponeCount > 0) parts.push(`đã hoãn ${reason.postponeCount} lần`);
  if (reason.neglected) parts.push("mấy hôm nay chưa đụng tới");
  return parts.join(" · ");
}

export function renderFooter(
  plan: Pick<DailyPlanResult, "notes" | "scheduleStyle">,
  sessionMinutes: number,
  goalTitles: Record<string, string> = {},
): string {
  const lines = plan.notes.map((n) => renderNote(n, goalTitles)).filter(Boolean);
  if (plan.scheduleStyle === "focus") {
    lines.push(
      `Mình ưu tiên xếp vào giờ tập trung của bạn, mỗi phiên tối đa ${sessionMinutes} phút.`,
    );
  } else if (plan.scheduleStyle === "free") {
    lines.push(
      `Mình xếp vào các khoảng trống trong ngày, mỗi phiên tối đa ${sessionMinutes} phút.`,
    );
  }
  return lines.join("\n");
}

function renderNote(note: PlanNote, goalTitles: Record<string, string>): string {
  switch (note.code) {
    case "no_free_time":
      return "Hôm nay lịch kín, không còn khoảng trống đủ dài nên mình không xếp việc nào.";
    case "fewer_items":
      return `Hôm nay không đủ chỗ cho ${note.wanted} việc, mình chỉ xếp ${note.planned}.`;
    case "no_tasks":
      return "Các mục tiêu đang chạy chưa có việc nào. Hãy thêm việc để mình xếp cho bạn.";
    case "deadline_passed":
      return `Mục tiêu "${goalTitles[note.goalId] ?? "?"}" đã qua hạn chót. Hãy dời hạn hoặc đánh dấu hoàn thành.`;
  }
}

// Text pieces shared by the bot message below and the web preview (src/app/setup/side-panel.tsx),
// so the two never drift apart (docs/02 §13).

export const MORNING_HEADING = "3 việc quan trọng nhất";
export const HABITS_HEADING = "Thói quen hôm nay";

export function itemTimeRange(item: Pick<MorningItemView, "startMinute" | "spanMinutes">): string {
  return `${formatHHmm(item.startMinute)}–${formatHHmm(item.startMinute + item.spanMinutes)}`;
}

/** Extra lines under an item: sessions and/or "rest tomorrow". */
export function itemDetails(item: MorningItemView): string[] {
  return [
    item.sessions > 1
      ? `${item.sessions} phiên, nghỉ ${SESSION_BREAK_MINUTES} phút giữa các phiên`
      : "",
    item.isPartial ? `hôm nay làm ${item.minutes} phút, phần còn lại để hôm sau` : "",
  ].filter(Boolean);
}

export function habitLine(h: { title: string; minute: number | null }): string {
  return h.minute == null ? h.title : `${formatHHmm(h.minute)} · ${h.title}`;
}

export function celebration(count: number): string {
  return `Xong cả ${count} việc rồi. Hôm nay bạn làm tốt lắm.`;
}

const MAX_HABIT_LABEL = 22;

/** Short habit name for a button; the sleep → wake chain is asked as "Dậy đúng giờ". */
export function habitName(h: Pick<DayHabit, "title" | "chainKey">): string {
  if (h.chainKey === SLEEP_WAKE_CHAIN) return "Dậy đúng giờ";
  return h.title.length > MAX_HABIT_LABEL ? `${h.title.slice(0, MAX_HABIT_LABEL - 1)}…` : h.title;
}

/** Habits from yesterday that this morning asks about (timed after the evening message, logged). */
export function yesterdayHabits(view: MorningMessageView): DayHabit[] {
  if (!view.yesterday) return [];
  return splitDayHabits(view.yesterday.habits, view.yesterday.eveningMinute).nextMorning.filter(
    (h) => h.logId != null,
  );
}

/** One row of habit buttons (max 3 habits, docs/03 §10). */
export function habitButtons(dateKey: string, habits: DayHabit[], prefix = ""): MessageButton[] {
  return habits
    .filter((h) => h.logId != null)
    .map((h) => ({
      label: `${h.done ? "✓ " : ""}${prefix}${habitName(h)}`,
      data: encodeHabitCallback(dateKey, h.logId!, h.done ? "unknown" : "done"),
    }));
}

export function renderMorningMessage(view: MorningMessageView): OutgoingMessage {
  const lines: string[] = [`<b>${MORNING_HEADING} · ${formatDayTitle(view.dateKey)}</b>`, ""];

  for (const item of view.items) {
    const mark = item.done ? "✓" : NUMBER_MARKS[item.slot - 1];
    const title = item.done ? `<s>${esc(item.title)}</s>` : esc(item.title);
    lines.push(`${mark} <b>${itemTimeRange(item)}</b> · ${title}`);
    lines.push(`    <i>${esc(item.goalTitle)} · ${esc(item.reasonText)}</i>`);
    const detail = itemDetails(item);
    if (detail.length > 0) lines.push(`    <i>${detail.join(" · ")}</i>`);
  }

  if (view.habits.length > 0) {
    lines.push("", `<b>${HABITS_HEADING}</b>`);
    for (const h of view.habits) lines.push(esc(habitLine(h)));
  }

  const late = yesterdayHabits(view);
  if (late.length > 0) {
    lines.push("", `<b>${YESTERDAY_HEADING}</b>`);
    for (const h of late) lines.push(`${h.done ? "✓ " : ""}${esc(habitLine(h))}`);
  }

  if (view.footer) lines.push("", esc(view.footer));

  const allDone = view.items.length > 0 && view.items.every((i) => i.done);
  if (allDone) lines.push("", `<b>${celebration(view.items.length)}</b>`);

  if (view.locked) {
    lines.push("", `<i>${MORNING_LOCKED_NOTE}</i>`);
    return { html: lines.join("\n"), buttons: [] };
  }

  const rows: MessageButton[][] = [];
  const taskRow = view.items.map((i) => ({
    label: i.done ? `✓ Việc ${i.slot}` : `Xong việc ${i.slot}`,
    data: encodeTaskCallback(view.dateKey, i.slot, i.done ? "undo" : "done"),
  }));
  if (taskRow.length > 0) rows.push(taskRow);
  const habitRow = habitButtons(view.yesterday?.dateKey ?? view.dateKey, late, "Hôm qua: ");
  if (habitRow.length > 0) rows.push(habitRow);

  return { html: lines.join("\n"), buttons: rows };
}

export function esc(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}
