# Tech stack

> Đây là **đề xuất**, chọn theo tiêu chí: ít thành phần, một người làm được, miễn phí hoặc rẻ ở giai đoạn đầu, dễ thay thế. Mỗi lựa chọn có phương án thay thế. Các điểm cần bạn xác nhận nằm ở mục 10.

## 1. Nguyên tắc chọn

- **Một ngôn ngữ cho cả hệ thống:** TypeScript từ web đến bot đến logic xếp việc, để chia sẻ kiểu dữ liệu và không phải chuyển đổi ngữ cảnh.
- **Ít dịch vụ nhất có thể:** mỗi dịch vụ thêm là một thứ phải vận hành. Gộp cơ sở dữ liệu, đăng nhập và lịch chạy định kỳ vào một nhà cung cấp.
- **Logic lõi thuần và dễ kiểm thử:** bộ xếp việc (`planner`) không phụ thuộc vào web, bot hay AI.
- **Kênh nhắn tin là thành phần thay thế được:** Telegram bây giờ, Zalo sau.
- **Người dùng tự mang key model:** hệ thống không có chi phí model theo người dùng.

## 2. Tổng quan

| Lớp | Lựa chọn đề xuất | Phương án thay thế |
|---|---|---|
| Ngôn ngữ | TypeScript (strict) | |
| Web | Next.js (App Router) + React | Vite + React với backend Node riêng |
| Giao diện | CSS variables (token từ bản mô phỏng) + Tailwind CSS | CSS thuần hoặc CSS Modules |
| Cơ sở dữ liệu | PostgreSQL trên Supabase | Neon, hoặc Postgres tự quản lý |
| ORM và migration | Drizzle ORM | Prisma |
| Đăng nhập | Supabase Auth (email, magic link). Google để sau | Auth.js |
| Bot Telegram | grammY (chế độ webhook) | Telegraf |
| Lịch chạy định kỳ | Supabase `pg_cron` + `pg_net` gọi endpoint mỗi phút | Worker Node (Railway, Fly.io) với hàng đợi |
| Gọi model | MVP: SDK Anthropic (Claude). OpenAI, Google thêm sau, cùng một giao diện chung | Một cổng trung gian như OpenRouter |
| Kiểm tra dữ liệu | Zod | |
| Mã hóa key | `node:crypto`, AES-256-GCM | KMS của nhà cung cấp cloud khi mở rộng |
| Thời gian và múi giờ | date-fns + date-fns-tz | Luxon |
| Kiểm thử | Vitest (đơn vị), Playwright (giao diện, về sau) | |
| Lint và định dạng | ESLint + Prettier | |
| Theo dõi lỗi, log | Sentry + pino (log JSON) | |
| Hosting | Web và webhook trên Vercel, DB trên Supabase | Railway hoặc Fly.io cho toàn bộ |
| CI | GitHub Actions (lint, kiểm tra kiểu, kiểm thử) | |

## 3. Kiến trúc

```
 Người dùng
   │            │
   ▼            ▼
 Web (Next.js)  Telegram app
   │  │            │  (webhook, nút bấm)
   │  └────────────┼──────────┐
   ▼               ▼          ▼
 ┌──────────────────────────────────┐
 │  Máy chủ ứng dụng (Next.js API)  │
 │   ├─ bot/       xử lý callback    │
 │   ├─ planner/   logic thuần       │  ◄── chạy bằng code, có kiểm thử
 │   ├─ ai/        gọi model (key    │  ◄── dùng API key của người dùng
 │   │              của người dùng)  │
 │   └─ channels/  gửi tin Telegram  │
 └───────────────┬──────────────────┘
                 │
                 ▼
          PostgreSQL (Supabase)
                 ▲
                 │  mỗi phút
          pg_cron → /api/cron/tick  (tìm người dùng đến giờ gửi tin)
```

**Luồng tin sáng:** cron mỗi phút gọi `tick` → truy vấn người dùng có giờ nhận tin trùng phút hiện tại theo múi giờ của họ và hôm nay chưa gửi → `planner` chọn 3 việc và tính giờ → `channels/telegram` gửi tin kèm nút → lưu `message_id` và nội dung kế hoạch hôm nay.

**Luồng bấm nút:** Telegram gọi webhook → xác thực `secret_token` → kiểm tra chủ tài khoản và tin còn hiệu lực → cập nhật trạng thái trong DB → sửa tin tại chỗ → trả lời callback.

**Luồng tạo lộ trình:** người dùng bấm "Tạo lộ trình" trên web → máy chủ giải mã key của họ → gọi model → kiểm tra schema → code kiểm tra khả thi → trả về bản đề xuất để người dùng sửa.

## 4. Vì sao chọn các thành phần này

- **Next.js trên Vercel:** một repo chứa cả giao diện và API, có webhook sẵn, triển khai đơn giản. Hạn chế: hàm serverless có giới hạn thời gian, nên lệnh gọi AI dài cần đặt thời gian chờ hợp lý hoặc chạy nền.
- **Supabase:** gom Postgres, đăng nhập và `pg_cron` vào một nơi, có gói miễn phí để thử. Lịch chạy mỗi phút bằng `pg_cron` ổn định hơn cron của một số nền tảng (gói miễn phí của Vercel chỉ cho cron mỗi ngày).
- **Drizzle:** kiểu dữ liệu chặt, migration rõ ràng, nhẹ. Prisma cũng ổn nếu bạn đã quen.
- **grammY:** thư viện Telegram viết bằng TypeScript, hỗ trợ webhook, bàn phím nội tuyến và callback tốt.
- **SDK chính thức của từng nhà cung cấp, sau một giao diện chung:** người dùng chọn Claude, GPT hay Gemini, nên cần lớp chuyển đổi (`ai/providers`). Cổng trung gian như OpenRouter đơn giản hơn nhưng thêm một bên trung gian giữ key của người dùng, cần cân nhắc về quyền riêng tư.
- **Zod:** kiểm tra kết quả AI trả về và dữ liệu từ webhook ở biên hệ thống.
- **Không dùng hàng đợi (BullMQ, Redis) ở MVP:** một lần `tick` mỗi phút là đủ cho vài trăm người dùng. Thêm hàng đợi khi số lượng tin cần gửi mỗi phút bắt đầu lớn.

## 5. Mô hình dữ liệu (bản phác)

| Bảng | Nội dung chính |
|---|---|
| `users` | id, email, múi giờ, ngôn ngữ, trạng thái liên kết Telegram (`telegram_chat_id`) |
| `profiles` | giờ thức, giờ ngủ, giờ nhận tin sáng, giờ tin tối, giờ tập trung tốt nhất, độ dài một phiên |
| `llm_keys` | user_id, nhà cung cấp, key đã mã hóa (ciphertext, iv, tag), `key_version` (phiên bản khóa mã hóa, để đổi khóa về sau), 4 ký tự cuối, ngày tạo |
| `goals` | user_id, tên, hạn chót, tiến độ hiện tại, mức ưu tiên (1 đến 3), trạng thái (`active`, `waiting`, `paused`, `done`) |
| `tasks` | goal_id, tên, số phút ước tính, số phút còn lại (`remaining_minutes`, cho việc cắt theo hộp thời gian), cờ "ước tính", thứ tự, trạng thái, số lần hoãn |
| `blocks` | user_id, thứ (0 là Thứ hai), từ phút, đến phút, tên |
| `habits` | user_id, tên, giờ, các ngày trong tuần, cờ chuỗi, thứ tự, trạng thái (`active`, `waiting`, `settled`) |
| `habit_logs` | habit_id, ngày, trạng thái (`done`, `unknown`) |
| `daily_plans` | user_id, ngày, trạng thái (`sent`, `closed`), `morning_message_id`, `evening_message_id` |
| `plan_items` | daily_plan_id, task_id, giờ bắt đầu, số phút, trạng thái (`pending`, `done`, `postponed`, `dropped`, `unknown`; `partial` để sau MVP), lý do |
| `roadmap_generations` | goal_id, phiên bản prompt, nhà cung cấp, kết quả thô, kết quả đã qua kiểm tra, thời điểm |

Mọi bảng có `created_at`, `updated_at`. Dữ liệu của người dùng luôn có `user_id` và được bảo vệ bằng quy tắc truy cập mức hàng (RLS) của Postgres nếu truy cập trực tiếp từ web.

## 6. Mô-đun lõi

**`planner/` (hàm thuần, không gọi mạng, không gọi AI)**
- `computeFreeSlots(profile, blocks, habits, day)`: trả về các khoảng trống.
- `scoreCandidates(goals, tasks, today)`: chấm điểm theo 4 tiêu chí và trả 3 việc.
- `fitIntoSlots(candidates, slots, preferences)`: xếp giờ, xử lý việc dài hơn khoảng trống, trả cảnh báo khi thiếu chỗ.
- `validatePlan(plan, slots)`: kiểm tra chồng giờ, vượt giờ.

**`ai/`**
- `providers/`: giao diện chung `generate(prompt, schema)` cho từng nhà cung cấp.
- `roadmap`: tạo lộ trình 2 đến 3 tuần tới. `explain`: viết lý do và lời nhắn (tùy chọn).
- Mỗi hàm trả dữ liệu đã qua Zod. Lỗi nhà cung cấp được chuyển thành thông báo dễ hiểu.

**`channels/`**
- Giao diện chung `sendMessage`, `editMessage`, `removeKeyboard`. Triển khai đầu tiên: Telegram. Dự phòng cho Zalo sau.

**`copy/`**
- Hàm soạn tin sáng, tin tối, dùng chung cho bot thật và phần xem trước trên web.

## 7. Môi trường

| Môi trường | Mục đích |
|---|---|
| Local | Phát triển, bot chạy qua tunnel (ngrok hoặc tương tự) để nhận webhook |
| Staging | Thử nghiệm với bot Telegram riêng và DB riêng |
| Production | Người dùng thật |

Biến môi trường (chỉ liệt kê tên, giá trị không đưa vào repo):

```
DATABASE_URL
SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET
CRON_SECRET
KEY_ENCRYPTION_SECRET      # khóa mã hóa API key người dùng
SENTRY_DSN
APP_URL
```

## 8. Chi phí và giới hạn cần để ý

- **Model:** do người dùng tự trả, dự án không chịu. Nhưng cần hiển thị cho người dùng biết mỗi lần tạo lộ trình tốn khoảng bao nhiêu để họ yên tâm.
- **Hạ tầng:** Vercel, Supabase đều có gói miễn phí đủ cho giai đoạn thử. Cần kiểm tra giới hạn hiện hành của từng gói trước khi chốt.
- **Telegram:** miễn phí. Có giới hạn tốc độ gửi tin, đủ dùng ở quy mô nhỏ.
- **Thời gian chạy hàm serverless:** lệnh gọi AI có thể lâu, đặt thời gian chờ và hiển thị trạng thái "đang tạo" ở giao diện.

## 9. Mở rộng về sau

- **Zalo:** thêm triển khai Zalo trong `channels/`. Cần OA đã xác thực, và chấp nhận các hạn chế gửi tin chủ động (khung 48 giờ, tin mẫu có phí). Đối chiếu tài liệu chính thức trước khi làm.
- **Nhập Excel, Notion:** đọc file bằng thư viện SheetJS (bản mô phỏng đã dùng), AI chuyển thành danh sách việc có cấu trúc, người dùng xem trước rồi xác nhận. Notion kết nối qua API chính thức.
- **Hàng đợi và worker riêng:** khi số tin gửi mỗi phút lớn hoặc cần thử lại thông minh.
- **Kết nối ngoài:** Google Calendar, Strava, GitHub để tự xác nhận việc hoàn thành.

## 10. Điểm cần bạn xác nhận

1. Có chấp nhận phụ thuộc Supabase và Vercel không, hay muốn tự quản lý (Postgres và một server Node)?
2. Giai đoạn đầu hỗ trợ **một** nhà cung cấp model (ví dụ Claude) cho đơn giản, hay cả ba ngay từ đầu?
3. Có cần đăng nhập bằng Google, hay chỉ email và liên kết ma thuật (magic link) là đủ?
4. Nơi lưu khóa mã hóa API key: biến môi trường (MVP) hay dịch vụ quản lý khóa?
5. Số người dùng thử dự kiến, để quyết định có cần hàng đợi ngay hay không.
