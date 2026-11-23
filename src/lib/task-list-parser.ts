/**
 * Reads a pasted task list (giaidoan3.md A1): one task per line, from Notes, Notion, Markdown,
 * ChatGPT or a spreadsheet. Pure; runs in the browser before anything is saved.
 */

export const MAX_PASTED_TASKS = 200;
export const MIN_TASK_MINUTES = 5;
export const MAX_TASK_MINUTES = 600;

export interface ParsedTask {
  title: string;
  /** null when the line had no (valid) duration: the caller applies its default. */
  minutes: number | null;
  done: boolean;
}

export interface ParseResult {
  tasks: ParsedTask[];
  /** Non-empty lines that could not become a task (headings, separators, too short). */
  skipped: number;
}

const BULLET = /^(?:[-*•+–]|\d{1,3}[.)])\s+/;
const CHECKBOX = /^\[([ xX✓])\]\s*/;
const HEADING = /^#{1,6}\s/;
const SEPARATOR = /^[-=_*~\s]{3,}$/;

// "1h30", "1 giờ 30 phút", "1.5h", "2 tiếng"
const HOURS =
  /(\d+(?:[.,]\d+)?)\s*(?:h|giờ|gio|tiếng|tieng)\s*(?:(\d{1,2})\s*(?:p|ph|phút|phut|m|min|')?)?/i;
// "60p", "60 phút", "60'", "45 min", "90m"
const MINUTES = /(\d{1,3})\s*(?:p|ph|phút|phut|m|min|mins|minutes|')(?![\p{L}])/iu;

function toMinutes(match: RegExpExecArray, isHours: boolean): number {
  if (isHours) {
    const h = Number(match[1]!.replace(",", "."));
    const m = match[2] ? Number(match[2]) : 0;
    return h * 60 + m;
  }
  return Number(match[1]);
}

function roundMinutes(n: number): number | null {
  const r = Math.round(n / 5) * 5;
  return r >= MIN_TASK_MINUTES && r <= MAX_TASK_MINUTES ? r : null;
}

/** Finds a duration in parentheses or at the end of the line; returns it and the line without it. */
export function extractDuration(line: string): { rest: string; minutes: number | null } {
  // 1. Inside parentheses: "Viết bài (60p)".
  const paren = /\(([^()]*)\)/g;
  for (let m = paren.exec(line); m; m = paren.exec(line)) {
    const inner = m[1]!.trim();
    const h = HOURS.exec(inner);
    const mm = MINUTES.exec(inner);
    const hit =
      h && h[0].trim() === inner
        ? toMinutes(h, true)
        : mm && mm[0].trim() === inner
          ? toMinutes(mm, false)
          : null;
    if (hit != null) {
      return {
        rest: (line.slice(0, m.index) + line.slice(m.index + m[0].length)).trim(),
        minutes: roundMinutes(hit),
      };
    }
  }
  // 2. At the end, optionally after a separator: "Viết bài - 60p", "Viết bài: 1h30".
  for (const [re, isHours] of [
    [HOURS, true],
    [MINUTES, false],
  ] as const) {
    const tail = new RegExp(`(?:^|[\\s\\-–—:,;|])(${re.source})\\s*$`, re.flags);
    const m = tail.exec(line);
    if (m) {
      const inner = re.exec(m[1]!)!;
      return {
        rest: line.slice(0, m.index).replace(/[\s\-–—:,;|]+$/, ""),
        minutes: roundMinutes(toMinutes(inner, isHours)),
      };
    }
  }
  return { rest: line, minutes: null };
}

function cleanTitle(s: string): string {
  return s
    .replace(/\s+/g, " ")
    .replace(/^[\s\-–—:,;|*]+|[\s\-–—:,;|*]+$/g, "")
    .trim();
}

/** A spreadsheet row (cells separated by tabs): first text cell is the title, first 5–600 number is minutes. */
function parseRow(cells: string[]): ParsedTask | null {
  const trimmed = cells.map((c) => c.trim()).filter(Boolean);
  let title = "";
  let minutes: number | null = null;
  for (const cell of trimmed) {
    const asNumber = Number(cell.replace(",", "."));
    if (minutes == null && Number.isFinite(asNumber) && /^\d+([.,]\d+)?$/.test(cell)) {
      minutes = roundMinutes(asNumber);
      continue;
    }
    if (minutes == null) {
      const d = extractDuration(cell);
      if (d.minutes != null && d.rest === "") {
        minutes = d.minutes;
        continue;
      }
    }
    if (!title) title = cleanTitle(cell);
  }
  return title.length >= 2 ? { title, minutes, done: false } : null;
}

export function parseTaskList(text: string): ParseResult {
  const tasks: ParsedTask[] = [];
  let skipped = 0;

  for (const raw of text.split(/\r?\n/)) {
    if (tasks.length >= MAX_PASTED_TASKS) break;
    const line = raw.trim();
    if (!line) continue;
    if (HEADING.test(line) || SEPARATOR.test(line)) {
      skipped++;
      continue;
    }

    let task: ParsedTask | null;
    if (raw.includes("\t")) {
      task = parseRow(raw.split("\t"));
    } else {
      let rest = line.replace(BULLET, "");
      let done = false;
      const box = CHECKBOX.exec(rest);
      if (box) {
        done = box[1] !== " ";
        rest = rest.slice(box[0].length);
      }
      const d = extractDuration(rest);
      const title = cleanTitle(d.rest);
      task = title.length >= 2 ? { title, minutes: d.minutes, done } : null;
    }

    if (!task) {
      skipped++;
      continue;
    }
    const prev = tasks.at(-1);
    if (prev && prev.title.toLowerCase() === task.title.toLowerCase()) continue;
    tasks.push(task);
  }
  return { tasks, skipped };
}
