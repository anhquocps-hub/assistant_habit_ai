/** Step 4 of the daily plan: code double-checks the schedule (docs/01 §10.6). */
import type { PlannedItem, Slot } from "./types";

export interface ValidationResult {
  ok: boolean;
  errors: string[];
}

export function validatePlan(
  items: PlannedItem[],
  freeSlots: Slot[],
  budgetMinutes: number,
): ValidationResult {
  const errors: string[] = [];
  const sorted = [...items].sort((a, b) => a.startMinute - b.startMinute);

  sorted.forEach((item, i) => {
    const end = item.startMinute + item.spanMinutes;
    if (item.minutes <= 0) errors.push(`item ${item.slot}: non-positive length`);
    if (item.spanMinutes < item.minutes) errors.push(`item ${item.slot}: span shorter than work`);
    if (!freeSlots.some((s) => item.startMinute >= s.start && end <= s.end)) {
      errors.push(`item ${item.slot}: outside free time`);
    }
    const prev = sorted[i - 1];
    if (prev && item.startMinute < prev.startMinute + prev.spanMinutes) {
      errors.push(`item ${item.slot}: overlaps item ${prev.slot}`);
    }
  });

  const total = items.reduce((s, i) => s + i.minutes, 0);
  if (total > budgetMinutes) errors.push(`total ${total} exceeds budget ${budgetMinutes}`);
  if (items.length > 3) errors.push("more than 3 items");
  if (new Set(items.map((i) => i.slot)).size !== items.length)
    errors.push("duplicate slot numbers");

  return { ok: errors.length === 0, errors };
}
