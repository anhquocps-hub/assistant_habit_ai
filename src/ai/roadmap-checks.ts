import type { Roadmap } from "./roadmap-schema";

/**
 * Automatic quality checks on a generated roadmap (docs/03 §11). These catch obvious problems;
 * whether tasks are actually good is judged by a human in the eval sheet.
 */
export interface RoadmapIssue {
  code:
    | "task_too_short"
    | "task_too_long"
    | "duplicate_title"
    | "weeks_out_of_order"
    | "week_over_budget"
    | "too_few_tasks"
    | "missing_diacritics"
    | "vague_title";
  message: string;
}

export const MIN_TASK_MINUTES = 15;
export const MAX_TASK_MINUTES = 120;

// Vietnamese text almost always has at least one diacritic.
const VIETNAMESE_DIACRITIC =
  /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;
const VAGUE_TITLE = /^(luyện|học|ôn|tìm hiểu|làm|tập)\s+\S+$/i;

export function checkRoadmap(roadmap: Roadmap, weeklyMinutesForGoal: number): RoadmapIssue[] {
  const issues: RoadmapIssue[] = [];
  const seen = new Set<string>();
  let lastWeek = 1;

  for (const [i, task] of roadmap.tasks.entries()) {
    const n = i + 1;
    if (task.minutes < MIN_TASK_MINUTES) {
      issues.push({ code: "task_too_short", message: `Việc ${n} chỉ ${task.minutes} phút` });
    }
    if (task.minutes > MAX_TASK_MINUTES) {
      issues.push({
        code: "task_too_long",
        message: `Việc ${n} dài ${task.minutes} phút, nên tách`,
      });
    }
    const key = task.title.trim().toLowerCase();
    if (seen.has(key)) issues.push({ code: "duplicate_title", message: `Việc ${n} bị trùng tên` });
    seen.add(key);
    if (task.week < lastWeek) {
      issues.push({
        code: "weeks_out_of_order",
        message: `Việc ${n} thuộc tuần ${task.week} nhưng đứng sau tuần ${lastWeek}`,
      });
    }
    lastWeek = Math.max(lastWeek, task.week);
    if (!VIETNAMESE_DIACRITIC.test(task.title)) {
      issues.push({ code: "missing_diacritics", message: `Việc ${n} không có dấu tiếng Việt` });
    }
    if (VAGUE_TITLE.test(task.title.trim())) {
      issues.push({ code: "vague_title", message: `Việc ${n} quá chung chung: "${task.title}"` });
    }
  }

  for (const [week, minutes] of Object.entries(minutesByWeek(roadmap))) {
    if (minutes > weeklyMinutesForGoal) {
      issues.push({
        code: "week_over_budget",
        message: `Tuần ${week} cần ${minutes} phút, vượt ${weeklyMinutesForGoal} phút có được`,
      });
    }
  }

  if (roadmap.tasks.length < 3) {
    issues.push({ code: "too_few_tasks", message: `Chỉ có ${roadmap.tasks.length} việc` });
  }

  return issues;
}

export function minutesByWeek(roadmap: Roadmap): Record<number, number> {
  const out: Record<number, number> = {};
  for (const task of roadmap.tasks) out[task.week] = (out[task.week] ?? 0) + task.minutes;
  return out;
}
