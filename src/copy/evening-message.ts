/**
 * Evening "Chốt ngày" message (docs/01 §8 Tin 2, docs/02 §9, docs/giaidoan4.md §3.3).
 * Pure: used by the bot and the web preview. Voice: docs/02 §10.
 */
import type { MessageButton, OutgoingMessage } from "@/channels/types";
import type { PlanItemStatus } from "@/bot/item-transition";
import { encodeEveningCallback, type EveningTarget, type Slot } from "@/lib/callback-data";
import { splitDayHabits, type DayHabit } from "@/lib/habits";
import {
  celebration,
  esc,
  formatDayTitle,
  habitButtons,
  habitLine,
  habitName,
  itemTimeRange,
} from "./morning-message";

const NUMBER_MARKS = ["①", "②", "③"] as const;

export interface EveningItemView {
  slot: Slot;
  startMinute: number;
  /** Work + breaks. */
  spanMinutes: number;
  title: string;
  goalTitle: string;
  status: PlanItemStatus;
}

export interface EveningMessageView {
  dateKey: string;
  items: EveningItemView[];
  /** All of the day's habits; the renderer splits evening vs next morning. */
  habits: DayHabit[];
  eveningMinute: number;
  /** True once the day is closed (next morning): no buttons, a short note instead. */
  locked: boolean;
}

export const EVENING_HEADING = "Chốt ngày";
export const EVENING_HABITS_HEADING = "Thói quen hôm nay";
export const NEXT_MORNING_LABEL = "Hỏi ở tin sáng mai";
export const EVENING_LOCKED_NOTE = "Tin tối đã chốt.";

export const STATUS_TAGS: Record<PlanItemStatus, string> = {
  pending: "Chưa báo",
  done: "Đã xong",
  postponed: "Hoãn sang mai",
  dropped: "Đã bỏ",
  unknown: "Chưa rõ",
};

const BUTTONS: { target: Exclude<EveningTarget, "pending">; label: string }[] = [
  { target: "done", label: "Xong" },
  { target: "postponed", label: "Hoãn" },
  { target: "dropped", label: "Bỏ" },
];

/** The line under the heading. */
export function eveningSummary(view: Pick<EveningMessageView, "items" | "locked">): string {
  const n = view.items.length;
  if (n === 0) return "Hôm nay không có việc nào trong kế hoạch. Bạn tick thói quen bên dưới nhé.";
  const done = view.items.filter((i) => i.status === "done").length;
  if (done === n) return `Hôm nay bạn xong cả ${n} việc.`;
  const open = view.items.some((i) => i.status === "pending");
  if (view.locked || !open) return `Hôm nay bạn xong ${done}/${n} việc.`;
  return `Hôm nay bạn xong ${done}/${n} việc. Cập nhật nốt các việc còn lại bên dưới.`;
}

/** Habits asked tonight, and those left for tomorrow morning's "Thói quen hôm qua". */
export function eveningHabits(view: Pick<EveningMessageView, "habits" | "eveningMinute">) {
  return splitDayHabits(view.habits, view.eveningMinute);
}

/** Button rows for one item: [Xong n][Hoãn n][Bỏ n]; the chosen one shows ✓ and clears. */
export function itemButtons(dateKey: string, item: EveningItemView): MessageButton[] {
  return BUTTONS.map(({ target, label }) => {
    const on = item.status === target;
    return {
      label: `${on ? "✓ " : ""}${label} việc ${item.slot}`,
      data: encodeEveningCallback(dateKey, item.slot, on ? "pending" : target),
    };
  });
}

export function renderEveningMessage(view: EveningMessageView): OutgoingMessage {
  const lines: string[] = [
    `<b>${EVENING_HEADING} · ${formatDayTitle(view.dateKey)}</b>`,
    eveningSummary(view),
  ];

  if (view.items.length > 0) lines.push("");
  for (const item of view.items) {
    const done = item.status === "done";
    const mark = done ? "✓" : NUMBER_MARKS[item.slot - 1];
    const title = done || item.status === "dropped" ? `<s>${esc(item.title)}</s>` : esc(item.title);
    lines.push(
      `${mark} <b>${itemTimeRange(item)}</b> · ${title} · <i>${STATUS_TAGS[item.status]}</i>`,
    );
  }

  const { evening, nextMorning } = eveningHabits(view);
  if (evening.length > 0) {
    const list = evening.map((h) => `${h.done ? "✓ " : ""}${esc(habitName(h))}`).join(" · ");
    lines.push("", `<b>${EVENING_HABITS_HEADING}:</b> ${list}`);
  }
  if (nextMorning.length > 0) {
    if (evening.length === 0) lines.push("");
    lines.push(`${NEXT_MORNING_LABEL}: ${nextMorning.map((h) => esc(habitLine(h))).join(" · ")}`);
  }

  const allDone = view.items.length > 0 && view.items.every((i) => i.status === "done");
  if (allDone) lines.push("", `<b>${celebration(view.items.length)}</b>`);

  if (view.locked) {
    lines.push("", `<i>${EVENING_LOCKED_NOTE}</i>`);
    return { html: lines.join("\n"), buttons: [] };
  }

  const rows = view.items.map((i) => itemButtons(view.dateKey, i));
  const habitRow = habitButtons(view.dateKey, evening);
  if (habitRow.length > 0) rows.push(habitRow);
  return { html: lines.join("\n"), buttons: rows };
}

/** Nothing to ask: no item and no habit for tonight (decision phase 4, 3). */
export function hasEveningQuestions(view: EveningMessageView): boolean {
  return view.items.length > 0 || eveningHabits(view).evening.length > 0;
}
