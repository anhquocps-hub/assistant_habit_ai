/**
 * Button payloads (docs/03 §10): `type:date:item:action`, max 64 bytes (Telegram callback_data).
 * The action is the TARGET state, not "toggle", so a repeated press is idempotent.
 *
 *   t:20261124:2:done|undo      task on the morning message
 *   e:20261124:2:d|p|x|c        task on the evening message (done, postpone, drop, clear)
 *   h:20261124:<log uuid>:d|c   habit (evening message, or "Hôm qua" row of the next morning)
 *   a:<proposal uuid>:y|n       apply / cancel a chat AI proposal
 */
import { fromCompactDateKey, toCompactDateKey } from "./time";

export type Slot = 1 | 2 | 3;
export type TaskAction = "done" | "undo";
/** Target status of a plan item chosen on the evening message. */
export type EveningTarget = "done" | "postponed" | "dropped" | "pending";
export type HabitTarget = "done" | "unknown";

export interface TaskCallback {
  kind: "task";
  dateKey: string;
  slot: Slot;
  action: TaskAction;
}

export interface EveningCallback {
  kind: "evening";
  dateKey: string;
  slot: Slot;
  target: EveningTarget;
}

export interface HabitCallback {
  kind: "habit";
  dateKey: string;
  logId: string;
  target: HabitTarget;
}

/** "Áp dụng" / "Hủy" under a chat AI proposal (giaidoan-chat-ai §3.5). */
export interface ProposalCallback {
  kind: "proposal";
  proposalId: string;
  apply: boolean;
}

export type Callback = TaskCallback | EveningCallback | HabitCallback | ProposalCallback;

const TASK = /^t:(\d{8}):([123]):(done|undo)$/;
const PROPOSAL = /^a:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}):([yn])$/;
const EVENING = /^e:(\d{8}):([123]):([dpxc])$/;
const HABIT = /^h:(\d{8}):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}):([dc])$/;

const EVENING_CODES: Record<EveningTarget, string> = {
  done: "d",
  postponed: "p",
  dropped: "x",
  pending: "c",
};
const EVENING_TARGETS: Record<string, EveningTarget> = {
  d: "done",
  p: "postponed",
  x: "dropped",
  c: "pending",
};

export function encodeTaskCallback(dateKey: string, slot: Slot, action: TaskAction): string {
  return `t:${toCompactDateKey(dateKey)}:${slot}:${action}`;
}

export function encodeEveningCallback(dateKey: string, slot: Slot, target: EveningTarget): string {
  return `e:${toCompactDateKey(dateKey)}:${slot}:${EVENING_CODES[target]}`;
}

export function encodeHabitCallback(dateKey: string, logId: string, target: HabitTarget): string {
  return `h:${toCompactDateKey(dateKey)}:${logId.toLowerCase()}:${target === "done" ? "d" : "c"}`;
}

export function encodeProposalCallback(proposalId: string, apply: boolean): string {
  return `a:${proposalId.toLowerCase()}:${apply ? "y" : "n"}`;
}

/** Returns null for anything malformed or unknown. */
export function parseCallback(data: string): Callback | null {
  try {
    const p = PROPOSAL.exec(data);
    if (p) return { kind: "proposal", proposalId: p[1]!, apply: p[2] === "y" };
    let m = TASK.exec(data);
    if (m) {
      return {
        kind: "task",
        dateKey: fromCompactDateKey(m[1]!),
        slot: Number(m[2]) as Slot,
        action: m[3] as TaskAction,
      };
    }
    m = EVENING.exec(data);
    if (m) {
      return {
        kind: "evening",
        dateKey: fromCompactDateKey(m[1]!),
        slot: Number(m[2]) as Slot,
        target: EVENING_TARGETS[m[3]!]!,
      };
    }
    m = HABIT.exec(data);
    if (m) {
      return {
        kind: "habit",
        dateKey: fromCompactDateKey(m[1]!),
        logId: m[2]!,
        target: m[3] === "d" ? "done" : "unknown",
      };
    }
    return null;
  } catch {
    return null;
  }
}
