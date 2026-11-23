import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

let cached: ReturnType<typeof createDb> | undefined;

function createDb(url: string) {
  // `prepare: false` is required for Supabase's transaction pooler.
  const sqlClient = postgres(url, { prepare: false });
  return drizzle(sqlClient, { schema });
}

/** Lazily creates the DB client so modules can be imported without DATABASE_URL (e.g. in tests). */
export function getDb() {
  if (!cached) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    cached = createDb(url);
  }
  return cached;
}

export { schema };
