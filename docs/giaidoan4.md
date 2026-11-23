# Giai đoạn 4: Tin tối và chốt ngày

> Trạng thái: **CODE XONG, ĐÃ DEPLOY (`23ca219`). Chờ kiểm tra lúc 06:30 ngày 24/11.** Đã duyệt ngày 2026-11-23 (câu trả lời ở cuối mục 8). Nhật ký ở mục 9. Kế hoạch gốc: mục 7 của [05-lo-trinh.md](05-lo-trinh.md).
> Thời gian dự kiến: khoảng 1,5 tuần, 20 giờ làm. Khi bắt đầu, nhật ký ghi ở **mục 9** cuối file.
> Quy tắc sản phẩm: mục 8 file 01 (Tin 2, Khóa tin). Khuôn tin: mục 9 file 02. Quy ước bot: mục 10 file 03.

## 1. Mục tiêu

**Khép vòng một ngày: sáng nhận 3 việc → tối nhận tin chốt ngày để báo Xong, Hoãn hoặc Bỏ cho từng việc và tick thói quen → sáng hôm sau tin mới đến, tin cũ tự khóa, dữ liệu trong DB sạch.**

Đây là mảnh cuối của MVP trước khi mời người thử (giai đoạn 5).

### Hoàn thành khi
- [ ] Đúng giờ tin tối (khung 30 phút như tin sáng), bot gửi tin **"Chốt ngày"**: tổng kết "xong x/3", mỗi việc có hàng nút **Xong, Hoãn, Bỏ**, và một hàng nút thói quen.
- [ ] Tin tối gửi đi thì **tin sáng bị khóa**: bỏ nút, thêm dòng "Tin sáng đã chốt. Hãy cập nhật ở tin tối." Bấm vào nút cũ (nếu Telegram còn giữ) thì nhận thông báo ngắn và dữ liệu không đổi.
- [ ] Tin sáng hôm sau gửi đi thì **tin tối hôm trước bị khóa**. Việc chưa ai bấm được ghi **`unknown` ("chưa rõ")**, không bao giờ ghi `dropped`.
- [ ] **Hoãn** làm việc đó được ưu tiên hơn vào hôm sau. **Xong** trừ số phút trong lộ trình, như nút tick buổi sáng.
- [ ] Thói quen có giờ **sau giờ tin tối** không hỏi ở tin tối, mà hỏi ở **tin sáng hôm sau**. Chuỗi ngủ dậy chỉ có một nút **"Dậy đúng giờ"**.
- [ ] Bấm hai lần, bấm tin đã khóa, người lạ bấm, bấm nút của ngày khác: đều xử lý đúng, có test.
- [ ] Một vòng thật sáng, tối, sáng hôm sau chạy đúng trên Telegram của chủ dự án. DB sạch (không còn `pending` của ngày đã qua).
- [ ] Test, lint, typecheck, build, CI xanh.

### Không làm trong giai đoạn này
Nhắc thêm ngoài 2 tin (mục 10 file 03), báo "một phần" (sau MVP), tự tạo tiếp lộ trình hằng tuần, mở khóa thói quen theo mức giữ vững (sau MVP).

## 2. Đã có sẵn

| Phần | Ở đâu |
|---|---|
| Giờ tin tối trong hồ sơ, `daily_plans.evening_message_id`, `evening_sent_at` | `profiles`, `daily_plans` |
| Trạng thái việc trong ngày `pending, done, postponed, dropped, unknown` | `plan_items.status` |
| Trạng thái thói quen `done, unknown`, bảng `habit_logs` | `habit_logs` |
| `tasks.postpone_count` đã được tính điểm (5 điểm mỗi lần, tối đa 15) | `planner/scoring.ts` |
| Đồng hồ mỗi phút, cửa sổ 30 phút, chống gửi trùng | `/api/cron/tick`, `bot/morning.ts` |
| Nút mang trạng thái đích (bấm lặp không đảo), sửa tin tại chỗ, trả lời sớm | `lib/callback-data.ts`, `bot/task-callback.ts` |
| Từ chối tin đã khóa (`copy.locked`), kiểm tra người bấm và ngày | `bot/task-callback.ts` |
| Lớp kênh có `removeButtons` | `channels/telegram.ts` |

**Không cần migration**, trừ khi câu hỏi 1 ở mục 8 chọn phương án cần thêm cột.

## 3. Thiết kế

### 3.1 Vòng đời của một ngày (`daily_plans`)

```
 06:30  tin sáng gửi ──► plan: sent, morning_message_id
          │  bấm "Xong việc n" (như hiện nay)
 21:30  tin tối gửi  ──► evening_message_id được ghi
          │  ├─ khóa tin sáng: bỏ nút, thêm dòng "đã chốt"
          │  └─ bấm Xong / Hoãn / Bỏ, tick thói quen
 06:30  tin sáng hôm sau gửi ──► plan hôm trước: closed
 (hôm sau)  ├─ khóa tin tối
            ├─ việc còn pending → unknown
            └─ thói quen chưa tick → unknown (đã là unknown sẵn)
```

- "Tin sáng đã khóa" = đã có `evening_message_id`. "Cả ngày đã khóa" = `status = closed`. **Không cần thêm trạng thái mới.**
- **Chốt ngày cũ chạy ở mỗi lần tick**, cho mọi kế hoạch có `status = sent` và ngày trước hôm nay (theo múi giờ người dùng). Hôm sau không có tin sáng (ví dụ mất kết nối Telegram) thì ngày cũ vẫn được chốt.

### 3.2 Nút bấm (`callback_data`, tối đa 64 byte)

| Nút | Dữ liệu | Ví dụ |
|---|---|---|
| Việc ở tin sáng (đã có) | `t:YYYYMMDD:n:done/undo` | `t:20261124:2:done` |
| Việc ở tin tối | `e:YYYYMMDD:n:d/p/x/c` (Xong, Hoãn, Bỏ, bỏ chọn) | `e:20261124:2:p` |
| Thói quen | `h:YYYYMMDD:<id habit_log>:d/c` | 47 byte |

- Vẫn theo **trạng thái đích**. Nút đang được chọn hiện "✓ Hoãn việc 2" và mang hành động `c` (bỏ chọn về `pending`). Bấm lặp không đảo hai lần.
- Xong ở tin tối dùng chung logic trừ phút với tin sáng (`setItemDone`).
- **Hoãn**: vào trạng thái hoãn thì `postpone_count + 1`, rời trạng thái hoãn thì `− 1`. Như vậy đổi ý cũng không cộng dồn sai.

### 3.3 Tin tối (`copy/evening-message.ts`, hàm thuần dùng chung với web)

```
Chốt ngày · Thứ ba 24/11
Hôm nay bạn xong 1/3 việc. Cập nhật nốt các việc còn lại bên dưới.

① 06:40–07:10 · Học 20 từ vựng…            [Đã xong]
② 11:40–12:25 · Phân tích bài mẫu…          [Chưa báo]
③ 12:35–14:15 · Viết bản nháp chương 3      [Hoãn sang mai]

Thói quen hôm nay: ✓ Đọc sách · Dậy đúng giờ
Hỏi ở tin sáng mai: Thiền 22:30

[ ✓ Xong việc 1 ][ Hoãn việc 1 ][ Bỏ việc 1 ]
[ Xong việc 2 ][ Hoãn việc 2 ][ Bỏ việc 2 ]
[ Xong việc 3 ][ ✓ Hoãn việc 3 ][ Bỏ việc 3 ]
[ ✓ Đọc sách ][ Dậy đúng giờ ]
```
- Xong cả 3 thì thêm một dòng chúc mừng, giống tin sáng.
- Không có việc nào và không có thói quen nào thì **không gửi** tin tối (câu hỏi 3).

### 3.4 Thói quen
- **Hỏi ở tin tối:**
  - Thói quen của hôm nay có giờ ≤ giờ tin tối, hoặc không có giờ.
  - Chuỗi ngủ dậy hiện nút **"Dậy đúng giờ"**.
- **Hỏi ở tin sáng hôm sau:** thói quen có giờ **sau** giờ tin tối. Tin sáng thêm một hàng "Hôm qua:" với nút cho các thói quen đó, nút theo ngày **hôm qua**.
- Khi gửi tin thì tạo sẵn dòng `habit_logs` (trạng thái `unknown`) cho các thói quen được hỏi. Nút trỏ thẳng tới dòng đó.

### 3.5 Khóa tin
- **Gửi tin tối xong:** `removeButtons` cho tin sáng, đồng thời sửa chữ để thêm dòng chân "Tin sáng đã chốt. Hãy cập nhật ở tin tối." (mục 9 file 02).
- **Chốt ngày cũ:** làm tương tự cho tin tối, với dòng "Tin tối đã chốt."
- Trên Telegram, người dùng vẫn có thể bấm nút trên bản tin cũ còn lưu ở máy. Máy chủ luôn kiểm tra lại và trả lời "Tin … đã chốt", không đổi dữ liệu.

## 4. Các bước thực hiện

| Bước | Việc | Giờ |
|---|---|---|
| 1 | `lib/callback-data.ts`: thêm `e:` và `h:`, kèm test (64 byte, dữ liệu sai) | 1 |
| 2 | `copy/evening-message.ts`: tin tối và tin đã khóa, thẻ trạng thái, dòng thói quen. Tin sáng thêm hàng "Hôm qua:" và chữ khi đã khóa. Test | 3 |
| 3 | `PlanRepo` thêm: `findUsersDueForEvening`, `loadEveningView`, `setEveningMessage`, `setItemStatus` (Xong, Hoãn, Bỏ, bỏ chọn, kèm `postpone_count`), `ensureHabitLogs`, `setHabitLog`, `findPlansToClose`, `closePlan`. Bản Drizzle và bản giả để test | 5 |
| 4 | `bot/evening.ts`: gửi tin tối (ghi DB trước, gửi sau; lỗi thì thử lại trong cửa sổ 30 phút), rồi khóa tin sáng | 2 |
| 5 | `bot/close-day.ts`: chốt ngày cũ ở mỗi lần tick (pending → unknown, khóa tin tối, `status = closed`) | 2 |
| 6 | `bot/evening-callback.ts` và `habit-callback.ts`, nối vào `bot.ts`. Kiểm tra chủ tin, ngày, tin còn hiệu lực. Trả lời sớm rồi sửa tin. Test luồng | 3 |
| 7 | `/api/cron/tick` chạy theo thứ tự: chốt ngày cũ → tin sáng → tin tối. Test thứ tự và không gửi trùng | 1 |
| 8 | Web: khung xem trước có nút chuyển **Tin sáng / Tin tối**, dùng cùng hàm soạn tin | 1,5 |
| 9 | Kiểm tra trên DB thật (`smoke-db.ts`) thêm vòng đủ ngày. Chạy thật một vòng trên Telegram (dời giờ tin tối để thử ngay như giai đoạn 1) | 1,5 |

## 5. Kiểm thử bắt buộc
- **Luồng đủ ngày** (bản giả, không cần mạng):
  - Sáng gửi rồi tối gửi, tin sáng bị khóa.
  - Bấm Xong, Hoãn, Bỏ, bỏ chọn. Hôm sau tick: tin tối bị khóa, việc pending thành unknown, kế hoạch `closed`.
- **Bấm lặp:** cùng một nút hai lần thì không đổi gì thêm. `postpone_count` không cộng dồn khi đổi Hoãn → Xong → Hoãn.
- **Từ chối:** nút tin sáng sau khi tin tối đã gửi, nút tin tối sau khi ngày đã chốt, người lạ bấm, nút của ngày khác, dữ liệu nút sai.
- **Thói quen:** hỏi đúng tối hay sáng mai theo giờ; chuỗi ngủ dậy chỉ một nút; tick lặp không đổi.
- **Cron:** đến giờ tin tối nhưng chưa có kế hoạch sáng thì không gửi. Hai lần tick trong cùng phút chỉ gửi một tin. Quá cửa sổ 30 phút thì không gửi.
- **Múi giờ:** chốt ngày dùng ngày theo múi giờ người dùng, không dùng ngày của máy chủ.

## 6. Việc bạn cần làm (👤)

| Khi nào | Việc |
|---|---|
| Trước khi làm | Trả lời mục 8 |
| Cuối giai đoạn | Thử một vòng thật: mình tạm dời giờ tin tối để bạn nhận ngay, bạn bấm thử các nút. Sáng hôm sau xem tin tối hôm trước đã khóa chưa |

## 7. Rủi ro và cách xử lý

| Rủi ro | Cách xử lý |
|---|---|
| Khóa nhầm: tin sáng hôm sau gửi lỗi nên ngày cũ không chốt | Chốt ngày cũ chạy **độc lập** ở mỗi lần tick, không phụ thuộc tin sáng có gửi được hay không |
| Telegram không cho sửa tin quá cũ (sau 48 giờ) | Bắt lỗi khi sửa tin. Nếu không sửa được thì chỉ ghi log, vì máy chủ vẫn từ chối các lần bấm |
| `postpone_count` sai khi người dùng đổi ý nhiều lần | Chỉ tăng hoặc giảm khi trạng thái **thật sự đổi** vào hoặc ra khỏi "Hoãn", trong một giao dịch có khóa dòng. Có test |
| Tin tối quá dài (3 hàng nút việc cộng thói quen) | Tối đa 3 việc và 3 thói quen (mục 10 file 03), vẫn trong giới hạn Telegram |
| Thứ tự trong một lần tick (chốt cũ, sáng, tối) gây gửi nhầm | Thứ tự cố định, có test |

## 8. Điểm cần bạn chốt

1. **"Bỏ" nghĩa là gì?**
   - **(a)** Bỏ **cho hôm nay**: việc vẫn nằm trong lộ trình, mai bot có thể chọn lại (không tăng ưu tiên như Hoãn).
   - **(b)** Bỏ **hẳn khỏi lộ trình**: việc chuyển sang `dropped`, không bao giờ được chọn nữa, nhưng vẫn khôi phục được trên web.
   - *Đề xuất: (b).* Như vậy ba nút có ý nghĩa rõ: Xong = làm rồi, Hoãn = làm sau (ưu tiên hơn), Bỏ = không làm việc này nữa. Phương án (a) gần giống Hoãn nên dễ gây bối rối.
2. **Thói quen sau giờ tin tối** hỏi ở tin sáng hôm sau như tài liệu (thêm hàng "Hôm qua:" vào tin sáng)? *Đề xuất: có.*
3. **Ngày không có việc nào và không có thói quen** thì **không gửi** tin tối? *Đề xuất: có.* Nếu có thói quen thì vẫn gửi để tick.
4. **Web có thêm xem trước tin tối** (nút chuyển Tin sáng / Tin tối trong khung Telegram)? *Đề xuất: có*, khoảng 1,5 giờ.

> **Đã chốt 2026-11-23:** 1b (Bỏ = bỏ hẳn khỏi lộ trình, khôi phục được trên web) · 2 có · 3 có · 4 có.
>
> **Hệ quả của 1b:**
> - Việc bị bỏ có `tasks.status = dropped`. Bộ xếp việc không chọn lại việc đó.
> - Web hiện việc bị bỏ trong mục **"Đã bỏ (n)"** của danh sách việc, có nút **Khôi phục**.
> - Bỏ chọn "Bỏ" ngay trong tin tối (trước khi ngày bị chốt) thì việc trở lại như cũ.
>
> **Làm rõ thêm khi thiết kế (theo mục 8 file 01: tin tối giữ nút đến khi tin sáng hôm sau gửi đi):**
> - Ngày cũ **không chốt lúc nửa đêm**. Ngày cũ được chốt khi: tin sáng hôm nay đã gửi; hoặc đã qua khung 30 phút của giờ tin sáng hôm nay; hoặc ngày đó cũ hơn hôm qua.
> - "Tin sáng đã khóa" tính theo `evening_sent_at`, kể cả ngày không gửi tin tối vì không có gì để hỏi.

## 9. Nhật ký thực hiện

### 2026-11-23: code xong, đã deploy (`23ca219`), chờ kiểm tra sáng 24/11

**Đã làm (bước 1 đến 8):**

| Phần | File |
|---|---|
| Nút `e:` (Xong, Hoãn, Bỏ, bỏ chọn) và `h:` (thói quen, 49 byte) | `lib/callback-data.ts` |
| Tin tối, thẻ trạng thái, hàng nút. Tin sáng thêm "Thói quen hôm qua" và dạng đã khóa | `copy/evening-message.ts`, `copy/morning-message.ts` |
| Đổi trạng thái việc dùng chung một hàm (trừ phút, đếm hoãn, bỏ hẳn) | `bot/item-transition.ts` |
| Repo thêm các hàm tin tối, thói quen, chốt ngày (bản Drizzle và bản giả) | `db/plan-repo.ts`, `bot/fake-repo.ts` |
| Gửi tin tối, khóa tin sáng | `bot/evening.ts` |
| Chốt ngày cũ | `bot/close-day.ts` |
| Một hàm xử lý cho cả 3 loại nút (thay `task-callback.ts`) | `bot/callback.ts` |
| Mỗi phút: tin sáng → chốt ngày cũ → tin tối | `bot/tick.ts` |
| Web: mục "Đã bỏ (n)" có nút Khôi phục; xem trước Tin sáng / Tin tối | `app/setup/*` |
| Script: `set-message-time.ts` (thay `set-morning-time.ts`), `inspect-today.ts` hiện tin tối và thói quen | `scripts/` |

**Kiểm tra:**
- 187 test qua (thêm luồng đủ ngày trên bản giả: gửi đúng giờ, không gửi trùng, khóa tin, bấm lặp, đếm hoãn, Bỏ rồi hôm sau không xếp lại, người lạ, ngày khác, chốt ngày, thói quen hỏi sáng hôm sau). Typecheck, lint, format, build, CI đều xanh.
- `smoke-db.ts` trên Supabase thật: 38/38 bước, gồm cả tin tối, thói quen, hoãn, bỏ, chốt ngày.
- `smoke-setup.ts`: thêm bước lưu việc đã bỏ và khôi phục.

**Chạy thật:**
- 21:59 tạm đặt giờ tin sáng của chủ dự án. Tin sáng gửi đi, và vì giờ tin tối 21:30 còn trong khung 30 phút nên tin tối gửi ngay trong cùng lượt. Tin sáng bị khóa, 2 thói quen được hỏi. Sau đó đặt lại giờ tin sáng 06:30.
- Chủ dự án: "nhận được tin nhắn tối rồi, khá ổn".

**Khác kế hoạch:**
- Thứ tự mỗi phút đổi thành **tin sáng → chốt ngày cũ → tin tối** (kế hoạch ghi chốt trước). Như vậy ngày cũ được chốt ngay trong phút tin sáng hôm sau đi, không phải chờ thêm 1 phút.
- Hôm trước không gửi được tin tối, hoặc bỏ qua vì không có gì để hỏi, thì khi chốt ngày chỉ bỏ nút ở tin sáng.

**Còn lại:** 06:30 ngày 24/11 kiểm tra tin tối 23/11 đã khóa và không còn `pending` (`npx tsx scripts/inspect-today.ts <email> 2026-11-23`).
