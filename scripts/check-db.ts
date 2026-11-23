/**
 * Read-only DB check: lists public tables and applied Drizzle migrations.
 * Usage: npx tsx scripts/check-db.ts   (never prints the connection string)
 */
import { config } from "dotenv";
import postgres from "postgres";

config({ path: [".env.local", ".env"], quiet: true });

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const sql = postgres(url, { prepare: false, connect_timeout: 15 });
  try {
    const tables = await sql<{ table_name: string }[]>`
      select table_name from information_schema.tables
      where table_schema = 'public' order by 1`;
    console.log(
      `Bảng trong schema public (${tables.length}):`,
      tables.map((t) => t.table_name).join(", ") || "không có",
    );

    const noRls = await sql<{ relname: string }[]>`
      select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity order by 1`;
    console.log(
      noRls.length === 0
        ? "RLS: bật trên mọi bảng"
        : `RLS: CHƯA bật trên ${noRls.map((r) => r.relname).join(", ")}`,
    );

    const [hasDrizzle] = await sql<{ exists: boolean }[]>`
      select exists (select 1 from information_schema.tables
        where table_schema = 'drizzle' and table_name = '__drizzle_migrations') as exists`;
    if (hasDrizzle?.exists) {
      const [row] = await sql<
        { n: number }[]
      >`select count(*)::int as n from drizzle.__drizzle_migrations`;
      console.log(`Migration đã áp: ${row?.n ?? 0}`);
    } else {
      console.log("Chưa có bảng drizzle.__drizzle_migrations (chưa áp migration nào)");
    }
  } finally {
    await sql.end();
  }
}

main().catch((error: unknown) => {
  const e = error as { code?: string; message?: string };
  console.error("LỖI:", e.code ?? "", e.message ?? error);
  process.exit(1);
});
