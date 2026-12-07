/** User-facing bot strings (Vietnamese). Voice: docs/02 §10 — bot says "mình", user is "bạn". */
import { EVENING_LOCKED_NOTE } from "./evening-message";
import { MORNING_LOCKED_NOTE } from "./morning-message";

export const botCopy = {
  start:
    "Chào bạn, mình là Trợ lý 3 việc.\n\n" +
    "Mỗi sáng mình sẽ nhắn bạn 3 việc quan trọng nhất trong ngày, kèm giờ hợp lý để làm. " +
    "Mỗi tối mình gửi một tin để bạn chốt ngày.\n\n" +
    "Để bắt đầu, hãy thiết lập trên web rồi gửi mã liên kết cho mình.\n\n" +
    "Nếu bạn nhập API key trên web, bạn có thể nhắn cho mình bằng lời. Khi đó tin nhắn và dữ liệu " +
    "của bạn được gửi tới nhà cung cấp AI bạn chọn, dùng key của bạn. Tin chat được giữ 7 ngày, gõ /quen để xóa ngay.",
  ping:
    "Mình chưa hiểu lệnh này. Bạn có thể nhắn bằng lời (ví dụ: dời giờ học thứ 3 sang 21h), " +
    "hoặc dùng /homnay, /muctieu, /lich, /web.",
  chatId: (id: string) => `Mã chat của bạn: ${id}`,
  linked:
    "Đã kết nối Telegram với tài khoản của bạn. Mỗi sáng mình sẽ nhắn 3 việc theo giờ bạn đặt trên web.",
  linkInvalid:
    "Mã liên kết không đúng hoặc đã hết hạn. Hãy tạo mã mới ở bước 4 trên web rồi bấm lại nút mở bot.",
} as const;

/** Short answers shown when a button is pressed (Telegram shows them as a toast). */
export const callbackCopy = {
  done: (slot: number) => `Đã tick việc ${slot}.`,
  undone: (slot: number) => `Đã bỏ tick việc ${slot}.`,
  eveningDone: (slot: number) => `Đã ghi: xong việc ${slot}.`,
  postponed: (slot: number) => `Đã hoãn việc ${slot}. Mai mình ưu tiên việc này hơn.`,
  dropped: (slot: number) => `Đã bỏ việc ${slot} khỏi lộ trình. Bạn khôi phục được trên web.`,
  cleared: (slot: number) => `Đã bỏ chọn ở việc ${slot}.`,
  habitDone: "Đã tick thói quen.",
  habitUndone: "Đã bỏ tick thói quen.",
  invalid: "Nút này không còn dùng được.",
  notFound: "Mình không tìm thấy kế hoạch của ngày này.",
  stale: "Tin này đã cũ. Hãy dùng tin mới nhất nhé.",
  locked: MORNING_LOCKED_NOTE,
  eveningLocked: `${EVENING_LOCKED_NOTE} Dữ liệu của ngày này đã được ghi lại.`,
  error: "Có lỗi khi cập nhật. Bạn thử bấm lại sau ít giây nhé.",
} as const;
