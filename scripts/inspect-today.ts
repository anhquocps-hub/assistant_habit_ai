/**
 * Read-only: show today's plan items and task minutes for a user.
 *   npx tsx scripts/inspect-today.ts <email> [YYYY-MM-DD]
 */
import { config } from "dotenv";
import postgres from "postgres";

config({ path: [".env.local", ".env"], quiet: true });

async function main() {
  const [email, day] = process.argv.slice(2);
  if (!email) throw new Error("Usage: npx tsx scripts/inspect-today.ts <email> [YYYY-MM-DD]");
  const sql = postgres(process.env.DATABASE_URL!, { prepare: false, connect_timeout: 15 });
  try {
    const [user] = await sql`select id, time_zone from users where email = ${email}`;
    if (!user) throw new Error("user not found");
    const dateKey =
      day ?? new Intl.DateTimeFormat("en-CA", { timeZone: user.time_zone }).format(new Date());
    const [plan] = await sql`
      select id, status, morning_message_id, morning_sent_at, evening_message_id, evening_sent_at
      from daily_plans where user_id = ${user.id} and day = ${dateKey}`;
    if (!plan) return console.log(`Không có kế hoạch ngày ${dateKey}.`);
    console.log(
      `Kế hoạch ${dateKey}: ${plan.status} · tin sáng ${plan.morning_message_id ?? "-"} · ` +
        `tin tối ${plan.evening_message_id ?? "-"}${plan.evening_sent_at ? " (tin sáng đã khóa)" : ""}`,
    );
    const logs = await sql`
      select h.title, l.status from habit_logs l join habits h on h.id = l.habit_id
      where l.user_id = ${user.id} and l.day = ${dateKey} order by h.position`;
    for (const l of logs) console.log(`  thói quen: ${l.status.padEnd(7)} · ${l.title}`);
    const items = await sql`
      select pi.slot, pi.status, pi.minutes, pi.updated_at, t.title, t.estimated_minutes, t.remaining_minutes, t.status as task_status
      from plan_items pi join tasks t on t.id = pi.task_id
      where pi.daily_plan_id = ${plan.id} order by pi.slot`;
    for (const i of items) {
      console.log(
        `  #${i.slot} ${i.status.padEnd(7)} (cập nhật ${new Date(i.updated_at).toISOString().slice(11, 19)}Z) ` +
          `${i.minutes}p · việc còn ${i.remaining_minutes}/${i.estimated_minutes}p [${i.task_status}] · ${i.title}`,
      );
    }
  } finally {
    await sql.end();
  }
}

main().catch((error: unknown) => {
  console.error("LỖI:", error instanceof Error ? error.message : error);
  process.exit(1);
});
