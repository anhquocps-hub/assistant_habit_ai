# Nhật ký quyết định

> Mỗi quyết định gồm: bối cảnh, lựa chọn, lý do, ngày. Quyết định mới thêm lên trên cùng.

## 2026-11-23 · Tick và bỏ tick tự do trong tin sáng

**Bối cảnh:** sau lần thử đầu, đã cân nhắc chốt tick sau 5 phút (chỉ cho bỏ tick khi lỡ bấm nhầm).

**Lựa chọn:** giữ đơn giản, tick và bỏ tick tự do cho đến khi tin bị khóa (tin tối gửi đi, giai đoạn 4). Sau này có thể cải thiện thêm.

**Lý do:** dễ dùng, ít quy tắc. Dữ liệu chưa cho thấy người dùng lạm dụng việc bỏ tick.

## 2026-11-23 · Phiên làm việc là nhịp, không phải giới hạn độ dài việc

**Bối cảnh:** bản đầu của bộ xếp giờ cắt mỗi việc tối đa bằng một phiên (50 phút). Việc 90 phút bị chia sang nhiều ngày, nên mỗi ngày chỉ khoảng 150 phút làm việc. Chủ dự án thấy quá thưa.

**Lựa chọn:**
- Mỗi việc được xếp **đủ số phút đã đặt** (`remaining_minutes`) trong ngày.
- **Độ dài phiên** (25, 50, 90) dùng để chia nhịp: việc 90 phút với phiên 50 thành **50 + 40**, nghỉ **10 phút** ở giữa, nằm liền trong một khoảng trống.
- Việc chỉ bị cắt (hộp thời gian) khi không khoảng trống nào chứa đủ các phiên kèm giờ nghỉ, hoặc khi hết hạn mức 65% thời gian rảnh. Giờ nghỉ không tính vào hạn mức.
- `plan_items` thêm cột `sessions` (migration `0002`). Giờ kết thúc = giờ bắt đầu + số phút làm + (số phiên − 1) × 10.

**Lý do:** tránh lịch quá thưa (việc dài bị chia vụn qua nhiều ngày) và quá dày (làm liền không nghỉ).

**Thay thế:** quyết định #9 (hộp thời gian) vẫn đúng, chỉ áp dụng khi không đủ chỗ.

## 2026-11-23 · Qua cổng giai đoạn 0; AI tạo lộ trình là công cụ phụ

**Bối cảnh:** chủ dự án đọc 10 lộ trình do `roadmap.v1` tạo (model `gpt-6.2-sol`) và thấy khá ổn, đủ cho MVP.

**Lựa chọn:**
- **Qua cổng quyết định giai đoạn 0.** Đánh giá theo cảm nhận chung, chưa chấm từng cột C, P, T, D.
- **Lõi sản phẩm là chatbot quản lý và nhắc việc**: chọn 3 việc mỗi ngày, xếp giờ, tin sáng và tin tối, tick và chốt ngày. Sản phẩm không phải công cụ lập kế hoạch.
- **Lộ trình là dữ liệu của người dùng.** Người dùng có thể nhập tay, dán danh sách từ nơi khác, hoặc nhờ AI tạo. Mọi lộ trình đều sửa được hoàn toàn. AI tạo lộ trình là **tùy chọn**, không bắt buộc để dùng sản phẩm.

**Hệ quả:**
- Giai đoạn 1 và 2 (bộ xếp việc, bot, web thiết lập, danh sách việc nhập tay) là trọng tâm.
- Giai đoạn 3 nhẹ đi: AI chỉ là một nút "Tạo bằng AI". Thêm **dán danh sách việc** (mỗi dòng một việc) vì người dùng thường đã có kế hoạch ở nơi khác. Nhập file Excel và Notion vẫn để sau MVP.
- Prompt `roadmap.v2` và việc chỉnh phần kiểm tra khả thi **không còn gấp**. Ghi chú các điểm yếu nằm ở `giaidoan0.md` mục 2b.
- Chỉ số "số lần sửa lộ trình AI tạo" ở mục 14 file 01 giảm vai trò. Người dùng sửa nhiều là bình thường.

## 2026-11-23 · Bật RLS trên mọi bảng, chưa có policy

**Bối cảnh:** Supabase tự mở các bảng trong schema `public` qua Data API. Khi RLS tắt, ai có `SUPABASE_ANON_KEY` (key này công khai trên trình duyệt) cũng đọc và ghi được mọi bảng, kể cả `llm_keys`.

**Lựa chọn:** bật RLS trên cả 11 bảng bằng `.enableRLS()` trong `src/db/schema.ts` (migration `0001_enable_rls`). Chưa tạo policy nào, nên vai trò `anon` và `authenticated` bị chặn hoàn toàn. Server kết nối bằng `DATABASE_URL` với quyền `postgres`, nên không bị RLS chặn.

**Hệ quả:** trình duyệt không đọc DB trực tiếp mà mọi thứ đi qua API của Next.js. Nếu sau này cần đọc trực tiếp, thêm policy theo `auth.uid() = user_id` cho đúng bảng đó. Kiểm tra trạng thái bằng `npx tsx scripts/check-db.ts`.

## 2026-11-23 · Eval giai đoạn 0 dùng OpenAI qua cổng bên thứ ba

**Bối cảnh:** người làm dự án dùng API key OpenAI qua một cổng trung gian bên thứ ba, không dùng key Anthropic.

**Lựa chọn:**
- Thêm provider `openai` (`src/ai/providers/openai.ts`). Provider gọi Chat Completions, nhận địa chỉ riêng qua `OPENAI_BASE_URL` và tên model qua `OPENAI_MODEL`.
- Có hai chế độ JSON: `json_schema` (mặc định) và `json_object`, dùng khi cổng không hỗ trợ structured outputs.
- Script eval dùng OpenAI mặc định (`EVAL_PROVIDER=openai`). Provider Claude vẫn giữ nguyên.
- Script đọc `.env.local` trước, rồi đến `.env`.

**Lý do:** chạy được eval với key đang có.

**Còn mở:** provider đầu tiên cho **người dùng MVP** vẫn là Claude (quyết định #2 bên dưới), cho đến khi chốt lại. Nếu muốn cho người dùng tự nhập địa chỉ riêng, cần chặn địa chỉ nội bộ (SSRF) và cảnh báo rằng cổng bên thứ ba nhìn thấy key và nội dung prompt.

## 2026-11-22 · Chốt tech stack và phạm vi MVP

**Bối cảnh:** các điểm cần xác nhận ở mục 10 của `04-techstack.md` và vài chỗ hở giữa các tài liệu.

| # | Quyết định | Lý do |
|---|---|---|
| 1 | Dùng **Supabase** (Postgres, Auth, `pg_cron` + `pg_net`) và **Vercel** | Ít dịch vụ phải vận hành, triển khai dễ |
| 2 | MVP chỉ hỗ trợ **Claude (Anthropic)**. Vẫn viết sẵn giao diện chung `ai/providers` | Giảm phạm vi. GPT và Gemini thêm khi người thử cần |
| 3 | Đăng nhập chỉ bằng **email, magic link**. Google để sau | Đủ cho nhóm thử nhỏ |
| 4 | Khóa mã hóa API key để ở **biến môi trường** `KEY_ENCRYPTION_SECRET`, có cột `key_version` | Đơn giản cho MVP, vẫn đổi khóa được về sau |
| 5 | **Không dùng hàng đợi** ở MVP | Nhóm thử dưới 50 người, mỗi phút một lần `tick` là đủ |
| 6 | **Không có trạng thái "một phần"** trong MVP. Việc chỉ có xong hoặc chưa xong (`done`, `postponed`, `dropped`, `unknown`). Sau MVP sẽ có AI hỏi người dùng đã xong phần nào | Giữ thao tác báo cáo một chạm |
| 7 | **Bỏ trạng thái `skipped`** của thói quen. Chỉ còn `done` và `unknown` | Không thêm nút, ít ma sát |
| 8 | Danh sách việc **nhập tay** chuyển lên giai đoạn 2 | Để người dùng thiết lập xong ở giai đoạn 2 là có việc cho tin sáng |

| 9 | Việc bị cắt theo **hộp thời gian**: bấm "Xong" nghĩa là xong phần đã xếp hôm đó. Code trừ số phút đã xếp khỏi `tasks.remaining_minutes`. Việc chỉ chuyển sang `done` khi `remaining_minutes = 0` | Giữ báo cáo xong hoặc chưa xong mà vẫn theo dõi được việc dài |
