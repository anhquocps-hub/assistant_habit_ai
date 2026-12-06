/** Sample setup data for chat tests. Only imported by *.test.ts files. */
import type { ChatSetup } from "./apply-ops";

export const G1 = "11111111-1111-4111-8111-111111111111";
export const G2 = "22222222-2222-4222-8222-222222222222";
export const T1 = "aaaaaaaa-0000-4000-8000-000000000001";
export const T2 = "aaaaaaaa-0000-4000-8000-000000000002";
export const T3 = "aaaaaaaa-0000-4000-8000-000000000003";
export const H1 = "bbbbbbbb-0000-4000-8000-000000000001";
export const H2 = "bbbbbbbb-0000-4000-8000-000000000002";

const task = (id: string, title: string, minutes: number, extra = {}) => ({
  id,
  title,
  estimatedMinutes: minutes,
  remainingMinutes: minutes,
  done: false,
  isEstimate: false,
  dropped: false,
  ...extra,
});

export function sampleSetup(): ChatSetup {
  return {
    timeZone: "Asia/Ho_Chi_Minh",
    profile: {
      wakeMinute: 6 * 60,
      sleepMinute: 23 * 60,
      morningMessageMinute: 6 * 60 + 30,
      eveningMessageMinute: 21 * 60 + 30,
      focusStartMinute: null,
      focusEndMinute: null,
      sessionMinutes: 50,
    },
    goals: [
      {
        id: G1,
        title: "IELTS 7.0",
        deadline: "2027-03-01",
        currentLevel: "6.0",
        status: "active",
        priority: 1,
        createdAt: "2026-11-23T00:00:00.000Z",
        tasks: [
          task(T1, "Học 20 từ vựng chủ đề môi trường", 30, { done: true, remainingMinutes: 0 }),
          task(T2, "Viết bài Task 2", 60),
          task(T3, "Luyện nghe Section 3", 45),
        ],
      },
      {
        id: G2,
        title: "Đồ án tốt nghiệp",
        deadline: "2027-01-15",
        currentLevel: "",
        status: "active",
        priority: 2,
        createdAt: "2026-11-23T00:00:00.000Z",
        tasks: [],
      },
    ],
    blocks: [
      {
        weekday: 1,
        startMinute: 20 * 60,
        endMinute: 21 * 60,
        title: "Học tiếng Anh",
        repeatWeeks: 1,
        anchorDate: null,
      },
      {
        weekday: 2,
        startMinute: 8 * 60,
        endMinute: 11 * 60 + 30,
        title: "Đi học",
        repeatWeeks: 1,
        anchorDate: null,
      },
    ],
    habits: [
      {
        id: H1,
        key: H1,
        title: "Đọc sách",
        minute: 21 * 60,
        durationMinutes: 20,
        weekdays: [0, 1, 2, 3, 4, 5, 6],
        chainKey: null,
      },
      {
        id: H2,
        key: H2,
        title: "Chạy bộ",
        minute: 5 * 60 + 30,
        durationMinutes: 15,
        weekdays: [0, 2, 4],
        chainKey: null,
      },
    ],
  };
}
