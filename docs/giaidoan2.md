# Giai đoạn 2: Web thiết lập

> Trạng thái: **ĐANG LÀM. Đã duyệt ngày 2026-11-23** (các điểm đã chốt nằm ở cuối mục 8). Kế hoạch gốc: mục 5 của [05-lo-trinh.md](05-lo-trinh.md).
> Thời gian dự kiến: 2 tuần, khoảng 30 giờ. Khi bắt đầu làm, nhật ký ghi ở **mục 9** cuối file.
> Giao diện theo [02-style-ui-ux.md](02-style-ui-ux.md) và bản mô phỏng: https://claude.ai/artifact/CYT37tEL9j7G3GPhANK1Fk

## 1. Mục tiêu

**Một người lạ vào web, tự đăng nhập và thiết lập xong từ đầu đến cuối mà không cần bạn chỉ dẫn. Sáng hôm sau, người đó nhận tin 3 việc đúng theo dữ liệu đã nhập.**

Đây là bước thay file `seed-me.json` bằng giao diện thật. Bộ xếp việc, tin sáng, nút tick và đồng hồ mỗi phút từ giai đoạn 1 giữ nguyên, không sửa.

### Hoàn thành khi
- [ ] Đăng nhập bằng email (magic link). Trang thiết lập chỉ người đã đăng nhập mới vào được.
- [ ] Đủ 4 bước: **Hồ sơ → Mục tiêu (kèm danh sách việc) → Lịch tuần → Thói quen và kết nối**, có lưu vào DB.
- [ ] Liên kết Telegram bằng mã, không còn phải nhắn `/id` và điền tay.
- [ ] Khung xem trước tin nhắn bên phải **dùng chung hàm** với bot thật, và cập nhật ngay khi sửa form.
- [ ] Tài khoản bạn đang dùng (tạo bằng `seed-me.json`) đăng nhập vào **giữ nguyên dữ liệu**.
- [ ] Một người lạ thử từ đầu đến cuối và nhận được tin sáng.
- [ ] Test, lint, typecheck, build và CI đều xanh.

### Không làm trong giai đoạn này
- Dán danh sách việc và nút "Tạo bằng AI" (giai đoạn 3).
- Tin tối, Hoãn, Bỏ, khóa tin (giai đoạn 4).
- Nhập file Excel hoặc Notion, Zalo, nhiều hơn 3 mục tiêu.

## 2. Bức tranh tổng thể

```
 Trình duyệt                             Máy chủ (Vercel, Tokyo)                 Supabase
 ───────────                             ───────────────────────                 ────────
 /login ── nhập email ─────────────────► Supabase Auth gửi magic link ─────────► auth.users
 /auth/callback ◄── bấm link trong mail ─ đổi mã lấy phiên (cookie)
 /setup (4 bước)                         proxy.ts: làm mới phiên mỗi request
   Form ──── Server Action ────────────► kiểm tra Zod ─► Drizzle ──────────────► bảng của mình (RLS chặn trình duyệt)
   Xem trước ◄─ planner + renderMorningMessage chạy NGAY TRONG TRÌNH DUYỆT (code thuần, không cần mạng)
   "Kết nối Telegram" ─► tạo mã 6 ký tự ─► người dùng bấm t.me/<bot>?start=MÃ ─► bot ghi telegram_chat_id
```

Nguyên tắc:
- **Trình duyệt không đọc DB trực tiếp.** RLS đã chặn từ giai đoạn 0; mọi thứ đi qua Server Action hoặc route của Next.
- **Xem trước chạy trong trình duyệt.** Planner là code thuần nên chạy được ngay trong trình duyệt, gõ tới đâu tin đổi tới đó, không chờ máy chủ.
- **Next 16 khác bản cũ** (đã đọc trong `node_modules/next/dist/docs`):
  - `middleware` đổi tên thành `proxy.ts`.
  - Khi bật `cacheComponents`, phần đọc phiên đăng nhập phải nằm trong `<Suspense>`.
  - Không khai báo `runtime` trong route.

## 3. Các bước thực hiện

### Bước 0. Chuẩn bị (khoảng 1 giờ)
- Chốt các điểm ở mục 8.
- 👤 Trong Supabase → **Authentication**:
  - Bật đăng nhập bằng Email (magic link).
  - Thêm địa chỉ chuyển về: `http://localhost:3000/auth/callback` và `https://assistanthabitai.vercel.app/auth/callback`.
- 👤 Thêm biến môi trường lên Vercel và vào `.env`: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (lấy ở Supabase → Connect → Framework → Next.js).
- Đọc kỹ tài liệu Next 16 về `proxy`, `forms`, `server-actions`, `authentication-with-cache-components` trước khi viết code.

### Bước 1. Đăng nhập (khoảng 3 giờ)
- Cài `@supabase/ssr` và `@supabase/supabase-js`.
- Trang `/login`: một ô email và nút "Gửi link đăng nhập". Sau khi gửi hiện "Mở email và bấm link để vào. Link có hạn 1 giờ."
- `/auth/callback`: đổi mã lấy phiên, rồi chuyển về `/setup`.
- `src/proxy.ts`: làm mới phiên. Chưa đăng nhập mà vào `/setup` thì chuyển về `/login`.
- Lớp truy cập dữ liệu `src/server/session.ts` (`getCurrentUser()`): đọc phiên, rồi tìm hoặc tạo dòng `users` tương ứng.
- Nút đăng xuất.

### Bước 2. Nối người dùng đăng nhập với dữ liệu sẵn có (khoảng 1,5 giờ)
- Migration `0003`: thêm `users.auth_user_id` (uuid, duy nhất).
- Lần đăng nhập đầu, tìm dòng `users` theo `auth_user_id`:
  - Không có, nhưng có dòng cùng **email** (như tài khoản tạo bằng `seed-me.json`) → gắn `auth_user_id` vào dòng đó. Dữ liệu giữ nguyên.
  - Không có gì → tạo dòng mới.
- Giữ nguyên `users.id`, nên không phải đổi khóa ở 10 bảng khác.

### Bước 3. Nền giao diện (khoảng 3 giờ)
- Token màu sáng và tối đúng tên trong file 02, dùng CSS variables, và cho Tailwind trỏ vào các biến này.
- Font Lexend và Be Vietnam Pro qua `next/font/google`.
- Component nền: `Button`, `Field`, `Chip`, `Tip`, `ProgressBar`, `ProgressRing`, `Stepper`.
- Khung trang: đầu trang (logo, tên, ngày hôm nay), 2 cột trên máy tính (cột phải 380px, dính khi cuộn), 1 cột khi màn hình hẹp hơn 900px.
- Chuyển động theo mục 7 file 02, tắt hết khi người dùng bật `prefers-reduced-motion`.
- Trang chủ `/`: giới thiệu một dòng và nút "Bắt đầu thiết lập", thay trang mẫu của Next.

### Bước 4. Bước 1 của form: Hồ sơ (khoảng 2 giờ)
- Các trường: múi giờ (mặc định Asia/Ho_Chi_Minh), giờ thức, giờ ngủ, giờ nhận tin sáng, giờ tin tối, khung giờ tập trung (từ, đến), độ dài phiên (25, 50, 90).
- Kiểm tra bằng Zod ở máy chủ, lỗi hiện ngay dưới ô (ví dụ "Giờ ngủ phải khác giờ thức.").
- Lưu bằng Server Action, nút "Lưu và tiếp".

### Bước 5. Bước 2: Mục tiêu và danh sách việc (khoảng 5 giờ)
- 3 thẻ mục tiêu đang chạy (`GoalCard`): tên, hạn chót, trình độ hiện tại, mức ưu tiên 1 đến 3, dải màu `--g1` đến `--g3`. Mục tiêu thứ tư trở đi vào **danh sách chờ**. Đưa một mục tiêu lên chạy thì phải tạm dừng hoặc hoàn thành một mục tiêu khác.
- Mỗi thẻ có khối "x/y việc xong", "Tiếp theo: …", thanh tiến độ và nút "Xem và chỉnh danh sách việc".
- Màn danh sách việc (`TaskRow`):
  - Sửa tên và số phút tại chỗ.
  - Tick, xóa (xóa mềm), thêm việc (Enter để thêm).
  - Nút ⤒ đẩy lên đầu, ↑ ↓ dời một bậc.
  - Việc tiếp theo có nền đào. Việc đã xong bị gạch ngang.
- Sửa số phút thì cập nhật cả `remaining_minutes`, theo tỉ lệ với phần đã làm.

### Bước 6. Bước 3: Lịch tuần (khoảng 6 giờ, phần khó nhất)
- `WeekGrid`: 7 cột T2 đến CN, trục giờ 6h đến 24h, mỗi giờ cao 28px, làm tròn 15 phút.
- Bấm ô trống thì tạo khối 1 giờ. Kéo chuột để tạo khối dài theo độ kéo. Kéo khối để dời. Kéo mép dưới để đổi giờ kết thúc.
- Trên điện thoại: chạm để tạo (kéo ở vùng trống sẽ cuộn trang).
- Bấm khối thì hiện dòng chỉnh bên dưới (thứ, từ, đến, tên, xóa). Delete xóa, Esc bỏ chọn. Dòng chỉnh này cũng là cách dùng bằng bàn phím thay cho kéo thả.
- Hiển thị thêm thói quen (`--habit`) và 3 việc bot xếp cho ngày đang xem (màu theo mục tiêu), chỉ để xem.
- Phần tính toán (làm tròn, chồng khối, kéo) viết thành hàm thuần có test. Component chỉ lo vẽ.

### Bước 7. Bước 4: Thói quen và kết nối (khoảng 4 giờ)
- Tối đa 3 thói quen. Đủ 3 thì nút thêm bị khóa, kèm dòng giải thích.
- Hai thói quen cách nhau dưới 45 phút trong cùng ngày → banner gợi ý gộp. "Ngủ" và "dậy" luôn được gợi ý gộp, và khi gộp thì dùng chung giờ với giờ ngủ, giờ thức ở bước 1, kèm dòng "Ngủ n giờ" (cảnh báo nếu dưới 7 giờ).
- Thói quen có giờ sau giờ tin tối → cảnh báo, kèm nút "Dời tin tối sang hh:mm".
- **Kết nối Telegram:**
  - Nút "Tạo mã liên kết" tạo mã 6 ký tự, hết hạn sau 15 phút, lưu trong `users.telegram_link_code`.
  - Kèm nút mở `https://t.me/<bot>?start=<MÃ>` để người dùng chỉ cần bấm Start.
  - Bot xử lý `/start <MÃ>`: mã đúng và còn hạn thì ghi `telegram_chat_id`, trả lời "Đã kết nối".
  - Nút "Ngắt kết nối".
- **API key (tùy chọn, không bắt buộc để xong thiết lập):**
  - Chọn nhà cung cấp và dán key. Key được mã hóa AES-256-GCM bằng `KEY_ENCRYPTION_SECRET` trước khi lưu, và không bao giờ trả về trình duyệt (chỉ hiện 4 ký tự cuối).
  - Gọi thử một lệnh nhỏ (liệt kê model) để biết key dùng được. Lỗi hiện bằng câu dễ hiểu (đã có trong `src/copy/ai-errors.ts`).
  - Phạm vi nhà cung cấp chờ chốt ở mục 8.

### Bước 8. Cột phải: xem trước và độ đầy đủ (khoảng 3 giờ)
- **Thẻ độ đầy đủ dữ liệu:** vòng tiến độ cam, "x% dữ liệu đã đủ" và một dòng gợi ý việc nên làm tiếp. Không chặn người dùng.
- **Dải 7 ngày:** chọn ngày để xem trước, ngày đang chọn phóng to 14%.
- **Khung Telegram giả lập (`TelegramPreview`):** chạy `buildDailyPlan` và `renderMorningMessage` ngay trong trình duyệt, dùng **đúng code của bot**. Gõ tới đâu tin đổi tới đó. Nút giả lập bấm "Xong việc" như thật.

### Bước 9. Tài khoản và quyền riêng tư (khoảng 1,5 giờ)
- Nút "Xóa toàn bộ dữ liệu của tôi" (quy ước ở mục 9 file 03). Phải xác nhận lại, rồi xóa sạch kể cả lịch sử.
- Ngắt kết nối Telegram và xóa API key.

### Bước 10. Kiểm thử, deploy, người lạ thử (khoảng 3 giờ)
- Test cho hàm thuần: kiểm tra form, mã hóa key, mã liên kết, lưới tuần, gợi ý gộp thói quen, độ đầy đủ.
- Test luồng `/start <MÃ>` với bản giả, giống cách test nút tick.
- `scripts/smoke-db.ts` mở rộng để kiểm tra luồng ghi của web.
- Deploy. 👤 Nhờ một người bạn tự thiết lập từ đầu (bạn chỉ quan sát, không hướng dẫn) và ghi lại chỗ họ vướng.

## 4. Lịch làm gợi ý

| Tuần | Việc | Giờ |
|---|---|---|
| Tuần 1 | Bước 0 đến 5: đăng nhập, nối dữ liệu, nền giao diện, hồ sơ, mục tiêu và danh sách việc | khoảng 15 giờ |
| Tuần 2 | Bước 6 đến 10: lịch tuần, thói quen và kết nối, xem trước, tài khoản, thử với người lạ | khoảng 17 giờ |

## 5. File dự kiến

```
src/proxy.ts                         làm mới phiên, chặn /setup khi chưa đăng nhập
src/app/login/page.tsx               trang đăng nhập
src/app/auth/callback/route.ts       nhận magic link
src/app/setup/                       4 bước + cột phải
src/components/                      Button, Field, Stepper, GoalCard, TaskRow, WeekGrid, TelegramPreview…
src/server/session.ts                getCurrentUser (chỉ chạy ở máy chủ)
src/server/actions/                  Server Action cho từng bước (kiểm tra Zod ở biên)
src/lib/crypto.ts                    mã hóa và giải mã API key
src/lib/week-grid.ts                 tính toán lưới tuần (hàm thuần, có test)
src/copy/web.ts                      chuỗi giao diện tiếng Việt
drizzle/0003_*.sql                   users.auth_user_id
```

## 6. Việc bạn cần làm (👤)

| Khi nào | Việc |
|---|---|
| Đầu giai đoạn | Trả lời mục 8 |
| Đầu giai đoạn | Bật Email Auth và thêm địa chỉ chuyển về trên Supabase. Thêm 2 biến `NEXT_PUBLIC_SUPABASE_*` lên Vercel và vào `.env` |
| Khi làm bước 7 | Thêm `KEY_ENCRYPTION_SECRET` lên Vercel (nếu giữ phần API key) |
| Cuối giai đoạn | Nhờ một người bạn thử thiết lập, và báo lại chỗ họ vướng |

## 7. Rủi ro và cách xử lý

| Rủi ro | Cách xử lý |
|---|---|
| Lưới tuần kéo thả tốn thời gian nhất, dễ lỗi trên điện thoại | Tách phần tính toán thành hàm thuần có test. Dòng chỉnh bên dưới luôn dùng được, kể cả khi kéo thả lỗi. Nếu trễ: ra bản chỉ có chạm để tạo cộng dòng chỉnh trước, thêm kéo thả sau |
| Supabase gửi email mặc định bị giới hạn (vài email mỗi giờ) | Đủ cho bạn và 1 đến 2 người thử. Có nhiều người thử (giai đoạn 5) thì nối SMTP riêng, ví dụ Resend miễn phí |
| Email magic link vào thư rác | Ghi rõ trên trang đăng nhập: "Không thấy email? Xem thư mục Spam" |
| Next 16 thay đổi so với kiến thức cũ | Đọc tài liệu đi kèm trước mỗi phần; build và test sau mỗi bước |
| Mất dữ liệu tài khoản đang dùng khi chuyển sang đăng nhập | Nối theo email, giữ nguyên `users.id`. Test bằng `smoke-db` trước khi deploy |
| Lộ API key người dùng | Mã hóa, khóa chỉ nằm trên Vercel, không ghi log, không trả về trình duyệt |
| Tin sáng đang chạy hằng ngày bị gián đoạn khi deploy | Migration chỉ thêm cột. Áp migration trước rồi mới deploy code, như giai đoạn 1 |

## 8. Điểm cần bạn chốt trước khi làm

1. **Nhà cung cấp AI cho người dùng** (ảnh hưởng phần API key ở bước 7):
   - **(a)** Chỉ Claude, như tài liệu ban đầu.
   - **(b)** Claude và OpenAI chính hãng, không cho tự nhập địa chỉ.
   - **(c)** Như (b), thêm "địa chỉ riêng" cho cổng bên thứ ba như modelapi.vn của bạn. Cách này cần chặn địa chỉ nội bộ và cảnh báo rằng cổng nhìn thấy key.
   - **(d)** Dời toàn bộ phần API key sang giai đoạn 3, cùng lúc với nút "Tạo bằng AI".
   - *Đề xuất của mình: **(d)**.* Ở giai đoạn 2 chưa có gì dùng tới key, nên dời sang giúp giai đoạn 2 gọn hơn khoảng 2 giờ, và quyết định nhà cung cấp khi đã cần thật.
2. **Đăng nhập:** chỉ magic link như đã chốt, hay thêm **mật khẩu** để người thử khỏi chờ email? *Đề xuất: giữ magic link.*
3. **Lưới tuần:** làm đủ kéo thả ngay (6 giờ), hay bản đơn giản trước (chạm để tạo cộng dòng chỉnh, khoảng 3 giờ) rồi thêm kéo thả khi còn thời gian? *Đề xuất: làm đủ, nhưng làm dòng chỉnh trước để luôn có đường dùng.*
4. **Người thử ở bước 10:** bạn đã có ai chưa? Họ cần dùng Telegram.

> **Đã chốt 2026-11-23:**
> 1. **Hỗ trợ cả 3 kiểu API key**, người dùng tự chọn: Claude, OpenAI chính hãng, và cổng tương thích OpenAI (tự nhập địa chỉ, ví dụ modelapi.vn). Làm ngay ở giai đoạn 2. Cổng riêng phải dùng `https`, chặn địa chỉ nội bộ (chống SSRF), và có cảnh báo rằng cổng nhìn thấy key và nội dung gửi đi. Migration thêm `llm_keys.base_url` và `llm_keys.model`.
> 2. Chỉ đăng nhập bằng magic link.
> 3. Làm đủ lưới tuần kéo thả, làm dòng chỉnh trước.
> 4. Chủ dự án tự thử với **một email khác** (tài khoản mới) để đóng vai người lạ. Thử với người thật để giai đoạn 5.

## 9. Nhật ký thực hiện

### 2026-11-23: viết code bước 1 đến 9

**Kết quả kiểm tra:**

| Kiểm tra | Kết quả |
|---|---|
| `npm test` | **119/119** test qua (14 file). Giai đoạn 2 thêm 33 test: bảo mật 12 (mã hóa key, mã liên kết, chặn địa chỉ nội bộ), lưới tuần, thói quen và độ đầy đủ 13, `/start MÃ` 3, mô hình xem trước 5 |
| `npm run lint`, `typecheck`, `format:check` | Qua |
| `npm run build` | Qua. Có thêm `/login`, `/auth/callback`, `/setup` (chạy trước một phần, phần còn lại tải khi có request) và Proxy |
| `npx tsx scripts/smoke-setup.ts` (chạy trên **Supabase thật**) | **21/21 bước đạt**: nối tài khoản theo email, 4 bước lưu, đổi thứ tự ưu tiên, chặn sửa dữ liệu người khác, mã liên kết (sai, đúng, dùng lại, hết hạn), key chỉ lưu bản mã hóa, xóa sạch dữ liệu |
| Chạy bản build ở máy | `/`, `/login`, `/setup` trả 200. **Chưa thử đăng nhập thật**, vì chưa có `NEXT_PUBLIC_SUPABASE_ANON_KEY` |

**Đã làm theo bước:**

| Bước | File |
|---|---|
| 1. Đăng nhập | `src/server/supabase.ts`, `src/proxy.ts`, `src/app/login/` (trang, form, action gửi magic link), `src/app/auth/callback/route.ts`, `src/server/session.ts` |
| 2. Nối dữ liệu | Migration `0003` (`users.auth_user_id`, `llm_keys.base_url`, `llm_keys.model`, đã áp lên DB). `ensureAppUser` trong `src/db/accounts.ts` |
| 3. Nền giao diện | `globals.css` chuyển từ bản mô phỏng (token sáng và tối, chuyển động, giảm chuyển động), font Lexend và Be Vietnam Pro, `Logo`, trang chủ mới |
| 4 đến 7. Bốn bước | `src/app/setup/`: `profile-step`, `goals-step` (thẻ mục tiêu, danh sách chờ, đã hoàn thành, danh sách việc), `week-step` (lưới kéo thả và dòng chỉnh), `habits-step` (thói quen, gợi ý gộp, chuỗi ngủ dậy, cảnh báo sau tin tối, Telegram, API key, tài khoản) |
| 7. Telegram | Mã 6 ký tự có hạn 15 phút, nút mở `t.me/<bot>?start=MÃ`, bot xử lý `/start MÃ`, web tự kiểm tra mỗi 3 giây để biết đã nối |
| 7. API key | Đủ 3 kiểu (Claude, OpenAI, cổng riêng). Gọi thử liệt kê model trước khi lưu, mã hóa AES-256-GCM, chặn địa chỉ nội bộ và cả tên miền trỏ vào địa chỉ nội bộ |
| 8. Cột phải | Thẻ độ đầy đủ, dải 7 ngày, khung Telegram chạy `buildDailyPlan` và `renderMorningMessage` ngay trong trình duyệt, nút tick giả lập, pháo giấy khi xong hết |
| 9. Tài khoản | Đăng xuất. Xóa toàn bộ dữ liệu (phải gõ "XÓA"). Ngắt Telegram, xóa key |
| Thêm | `src/copy/web.ts` (mọi chuỗi giao diện), `src/lib/setup-schemas.ts` (Zod dùng chung), `scripts/smoke-setup.ts` |

**Lỗi gặp và cách sửa:**
- Lint của React báo gọi `Date.now()` trong lúc vẽ (kiểm tra mã hết hạn). Đổi sang một đồng hồ lưu trong state, cập nhật mỗi 10 giây.
- Build lỗi khi thiếu biến Supabase: hàm tạo client kiểm tra biến môi trường trước khi đọc cookie, nên lúc Next chạy trước trang thì bị ném lỗi. Đổi lại thứ tự: đọc cookie trước.
- Ô số phút tự nhảy về 5 khi vừa gõ. Đổi thành để gõ tự do, chỉ chỉnh khi rời khỏi ô.

**Chỗ lệch so với kế hoạch:**
- Người dùng mới đăng nhập được tạo với `users.id` = id của Supabase Auth. Người dùng cũ (tạo bằng script) giữ id cũ và được gắn `auth_user_id`.
- Xóa dữ liệu chỉ xóa dữ liệu của ứng dụng. Tài khoản đăng nhập trên Supabase Auth vẫn còn; đăng nhập lại sẽ bắt đầu trống. Muốn xóa cả tài khoản Auth thì cần service role key, để sau.
- Mỗi người dùng chỉ lưu **một** key. Lưu key mới thì thay key cũ.

**Còn lại:** 👤 cấu hình Supabase Auth và biến môi trường (mục 6), rồi thử đăng nhập thật. Sau đó tự thử bằng email khác (bước 10).
