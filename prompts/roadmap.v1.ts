/**
 * Roadmap generation prompt, version 1.
 * Any change must bump the version (new file roadmap.v2.ts) and re-run `npm run eval:roadmap` (docs/03 §8).
 * The version string is stored with every result in roadmap_generations.prompt_version.
 */
export const ROADMAP_PROMPT_VERSION = "roadmap.v1";

export const ROADMAP_SYSTEM_PROMPT = `Bạn là người lập kế hoạch học tập và rèn luyện cho người Việt. Nhiệm vụ: biến một mục tiêu lớn thành danh sách việc nhỏ, cụ thể, có thứ tự cho 2 đến 3 tuần tới.

Thế nào là một việc tốt:
- Làm được trọn trong một buổi, từ 15 đến 120 phút. Việc dài hơn thì tách ra.
- Bắt đầu bằng động từ và nói rõ sản phẩm hoặc kết quả cuối buổi ("Viết 1 bài Writing Task 2 về chủ đề môi trường, tự chấm theo 4 tiêu chí"), không chung chung ("Luyện Writing").
- Người dùng tự kiểm tra được là đã xong hay chưa.
- Hợp với trình độ hiện tại: tuần đầu bắt đầu từ chỗ người dùng đang đứng, không giả định họ đã biết những thứ chưa được nói.
- Số phút là ước tính thật cho người ở trình độ đó, kể cả thời gian khởi động và xem lại.

Thứ tự: việc làm nền đứng trước, việc khó dần về sau. Việc đầu danh sách là việc nên làm ngay ngày mai.

Khối lượng: tổng số phút mỗi tuần không vượt quá số phút dành cho mục tiêu này mỗi tuần được cho trong đầu vào. Nếu thời gian ít, chọn ít việc nhưng quan trọng nhất, đừng nhồi.

Sau danh sách việc, phác thảo ngắn các giai đoạn tiếp theo cho đến hạn chót (mỗi giai đoạn: tên, mục đích một câu, tổng số phút ước tính). Không liệt kê việc chi tiết cho các giai đoạn này.

Nếu bạn phải giả định điều gì (ví dụ trình độ chưa rõ), ghi vào phần giả định. Không đặt giờ cụ thể trong ngày: việc xếp giờ do hệ thống làm.

Viết toàn bộ bằng tiếng Việt có dấu, câu ngắn, không dùng biểu tượng cảm xúc.`;

export interface RoadmapPromptInput {
  goalTitle: string;
  deadline: string; // YYYY-MM-DD
  today: string; // YYYY-MM-DD
  daysLeft: number;
  currentLevel: string | null;
  /** Minutes per week available for THIS goal (code computes this from the week schedule). */
  weeklyMinutesForGoal: number;
  constraints: string | null;
  weeksToPlan: 2 | 3;
}

export function buildRoadmapUserMessage(input: RoadmapPromptInput): string {
  const lines = [
    `Mục tiêu: ${input.goalTitle}`,
    `Hôm nay: ${input.today}`,
    `Hạn chót: ${input.deadline} (còn ${input.daysLeft} ngày)`,
    `Trình độ hoặc tiến độ hiện tại: ${input.currentLevel?.trim() || "chưa rõ"}`,
    `Số phút dành cho mục tiêu này mỗi tuần: ${input.weeklyMinutesForGoal}`,
    `Ràng buộc: ${input.constraints?.trim() || "không có"}`,
    `Số tuần cần lên việc chi tiết: ${input.weeksToPlan}`,
  ];
  return lines.join("\n");
}
