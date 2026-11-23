# Giai đoạn 3: Đưa lộ trình vào: dán danh sách hoặc nhờ AI

> Trạng thái: **ĐANG LÀM. Đã duyệt ngày 2026-11-23** (câu trả lời ở cuối mục 8). Kế hoạch gốc: mục 6 của [05-lo-trinh.md](05-lo-trinh.md).
> Thời gian dự kiến: khoảng 1,5 tuần, 18 giờ làm. Khi bắt đầu, nhật ký ghi ở **mục 9** cuối file.

## 1. Mục tiêu

**Người dùng đưa được danh sách việc vào mục tiêu nhanh hơn gõ từng dòng: dán một danh sách có sẵn, hoặc bấm "Tạo lộ trình bằng AI". Mọi thứ đều xem trước rồi mới nhận, nhận xong vẫn sửa được như việc gõ tay. Sáng hôm sau tin sáng lấy việc đầu danh sách.**

Theo quyết định ngày 23/11: lõi sản phẩm là chatbot nhắc việc, AI chỉ là **tùy chọn**. Vì vậy **làm phần dán danh sách trước**, AI sau.

### Hoàn thành khi
- [ ] Dán một danh sách (từ Notes, Notion, Excel, ChatGPT…), mỗi dòng một việc, có hoặc không kèm số phút. Xem trước rồi chọn **Thêm vào cuối**, **Thay thế** hoặc **Hủy**.
- [ ] Bấm **"Tạo lộ trình bằng AI"**: chờ khoảng 30 đến 60 giây, thấy bản đề xuất (việc theo tuần, số phút có nhãn "ước tính", các giai đoạn sau, giả định, cảnh báo khả thi), rồi nhận hoặc bỏ.
- [ ] Chưa có API key thì nút AI dẫn sang bước 4 để thêm key, không báo lỗi khó hiểu.
- [ ] Mọi lần gọi AI đều lưu vào `roadmap_generations` (phiên bản prompt, nhà cung cấp, model, kết quả thô, kết quả đã kiểm tra, lỗi).
- [ ] Key sai, hết hạn mức, quá thời gian, cổng lỗi: đều có câu báo dễ hiểu.
- [ ] Chạy lại bộ 10 mục tiêu mẫu qua đúng đường code mà web dùng, chất lượng không kém lần chạy ở giai đoạn 0.
- [ ] Test, lint, typecheck, build, CI xanh.

### Không làm trong giai đoạn này
Nhập file Excel và Notion qua API, tự tạo tiếp lộ trình hằng tuần (sau MVP), tin tối (giai đoạn 4).

## 2. Đã có sẵn từ các giai đoạn trước

| Phần | Ở đâu | Trạng thái |
|---|---|---|
| Prompt `roadmap.v1`, schema đầu ra, kiểm tra chất lượng | `prompts/roadmap.v1.ts`, `src/ai/roadmap-*.ts` | Dùng được, đã thử trên 10 mục tiêu |
| Gọi model, thử lại tối đa 2 lần khi sai định dạng | `src/ai/roadmap.ts` (`generateRoadmap`) | Dùng được, có test |
| Provider Claude và OpenAI hoặc cổng riêng | `src/ai/providers/` | Dùng được |
| Kiểm tra khả thi | `src/planner/feasibility.ts` | Dùng được, nhưng **hay báo "không đủ thời gian" nhầm** (giaidoan0.md mục 2b) |
| Key người dùng: lưu mã hóa, gọi thử | `llm_keys`, `src/lib/crypto.ts`, `src/ai/key-check.ts` | Dùng được |
| Câu báo lỗi nhà cung cấp | `src/copy/ai-errors.ts`, `src/copy/web.ts` | Dùng được |
| Cột `tasks.is_estimate`, bảng `roadmap_generations` | `src/db/schema.ts` | Có trong DB, **chưa dùng** |
| Màn danh sách việc (sửa, tick, ⤒ ↑ ↓, xóa) | `src/app/setup/goals-step.tsx` | Dùng được |

## 3. Các bước thực hiện

### Phần A: Dán danh sách việc (khoảng 5 giờ)

**A1. Hàm đọc danh sách** `src/lib/task-list-parser.ts` (hàm thuần, có test):
- Mỗi dòng một việc. Bỏ dòng trống, dòng tiêu đề Markdown (`# …`), và các ký hiệu đầu dòng: `-`, `*`, `•`, `1.`, `1)`, `[ ]`.
- `[x]` hoặc `[X]` ở đầu dòng nghĩa là **đã xong**.
- Nhận số phút ở cuối hoặc trong ngoặc, nhiều cách viết: `60p`, `60 phút`, `60'`, `60 min`, `(60p)`, `- 60p`, `1h`, `1h30`, `1 giờ 30`, `1.5h`.
  - Số phút được làm tròn tới 5.
  - Ngoài khoảng 5 đến 600 thì bỏ qua và dùng mặc định.
- Dán từ Excel hoặc Google Sheets (các ô cách nhau bằng tab): cột đầu là tên việc, cột đầu tiên là số trong khoảng 5 đến 600 được hiểu là số phút.
- Tối đa 200 dòng. Bỏ việc trùng tên liền kề.
- Trả về `{ title, minutes | null, done }[]` kèm số dòng bị bỏ qua.

**A2. Giao diện** trong màn danh sách việc, theo mục 6 file 02 ("Hộp nhập danh sách có sẵn"):
- Khung viền nét đứt, có ô dán, ô **"Số phút mặc định"** (mặc định bằng độ dài phiên trong hồ sơ), và nút **"Đọc danh sách"**.
- Bản xem trước nền đào: "Đọc được n việc", hiện 8 việc đầu kèm số phút, việc nào dùng số phút mặc định thì có nhãn "mặc định".
- Ba nút: **Thêm vào cuối danh sách**, **Thay thế danh sách hiện có**, **Hủy**.
  - Thay thế mà danh sách cũ có việc đã xong thì phải xác nhận bằng popup.
  - Nhận xong thì các hàng việc mới **trồi lên lần lượt**, có toast "Đã nhập n việc".
- Lỗi: "Không đọc được việc nào. Mỗi dòng một việc nhé."
- Tất cả chạy trong trình duyệt, chưa gửi gì lên máy chủ. Lưu khi bấm "Lưu và tiếp" như mọi thay đổi khác.

### Phần B: Tạo lộ trình bằng AI (khoảng 9 giờ)

**B1. Giờ rảnh mỗi tuần cho từng mục tiêu** `src/planner/weekly-capacity.ts` (hàm thuần, có test):
- Tổng khoảng trống của 7 ngày tuần tới. Dùng `computeFreeSlots` có tính lịch lặp 2 hoặc 3 tuần, nên chỉ đếm khối thuộc tuần đó.
- Chia cho các mục tiêu đang chạy theo tỉ lệ ở mục 8 câu hỏi 2.
- Prompt và phần kiểm tra khả thi đều dùng con số này (không còn nhập tay như lúc chạy eval).

**B2. Server Action `generateRoadmapAction(goalKey, extra)`** trong `src/app/setup/ai-actions.ts`:
1. Kiểm tra đăng nhập. Mục tiêu phải đã được lưu và thuộc về người dùng.
2. Không có key thì trả mã `no_key`.
3. Giải mã key **chỉ trong lúc gọi**, không bao giờ ghi log.
4. **Giới hạn số lần mỗi ngày** để người dùng khỏi tốn tiền vì bấm nhầm (mục 8 câu hỏi 3).
5. Gọi `generateRoadmap` với mục tiêu, hạn chót, trình độ, giờ rảnh (B1), ràng buộc người dùng gõ thêm, và số tuần (mục 8 câu hỏi 4).
6. Lưu **mọi lần gọi**, kể cả lỗi, vào `roadmap_generations`.
7. Trả về bản đề xuất. **Chưa lưu việc nào vào `tasks`.**
8. `maxDuration = 120` giây cho trang `/setup`, vì gọi AI mất 20 đến 60 giây.

**B3. Giao diện** trong màn danh sách việc:
- Nút **"Tạo lộ trình bằng AI"**, kèm ô "Ghi chú thêm cho AI (không bắt buộc)", ví dụ "chỉ học buổi tối", "đã có giáo trình X".
- **Mục tiêu chưa lưu** (mới tạo): nút tự lưu mục tiêu trước rồi mới gọi AI.
- **Chưa có key:** nút đổi thành "Thêm API key ở bước 4 để dùng AI", bấm thì chuyển sang bước 4.
- **Đang tạo:** ba chấm nhấp nhô và dòng "Đang tạo lộ trình… thường mất 30 đến 60 giây". Có nút **Hủy** (bỏ kết quả khi về). Khóa nút để không gọi trùng.
- **Bản đề xuất** (nền đào):
  - Việc theo tuần (Tuần 1, Tuần 2), mỗi việc có số phút và nhãn **"ước tính"**.
  - Các giai đoạn sau, rút gọn.
  - Giả định của AI.
  - **Banner khả thi:**
    - `ok`: không hiện.
    - `tight`: viền cam: "Hơi sát: cần khoảng X giờ, bạn có Y giờ đến hạn chót."
    - `insufficient`: "Không đủ thời gian: … Cân nhắc dời hạn chót hoặc bớt việc."
  - Nút: **Thêm vào cuối**, **Thay thế**, **Hủy**, giống phần dán danh sách.
- Việc nhận từ AI có `is_estimate = true` và nhãn "ước tính" trên hàng việc. Người dùng sửa số phút thì nhãn tự mất.
- Lỗi hiện bằng toast và một dòng dưới nút, dùng câu sẵn có trong `ai-errors.ts`.

**B4. Lưu cờ "ước tính":** thêm `isEstimate` vào `TaskSchema`, `saveTasks`, `loadSetup` và mô hình nháp.

**B5. Kiểm tra khả thi bớt báo nhầm** (giaidoan0.md mục 2b):
- Chừa sai số **10%** trước khi báo `insufficient`.
- Không đếm phần dư do làm tròn tuần.
- Thêm test.

### Phần C: Kiểm tra chất lượng (khoảng 2 giờ)

**C1.** Sửa `scripts/eval-roadmap.ts` để đi qua **đúng hàm mà web dùng** (B1 và B2, trừ phần đăng nhập), rồi chạy lại 10 mục tiêu mẫu bằng key `.env`. So với lần chạy ngày 23/11: tỉ lệ báo "không đủ thời gian" phải giảm, chất lượng việc không kém.

**C2. (Tùy kết quả C1)** Nếu việc vẫn bị ép số phút cho vừa ngân sách (117, 31 phút…), làm prompt **`roadmap.v2`**: yêu cầu số phút thật và số phút **cần** cho các giai đoạn sau. Chạy lại eval để so. Nếu v1 đã ổn thì bỏ qua bước này.

**C3. Kiểm tra trên DB thật:** mở rộng `scripts/smoke-setup.ts`: lưu việc có `is_estimate`, ghi `roadmap_generations` (dùng provider giả, không tốn tiền), và giới hạn số lần mỗi ngày.

### Phần D: Tài liệu và deploy (khoảng 1 giờ)
- Ghi nhật ký mục 9. Ghi quyết định vào `decisions.md` và cập nhật bảng tóm tắt. Cập nhật `05-lo-trinh.md`.
- Deploy. Chủ dự án thử trên web: dán danh sách thật, tạo lộ trình AI cho một mục tiêu thật, nhận, rồi sáng hôm sau xem tin.

## 4. Lịch làm gợi ý

| Đợt | Việc | Giờ |
|---|---|---|
| 1 | Phần A (dán danh sách), deploy để bạn dùng ngay | khoảng 5 giờ |
| 2 | B1 đến B5 (AI), C3 | khoảng 10 giờ |
| 3 | C1, C2 nếu cần, phần D | khoảng 3 giờ |

## 5. Việc bạn cần làm (👤)

| Khi nào | Việc |
|---|---|
| Trước khi làm | Trả lời mục 8 |
| Sau đợt 1 | Dán thử một danh sách thật của bạn (Notes, Excel…) và báo chỗ đọc sai |
| Sau đợt 2 | Lưu key modelapi.vn ở bước 4 (cổng `https://modelapi.vn/v1`, model `gpt-6.2-sol`), rồi thử "Tạo lộ trình bằng AI" cho 1 đến 2 mục tiêu |

## 6. Rủi ro và cách xử lý

| Rủi ro | Cách xử lý |
|---|---|
| Gọi AI quá lâu, Vercel cắt ngang | `maxDuration` 120 giây. Prompt chỉ tạo 2 tuần. Nếu vẫn quá thì chuyển sang chạy nền: lưu yêu cầu, giao diện hỏi lại kết quả |
| Người dùng tốn tiền vì bấm nhiều lần | Khóa nút khi đang tạo, giới hạn số lần mỗi ngày, ghi rõ "mỗi lần tạo tốn khoảng …" |
| Cổng bên thứ ba trả JSON sai | Đã có chế độ `json_object` và thử lại 2 lần. Lỗi cuối cùng báo "Model trả về sai định dạng" |
| Lộ key | Giải mã chỉ trong lúc gọi, không log, không trả về trình duyệt (như giai đoạn 2) |
| Đọc danh sách sai với định dạng lạ | Luôn có bản xem trước trước khi nhận, sửa được sau khi nhận. Báo số dòng bị bỏ qua |
| Kết quả AI chung chung | Người dùng luôn xem và sửa. Có ô "Ghi chú thêm cho AI" để thêm bối cảnh |

## 7. File dự kiến

```
src/lib/task-list-parser.ts        đọc danh sách dán vào (+ test)
src/planner/weekly-capacity.ts     giờ rảnh mỗi tuần cho từng mục tiêu (+ test)
src/planner/feasibility.ts         thêm sai số 10% (+ test)
src/app/setup/ai-actions.ts        generateRoadmapAction
src/db/roadmap-repo.ts             lưu roadmap_generations, đếm số lần trong ngày, đọc key đã mã hóa
src/app/setup/import-box.tsx       khung dán danh sách và bản xem trước
src/app/setup/ai-box.tsx           nút AI, trạng thái chờ, bản đề xuất, banner khả thi
src/copy/web.ts                    chuỗi mới
scripts/eval-roadmap.ts            đi qua đường code của web
```

## 8. Điểm cần bạn chốt

1. **Số phút mặc định** cho dòng dán không ghi số phút: dùng **độ dài phiên** trong hồ sơ (ví dụ 50), và cho sửa ngay trong khung dán? *Đề xuất: có.*
2. **Chia giờ rảnh cho các mục tiêu** khi gọi AI:
   - **(a)** chia đều;
   - **(b)** theo ưu tiên, ví dụ 50% / 30% / 20%.
   - *Đề xuất: (b)*, vì bộ xếp việc cũng ưu tiên mục tiêu số 1.
3. **Giới hạn số lần tạo bằng AI** mỗi người mỗi ngày: *đề xuất 10 lần*. Hay không giới hạn, vì người dùng tự trả tiền?
4. **Số tuần AI lên việc chi tiết:** cố định **2 tuần** (nhanh, đã thử ở eval), hay cho chọn 2 hoặc 3? *Đề xuất: cố định 2 tuần.* Hết việc thì bấm tạo tiếp cho 2 tuần sau.
5. **"Tạo tiếp":** khi mục tiêu đã có việc, AI nên biết các việc đã có và đã xong để tạo **phần tiếp theo** thay vì làm lại từ đầu? *Đề xuất: có.* Gửi kèm tối đa 20 việc gần nhất (tên và trạng thái), cần thêm một phần nhỏ vào prompt, thành `roadmap.v2`.

> **Đã chốt 2026-11-23:**
> 1. Dòng không có số phút thì dùng **độ dài phiên** trong hồ sơ, sửa được ngay trong khung dán.
> 2. Chia giờ rảnh theo ưu tiên **50% / 30% / 20%**. Có 2 mục tiêu thì 62,5% / 37,5% (giữ tỉ lệ 5:3). Có 1 mục tiêu thì 100%.
> 3. **Không giới hạn** số lần tạo bằng AI, vì key và tiền là của người dùng. Vẫn khóa nút khi đang tạo để không gọi trùng.
> 4. AI lên việc chi tiết cho **2 tuần**, cố định.
> 5. **Tạo tiếp:** gửi kèm tối đa 20 việc gần nhất (tên, số phút, đã xong hay chưa) để AI tạo phần tiếp theo. Làm prompt **`roadmap.v2`**.

## 9. Nhật ký thực hiện

*(Chưa bắt đầu.)*
