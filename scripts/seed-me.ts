/**
 * Phase 1: load YOUR data into the DB (no web yet).
 *
 *   npx tsx scripts/seed-me.ts            # create/update from scripts/seed-me.json
 *   npx tsx scripts/seed-me.ts --reset    # also delete your past daily plans (needed to re-seed goals)
 *
 * Re-running replaces your profile, blocks, habits, goals and tasks. Past plans reference tasks,
 * so re-seeding goals requires --reset.
 */
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { config } from "dotenv";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../src/db/client";
import { blocks, dailyPlans, goals, habits, profiles, tasks, users } from "../src/db/schema";
import { isValidTimeZone, parseHHmm } from "../src/lib/time";

config({ path: [".env.local", ".env"], quiet: true });

const HHmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "use HH:mm");
const weekdays = z.array(z.number().int().min(0).max(6)).min(1);

const SeedSchema = z.object({
  email: z.string().email(),
  telegramChatId: z.string().regex(/^-?\d+$/, "send /id to the bot to get it"),
  timeZone: z.string().refine(isValidTimeZone, "unknown time zone"),
  profile: z.object({
    wake: HHmm,
    sleep: HHmm,
    morningMessage: HHmm,
    eveningMessage: HHmm,
    focusStart: HHmm.nullable().optional(),
    focusEnd: HHmm.nullable().optional(),
    sessionMinutes: z.union([z.literal(25), z.literal(50), z.literal(90)]),
  }),
  blocks: z.array(z.object({ weekdays, from: HHmm, to: HHmm, title: z.string().min(1) })),
  goals: z
    .array(
      z.object({
        title: z.string().min(1),
        deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        priority: z.union([z.literal(1), z.literal(2), z.literal(3)]),
        currentLevel: z.string().optional(),
        tasks: z.array(
          z.object({ title: z.string().min(1), minutes: z.number().int().positive() }),
        ),
      }),
    )
    .max(3, "at most 3 active goals (docs/01 §4)"),
  habits: z
    .array(
      z.object({
        title: z.string().min(1),
        time: HHmm.nullable().optional(),
        durationMinutes: z.number().int().min(0).default(0),
        weekdays,
      }),
    )
    .max(3, "at most 3 habits in the first month (docs/01 §4)"),
});

async function main() {
  const reset = process.argv.includes("--reset");
  const seed = SeedSchema.parse(JSON.parse(readFileSync("scripts/seed-me.json", "utf8")));
  const priorities = seed.goals.map((g) => g.priority);
  if (new Set(priorities).size !== priorities.length)
    throw new Error("each goal needs a different priority");
  for (const b of seed.blocks) {
    if (parseHHmm(b.from) >= parseHHmm(b.to))
      throw new Error(`block "${b.title}": from must be before to`);
  }

  const db = getDb();
  await db.transaction(async (tx) => {
    const [existing] = await tx.select().from(users).where(eq(users.email, seed.email));
    const userId = existing?.id ?? randomUUID();
    if (existing) {
      await tx
        .update(users)
        .set({ telegramChatId: seed.telegramChatId, timeZone: seed.timeZone })
        .where(eq(users.id, userId));
    } else {
      await tx.insert(users).values({
        id: userId,
        email: seed.email,
        telegramChatId: seed.telegramChatId,
        timeZone: seed.timeZone,
      });
    }

    const planCount = (
      await tx.select({ id: dailyPlans.id }).from(dailyPlans).where(eq(dailyPlans.userId, userId))
    ).length;
    if (planCount > 0 && !reset) {
      throw new Error(
        `you already have ${planCount} daily plan(s); re-run with --reset to replace goals and tasks`,
      );
    }
    await tx.delete(dailyPlans).where(eq(dailyPlans.userId, userId));
    await tx.delete(goals).where(eq(goals.userId, userId)); // cascades to tasks
    await tx.delete(blocks).where(eq(blocks.userId, userId));
    await tx.delete(habits).where(eq(habits.userId, userId));
    await tx.delete(profiles).where(eq(profiles.userId, userId));

    const p = seed.profile;
    await tx.insert(profiles).values({
      userId,
      wakeMinute: parseHHmm(p.wake),
      sleepMinute: parseHHmm(p.sleep),
      morningMessageMinute: parseHHmm(p.morningMessage),
      eveningMessageMinute: parseHHmm(p.eveningMessage),
      focusStartMinute: p.focusStart ? parseHHmm(p.focusStart) : null,
      focusEndMinute: p.focusEnd ? parseHHmm(p.focusEnd) : null,
      sessionMinutes: p.sessionMinutes,
    });

    const blockRows = seed.blocks.flatMap((b) =>
      b.weekdays.map((weekday) => ({
        userId,
        weekday,
        startMinute: parseHHmm(b.from),
        endMinute: parseHHmm(b.to),
        title: b.title,
      })),
    );
    if (blockRows.length) await tx.insert(blocks).values(blockRows);

    if (seed.habits.length) {
      await tx.insert(habits).values(
        seed.habits.map((h, i) => ({
          userId,
          title: h.title,
          minute: h.time ? parseHHmm(h.time) : null,
          durationMinutes: h.durationMinutes,
          weekdays: h.weekdays,
          position: i,
        })),
      );
    }

    for (const g of seed.goals) {
      const [goal] = await tx
        .insert(goals)
        .values({
          userId,
          title: g.title,
          deadline: g.deadline,
          priority: g.priority,
          currentLevel: g.currentLevel ?? null,
          status: "active",
        })
        .returning({ id: goals.id });
      if (g.tasks.length) {
        await tx.insert(tasks).values(
          g.tasks.map((t, i) => ({
            userId,
            goalId: goal!.id,
            title: t.title,
            estimatedMinutes: t.minutes,
            remainingMinutes: t.minutes,
            position: i,
          })),
        );
      }
    }

    console.log(
      `Đã nạp: 1 người dùng (${existing ? "cập nhật" : "mới"}), ${blockRows.length} khối bận, ${seed.habits.length} thói quen, ` +
        `${seed.goals.length} mục tiêu, ${seed.goals.reduce((s, g) => s + g.tasks.length, 0)} việc.`,
    );
  });
  process.exit(0);
}

main().catch((error: unknown) => {
  if (error instanceof z.ZodError) {
    console.error(
      "seed-me.json chưa đúng:\n" +
        error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`).join("\n"),
    );
  } else {
    console.error("LỖI:", error instanceof Error ? error.message : error);
  }
  process.exit(1);
});
