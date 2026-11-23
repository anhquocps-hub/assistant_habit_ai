/**
 * Shared time helpers (docs/03 §6). All "today" / "tomorrow morning" logic must go through here.
 *
 * Conventions:
 * - Absolute instants are JS `Date` (stored as UTC `timestamptz`).
 * - A user's time of day is "minutes since 00:00" (0..1439) plus an IANA time zone.
 * - Weekday is 0..6 with 0 = Monday (matches the UI: T2..CN).
 * - A local calendar day is a "date key" string `YYYY-MM-DD`.
 */
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";

export const DEFAULT_TIMEZONE = "Asia/Ho_Chi_Minh";
export const MINUTES_PER_DAY = 24 * 60;
/** Rounding step when the planner places tasks. */
export const PLAN_ROUNDING_MINUTES = 5;
/** Rounding step when the user drags on the week grid. */
export const GRID_ROUNDING_MINUTES = 15;

export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

const HH_MM = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

/** "07:30" -> 450. Throws on invalid input. */
export function parseHHmm(value: string): number {
  const match = HH_MM.exec(value);
  if (!match) throw new Error(`Invalid HH:mm value: "${value}"`);
  return Number(match[1]) * 60 + Number(match[2]);
}

/** 450 -> "07:30". Accepts 0..1440 (1440 renders as "24:00", the end of the day). */
export function formatHHmm(minutes: number): string {
  if (!Number.isInteger(minutes) || minutes < 0 || minutes > MINUTES_PER_DAY) {
    throw new Error(`Minutes out of range: ${minutes}`);
  }
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** Round to the nearest multiple of `step` minutes. */
export function roundToStep(minutes: number, step: number): number {
  return Math.round(minutes / step) * step;
}

/** Round up to the next multiple of `step` (used for slot starts so tasks never start early). */
export function ceilToStep(minutes: number, step: number): number {
  return Math.ceil(minutes / step) * step;
}

/** Round down to the previous multiple of `step` (used for slot ends). */
export function floorToStep(minutes: number, step: number): number {
  return Math.floor(minutes / step) * step;
}

/** Local calendar date (YYYY-MM-DD) of an instant in the given time zone. */
export function toDateKey(instant: Date, timeZone: string): string {
  return formatInTimeZone(instant, timeZone, "yyyy-MM-dd");
}

/** Minutes since local midnight of an instant in the given time zone. */
export function toMinuteOfDay(instant: Date, timeZone: string): number {
  return parseHHmm(formatInTimeZone(instant, timeZone, "HH:mm"));
}

/** Weekday (0 = Monday) of an instant in the given time zone. */
export function toWeekday(instant: Date, timeZone: string): Weekday {
  // ISO day of week: 1 = Monday .. 7 = Sunday.
  const iso = Number(formatInTimeZone(instant, timeZone, "i"));
  return (iso - 1) as Weekday;
}

/** Weekday (0 = Monday) of a date key. Pure calendar math, no time zone involved. */
export function weekdayOfDateKey(dateKey: string): Weekday {
  const { y, m, d } = splitDateKey(dateKey);
  const jsDay = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = Sunday
  return ((jsDay + 6) % 7) as Weekday;
}

/** Add whole days to a date key. */
export function addDaysToDateKey(dateKey: string, days: number): string {
  const { y, m, d } = splitDateKey(dateKey);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return date.toISOString().slice(0, 10);
}

/** The UTC instant of a local wall-clock time (date key + minute of day) in a time zone. */
export function zonedToInstant(dateKey: string, minuteOfDay: number, timeZone: string): Date {
  splitDateKey(dateKey);
  const local = `${dateKey}T${formatHHmm(minuteOfDay === MINUTES_PER_DAY ? 0 : minuteOfDay)}:00`;
  const instant = fromZonedTime(local, timeZone);
  return minuteOfDay === MINUTES_PER_DAY
    ? zonedToInstant(addDaysToDateKey(dateKey, 1), 0, timeZone)
    : instant;
}

/** Date key -> compact form used in Telegram callback_data ("2026-11-23" -> "20261123"). */
export function toCompactDateKey(dateKey: string): string {
  splitDateKey(dateKey);
  return dateKey.replaceAll("-", "");
}

/** Compact form -> date key ("20261123" -> "2026-11-23"). Throws on invalid input. */
export function fromCompactDateKey(compact: string): string {
  if (!/^\d{8}$/.test(compact)) throw new Error(`Invalid compact date: "${compact}"`);
  const key = `${compact.slice(0, 4)}-${compact.slice(4, 6)}-${compact.slice(6, 8)}`;
  splitDateKey(key);
  return key;
}

/** Whole days from `fromKey` to `toKey` (negative if `toKey` is earlier). */
export function daysBetween(fromKey: string, toKey: string): number {
  const a = splitDateKey(fromKey);
  const b = splitDateKey(toKey);
  const ms = Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d);
  return Math.round(ms / 86_400_000);
}

/**
 * True when `nowMinute` is within [target, target + window) minutes, wrapping past midnight.
 * Used to send a morning message late (cron hiccup) but never hours late.
 */
export function isWithinWindow(nowMinute: number, targetMinute: number, windowMinutes: number) {
  const diff = (nowMinute - targetMinute + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  return diff < windowMinutes;
}

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

function splitDateKey(dateKey: string): { y: number; m: number; d: number } {
  if (!DATE_KEY.test(dateKey)) throw new Error(`Invalid date key: "${dateKey}"`);
  const [y, m, d] = dateKey.split("-").map(Number) as [number, number, number];
  const check = new Date(Date.UTC(y, m - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) {
    throw new Error(`Invalid calendar date: "${dateKey}"`);
  }
  return { y, m, d };
}
