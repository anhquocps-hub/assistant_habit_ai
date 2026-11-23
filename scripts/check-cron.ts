/**
 * Read-only check of the Supabase pg_cron job that calls /api/cron/tick.
 *   npx tsx scripts/check-cron.ts
 */
import { config } from "dotenv";
import postgres from "postgres";

config({ path: [".env.local", ".env"], quiet: true });

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const sql = postgres(url, { prepare: false, connect_timeout: 15 });
  try {
    const jobs = await sql`select jobid, jobname, schedule, active from cron.job order by jobid`;
    console.log("Lịch chạy:");
    for (const j of jobs)
      console.log(`  #${j.jobid} ${j.jobname} "${j.schedule}" ${j.active ? "đang bật" : "TẮT"}`);

    const runs = await sql`
      select status, return_message, start_time from cron.job_run_details
      order by start_time desc limit 5`;
    console.log("\n5 lần chạy gần nhất (pg_cron):");
    for (const r of runs) {
      console.log(
        `  ${new Date(r.start_time).toISOString()} ${r.status} ${String(r.return_message ?? "").slice(0, 80)}`,
      );
    }

    const responses = await sql`
      select status_code, left(content::text, 120) as content, error_msg, created
      from net._http_response order by created desc limit 5`;
    console.log("\n5 phản hồi gần nhất từ Vercel (pg_net):");
    for (const r of responses) {
      console.log(
        `  ${new Date(r.created).toISOString()} HTTP ${r.status_code ?? "-"} ${r.content ?? r.error_msg ?? ""}`,
      );
    }
  } finally {
    await sql.end();
  }
}

main().catch((error: unknown) => {
  const e = error as { message?: string };
  console.error("LỖI:", e.message ?? error);
  process.exit(1);
});
