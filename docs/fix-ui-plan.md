# Kế hoạch sửa UI/UX đợt 1 (giai đoạn 2)

> Trạng thái: **ĐÃ LÀM XONG, chờ chủ dự án xem lại** (2026-11-23). Câu trả lời nằm ở cuối mục 8, nhật ký ở mục 10. Nguồn: [fix_ui.md](fix_ui.md) và 11 ảnh `docs/image*.png`.
> Ước lượng: khoảng 12 đến 14 giờ. Làm xong sẽ ghi nhật ký vào [giaidoan2.md](giaidoan2.md) mục 9.
> Ghi chú 2026-11-23: `fix_ui.md` và các ảnh `image*.png` đã được dọn khỏi `docs/` sau khi sửa xong. Bản cũ vẫn xem được trong lịch sử git (commit `399de1b`).

## 1. Tóm tắt

16 góp ý gom thành 6 nhóm. Phần lớn là lỗi hiển thị và thiếu phản hồi cho người dùng.
Có 2 mục là **tính năng mới**:
- Lịch cách tuần (mục 13): cần sửa DB và bộ xếp việc.
- Popup và thông báo tự làm (mục 6, 7): dùng chung cho cả trang.

| Nhóm | Mục trong fix_ui.md | Ưu tiên |
|---|---|---|
| A. Nền chung: icon, popup, thông báo, ô giờ 24h, ô chọn | 2, 4, 5, 6, 7, 8, 14 | Cao (sửa một lần, dùng cho cả trang) |
| B. Bước 2: thẻ mục tiêu và danh sách việc | 4, 5, 7, 9, 10 | Cao |
| C. Bước 3: lưới tuần | 11, 12, 13 | Cao (13 là tính năng mới) |
| D. Cột phải: khung xem trước Telegram | 3 | Cao |
| E. Đầu trang và bước 4 | 1, 14, 15 | Trung bình |
| F. Một lần bấm gửi 2 request | 16 | Cao (lỗi) |

## 2. Nhóm A: nền chung (làm trước, khoảng 4 giờ)

### A1. Bộ icon thống nhất (mục 4, 5, 8)
- **Nguyên nhân:**
  - Các nút ↑ ↓ ⤒ × đang là **ký tự Unicode**. Trên Windows chúng hiện bằng font emoji nên có màu xanh, tím, lục lộn xộn, và trông mờ, nhỏ (ảnh 4, 8).
  - Hàng nút trong thẻ mục tiêu được phép xuống dòng, nên nút × rớt xuống hàng dưới (ảnh 2, 3).
- **Sửa:**
  - Dùng thư viện icon **Lucide** (`lucide-react`, giấy phép MIT, chỉ tải icon nào được dùng). Các icon: `ChevronsUp`, `ChevronUp`, `ChevronDown`, `X`, `Trash2`, `Check`, `ChevronDown` (cho ô chọn), `Plus`.
  - Tạo component `IconButton`: nền tròn, cỡ 36px (36px cả ở hàng việc, thay vì 32px), nét icon 2,5, màu `--ink`. Bản vô hiệu hóa mờ 35%. Có `aria-label` và `title`.
  - Hàng nút dùng flex **không xuống dòng**, gom vào nhóm bên phải. Trên điện thoại, nhóm nút xuống dòng **cả cụm**, không tách lẻ từng nút.

### A2. Popup xác nhận tự làm (mục 6)
- Thay mọi `window.confirm` (xóa mục tiêu, ngắt Telegram) bằng component `ConfirmDialog`:
  - Thẻ trắng bo 28px trên nền mờ.
  - Tiêu đề, một câu giải thích, nút chính và nút hủy (ví dụ "Xóa mục tiêu" / "Giữ lại").
  - Phím Esc để đóng, focus vào nút hủy khi mở, bấm ra ngoài để đóng.
  - Hiệu ứng bật lên, theo mục 7 file 02.
- Dùng thẻ `<dialog>` của trình duyệt, nên không cần thêm thư viện.

### A3. Thông báo nhỏ (toast) (mục 7)
- Component `Toaster`: viên thuốc nền `--strong`, trượt lên ở góc dưới, tự tắt sau 3 giây. Có `aria-live="polite"` để trình đọc màn hình đọc được.
- Dùng cho:
  - **Thêm mục tiêu thứ 4**: "Đã đủ 3 mục tiêu đang chạy. Mục tiêu mới được thêm vào danh sách chờ." Đồng thời cuộn tới mục tiêu mới và làm nó nháy nhẹ.
  - Lưu thành công hoặc lỗi ở mỗi bước (thay dòng chữ nhỏ cạnh nút Lưu).
  - Đưa lên chạy khi đã đủ 3, nối Telegram xong, lưu key xong.

### A4. Ô nhập giờ 24h tự làm (mục 2, 14)
- **Nguyên nhân:**
  - `<input type="time">` của trình duyệt hiện AM/PM theo ngôn ngữ của Windows. Code không ép được.
  - Ô này có icon đồng hồ chiếm chỗ, nên trong hàng thói quen giờ bị cắt thành "09:00 |" (ảnh 9).
- **Sửa:** component `TimeInput` riêng:
  - Luôn hiện dạng **18:00**.
  - Gõ "1800" hoặc "18" sẽ tự thành "18:00".
  - Kiểm tra hợp lệ khi rời ô.
  - Phím ↑ ↓ cộng trừ 5 phút.
  - Không có icon.
- Áp dụng cho bước 1, lưới tuần (dòng chỉnh) và thói quen.

### A5. Ô chọn (select) (mục 2)
- Bỏ mũi tên mặc định của trình duyệt (`appearance: none`). Thay bằng chevron chỉ xuống tự vẽ, **cách mép phải 16px**, ô chừa 44px bên phải để chữ không đè lên.

## 3. Nhóm B: bước 2 (khoảng 2,5 giờ)

| Mục | Sửa |
|---|---|
| 4, 10. Đầu thẻ mục tiêu | Bố cục mới: `[Ưu tiên 1] ......... [↑][↓] [⋯]`. Menu ⋯ chứa "Chuyển vào chờ", "Đã hoàn thành", "Xóa" (xóa có popup xác nhận). Đầu thẻ gọn, không còn xuống dòng |
| 10. Bo góc thẻ mục tiêu | **8px** theo yêu cầu, đồng thời cập nhật file 02 (xem mục 8 câu hỏi 1) |
| 5. Hàng trong danh sách chờ | Bố cục lưới: tên · "Đưa lên chạy" · "Danh sách việc" · nút xóa tròn, luôn một hàng trên máy tính. Nút "Đưa lên chạy" khi đã đủ 3 thì vẫn bấm được, nhưng hiện thông báo giải thích thay vì bị khóa im lặng |
| 9. Tên việc bị che | Đổi ô tên việc thành ô **tự giãn nhiều dòng**, xuống hàng khi dài. Enter vẫn không xuống dòng mà chuyển sang ô tiếp |
| 8. Nút trong hàng việc | Dùng `IconButton` 36px của A1 |
| 7. Thêm mục tiêu thứ 4 | Thông báo, cuộn tới và làm nháy mục tiêu mới (A3) |

## 4. Nhóm C: bước 3 lưới tuần (khoảng 4 giờ)

| Mục | Sửa |
|---|---|
| 11. Khối việc bot xếp bo góc cố định | Bo góc theo kích thước: `min(10px, 30% chiều cao)`. Khối ngắn không còn thành viên thuốc. Khối thấp hơn 18px thì ẩn số, chỉ để màu (số vẫn có trong tin xem trước) |
| 12. Khối đang chọn | Hiện nút xóa tròn nhỏ ở **góc trên phải** của khối, bấm là xóa. Vẫn giữ phím Delete và dòng chỉnh |
| 13a. Danh sách lịch cố định | Thêm khung **"Lịch cố định trong tuần (n)"** dưới lưới, bấm để mở hoặc đóng. Bên trong liệt kê theo ngày: `T2 · 13:00–17:00 · Học trên trường [Sửa] [Xóa]`. Bấm "Sửa" thì chọn khối đó trên lưới |
| 13b. **Lịch cách tuần** (tính năng mới) | Mỗi khối có thêm ô "Lặp lại": **Mỗi tuần / Tuần chẵn / Tuần lẻ**. Chi tiết ở dưới |

**Chi tiết 13b:**
- Migration `0004`: `blocks.repeat` nhận `weekly`, `even_weeks` hoặc `odd_weeks` (mặc định `weekly`).
- "Tuần chẵn, tuần lẻ" tính theo **số tuần ISO** của ngày được xếp. Dễ hiểu và không cần ngày mốc.
- Bộ xếp việc (`computeFreeSlots`) nhận thêm số tuần, và bỏ qua khối không thuộc tuần đó. Có test.
- Lưới tuần hiện khối cách tuần bằng **viền nét đứt** và nhãn nhỏ "tuần chẵn". Dải 7 ngày bên phải cho xem tuần này hoặc tuần sau, để thấy khác biệt.

## 5. Nhóm D: khung xem trước Telegram (mục 3, khoảng 1,5 giờ)
- **Nguyên nhân:**
  - Khung đang hiện **chuỗi HTML gửi cho Telegram**, trong đó số thứ tự là ký tự ①②③. Ký tự này hiện khác nhau trên từng máy, trên Windows bị lỗi.
  - Thụt lề bằng dấu cách, nên khi khung hẹp thì chữ bị cắt (ảnh 1).
- **Sửa:**
  - Vẽ khung xem trước bằng component riêng, dùng **cùng dữ liệu** (`MorningMessageView`) và cùng các hàm tạo chữ (`formatDayTitle`, `renderReason`) với bot. Như vậy vẫn không lệch nội dung.
  - Số thứ tự là **vòng tròn tô màu theo mục tiêu** như bản mô phỏng.
  - Giờ in đậm, dòng phụ xuống hàng tự nhiên, không còn bị cắt.
- Tin Telegram thật vẫn dùng ①②③, vì Telegram không tô màu được.

## 6. Nhóm E: đầu trang và bước 4 (khoảng 1 giờ)

| Mục | Sửa |
|---|---|
| 1. Nút Đăng xuất | Nền cam, chữ trắng (xem mục 8 câu hỏi 2 về độ tương phản) |
| 14. Giờ ở bước 4 | Dùng `TimeInput` 24h (A4) cho thói quen và chuỗi ngủ dậy |
| 15. Ảnh 10 (Telegram, API key, Tài khoản) | **Chưa rõ cần sửa gì.** Xem câu hỏi 3. Đề xuất sẵn: chia bước 4 thành các khối có tiêu đề rõ, nút "Kiểm tra và lưu key" khi bị khóa vẫn đọc được chữ, và dời "Tài khoản" ra một trang hoặc mục riêng ở đầu trang |

## 7. Nhóm F: một lần bấm gửi 2 request (mục 16, khoảng 1,5 giờ)
- **Nguyên nhân có thể:**
  - **(a)** Ở bước 2 và bước 4, một lần "Lưu" gọi nhiều action nối nhau: lưu mục tiêu rồi lưu việc của từng mục tiêu; lưu hồ sơ rồi lưu thói quen. Đây là theo thiết kế, nhưng không cần thiết.
  - **(b)** Bấm khi đang lưu, hoặc phím Enter cũng kích hoạt nút.
  - **(c)** Next tự tải lại trang sau mỗi Server Action.
- **Sửa:**
  - Gộp mỗi bước thành **đúng 1 Server Action**. Ví dụ `saveGoalsStepAction` lưu mục tiêu và việc trong một giao dịch. Bước 4 lưu hồ sơ và thói quen trong một lần.
  - Chặn bấm khi đang lưu, bằng cờ ngay trong lúc chạy chứ không chỉ dựa vào `disabled`.
  - Dùng tab Network kiểm tra lại: mỗi lần bấm chỉ còn **1 request**.

## 8. Câu hỏi cần bạn trả lời

1. **Mục 10, bo góc 8px:** chỉ áp dụng cho **thẻ mục tiêu**, hay mọi thẻ (thẻ lớn, hàng việc, banner)? File 02 đang ghi "không có góc nhọn, thẻ lớn bo 28px". Mình sẽ sửa file 02 theo lựa chọn của bạn.
2. **Mục 1, chữ trắng trên nền cam tươi:** độ tương phản chỉ khoảng **2,9:1**, dưới mức tối thiểu 4,5:1 để dễ đọc. Đề xuất: nền **cam đậm `#b34100`** chữ trắng (khoảng 5,6:1), nhìn vẫn là cam. Hay bạn vẫn muốn cam tươi?
3. **Mục 15 (ảnh 10):** bạn muốn sửa gì ở phần Telegram, API key, Tài khoản?
4. **Mục 16:** bạn thấy 2 request khi bấm **nút nào, ở bước mấy**? (Để mình kiểm tra đúng chỗ, dù vẫn gộp action như mục 7.)
5. **Mục 13b, lịch cách tuần:** chia **tuần chẵn / tuần lẻ** như trên có đủ không, hay bạn cần kiểu khác (ví dụ "2 tuần một lần, bắt đầu từ ngày …")?
6. **Thư viện icon:** dùng **Lucide** được không? Hay bạn có bộ icon khác muốn dùng?

> **Đã chốt 2026-11-23:**
> 1. Bo góc 8px **chỉ cho thẻ mục tiêu**. Các thẻ khác giữ như file 02.
> 2. Nút Đăng xuất: nền **cam đậm `#b34100`** (`--accent-text`), chữ trắng.
> 3. Mục 15: **không cần chỉnh**.
> 4. Mục 16: 2 request khi bấm **nút điều hướng** (Quay lại, Lưu và tiếp, các nút trên thanh bước). Sửa theo nhóm F.
> 5. Mục 13b: lặp lại **mỗi tuần, 2 tuần một lần, 3 tuần một lần**, kèm "bắt đầu từ tuần" (thay cho tuần chẵn, tuần lẻ). Lưu `blocks.repeat_weeks` (1, 2, 3) và `blocks.anchor_date` (thứ hai của tuần bắt đầu). Một khối xuất hiện ở tuần có số tuần cách tuần bắt đầu chia hết cho chu kỳ.
> 6. Dùng **Lucide**.

## 9. Thứ tự làm

1. **F** (lỗi 2 request) và **A** (icon, popup, thông báo, ô giờ, ô chọn). Những phần sau đều dùng lại nhóm A.
2. **D** (khung xem trước) và **B** (bước 2).
3. **C** (lưới tuần, gồm lịch cách tuần có migration và test cho bộ xếp việc).
4. **E** (đầu trang, bước 4).
5. Kiểm tra: test tự động, xem lại trên máy tính và điện thoại, kiểm tra tab Network, deploy. Ghi nhật ký và cập nhật file 02 nếu đổi bo góc hoặc màu.

## 10. Nhật ký thực hiện (2026-11-23)

| Mục | Đã làm | File chính |
|---|---|---|
| 16 (F) | Mỗi nút điều hướng gọi **đúng 1 Server Action**. Bước 2: `saveGoalsStepAction` lưu mục tiêu và mọi danh sách việc. Bước 4: `saveHabitsStepAction` lưu hồ sơ và thói quen. Thêm cờ `inFlight` chặn bấm lần hai trước khi React kịp vẽ lại | `setup/actions.ts`, `setup/setup-app.tsx`, `lib/setup-schemas.ts` |
| 2, 4, 5, 8 (A1, A5) | Icon Lucide trong `IconButton` tròn 36px, nét 2,6. Nhóm nút không tách lẻ khi xuống dòng. Ô chọn có chevron riêng, cách mép phải 16px | `components/ui/IconButton.tsx`, `globals.css` |
| 6 (A2) | `ConfirmDialog` dùng thẻ `<dialog>`: Esc, bấm nền để đóng, focus nút Giữ lại. Thay mọi `window.confirm` | `components/ui/feedback.tsx` |
| 7 (A3) | Toast: lưu xong, lỗi, thêm mục tiêu thứ 4 (vào danh sách chờ, có báo, cuộn tới và nháy), đưa lên chạy khi đã đủ 3, nối Telegram, lưu key, xóa khối | `feedback.tsx`, `goals-step.tsx` |
| 2, 14 (A4) | `TimeInput` 24h: gõ "18", "1800", "930" đều được; ↑ ↓ ±5 phút; không có AM/PM, không có icon đồng hồ. Dùng ở bước 1, dòng chỉnh lưới tuần, thói quen, chuỗi ngủ dậy | `components/ui/TimeInput.tsx`, `lib/time-input.ts` (+ test) |
| 4, 10 (B) | Đầu thẻ mục tiêu: `[Ưu tiên n] … [↑][↓][⋯]`, menu ⋯ chứa Chuyển vào chờ, Đã hoàn thành, Xóa. Bo góc **8px chỉ thẻ mục tiêu** | `goals-step.tsx` |
| 5 | Hàng danh sách chờ dạng lưới, nút xóa tròn luôn cùng hàng | `goals-step.tsx`, `globals.css` |
| 9 | Tên việc dùng `AutoTextarea`, tự xuống hàng | `components/ui/AutoTextarea.tsx` |
| 11 | Khối việc bot xếp bo góc `min(10px, 30% chiều cao)`, khối thấp hơn 18px ẩn số | `week-step.tsx` |
| 12 | Khối đang chọn có nút xóa tròn ở góc trên phải | `week-step.tsx` |
| 13a | Khung "Lịch cố định trong tuần (n)" mở hoặc đóng được, liệt kê theo ngày, có nút Sửa và Xóa | `week-step.tsx` |
| 13b | **Lặp mỗi tuần, 2 tuần hoặc 3 tuần một lần** kèm "bắt đầu từ tuần". Migration `0004` (`blocks.repeat_weeks`, `blocks.anchor_date`, đã áp lên DB). Bộ xếp việc bỏ qua khối ngoài tuần của nó. Lưới hiện khối ngoài tuần bằng viền nét đứt. Dải ngày có nút ‹ › để xem tuần sau | `lib/recurrence.ts` (+ 5 test), `planner/free-slots.ts`, `build.test.ts` |
| 3 (D) | Khung xem trước vẽ bằng component: số thứ tự là vòng tròn màu theo mục tiêu, chữ tự xuống hàng. Dùng chung các hàm tạo chữ với bot (`itemTimeRange`, `itemDetails`, `habitLine`, `celebration`) | `side-panel.tsx`, `copy/morning-message.ts` |
| 1 (E) | Nút Đăng xuất nền `--accent-text` (cam đậm), chữ trắng | `setup-app.tsx`, `globals.css` |

**Kiểm tra:** 128/128 test (thêm 9: ô giờ 4, lặp tuần 5, cộng 1 test xếp việc với khối 2 tuần một lần), lint, typecheck, build qua. `smoke-setup.ts` và `smoke-db.ts` trên Supabase thật đều đạt.
**Chưa kiểm tra được:** giao diện thật trên trình duyệt và tab Network (cần đăng nhập). Chủ dự án xem lại sau khi deploy.
