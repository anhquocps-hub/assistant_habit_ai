# Style UI/UX

> Nguồn tham chiếu: bản mô phỏng tương tác https://claude.ai/artifact/CYT37tEL9j7G3GPhANK1Fk
> Bản mô phỏng là prototype HTML một file để chốt hình thức, chuyển động và hành vi, **không phải code production**. Khi làm thật, giữ nguyên token, bố cục, chuyển động và hành vi dưới đây.
> **Cập nhật 2026-11-23 sau đợt sửa UI 1 (xem `fix-ui-plan.md`):**
> - Icon dùng **Lucide** trong nút tròn 36px, không dùng ký tự ↑ ↓ ⤒ ×, vì trên Windows chúng hiện bằng font emoji.
> - Ô giờ luôn dạng **24h tự làm** (`TimeInput`), không dùng `<input type="time">` của trình duyệt.
> - Xác nhận bằng **popup tự làm**, phản hồi bằng **toast**. Không dùng `window.alert` hay `window.confirm`.
> - Thẻ mục tiêu bo **8px**.
> - Nút Đăng xuất nền `--accent-text` chữ trắng.
> - Khung xem trước Telegram trên web vẽ bằng component (số thứ tự là vòng tròn màu mục tiêu) từ cùng dữ liệu và cùng hàm tạo chữ với bot.
>
> Phiên bản 2: đổi sang phong cách ấm, tròn, có chuyển động (tham khảo hướng thị giác của các app theo dõi thói quen: nền kem đào, khối trắng bo lớn, nút cam dạng viên thuốc, mốc chọn màu nâu đậm, thanh tiến độ sọc chéo). Chỉ lấy hướng phong cách, không sao chép bố cục, hình minh họa hay nhân vật của app nào.

## 1. Hướng thiết kế

- **Ấm, tròn, vui nhưng gọn.** Màu nền kem đào, khối trắng bo góc lớn, mọi nút và chip đều tròn. Đây là công cụ dùng mỗi ngày nên phải dễ chịu khi nhìn, không phải bảng điều khiển khô.
- **Chuyển động có chủ đích.** Mỗi chuyển động phải trả lời một câu hỏi: "vừa có gì thay đổi?" (tin mới hiện ra, việc vừa được tick, bước vừa đổi). Không có chuyển động chỉ để trang trí quá mức.
- **Sáng cần đọc nhanh, tối cần bấm nhanh.** Mọi thứ khác nhường chỗ cho hai việc này.
- Mỗi màn hình có một việc chính và một nút chính màu cam.
- Giao diện cấu hình (web) và tin nhắn (Telegram) dùng chung giọng văn, thuật ngữ và bảng màu.

## 2. Màu (token)

Mọi màu đi qua token, không đặt màu cứng ngoài token. Màu ngữ nghĩa (good, warn, bad) tách khỏi màu nhấn (accent). Bản tối là bản ấm tối (nâu đậm), được chỉnh riêng chứ không đảo ngược từ bản sáng.

```css
:root {                       /* sáng */
  --bg:#f7efe8;  --surface:#ffffff;  --field:#f6ece4;  --ink:#2b1a14;  --muted:#7b665c;  --line:#eadcd0;
  --accent:#ff7a1a;  --accent-ink:#2b1a14;  --accent-text:#b34100;  --peach:#ffe5d3;
  --strong:#2b1a14;  --strong-ink:#ffffff;
  --good:#4f7d1f;  --warn:#b45309;  --bad:#c0392b;
  --g1:#6b3f2e;  --g1-ink:#ffffff;      /* màu mục tiêu 1 (nâu) */
  --g2:#a9c23f;  --g2-ink:#2b1a14;      /* màu mục tiêu 2 (xanh olive) */
  --g3:#f08cc0;  --g3-ink:#2b1a14;      /* màu mục tiêu 3 (hồng) */
  --chat-bg:#f1e2d6;  --bubble:#ffffff;  --block:#ecd8c8;  --habit:#dfe9b8;
  --hatch:rgba(43,26,20,.09);  --ringbg:rgba(43,26,20,.1);
  --shadow:0 1px 2px rgba(80,40,10,.06), 0 14px 30px -16px rgba(120,60,20,.3);
  --ease:cubic-bezier(.22,1,.36,1);  --spring:cubic-bezier(.34,1.56,.64,1);
  color-scheme: light;
}
/* tối: áp dụng khi prefers-color-scheme: dark (trừ khi data-theme="light") hoặc data-theme="dark" */
  --bg:#1a120e;  --surface:#251a14;  --field:#30231b;  --ink:#f7ebe1;  --muted:#b9a698;  --line:#3d2c22;
  --accent:#ff8a3d;  --accent-ink:#2b1a14;  --accent-text:#ffa768;  --peach:#3b2417;
  --strong:#f7ebe1;  --strong-ink:#2b1a14;
  --good:#b4cf5a;  --warn:#e8a65a;  --bad:#ef7b6e;
  --g1:#d29a7e;  --g2:#b7d14c;  --g3:#ee8fc2;   /* chữ trên các màu này dùng --gN-ink tối */
  --chat-bg:#1e1510;  --bubble:#2e2119;  --block:#4a3629;  --habit:#3b4420;
  --hatch:rgba(255,235,220,.08);  --ringbg:rgba(255,235,220,.14);
  color-scheme: dark;
```

| Token | Vai trò |
|---|---|
| `--bg`, `--surface`, `--field` | Nền trang (kem đào), nền thẻ (trắng), nền ô nhập và khối phụ (kem đậm hơn một chút) |
| `--ink`, `--muted` | Chữ chính (nâu đậm), chữ phụ và gợi ý |
| `--line` | Đường kẻ, viền nhẹ, nền chip |
| `--accent` | **Màu cam**: nút chính, ô tick, vòng tiến độ, điểm nhấn. Chữ trên nền cam dùng `--accent-ink` (nâu đậm) để đủ tương phản |
| `--accent-text` | Cam đậm hơn, dùng **cho chữ nhỏ** trên nền sáng (nhãn, nút bàn phím) vì cam tươi làm chữ nhỏ khó đọc |
| `--peach` | Nền đào nhạt cho thẻ nhấn mạnh: thẻ độ đầy đủ dữ liệu, banner gợi ý, việc tiếp theo, bản xem trước nhập file |
| `--strong` | Trạng thái được chọn: bước đang chọn, ngày đang xem, chip ngày đang bật (nâu đậm ở bản sáng, kem ở bản tối) |
| `--g1`, `--g2`, `--g3` | **Màu theo mục tiêu.** Mỗi mục tiêu một màu, dùng nhất quán ở thẻ mục tiêu, thanh tiến độ, số thứ tự trong tin nhắn và khối việc trên lưới tuần |
| `--good`, `--warn`, `--bad` | Trạng thái: đã xong, cảnh báo, lỗi |
| `--chat-bg`, `--bubble` | Khung chat Telegram giả lập và bong bóng |
| `--block`, `--habit` | Khối lịch bận (màu cát) và khối thói quen (xanh olive nhạt) trên lưới tuần |
| `--hatch` | Màu sọc chéo của đường nền thanh tiến độ |

Nền trang là **một màu phẳng** (`--bg`), không có mảng sáng, bóng đổ hay chuyển màu. Chiều sâu chỉ đến từ các thẻ trắng đổ bóng nhẹ.

## 3. Chữ

- **Tiêu đề:** Lexend 600 và 700. **Nội dung:** Be Vietnam Pro 400, 500, 600, 700. Cả hai hỗ trợ đầy đủ tiếng Việt có dấu. Font dự phòng `system-ui`.
- Cỡ chữ: nội dung 15px/1.5 · h1 28px (700) · h2 20px · h3 15px · gợi ý 13.5px · nhãn nhỏ 11.5 đến 12.5px.
- Tiêu đề dùng `text-wrap: balance`. Số giờ và số liệu dùng `font-variant-numeric: tabular-nums`.
- Số lớn (phần trăm, mã liên kết) dùng Lexend đậm.
- Độ dài dòng chữ đọc tối đa khoảng 65 ký tự.

## 4. Hình khối, khoảng cách

Quy tắc chung: **không có góc nhọn**. Thẻ lớn thì bo lớn, mục nhỏ thì bo tròn hoàn toàn.

| Thành phần | Bo góc | Ghi chú |
|---|---|---|
| Thẻ chính (`.card`) | 28px | padding 26px, đổ bóng mềm `--shadow`, không viền |
| Thẻ mục tiêu | **8px** (đổi 2026-11-23, trước là 24px) | nền `--field`, dải màu mục tiêu 8px bên trái |
| Thẻ độ đầy đủ dữ liệu | 28px | nền `--peach` |
| Ô nhập liệu | 16px | nền `--field`, viền trong suốt 2px, cao tối thiểu 44px |
| Nút, chip, thẻ trạng thái | 999px (viên thuốc) | nút cao tối thiểu 44px, nút nhỏ 36px |
| Nút tròn (icon, chip ngày) | 50% | 36 đến 40px |
| Hàng việc | 20px | |
| Banner gợi ý | 20px | |
| Khung điện thoại | 38px | viền 7px màu `--surface` |
| Bong bóng tin nhắn | 6px (góc trên trái), 22px (các góc còn lại) | |

Dùng `gap` của flex hoặc grid để cách các phần tử cùng cấp. Lề hai bên tối thiểu 16px ở mọi độ rộng.

## 5. Bố cục

- Chiều rộng tối đa 1080px, căn giữa. Đầu trang có logo, tên, một dòng mô tả và một viên thuốc hiện ngày hôm nay.
- **Desktop:** hai cột. Cột trái là form 4 bước, cột phải rộng 380px (thẻ độ đầy đủ, dải ngày, khung Telegram) và **dính khi cuộn**.
- **Dưới 900px:** một cột, cột phải nằm dưới form và không dính.
- **Dưới 620px:** các hàng nhiều ô trong danh sách xuống dòng. **Dưới 520px:** lưới 2 cột của form thành 1 cột.
- Thanh bước nằm trên cùng cột trái.

## 6. Thành phần

**Thanh bước.** 4 viên thuốc, mỗi viên có vòng số bên trái. Bước đang chọn: nền nâu đậm (`--strong`), vòng số cam. Bước đã qua: vòng số màu olive kèm dấu ✓. Bước chưa tới: nền trắng, vòng số kem.

**Ô nhập liệu.** Nhãn đậm phía trên, gợi ý nhỏ dưới ô. Khi lấy focus, viền chuyển cam và có vòng sáng mềm. Mỗi ô có `id` ổn định và nhãn truy cập.

**Nút.** Chính (cam, chữ nâu đậm, có bóng cam mềm), thường (nền `--field`), ghi chú (viền `--line`, nền trong suốt), nhỏ, và nút tròn cho các thao tác ⤒ ↑ ↓ ×. Vô hiệu hóa: mờ 45%, không hiệu ứng.

**Chip ngày trong tuần (thói quen).** Vòng tròn 40px chứa T2 đến CN. Đang bật: nền nâu đậm, chữ trắng, hơi phóng to.

**Dải ngày xem thử (cột phải).** 7 vòng tròn 40px, nhãn thứ nhỏ phía trên, **số ngày trong tháng** bên trong. Ngày đang xem: nền nâu đậm, phóng to 14%.

**Thẻ độ đầy đủ dữ liệu.** Nền đào, bên trái là **vòng tiến độ** (cam, đầu tròn), bên phải là "x% dữ liệu đã đủ" và một dòng gợi ý việc tiếp theo.

**Thẻ mục tiêu.** Dải màu mục tiêu bên trái, nhãn "Ưu tiên n" tô màu mục tiêu. Khối lộ trình có "x/y việc xong", dòng "Tiếp theo: …", **thanh tiến độ** và nút "Xem và chỉnh danh sách việc".

**Thanh tiến độ.** Cao 14px, đường nền có **sọc chéo** (`--hatch`), phần đã xong là viên thuốc đặc màu mục tiêu. Độ dài chạy ra khi hiện.

**Hàng việc (danh sách lộ trình).** Từ trái sang: **ô tick tròn viền cam** (tick xong thì đổ cam kèm dấu ✓), tên việc sửa tại chỗ, viên thuốc **đồng hồ + số phút**, cụm nút tròn ⤒ ↑ ↓ ×. Việc tiếp theo: nền đào, dải cam bên trái, nhãn "Việc tiếp theo". Việc đã xong bị gạch ngang.

**Hộp nhập danh sách có sẵn.** Viền nét đứt 2px. Nút "Tải file lên" (nhận .xlsx, .xls, .csv, .md, .txt), "Thử với dữ liệu mẫu", ô dán văn bản, "Đọc danh sách đã dán". Kết quả đọc hiện thành bản xem trước nền đào ("Đọc được n việc từ …", tối đa 8 việc đầu) với ba lựa chọn: Thêm vào cuối, Thay thế danh sách hiện có, Hủy.

**Banner gợi ý (`tip`).** Nền đào, một câu và một nút. Bản cảnh báo: viền nét đứt màu `--warn`, nền trong suốt.

**Lưới tuần.** Xem mục 7.

**Khung xem trước Telegram.** Khung điện thoại bo 38px, thanh trên có ảnh đại diện (cam, **nhún nhẹ liên tục**) và tên bot. Vùng chat nền `--chat-bg`, bong bóng nền `--bubble`, nút bàn phím nội tuyến dạng viên thuốc bên dưới. Nút "Mô phỏng" dưới khung chạy qua các giai đoạn.

**Thẻ trạng thái (tag).** Viên thuốc nhỏ có nền nhạt cùng tông chữ: Đã xong (xanh olive), Hoãn sang mai (cam nâu), Đã bỏ và Chưa báo (xám).

## 7. Chuyển động

Mọi chuyển động tắt hoàn toàn khi người dùng bật `prefers-reduced-motion`. Thời lượng chung 0,25 đến 0,65 giây. Hai đường cong chính: `--ease` (giảm tốc mượt, cho hiện ra và trượt) và `--spring` (nảy nhẹ, cho nút bấm, tick, bong bóng tin).

| Khi nào | Chuyển động | Mục đích |
|---|---|---|
| Vào trang | Hai cột trượt lên 16px, cột phải trễ 80ms. Logo vẽ ba gạch và dấu ✓ lần lượt | Tạo cảm giác trang "mở ra" mà không che nội dung |
| Đổi bước, mở hoặc đóng danh sách việc của mục tiêu | Nội dung trượt từ phải vào 18px | Cho biết vừa chuyển màn |
| Rê chuột lên nút, thẻ mục tiêu, chip, hàng việc | Nhấc lên 2 đến 3px (hàng việc dịch sang phải 3px) | Báo "bấm được" |
| Bấm nút | Thu nhỏ còn 96%, rồi nảy lại | Phản hồi tức thì |
| Tick một việc trong danh sách | Ô tick **nảy** (nhỏ lại 60% rồi phóng 125% rồi về 100%) và đổ màu cam | Ăn mừng một bước nhỏ |
| Mở danh sách việc, nhập thêm việc từ file | Các hàng việc **trồi lên lần lượt** cách nhau 45ms | Cho thấy các việc vừa vào |
| Thanh tiến độ, vòng độ đầy đủ | Chạy từ 0 tới giá trị (0,8 đến 0,9 giây); thay đổi sau đó chạy mượt | Nhìn thấy tiến độ tăng |
| Tin nhắn mới trong khung Telegram | Bong bóng **bật ra** (phóng 90% lên 100%, trồi 10px), nhiều tin xuất hiện cách nhau 80ms. Khi đang chờ có ba chấm nhấp nhô | Giống cảm giác tin thật đến |
| Bấm nút tick trong tin nhắn | Chính nút đó **nảy** 114% | Xác nhận đúng nút vừa bấm |
| **Xong cả 3 việc** | **Pháo giấy** 24 mảnh nhiều màu (màu cam và 3 màu mục tiêu) bắn từ giữa khung chat | Phần thưởng nhỏ, chỉ xuất hiện khi hoàn thành trọn ngày |
| Chọn ngày xem thử | Vòng ngày được chọn **phóng to 114% kiểu nảy** | Điểm nhìn chuyển sang ngày mới |
| Tạo khối bận mới trên lưới tuần | Khối **bung ra** từ 80% | Cho thấy khối vừa được tạo |
| Hiện thông báo khi bấm vào tin đã khóa | Thanh thông báo trượt lên | Giải thích lý do ngay tại chỗ |
| Ảnh đại diện bot | Nhún 3px mỗi 3 giây | Không khí sống động, không gây chú ý |

**Nguyên tắc dùng chuyển động**
- Chỉ chuyển động **phần vừa thay đổi**. Mỗi lần gõ chữ trong form thì tin nhắn cập nhật không có hiệu ứng, tránh chớp liên tục.
- Chuyển động không bao giờ che hoặc trì hoãn việc đọc. Nội dung luôn ở trạng thái hiển thị khi đứng yên.
- Nhìn ở trạng thái tĩnh vẫn phải đẹp và đủ thông tin.

## 8. Hành vi tương tác

**Xem trước tức thì.** Mọi thay đổi ở form cập nhật tin nhắn bên phải ngay, không cần bấm lưu.

**Lưới tuần (bước 3).**
- 7 cột T2 đến CN, trục giờ 6h đến 24h, mỗi giờ cao 28px, làm tròn theo 15 phút.
- Bấm ô trống tạo khối dài 1 giờ. Kéo (chuột) thì khối dài theo độ kéo. Trên màn cảm ứng, chạm vào ô trống để tạo, vì kéo ở vùng trống sẽ cuộn trang.
- Kéo khối để dời sang giờ hoặc ngày khác. Kéo mép dưới để đổi giờ kết thúc.
- Bấm vào khối để chọn (viền nâu đậm), một dòng chỉnh hiện dưới lưới (thứ, từ, đến, tên, xóa). Phím Delete xóa khối đang chọn, Esc bỏ chọn.
- Bấm tên ngày ở đầu cột để chọn ngày xem thử. Cột ngày đang xem nền đào, tên ngày gạch chân cam.
- Lớp hiển thị: khối bận (`--block`, tương tác được), thói quen (`--habit`, chỉ hiển thị), 3 việc bot xếp (**màu theo mục tiêu**, đánh số 1 đến 3, chỉ hiển thị).
- Giờ kết thúc không sau giờ bắt đầu thì viền ô giờ chuyển đỏ và hiện lời nhắc.

**Danh sách việc của mục tiêu.** Bấm "Xem và chỉnh danh sách việc" thì thay thế nội dung bước, có nút "← Quay lại mục tiêu". Sửa tên và số phút tại chỗ. ⤒ đẩy việc lên đầu, ↑ ↓ dời một bậc. Ô "Thêm một việc" nhận phím Enter. Việc đầu tiên chưa xong là việc bot ưu tiên xếp hôm nay.

**Thói quen (bước 4).**
- Tối đa 3. Đủ 3 thì nút thêm bị khóa kèm dòng giải thích.
- Hai thói quen cách nhau dưới 45 phút trong cùng ngày: banner gợi ý gộp thành "A, rồi B".
- "Ngủ" và "dậy" luôn được gợi ý gộp. Khi gộp thành chuỗi, hai ô giờ dùng chung dữ liệu với giờ đi ngủ và giờ thức dậy ở bước 1, kèm dòng "Ngủ n giờ" (cảnh báo nếu dưới 7 giờ).
- Thói quen có giờ sau giờ tin tối: hiện cảnh báo và nút "Dời tin tối sang hh:mm".

**Giai đoạn mô phỏng.** Giai đoạn 1: tin sáng. Giai đoạn 2: đến giờ tin tối, bot gửi tin chốt và tin sáng bị khóa. Giai đoạn 3: sáng hôm sau, tin tối bị khóa, các việc đã xong được ghi vào lộ trình. Bấm tiếp để sang ngày mới.

## 9. Khuôn tin nhắn Telegram

**Tin sáng**
```
3 việc quan trọng nhất · Chủ nhật 22/11

(1) 07:00–08:00 · Viết 1 bài Writing Task 2
    Đạt IELTS 7.0 · còn 113 ngày · Đang 5.5, chưa luyện Writing
(2) 08:10–09:40 · Viết phần phương pháp chương 3
    Hoàn thành đồ án · còn 60 ngày · Xong chương 1 và 2
(3) ...

Thói quen hôm nay
Ngủ sớm → dậy sớm · ngủ 22:30, dậy 05:30
21:00 · Đọc sách 20 phút

Xếp vào buổi sáng theo giờ tập trung của bạn, mỗi phiên 50 phút.

[ Xong việc 1 ] [ Xong việc 2 ] [ Xong việc 3 ]
```
- Số thứ tự là **vòng tròn tô màu của mục tiêu** (nâu, olive, hồng). Giờ in đậm (số tabular), dòng phụ nhỏ màu `--muted`.
- Nút đã bật có nền cam và chữ nâu đậm. Bấm lần nữa để bỏ tick.

**Tin tối**
```
Chốt ngày · Chủ nhật 22/11
Hôm nay bạn xong 1/3 việc. Cập nhật nốt các việc còn lại bên dưới.
(3 việc với thẻ Đã xong / Hoãn sang mai / Đã bỏ / Chưa báo)
Thói quen hôm nay: ✓ Đọc sách · Dậy đúng giờ

[ Xong việc 1 ][ Hoãn việc 1 ][ Bỏ việc 1 ]
[ Xong việc 2 ][ Hoãn việc 2 ][ Bỏ việc 2 ]
[ Xong việc 3 ][ Hoãn việc 3 ][ Bỏ việc 3 ]
[ Đọc sách ][ Dậy đúng giờ ]
```

**Khóa tin cũ.** Tin bị khóa mờ còn 55%, dòng chân tin đổi thành "Tin đã chốt…", nút còn bấm được nhưng chỉ hiện thông báo ngắn ("Tin sáng đã chốt. Hãy cập nhật ở tin tối."). Trên Telegram thật, đồng thời xóa bàn phím nội tuyến của tin cũ.

## 10. Giọng văn

- Viết từ góc nhìn người dùng, câu ngắn, chủ động. Xưng "bạn", bot xưng "mình". Ấm áp nhưng không sến, không giọng thúc ép.
- Nhãn nút nói đúng điều sẽ xảy ra: "Gộp", "Dời tin tối sang 22:45", "Thay thế danh sách hiện có". Tránh "OK", "Xác nhận" chung chung.
- Lỗi nói rõ chuyện gì sai và cách sửa ("Không đọc được việc nào. Mỗi dòng một việc nhé.").
- Cảnh báo giải thích hệ quả, không ra lệnh ("Tối nay bot không hỏi thói quen này, mà hỏi ở tin sáng mai.").
- Không lạm dụng biểu tượng cảm xúc. Dấu ✓ cho trạng thái xong là đủ. Niềm vui đến từ chuyển động và màu sắc, không từ biểu tượng.
- Việc nào được chọn đều có lý do hiển thị ("còn 60 ngày", "tụt 2 tuần so với kế hoạch").

## 11. Các trạng thái

- **Mở lên là có dữ liệu mẫu**, không hiện giao diện trống. Trang mới của người dùng thật có hướng dẫn một dòng và ví dụ.
- **Đang tải:** ba chấm nhấp nhô trong khung Telegram.
- **Rỗng:** danh sách việc rỗng ghi "Chưa có việc nào. Tải file, dán danh sách hoặc thêm từng việc ở dưới."
- **Lỗi:** thông báo dưới ô liên quan, màu `--bad`. Thành công nhẹ (ví dụ "Đã nhập 8 việc.") màu `--good`.
- **Vô hiệu hóa:** nút mờ và có dòng giải thích lý do khi cần.

## 12. Truy cập (accessibility)

- Mọi nút và ô nhập có tên truy cập (`aria-label` hoặc nhãn). Nút bật tắt dùng `aria-pressed`. Bước hiện tại dùng `aria-current="step"`. Ngày xem thử có nhãn đầy đủ ("Thứ hai, ngày 23").
- Vòng focus nhìn thấy rõ: viền 3px màu `--accent`, cách 2px. Ô nhập có vòng sáng mềm khi focus.
- Không chỉ dùng màu để truyền thông tin: trạng thái luôn kèm chữ hoặc ký hiệu. Ba màu mục tiêu luôn đi kèm số thứ tự và tên.
- Độ tương phản: chữ trên nền cam dùng nâu đậm (không dùng chữ trắng trên cam tươi); chữ nhỏ màu cam dùng `--accent-text` đậm hơn.
- Tôn trọng `prefers-reduced-motion`: tắt toàn bộ chuyển động và pháo giấy.
- Khu vực khung chat có `aria-live="polite"`.
- Hỗ trợ bàn phím cho mọi thao tác chính. Với lưới tuần, dòng chỉnh bên dưới là đường thay thế cho kéo thả.

## 13. Ghi chú khi chuyển prototype sang production

- Chuyển token sang CSS variables dùng chung (có thể kết hợp Tailwind trỏ vào các biến này). Giữ nguyên tên token.
- Tách các thành phần ở mục 6 thành component riêng (Stepper, Field, Chip, DayStrip, ProgressRing, ProgressBar, GoalCard, TaskRow, WeekGrid, Tip, TelegramPreview, Confetti).
- Chuyển động dùng CSS (transition, keyframes) hoặc thư viện chuyển động nhẹ; không để chuyển động chạy lại khi component render lại chỉ vì dữ liệu đổi. Chỉ kích hoạt cho phần mới xuất hiện.
- Logic "tính giờ" trong prototype (hàm xếp việc) chỉ để mô phỏng. Bản thật dùng module planner chạy phía server và có kiểm thử (xem `03-quy-uoc-du-an.md` và `04-techstack.md`).
- Phần xem trước Telegram trên web nên dùng **cùng hàm tạo nội dung tin nhắn** với bot thật để không bị lệch.
- Trên Telegram thật không có chuyển động tùy biến: hiệu ứng "nảy", pháo giấy chỉ có ở web. Bot chỉ dùng được sửa tin tại chỗ, nhãn nút và có thể thêm một dòng chúc mừng khi xong 3 việc.
