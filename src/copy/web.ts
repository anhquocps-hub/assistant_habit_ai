/** Web UI strings (Vietnamese). Voice: docs/02 §10 — "bạn", short, active, no emoji. */
import type { CompletenessHint } from "@/lib/completeness";

export const WEEKDAY_SHORT = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"] as const;
export const WEEKDAY_LONG = [
  "Thứ hai",
  "Thứ ba",
  "Thứ tư",
  "Thứ năm",
  "Thứ sáu",
  "Thứ bảy",
  "Chủ nhật",
] as const;

export const webCopy = {
  appName: "Trợ lý 3 việc",
  tagline: "Mỗi sáng một tin nhắn với 3 việc quan trọng nhất, xếp đúng vào giờ bạn rảnh.",
  landing: {
    lead: "Bạn đặt mục tiêu, lịch tuần và danh sách việc. Mỗi sáng bot Telegram nhắn 3 việc nên làm, kèm giờ hợp lý. Bạn chỉ cần bấm xong.",
    start: "Bắt đầu thiết lập",
    deleted: "Đã xóa toàn bộ dữ liệu của bạn.",
  },
  login: {
    title: "Đăng nhập",
    hint: "Nhập email, mình gửi một link đăng nhập. Không cần mật khẩu.",
    email: "Email",
    send: "Gửi link đăng nhập",
    sending: "Đang gửi…",
    sent: (email: string) =>
      `Đã gửi link tới ${email}. Mở email và bấm link để vào. Link có hạn 1 giờ.`,
    spam: "Không thấy email? Xem thư mục Spam hoặc Quảng cáo.",
    resend: "Gửi lại link",
    sendIn: (seconds: number) => `Gửi lại sau ${seconds} giây`,
    again: "Dùng email khác",
    errors: {
      email: "Email chưa đúng. Kiểm tra lại giúp mình nhé.",
      rate: "Bạn vừa yêu cầu nhiều lần. Đợi vài phút rồi thử lại.",
      config: "Máy chủ chưa cấu hình xong phần đăng nhập. Báo người quản lý giúp mình nhé.",
      server: "Chưa gửi được email. Thử lại sau ít phút nhé.",
      link: "Link đăng nhập đã hết hạn hoặc đã dùng rồi. Hãy gửi link mới.",
    },
  },
  header: {
    hint: "Nhập thông tin ở bên trái, tin nhắn Telegram bên phải đổi theo ngay.",
    signOut: "Đăng xuất",
  },
  steps: ["Hồ sơ", "Mục tiêu", "Lịch tuần", "Thói quen và kết nối"] as const,
  nav: {
    back: "Quay lại",
    saveNext: "Lưu và tiếp",
    saveDone: "Lưu",
    saving: "Đang lưu…",
    saved: "Đã lưu.",
  },
  profile: {
    title: "Hồ sơ hằng ngày",
    hint: "Bot dựa vào các giờ này để biết lúc nào được nhắn và nên xếp việc vào khoảng nào.",
    wake: "Giờ thức dậy",
    sleep: "Giờ đi ngủ",
    morning: "Nhận tin sáng lúc",
    evening: "Tin tối lúc",
    eveningHint: "Tin tối để chốt ngày sẽ có ở bản sau.",
    focusStart: "Giờ tập trung tốt nhất, từ",
    focusEnd: "đến",
    focusHint:
      "Việc của mục tiêu ưu tiên cao được xếp vào khoảng này trước. Bỏ trống nếu không có.",
    session: "Một phiên tập trung",
    sessionHint: "Việc dài được chia thành nhiều phiên, nghỉ 10 phút giữa các phiên.",
    timeZone: "Múi giờ",
    minutes: (n: number) => `${n} phút`,
  },
  goals: {
    title: "3 mục tiêu quan trọng nhất",
    hint: "Mục tiêu có hạn chót và trình độ hiện tại thì bot mới biết việc nào gấp. Thứ tự từ trên xuống là thứ tự ưu tiên.",
    priority: (n: number) => `Ưu tiên ${n}`,
    name: "Mục tiêu",
    namePh: "Ví dụ: Đạt IELTS 7.0",
    deadline: "Hạn chót",
    level: "Trình độ hoặc tiến độ hiện tại",
    levelPh: "Đang ở đâu rồi?",
    add: "+ Thêm mục tiêu",
    up: "Tăng ưu tiên",
    down: "Giảm ưu tiên",
    more: "Thêm thao tác",
    toWaiting: "Chuyển vào danh sách chờ",
    remove: "Xóa mục tiêu",
    removeConfirm: "Xóa mục tiêu này và danh sách việc của nó?",
    markDone: "Đã hoàn thành",
    waitingTitle: "Danh sách chờ",
    waitingHint:
      "Tối đa 3 mục tiêu chạy cùng lúc. Muốn đưa một mục tiêu lên, hãy chuyển một mục tiêu đang chạy vào chờ hoặc đánh dấu hoàn thành.",
    activate: "Đưa lên chạy",
    activateFull: "Đã đủ 3 mục tiêu đang chạy.",
    doneTitle: "Đã hoàn thành",
    empty: "Chưa có mục tiêu nào. Bấm thêm mục tiêu để bắt đầu.",
    progress: (d: number, n: number) => `${d}/${n} việc xong`,
    next: (t: string) => `Tiếp theo: ${t}`,
    allDone: "đã xong hết",
    noTasks: "Chưa có việc nào",
    openTasks: "Xem và chỉnh danh sách việc",
    addTasks: "Thêm danh sách việc",
  },
  tasks: {
    back: "← Quay lại mục tiêu",
    hint: "Việc đầu danh sách là việc bot ưu tiên xếp cho hôm nay. Muốn làm việc nào trước thì bấm ⤒ để đẩy lên đầu.",
    empty: "Chưa có việc nào. Thêm từng việc ở dưới, mỗi việc kèm số phút.",
    addPh: "Thêm một việc, rồi nhấn Enter",
    add: "Thêm",
    minutes: "phút",
    next: "Việc tiếp theo",
    done: "Đã xong",
    name: "Tên việc",
    mins: "Số phút",
    top: "Đẩy lên đầu",
    up: "Lên một bậc",
    down: "Xuống một bậc",
    del: "Xóa việc",
    backDone: "Xong, quay lại mục tiêu",
    estimate: "ước tính",
    dropped: (n: number) => `Đã bỏ (${n})`,
    droppedHint:
      "Những việc bạn bấm Bỏ ở tin tối. Bot không xếp lại các việc này. Bấm Khôi phục để đưa việc về cuối danh sách.",
    restore: "Khôi phục",
  },
  aiBox: {
    title: "Tạo lộ trình bằng AI",
    hint: "AI đề xuất việc cho 2 tuần tới, dựa trên mục tiêu, trình độ, giờ rảnh thật của bạn và các việc đã có. Bạn xem trước rồi mới nhận.",
    note: "Ghi chú thêm cho AI (không bắt buộc)",
    notePh: "Ví dụ: chỉ học buổi tối, đang dùng giáo trình Cambridge 18, yếu phần Speaking",
    generate: "Tạo lộ trình bằng AI",
    generateMore: "Tạo tiếp 2 tuần",
    noKey: "Thêm API key ở bước 4 để dùng AI",
    loading:
      "Đang tạo lộ trình… thường mất 30 đến 60 giây, cổng chậm có thể lâu hơn. Bạn cứ để trang mở.",
    cancel: "Hủy",
    cost: "Mỗi lần tạo tính phí vào tài khoản model của bạn.",
    resultTitle: (n: number) => `AI đề xuất ${n} việc cho 2 tuần tới`,
    week: (n: number) => `Tuần ${n}`,
    laterTitle: "Các giai đoạn sau",
    assumptionsTitle: "Giả định của AI",
    hours: (m: number) => `${Math.round(m / 6) / 10} giờ`,
    tight: (need: string, have: string) =>
      `Hơi sát: cả lộ trình cần khoảng ${need}, bạn có khoảng ${have} đến hạn chót.`,
    insufficient: (need: string, have: string) =>
      `Không đủ thời gian: cần khoảng ${need}, bạn chỉ có khoảng ${have} đến hạn chót. Cân nhắc dời hạn chót, bớt việc hoặc dành thêm giờ.`,
    deadlinePassed: "Hạn chót đã qua. Hãy dời hạn chót trước khi lên lộ trình.",
    weekly: (m: number) =>
      `Giờ dành cho mục tiêu này: khoảng ${Math.round(m / 6) / 10} giờ mỗi tuần.`,
    append: "Thêm vào cuối danh sách",
    replace: "Thay thế danh sách hiện có",
    discard: "Bỏ đề xuất",
    accepted: (n: number) => `Đã thêm ${n} việc. Nhớ bấm "Lưu và tiếp" để lưu.`,
  },
  importBox: {
    title: "Dán danh sách có sẵn",
    hint: 'Mỗi dòng một việc. Có thể ghi kèm số phút, ví dụ "Viết bài Task 2 - 60p", "(45\')", "1h30". Dán từ Notes, Notion, Excel hay ChatGPT đều được.',
    placeholder: "- Học 20 từ vựng (30p)\n- Viết bài Task 2 - 60 phút\n- Làm đề Reading 1h",
    defaultMinutes: "Số phút cho dòng không ghi",
    read: "Đọc danh sách",
    readCount: (n: number) => `Đọc được ${n} việc. Xem lại rồi chọn cách nhập:`,
    more: (n: number) => `và ${n} việc nữa`,
    skipped: (n: number) => `Bỏ qua ${n} dòng không phải việc (tiêu đề, gạch ngang…).`,
    usesDefault: "mặc định",
    doneTag: "đã xong",
    append: "Thêm vào cuối danh sách",
    replace: "Thay thế danh sách hiện có",
    cancel: "Hủy",
    empty: "Không đọc được việc nào. Mỗi dòng một việc nhé.",
    imported: (n: number) => `Đã nhập ${n} việc.`,
    replaceTitle: "Thay thế cả danh sách?",
    replaceBody: (done: number) =>
      `Danh sách hiện có ${done} việc đã xong. Thay thế sẽ bỏ cả các việc đó khỏi danh sách.`,
    replaceOk: "Thay thế",
  },
  week: {
    title: "Lịch cố định trong tuần",
    hint: "Bấm hoặc kéo trên lưới để thêm khối bận lặp lại mỗi tuần. Bot không xếp việc đè lên đó.",
    viewing: (d: string) => `Ngày đang xem thử: ${d}`,
    legendBlock: "Lịch bận",
    legendHabit: "Thói quen",
    legendTask: "Việc bot xếp (bấm tên ngày để đổi)",
    editorHint:
      "Bấm hoặc kéo trên lưới để thêm khối bận. Kéo khối để dời sang giờ hoặc ngày khác, kéo mép dưới để đổi giờ kết thúc. Bấm vào khối để đổi tên hoặc xóa. Trên điện thoại, chạm vào ô trống để thêm.",
    newBlock: "Khối mới",
    day: "Thứ",
    from: "Từ giờ",
    to: "Đến giờ",
    name: "Tên khối",
    del: "Xóa khối",
    add: "+ Thêm khối bằng tay",
    endError: "Giờ kết thúc phải sau giờ bắt đầu.",
    count: (n: number) => `${n} khối bận trong tuần.`,
    repeat: "Lặp lại",
    repeatOptions: { 1: "Mỗi tuần", 2: "2 tuần một lần", 3: "3 tuần một lần" } as Record<
      number,
      string
    >,
    repeatShort: (n: number) => (n === 1 ? "" : `${n} tuần/lần`),
    startWeek: "bắt đầu từ tuần",
    weekOf: (monday: string) => `${monday.slice(8, 10)}/${monday.slice(5, 7)}`,
    offWeek: "Không có trong tuần đang xem",
    listTitle: (n: number) => `Lịch cố định trong tuần (${n})`,
    listEmpty: "Chưa có khối lịch nào.",
    edit: "Sửa",
  },
  habits: {
    title: "Thói quen",
    hint: (n: number) => `Tháng đầu tối đa 3 thói quen (${n}/3). Sáng bot nhắc thói quen của ngày.`,
    name: "Tên thói quen",
    time: "Giờ làm",
    duration: "Số phút",
    del: "Xóa thói quen",
    add: "+ Thêm thói quen",
    full: "Đã đủ 3 thói quen. Khi bạn giữ vững thói quen cũ, app sẽ mở thêm chỗ.",
    newHabit: "Thói quen mới",
    chainTitle: "Ngủ sớm → dậy sớm",
    chainSleep: "Ngủ lúc",
    chainWake: "dậy lúc",
    sleepHours: (h: number) => `Ngủ ${h} giờ.`,
    sleepShort: (h: number) => `Ngủ ${h} giờ, hơi ít. Nên ngủ khoảng 7 giờ trở lên.`,
    chainTip: (a: string, b: string) =>
      `"${a}" và "${b}" đi liền nhau: không thể ngủ muộn mà dậy sớm. Gộp thành một thói quen.`,
    nearTip: (a: string, b: string, gap: number) =>
      `"${a}" và "${b}" cách nhau ${gap} phút. Gộp thành một chuỗi để dễ nhớ và dễ giữ.`,
    merge: "Gộp",
    lateTip: (name: string, at: string, evening: string) =>
      `"${name}" lúc ${at} nằm sau giờ tin tối (${evening}). Tối nay bot không hỏi thói quen này, mà hỏi ở tin sáng mai.`,
    moveEvening: (t: string) => `Dời tin tối sang ${t}`,
    noTime: "Không cố định giờ",
  },
  telegram: {
    title: "Kết nối Telegram",
    hint: "Bấm tạo mã, rồi mở bot và bấm Start. Không cần số điện thoại.",
    create: "Tạo mã liên kết",
    code: "Mã của bạn",
    open: "Mở bot trên Telegram",
    manual: (bot: string) => `Hoặc nhắn cho @${bot}: /start kèm mã ở trên.`,
    waiting: "Đang chờ bạn bấm Start trong Telegram…",
    expires: "Mã có hạn 15 phút.",
    linked: (t: string) => `Đã kết nối. Tin sáng gửi lúc ${t}.`,
    unlink: "Ngắt kết nối",
    unlinkConfirm: "Ngắt kết nối Telegram? Bot sẽ ngừng nhắn tin cho bạn.",
  },
  apiKey: {
    title: "Model AI và API key (không bắt buộc)",
    hint: "Dùng để tạo lộ trình bằng AI và để chat với bot trên Telegram. Bạn tự trả phí cho nhà cung cấp. Key được mã hóa trước khi lưu và không bao giờ hiện lại đầy đủ.",
    privacy:
      "Khi bạn chat với bot hoặc tạo lộ trình, mục tiêu, danh sách việc, lịch tuần, thói quen và tin nhắn của bạn được gửi tới nhà cung cấp AI bạn chọn ở đây (hoặc tới cổng bạn nhập), dùng key của bạn. Ứng dụng không dùng dữ liệu này vào việc khác. Tin chat được giữ 7 ngày, gõ /quen trên Telegram để xóa ngay.",
    provider: "Nhà cung cấp",
    providers: {
      anthropic: "Claude (Anthropic)",
      openai: "OpenAI",
      openai_compatible: "Cổng tương thích OpenAI (địa chỉ riêng)",
    },
    key: "API key",
    keyPh: "Dán key vào đây",
    show: "Hiện",
    hide: "Ẩn",
    baseUrl: "Địa chỉ cổng",
    baseUrlPh: "https://ten-cong.vn/v1",
    gatewayWarn:
      "Cổng bên thứ ba nhìn thấy key và mọi nội dung gửi qua nó. Chỉ dùng cổng bạn tin tưởng.",
    model: "Tên model (không bắt buộc)",
    modelPh: "Ví dụ: gpt-6.2-sol",
    save: "Kiểm tra và lưu key",
    checking: "Đang kiểm tra key…",
    saved: (last4: string) => `Đã lưu key ••••${last4}.`,
    remove: "Xóa key",
  },
  account: {
    title: "Tài khoản",
    signedIn: (email: string) => `Đang đăng nhập: ${email}`,
    deleteTitle: "Xóa toàn bộ dữ liệu",
    deleteHint:
      "Xóa mục tiêu, việc, lịch, thói quen, lịch sử tin nhắn, API key và ngắt Telegram. Không hoàn tác được. Gõ XÓA để xác nhận.",
    deleteBtn: "Xóa vĩnh viễn",
  },
  side: {
    filled: "dữ liệu đã đủ",
    dayCap: "Xem thử theo ngày",
    bot: "bot",
    note: "Tin xem thử dùng đúng cách xếp việc của bot thật.",
    preview: "Bấm nút để thử tick như trên Telegram.",
    empty: "Thêm mục tiêu và việc để thấy tin sáng mẫu.",
    whichMessage: "Chọn tin để xem thử",
    morningTab: "Tin sáng",
    eveningTab: "Tin tối",
    eveningPreview:
      "Mỗi việc có Xong, Hoãn, Bỏ. Hoãn: mai được ưu tiên hơn. Bỏ: bỏ hẳn khỏi lộ trình. Bấm để thử.",
    eveningEmpty: "Hôm nay không có việc và thói quen nào để hỏi, nên bot không gửi tin tối.",
    prevWeek: "Tuần trước",
    nextWeek: "Tuần sau",
    weekLabel: (offset: number, monday: string) =>
      offset === 0
        ? "Tuần này"
        : offset === 1
          ? "Tuần sau"
          : `Tuần từ ${monday.slice(8, 10)}/${monday.slice(5, 7)}`,
  },
  feedback: {
    saved: "Đã lưu.",
    savedAll: (t: string) => `Đã lưu. Sáng mai bot nhắn bạn lúc ${t}.`,
    goalToWaiting: "Đã đủ 3 mục tiêu đang chạy, nên mục tiêu mới được thêm vào danh sách chờ.",
    activateFull:
      "Đã đủ 3 mục tiêu đang chạy. Hãy chuyển một mục tiêu vào chờ hoặc đánh dấu hoàn thành trước.",
    telegramLinked: "Đã kết nối Telegram.",
    keySaved: "Đã kiểm tra và lưu API key.",
    blockDeleted: "Đã xóa khối lịch.",
  },
  confirm: {
    removeGoalTitle: "Xóa mục tiêu này?",
    removeGoalBody: "Danh sách việc của mục tiêu cũng bị xóa. Lịch sử tin nhắn cũ vẫn giữ.",
    removeGoalOk: "Xóa mục tiêu",
    unlinkTitle: "Ngắt kết nối Telegram?",
    unlinkBody: "Bot sẽ ngừng nhắn tin cho bạn cho đến khi bạn kết nối lại.",
    unlinkOk: "Ngắt kết nối",
    keep: "Giữ lại",
  },
  errors: {
    server: "Có lỗi khi lưu. Thử lại sau ít giây nhé.",
    invalid: "Dữ liệu chưa hợp lệ. Kiểm tra lại các ô màu đỏ.",
    title: "Hãy đặt tên.",
    date: "Hãy chọn ngày.",
    same_as_wake: "Giờ ngủ phải khác giờ thức.",
    focus_range: "Giờ tập trung: giờ kết thúc phải sau giờ bắt đầu, hoặc bỏ trống cả hai.",
    max_active: "Tối đa 3 mục tiêu đang chạy.",
    end_before_start: "Có khối bận có giờ kết thúc không sau giờ bắt đầu.",
    weekdays: "Mỗi thói quen cần ít nhất một ngày trong tuần.",
    max_habits: "Tối đa 3 thói quen.",
    no_key: "Chưa có API key. Thêm key ở bước 4 để dùng AI.",
    goal_not_found: "Không tìm thấy mục tiêu này. Hãy lưu bước 2 rồi thử lại.",
    no_profile: "Hãy lưu giờ thức, giờ ngủ ở bước 1 trước, để AI biết bạn rảnh bao nhiêu.",
    key_unreadable: "Không đọc được key đã lưu. Hãy nhập lại key ở bước 4.",
    ai_invalid_key: "API key không dùng được. Kiểm tra lại key ở bước 4.",
    ai_no_credit: "Tài khoản model của bạn đã hết hạn mức. Hãy nạp thêm rồi thử lại.",
    ai_rate_limited: "Nhà cung cấp đang giới hạn số lần gọi. Đợi khoảng một phút rồi thử lại.",
    ai_overloaded: "Máy chủ của nhà cung cấp đang quá tải. Thử lại sau ít phút nhé.",
    ai_timeout: "Tạo lộ trình lâu hơn dự kiến nên đã dừng. Thử lại nhé.",
    ai_refusal: "Model từ chối tạo lộ trình cho mục tiêu này. Thử viết lại mục tiêu rõ hơn.",
    ai_truncated: "Lộ trình quá dài nên bị cắt giữa chừng. Thử thu hẹp mục tiêu.",
    ai_schema_invalid:
      "Model trả về kết quả sai định dạng nhiều lần. Thử lại, hoặc đổi model ở bước 4.",
    ai_unknown: "Có lỗi khi gọi model. Kiểm tra key, địa chỉ cổng và tên model ở bước 4.",
    anchor_missing: "Khối lặp 2 hoặc 3 tuần một lần cần chọn tuần bắt đầu.",
    time_zone: "Múi giờ không hợp lệ.",
    key_short: "Key quá ngắn. Kiểm tra lại giúp mình.",
    confirm: "Hãy gõ đúng chữ XÓA để xác nhận.",
    gateway_invalid: "Địa chỉ cổng chưa đúng. Ví dụ: https://ten-cong.vn/v1",
    gateway_not_https: "Địa chỉ cổng phải bắt đầu bằng https://",
    gateway_has_credentials: "Đừng ghi tên đăng nhập hay mật khẩu trong địa chỉ cổng.",
    gateway_private_host: "Địa chỉ cổng phải là một trang công khai trên Internet.",
    gateway_unresolvable: "Không tìm thấy địa chỉ cổng này. Kiểm tra lại tên miền.",
    key_invalid_key: "Key không dùng được. Kiểm tra lại key hoặc tạo key mới.",
    key_no_credit: "Tài khoản model đã hết hạn mức. Hãy nạp thêm rồi thử lại.",
    key_rate_limited: "Nhà cung cấp đang giới hạn số lần gọi. Đợi khoảng một phút rồi thử lại.",
    key_overloaded: "Máy chủ của nhà cung cấp đang quá tải. Thử lại sau ít phút nhé.",
    key_timeout: "Kiểm tra key quá lâu nên đã dừng. Kiểm tra địa chỉ cổng hoặc thử lại.",
    key_unknown: "Không kiểm tra được key. Kiểm tra lại nhà cung cấp, địa chỉ cổng và key.",
  } as Record<string, string>,
};

export function errorText(code: string): string {
  return webCopy.errors[code] ?? webCopy.errors.server!;
}

export function completenessHintText(h: CompletenessHint): string {
  switch (h.code) {
    case "profile":
      return "Lưu giờ thức, giờ ngủ ở bước 1";
    case "goal":
      return "Thêm ít nhất một mục tiêu";
    case "goal_title":
      return `Đặt tên cho mục tiêu ${h.n}`;
    case "goal_deadline":
      return `Thêm hạn chót cho mục tiêu ${h.n}`;
    case "goal_level":
      return `Ghi trình độ hiện tại của mục tiêu ${h.n}`;
    case "goal_tasks":
      return `Thêm danh sách việc cho mục tiêu ${h.n}`;
    case "blocks":
      return "Thêm lịch bận trong tuần ở bước 3";
    case "habit":
      return "Thêm một thói quen ở bước 4";
    case "telegram":
      return "Kết nối Telegram ở bước 4 để nhận tin";
    case "done":
      return "Đủ dữ liệu. Sáng mai bot nhắn bạn.";
  }
}
