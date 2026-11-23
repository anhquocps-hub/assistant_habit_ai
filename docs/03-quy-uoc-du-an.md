# Quy ước dự án

> Áp dụng cho mọi đóng góp vào dự án "Trợ lý 3 việc". Công nghệ cụ thể xem `04-techstack.md`. Nếu quy ước nào cản trở công việc, hãy sửa tài liệu này bằng một pull request thay vì lách quy ước.

## 1. Ngôn ngữ

- **Giao diện, tin nhắn bot, tài liệu cho người dùng:** tiếng Việt, có dấu đầy đủ.
- **Code (tên biến, hàm, file, bảng, cột, commit, tên nhánh):** tiếng Anh.
- **Chú thích trong code:** tiếng Anh hoặc tiếng Việt đều được, nhưng cùng một file chỉ dùng một thứ tiếng.
- **Tài liệu nội bộ (thư mục `docs/`):** tiếng Việt.
- Mọi chuỗi hiển thị cho người dùng nằm trong một chỗ tập trung (file chuỗi hoặc module `copy`), không rải trong code. Giọng văn theo mục 10 của `02-style-ui-ux.md`.

## 2. Cấu trúc thư mục (đề xuất)

```
/
├─ docs/                  # 5 file tài liệu này và ghi chú quyết định
├─ src/
│  ├─ app/                # web: trang và API route
│  ├─ bot/                # xử lý Telegram (webhook, callback, soạn tin)
│  ├─ planner/            # logic thuần: khoảng trống, chấm điểm, xếp giờ (KHÔNG gọi AI)
│  ├─ ai/                 # gọi model: prompt, schema, bộ chuyển đổi nhà cung cấp
│  ├─ db/                 # schema, migration, truy vấn
│  ├─ channels/           # lớp kênh gửi tin (telegram, sau này zalo)
│  ├─ lib/                # tiện ích dùng chung (thời gian, mã hóa, log)
│  └─ copy/               # chuỗi giao diện và khuôn tin nhắn
├─ tests/                 # kiểm thử (đặt cạnh module nếu dùng *.test.ts)
├─ prompts/               # nội dung prompt có đánh phiên bản
└─ scripts/               # script bảo trì, dữ liệu mẫu
```

Quy tắc phụ thuộc: `planner` không import từ `ai`, `bot`, `app`, `db`. `planner` chỉ nhận dữ liệu vào và trả kết quả ra (hàm thuần). `bot` và `app` được gọi `planner`, `ai`, `db`.

## 3. Đặt tên

| Đối tượng | Quy ước | Ví dụ |
|---|---|---|
| File và thư mục | `kebab-case` | `free-slots.ts` |
| Biến, hàm | `camelCase` | `computeFreeSlots` |
| Kiểu, interface, component | `PascalCase` | `DailyPlan`, `GoalCard` |
| Hằng số cấu hình | `UPPER_SNAKE_CASE` | `MAX_ACTIVE_GOALS` |
| Bảng và cột DB | `snake_case`, bảng số nhiều | `daily_plans`, `goal_id` |
| Biến môi trường | `UPPER_SNAKE_CASE` | `TELEGRAM_BOT_TOKEN` |
| Hàm trả boolean | tiền tố `is`, `has`, `can` | `isLocked` |

Dùng đúng thuật ngữ ở mục 5 của `01-mo-ta-du-an.md` (goal, task, block, habit, morning message, evening message). Không tạo từ đồng nghĩa mới.

## 4. Git

- Nhánh chính: `main`, luôn chạy được. Repo: https://github.com/anhquocps-hub/assistant_habit_ai
- **Dự án cá nhân, làm một mình: commit và đẩy thẳng lên `main`** (quyết định 2026-11-23). Chạy `lint`, `typecheck`, `test` ở máy trước khi đẩy; CI chạy lại trên GitHub.
- Khi có thêm người cùng làm: chuyển sang nhánh `loại/mô-tả-ngắn` (ví dụ `feat/evening-review`) và pull request.
- Commit theo dạng Conventional Commits, viết bằng tiếng Anh:
  - `feat: add habit merge suggestion`
  - `fix: reject callback from locked message`
  - `docs`, `refactor`, `test`, `chore`.
- Mỗi commit làm một việc. Pull request nhỏ (dưới khoảng 400 dòng thay đổi nếu được).
- Mô tả PR gồm: làm gì, vì sao, cách kiểm tra, ảnh chụp nếu đổi giao diện.

## 5. Phong cách code

- Ngôn ngữ chính TypeScript, bật chế độ `strict`. Không dùng `any` trừ khi có chú thích lý do.
- Định dạng tự động bằng Prettier, kiểm tra bằng ESLint. Code không qua lint thì không merge.
- Ưu tiên hàm thuần, ít trạng thái chung. Hàm dài hơn khoảng 50 dòng thì cân nhắc tách.
- Kiểm tra dữ liệu vào ở **biên hệ thống** (API, webhook, kết quả từ AI) bằng schema (Zod). Bên trong tin tưởng kiểu dữ liệu.
- Xử lý lỗi rõ ràng. Không nuốt lỗi im lặng. Lỗi cho người dùng thấy phải theo giọng văn ở tài liệu style.

## 6. Thời gian và múi giờ

Đây là nguồn lỗi lớn nhất của ứng dụng lịch, nên quy ước chặt:

- Mốc thời gian tuyệt đối (đã xảy ra, đã gửi) lưu **UTC** (`timestamptz`).
- Giờ trong ngày của người dùng (giờ thức, giờ học, giờ nhận tin) lưu dạng **số phút kể từ 00:00** hoặc chuỗi `HH:mm`, kèm **múi giờ IANA** của người dùng (mặc định `Asia/Ho_Chi_Minh`).
- Thứ trong tuần dùng số 0 đến 6, **0 là Thứ hai** (khớp với giao diện T2 đến CN).
- Mọi phép tính "hôm nay", "sáng mai" dùng múi giờ của người dùng, không dùng múi giờ của server.
- Bước làm tròn giờ: 5 phút khi xếp việc, 15 phút khi người dùng kéo trên lưới.
- Hàm thời gian dùng chung đặt ở `lib/time`. Không tự cộng trừ phút rải rác ở nơi khác.

## 7. Dữ liệu và cơ sở dữ liệu

- Mọi thay đổi cấu trúc bằng **migration** có đánh số, không sửa tay trên môi trường chạy.
- Mỗi bảng có `id`, `created_at`, `updated_at`. Dữ liệu của người dùng luôn có `user_id` và truy vấn luôn lọc theo `user_id`.
- Xóa mềm (`deleted_at`) cho mục tiêu, việc, thói quen để giữ lịch sử thống kê.
- Trạng thái việc dùng giá trị cố định: `pending`, `done`, `postponed`, `dropped`, `unknown`. Người dùng không phản hồi ghi `unknown`, **không** ghi `dropped`. (`partial` dành cho sau MVP, chưa dùng.)
- Trạng thái thói quen trong ngày: `done`, `unknown`. Không có `skipped`.
- Nguồn dữ liệu duy nhất cho một ngày là bản ghi trạng thái trong DB. Tin sáng và tin tối chỉ là hai cách hiển thị cùng dữ liệu đó.

## 8. Quy tắc dùng AI

- **AI không tính giờ.** Giờ bắt đầu và kết thúc do `planner` tính. AI chỉ làm: tạo và tách việc, ước lượng thời lượng và độ khó, viết lời nhắn và lý do.
- Mọi lệnh gọi AI trả **dữ liệu có cấu trúc** và phải qua kiểm tra schema. Không đạt thì gọi lại tối đa 1 đến 2 lần rồi báo lỗi gọn cho người dùng.
- Prompt nằm trong `prompts/`, có số phiên bản, và được lưu cùng kết quả (để truy vết khi chất lượng thay đổi).
- Giữ prompt ngắn gọn, đưa vào đúng dữ liệu cần thiết. Không gửi thông tin nhận dạng cá nhân không liên quan.
- Mọi kết quả AI hiển thị cho người dùng như **bản đề xuất**: người dùng xem và sửa được trước khi áp dụng. Việc AI ước tính thời lượng phải có nhãn "ước tính".
- Lệnh gọi AI dùng **API key của chính người dùng**. Không dùng key của dự án cho việc của người dùng. Lỗi từ nhà cung cấp (hết hạn mức, key sai) phải được hiển thị bằng lời dễ hiểu.
- Thay đổi prompt phải kèm kiểm thử trên bộ mục tiêu mẫu (xem `05-lo-trinh.md`).

## 9. Bảo mật và quyền riêng tư

- **API key của người dùng:** mã hóa (AES-256-GCM) trước khi lưu, khóa chính nằm ở biến môi trường hoặc dịch vụ quản lý khóa, không nằm trong code hay DB. Chỉ giải mã khi cần gọi model. **Không bao giờ ghi key vào log**, không trả key về trình duyệt sau khi đã lưu (chỉ hiện 4 ký tự cuối).
- Không commit bí mật (`.env`, token, khóa). Dùng `.env.example` liệt kê tên biến, không kèm giá trị.
- Webhook Telegram dùng `secret_token` và kiểm tra ở mỗi request. Endpoint của cron có khóa riêng.
- Callback từ nút bấm phải kiểm tra: người bấm đúng là chủ tài khoản, tin còn hiệu lực (chưa khóa), ngày trong `callback_data` khớp.
- Dữ liệu cá nhân (mục tiêu, lịch) chỉ dùng cho chức năng của sản phẩm. Cho phép người dùng xóa toàn bộ dữ liệu và ngắt liên kết Telegram.
- Log không chứa nội dung mục tiêu hoặc tin nhắn của người dùng ở mức thông thường. Chỉ ghi định danh và mã sự kiện.

## 10. Quy ước cho bot Telegram

- `callback_data` ngắn gọn (tối đa 64 byte), theo dạng `loại:ngày:số-việc:hành-động`, ví dụ `t:20261123:1:done`.
- Mọi callback phải được trả lời (`answerCallbackQuery`) và xử lý **idempotent**: bấm hai lần cho cùng kết quả.
- Khi người dùng bấm, **sửa tin hiện có** thay vì gửi tin mới, để khung chat không dài ra.
- Lưu `message_id` của tin sáng và tin tối để khóa và sửa về sau.
- Tin nhắn dài tối đa theo giới hạn của Telegram. Tránh quá 3 việc và 3 thói quen mỗi tin.
- Không gửi tin nhắc ngoài hai tin sáng và tối trong MVP, trừ khi người dùng bật.
- Nhóm gọi bot là **lớp kênh** (`channels/`) có giao diện chung, để thêm Zalo sau mà không đụng logic lõi.

## 11. Kiểm thử

- `planner` bắt buộc có **kiểm thử đơn vị** đầy đủ: khoảng trống, chấm điểm, xếp giờ, việc dài hơn khoảng trống, ngày không có chỗ, ranh giới nửa đêm, múi giờ.
- Kiểm thử bằng dữ liệu mẫu cố định (fixture) gồm cả trường hợp xấu: lịch kín, hạn chót đã qua, mục tiêu không có việc.
- Phần gọi AI được kiểm thử bằng **bộ mục tiêu mẫu** (khoảng 10 mục tiêu thật) và kiểm tra tự động: đúng schema, số phút hợp lý, tổng thời lượng khả thi. Đánh giá chất lượng nội dung do người xem xét.
- Bot: kiểm thử luồng callback (tick, tick lại, bấm vào tin đã khóa).
- Lỗi đã sửa thì thêm một kiểm thử để không tái diễn.

## 12. Ghi log và theo dõi

- Log có cấu trúc (JSON), có `user_id` (đã băm hoặc nội bộ), `request_id`, mã sự kiện.
- Theo dõi: tin gửi thành công hoặc thất bại, thời gian gọi AI, tỷ lệ kiểm tra schema thất bại, lỗi webhook.
- Có công cụ báo lỗi cho cả web và worker.

## 13. Quy trình review và hoàn thành

Một thay đổi coi là **xong** khi:
- [ ] Chạy được và đã tự kiểm tra các trường hợp chính.
- [ ] Có kiểm thử cho logic mới (bắt buộc với `planner`).
- [ ] Lint và kiểm tra kiểu đều qua.
- [ ] Chuỗi hiển thị đúng giọng văn, không cứng trong code.
- [ ] Không lộ bí mật, không ghi key hoặc nội dung cá nhân vào log.
- [ ] Giao diện mới đúng token và hành vi trong `02-style-ui-ux.md`, kèm ảnh chụp trong PR.
- [ ] Tài liệu liên quan đã cập nhật nếu hành vi sản phẩm thay đổi.
- [ ] Có ít nhất một người xem lại (nếu làm một mình thì tự đọc lại diff trước khi merge).

## 14. Quyết định và thay đổi

- Quyết định kỹ thuật hoặc sản phẩm quan trọng ghi ngắn trong `docs/decisions.md`: bối cảnh, lựa chọn, lý do, ngày.
- Các ràng buộc sản phẩm ở mục 4 của `01-mo-ta-du-an.md` (3 mục tiêu, 3 việc, giới hạn thói quen) chỉ đổi khi có dữ liệu người dùng và ghi lại lý do.
