/**
 * Telegram chat AI strings (giaidoan-chat-ai). Voice: docs/02 §10 — "mình"/"bạn", short, no emoji
 * except the two confirm buttons.
 */
import type { LlmErrorKind } from "@/ai/providers/types";
import { formatHHmm } from "@/lib/time";
import { aiErrorCopy } from "./ai-errors";
import { WEEKDAY_NAMES, esc } from "./morning-message";

const SHORT_DAYS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"] as const;

export function dayName(weekday: number): string {
  return WEEKDAY_NAMES[weekday] ?? "?";
}

export function daysList(weekdays: number[]): string {
  if (weekdays.length === 7) return "mỗi ngày";
  return [...weekdays]
    .sort((a, b) => a - b)
    .map((d) => SHORT_DAYS[d] ?? "?")
    .join(", ");
}

/** "2027-03-01" → "01/03/2027" */
export function formatDate(dateKey: string): string {
  const [y, m, d] = dateKey.split("-");
  return `${d}/${m}/${y}`;
}

export const GOAL_STATUS_NAMES = {
  active: "đang chạy",
  waiting: "chờ",
  paused: "tạm dừng",
  done: "đã xong",
} as const;

export function blockLabel(b: {
  weekday: number;
  startMinute: number;
  endMinute: number;
  title: string;
}): string {
  return `${dayName(b.weekday)} ${formatHHmm(b.startMinute)}–${formatHHmm(b.endMinute)} "${b.title}"`;
}

export function habitLabel(h: {
  title: string;
  minute: number | null;
  durationMinutes: number;
  weekdays: number[];
}): string {
  const parts = [`"${h.title}"`];
  if (h.minute != null) parts.push(formatHHmm(h.minute));
  if (h.durationMinutes > 0) parts.push(`${h.durationMinutes} phút`);
  parts.push(daysList(h.weekdays));
  return parts.join(" · ");
}

export const PROFILE_FIELD_NAMES = {
  morning: "Giờ tin sáng",
  evening: "Giờ tin tối",
  wake: "Giờ dậy",
  sleep: "Giờ ngủ",
  focus: "Khung giờ tập trung",
  session: "Độ dài một phiên",
} as const;

/** One line per change in the preview. Plain text; escaped when rendered. */
export const changeCopy = {
  profile: (field: keyof typeof PROFILE_FIELD_NAMES, before: string, after: string) =>
    `${PROFILE_FIELD_NAMES[field]}: ${before} → ${after}`,
  goalAdd: (title: string, deadline: string, status: keyof typeof GOAL_STATUS_NAMES) =>
    `Thêm mục tiêu "${title}" (hạn ${formatDate(deadline)}, ${GOAL_STATUS_NAMES[status]})`,
  goalTitle: (before: string, after: string) => `Đổi tên mục tiêu "${before}" → "${after}"`,
  goalDeadline: (title: string, before: string, after: string) =>
    `Mục tiêu "${title}": hạn ${formatDate(before)} → ${formatDate(after)}`,
  goalLevel: (title: string, after: string) =>
    `Mục tiêu "${title}": trình độ hiện tại → "${after}"`,
  goalStatus: (
    title: string,
    before: keyof typeof GOAL_STATUS_NAMES,
    after: keyof typeof GOAL_STATUS_NAMES,
  ) => `Mục tiêu "${title}": ${GOAL_STATUS_NAMES[before]} → ${GOAL_STATUS_NAMES[after]}`,
  taskAdd: (goal: string, title: string, minutes: number, top: boolean) =>
    `${goal}: thêm việc "${title}" (${minutes} phút)${top ? " lên đầu danh sách" : ""}`,
  taskTitle: (goal: string, before: string, after: string) =>
    `${goal}: đổi việc "${before}" → "${after}"`,
  taskMinutes: (goal: string, title: string, before: number, after: number) =>
    `${goal}: việc "${title}" ${before} → ${after} phút`,
  taskTop: (goal: string, title: string) => `${goal}: đẩy việc "${title}" lên đầu danh sách`,
  taskDrop: (goal: string, title: string) => `${goal}: bỏ việc "${title}" (khôi phục được)`,
  taskRestore: (goal: string, title: string) => `${goal}: khôi phục việc "${title}"`,
  blockAdd: (label: string) => `Lịch tuần: thêm ${label}`,
  blockUpdate: (before: string, after: string) => `Lịch tuần: ${before} → ${after}`,
  blockDelete: (label: string) => `Lịch tuần: xóa ${label}`,
  habitAdd: (label: string) => `Thói quen: thêm ${label}`,
  habitUpdate: (before: string, after: string) => `Thói quen: ${before} → ${after}`,
  habitDelete: (label: string) => `Thói quen: xóa ${label}`,
} as const;

/** Why a proposal could not be built or applied. `detail` is usually the ref involved. */
export const applyErrorCopy = {
  unknown_ref: (ref: string) =>
    `Mình không tìm thấy mục ${ref}. Bạn nói rõ hơn tên việc, mục tiêu hoặc thói quen nhé.`,
  missing_field: (ref: string) =>
    `Mình còn thiếu thông tin để làm thay đổi${ref ? ` cho ${ref}` : ""}. Bạn nói rõ hơn nhé.`,
  bad_time: () => "Giờ không hợp lệ. Bạn ghi giờ dạng 21:00 nhé.",
  bad_date: () => "Ngày không hợp lệ. Bạn ghi dạng 01/03/2027 nhé.",
  bad_number: () => "Số phút hoặc ngày trong tuần không hợp lệ.",
  bad_text: () => "Tên mới phải nằm trên một dòng. Bạn thử nói lại tên ngắn gọn hơn nhé.",
  no_profile: () =>
    "Bạn chưa lưu hồ sơ trên web nên mình chưa đổi được giờ. Hãy làm bước 1 trên web trước nhé.",
  max_active: () =>
    "Chỉ được tối đa 3 mục tiêu đang chạy. Bạn muốn tạm dừng hoặc chuyển mục tiêu nào sang chờ?",
  max_habits: () => "Chỉ được tối đa 3 thói quen. Bạn muốn bỏ thói quen nào trước?",
  end_before_start: () => "Giờ kết thúc phải sau giờ bắt đầu.",
  same_as_wake: () => "Giờ ngủ không được trùng giờ dậy.",
  focus_range: () => "Khung giờ tập trung cần giờ bắt đầu trước giờ kết thúc.",
  session: () => "Một phiên chỉ có thể là 25, 50 hoặc 90 phút.",
  too_many_ops: () => "Yêu cầu này có quá nhiều thay đổi. Bạn chia thành vài tin nhỏ hơn nhé.",
  invalid: () => "Thay đổi này không hợp lệ nên mình chưa làm. Bạn thử nói cách khác nhé.",
} as const;
export type ApplyErrorCode = keyof typeof applyErrorCopy;

/** Chat-specific wording for AI failures; the rest is shared with the web. */
export const chatAiErrorCopy: Record<LlmErrorKind, string> = {
  ...aiErrorCopy,
  timeout: "AI trả lời lâu quá nên mình dừng. Bạn nhắn lại sau ít phút nhé.",
  refusal: "AI không trả lời được câu này. Bạn thử nói cách khác nhé.",
  truncated: "Câu trả lời dài quá nên bị cắt. Bạn hỏi ngắn hơn hoặc chia nhỏ yêu cầu nhé.",
  schema_invalid: "AI trả lời sai định dạng. Bạn nhắn lại giúp mình nhé.",
};

export const chatCopy = {
  notLinked:
    "Telegram này chưa liên kết với tài khoản nào. Hãy thiết lập trên web rồi bấm nút mở bot ở bước 4.",
  noKey: (webUrl: string | null) =>
    "Để chat với mình bằng lời, bạn cần nhập API key của mô hình AI trên web (mục Cài đặt)." +
    (webUrl ? `\n${webUrl}` : "") +
    "\n\nKhi chat, tin nhắn và dữ liệu của bạn được gửi tới nhà cung cấp AI bạn chọn, dùng key của bạn." +
    "\n\nKhông có key bạn vẫn nhận tin sáng, tin tối và dùng các lệnh /homnay, /muctieu, /lich.",
  keyUnreadable:
    "Mình không đọc được API key đã lưu. Bạn nhập lại key trên web (mục Cài đặt) giúp mình nhé.",
  busy: "Mình đang trả lời tin trước của bạn, đợi chút nhé.",
  tooLong: "Tin nhắn dài quá. Bạn viết ngắn hơn 1000 ký tự nhé.",
  error: "Có lỗi khi xử lý tin nhắn. Bạn thử lại sau ít phút nhé.",
  forgot: "Mình đã quên lịch sử trò chuyện. Dữ liệu mục tiêu, lịch và thói quen vẫn giữ nguyên.",
  web: (webUrl: string | null) =>
    webUrl ? `Trang thiết lập: ${webUrl}` : "Bạn mở trang thiết lập trên web nhé.",
  noPlanToday: "Hôm nay chưa có tin sáng. Tin sáng sẽ đến theo giờ bạn đặt.",
  noGoals: "Bạn chưa có mục tiêu nào. Hãy nhờ mình thêm hoặc thêm trên web nhé.",
  noBlocks: "Lịch tuần đang trống.",
  /** Saved in history instead of the preview, so the AI knows a proposal is waiting. */
  proposedNote: "(Mình đã gửi bản xem trước, chờ bạn bấm Áp dụng hoặc Hủy.)",

  // Preview message
  previewHeading: "Mình sẽ đổi như sau:",
  apply: "✅ Áp dụng",
  cancel: "❌ Hủy",
  appliedNote: "Đã áp dụng. Tin sáng tới sẽ theo dữ liệu mới.",
  cancelledNote: "Đã hủy, không có gì thay đổi.",
  expiredNote: "Đề xuất này đã hết hạn, không có gì thay đổi. Bạn nhắn lại nếu vẫn muốn đổi nhé.",
  replacedNote: "Đã thay bằng đề xuất mới bên dưới.",
  staleNote:
    "Dữ liệu vừa thay đổi (có thể bạn đã sửa trên web) nên mình không áp dụng, để tránh ghi đè. Bạn nhắn lại giúp mình nhé.",
  failedNote: "Có lỗi khi lưu nên chưa có gì thay đổi. Bạn thử lại sau ít phút nhé.",

  // Callback toasts
  toastApplied: "Đã áp dụng.",
  toastCancelled: "Đã hủy.",
  toastDone: "Đề xuất này đã được xử lý rồi.",
  toastExpired: "Đề xuất đã hết hạn.",
  toastStale: "Dữ liệu đã đổi, chưa áp dụng.",
  toastFailed: "Có lỗi khi lưu.",
} as const;

export function renderPreviewHtml(reply: string, lines: string[]): string {
  const parts = [];
  if (reply.trim()) parts.push(esc(reply.trim()), "");
  parts.push(`<b>${chatCopy.previewHeading}</b>`);
  for (const l of lines) parts.push(`• ${esc(l)}`);
  return parts.join("\n");
}

export function withNote(summaryHtml: string, note: string): string {
  return `${summaryHtml}\n\n<i>${esc(note)}</i>`;
}

export { esc };
export const timeText = formatHHmm;
