/**
 * Week grid math (docs/02 §8): 7 columns, 06:00–24:00, 28px per hour, 15-minute snapping.
 * Pure functions; the WeekGrid component only draws and forwards pointer positions.
 */
import { GRID_ROUNDING_MINUTES, MINUTES_PER_DAY, type Weekday } from "./time";

export const GRID_START = 6 * 60;
export const GRID_END = MINUTES_PER_DAY;
export const PX_PER_HOUR = 28;
export const NEW_BLOCK_MINUTES = 60;

export interface GridBlock {
  weekday: Weekday;
  startMinute: number;
  endMinute: number;
  title: string;
  /** 1 = every week, 2 or 3 = every 2 or 3 weeks from anchorDate's week. */
  repeatWeeks: number;
  anchorDate: string | null;
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

export function snapMinute(minute: number): number {
  return Math.round(minute / GRID_ROUNDING_MINUTES) * GRID_ROUNDING_MINUTES;
}

/** Minute of day at a vertical offset (px) inside a day column. */
export function minuteAtOffset(offsetY: number): number {
  return clamp(GRID_START + (offsetY / PX_PER_HOUR) * 60, GRID_START, GRID_END);
}

/** Position of a block inside its column; parts outside 06:00–24:00 are clipped. */
export function blockBox(startMinute: number, endMinute: number): { top: number; height: number } {
  const s = clamp(startMinute, GRID_START, GRID_END);
  const e = clamp(endMinute, GRID_START, GRID_END);
  return {
    top: ((s - GRID_START) / 60) * PX_PER_HOUR,
    height: Math.max(((e - s) / 60) * PX_PER_HOUR, 6),
  };
}

/** A new one-hour block where the user clicked or tapped. */
export function newBlockAt(weekday: Weekday, minute: number, title: string): GridBlock {
  const start = clamp(snapMinute(minute), GRID_START, GRID_END - NEW_BLOCK_MINUTES);
  return {
    weekday,
    startMinute: start,
    endMinute: start + NEW_BLOCK_MINUTES,
    title,
    repeatWeeks: 1,
    anchorDate: null,
  };
}

/** Dragging a block: keep its length, follow the pointer (minus where it was grabbed). */
export function moveBlock(
  block: GridBlock,
  weekday: Weekday,
  pointerMinute: number,
  grabOffset: number,
): GridBlock {
  const length = block.endMinute - block.startMinute;
  const start = clamp(snapMinute(pointerMinute - grabOffset), GRID_START, GRID_END - length);
  return { ...block, weekday, startMinute: start, endMinute: start + length };
}

/** Dragging the bottom edge (or drag-to-create): change the end time, at least 15 minutes long. */
export function resizeBlock(block: GridBlock, pointerMinute: number): GridBlock {
  const end = clamp(snapMinute(pointerMinute), block.startMinute + GRID_ROUNDING_MINUTES, GRID_END);
  return { ...block, endMinute: end };
}

export function isValidBlock(block: Pick<GridBlock, "startMinute" | "endMinute">): boolean {
  return (
    block.startMinute >= 0 && block.endMinute <= GRID_END && block.endMinute > block.startMinute
  );
}
