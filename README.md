# Trợ lý 3 việc

Bot Telegram nhắn 3 việc quan trọng nhất mỗi sáng và chốt ngày mỗi tối. Tài liệu dự án nằm trong [docs/](docs/).

## Địa chỉ

| Thứ                               | Địa chỉ                                                      |
| --------------------------------- | ------------------------------------------------------------ |
| App (Vercel, production)          | https://assistanthabitai.vercel.app                          |
| Webhook Telegram                  | https://assistanthabitai.vercel.app/api/telegram/webhook     |
| Cron mỗi phút (cần `CRON_SECRET`) | https://assistanthabitai.vercel.app/api/cron/tick            |
| Mã nguồn                          | https://github.com/anhquocps-hub/assistant_habit_ai          |
| Bot Telegram                      | https://t.me/Yuyhaq_bot                                      |
| Bảng điều khiển                   | Vercel: project `assistanthabitai` · Supabase: dự án của bạn |

Biến môi trường trên Vercel: `DATABASE_URL` (Transaction pooler, cổng 6543), `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `CRON_SECRET`. Giá trị không ghi ở đây.

## Chạy ở máy

Cần Node 22 trở lên.

```bash
npm install
cp .env.example .env.local   # rồi điền giá trị
npm run dev                  # web ở http://localhost:3000
```

## Lệnh thường dùng

| Lệnh                                                                       | Việc                                                                                                  |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `npm run lint` · `npm run typecheck` · `npm test` · `npm run format:check` | Các kiểm tra CI chạy                                                                                  |
| `npm run db:generate`                                                      | Sinh migration từ `src/db/schema.ts`                                                                  |
| `npm run db:migrate`                                                       | Áp migration lên DB (cần `DATABASE_URL`)                                                              |
| `npm run bot:dev`                                                          | Chạy bot ở máy bằng long polling (cần `TELEGRAM_BOT_TOKEN`)                                           |
| `npx tsx scripts/set-webhook.ts <url>`                                     | Chuyển bot sang chế độ webhook                                                                        |
| `npm run eval:roadmap -- --dry-run`                                        | Xem prompt tạo lộ trình, không gọi API                                                                |
| `npm run eval:roadmap`                                                     | Chạy đánh giá lộ trình trên bộ mục tiêu mẫu (cần `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_MODEL`) |
