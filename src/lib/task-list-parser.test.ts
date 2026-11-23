import { describe, expect, it } from "vitest";
import { extractDuration, parseTaskList } from "./task-list-parser";

describe("extractDuration", () => {
  it.each([
    ["Viết bài Task 2 - 60p", "Viết bài Task 2", 60],
    ["Viết bài Task 2 60 phút", "Viết bài Task 2", 60],
    ["Nghe 1 đề Listening 30'", "Nghe 1 đề Listening", 30],
    ["Đọc sách 45 min", "Đọc sách", 45],
    ["Viết bài (60p) cho IELTS", "Viết bài  cho IELTS", 60],
    ["Ôn tập: 1h30", "Ôn tập", 90],
    ["Làm đồ án 2 tiếng", "Làm đồ án", 120],
    ["Làm đồ án 1.5h", "Làm đồ án", 90],
    ["Học 1 giờ 15 phút", "Học", 75],
    ["Chạy 37 phút", "Chạy", 35],
  ])("%s", (line, rest, minutes) => {
    expect(extractDuration(line)).toEqual({ rest, minutes });
  });

  it("leaves numbers that are not durations alone", () => {
    expect(extractDuration("Viết 1 bài Writing Task 2")).toEqual({
      rest: "Viết 1 bài Writing Task 2",
      minutes: null,
    });
    expect(extractDuration("Chạy 5 km")).toEqual({ rest: "Chạy 5 km", minutes: null });
    expect(extractDuration("Đọc 20 trang (chương 3)")).toEqual({
      rest: "Đọc 20 trang (chương 3)",
      minutes: null,
    });
  });

  it("ignores durations outside 5–600 minutes", () => {
    expect(extractDuration("Ngủ trưa 2p").minutes).toBeNull();
    expect(extractDuration("Ôn thi 12h").minutes).toBeNull();
  });
});

describe("parseTaskList", () => {
  it("reads bullets, numbers, checkboxes and Markdown", () => {
    const r = parseTaskList(`# Kế hoạch IELTS
- Học 20 từ vựng (30p)
* Viết bài Task 2 - 60 phút
1. Làm đề Reading 60'
2) Nghe podcast
- [x] Làm bài kiểm tra đầu vào 90p
- [ ] Sửa bài viết
---
`);
    expect(r.tasks).toEqual([
      { title: "Học 20 từ vựng", minutes: 30, done: false },
      { title: "Viết bài Task 2", minutes: 60, done: false },
      { title: "Làm đề Reading", minutes: 60, done: false },
      { title: "Nghe podcast", minutes: null, done: false },
      { title: "Làm bài kiểm tra đầu vào", minutes: 90, done: true },
      { title: "Sửa bài viết", minutes: null, done: false },
    ]);
    expect(r.skipped).toBe(2); // heading + separator
  });

  it("reads rows pasted from Excel or Google Sheets", () => {
    const r = parseTaskList(
      "Việc\tSố phút\nViết chương 3\t90\nChạy thử demo\t45 phút\nGhi chú\t\n",
    );
    expect(r.tasks).toEqual([
      { title: "Việc", minutes: null, done: false },
      { title: "Viết chương 3", minutes: 90, done: false },
      { title: "Chạy thử demo", minutes: 45, done: false },
      { title: "Ghi chú", minutes: null, done: false },
    ]);
  });

  it("skips empty and too-short lines, drops consecutive duplicates", () => {
    const r = parseTaskList("\n\n- a\nĐọc sách\nđọc sách\n\nViết nhật ký");
    expect(r.tasks.map((t) => t.title)).toEqual(["Đọc sách", "Viết nhật ký"]);
    expect(r.skipped).toBe(1);
  });

  it("stops at 200 tasks", () => {
    const text = Array.from({ length: 250 }, (_, i) => `Việc số ${i}`).join("\n");
    expect(parseTaskList(text).tasks).toHaveLength(200);
  });

  it("returns nothing for empty input", () => {
    expect(parseTaskList("   \n  ")).toEqual({ tasks: [], skipped: 0 });
  });
});
