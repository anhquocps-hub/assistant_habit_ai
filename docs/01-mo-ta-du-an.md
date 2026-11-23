# Mô tả dự án: Trợ lý 3 việc

> Tên tạm. Trạng thái: đang thiết kế, đã có bản mô phỏng giao diện (xem `02-style-ui-ux.md`).
> Bộ tài liệu: `01-mo-ta-du-an` · `02-style-ui-ux` · `03-quy-uoc-du-an` · `04-techstack` · `05-lo-trinh`

## 1. Tóm tắt

Một chatbot trợ lý trên **Telegram** (Zalo để sau). Mỗi sáng bot nhắn **3 việc quan trọng nhất của ngày**, kèm **giờ lý tưởng để làm** dựa trên lịch học hoặc làm trong tuần, thói quen và 3 mục tiêu lớn của người dùng. Mỗi tối bot gửi một tin chốt ngày để người dùng nhìn lại và tick.

Có một **web** để người dùng thiết lập: hồ sơ, mục tiêu, lịch tuần, thói quen, kết nối Telegram. Người dùng chỉ cần có **API key của một model mạnh** (Claude, GPT hoặc Gemini) là dùng được. Họ tự trả phí model, dự án không gánh chi phí này (mô hình BYOK, "mang key của bạn").

## 2. Vấn đề cần giải quyết

- Danh sách việc quá dài khiến người ta không biết nên làm gì trước.
- App to-do thông thường không biết khi nào người dùng rảnh, nên việc được giao không hợp giờ.
- Tự lập lộ trình từ một mục tiêu lớn (ví dụ "Đạt IELTS 7.0") tốn công và dễ bỏ giữa chừng.

## 3. Người dùng mục tiêu (giả định ban đầu)

Người Việt có lịch cố định theo tuần (sinh viên, người đi làm) và vài mục tiêu dài hạn. Họ quen dùng Telegram hoặc chịu cài Telegram, và biết lấy API key của một nhà cung cấp model. Giả định này cần kiểm chứng bằng người dùng thật (xem mục 12).

## 4. Nguyên tắc sản phẩm

Các ràng buộc dưới đây là **chủ đích**, không phải thiếu sót. Đừng nới ra khi chưa có dữ liệu.

| Nguyên tắc | Nội dung |
|---|---|
| 3 mục tiêu đang chạy | Tối đa 3 mục tiêu. Mục tiêu khác vào **danh sách chờ**. Muốn đưa lên thì phải tạm dừng hoặc hoàn thành một mục tiêu đang chạy. |
| 3 việc mỗi ngày | Bot chỉ chọn 3 việc quan trọng nhất cho mỗi ngày. |
| Thói quen có hạn mức | Tháng đầu tối đa 3 thói quen. Mở thêm (tối đa khoảng 5) khi người dùng giữ vững thói quen cũ. |
| Sáng đọc, tối tick | Tin sáng cho biết cần làm gì. Tin tối để nhìn lại và chốt trạng thái. |
| AI hiểu nghĩa, code tính giờ | AI không bao giờ quyết định giờ cuối cùng. Giờ do code tính từ khoảng trống thật. |
| Mặc định tin người dùng | Đây là công cụ giúp bản thân, không phải công cụ giám sát. Không bắt chứng minh. |
| Ít ma sát | Báo cáo bằng một chạm (nút bấm). Càng khó báo cáo thì dữ liệu càng thiếu. |

## 5. Thuật ngữ

- **Mục tiêu**: kết quả lớn, có hạn chót (ví dụ "Chạy 10 km không nghỉ").
- **Lộ trình**: danh sách việc có thứ tự để đạt một mục tiêu.
- **Việc**: một bước nhỏ làm được trong một buổi, có số phút ước tính.
- **Khối bận**: khoảng thời gian cố định lặp lại hằng tuần (giờ học, đi làm).
- **Thói quen**: việc lặp lại đều đặn, không có hạn chót, không có lộ trình.
- **Chuỗi thói quen**: nhiều thói quen gộp làm một (ví dụ "Ngủ sớm → dậy sớm").
- **Tin sáng**, **Tin tối**: hai tin bot gửi mỗi ngày.
- **Khoảng trống**: thời gian rảnh còn lại trong ngày sau khi trừ lịch bận, thói quen, giờ nghỉ.

## 6. Luồng người dùng

1. **Thiết lập (web, 4 bước):** Hồ sơ → Mục tiêu → Lịch tuần → Thói quen và kết nối.
2. **Tạo lộ trình:** với mỗi mục tiêu, người dùng bấm "Tạo lộ trình bằng AI". AI trả về danh sách việc. Người dùng xem, sửa, đẩy việc muốn làm trước lên đầu.
3. **Hằng ngày:**
   - Sáng: bot gửi tin 1 với 3 việc, giờ làm và nút tick. Thói quen hôm nay chỉ hiện dạng chữ nhắc.
   - Trong ngày: người dùng bấm tick khi làm xong việc.
   - Tối: bot gửi tin 2 (chốt ngày). Người dùng cập nhật nốt việc chưa xong (Xong, Hoãn, Bỏ) và tick thói quen.
4. **Cuối tuần (sau MVP):** bot dựa vào kết quả thật để tạo tiếp vài tuần việc kế tiếp, người dùng duyệt thay đổi.

## 7. Tính năng

### Trong MVP
- Đăng nhập, hồ sơ, 3 mục tiêu, lịch tuần (kéo thả trên lưới), thói quen (tối đa 3).
- Nhập API key (mã hóa khi lưu), chọn nhà cung cấp model.
- Liên kết Telegram bằng mã.
- AI tạo lộ trình cho 2 đến 3 tuần đầu của mỗi mục tiêu, kèm kiểm tra khả thi bằng code.
- Chỉnh sửa danh sách việc: sửa tên và số phút, tick, xóa, thêm, đẩy lên đầu.
- Bot gửi tin sáng và tin tối theo giờ người dùng chọn, có nút bấm.
- Khóa tin cũ khi tin mới gửi (xem mục 8).
- Bộ chọn việc theo điểm ưu tiên và bộ xếp giờ vào khoảng trống (chạy bằng code).

### Chưa làm trong MVP
- Báo "hoàn thành một phần" (AI hỏi người dùng đã xong phần nào). MVP chỉ có xong và chưa xong.
- Nhập lộ trình từ Excel hoặc Notion (bản mô phỏng đã có giao diện, bản thật để sau).
- Tự tạo tiếp lộ trình hằng tuần.
- Mở khóa thói quen theo mức giữ vững, thói quen "thành nếp", hỏi thói quen theo tuần.
- Hệ số ước tính thời gian riêng cho từng người dùng.
- Kết nối công cụ ngoài (Strava, GitHub, Google Calendar).
- Kênh Zalo.

## 8. Quy tắc tin nhắn

**Tin 1 (sáng)**
- Tiêu đề kèm thứ ngày tháng.
- 3 việc, mỗi việc gồm: số thứ tự, khung giờ, tên việc, và một dòng phụ (mục tiêu, số ngày còn lại, tiến độ).
- Khối "Thói quen hôm nay" ở dạng chữ, không có nút.
- Một dòng lý do xếp giờ.
- Hàng nút "Xong việc 1, 2, 3". Bấm là bật hoặc tắt tick, tin tự sửa tại chỗ.

**Tin 2 (tối, chốt ngày)**
- Tổng kết "xong x/3 việc", liệt kê 3 việc với trạng thái (Đã xong, Hoãn sang mai, Đã bỏ, Chưa báo).
- Mỗi việc có hàng nút Xong, Hoãn, Bỏ.
- Hàng nút thói quen. Chuỗi ngủ dậy chỉ hiện một nút "Dậy đúng giờ".
- Thói quen có giờ sau giờ tin tối sẽ không hỏi ở tin tối, mà hỏi ở tin sáng hôm sau.

**Khóa tin**
- Khi tin 2 gửi đi, nút của tin 1 bị xóa. Server vẫn phải từ chối các lần bấm cũ và trả thông báo ngắn ("Tin sáng đã chốt. Hãy cập nhật ở tin tối.").
- Tin 2 giữ nguyên nút cho đến khi tin sáng hôm sau gửi đi, lúc đó cũng bị khóa.
- Người dùng không bấm gì thì ghi trạng thái "chưa rõ", **không** coi là "bỏ".

## 9. Cách chọn 3 việc mỗi ngày

Mỗi mục tiêu đưa **một ứng viên** vào chấm điểm: việc chưa xong đầu tiên trong lộ trình. Điểm gồm 4 phần:

1. Mức ưu tiên của mục tiêu (1, 2, 3).
2. Độ tụt tiến độ (tiến độ thực tế so với tiến độ kỳ vọng theo thời gian). Đây là phần nặng nhất.
3. Số lần việc bị hoãn.
4. Hạn chót gần.

Quy tắc bảo vệ: không quá 2 việc cùng một mục tiêu trong một ngày; tổng thời gian phải vừa khoảng trống; không để mục tiêu nào bị bỏ quên quá 3 ngày liên tiếp. Mức cộng điểm cụ thể là giá trị khởi đầu, sẽ chỉnh khi có dữ liệu thật. Mỗi việc được chọn phải có một dòng lý do hiển thị cho người dùng.

## 10. Cách xếp giờ

1. Tính khoảng trống từ lúc thức đến lúc ngủ, trừ khối bận, thói quen, và đệm 10 phút quanh mỗi khối.
2. Việc của mục tiêu ưu tiên cao được xếp vào khung giờ tập trung tốt nhất của người dùng trước.
3. Khoảng trống ngắn hơn 25 phút thì bỏ qua.
4. Việc dài hơn khoảng trống được giao theo "hộp thời gian": làm phần vừa khoảng trống, phần còn lại để lần sau.
5. Chỉ lấp khoảng 60 đến 70% thời gian rảnh. Hôm nào không đủ chỗ, bot nói thẳng và chỉ xếp số việc vừa đủ, không nhét cho đủ 3.
6. Code kiểm tra lại: không chồng giờ, không vượt giờ cho phép. Sai thì xếp lại.

## 11. Lộ trình do AI tạo

- Đầu vào: mục tiêu, hạn chót, trình độ hiện tại, số giờ rảnh mỗi tuần (code tính từ lịch tuần), ràng buộc (nếu có).
- Chỉ tạo **việc cho 2 đến 3 tuần tới**, kèm phác thảo ngắn các giai đoạn sau. Không vẽ cả lộ trình nhiều tháng.
- Đầu ra bắt buộc đúng khuôn: tên việc, số phút, thứ tự. Kiểm tra bằng schema, sai thì gọi lại.
- Code kiểm tra khả thi (tổng số phút so với giờ rảnh đến hạn chót) và báo thẳng nếu thiếu.
- Người dùng **luôn xem và sửa trước khi chấp nhận**. AI không tự áp lộ trình.
- Việc AI ước tính thời lượng thì có nhãn "ước tính".

## 12. Dữ liệu đầu vào cần có để kết quả chuẩn

| Nhóm | Trường | Dùng để |
|---|---|---|
| Hồ sơ | múi giờ, giờ thức, giờ ngủ, giờ nhận tin sáng, giờ tin tối, giờ tập trung tốt nhất, độ dài một phiên (25, 50, 90 phút) | Giới hạn khung giờ có thể xếp |
| Mục tiêu | tên, hạn chót, tiến độ hiện tại, mức ưu tiên | Chấm điểm và tạo lộ trình |
| Lịch tuần | khối bận lặp lại (thứ, từ, đến, tên) | Tính khoảng trống |
| Thói quen | tên, giờ, các ngày trong tuần | Tránh đè giờ, nhắc nhở |
| Dữ liệu bot tự thu | trạng thái việc (xong, hoãn, bỏ, chưa rõ; "một phần" để sau MVP), lý do nếu có, tỷ lệ hoàn thành theo tuần | Chấm điểm, tạo tiếp lộ trình |

Mức tối thiểu để chạy được: 3 mục tiêu có hạn chót, lịch bận trong tuần, giờ thức và ngủ, và nút Xong, Hoãn ở tin tối.

## 13. Rủi ro và câu hỏi mở

- **Chất lượng lộ trình AI** quyết định MVP có dùng được hay không. Cần thử trên khoảng 10 mục tiêu thật trước khi xây tiếp.
- **Người dùng không báo cáo** thì bot thiếu dữ liệu. Giữ thao tác một chạm và không nhắc quá 1 đến 2 lần mỗi việc.
- **Lưu API key:** phải mã hóa, không ghi log, hướng dẫn người dùng tạo key riêng cho ứng dụng.
- **Zalo (khi chuyển kênh):** bot qua Zalo OA bị hạn chế gửi tin chủ động. Tin tư vấn chỉ gửi trong khung 48 giờ sau lần tương tác cuối của người dùng, tin theo mẫu (ZBS) phải được duyệt trước và có phí. Cần đối chiếu tài liệu chính thức của Zalo trước khi làm. Thiết kế lớp "kênh gửi" tách riêng để thay thế dễ.
- **Câu hỏi mở:** ai sở hữu và trả tiền cho Zalo OA nếu làm Zalo; sản phẩm miễn phí hay thu phí; có cần cho phép hơn 3 mục tiêu về sau không.

## 14. Chỉ số thành công của MVP (đề xuất, cần xác nhận)

- Người dùng thử còn mở tin sáng và còn tick sau 2 tuần.
- Tỷ lệ việc được chọn mà người dùng bấm "Xong".
- Số lần người dùng phải sửa lộ trình AI tạo (càng ít càng tốt).
- Tỷ lệ tin tối được phản hồi trong ngày.

Các con số mục tiêu cụ thể sẽ đặt sau khi có nhóm thử đầu tiên.
