/**
 * Reading what people type into a 24-hour time box (fix-ui-plan A4): the browser's
 * <input type="time"> follows the OS locale (AM/PM on many Windows machines).
 */
import { MINUTES_PER_DAY, formatHHmm } from "./time";

/**
 * "18" → "18:00", "1800" → "18:00", "930" → "09:30", "9:5" → "09:05", "" → "".
 * Returns null when it cannot be a time of day.
 */
export function parseLooseTime(input: string): string | null {
  const s = input.trim().replace(/[.h]/gi, ":");
  if (s === "") return "";
  let h: number;
  let m: number;
  const colon = /^(\d{1,2}):(\d{1,2})$/.exec(s);
  if (colon) {
    h = Number(colon[1]);
    m = Number(colon[2]);
  } else if (/^\d{1,4}$/.test(s)) {
    if (s.length <= 2) {
      h = Number(s);
      m = 0;
    } else {
      h = Number(s.slice(0, s.length - 2));
      m = Number(s.slice(-2));
    }
  } else {
    return null;
  }
  if (h > 23 || m > 59) return null;
  return formatHHmm(h * 60 + m);
}

/** Arrow keys: move by `step` minutes, wrapping around midnight. */
export function stepTime(value: string, step: number): string {
  const parsed = parseLooseTime(value) || "00:00";
  const [h, m] = parsed.split(":").map(Number) as [number, number];
  const total = (h * 60 + m + step + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  return formatHHmm(total);
}
