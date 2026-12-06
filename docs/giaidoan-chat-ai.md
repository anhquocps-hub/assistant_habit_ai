# Giai đoạn Chat AI: sửa dữ liệu ngay trên Telegram

> Trạng thái: **CODE XONG, CHỜ MIGRATION VÀ DEPLOY.** Viết và duyệt ngày 2026-12-06 (câu trả lời ở cuối mục 8). Nhật ký ở mục 9.
> Thời gian dự kiến: khoảng 2 tuần, 26 giờ làm. Khi bắt đầu, nhật ký ghi ở **mục 9** cuối file.
> Liên quan: hướng sản phẩm "lõi là chatbot nhắc việc" (`decisions.md`), lớp AI của giai đoạn 3, nút bấm của giai đoạn 4.

## 1. Mục tiêu

**Người dùng nhắn tin tự nhiên cho bot để hỏi và sửa mục tiêu, danh sách việc, lịch tuần (giờ học cố định), thói quen và giờ nhận tin. Không cần mở web.**

```
Bạn:  Dời giờ học tiếng Anh tối thứ 3 sang 21h nhé, và bỏ thói quen chạy bộ
Bot:  Mình sẽ đổi như sau:
      • Lịch tuần: Thứ 3 "Học tiếng Anh" 20:00–21:00 → 21:00–22:00
      • Thói quen: xóa "Chạy bộ 15 phút"
      [✅ Áp dụng]  [❌ Hủy]
Bạn:  (bấm Áp dụng)
Bot:  Xong rồi. Tin sáng mai sẽ theo lịch mới.
```

### Hoàn thành khi
- [ ] Hỏi đáp: "hôm nay tôi làm gì?", "mục tiêu IELTS còn mấy việc?", "thứ 5 tôi rảnh lúc nào?" được trả lời đúng theo dữ liệu thật.
- [ ] Sửa được bằng lời: **thói quen**, **lịch tuần**, **mục tiêu**, **danh sách việc**, **giờ tin sáng và tin tối**.
- [ ] Mọi thay đổi đều qua **bản xem trước có nút Áp dụng / Hủy**. Chưa bấm thì DB không đổi.
- [ ] Dữ liệu sau khi áp dụng qua **cùng bộ kiểm tra** với web (Zod, tối đa 3 mục tiêu đang chạy, tối đa 3 thói quen...). Sai thì bot báo bằng lời dễ hiểu.
- [ ] Bot hiểu câu nối tiếp ("đổi cái đó thành 30 phút") nhờ lịch sử chat ngắn.
- [ ] Không bị xử lý trùng khi Telegram gửi lại tin. Không bị Vercel cắt ngang khi AI trả lời chậm.
- [ ] Người chưa có API key nhận hướng dẫn kèm link web, không bị lỗi.
- [ ] Không ghi nội dung tin nhắn hay key vào log (docs/03 §9).
- [ ] Test, lint, typecheck, build, CI xanh. Chủ dự án thử thật trên Telegram ít nhất 20 câu khác nhau.

### Không làm trong giai đoạn này
- Tạo lộ trình bằng AI qua chat (vẫn làm trên web; bot gửi link).
- Xếp lại 3 việc **của hôm nay** khi đang giữa ngày ("chiều nay tôi bận, đổi việc khác").
- Nhập API key, đăng nhập, liên kết tài khoản qua chat.
- Tin nhắn thoại, ảnh, file.
- Trò chuyện ngoài lề kiểu ChatGPT (xem câu hỏi 5 ở mục 8).

## 2. Đã có sẵn

| Phần | Ở đâu |
|---|---|
| Webhook Telegram có kiểm tra `secret_token` | `app/api/telegram/webhook/route.ts` |
| Tìm người dùng theo chat id (đã liên kết bằng mã) | `db/accounts.ts` |
| Đọc toàn bộ dữ liệu thiết lập của một người | `loadSetup` trong `db/setup-repo.ts` |
| Lưu dữ liệu: `saveProfile`, `saveGoals`, `saveTasks`, `saveBlocks`, `saveHabits` | `db/setup-repo.ts` |
| Bộ kiểm tra dữ liệu dùng chung với web | `lib/setup-schemas.ts` |
| Lớp AI cho Claude, OpenAI, cổng riêng; trả JSON theo khuôn Zod | `ai/providers/*` |
| Dựng provider từ key đã mã hóa của người dùng (đang nằm trong action web) | `app/setup/ai-actions.ts` |
| Nút bấm, trả lời sớm, sửa tin tại chỗ | `lib/callback-data.ts`, `bot/callback.ts` |
| Lời báo lỗi AI dễ hiểu | `copy/ai-errors.ts` |

## 3. Thiết kế

### 3.1 Luồng một tin nhắn

```
Telegram ──► webhook
              ├─ tin đã xử lý (trùng update_id)? → bỏ qua
              ├─ chưa liên kết? → "Hãy liên kết tài khoản trên web trước"
              ├─ chưa có key? → hướng dẫn + link web
              ├─ hiện "đang gõ..."
              ├─ trả 200 cho Telegram ngay
              └─ after(): chạy phần chậm
                    ├─ loadSetup + kế hoạch hôm nay + 10 tin gần nhất
                    ├─ gọi AI (key của người dùng) → JSON { reply, ops[] }
                    ├─ ops rỗng → gửi reply
                    └─ có ops → áp thử lên bản sao dữ liệu, kiểm tra Zod
                          ├─ lỗi → gửi lời giải thích
                          └─ đạt → lưu đề xuất, gửi bản xem trước + [Áp dụng] [Hủy]

Bấm Áp dụng ──► kiểm tra đề xuất còn hạn, đúng chủ, dữ liệu chưa bị đổi
              └─ áp lại ops lên dữ liệu MỚI NHẤT, kiểm tra, lưu, sửa tin thành "Đã áp dụng"
```

- **Vì sao dùng `after()`**: grammY trả lỗi nếu xử lý quá khoảng 10 giây, còn AI có thể mất 5 đến 30 giây. `after()` (có sẵn trong Next bản này, chạy được trên Vercel) cho phép trả 200 cho Telegram trước rồi làm tiếp. Đặt `maxDuration = 60` cho route webhook.
- **Áp lại khi bấm**: lúc bấm, code đọc lại dữ liệu mới nhất và áp ops lần nữa. Nếu dữ liệu đã đổi đến mức ops không còn khớp (ví dụ thói quen đã bị xóa trên web), bot báo "Dữ liệu vừa thay đổi, bạn nhắn lại giúp mình nhé" thay vì ghi đè.

### 3.2 AI trả về gì (`ai/chat-schema.ts`)

AI **không thấy UUID**. Dữ liệu gửi cho AI dùng mã ngắn: `G1..G3` (mục tiêu), `G1.T4` (việc thứ 4 của G1), `B7` (khối lịch), `H2` (thói quen). Code tự đổi mã ngắn ra id thật. Cách này giúp prompt ngắn hơn và AI ít nhầm hơn.

```jsonc
{
  "reply": "Mình sẽ dời giờ học tiếng Anh thứ 3 sang 21:00–22:00 và xóa thói quen chạy bộ.",
  "ops": [
    { "op": "block.update", "ref": "B7", "startMinute": 1260, "endMinute": 1320 },
    { "op": "habit.delete", "ref": "H2" }
  ]
}
```

| Nhóm | Các thao tác |
|---|---|
| Hồ sơ | `profile.update`: giờ tin sáng, tin tối, giờ dậy, giờ ngủ, khung tập trung |
| Mục tiêu | `goal.add`, `goal.update` (tên, hạn, trình độ hiện tại, trạng thái: đang chạy, chờ, tạm dừng, xong). **Không xóa hẳn**, chỉ đổi trạng thái |
| Việc | `task.add` (thêm cuối hoặc đầu), `task.update` (tên, số phút), `task.moveTop`, `task.drop`, `task.restore` |
| Lịch tuần | `block.add`, `block.update`, `block.delete` |
| Thói quen | `habit.add`, `habit.update`, `habit.delete` |

- Một tin tối đa **10 ops**. Nhiều hơn thì bot nhờ chia nhỏ.
- Số phút trong ngày dùng dạng số (1260 = 21:00), giống DB. Bản xem trước luôn đổi về dạng giờ dễ đọc.

### 3.3 Áp ops (`chat/apply-ops.ts`, hàm thuần, không gọi DB)

`applyOps(setup, ops) → { ok, next, changes[] } | { ok: false, reason }`

- Đầu vào là `SetupData` hiện tại. Đầu ra là dữ liệu mới theo đúng dạng mà `saveGoals`, `saveBlocks`, `saveHabits` cần, cộng với danh sách thay đổi để soạn bản xem trước.
- Kiểm tra bằng **chính các schema của web** (`GoalsSchema`, `BlocksSchema`, `HabitsSchema`, `ProfileSchema`).
- Mã ngắn không tồn tại, vượt giới hạn, giờ kết thúc trước giờ bắt đầu... đều trả `reason` để bot giải thích.
- Khi lưu, chỉ gọi hàm `save*` cho **phần thật sự đổi**, tất cả trong một giao dịch.

### 3.4 Lưu trữ mới (1 migration)

| Bảng | Cột chính | Dùng để |
|---|---|---|
| `chat_messages` | `user_id`, `role` (user/bot), `text`, `telegram_update_id` (unique), `created_at` | Lịch sử ngắn cho AI, chống xử lý trùng |
| `chat_proposals` | `id`, `user_id`, `ops` (jsonb), `status` (pending/applied/cancelled/expired), `message_id`, `expires_at` | Đề xuất chờ bấm |

- Chỉ gửi cho AI **10 tin gần nhất trong 24 giờ**. Tin cũ hơn 7 ngày bị xóa ở lần tick hằng ngày.
- Đề xuất hết hạn sau **30 phút**. Có đề xuất mới thì đề xuất cũ đang chờ bị hủy và mất nút.
- Lệnh `/quen` xóa toàn bộ lịch sử chat của người đó.

### 3.5 Nút bấm

| Nút | Dữ liệu | Độ dài |
|---|---|---|
| Áp dụng / Hủy | `a:<uuid đề xuất>:y` / `a:<uuid>:n` | 40 byte |

Vẫn theo quy tắc cũ: bấm lặp không làm gì thêm, người lạ bấm bị từ chối, đề xuất đã xong hoặc hết hạn thì báo ngắn.

### 3.6 Prompt (`prompts/chat.v1.ts`)

- Vai trò: trợ lý của app "Trợ lý 3 việc", nói tiếng Việt, ngắn gọn, thân thiện.
- Ngữ cảnh gửi kèm: hôm nay là ngày nào, thứ mấy, giờ hiện tại theo múi giờ người dùng; hồ sơ; mục tiêu và tối đa 15 việc đầu mỗi mục tiêu; lịch tuần; thói quen; 3 việc hôm nay và trạng thái.
- Quy tắc: không đoán khi câu mơ hồ ("thứ 3 có 2 khối học, bạn muốn đổi khối nào?"); không tự thêm thay đổi người dùng không nhờ; câu ngoài phạm vi thì trả lời ngắn và nói rõ việc bot làm được.
- Dùng lại cách giai đoạn 3: thử `json_schema`, cổng riêng lỗi thì thử lại bằng `json_object`.

### 3.7 Lệnh nhanh (không gọi AI, không tốn tiền)

| Lệnh | Việc |
|---|---|
| `/homnay` | Gửi lại 3 việc hôm nay và trạng thái |
| `/muctieu` | Danh sách mục tiêu và số việc còn lại |
| `/lich` | Lịch tuần dạng chữ |
| `/quen` | Xóa lịch sử chat |
| `/web` | Link trang thiết lập |

## 4. Các bước thực hiện

Mỗi nhóm bước xong là dùng được ngay, có thể dừng giữa chừng.

| Bước | Việc | Giờ |
|---|---|---|
| **A. Hỏi đáp (chỉ đọc)** | | |
| 1 | Tách phần dựng provider từ key người dùng ra `ai/providers/from-user-key.ts`, cho web và bot dùng chung | 1 |
| 2 | Migration `chat_messages`, `chat_proposals`. Repo `db/chat-repo.ts` (bản Drizzle và bản giả) | 2 |
| 3 | `chat/context.ts`: dựng ngữ cảnh có mã ngắn từ `SetupData` và kế hoạch hôm nay. Test | 2 |
| 4 | `prompts/chat.v1.ts` và `ai/chat-schema.ts` (lúc này chỉ có `reply`) | 1,5 |
| 5 | `bot/chat.ts`: chống trùng, kiểm tra liên kết và key, "đang gõ...", `after()`, gửi trả lời. Nối vào `bot.ts` thay câu trả lời cố định. `maxDuration` cho webhook | 3 |
| 6 | Lệnh nhanh ở mục 3.7 | 1,5 |
| **B. Sửa thói quen, lịch tuần, giờ nhận tin** | | |
| 7 | Thêm ops `profile.*`, `block.*`, `habit.*` vào schema. `chat/apply-ops.ts` cho các ops này, kèm test kỹ | 3 |
| 8 | `copy/chat.ts`: soạn bản xem trước "trước → sau". Nút `a:` trong `callback-data.ts`. Xử lý Áp dụng / Hủy trong `callback.ts` (áp lại lên dữ liệu mới nhất, một giao dịch) | 3 |
| **C. Sửa mục tiêu và danh sách việc** | | |
| 9 | Thêm ops `goal.*`, `task.*`, mở rộng `apply-ops.ts` và bản xem trước. Test | 3 |
| **Kiểm tra** | | |
| 10 | `scripts/eval-chat.ts` với khoảng 30 câu mẫu (`tests/fixtures/chat/*.json`): đo AI ra đúng ops không, có hỏi lại khi câu mơ hồ không | 2,5 |
| 11 | Thêm bước vào `smoke-db.ts` (áp đề xuất trên DB thật). Deploy, chủ dự án thử thật | 1,5 |

**Tổng: khoảng 24 giờ, cộng khoảng 2 giờ dự phòng.**

## 5. Kiểm thử bắt buộc

- **`apply-ops`** (hàm thuần, chạy nhanh): mỗi loại ops; mã ngắn sai; mục tiêu đang chạy thứ 4; thói quen thứ 4; khối lịch giờ kết thúc trước giờ bắt đầu; nhiều ops trong một lần; ops mâu thuẫn nhau (sửa rồi xóa cùng một thứ).
- **Luồng chat** (bản giả AI, không cần mạng): chỉ hỏi → chỉ trả lời, DB không đổi; có ops → có bản xem trước, DB không đổi; bấm Áp dụng → DB đổi; bấm Hủy → không đổi; bấm hai lần; người lạ bấm; đề xuất hết hạn; có đề xuất mới thì đề xuất cũ mất nút.
- **Dữ liệu đổi giữa chừng**: sửa trên web sau khi có đề xuất rồi mới bấm Áp dụng → ops vẫn khớp thì áp dụng, không khớp thì báo và không ghi đè.
- **Chống trùng**: cùng `update_id` gửi hai lần chỉ gọi AI một lần.
- **Lỗi AI**: hết tiền, key sai, quá thời gian, JSON sai khuôn → bot nhắn lời dễ hiểu, không có đề xuất nào được tạo.
- **Log**: không có nội dung tin nhắn hay key trong log (kiểm tra bằng test bắt `console`).

## 6. Việc bạn cần làm (👤)

| Khi nào | Việc |
|---|---|
| Trước khi làm | Trả lời mục 8 |
| Sau bước 2 | Chạy `npm run db:migrate` trên Supabase (mình sẽ nhắc kèm lệnh) |
| Sau bước 6 | Thử hỏi đáp trên Telegram |
| Sau bước 10 | Đọc kết quả eval 30 câu, góp ý câu nào bot hiểu sai |
| Cuối giai đoạn | Thử thật ít nhất 20 câu sửa khác nhau, kiểm tra web hiện đúng thay đổi |

## 7. Rủi ro và cách xử lý

| Rủi ro | Cách xử lý |
|---|---|
| AI hiểu sai và sửa nhầm dữ liệu | Luôn xem trước, phải bấm Áp dụng. Không có thao tác xóa mục tiêu. Bỏ việc thì vẫn khôi phục được |
| AI bịa mã ngắn hoặc giá trị sai | Code kiểm tra mọi ops bằng schema của web trước khi cho xem trước |
| AI chậm, Vercel cắt ngang | Trả 200 trước, làm tiếp trong `after()`, `maxDuration = 60`. Quá 45 giây thì nhắn "AI đang chậm, bạn thử lại sau nhé" |
| Telegram gửi lại tin khi chờ lâu, gây xử lý trùng | Lưu `telegram_update_id` với ràng buộc unique, trùng thì bỏ qua |
| Lỗi lặp hoặc nhắn dồn làm nhiều lần gọi AI chạy cùng lúc | Mỗi người chỉ 1 lần gọi AI tại một thời điểm (`users.chat_busy_until`). Lệnh nhanh không tốn tiền |
| Câu dài, dữ liệu nhiều làm prompt to và đắt | Chỉ gửi 15 việc đầu mỗi mục tiêu và 10 tin gần nhất |
| Riêng tư: lịch sử chat nằm trong DB | Chỉ giữ 7 ngày, có `/quen` để xóa, không ghi log nội dung |
| Mạng trường chặn Telegram khi thử ở máy | Thử trên bản đã deploy, như các giai đoạn trước |

## 8. Điểm cần bạn chốt

1. **Làm trước hay sau giai đoạn 5 (mời người thử)?**
   - **(a)** Làm ngay, rồi mới mời người thử.
   - **(b)** Mời người thử trước, xem họ có muốn sửa qua chat không rồi mới làm.
   - *Đề xuất: (a), nhưng chỉ làm A và B trước* (khoảng 15 giờ), rồi mời người thử, rồi làm C. Lý do: rủi ro "thiết lập quá mất công" nằm trong top rủi ro, và sửa nhanh qua chat giảm đúng rủi ro đó.
2. **Mọi thay đổi đều phải bấm Áp dụng?**
   - **(a)** Có, kể cả thay đổi nhỏ.
   - **(b)** Thay đổi nhỏ (đổi giờ một thói quen, đổi giờ tin) làm luôn, kèm nút **Hoàn tác** trong 5 phút.
   - *Đề xuất: (a)* cho bản đầu vì an toàn và đơn giản. Sau khi thử thật thấy phiền thì chuyển (b).
3. **Lịch sử chat**: giữ 10 tin gần nhất trong 24 giờ để AI hiểu ngữ cảnh, lưu tối đa 7 ngày, có `/quen` để xóa? *Đề xuất: có.*
4. **Giới hạn số tin gọi AI mỗi người mỗi ngày?** *Đề xuất: 50 tin/ngày.* Đủ dùng thoải mái và chặn được trường hợp lỗi lặp làm tốn tiền key.
5. **Câu ngoài lề** ("viết giúp tôi bài luận", "thời tiết hôm nay"):
   - **(a)** Từ chối nhẹ nhàng, nói rõ bot làm được gì.
   - **(b)** Trả lời như ChatGPT bình thường.
   - *Đề xuất: (a).* Bot tập trung vào việc nhắc việc thì dễ hiểu hơn, đỡ tốn tiền key, và prompt ngắn hơn nên ít sai hơn. Riêng câu hỏi xin lời khuyên về mục tiêu (ví dụ "nên học từ vựng thế nào") thì vẫn trả lời ngắn.
6. **Người chưa có API key**: chỉ dùng được lệnh nhanh, nhắn chữ thì nhận hướng dẫn và link web? *Đề xuất: có.* Không dùng key chung của chủ dự án, để tránh bạn phải trả tiền thay người khác.

> **Đã chốt 2026-12-06:**
> 1. Làm ngay cả A, B, C (chủ dự án đã mời người thử song song).
> 2. Có: mọi thay đổi đều phải bấm Áp dụng.
> 3. Có: 10 tin gần nhất trong 24 giờ, lưu tối đa 7 ngày, có `/quen`.
> 4. **Không giới hạn số tin mỗi ngày** (người dùng trả tiền key của họ). Thay vào đó: mỗi người chỉ có **1 lần gọi AI chạy cùng lúc**, nhắn tiếp khi đang chờ thì bot nhắc đợi. Cách này chặn lỗi lặp mà không làm phiền người dùng.
> 5. (a): từ chối nhẹ nhàng câu ngoài lề, vẫn trả lời ngắn lời khuyên về mục tiêu.
> 6. Người chưa có key dùng như MVP: tin sáng, tin tối, nút bấm, lệnh nhanh. Nhắn chữ thì nhận hướng dẫn nhập key trên web.

## 9. Nhật ký thực hiện

### 2026-12-06: code xong (bước 1 đến 10), chờ migration và deploy

**Đã làm:**

| Phần | File |
|---|---|
| Migration: `chat_messages`, `chat_proposals`, cột `users.chat_busy_until` | `drizzle/0005_chat_ai.sql`, `db/schema.ts` |
| Dựng provider từ key người dùng, web và bot dùng chung | `ai/providers/from-user-key.ts` |
| Khuôn JSON của AI (một dạng op phẳng, trường không dùng để null) | `ai/chat-schema.ts` |
| Prompt `chat.v1` | `prompts/chat.v1.ts` |
| Ngữ cảnh có mã ngắn G1, G1.T3, B1, H1 | `chat/context.ts` |
| Áp ops lên bản sao, kiểm tra bằng schema của web, soạn dòng xem trước | `chat/apply-ops.ts` |
| Gọi AI có giới hạn 45 giây và thử lại bằng `json_object` cho cổng riêng | `chat/ask.ts` |
| Luồng chat, nút Áp dụng / Hủy, lệnh nhanh | `bot/chat.ts`, `bot/chat-commands.ts`, `bot/bot.ts` |
| Repo (Drizzle và bản giả) | `bot/chat-repo.ts`, `db/chat-repo.ts`, `bot/fake-chat-repo.ts` |
| Webhook dùng `after()`, `maxDuration = 60`; tick mỗi phút xóa tin chat cũ hơn 7 ngày | `app/api/telegram/webhook/route.ts`, `app/api/cron/tick/route.ts` |
| Nút `a:<uuid>:y/n` (40 byte) | `lib/callback-data.ts` |
| Eval 24 câu mẫu, smoke trên DB thật | `scripts/eval-chat.ts`, `tests/fixtures/chat/cases.json`, `scripts/smoke-chat.ts` |

**Kiểm tra:**
- 227 test qua (thêm test `apply-ops`, luồng chat với AI giả, nút đề xuất). Typecheck, lint, format đều xanh.
- `npm run eval:chat` trên cổng của chủ dự án: **24/24 câu đạt** (một số câu phải chạy lại vì cổng trả 429 và 502, không phải lỗi hiểu sai). Thời gian trả lời thường từ 3 đến 13 giây.
- Sau eval, sửa prompt: AI từng nhắc mã "B1" trong câu trả lời. Đã thêm quy tắc gọi bằng tên. Chạy lại 4 câu liên quan đều đúng.

**Khác kế hoạch:**
- Lưu thay đổi theo đúng cách web đang làm: gọi lần lượt `saveProfile`, `saveGoals`, `saveTasks`, `saveBlocks`, `saveHabits`, mỗi hàm một giao dịch riêng, chứ không gói tất cả trong một giao dịch.
- Kiểm tra "dữ liệu đổi giữa chừng": mỗi mã (G1, B1, H1...) được ghi lại nó trỏ vào thứ gì lúc xem trước. Khi bấm Áp dụng, nếu mã nào trỏ sang thứ khác thì không lưu. Thay đổi không liên quan (ví dụ tick việc buổi sáng) không làm hỏng đề xuất.
- Không có thao tác "đánh dấu việc xong" qua chat: bot hướng dẫn bấm nút trong tin sáng hoặc tin tối, để số liệu tick không bị lệch.

**DB thật (2026-12-06):** chủ dự án đã chạy migration. `smoke-chat.ts` đạt tất cả các bước: chống trùng, khóa, áp dụng đủ loại thay đổi, bấm lặp, dữ liệu đổi giữa chừng, xóa tin cũ. Lần chạy đầu hỏng ở bước xóa tin cũ: đồng hồ máy chủ dự án chậm hơn Supabase khoảng 41 giây, còn script lại xóa theo giờ máy. Đã sửa script để dùng tin cũ 8 ngày với mốc 7 ngày như cron.

**Còn lại (👤):**
1. ~~Chạy migration và `smoke-chat.ts`~~ (xong).
2. Push để Vercel deploy. **Phải chạy migration trước**, vì code mới đọc cột `users.chat_busy_until`.
3. Thử thật trên Telegram ít nhất 20 câu, kiểm tra web hiện đúng thay đổi.
