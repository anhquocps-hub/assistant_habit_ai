import type { LlmErrorKind } from "@/ai/providers/types";

/** What the user sees when a model call fails (docs/02 §10: say what went wrong and how to fix it). */
export const aiErrorCopy: Record<LlmErrorKind, string> = {
  invalid_key:
    "API key không dùng được. Hãy kiểm tra lại key hoặc tạo key mới rồi dán vào phần cài đặt.",
  no_credit:
    "Tài khoản model của bạn đã hết hạn mức. Hãy nạp thêm ở trang của nhà cung cấp rồi thử lại.",
  rate_limited: "Nhà cung cấp model đang giới hạn số lần gọi. Đợi khoảng một phút rồi thử lại nhé.",
  overloaded: "Máy chủ của nhà cung cấp model đang quá tải. Thử lại sau ít phút nhé.",
  timeout: "Tạo lộ trình lâu hơn dự kiến nên đã dừng. Thử lại nhé, lần sau thường nhanh hơn.",
  refusal: "Model từ chối tạo lộ trình cho mục tiêu này. Thử viết lại mục tiêu rõ hơn.",
  truncated: "Lộ trình quá dài nên bị cắt giữa chừng. Thử thu hẹp mục tiêu hoặc rút ngắn hạn chót.",
  schema_invalid: "Model trả về kết quả sai định dạng nhiều lần. Thử lại sau ít phút nhé.",
  unknown: "Có lỗi khi gọi model. Thử lại sau ít phút nhé.",
};
