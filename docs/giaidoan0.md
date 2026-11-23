# Log giai đoạn 0: Nền móng và kiểm chứng AI

> Ngày làm: 2026-11-22 đến 2026-11-23. Kế hoạch gốc: mục 3 của [05-lo-trinh.md](05-lo-trinh.md).

## 1. Tóm tắt

Toàn bộ phần code của giai đoạn 0 đã xong và đã kiểm tra ở máy:

| Kiểm tra | Kết quả |
|---|---|
| `npm run lint` | Qua, 0 lỗi |
| `npm run typecheck` | Qua |
| `npm test` | 24/24 kiểm thử qua (3 file) |
| `npm run format:check` | Qua |
| `npm run build` | Qua |
| `npm run eval:roadmap -- --dry-run` | In đúng prompt, không gọi API |

**Cập nhật 2026-11-23: giai đoạn 0 HOÀN THÀNH.**
- Supabase, bot Telegram và eval đều đã làm xong, đã qua cổng quyết định (mục 2b).
- Code nằm ở https://github.com/anhquocps-hub/assistant_habit_ai, commit đầu `06ab0cf`, đẩy thẳng lên `main`.
- CI trên GitHub chạy qua cả 4 bước: lint, typecheck, format, test.
- Thêm `.gitattributes` để giữ kiểu xuống dòng LF. CI nâng lên `actions/checkout@v5` và `setup-node@v5`, vì bản v4 dùng Node 20 đã cũ.

## 2. Đã làm

### Tài liệu
- Tạo repo git (nhánh `main`), chuyển 5 file tài liệu vào `docs/`.
- Sửa chỗ hở giữa các tài liệu và ghi 9 quyết định vào [decisions.md](decisions.md): Supabase và Vercel, chỉ dùng Claude ở MVP, magic link, khóa mã hóa ở biến môi trường, không dùng hàng đợi, bỏ `partial` và `skipped`, chuyển danh sách việc nhập tay lên giai đoạn 2, thêm `remaining_minutes` cho việc cắt theo hộp thời gian.

### Nền móng dự án
- Next.js 16.4 (App Router, thư mục `src/`), React 19.3, Tailwind 4.3, TypeScript strict. Bật thêm `noUncheckedIndexedAccess`.
- ESLint có `eslint-config-prettier`, và một luật chặn `src/planner/` import từ `ai`, `bot`, `app`, `db`, `channels` (quy ước ở mục 2 file 03).
- Prettier, Vitest (`vitest.config.mts`).
- CI GitHub Actions ([.github/workflows/ci.yml](../.github/workflows/ci.yml)): lint, typecheck, format, test trên Node 24.
- `.env.example` liệt kê tên biến, không có giá trị. `.gitignore` chặn `.env*` và thư mục kết quả eval.

### Thời gian (`src/lib/time.ts`)
Đây là việc làm thêm ngoài kế hoạch, vì giai đoạn 1 cần ngay. Module gồm: chuyển `HH:mm` sang số phút, làm tròn theo bước, ngày và giờ theo múi giờ của người dùng, quy ước thứ 0 là Thứ hai, cộng ngày, đếm số ngày, mã ngày gọn cho `callback_data`. Có 11 kiểm thử, gồm cả ranh giới nửa đêm và giờ mùa hè (DST).

### Cơ sở dữ liệu
- Schema Drizzle cho 11 bảng ở [src/db/schema.ts](../src/db/schema.ts), theo mục 5 file 04, kèm các quyết định mới:
  - `tasks.remaining_minutes`, `llm_keys.key_version`.
  - Trạng thái `plan_items` không có `partial`, `habit_logs` chỉ có `done` và `unknown`.
  - Chỉ mục duy nhất `daily_plans(user_id, day)` để không gửi trùng tin sáng.
  - Ràng buộc kiểm tra cho số phút, thứ trong tuần, độ dài phiên (25, 50, 90).
  - Mỗi mức ưu tiên chỉ có một mục tiêu `active`.
- Migration đầu tiên: [drizzle/0000_init.sql](../drizzle/0000_init.sql). **Chưa áp lên DB nào.**
- `src/db/client.ts` chỉ tạo kết nối khi cần, nên kiểm thử chạy được mà không cần DB.

### Bot Telegram
- [src/bot/bot.ts](../src/bot/bot.ts) dùng grammY, trả lời `/start` và tin nhắn chữ. Log lỗi chỉ ghi mã, không ghi nội dung tin.
- Webhook [src/app/api/telegram/webhook/route.ts](../src/app/api/telegram/webhook/route.ts) kiểm tra `secret_token` ở mỗi request.
- `npm run bot:dev` chạy bot bằng long polling ở máy, không cần ngrok. `scripts/set-webhook.ts` chuyển sang chế độ webhook khi có URL công khai.
- Chuỗi hiển thị nằm trong `src/copy/bot.ts`.

### Lộ trình bằng AI
- Prompt phiên bản 1 ở [prompts/roadmap.v1.ts](../prompts/roadmap.v1.ts), viết bằng tiếng Việt. Prompt yêu cầu:
  - Mỗi việc làm được trong một buổi (15 đến 120 phút), bắt đầu bằng động từ và nói rõ kết quả.
  - Không vượt số phút mỗi tuần.
  - Phác thảo các giai đoạn sau kèm tổng số phút.
  - Ghi rõ giả định.
  - Không đặt giờ trong ngày, vì việc xếp giờ do code làm.
- Schema ở [src/ai/roadmap-schema.ts](../src/ai/roadmap-schema.ts) có hai lớp. Lớp thứ nhất gửi cho API dưới dạng đầu ra có cấu trúc. Lớp thứ hai dùng Zod để kiểm tra lại ở biên hệ thống.
- Provider Claude ở [src/ai/providers/anthropic.ts](../src/ai/providers/anthropic.ts) theo giao diện chung `LlmProvider`:
  - Model mặc định `claude-opus-5-5`, effort `medium`.
  - Bật tính năng tự chuyển sang model dự phòng khi model chính từ chối.
  - Lỗi được quy về 9 loại, mỗi loại có câu thông báo tiếng Việt trong `src/copy/ai-errors.ts`.
- [src/ai/roadmap.ts](../src/ai/roadmap.ts) gọi model, gọi lại tối đa 2 lần nếu kết quả sai định dạng, không gọi lại khi key sai. Hàm trả về lộ trình đề xuất, danh sách cảnh báo và kết quả kiểm tra khả thi.
- Kiểm tra khả thi bằng code ở [src/planner/feasibility.ts](../src/planner/feasibility.ts):
  - So tổng số phút cần với số phút có đến hạn chót, chỉ tính 65% thời gian rảnh.
  - Kết quả là một trong bốn mức: `ok`, `tight`, `insufficient`, `deadline_passed`.
- Kiểm tra chất lượng tự động ở [src/ai/roadmap-checks.ts](../src/ai/roadmap-checks.ts): việc quá ngắn hoặc quá dài, trùng tên, sai thứ tự tuần, vượt ngân sách tuần, thiếu dấu tiếng Việt, tên việc quá chung chung.

### Provider OpenAI (thêm ngày 2026-11-23)
- [src/ai/providers/openai.ts](../src/ai/providers/openai.ts) theo cùng giao diện `LlmProvider`, gọi qua Chat Completions:
  - Nhận địa chỉ riêng `OPENAI_BASE_URL` cho cổng bên thứ ba, và tên model `OPENAI_MODEL`.
  - Hai chế độ JSON: `json_schema` (mặc định) và `json_object`, dùng khi cổng không hỗ trợ structured outputs.
- Lỗi được quy về cùng các loại như provider Claude. Hai trường hợp riêng: 429 `insufficient_quota` và 402 đều tính là hết tiền.
- Có 9 test dùng `fetch` giả, không cần mạng: kiểm tra đúng địa chỉ riêng, cả hai chế độ JSON, đầu ra bị cắt, quy đổi lỗi theo mã HTTP.
- `src/ai/providers/from-env.ts` chọn provider theo `EVAL_PROVIDER` (mặc định `openai`). Chỉ dùng cho script; sản phẩm dùng key của từng người dùng.

### Script đánh giá
- `npm run eval:roadmap` chạy prompt trên [bộ mục tiêu mẫu](../tests/fixtures/goals/goals.json) và ghi kết quả vào `eval-results/<thời điểm>/`:
  - Mỗi mục tiêu một file JSON.
  - Một file `summary.md` gồm bảng chấm (cột tự động cộng 4 cột C, P, T, D để bạn chấm tay), danh sách việc chi tiết và chi phí ước tính.
- Các tùy chọn: `--dry-run` (không gọi API), `--only <id,...>`, `--effort low|medium|high`.

## 2b. Lần chạy eval đầu tiên (2026-11-23)

**Cấu hình:** `roadmap.v1` · cổng `modelapi.vn` (OpenAI-compatible, `/v1`) · model `gpt-6.2-sol` · `json_schema` · 10 mục tiêu **mẫu** (chưa thay bằng mục tiêu thật). Kết quả ở `eval-results/2026-11-23T01-09-55-337Z/summary.md` (thư mục này không commit).

**Sự cố khi chạy và cách sửa:**
- `OPENAI_BASE_URL` để `/api/v1` thì cổng trả 404, đúng ra phải là `/v1`. Model `chatgpt-3.5-turbo` không có trên cổng, nên đổi sang `gpt-6.2-sol`. Kiểm tra bằng `GET /v1/models`, yêu cầu này không tốn token.
- Lỗi lúc đầu chỉ hiện `unknown`. Đã thêm `detail` (mã HTTP và thông báo từ cổng, đã che key) vào kết quả lỗi.
- **Lỗi trong thiết kế:** model nhận 100% thời gian rảnh, trong khi phần kiểm tra khả thi chỉ tính 65%. Nay `generateRoadmap` đưa cho model đúng con số đã trừ (`usableWeeklyMinutes`), và phần kiểm tra cũng dùng con số này.

**Số liệu:**
- 10/10 trả đúng định dạng ngay lần gọi đầu, 0 cảnh báo tự động.
- Mỗi lần gọi mất 22 đến 53 giây, trung bình khoảng 34 giây.
- Mỗi mục tiêu dùng khoảng 620 token vào và 1.000 đến 2.500 token ra.

**Nhận xét sơ bộ của Claude (người chấm vẫn phải tự chấm):**
- Điểm tốt:
  - Việc cụ thể, có kết quả cuối buổi, bám trình độ hiện tại (ví dụ IELTS ưu tiên Writing).
  - Có giả định rõ, và chú ý an toàn (đầu gối, sức khỏe).
  - Không vượt số phút mỗi tuần.
- Điểm yếu:
  - Số phút đôi khi bị ép cho vừa ngân sách (117, 102, 31 phút) thay vì ước tính thật.
  - Đồ án còn chung chung vì không biết đề tài. Model có ghi rõ giả định này.
- **Kết quả "insufficient" (7/10) chưa đáng tin.** Model lấy ngân sách nhân số tuần làm số phút cho các giai đoạn sau, nên phép kiểm tra gần như tự so với chính nó. Phần lớn chỉ lệch 1 đến 10% vì làm tròn tuần. Hai trường hợp thật sự thiếu: thuyết trình (cần 1.054 / có 665 phút) và đồ án (kế hoạch 10 tuần, nhưng chỉ còn 8,5 tuần).

**Đề xuất cho `roadmap.v2`, nếu cần:**
- Yêu cầu ước tính số phút **cần** cho các giai đoạn sau, không phải số phút được cấp. Cho phép vượt, và nói rõ khi vượt.
- Không bắt số phút của việc phải khớp đúng ngân sách tuần.
- Phần kiểm tra khả thi chừa sai số khoảng 10% trước khi báo `insufficient`.

**Kết luận cổng quyết định (2026-11-23):** chủ dự án đã đọc cả 10 lộ trình và thấy khá ổn, **qua cổng**. Đồng thời chốt hướng sản phẩm: lõi là chatbot quản lý và nhắc việc. Lộ trình có thể nhập tay, dán từ nơi khác, hoặc nhờ AI tạo, và luôn sửa được hoàn toàn. Vì vậy các đề xuất cho `roadmap.v2` ở trên không còn gấp. Xem `decisions.md`.

## 3. Quyết định nhỏ trong lúc làm

| Quyết định | Lý do |
|---|---|
| Prompt viết thành file `.ts` trong `prompts/`, không dùng `.md` | Next.js đóng gói được, không phải đọc file lúc chạy. Vẫn có số phiên bản, và phiên bản được lưu cùng kết quả |
| Model mặc định `claude-opus-5-5`, effort `medium` | Model mạnh nhất hiện tại trong dòng Opus. `medium` giúp giữ thời gian trả lời trong giới hạn serverless. So sánh với `high` bằng `--effort high` khi chạy eval |
| Bật tính năng tự chuyển sang model dự phòng khi bị từ chối | Ít khi xảy ra, nhưng nếu không bật thì người dùng sẽ gặp lỗi. Tắt được trong `anthropic.ts` |
| Thử bot ở máy bằng long polling thay vì webhook qua ngrok | Không cần cài tunnel. Code webhook vẫn có sẵn để dùng khi deploy |
| Trạng thái của `tasks` chỉ có `pending`, `done`, `dropped` | "Hoãn" là trạng thái của một ngày (`plan_items`), không phải của cả việc. Số lần hoãn đếm bằng `postpone_count` |
| `@types/node` lên bản 24 | Vitest 5 không nhận `@types/node` 20 |

## 4. Việc bạn cần làm để đóng giai đoạn 0

1. **Supabase:** tạo dự án, chép chuỗi kết nối vào `DATABASE_URL` trong `.env.local`, rồi chạy `npm run db:migrate`. Giai đoạn 1 sẽ bật thêm `pg_cron` và `pg_net`.
2. **Bot Telegram:**
   - Nhắn `/newbot` cho @BotFather, chép token vào `TELEGRAM_BOT_TOKEN`.
   - Chạy `npm run bot:dev`, rồi nhắn `/start` cho bot. Bot trả lời là đạt.
   - Tạo luôn `TELEGRAM_WEBHOOK_SECRET`, là một chuỗi ngẫu nhiên.
3. **Mục tiêu thật:** sửa [tests/fixtures/goals/goals.json](../tests/fixtures/goals/goals.json). 10 mục tiêu hiện có là **dữ liệu mẫu** do Claude soạn. Hãy thay bằng mục tiêu thật của bạn hoặc của bạn bè, đặc biệt phần trình độ hiện tại và số phút mỗi tuần.
4. **Chạy eval và chấm:**
   - Điền vào `.env` các biến `OPENAI_API_KEY`, `OPENAI_BASE_URL` (địa chỉ cổng, thường kết thúc bằng `/v1`) và `OPENAI_MODEL` (tên model theo cách cổng đặt).
   - Thử trước một mục tiêu: `npm run eval:roadmap -- --only ielts-7`. Nếu lỗi định dạng, đặt `OPENAI_JSON_MODE=json_object` rồi chạy lại.
   - Chạy đủ 10 mục tiêu: `npm run eval:roadmap`. Số token in ra ở cuối. Muốn thấy chi phí thì điền thêm `EVAL_PRICE_INPUT_PER_MTOK` và `EVAL_PRICE_OUTPUT_PER_MTOK` theo bảng giá của cổng.
   - Mở `summary.md` và chấm 4 cột C, P, T, D.
   - Nếu có ít nhất 5 trên 10 lộ trình dùng được thì sang giai đoạn 1. Nếu không, chỉnh prompt thành `roadmap.v2.ts` rồi chạy lại.
5. **Commit đầu tiên và đẩy lên GitHub** để CI chạy. Chưa commit gì, vì quy ước chỉ commit khi bạn đồng ý.

## 5. Ghi chú cho giai đoạn sau

- **Một số mạng chặn Telegram** (gặp ở mạng trường; mạng Viettel thì vào được). Ở máy, `npm run bot:dev` báo `Network request for 'deleteWebhook' failed!`. Đã kiểm tra: DNS và kết nối tới cổng 443 vẫn được, nhưng yêu cầu HTTPS tới `api.telegram.org` bị treo, trong khi Google vẫn bình thường. Đó là dấu hiệu bị lọc theo tên miền.
  - Cách xử lý ở máy: đổi sang mạng khác (ví dụ Viettel) hoặc bật VPN, ví dụ Cloudflare WARP.
  - Trên Vercel (máy chủ ở nước ngoài) không bị ảnh hưởng.
  - Nếu cần chạy ở máy mà không bật VPN: thêm biến `TELEGRAM_API_ROOT` trỏ tới một proxy do chính mình dựng, và truyền vào `apiRoot` của grammY. Proxy đó nhìn thấy token bot.
  - Về lâu dài, kênh chính sẽ là Zalo (đã có trong kế hoạch sau MVP). Lớp `channels/` được tách riêng để thay kênh mà không đụng logic lõi.

- `npm audit` báo 4 lỗ hổng mức trung bình, nằm ở dependency của công cụ dev (drizzle-kit, esbuild). Chưa ảnh hưởng tới code chạy thật; xem lại khi nâng cấp.
- Gói Hobby của Vercel giới hạn thời gian chạy hàm. Đo thời gian mỗi lần tạo lộ trình trong cột "Thời gian" của bảng chấm. Nếu quá khoảng 60 giây, giai đoạn 3 cần chuyển sang chạy nền hoặc streaming.
- Trang chủ `src/app/page.tsx` vẫn là trang mẫu của Next.js. Sẽ thay ở giai đoạn 2.
