/**
 * Button payloads (docs/03 §10): `type:date:item:action`, e.g. `t:20261124:2:done`.
 * The action is the TARGET state, not "toggle", so a repeated press is idempotent.
 */
import { fromCompactDateKey, toCompactDateKey } from "./time";

export type TaskAction = "done" | "undo";

export interface TaskCallback {
  kind: "task";
  dateKey: string;
  slot: 1 | 2 | 3;
  action: TaskAction;
}

const TASK = /^t:(\d{8}):([123]):(done|undo)$/;

export function encodeTaskCallback(dateKey: string, slot: 1 | 2 | 3, action: TaskAction): string {
  return `t:${toCompactDateKey(dateKey)}:${slot}:${action}`;
}

/** Returns null for anything malformed or unknown. */
export function parseCallback(data: string): TaskCallback | null {
  const m = TASK.exec(data);
  if (!m) return null;
  try {
    return {
      kind: "task",
      dateKey: fromCompactDateKey(m[1]!),
      slot: Number(m[2]) as 1 | 2 | 3,
      action: m[3] as TaskAction,
    };
  } catch {
    return null;
  }
}
