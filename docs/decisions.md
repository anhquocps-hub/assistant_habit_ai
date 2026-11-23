# Nhật ký quyết định

> Mỗi quyết định gồm: bối cảnh, lựa chọn, lý do, ngày. Quyết định mới thêm lên trên cùng.
> Quyết định bị thay thế vẫn giữ lại, có ghi **"Đã thay"** và trỏ tới quyết định mới.
> Cập nhật lần cuối: 2026-11-23 (sau đợt sửa UI 1).

## Tóm tắt các quyết định đang có hiệu lực

| Chủ đề | Đang áp dụng | Chi tiết |
|---|---|---|
| Hạ tầng | Supabase (Postgres, Auth, `pg_cron` + `pg_net`) và Vercel, hàm chạy ở **Tokyo (`hnd1`)** | 22/11 #1 · 23/11 Vùng chạy |
| Đăng nhập | Chỉ **magic link** qua email. Người dùng cũ được nối theo email | 22/11 #3 · 23/11 Giai đoạn 2 |
| API key người dùng | **Claude, OpenAI, hoặc cổng tương thích OpenAI** (người dùng chọn). Mã hóa AES-256-GCM, mỗi người 1 key | 23/11 Giai đoạn 2 (thay 22/11 #2) |
| Sản phẩm | Lõi là **chatbot nhắc việc**. AI tạo lộ trình là tùy chọn | 23/11 Cổng giai đoạn 0 |
| Xếp việc | 3 việc mỗi ngày, xếp **đủ thời lượng**, chia phiên, nghỉ 10 phút, lấp tối đa 65% thời gian rảnh, đệm 10 phút | 23/11 Phiên làm việc · 23/11 Giá trị mặc định |
| Lịch bận | Lặp **mỗi tuần, 2 tuần hoặc 3 tuần một lần** | 23/11 Sửa UI 1 |
| Tin sáng | Gửi trong khung 30 phút sau giờ hẹn. Tick và bỏ tick tự do | 23/11 Giá trị mặc định · 23/11 Tick tự do |
| Trạng thái việc | `pending`, `done`, `postponed`, `dropped`, `unknown`. Chưa có "một phần" | 22/11 #6 |
| Telegram | Một tài khoản Telegram nối với **một** tài khoản web tại một thời điểm, nối bằng mã 6 ký tự | 23/11 Giai đoạn 2 |
| Bảo mật DB | RLS bật trên mọi bảng, chưa có policy. Trình duyệt không đọc DB trực tiếp | 23/11 RLS |
| Giao diện | Icon Lucide, ô giờ 24h tự làm, popup và toast tự làm. Thẻ mục tiêu bo 8px | 23/11 Sửa UI 1 |
| Git | Dự án cá nhân, đẩy thẳng lên `main` | 23/11 Git |
| Tin tối | Gửi theo giờ trong hồ sơ, mỗi việc có Xong, Hoãn, Bỏ. **Bỏ = bỏ hẳn khỏi lộ trình** (khôi phục được trên web). Thói quen sau giờ tin tối hỏi ở tin sáng mai. Không có gì để hỏi thì không gửi. Ngày cũ chốt khi tin sáng hôm sau đi | 23/11 Giai đoạn 4 |
| Lộ trình bằng AI | Lên việc chi tiết 2 tuần, giờ rảnh chia 50/30/20 theo ưu tiên, không giới hạn số lần, tạo tiếp dựa trên việc đã có (`roadmap.v2`) | 23/11 Giai đoạn 3 |
| Môi trường | Chỉ có production. Staging (bot, DB, Vercel riêng) để giai đoạn 5 | 23/11 Staging |

## 2026-11-23 · Giai đoạn 4: tin tối và chốt ngày

**Lựa chọn:**
- **Nút "Bỏ" bỏ hẳn việc khỏi lộ trình** (`tasks.status = dropped`). Web có mục "Đã bỏ" với nút Khôi phục. Bỏ chọn trong tin tối thì việc trở lại như cũ.
- **Hoãn** tăng `postpone_count` khi vào trạng thái hoãn và giảm khi rời khỏi trạng thái đó, nên đổi ý nhiều lần không cộng dồn sai.
- Thói quen có giờ **sau giờ tin tối** được hỏi ở **tin sáng hôm sau**, trong hàng "Hôm qua:".
- Ngày không có việc và không có thói quen thì **không gửi tin tối**, nhưng tin sáng vẫn được tính là đã khóa.
- **Chốt ngày cũ không chạy lúc nửa đêm**, mà khi tin sáng hôm nay đã gửi, hoặc đã qua khung 30 phút của giờ tin sáng, hoặc ngày đó cũ hơn hôm qua. Lúc chốt: việc `pending` chuyển thành `unknown`, khóa tin tối.
- Web có **xem trước tin tối** trong khung Telegram.
- **Thứ tự mỗi phút: tin sáng → chốt ngày cũ → tin tối** (đổi khi làm, kế hoạch ghi chốt trước). Ngày cũ được chốt ngay trong phút tin sáng hôm sau đi.

**Lý do:** đúng mục 8 file 01 (tin tối giữ nút đến khi tin sáng hôm sau gửi đi). Ba nút có nghĩa rõ ràng.

## 2026-11-23 · Giai đoạn 3: dán danh sách và tạo lộ trình bằng AI

**Lựa chọn:**
- Làm **dán danh sách** trước, AI sau. Dòng không có số phút thì dùng độ dài phiên, sửa được trong khung dán.
- Giờ rảnh mỗi tuần gửi cho AI được **tính từ lịch thật**, rồi chia cho các mục tiêu theo ưu tiên **50/30/20**. Có 2 mục tiêu thì giữ tỉ lệ 5:3, có 1 mục tiêu thì 100%.
- **Không giới hạn số lần tạo**, vì key và tiền là của người dùng. Chỉ khóa nút khi đang tạo.
- AI lên việc chi tiết cho **2 tuần**. Hết việc thì người dùng bấm tạo tiếp.
- **Tạo tiếp**: prompt `roadmap.v2` nhận thêm tối đa 20 việc gần nhất để tạo phần tiếp theo, không làm lại từ đầu.
- Kết quả AI luôn là **bản đề xuất**: chưa lưu gì cho đến khi người dùng chọn Thêm hoặc Thay thế. Việc nhận từ AI có `is_estimate = true`.

**Lý do:** lõi sản phẩm là nhắc việc. AI là đường tắt tùy chọn, người dùng luôn kiểm soát danh sách.

**Bổ sung sau khi đánh giá (cùng ngày):**
- Kiểm tra khả thi chỉ báo "không đủ thời gian" khi vượt **10%**.
- Web chỉ thử gọi AI **2 lần** (cộng 1 lần dự phòng `json_object` với cổng riêng).
- `/setup` cho phép tối đa **300 giây** mỗi request, vì có lần cổng mất khoảng 230 giây.
- Tên việc từ AI được dài tới **300** ký tự.

**Để sau (chủ dự án thấy AI chờ hơi lâu, 23/11):** chấp nhận thời gian chờ hiện tại vì kết quả tốt. Khi cần cải thiện, theo thứ tự đề xuất:
1. Hiện việc dần dần trong lúc model trả về (streaming).
2. Cho chọn model nhanh hơn ngay trong khung AI.
3. Chạy nền và báo qua Telegram khi xong.

## 2026-11-23 · Đợt sửa UI 1

**Bối cảnh:** chủ dự án thử trang thiết lập và ghi 16 góp ý trong `fix_ui.md`. Kế hoạch và nhật ký ở `fix-ui-plan.md`.

**Lựa chọn:**
- Icon dùng **Lucide** trong nút tròn, thay cho ký tự ↑ ↓ ⤒ × (Windows vẽ chúng thành emoji).
- Ô giờ là **`TimeInput` 24h tự làm**, thay cho `<input type="time">` (theo ngôn ngữ máy nên hiện AM/PM).
- Xác nhận bằng **popup tự làm**, phản hồi bằng **toast**. Không dùng `window.confirm` hay `alert`.
- **Thẻ mục tiêu bo 8px**. Các thẻ khác giữ như file 02.
- Nút Đăng xuất nền **cam đậm `--accent-text`**, chữ trắng. Cam tươi với chữ trắng chỉ đạt tương phản 2,9:1.
- Lịch bận lặp **mỗi tuần, 2 tuần hoặc 3 tuần một lần**, kèm tuần bắt đầu (`blocks.repeat_weeks`, `blocks.anchor_date`, migration `0004`). Bộ xếp việc bỏ qua khối ngoài tuần của nó.
- **Mỗi lần bấm nút điều hướng chỉ gửi 1 Server Action**, có cờ chặn bấm trùng.

**Lý do:** giao diện hiện sai trên Windows, thiếu phản hồi cho người dùng, và lịch học thật có môn học cách tuần.

## 2026-11-23 · Giai đoạn 2: web thiết lập

**Lựa chọn:**
- **API key hỗ trợ cả 3 kiểu**: Claude, OpenAI chính hãng, cổng tương thích OpenAI (tự nhập địa chỉ). **Thay quyết định 22/11 #2.**
  - Cổng riêng phải là `https` công khai. Chặn địa chỉ nội bộ, kể cả tên miền trỏ vào địa chỉ nội bộ (chống SSRF). Có cảnh báo rằng cổng nhìn thấy key.
  - Key được gọi thử (liệt kê model) trước khi lưu.
  - **Mỗi người dùng chỉ lưu 1 key**, lưu key mới thì thay key cũ.
- **Nối tài khoản theo email:** người dùng tạo bằng `seed-me.ts` khi đăng nhập lần đầu được gắn `auth_user_id`, giữ nguyên `users.id` và dữ liệu. Người dùng mới có `users.id` bằng id của Supabase Auth.
- **Liên kết Telegram bằng mã 6 ký tự**, hết hạn sau 15 phút, chỉ dùng một lần, qua link `t.me/<bot>?start=MÃ`.
  - **Một tài khoản Telegram chỉ nối với một tài khoản web**: nối tài khoản mới thì tài khoản cũ bị ngắt.
  - Muốn thử 2 tài khoản web cùng lúc thì cần 2 tài khoản Telegram.
- **"Xóa toàn bộ dữ liệu"** xóa dữ liệu ứng dụng (dây chuyền từ `users`), nhưng **giữ tài khoản Supabase Auth**. Muốn xóa cả tài khoản Auth thì cần service role key, để sau.
- Có **`/api/health`** báo biến môi trường nào đã có (chỉ có hoặc không).

## 2026-11-23 · Không tạo bot thứ hai, Staging để sau

**Bối cảnh:** chủ dự án hỏi có tạo được bot thứ hai để thử nhiều tài khoản không.

**Lựa chọn:** chưa tạo. Mỗi bản deploy gắn với một bot (`TELEGRAM_BOT_TOKEN`), nên bot thứ hai chỉ có ích khi có **môi trường Staging riêng** (Vercel, Supabase và bot riêng). Việc này để giai đoạn 5, khi đã có người dùng thật cần được bảo vệ khỏi thay đổi thử nghiệm.

## 2026-11-23 · Vùng chạy Vercel: Tokyo

**Bối cảnh:** bấm nút tick chờ vài giây. Vercel chạy ở `iad1` (Mỹ), Supabase ở `ap-northeast-1` (Tokyo). Mỗi truy vấn mất khoảng 170 ms, mỗi lần bấm cần khoảng 10 truy vấn.

**Lựa chọn:**
- `vercel.json` đặt `regions: ["hnd1"]`.
- Trả lời Telegram ngay sau khi cập nhật DB, rồi mới vẽ lại tin.

**Hệ quả:** gọi API có đọc DB còn khoảng 0,3 đến 0,5 giây. Nếu đổi vùng Supabase thì phải đổi vùng Vercel theo.

## 2026-11-23 · Giá trị mặc định của bộ xếp việc (giai đoạn 1)

**Bối cảnh:** 4 điểm cần xác nhận ở mục 8 `giaidoan1.md`. Chủ dự án chọn "thực thi theo kế hoạch".

**Lựa chọn**, đều là hằng số trong code, đổi được:

| Giá trị | Mặc định | File |
|---|---|---|
| Trọng số chấm điểm | Ưu tiên 30/20/10 · tụt tiến độ tối đa 40 · mỗi lần hoãn 5 (tối đa 15) · hạn ≤ 7 ngày 15, ≤ 30 ngày 8 · việc thứ hai của cùng mục tiêu trừ 20 | `planner/scoring.ts` |
| Cửa sổ gửi tin sáng | 30 phút sau giờ hẹn, quá thì bỏ ngày đó | `bot/morning.ts` |
| Đệm quanh lịch bận, hạn mức | 10 phút, lấp tối đa 65% thời gian rảnh | `planner/free-slots.ts`, `planner/feasibility.ts` |
| Khung giờ tập trung | Một khung mỗi ngày | `profiles.focus_*` |

**Thêm:** nút trong tin sáng mang **trạng thái đích** (`done` hoặc `undo`), không phải "đảo", nên bấm lặp không đảo hai lần.

## 2026-11-23 · Git: đẩy thẳng lên main

**Lựa chọn:** dự án cá nhân nên commit và đẩy thẳng lên `main`, chạy lint, typecheck và test ở máy trước khi đẩy. Khi có người cùng làm thì chuyển sang nhánh và pull request (mục 4 file 03).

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

**Đã giải quyết:** câu hỏi provider cho người dùng được chốt ở quyết định "Giai đoạn 2: web thiết lập": hỗ trợ cả 3 kiểu, cổng riêng có chặn SSRF và cảnh báo.

## 2026-11-22 · Chốt tech stack và phạm vi MVP

**Bối cảnh:** các điểm cần xác nhận ở mục 10 của `04-techstack.md` và vài chỗ hở giữa các tài liệu.

| # | Quyết định | Lý do |
|---|---|---|
| 1 | Dùng **Supabase** (Postgres, Auth, `pg_cron` + `pg_net`) và **Vercel** | Ít dịch vụ phải vận hành, triển khai dễ |
| 2 | ~~MVP chỉ hỗ trợ Claude (Anthropic)~~. **Đã thay** bởi quyết định "Giai đoạn 2" (23/11): hỗ trợ Claude, OpenAI và cổng tương thích OpenAI | Giảm phạm vi (lý do ban đầu) |
| 3 | Đăng nhập chỉ bằng **email, magic link**. Google để sau | Đủ cho nhóm thử nhỏ |
| 4 | Khóa mã hóa API key để ở **biến môi trường** `KEY_ENCRYPTION_SECRET`, có cột `key_version` | Đơn giản cho MVP, vẫn đổi khóa được về sau |
| 5 | **Không dùng hàng đợi** ở MVP | Nhóm thử dưới 50 người, mỗi phút một lần `tick` là đủ |
| 6 | **Không có trạng thái "một phần"** trong MVP. Việc chỉ có xong hoặc chưa xong (`done`, `postponed`, `dropped`, `unknown`). Sau MVP sẽ có AI hỏi người dùng đã xong phần nào | Giữ thao tác báo cáo một chạm |
| 7 | **Bỏ trạng thái `skipped`** của thói quen. Chỉ còn `done` và `unknown` | Không thêm nút, ít ma sát |
| 8 | Danh sách việc **nhập tay** chuyển lên giai đoạn 2 | Để người dùng thiết lập xong ở giai đoạn 2 là có việc cho tin sáng |
| 9 | Việc bị cắt theo **hộp thời gian**: bấm "Xong" nghĩa là xong phần đã xếp hôm đó. Code trừ số phút đã xếp khỏi `tasks.remaining_minutes`. Việc chỉ chuyển sang `done` khi `remaining_minutes = 0` | Giữ báo cáo xong hoặc chưa xong mà vẫn theo dõi được việc dài |
