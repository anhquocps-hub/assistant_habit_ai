/**
 * Preview the morning message for a seeded user WITHOUT saving or sending anything.
 *
 *   npx tsx scripts/plan-today.ts <email> [YYYY-MM-DD]
 */
import { config } from "dotenv";
import { eq } from "drizzle-orm";
import { renderFooter, renderMorningMessage, renderReason } from "../src/copy/morning-message";
import { getDb } from "../src/db/client";
import { createPlanRepo } from "../src/db/plan-repo";
import { users } from "../src/db/schema";
import { formatHHmm, toDateKey } from "../src/lib/time";
import { buildDailyPlan } from "../src/planner/build";

config({ path: [".env.local", ".env"], quiet: true });

async function main() {
  const [email, day] = process.argv.slice(2);
  if (!email) throw new Error("Usage: npx tsx scripts/plan-today.ts <email> [YYYY-MM-DD]");

  const db = getDb();
  const [user] = await db.select().from(users).where(eq(users.email, email));
  if (!user) throw new Error(`no user with email ${email}; run scripts/seed-me.ts first`);

  const dateKey = day ?? toDateKey(new Date(), user.timeZone);
  const loaded = await createPlanRepo(db).loadPlannerInput(user.id, dateKey, user.timeZone);
  const plan = buildDailyPlan(loaded.input);

  console.log(
    `Ngày ${dateKey} · rảnh ${plan.freeMinutes} phút · dùng tối đa ${plan.budgetMinutes} phút\n` +
      `Khoảng trống: ${plan.freeSlots.map((s) => `${formatHHmm(s.start)}–${formatHHmm(s.end)}`).join(", ") || "không có"}\n`,
  );

  const message = renderMorningMessage({
    dateKey,
    footer: renderFooter(plan, loaded.sessionMinutes, loaded.goalTitles),
    habits: plan.habitsToday.map((h) => ({ title: h.title, minute: h.minute })),
    items: plan.items.map((i) => ({
      slot: i.slot,
      startMinute: i.startMinute,
      minutes: i.minutes,
      sessions: i.sessions,
      spanMinutes: i.spanMinutes,
      title: loaded.taskTitles[i.taskId] ?? "?",
      goalTitle: loaded.goalTitles[i.goalId] ?? "?",
      reasonText: renderReason(i.reason),
      isPartial: i.isPartial,
      done: false,
    })),
  });
  console.log(message.html.replace(/<\/?(b|i|s)>/g, ""));
  console.log(`\n[ ${message.buttons?.[0]?.map((b) => b.label).join(" ] [ ") ?? ""} ]`);
  process.exit(0);
}

main().catch((error: unknown) => {
  console.error("LỖI:", error instanceof Error ? error.message : error);
  process.exit(1);
});
