/** User-facing bot strings (Vietnamese). Voice: docs/02 §10 — bot says "mình", user is "bạn". */
export const botCopy = {
  start:
    "Chào bạn, mình là Trợ lý 3 việc.\n\n" +
    "Mỗi sáng mình sẽ nhắn bạn 3 việc quan trọng nhất trong ngày, kèm giờ hợp lý để làm. " +
    "Mỗi tối mình gửi một tin để bạn chốt ngày.\n\n" +
    "Để bắt đầu, hãy thiết lập trên web rồi gửi mã liên kết cho mình.",
  ping: "Mình vẫn đang chạy. Hiện mình chưa hiểu tin nhắn tự do, bạn dùng các nút trong tin sáng và tin tối nhé.",
  chatId: (id: string) => `Mã chat của bạn: ${id}`,
  linked:
    "Đã kết nối Telegram với tài khoản của bạn. Mỗi sáng mình sẽ nhắn 3 việc theo giờ bạn đặt trên web.",
  linkInvalid:
    "Mã liên kết không đúng hoặc đã hết hạn. Hãy tạo mã mới ở bước 4 trên web rồi bấm lại nút mở bot.",
} as const;

/** Short answers shown when a task button is pressed (Telegram shows them as a toast). */
export const taskCallbackCopy = {
  done: (slot: number) => `Đã tick việc ${slot}.`,
  undone: (slot: number) => `Đã bỏ tick việc ${slot}.`,
  invalid: "Nút này không còn dùng được.",
  notFound: "Mình không tìm thấy kế hoạch của ngày này.",
  stale: "Tin này đã cũ. Hãy dùng tin mới nhất nhé.",
  locked: "Tin sáng đã chốt. Hãy cập nhật ở tin tối.",
  error: "Có lỗi khi cập nhật. Bạn thử bấm lại sau ít giây nhé.",
} as const;
