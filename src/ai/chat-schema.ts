/**
 * What the Telegram chat AI returns (giaidoan-chat-ai §3.2): a reply plus a list of changes.
 *
 * Every op has the SAME flat shape with nullable fields, instead of a discriminated union:
 * strict JSON-schema mode needs every field present, and plain-JSON gateways follow flat
 * shapes more reliably. Which fields an op uses is checked in code (src/chat/apply-ops.ts).
 */
import { z } from "zod";

export const CHAT_OP_KINDS = [
  "profile.set",
  "goal.add",
  "goal.update",
  "task.add",
  "task.update",
  "task.moveTop",
  "task.drop",
  "task.restore",
  "block.add",
  "block.update",
  "block.delete",
  "habit.add",
  "habit.update",
  "habit.delete",
] as const;
export type ChatOpKind = (typeof CHAT_OP_KINDS)[number];

export const PROFILE_FIELDS = ["morning", "evening", "wake", "sleep", "focus", "session"] as const;
export type ProfileField = (typeof PROFILE_FIELDS)[number];

export const ChatOpSchema = z.object({
  op: z.enum(CHAT_OP_KINDS),
  /** Short ref of the target: G1 (goal), G1.T3 (task 3 of G1), B2 (block), H1 (habit). */
  ref: z.string().nullable(),
  /** profile.set only. */
  field: z.enum(PROFILE_FIELDS).nullable(),
  title: z.string().nullable(),
  /** Task estimate, habit duration, or session length (profile.set "session"). */
  minutes: z.number().int().nullable(),
  /** Block day, 0 = Monday … 6 = Sunday. */
  weekday: z.number().int().nullable(),
  /** Habit days, 0 = Monday … 6 = Sunday. */
  weekdays: z.array(z.number().int()).nullable(),
  /** "HH:mm": block start, habit time, or the profile time being set. */
  start: z.string().nullable(),
  /** "HH:mm": block end, or the end of the focus window. */
  end: z.string().nullable(),
  /** "YYYY-MM-DD" goal deadline. */
  deadline: z.string().nullable(),
  /** Goal current level. */
  level: z.string().nullable(),
  status: z.enum(["active", "waiting", "paused", "done"]).nullable(),
  /** task.add: put the new task at the top or bottom of the list. */
  position: z.enum(["top", "bottom"]).nullable(),
});
export type ChatOp = z.infer<typeof ChatOpSchema>;

export const ChatOutputSchema = z.object({
  /** What the bot says, in Vietnamese. With ops, it describes the change in one or two sentences. */
  reply: z.string(),
  ops: z.array(ChatOpSchema),
});
export type ChatOutput = z.infer<typeof ChatOutputSchema>;

/** Most changes one message may propose (giaidoan-chat-ai §3.2). */
export const MAX_OPS = 10;

/** Fills missing fields with null, so tests and the prompt examples can stay short. */
export function op(kind: ChatOpKind, fields: Partial<Omit<ChatOp, "op">> = {}): ChatOp {
  return {
    op: kind,
    ref: null,
    field: null,
    title: null,
    minutes: null,
    weekday: null,
    weekdays: null,
    start: null,
    end: null,
    deadline: null,
    level: null,
    status: null,
    position: null,
    ...fields,
  };
}
