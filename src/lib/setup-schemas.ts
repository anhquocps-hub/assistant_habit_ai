/**
 * Shapes exchanged between the setup page and its Server Actions. Validated with Zod on the
 * server (docs/03 §5: validate at the system boundary); the client uses the same types.
 */
import { z } from "zod";
import { isValidTimeZone } from "./time";

const minute = z.number().int().min(0).max(1439);
const weekday = z.number().int().min(0).max(6);
const dateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date");
const text = (max: number) => z.string().trim().max(max);

export const ProfileSchema = z
  .object({
    timeZone: z.string().refine(isValidTimeZone, "time_zone"),
    wakeMinute: minute,
    sleepMinute: minute,
    morningMessageMinute: minute,
    eveningMessageMinute: minute,
    focusStartMinute: minute.nullable(),
    focusEndMinute: minute.nullable(),
    sessionMinutes: z.union([z.literal(25), z.literal(50), z.literal(90)]),
  })
  .refine((p) => p.wakeMinute !== p.sleepMinute, { path: ["sleepMinute"], message: "same_as_wake" })
  .refine(
    (p) =>
      (p.focusStartMinute == null) === (p.focusEndMinute == null) &&
      (p.focusStartMinute == null || p.focusEndMinute! > p.focusStartMinute),
    { path: ["focusEndMinute"], message: "focus_range" },
  );
export type ProfileInput = z.infer<typeof ProfileSchema>;

export const GoalStatusSchema = z.enum(["active", "waiting", "paused", "done"]);

export const GoalSchema = z.object({
  id: z.string().uuid().nullable(),
  /** Client-side key, echoed back so the client can map new rows to their ids. */
  key: z.string().min(1).max(64),
  title: text(200).min(1, "title"),
  deadline: dateKey,
  currentLevel: text(500),
  status: GoalStatusSchema,
});
export const GoalsSchema = z
  .array(GoalSchema)
  .max(20)
  .refine((gs) => gs.filter((g) => g.status === "active").length <= 3, { message: "max_active" });
export type GoalInput = z.infer<typeof GoalSchema>;

export const TaskSchema = z.object({
  id: z.string().uuid().nullable(),
  key: z.string().min(1).max(64),
  title: text(300).min(1, "title"),
  estimatedMinutes: z.number().int().min(5).max(600),
  done: z.boolean(),
  /** Minutes estimated by AI and not yet edited by the user (shown as "ước tính"). */
  isEstimate: z.boolean().default(false),
  /** Removed from the roadmap with the evening "Bỏ" button; kept so it can be restored. */
  dropped: z.boolean().default(false),
});
export const TasksSchema = z.object({
  goalId: z.string().uuid(),
  tasks: z.array(TaskSchema).max(300),
});
export type TaskInput = z.infer<typeof TaskSchema>;

export const BlockSchema = z
  .object({
    weekday,
    startMinute: z.number().int().min(0).max(1439),
    endMinute: z.number().int().min(1).max(1440),
    title: text(100).min(1, "title"),
    repeatWeeks: z.number().int().min(1).max(3),
    anchorDate: dateKey.nullable(),
  })
  .refine((b) => b.endMinute > b.startMinute, { path: ["endMinute"], message: "end_before_start" })
  .refine((b) => b.repeatWeeks === 1 || b.anchorDate != null, {
    path: ["anchorDate"],
    message: "anchor_missing",
  });
export const BlocksSchema = z.array(BlockSchema).max(100);
export type BlockInput = z.infer<typeof BlockSchema>;

export const HabitSchema = z.object({
  id: z.string().uuid().nullable(),
  key: z.string().min(1).max(64),
  title: text(100).min(1, "title"),
  minute: minute.nullable(),
  durationMinutes: z.number().int().min(0).max(600),
  weekdays: z.array(weekday).min(1, "weekdays").max(7),
  chainKey: z.string().max(32).nullable(),
});
export const HabitsSchema = z.array(HabitSchema).max(3, "max_habits");
export type HabitInput = z.infer<typeof HabitSchema>;

/** Step 2 payload: goals plus each goal's ordered tasks, keyed by the goal's client key. */
export const GoalsStepSchema = z.object({
  goals: GoalsSchema,
  tasks: z.record(z.string().min(1).max(64), z.array(TaskSchema).max(300)),
});

/** Step 4 payload: profile (sleep/wake can change when merging habits) plus habits. */
export const HabitsStepSchema = z.object({
  profile: ProfileSchema,
  habits: HabitsSchema,
});

export const KeyProviderSchema = z.enum(["anthropic", "openai", "openai_compatible"]);
export type KeyProvider = z.infer<typeof KeyProviderSchema>;
export const ApiKeySchema = z.object({
  provider: KeyProviderSchema,
  apiKey: z.string().trim().min(8, "key_short").max(400),
  baseUrl: z.string().trim().max(300).nullable(),
  model: text(100).nullable(),
});
export type ApiKeyInput = z.infer<typeof ApiKeySchema>;
