/** Read and save the 4 setup steps. Every query is scoped to `userId` (docs/03 §7). */
import { and, asc, eq, inArray, isNull, notInArray } from "drizzle-orm";
import type {
  BlockInput,
  GoalInput,
  HabitInput,
  ProfileInput,
  TaskInput,
} from "@/lib/setup-schemas";
import type { DbOrTx } from "./client";
import { blocks, goals, habits, llmKeys, profiles, tasks, users } from "./schema";

/**
 * Every function takes a connection or an open transaction. Called inside a transaction, their own
 * `.transaction()` becomes a savepoint, so a caller can save several parts all-or-nothing.
 */
type Db = DbOrTx;

export interface SetupTask {
  id: string;
  title: string;
  estimatedMinutes: number;
  remainingMinutes: number;
  done: boolean;
  isEstimate: boolean;
  /** Dropped from the roadmap (evening "Bỏ"); shown under "Đã bỏ" with a restore button. */
  dropped: boolean;
}

export interface SetupGoal {
  id: string;
  title: string;
  deadline: string;
  currentLevel: string;
  status: "active" | "waiting" | "paused" | "done";
  priority: number | null;
  createdAt: string;
  tasks: SetupTask[];
}

export interface SetupData {
  email: string;
  timeZone: string;
  profile: Omit<ProfileInput, "timeZone"> | null;
  goals: SetupGoal[];
  blocks: BlockInput[];
  habits: (HabitInput & { id: string })[];
  telegram: { linked: boolean; code: string | null; codeExpiresAt: string | null };
  apiKey: {
    provider: "anthropic" | "openai";
    last4: string;
    baseUrl: string | null;
    model: string | null;
  } | null;
}

export async function loadSetup(db: Db, userId: string): Promise<SetupData> {
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  if (!user) throw new Error("user not found");

  const [[profile], goalRows, blockRows, habitRows, [key]] = await Promise.all([
    db.select().from(profiles).where(eq(profiles.userId, userId)),
    db
      .select()
      .from(goals)
      .where(and(eq(goals.userId, userId), isNull(goals.deletedAt)))
      .orderBy(asc(goals.priority), asc(goals.createdAt)),
    db
      .select()
      .from(blocks)
      .where(eq(blocks.userId, userId))
      .orderBy(asc(blocks.weekday), asc(blocks.startMinute)),
    db
      .select()
      .from(habits)
      .where(and(eq(habits.userId, userId), isNull(habits.deletedAt), eq(habits.status, "active")))
      .orderBy(asc(habits.position)),
    db.select().from(llmKeys).where(eq(llmKeys.userId, userId)).limit(1),
  ]);

  const goalIds = goalRows.map((g) => g.id);
  const taskRows = goalIds.length
    ? await db
        .select()
        .from(tasks)
        .where(and(inArray(tasks.goalId, goalIds), isNull(tasks.deletedAt)))
        .orderBy(asc(tasks.position))
    : [];

  return {
    email: user.email,
    timeZone: user.timeZone,
    profile: profile
      ? {
          wakeMinute: profile.wakeMinute,
          sleepMinute: profile.sleepMinute,
          morningMessageMinute: profile.morningMessageMinute,
          eveningMessageMinute: profile.eveningMessageMinute,
          focusStartMinute: profile.focusStartMinute,
          focusEndMinute: profile.focusEndMinute,
          sessionMinutes: profile.sessionMinutes as 25 | 50 | 90,
        }
      : null,
    goals: goalRows.map((g) => ({
      id: g.id,
      title: g.title,
      deadline: g.deadline,
      currentLevel: g.currentLevel ?? "",
      status: g.status,
      priority: g.priority,
      createdAt: g.createdAt.toISOString(),
      tasks: taskRows
        .filter((t) => t.goalId === g.id)
        .map((t) => ({
          id: t.id,
          title: t.title,
          estimatedMinutes: t.estimatedMinutes,
          remainingMinutes: t.remainingMinutes,
          done: t.status === "done",
          isEstimate: t.isEstimate,
          dropped: t.status === "dropped",
        })),
    })),
    blocks: blockRows.map((b) => ({
      weekday: b.weekday,
      startMinute: b.startMinute,
      endMinute: b.endMinute,
      title: b.title,
      repeatWeeks: b.repeatWeeks,
      anchorDate: b.anchorDate,
    })),
    habits: habitRows.map((h) => ({
      id: h.id,
      key: h.id,
      title: h.title,
      minute: h.minute,
      durationMinutes: h.durationMinutes,
      weekdays: h.weekdays,
      chainKey: h.chainKey,
    })),
    telegram: {
      linked: user.telegramChatId != null,
      code: user.telegramLinkCode,
      codeExpiresAt: user.telegramLinkCodeExpiresAt?.toISOString() ?? null,
    },
    apiKey: key
      ? {
          provider: key.provider as "anthropic" | "openai",
          last4: key.last4,
          baseUrl: key.baseUrl,
          model: key.model,
        }
      : null,
  };
}

export async function saveProfile(db: Db, userId: string, p: ProfileInput) {
  const values = {
    wakeMinute: p.wakeMinute,
    sleepMinute: p.sleepMinute,
    morningMessageMinute: p.morningMessageMinute,
    eveningMessageMinute: p.eveningMessageMinute,
    focusStartMinute: p.focusStartMinute,
    focusEndMinute: p.focusEndMinute,
    sessionMinutes: p.sessionMinutes,
  };
  await db.transaction(async (tx) => {
    await tx.update(users).set({ timeZone: p.timeZone }).where(eq(users.id, userId));
    await tx
      .insert(profiles)
      .values({ userId, ...values })
      .onConflictDoUpdate({ target: profiles.userId, set: values });
  });
}

/**
 * Saves the goal list. Active goals get priority 1..3 in list order; the rest have none.
 * Goals missing from the list are soft-deleted. Returns client key → id.
 */
export async function saveGoals(
  db: Db,
  userId: string,
  input: GoalInput[],
): Promise<Record<string, string>> {
  return db.transaction(async (tx) => {
    // Clear priorities first so reordering never trips the unique (user, priority) index.
    await tx.update(goals).set({ priority: null }).where(eq(goals.userId, userId));

    const ids: Record<string, string> = {};
    let priority = 0;
    for (const g of input) {
      const values = {
        title: g.title,
        deadline: g.deadline,
        currentLevel: g.currentLevel || null,
        status: g.status,
        priority: g.status === "active" ? ++priority : null,
      };
      if (g.id) {
        const [row] = await tx
          .update(goals)
          .set(values)
          .where(and(eq(goals.id, g.id), eq(goals.userId, userId), isNull(goals.deletedAt)))
          .returning({ id: goals.id });
        if (row) ids[g.key] = row.id;
      } else {
        const [row] = await tx
          .insert(goals)
          .values({ userId, ...values })
          .returning({ id: goals.id });
        ids[g.key] = row!.id;
      }
    }

    const keep = Object.values(ids);
    await tx
      .update(goals)
      .set({ deletedAt: new Date(), priority: null })
      .where(
        and(
          eq(goals.userId, userId),
          isNull(goals.deletedAt),
          keep.length ? notInArray(goals.id, keep) : undefined,
        ),
      );
    return ids;
  });
}

/**
 * Saves a goal's ordered task list. Editing the estimate keeps the part already done;
 * un-ticking restores the full estimate. Tasks missing from the list are soft-deleted.
 */
export async function saveTasks(
  db: Db,
  userId: string,
  goalId: string,
  input: TaskInput[],
): Promise<Record<string, string>> {
  return db.transaction(async (tx) => {
    const [goal] = await tx
      .select({ id: goals.id })
      .from(goals)
      .where(and(eq(goals.id, goalId), eq(goals.userId, userId), isNull(goals.deletedAt)));
    if (!goal) throw new Error("goal not found");

    const existing = await tx
      .select()
      .from(tasks)
      .where(and(eq(tasks.goalId, goalId), eq(tasks.userId, userId), isNull(tasks.deletedAt)));
    const byId = new Map(existing.map((t) => [t.id, t]));

    const ids: Record<string, string> = {};
    for (const [position, t] of input.entries()) {
      const old = t.id ? byId.get(t.id) : undefined;
      const remaining = t.done ? 0 : remainingAfterEdit(old, t.estimatedMinutes);
      const values = {
        title: t.title,
        estimatedMinutes: t.estimatedMinutes,
        remainingMinutes: remaining,
        position,
        status: t.dropped
          ? ("dropped" as const)
          : t.done
            ? ("done" as const)
            : ("pending" as const),
        isEstimate: t.isEstimate,
      };
      if (old) {
        await tx.update(tasks).set(values).where(eq(tasks.id, old.id));
        ids[t.key] = old.id;
      } else {
        const [row] = await tx
          .insert(tasks)
          .values({ userId, goalId, ...values })
          .returning({ id: tasks.id });
        ids[t.key] = row!.id;
      }
    }

    const keep = Object.values(ids);
    await tx
      .update(tasks)
      .set({ deletedAt: new Date() })
      .where(
        and(
          eq(tasks.goalId, goalId),
          eq(tasks.userId, userId),
          isNull(tasks.deletedAt),
          keep.length ? notInArray(tasks.id, keep) : undefined,
        ),
      );
    return ids;
  });
}

/** Keeps minutes already done when the estimate changes; a done task re-opened starts fresh. */
export function remainingAfterEdit(
  old: { estimatedMinutes: number; remainingMinutes: number; status: string } | undefined,
  newEstimate: number,
): number {
  if (!old || old.status === "done") return newEstimate;
  const donePart = old.estimatedMinutes - old.remainingMinutes;
  return Math.min(newEstimate, Math.max(5, newEstimate - donePart));
}

/** Week blocks have no history: the list replaces what was there. */
export async function saveBlocks(db: Db, userId: string, input: BlockInput[]) {
  await db.transaction(async (tx) => {
    await tx.delete(blocks).where(eq(blocks.userId, userId));
    if (input.length) await tx.insert(blocks).values(input.map((b) => ({ userId, ...b })));
  });
}

/** Habits are soft-deleted (they will have logs from phase 4). Returns client key → id. */
export async function saveHabits(
  db: Db,
  userId: string,
  input: HabitInput[],
): Promise<Record<string, string>> {
  return db.transaction(async (tx) => {
    const ids: Record<string, string> = {};
    for (const [position, h] of input.entries()) {
      const values = {
        title: h.title,
        minute: h.minute,
        durationMinutes: h.durationMinutes,
        weekdays: h.weekdays,
        chainKey: h.chainKey,
        position,
        status: "active" as const,
      };
      if (h.id) {
        const [row] = await tx
          .update(habits)
          .set(values)
          .where(and(eq(habits.id, h.id), eq(habits.userId, userId), isNull(habits.deletedAt)))
          .returning({ id: habits.id });
        if (row) {
          ids[h.key] = row.id;
          continue;
        }
      }
      const [row] = await tx
        .insert(habits)
        .values({ userId, ...values })
        .returning({ id: habits.id });
      ids[h.key] = row!.id;
    }
    const keep = Object.values(ids);
    await tx
      .update(habits)
      .set({ deletedAt: new Date() })
      .where(
        and(
          eq(habits.userId, userId),
          isNull(habits.deletedAt),
          keep.length ? notInArray(habits.id, keep) : undefined,
        ),
      );
    return ids;
  });
}
