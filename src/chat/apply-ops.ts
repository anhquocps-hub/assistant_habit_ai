/**
 * Applies the chat AI's ops to a copy of the user's setup data (giaidoan-chat-ai §3.3).
 * Pure: no DB, no AI. Used twice — to build the preview, and again on fresh data when the user
 * presses "Áp dụng" — so what gets saved always passes the same checks as the web.
 *
 * Refs (G1, G1.T3, B2, H1) are resolved against the data as it was BEFORE the ops, so an
 * earlier op in the same message (e.g. moving a task) never shifts what a later ref points to.
 * New goals get the next G numbers in order, so a task.add can target a goal added just before.
 */
import type { ZodError } from "zod";
import { MAX_OPS, type ChatOp } from "@/ai/chat-schema";
import {
  applyErrorCopy,
  blockLabel,
  changeCopy,
  habitLabel,
  timeText,
  type ApplyErrorCode,
} from "@/copy/chat";
import type { SetupData } from "@/db/setup-repo";
import { ALL_WEEKDAYS } from "@/lib/habits";
import {
  BlocksSchema,
  GoalsSchema,
  HabitsSchema,
  ProfileSchema,
  TaskSchema,
  type BlockInput,
  type GoalInput,
  type HabitInput,
  type ProfileInput,
  type TaskInput,
} from "@/lib/setup-schemas";
import type { Weekday } from "@/lib/time";
import { hasControl } from "./sanitize";

/** The part of SetupData the chat reads and changes. */
export type ChatSetup = Pick<SetupData, "timeZone" | "profile" | "goals" | "blocks" | "habits">;

export interface AppliedChanges {
  profile?: ProfileInput;
  /** The full goal list, when any goal changed or was added. */
  goals?: GoalInput[];
  /** Full task lists of the goals whose tasks changed, keyed by goal key (id, or new-N). */
  tasks: Record<string, TaskInput[]>;
  blocks?: BlockInput[];
  habits?: HabitInput[];
}

export type ApplyResult =
  | {
      ok: true;
      changes: AppliedChanges;
      /** One human-readable line per change, for the preview. */
      lines: string[];
      /** ref → identity of what it pointed to; compared again when applying. */
      refs: Record<string, string>;
    }
  | { ok: false; error: ApplyErrorCode; detail: string };

class ApplyError extends Error {
  constructor(
    readonly code: ApplyErrorCode,
    readonly detail = "",
  ) {
    super(code);
  }
}

type TaskDraft = TaskInput;
interface GoalDraft {
  key: string;
  id: string | null;
  title: string;
  deadline: string;
  currentLevel: string;
  status: GoalInput["status"];
  tasks: TaskDraft[];
}
type HabitDraft = HabitInput;

export function applyOps(setup: ChatSetup, ops: ChatOp[]): ApplyResult {
  if (ops.length > MAX_OPS) return { ok: false, error: "too_many_ops", detail: "" };
  try {
    return run(setup, ops);
  } catch (error) {
    if (error instanceof ApplyError) return { ok: false, error: error.code, detail: error.detail };
    throw error;
  }
}

function run(setup: ChatSetup, ops: ChatOp[]): ApplyResult {
  // Working copies.
  let profile = setup.profile ? { ...setup.profile } : null;
  const goals: GoalDraft[] = setup.goals.map((g) => ({
    key: g.id,
    id: g.id,
    title: g.title,
    deadline: g.deadline,
    currentLevel: g.currentLevel,
    status: g.status,
    tasks: g.tasks.map((t) => ({
      id: t.id,
      key: t.id,
      title: t.title,
      estimatedMinutes: t.estimatedMinutes,
      done: t.done,
      isEstimate: t.isEstimate,
      dropped: t.dropped,
    })),
  }));
  const blocks: BlockInput[] = setup.blocks.map((b) => ({ ...b }));
  const habits: HabitDraft[] = setup.habits.map((h) => ({ ...h, weekdays: [...h.weekdays] }));

  // Refs point at the original objects.
  const goalRefs = new Map<string, GoalDraft>(goals.map((g, i) => [`G${i + 1}`, g]));
  const taskRefs = new Map<string, { goal: GoalDraft; task: TaskDraft }>();
  goals.forEach((g, gi) =>
    g.tasks.forEach((t, ti) => taskRefs.set(`G${gi + 1}.T${ti + 1}`, { goal: g, task: t })),
  );
  const blockRefs = new Map<string, BlockInput>(blocks.map((b, i) => [`B${i + 1}`, b]));
  const habitRefs = new Map<string, HabitDraft>(habits.map((h, i) => [`H${i + 1}`, h]));

  const refs: Record<string, string> = {};
  const lines: string[] = [];
  let profileDirty = false;
  let goalsDirty = false;
  let blocksDirty = false;
  let habitsDirty = false;
  const dirtyTaskGoals = new Set<GoalDraft>();
  const topInserted = new Map<GoalDraft, number>();
  let newGoalCount = 0;

  const norm = (ref: string | null) => (ref ?? "").trim().toUpperCase();
  const goalOf = (ref: string | null) => {
    const key = norm(ref);
    const g = goalRefs.get(key);
    if (!g) throw new ApplyError("unknown_ref", key);
    refs[key] = g.id ?? `new:${key}`;
    return g;
  };
  const taskOf = (ref: string | null) => {
    const key = norm(ref);
    const t = taskRefs.get(key);
    if (!t) throw new ApplyError("unknown_ref", key);
    refs[key] = t.task.id ?? "new";
    return t;
  };
  const blockOf = (ref: string | null) => {
    const key = norm(ref);
    const b = blockRefs.get(key);
    if (!b || !blocks.includes(b)) throw new ApplyError("unknown_ref", key);
    refs[key] ??= blockIdentity(b);
    return b;
  };
  const habitOf = (ref: string | null) => {
    const key = norm(ref);
    const h = habitRefs.get(key);
    if (!h || !habits.includes(h)) throw new ApplyError("unknown_ref", key);
    refs[key] = h.id ?? "new";
    return h;
  };

  for (const op of ops) {
    // Names are one line (giaidoan-chat-ai-2 §5): refused, not silently fixed, so traces show it.
    for (const text of [op.title, op.level]) {
      if (text != null && hasControl(text)) throw new ApplyError("bad_text", op.op);
    }
    switch (op.op) {
      case "profile.set": {
        if (!profile) throw new ApplyError("no_profile");
        const field = op.field;
        if (!field) throw new ApplyError("missing_field", "");
        if (field === "session") {
          const m = op.minutes;
          if (m !== 25 && m !== 50 && m !== 90) throw new ApplyError("session");
          lines.push(changeCopy.profile(field, `${profile.sessionMinutes} phút`, `${m} phút`));
          profile.sessionMinutes = m;
        } else if (field === "focus") {
          const before = focusText(profile.focusStartMinute, profile.focusEndMinute);
          if (op.start == null && op.end == null) {
            profile.focusStartMinute = null;
            profile.focusEndMinute = null;
          } else {
            profile.focusStartMinute = parseTime(op.start, "focus");
            profile.focusEndMinute = parseTime(op.end, "focus");
          }
          lines.push(
            changeCopy.profile(
              field,
              before,
              focusText(profile.focusStartMinute, profile.focusEndMinute),
            ),
          );
        } else {
          const minute = parseTime(op.start, field);
          const prop = PROFILE_PROPS[field];
          lines.push(changeCopy.profile(field, timeText(profile[prop]), timeText(minute)));
          profile = { ...profile, [prop]: minute };
        }
        profileDirty = true;
        break;
      }

      case "goal.add": {
        const title = need(op.title, "");
        const deadline = parseDate(op.deadline);
        const activeCount = goals.filter((g) => g.status === "active").length;
        const status = op.status ?? (activeCount < 3 ? "active" : "waiting");
        newGoalCount++;
        const goal: GoalDraft = {
          key: `new-${newGoalCount}`,
          id: null,
          title,
          deadline,
          currentLevel: op.level?.trim() ?? "",
          status,
          tasks: [],
        };
        goals.push(goal);
        goalRefs.set(`G${goals.length}`, goal);
        lines.push(changeCopy.goalAdd(title, deadline, status));
        goalsDirty = true;
        break;
      }

      case "goal.update": {
        const g = goalOf(op.ref);
        let changed = false;
        if (op.title != null && op.title.trim() && op.title.trim() !== g.title) {
          lines.push(changeCopy.goalTitle(g.title, op.title.trim()));
          g.title = op.title.trim();
          changed = true;
        }
        if (op.deadline != null) {
          const d = parseDate(op.deadline);
          if (d !== g.deadline) {
            lines.push(changeCopy.goalDeadline(g.title, g.deadline, d));
            g.deadline = d;
            changed = true;
          }
        }
        if (op.level != null && op.level.trim() !== g.currentLevel) {
          g.currentLevel = op.level.trim();
          lines.push(changeCopy.goalLevel(g.title, g.currentLevel));
          changed = true;
        }
        if (op.status != null && op.status !== g.status) {
          lines.push(changeCopy.goalStatus(g.title, g.status, op.status));
          g.status = op.status;
          changed = true;
        }
        if (changed) goalsDirty = true;
        break;
      }

      case "task.add": {
        const g = goalOf(op.ref);
        const title = need(op.title, norm(op.ref));
        const minutes = op.minutes ?? 30;
        const task: TaskDraft = {
          id: null,
          key: `new-task-${g.tasks.length}-${lines.length}`,
          title,
          estimatedMinutes: minutes,
          done: false,
          isEstimate: op.minutes == null,
          dropped: false,
        };
        if (op.position === "top") {
          const at = topInserted.get(g) ?? 0;
          g.tasks.splice(at, 0, task);
          topInserted.set(g, at + 1);
        } else {
          g.tasks.push(task);
        }
        lines.push(changeCopy.taskAdd(g.title, title, minutes, op.position === "top"));
        dirtyTaskGoals.add(g);
        break;
      }

      case "task.update": {
        const { goal, task } = taskOf(op.ref);
        let changed = false;
        if (op.title != null && op.title.trim() && op.title.trim() !== task.title) {
          lines.push(changeCopy.taskTitle(goal.title, task.title, op.title.trim()));
          task.title = op.title.trim();
          changed = true;
        }
        if (op.minutes != null && op.minutes !== task.estimatedMinutes) {
          lines.push(
            changeCopy.taskMinutes(goal.title, task.title, task.estimatedMinutes, op.minutes),
          );
          task.estimatedMinutes = op.minutes;
          task.isEstimate = false;
          changed = true;
        }
        if (changed) dirtyTaskGoals.add(goal);
        break;
      }

      case "task.moveTop": {
        const { goal, task } = taskOf(op.ref);
        const at = goal.tasks.indexOf(task);
        if (at > 0) {
          goal.tasks.splice(at, 1);
          goal.tasks.unshift(task);
          lines.push(changeCopy.taskTop(goal.title, task.title));
          dirtyTaskGoals.add(goal);
        }
        break;
      }

      case "task.drop":
      case "task.restore": {
        const { goal, task } = taskOf(op.ref);
        const dropped = op.op === "task.drop";
        if (task.dropped !== dropped) {
          task.dropped = dropped;
          lines.push(
            dropped
              ? changeCopy.taskDrop(goal.title, task.title)
              : changeCopy.taskRestore(goal.title, task.title),
          );
          dirtyTaskGoals.add(goal);
        }
        break;
      }

      case "block.add": {
        const block: BlockInput = {
          weekday: parseWeekday(op.weekday),
          startMinute: parseTime(op.start, "block"),
          endMinute: parseTime(op.end, "block", true),
          title: need(op.title, ""),
          repeatWeeks: 1,
          anchorDate: null,
        };
        blocks.push(block);
        lines.push(changeCopy.blockAdd(blockLabel(block)));
        blocksDirty = true;
        break;
      }

      case "block.update": {
        const b = blockOf(op.ref);
        const before = blockLabel(b);
        if (op.weekday != null) b.weekday = parseWeekday(op.weekday);
        if (op.start != null) b.startMinute = parseTime(op.start, "block");
        if (op.end != null) b.endMinute = parseTime(op.end, "block", true);
        if (op.title != null && op.title.trim()) b.title = op.title.trim();
        const after = blockLabel(b);
        if (after !== before) {
          lines.push(changeCopy.blockUpdate(before, after));
          blocksDirty = true;
        }
        break;
      }

      case "block.delete": {
        const b = blockOf(op.ref);
        blocks.splice(blocks.indexOf(b), 1);
        lines.push(changeCopy.blockDelete(blockLabel(b)));
        blocksDirty = true;
        break;
      }

      case "habit.add": {
        const habit: HabitDraft = {
          id: null,
          key: `new-habit-${lines.length}`,
          title: need(op.title, ""),
          minute: op.start != null ? parseTime(op.start, "habit") : null,
          durationMinutes: op.minutes ?? 0,
          weekdays: op.weekdays?.length ? parseWeekdays(op.weekdays) : [...ALL_WEEKDAYS],
          chainKey: null,
        };
        habits.push(habit);
        lines.push(changeCopy.habitAdd(habitLabel(habit)));
        habitsDirty = true;
        break;
      }

      case "habit.update": {
        const h = habitOf(op.ref);
        const before = habitLabel(h);
        if (op.title != null && op.title.trim()) h.title = op.title.trim();
        if (op.start != null) h.minute = parseTime(op.start, "habit");
        if (op.minutes != null) h.durationMinutes = op.minutes;
        if (op.weekdays?.length) h.weekdays = parseWeekdays(op.weekdays);
        const after = habitLabel(h);
        if (after !== before) {
          lines.push(changeCopy.habitUpdate(before, after));
          habitsDirty = true;
        }
        break;
      }

      case "habit.delete": {
        const h = habitOf(op.ref);
        habits.splice(habits.indexOf(h), 1);
        lines.push(changeCopy.habitDelete(habitLabel(h)));
        habitsDirty = true;
        break;
      }
    }
  }

  // Validate with the same schemas as the web.
  const changes: AppliedChanges = { tasks: {} };
  if (profileDirty && profile) {
    changes.profile = check(ProfileSchema.safeParse({ timeZone: setup.timeZone, ...profile }));
  }
  if (goalsDirty) {
    changes.goals = check(
      GoalsSchema.safeParse(
        goals.map((g) => ({
          id: g.id,
          key: g.key,
          title: g.title,
          deadline: g.deadline,
          currentLevel: g.currentLevel,
          status: g.status,
        })),
      ),
    );
  }
  for (const g of goals) {
    if (!dirtyTaskGoals.has(g)) continue;
    changes.tasks[g.key] = g.tasks.map((t) =>
      check(
        TaskSchema.safeParse({
          id: t.id,
          key: t.key,
          title: t.title,
          estimatedMinutes: t.estimatedMinutes,
          done: t.done,
          isEstimate: t.isEstimate,
          dropped: t.dropped,
        }),
      ),
    );
  }
  if (blocksDirty) changes.blocks = check(BlocksSchema.safeParse(blocks));
  if (habitsDirty) changes.habits = check(HabitsSchema.safeParse(habits));

  return { ok: true, changes, lines, refs };
}

/** True when nothing would be saved. */
export function isEmpty(changes: AppliedChanges): boolean {
  return (
    !changes.profile &&
    !changes.goals &&
    !changes.blocks &&
    !changes.habits &&
    Object.keys(changes.tasks).length === 0
  );
}

/** Same refs pointing at the same things as when the preview was built. */
export function sameRefs(before: Record<string, string>, after: Record<string, string>): boolean {
  const keys = Object.keys(before);
  return keys.length === Object.keys(after).length && keys.every((k) => before[k] === after[k]);
}

const PROFILE_PROPS = {
  morning: "morningMessageMinute",
  evening: "eveningMessageMinute",
  wake: "wakeMinute",
  sleep: "sleepMinute",
} as const;

/** Blocks have no id: they are identified by what they are. */
function blockIdentity(b: BlockInput): string {
  return `${b.weekday}|${b.startMinute}|${b.endMinute}|${b.title}`;
}

function focusText(start: number | null, end: number | null): string {
  return start == null || end == null ? "không đặt" : `${timeText(start)}–${timeText(end)}`;
}

function need(value: string | null, detail: string): string {
  const v = value?.trim();
  if (!v) throw new ApplyError("missing_field", detail);
  return v;
}

/** "21:00" or "9:05" → minutes. `allowEndOfDay` accepts 24:00 (end of a block). */
export function parseTime(value: string | null, detail: string, allowEndOfDay = false): number {
  if (value == null) throw new ApplyError("missing_field", detail);
  const m = /^(\d{1,2})[:h](\d{2})$/.exec(value.trim());
  if (!m) throw new ApplyError("bad_time", value);
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (min > 59) throw new ApplyError("bad_time", value);
  const total = h * 60 + min;
  if (allowEndOfDay && total === 1440) return total;
  if (h > 23) throw new ApplyError("bad_time", value);
  return total;
}

function parseDate(value: string | null): string {
  if (value == null) throw new ApplyError("missing_field", "deadline");
  const v = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new ApplyError("bad_date", v);
  const d = new Date(`${v}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) {
    throw new ApplyError("bad_date", v);
  }
  return v;
}

function parseWeekday(value: number | null): Weekday {
  if (value == null) throw new ApplyError("missing_field", "weekday");
  if (!Number.isInteger(value) || value < 0 || value > 6) throw new ApplyError("bad_number");
  return value as Weekday;
}

function parseWeekdays(values: number[]): Weekday[] {
  return [...new Set(values.map((v) => parseWeekday(v)))].sort((a, b) => a - b);
}

const KNOWN_CODES = new Set<string>([
  "max_active",
  "max_habits",
  "end_before_start",
  "same_as_wake",
  "focus_range",
]);

function check<T>(result: { success: true; data: T } | { success: false; error: ZodError }): T {
  if (result.success) return result.data;
  const message = result.error.issues[0]?.message ?? "";
  throw new ApplyError(KNOWN_CODES.has(message) ? (message as ApplyErrorCode) : "invalid", message);
}

export function applyErrorText(error: ApplyErrorCode, detail: string): string {
  return applyErrorCopy[error](detail);
}
