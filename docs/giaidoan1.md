# Giai đoạn 1: Lõi xếp việc và bot gửi tin sáng

> Trạng thái: **ĐANG LÀM. Phần code đã xong (2026-11-23)**, còn các bước cần tài khoản của bạn (deploy, bật cron, nạp dữ liệu) và 3 ngày chạy thật. Kế hoạch gốc: mục 4 của [05-lo-trinh.md](05-lo-trinh.md).
> Thời gian dự kiến: 2 tuần, khoảng 25 giờ làm. Nhật ký thực hiện ở **mục 9** cuối file.

## 1. Mục tiêu

**Mỗi sáng, đúng giờ bạn chọn, bot nhắn cho chính bạn 3 việc quan trọng nhất trong ngày, kèm giờ làm không đè lên lịch bận. Bạn bấm nút "Xong việc n" thì tin tự sửa lại để hiện dấu tick.**

Giai đoạn này chưa có web. Dữ liệu của bạn (giờ thức ngủ, lịch bận, mục tiêu, việc, thói quen) được nạp vào DB bằng một script.

### Hoàn thành khi
- [ ] Bot gửi tin sáng **đúng giờ** 3 ngày liên tiếp, không gửi trùng, không bỏ sót.
- [ ] Giờ của 3 việc **không đè** lên lịch bận, thói quen hay giờ ngủ.
- [ ] Bấm "Xong việc n" thì tick bật, bấm lại thì tick tắt. Tin sửa tại chỗ, không sinh tin mới.
- [ ] Kiểm thử của `planner` đạt, có đủ các trường hợp khó ở mục 5.
- [ ] CI trên GitHub xanh.

### Không làm trong giai đoạn này
Tin tối, hoãn, bỏ, khóa tin cũ (giai đoạn 4). Web, đăng nhập, liên kết Telegram bằng mã (giai đoạn 2). AI và dán danh sách (giai đoạn 3).

## 2. Bức tranh tổng thể

```
 pg_cron (Supabase, mỗi phút)
     │  gọi HTTP kèm CRON_SECRET
     ▼
 /api/cron/tick (Vercel)
     │  tìm người đến giờ nhận tin sáng, hôm nay chưa gửi
     ▼
 Đọc dữ liệu từ DB ──► planner (code thuần, có test)
                          1. computeFreeSlots   tìm khoảng trống
                          2. scoreCandidates    chọn 3 việc
                          3. fitIntoSlots       xếp giờ
                          4. validatePlan       kiểm tra lại
     ▼
 copy/morning-message   soạn tin và nút bấm
     ▼
 channels/telegram      gửi tin, lưu message_id
     ▼
 Lưu daily_plans + plan_items

 Bấm nút "Xong việc 2" ──► /api/telegram/webhook ──► đổi trạng thái trong DB ──► sửa tin tại chỗ
```

Thứ tự làm: **phần dễ sai nhất và không cần mạng làm trước** (planner có test), phần nối mạng làm sau.

## 3. Các bước thực hiện

### Bước 0. Deploy lên Vercel sớm (khoảng 1,5 giờ)
**Lý do làm đầu tiên:** Supabase và Telegram chỉ gọi tới được một địa chỉ công khai. Mạng trường cũng chặn Telegram, nên thử trên Vercel tiện hơn ở máy.

- 👤 Đăng nhập Vercel bằng GitHub, Import repo `assistant_habit_ai`.
- 👤 Thêm biến môi trường trên Vercel:
  - `DATABASE_URL`: dùng **Transaction pooler** (cổng 6543), không phải Session pooler.
  - `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`.
  - `CRON_SECRET`: chuỗi ngẫu nhiên mới.
  - `APP_URL`.
- Chuyển bot sang chế độ webhook: `npx tsx scripts/set-webhook.ts https://<tên>.vercel.app`. Từ đây `npm run bot:dev` sẽ tắt webhook, nên khi thử ở máy xong phải đặt lại webhook.
- Kiểm tra: nhắn `/start`, bot trên Vercel trả lời.

### Bước 1. Kiểu dữ liệu chung của planner (khoảng 1 giờ)
File `src/planner/types.ts`: `PlannerProfile`, `BusyBlock`, `PlannerHabit`, `PlannerGoal`, `PlannerTask`, `Slot`, `PlannedItem`, `DailyPlanResult`.
- Planner chỉ nhận dữ liệu thuần (số phút, ngày dạng `YYYY-MM-DD`). Planner không biết DB, Telegram hay AI. Luật lint đã chặn việc import sai.

### Bước 2. `computeFreeSlots`: tìm khoảng trống trong ngày (khoảng 3 giờ)
Đầu vào: hồ sơ (giờ thức, giờ ngủ), lịch bận của thứ đó, thói quen của thứ đó, ngày cần xếp.
Quy tắc (mục 10 file 01):
1. Bắt đầu từ khoảng [giờ thức, giờ ngủ]. Nếu giờ ngủ sau nửa đêm (ví dụ 00:30), ngày đó chỉ tính đến 24:00.
2. Trừ khối bận và thói quen có giờ, mỗi khối cộng thêm **đệm 10 phút** hai bên.
3. Làm tròn: đầu khoảng làm tròn lên, cuối khoảng làm tròn xuống, theo bước 5 phút.
4. Bỏ khoảng **ngắn hơn 25 phút**.

### Bước 3. `scoreCandidates`: chọn tối đa 3 việc (khoảng 4 giờ)
Ứng viên: **việc chưa xong đầu tiên** của mỗi mục tiêu đang chạy. Nếu có ít hơn 3 mục tiêu, lấy thêm việc thứ hai của mỗi mục tiêu, nhưng bị trừ điểm.

Điểm gồm 4 phần (mục 9 file 01). Đây là giá trị khởi đầu, đặt thành hằng số để chỉnh sau:

| Phần | Cách tính | Điểm tối đa |
|---|---|---|
| Ưu tiên mục tiêu | ưu tiên 1, 2, 3 tương ứng 30, 20, 10 | 30 |
| **Tụt tiến độ** (nặng nhất) | (tiến độ kỳ vọng − tiến độ thực tế) × 100, chặn trong khoảng 0 đến 40. Kỳ vọng = số ngày đã qua / tổng số ngày từ lúc tạo mục tiêu đến hạn chót. Thực tế = số phút việc đã xong / tổng số phút của mọi việc | 40 |
| Số lần hoãn | 5 điểm cho mỗi lần hoãn, tối đa 15 | 15 |
| Hạn chót gần | còn ≤ 7 ngày: 15 · ≤ 30 ngày: 8 · còn lại: 0 | 15 |

Quy tắc bảo vệ:
- Không quá **2 việc cùng một mục tiêu** trong một ngày.
- Mục tiêu nào **3 ngày liên tiếp** không được chọn thì ngày thứ tư được ưu tiên trước. Lấy dữ liệu từ `plan_items` của 3 ngày trước.
- Hạn chót đã qua: không chọn, ghi cảnh báo.
- Mỗi việc được chọn có **một dòng lý do**, ví dụ: "Ưu tiên 1 · còn 60 ngày", "Tụt 12% so với kế hoạch", "Đã hoãn 2 lần".

### Bước 4. `fitIntoSlots`: xếp giờ (khoảng 4 giờ)
1. Việc của mục tiêu ưu tiên cao được xếp trước, vào **khung giờ tập trung** nếu có.
2. ~~Mỗi việc dài tối đa bằng một phiên.~~ **Đã đổi ngày 2026-11-23:** mỗi việc được xếp **đủ số phút đã đặt**, chia thành các phiên (25, 50 hoặc 90 phút), nghỉ 10 phút giữa các phiên. Chỉ khi không đủ chỗ mới xếp theo **hộp thời gian**: làm phần vừa chỗ, phần còn lại để lần sau (`remaining_minutes`). Xem `decisions.md`.
3. Tổng thời gian được xếp **không quá 65% thời gian rảnh** của ngày.
4. Không đủ chỗ thì xếp ít việc hơn và trả về câu báo, ví dụ "Hôm nay lịch kín, mình chỉ xếp 2 việc." Không nhét cho đủ 3.
5. Tạo một dòng giải thích cách xếp cho cả tin, ví dụ: "Xếp vào buổi sáng theo giờ tập trung của bạn, mỗi phiên 50 phút."

### Bước 5. `validatePlan` và `buildDailyPlan` (khoảng 1,5 giờ)
- `validatePlan`: kiểm tra không chồng giờ, nằm trong khoảng trống, không vượt hạn mức 65%. Sai thì xếp lại một lần. Nếu vẫn sai thì báo lỗi, không gửi kế hoạch sai.
- `buildDailyPlan`: ghép bước 2 đến bước 5 thành một hàm duy nhất mà phần gửi tin sẽ gọi.

### Bước 6. Soạn tin sáng (khoảng 2 giờ)
File `src/copy/morning-message.ts`, là hàm thuần. Web ở giai đoạn 2 sẽ dùng lại hàm này cho phần xem trước.
```
3 việc quan trọng nhất · Thứ hai 24/11

① 07:00–07:50 · Viết 1 bài Writing Task 2
   Đạt IELTS 7.0 · còn 112 ngày · Ưu tiên 1
② ...

Thói quen hôm nay
21:00 · Đọc sách 20 phút

Xếp vào buổi sáng theo giờ tập trung của bạn, mỗi phiên 50 phút.

[ Xong việc 1 ] [ Xong việc 2 ] [ Xong việc 3 ]
```
- Dùng định dạng HTML của Telegram: giờ in đậm, dòng phụ in nghiêng. Telegram không tô màu được, nên số thứ tự dùng ①②③.
- Nút đã tick hiện "✓ Xong việc 1".
- `callback_data` có dạng `t:20261124:1:done`, ngắn hơn 64 byte.

### Bước 7. Lớp kênh gửi tin (khoảng 1,5 giờ)
- `src/channels/types.ts`: giao diện chung `sendMessage`, `editMessage`, `removeKeyboard`. Sau này thêm Zalo chỉ cần viết thêm một bản.
- `src/channels/telegram.ts`: bản đầu tiên, dùng grammY.

### Bước 8. Đọc và ghi DB (khoảng 3 giờ)
File `src/db/queries/`:
- `loadPlannerInput(userId, dateKey)`: đọc hồ sơ, lịch bận, thói quen, mục tiêu và việc, lịch sử 3 ngày.
- `findUsersDueForMorning(now)`: tìm người đến giờ nhận tin sáng theo múi giờ của họ và hôm nay chưa có `daily_plans`.
- `saveDailyPlan(...)`: ghi `daily_plans` và `plan_items` trong **một giao dịch**. Chỉ mục duy nhất `(user_id, day)` chặn việc gửi trùng.
- `toggleItemDone(...)`: đổi trạng thái `pending` ↔ `done`, đồng thời cập nhật `tasks.remaining_minutes` (quyết định #9). Bỏ tick thì trả lại số phút.

### Bước 9. Endpoint chạy mỗi phút `/api/cron/tick` (khoảng 2,5 giờ)
- Từ chối nếu thiếu hoặc sai `CRON_SECRET`.
- Với mỗi người đến giờ: lập kế hoạch → **ghi DB trước** (giữ chỗ cho ngày đó) → gửi tin → lưu `message_id`. Gửi lỗi thì ghi log, để lần chạy sau thử lại.
- **Cửa sổ 30 phút:** nếu tới giờ mà vì lý do nào đó không chạy (cron trễ, deploy giữa chừng), lần chạy sau trong 30 phút vẫn gửi. Quá 30 phút thì bỏ ngày đó, tránh nhắn "3 việc buổi sáng" vào buổi trưa.
- Log chỉ ghi id và mã sự kiện, không ghi nội dung việc (quy ước ở mục 9 file 03).

### Bước 10. Bật `pg_cron` + `pg_net` trên Supabase (khoảng 1 giờ)
- 👤 Bật hai extension này trong Supabase Dashboard → Database → Extensions.
- Chạy đoạn SQL tạo lịch mỗi phút gọi `https://<tên>.vercel.app/api/cron/tick`, kèm header chứa `CRON_SECRET`.
- **Bí mật không đưa vào repo.** Mình viết sẵn file mẫu `scripts/sql/schedule-tick.sql` có chỗ trống. Bạn dán vào SQL Editor của Supabase và điền bí mật ở đó (hoặc lưu bí mật trong Supabase Vault).

### Bước 11. Xử lý nút "Xong việc n" (khoảng 2,5 giờ)
Trong `src/bot/`:
1. Đọc `callback_data`. Sai định dạng thì trả lời ngắn và dừng.
2. Kiểm tra **người bấm đúng là chủ** của kế hoạch, và **ngày** trong nút khớp với kế hoạch (mục 9 file 03).
3. Đổi trạng thái → sửa tin tại chỗ → `answerCallbackQuery` ("Đã tick việc 2").
4. **Bấm hai lần cho cùng kết quả.** Nếu Telegram gửi lại cùng một lần bấm, không đảo trạng thái hai lần.
5. Xong cả 3 việc thì thêm một dòng chúc mừng ngắn (mục 13 file 02).

### Bước 12. Nạp dữ liệu của bạn (khoảng 1,5 giờ)
- Lệnh `/id` cho bot (chỉ dùng lúc phát triển): bot trả lại `chat_id` của bạn để điền vào dữ liệu.
- `scripts/seed-me.ts` đọc file `scripts/seed-me.json`. File này chứa dữ liệu cá nhân nên **không commit**; trong repo chỉ có file mẫu `seed-me.example.json`.
- 👤 Bạn điền vào file đó: giờ thức, giờ ngủ, giờ nhận tin sáng, khung giờ tập trung, lịch học trong tuần, tối đa 3 mục tiêu kèm danh sách việc, tối đa 3 thói quen. Việc có thể lấy từ lộ trình AI đã tạo ở giai đoạn 0.

### Bước 13. Chạy thật 3 ngày và ghi log (rải trong tuần thứ 2)
- Theo dõi: tin đến đúng giờ không, việc chọn có hợp lý không, giờ có hợp không, bấm tick có ổn không.
- Ghi lại vấn đề, sửa, rồi chuyển file này thành log.

## 4. Lịch làm gợi ý

| Tuần | Việc | Giờ |
|---|---|---|
| Tuần 1 | Bước 0 (deploy) · Bước 1 đến 5 (planner và test) · Bước 6 (soạn tin) | khoảng 15 giờ |
| Tuần 2 | Bước 7 đến 12 (kênh, DB, cron, nút bấm, nạp dữ liệu) · Bước 13 (chạy thật) | khoảng 12 giờ |

## 5. Kiểm thử bắt buộc

**Planner** (không cần mạng, chạy trong CI):
- Ngày bình thường: 3 việc, không chồng giờ, không đè lịch bận.
- Lịch kín: không còn khoảng ≥ 25 phút thì trả 0 việc kèm câu báo.
- Chỉ đủ chỗ cho 1 đến 2 việc thì xếp đúng số đó, không nhét.
- Giờ ngủ sau nửa đêm, khối bận sát nửa đêm.
- Việc dài hơn khoảng trống thì xếp theo hộp thời gian.
- Chỉ có 1 mục tiêu: lấy tối đa 2 việc, không lấy việc thứ 3 của cùng mục tiêu.
- Mục tiêu bị bỏ quên 3 ngày thì ngày thứ 4 được chọn.
- Hạn chót đã qua, mục tiêu không còn việc nào.
- Thói quen có giờ được trừ khỏi khoảng trống.
- Cùng đầu vào luôn cho cùng kết quả.

**Soạn tin:** đúng khuôn tin, `callback_data` không quá 64 byte, nút đổi nhãn khi đã tick.

**Nút bấm** (dùng DB giả hoặc hàm thuần):
- Tick rồi tick lại về trạng thái cũ, và `remaining_minutes` trả về đúng số cũ.
- Bấm hai lần cùng một lần bấm thì không đảo hai lần.
- Người lạ bấm vào nút thì bị từ chối.
- Nút của ngày khác thì bị từ chối.

**Cron:** sai bí mật trả 401. Gọi hai lần trong cùng phút chỉ gửi một tin. Quá cửa sổ 30 phút thì không gửi.

## 6. Việc bạn cần làm (👤)

| Khi nào | Việc |
|---|---|
| Đầu giai đoạn | Tạo dự án Vercel từ repo GitHub, điền biến môi trường (bước 0) |
| Tuần 2 | Bật `pg_cron` và `pg_net`, dán SQL lịch chạy (bước 10) |
| Tuần 2 | Điền `seed-me.json` bằng dữ liệu thật của bạn (bước 12) |
| Tuần 2 | Dùng bot 3 ngày, báo lại chỗ chưa hợp lý (bước 13) |

## 7. Rủi ro và cách xử lý

| Rủi ro | Cách xử lý |
|---|---|
| Sai múi giờ: tin đến sớm hoặc muộn 7 tiếng | Mọi phép tính giờ đi qua `src/lib/time.ts` (đã có test). Thêm test chạy cron ở giờ UTC khác ngày với giờ Việt Nam |
| Gửi trùng tin sáng | Chỉ mục duy nhất `(user_id, day)` trong DB, ghi DB trước rồi mới gửi |
| Cron trễ hoặc không chạy | Cửa sổ 30 phút. Supabase có trang xem lịch sử chạy của `pg_cron` |
| Điểm chọn việc chưa hợp lý | Trọng số để thành hằng số, mỗi việc có dòng lý do để thấy vì sao được chọn. Chỉnh sau 3 ngày dùng thật |
| Mạng trường chặn Telegram | Thử trên Vercel, hoặc dùng mạng Viettel |
| `bot:dev` (polling) và webhook giành nhau | Thử ở máy xong thì chạy lại `set-webhook.ts` |
| Lộ `CRON_SECRET` hoặc dữ liệu cá nhân | Bí mật chỉ nằm trên Vercel và Supabase. `seed-me.json` nằm trong `.gitignore` |

## 8. Điểm cần bạn xác nhận trước khi làm

1. **Trọng số chấm điểm** ở bước 3: dùng giá trị khởi đầu như bảng, chỉnh sau khi dùng thật. Mình đề xuất giữ nguyên.
2. **Cửa sổ 30 phút** cho tin sáng bị trễ: được không?
3. **Đệm 10 phút** quanh lịch bận và **chỉ lấp 65%** thời gian rảnh: giữ như tài liệu sản phẩm?
4. **Khung giờ tập trung**: chỉ một khung mỗi ngày (ví dụ 07:00 đến 11:00) cho đơn giản. Đồng ý?

> **Đã chốt 2026-11-23:** chủ dự án yêu cầu "thực thi theo kế hoạch", nên dùng cả 4 giá trị mặc định ở trên. Tất cả là hằng số trong code (`src/planner/scoring.ts`, `free-slots.ts`, `fit.ts`, `src/bot/morning.ts`), đổi được dễ dàng.

## 9. Nhật ký thực hiện

### 2026-11-23: viết code các bước 1 đến 12

**Kết quả kiểm tra:**

| Kiểm tra | Kết quả |
|---|---|
| `npm test` | **83/83** test qua (10 file). Riêng phần mới của giai đoạn 1 có 50 test (planner 32, soạn tin 9, luồng bot 6, xác thực cron 2, thời gian 1); 33 test còn lại có từ giai đoạn 0 |
| `npm run lint`, `typecheck`, `format:check` | Qua |
| `npm run build` | Qua, có 2 route: `/api/cron/tick`, `/api/telegram/webhook` |
| `npx tsx scripts/smoke-db.ts` (chạy trên **Supabase thật**) | **16/16 bước đạt**: tìm người đến giờ, đọc dữ liệu, lập kế hoạch, ghi, chặn gửi trùng, người lạ không thấy kế hoạch, tick và bỏ tick, `remaining_minutes` đúng. Người dùng thử được xóa sạch sau khi chạy |

**File đã thêm hoặc sửa:**

| Bước | File |
|---|---|
| 1 đến 5: planner | `src/planner/types.ts`, `free-slots.ts`, `scoring.ts`, `fit.ts`, `validate.ts`, `build.ts`, kèm test và `test-fixtures.ts` |
| 6: soạn tin | `src/copy/morning-message.ts`, `src/lib/callback-data.ts`, chuỗi trong `src/copy/bot.ts` |
| 7: lớp kênh | `src/channels/types.ts`, `src/channels/telegram.ts` |
| 8: DB | `src/bot/plan-repo.ts` (giao diện), `src/db/plan-repo.ts` (Drizzle), `src/bot/fake-repo.ts` (bản giả để test) |
| 9: cron | `src/app/api/cron/tick/route.ts`, `src/bot/morning.ts`, `src/lib/auth.ts` |
| 10: pg_cron | `scripts/sql/schedule-tick.sql` (file mẫu, bí mật lưu ở Supabase Vault) |
| 11: nút bấm | `src/bot/task-callback.ts`, `src/bot/bot.ts` (thêm callback và `/id`), webhook nối với DB |
| 12: nạp dữ liệu | `scripts/seed-me.ts`, `scripts/seed-me.example.json` |
| Thêm | `scripts/plan-today.ts` (xem trước tin sáng, không gửi), `scripts/smoke-db.ts` (kiểm tra DB thật) |

**Chỗ lệch so với kế hoạch:**
1. **Bước 0 (deploy) làm sau cùng thay vì đầu tiên.** Mình không có tài khoản Vercel của bạn. Vì vậy mình viết và kiểm tra code trước (test cộng chạy trên Supabase thật), còn deploy để bạn làm theo hướng dẫn ở mục 6.
2. **Nút bấm mang trạng thái đích, không phải "đảo".** Nút gửi `done` hoặc `undo` thay vì "toggle", nên bấm lại cùng một nút (hoặc Telegram gửi lặp) không đảo trạng thái hai lần. `callback_data` có dạng `t:20261124:1:done` hoặc `t:20261124:1:undo`.
3. **Không khai báo `runtime = "nodejs"` trong route.** Next 16 đang bật `cacheComponents` nên báo lỗi build với dòng này. Bỏ đi không ảnh hưởng gì, vì runtime mặc định đã là Node.js.
4. **Planner không chứa chuỗi tiếng Việt.** Planner trả về mã (lý do chọn, ghi chú); `src/copy` mới đổi thành câu. Làm vậy đúng quy ước về chuỗi tập trung ở mục 1 file 03.
5. **Lý do chọn việc được lưu sẵn thành câu** trong `plan_items.reason`, và dòng cuối tin trong `daily_plans.schedule_note`. Nhờ vậy khi bấm nút, tin được vẽ lại chỉ từ DB, không phải chạy lại planner.
6. **Thêm 2 script** chưa có trong kế hoạch: `plan-today.ts` và `smoke-db.ts`.

**Còn lại (cần bạn):** deploy Vercel (bước 0), bật `pg_cron` và `pg_net` rồi chạy SQL (bước 10), điền `seed-me.json` (bước 12), dùng thật 3 ngày (bước 13).

### 2026-11-23: nạp dữ liệu và deploy

- **Bước 12 xong.** Nạp `seed-me.json`: 5 khối bận, 2 thói quen, 2 mục tiêu, 3 việc. Lần đầu báo lỗi vì giờ ghi `"6:00"` thay vì `"06:00"`. `plan-today.ts` cho kết quả hợp lý: 3 việc trong khung tập trung, không đè lịch học.
- **Bước 0 xong.** Deploy tại **https://assistanthabitai.vercel.app**, webhook đã trỏ tới `/api/telegram/webhook`, `/start` trả lời đúng.
- Kiểm tra từ bên ngoài:
  - `/api/cron/tick` không có secret hoặc sai secret trả 401; đúng secret trả 200 `{"due":0,...}`, tức Vercel đọc được DB.
  - Webhook không có secret trả 401.
- **Bước 10 xong.** Đã bật `pg_cron` và `pg_net`, tạo lịch `tick-every-minute` (job #1), bí mật lưu trong Supabase Vault. Supabase gọi Vercel mỗi phút, nhận `HTTP 200`. Kiểm tra bằng `npx tsx scripts/check-cron.ts`.
  - Sự cố: chủ dự án điền bí mật thật vào `scripts/sql/schedule-tick.sql` trong repo. Đã trả file về bản mẫu trước khi commit; kiểm tra lịch sử git thấy bí mật chưa từng được đẩy lên.
- **Gửi thử tin sáng thật thành công.** Tạm đặt giờ tin sáng thành 09:41 (`scripts/set-morning-time.ts`); đúng 09:41 pg_cron gọi tick và nhận `{"due":1,"sent":1}`. Sau đó đặt lại 06:30.
- **Phản hồi đầu tiên: bấm nút chờ lâu.**
  - Đã kiểm tra DB: tick và bỏ tick đều được ghi đúng, nên vấn đề chỉ là chậm.
  - Nguyên nhân: Vercel chạy ở `iad1` (Mỹ) trong khi Supabase ở `ap-northeast-1` (Tokyo). Mỗi truy vấn mất khoảng 170 ms, và một lần bấm cần khoảng 10 truy vấn nối tiếp, cộng thêm thời gian mở kết nối lúc mới khởi động.
  - Cách sửa (commit `8e29cec`):
    - Thêm `vercel.json` với `regions: ["hnd1"]`, để hàm chạy ở Tokyo.
    - Trả lời Telegram ngay sau khi cập nhật DB, rồi mới vẽ lại tin.
    - Đọc việc và thói quen song song.
  - Sau khi sửa: gọi `/api/cron/tick` (có đọc DB) mất khoảng 0,3 đến 0,5 giây tính cả mạng từ Việt Nam.
  - Thêm `scripts/inspect-today.ts` (xem trạng thái hôm nay) và `scripts/debug-callback.ts` (thử bấm nút trên DB thật, không gửi Telegram).
- **Phản hồi thứ hai: chia việc chưa đúng ý.** Phiên 50 phút đang bị dùng làm giới hạn độ dài việc, nên một ngày chỉ khoảng 150 phút. Đã đổi: việc được xếp đủ thời lượng, chia phiên kèm nghỉ 10 phút (xem `decisions.md`).
  - Sửa: `fit.ts` (`sessionsFor`, `spanFor`, cắt việc chỉ khi không đủ chỗ), `validate.ts` (kiểm tra chồng giờ theo cả giờ nghỉ), tin nhắn hiện giờ kết thúc kèm dòng "2 phiên, nghỉ 10 phút giữa các phiên".
  - Migration `0002_plan_item_sessions` (thêm cột `plan_items.sessions`), đã áp lên Supabase **trước** khi deploy code.
  - Có 86/86 test qua, `smoke-db.ts` đạt. Xem trước Thứ ba 24/11: "Viết bản nháp chương 3" được xếp đủ 90 phút (11:40–13:20, 2 phiên), sau giờ học.
  - Đề xuất "làm luôn nếu phần dư dưới 15 phút" không còn cần, vì việc không bị cắt theo phiên nữa.
  - Dữ liệu cũ: tin ngày 23/11 tạo theo cách chia cũ. Chủ dự án tick việc 1 (50/60 phút), nên "Writing Task 2" còn dư 10 phút. Chủ dự án xác nhận đã làm trọn, nên đã đặt `remaining_minutes = 0`, `status = done` trực tiếp trên DB.
- **Bỏ tick:** giữ tự do (chọn phương án a), xem `decisions.md`.
- **Hệ quả:** mục tiêu IELTS đã hết việc (2/2 xong), nên bản xem trước 24/11 chỉ còn 1 việc (chương 3). Cần thêm việc cho IELTS.
- **Nạp lại dữ liệu sát thực tế** (`seed-me.ts --reset`, xóa luôn kế hoạch thử ngày 23/11): IELTS 10 việc (trình độ 4.0, yếu Writing và Speaking, học trên aim4), đồ án 7 việc (từ chương 3 trở đi). Danh sách lấy từ lộ trình AI ở giai đoạn 0, chỉnh theo trình độ. Bắt đầu chạy thật 3 ngày từ **24/11**.
  - Xem trước 24/11: 06:40 từ vựng (30 phút) · 11:40 phân tích bài mẫu (45 phút) · 12:35–14:15 chương 3 (90 phút, 2 phiên). Tổng 165 phút.
  - Quan sát: tổng thời gian mỗi ngày phụ thuộc độ dài 3 việc được chọn. Việc ngắn thì ngày nhẹ. Theo dõi trong 3 ngày xem có cần quy tắc "còn nhiều thời gian thì xếp thêm" không.
