/**
 * Database schema (docs/04 §5, docs/03 §7).
 * - Every table has id, created_at, updated_at.
 * - User data carries user_id; goals, tasks, habits are soft-deleted (deleted_at).
 * - Times of day are minutes since 00:00 (smallint); weekday 0 = Monday.
 * - Every table has RLS enabled with NO policies: Supabase's Data API (anon/authenticated roles)
 *   gets nothing. The server connects as `postgres` via DATABASE_URL and bypasses RLS.
 *   Add policies only if the browser ever needs direct table access.
 */
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { TRACE_KINDS, TRACE_OUTCOMES } from "../chat/trace-enums";

const id = () => uuid("id").primaryKey().defaultRandom();
const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};
const softDelete = { deletedAt: timestamp("deleted_at", { withTimezone: true }) };

export const llmProvider = pgEnum("llm_provider", ["anthropic", "openai", "google"]);
export const goalStatus = pgEnum("goal_status", ["active", "waiting", "paused", "done"]);
export const taskStatus = pgEnum("task_status", ["pending", "done", "dropped"]);
export const habitStatus = pgEnum("habit_status", ["active", "waiting", "settled"]);
export const habitLogStatus = pgEnum("habit_log_status", ["done", "unknown"]);
export const dailyPlanStatus = pgEnum("daily_plan_status", ["sent", "closed"]);
/** `partial` is reserved for after the MVP (docs/decisions.md #6). */
export const planItemStatus = pgEnum("plan_item_status", [
  "pending",
  "done",
  "postponed",
  "dropped",
  "unknown",
]);

/** `id` matches the Supabase Auth user id (auth.users.id). */
export const users = pgTable("users", {
  id: uuid("id").primaryKey(),
  /** Supabase Auth user (auth.users.id). Null for users created by scripts until they first log in. */
  authUserId: uuid("auth_user_id").unique(),
  email: text("email").notNull().unique(),
  timeZone: text("time_zone").notNull().default("Asia/Ho_Chi_Minh"),
  locale: text("locale").notNull().default("vi"),
  telegramChatId: text("telegram_chat_id").unique(),
  telegramLinkCode: text("telegram_link_code").unique(),
  telegramLinkCodeExpiresAt: timestamp("telegram_link_code_expires_at", { withTimezone: true }),
  /** A chat AI call is running until this time: one call per user at a time (giaidoan-chat-ai §8). */
  chatBusyUntil: timestamp("chat_busy_until", { withTimezone: true }),
  ...timestamps,
}).enableRLS();

export const profiles = pgTable(
  "profiles",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: "cascade" }),
    wakeMinute: smallint("wake_minute").notNull(),
    sleepMinute: smallint("sleep_minute").notNull(),
    morningMessageMinute: smallint("morning_message_minute").notNull(),
    eveningMessageMinute: smallint("evening_message_minute").notNull(),
    focusStartMinute: smallint("focus_start_minute"),
    focusEndMinute: smallint("focus_end_minute"),
    sessionMinutes: smallint("session_minutes").notNull().default(50),
    ...timestamps,
  },
  (t) => [
    check("profiles_session_minutes_check", sql`${t.sessionMinutes} in (25, 50, 90)`),
    check(
      "profiles_minutes_range_check",
      sql`${t.wakeMinute} between 0 and 1439 and ${t.sleepMinute} between 0 and 1439
        and ${t.morningMessageMinute} between 0 and 1439 and ${t.eveningMessageMinute} between 0 and 1439`,
    ),
  ],
).enableRLS();

export const llmKeys = pgTable(
  "llm_keys",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: llmProvider("provider").notNull(),
    ciphertext: text("ciphertext").notNull(),
    iv: text("iv").notNull(),
    authTag: text("auth_tag").notNull(),
    keyVersion: smallint("key_version").notNull().default(1),
    last4: text("last4").notNull(),
    /** Custom OpenAI-compatible endpoint (https only, public hosts only). Null = official API. */
    baseUrl: text("base_url"),
    /** Model name to use, e.g. for a gateway that names models differently. Null = default. */
    model: text("model"),
    ...timestamps,
  },
  (t) => [uniqueIndex("llm_keys_user_provider_idx").on(t.userId, t.provider)],
).enableRLS();

export const goals = pgTable(
  "goals",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    deadline: date("deadline").notNull(),
    currentLevel: text("current_level"),
    priority: smallint("priority"),
    status: goalStatus("status").notNull().default("waiting"),
    ...timestamps,
    ...softDelete,
  },
  (t) => [
    index("goals_user_idx").on(t.userId),
    check("goals_priority_check", sql`${t.priority} is null or ${t.priority} between 1 and 3`),
    // Max 3 active goals is enforced in app code; one active goal per priority slot here.
    uniqueIndex("goals_active_priority_idx")
      .on(t.userId, t.priority)
      .where(sql`${t.status} = 'active' and ${t.deletedAt} is null`),
  ],
).enableRLS();

export const tasks = pgTable(
  "tasks",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    goalId: uuid("goal_id")
      .notNull()
      .references(() => goals.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    estimatedMinutes: integer("estimated_minutes").notNull(),
    /** Minutes still to do; decreases when a time-boxed part is marked done (decisions.md #9). */
    remainingMinutes: integer("remaining_minutes").notNull(),
    isEstimate: boolean("is_estimate").notNull().default(false),
    position: integer("position").notNull(),
    status: taskStatus("status").notNull().default("pending"),
    postponeCount: smallint("postpone_count").notNull().default(0),
    ...timestamps,
    ...softDelete,
  },
  (t) => [
    index("tasks_goal_position_idx").on(t.goalId, t.position),
    check(
      "tasks_minutes_check",
      sql`${t.estimatedMinutes} > 0 and ${t.remainingMinutes} >= 0 and ${t.remainingMinutes} <= ${t.estimatedMinutes}`,
    ),
  ],
).enableRLS();

export const blocks = pgTable(
  "blocks",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    weekday: smallint("weekday").notNull(),
    startMinute: smallint("start_minute").notNull(),
    endMinute: smallint("end_minute").notNull(),
    title: text("title").notNull(),
    /** 1 = every week, 2 = every 2 weeks, 3 = every 3 weeks. */
    repeatWeeks: smallint("repeat_weeks").notNull().default(1),
    /** Monday of a week the block happens in (needed when repeatWeeks > 1). */
    anchorDate: date("anchor_date"),
    ...timestamps,
  },
  (t) => [
    index("blocks_user_weekday_idx").on(t.userId, t.weekday),
    check("blocks_repeat_check", sql`${t.repeatWeeks} between 1 and 3`),
    check("blocks_weekday_check", sql`${t.weekday} between 0 and 6`),
    check(
      "blocks_range_check",
      sql`${t.startMinute} >= 0 and ${t.endMinute} <= 1440 and ${t.startMinute} < ${t.endMinute}`,
    ),
  ],
).enableRLS();

export const habits = pgTable(
  "habits",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    minute: smallint("minute"),
    durationMinutes: smallint("duration_minutes").notNull().default(0),
    /** Weekdays this habit runs on, 0 = Monday. */
    weekdays: smallint("weekdays").array().notNull(),
    /** Set when the habit is part of a chain (e.g. sleep early -> wake early). */
    chainKey: text("chain_key"),
    position: integer("position").notNull(),
    status: habitStatus("status").notNull().default("active"),
    ...timestamps,
    ...softDelete,
  },
  (t) => [index("habits_user_idx").on(t.userId)],
).enableRLS();

export const habitLogs = pgTable(
  "habit_logs",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    habitId: uuid("habit_id")
      .notNull()
      .references(() => habits.id, { onDelete: "cascade" }),
    day: date("day").notNull(),
    status: habitLogStatus("status").notNull().default("unknown"),
    ...timestamps,
  },
  (t) => [uniqueIndex("habit_logs_habit_day_idx").on(t.habitId, t.day)],
).enableRLS();

export const dailyPlans = pgTable(
  "daily_plans",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    day: date("day").notNull(),
    status: dailyPlanStatus("status").notNull().default("sent"),
    morningMessageId: text("morning_message_id"),
    eveningMessageId: text("evening_message_id"),
    morningSentAt: timestamp("morning_sent_at", { withTimezone: true }),
    eveningSentAt: timestamp("evening_sent_at", { withTimezone: true }),
    /** One-line scheduling reason shown in the morning message. */
    scheduleNote: text("schedule_note"),
    ...timestamps,
  },
  // Prevents double-sending the morning message for the same day.
  (t) => [uniqueIndex("daily_plans_user_day_idx").on(t.userId, t.day)],
).enableRLS();

export const planItems = pgTable(
  "plan_items",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    dailyPlanId: uuid("daily_plan_id")
      .notNull()
      .references(() => dailyPlans.id, { onDelete: "cascade" }),
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id),
    /** 1..3, the number shown in the message and in callback_data. */
    slot: smallint("slot").notNull(),
    startMinute: smallint("start_minute").notNull(),
    /** Work minutes (breaks excluded). */
    minutes: smallint("minutes").notNull(),
    /** Work sessions; the item spans minutes + (sessions - 1) × SESSION_BREAK_MINUTES. */
    sessions: smallint("sessions").notNull().default(1),
    status: planItemStatus("status").notNull().default("pending"),
    /** Why the planner picked this task (shown to the user). */
    reason: text("reason").notNull(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("plan_items_plan_slot_idx").on(t.dailyPlanId, t.slot),
    check("plan_items_slot_check", sql`${t.slot} between 1 and 3`),
  ],
).enableRLS();

export const chatRole = pgEnum("chat_role", ["user", "bot"]);
export const chatProposalStatus = pgEnum("chat_proposal_status", [
  "pending",
  "applied",
  "cancelled",
  "expired",
  "failed",
]);

/** Short chat history for the Telegram AI (giaidoan-chat-ai §3.4). Kept 7 days. */
export const chatMessages = pgTable(
  "chat_messages",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: chatRole("role").notNull(),
    text: text("text").notNull(),
    /** Telegram update_id of an incoming message; unique so a resent update is handled once. */
    telegramUpdateId: text("telegram_update_id").unique(),
    ...timestamps,
  },
  (t) => [index("chat_messages_user_created_idx").on(t.userId, t.createdAt)],
).enableRLS();

/** Changes the AI proposed, waiting for the user's "Áp dụng" / "Hủy" press. */
export const chatProposals = pgTable(
  "chat_proposals",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    ops: jsonb("ops").notNull(),
    /** Identity of every entity the ops refer to, checked again when applying. */
    refs: jsonb("refs").notNull(),
    /** Preview text (HTML), reused when the message is edited after the press. */
    summary: text("summary").notNull(),
    status: chatProposalStatus("status").notNull().default("pending"),
    messageId: text("message_id"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    /** Trace of the message that created it; the press trace points back to it. */
    traceId: uuid("trace_id"),
    ...timestamps,
  },
  (t) => [index("chat_proposals_user_idx").on(t.userId, t.status)],
).enableRLS();

export const chatTraceKind = pgEnum("chat_trace_kind", TRACE_KINDS);
export const chatTraceOutcome = pgEnum("chat_trace_outcome", TRACE_OUTCOMES);
export const chatProviderKind = pgEnum("chat_provider_kind", [
  "anthropic",
  "openai",
  "openai-gateway",
]);

/**
 * One handled chat message, command or button press (giaidoan-chat-ai-2 §6). No text of any kind:
 * codes, numbers and timings only. Kept 90 days; deleted with the user.
 */
export const chatTraces = pgTable(
  "chat_traces",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    parentId: uuid("parent_id"),
    proposalId: uuid("proposal_id"),
    kind: chatTraceKind("kind").notNull(),
    outcome: chatTraceOutcome("outcome").notNull(),
    errorCode: text("error_code"),
    promptVersion: text("prompt_version"),
    provider: chatProviderKind("provider"),
    model: text("model"),
    opsCount: smallint("ops_count"),
    opKinds: text("op_kinds")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    historyLen: smallint("history_len"),
    aiAttempts: smallint("ai_attempts"),
    tokensIn: integer("tokens_in"),
    tokensOut: integer("tokens_out"),
    tokensCacheRead: integer("tokens_cache_read"),
    tokensCacheWrite: integer("tokens_cache_write"),
    totalMs: integer("total_ms").notNull(),
    steps: jsonb("steps").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("chat_traces_user_created_idx").on(t.userId, t.createdAt),
    index("chat_traces_created_idx").on(t.createdAt),
  ],
).enableRLS();

export const roadmapGenerations = pgTable(
  "roadmap_generations",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    goalId: uuid("goal_id")
      .notNull()
      .references(() => goals.id, { onDelete: "cascade" }),
    promptVersion: text("prompt_version").notNull(),
    provider: llmProvider("provider").notNull(),
    model: text("model").notNull(),
    rawOutput: jsonb("raw_output"),
    validatedOutput: jsonb("validated_output"),
    error: text("error"),
    ...timestamps,
  },
  (t) => [index("roadmap_generations_goal_idx").on(t.goalId)],
).enableRLS();
