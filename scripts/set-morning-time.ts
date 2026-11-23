/**
 * Change a user's morning message time (until the web settings page exists).
 *   npx tsx scripts/set-morning-time.ts <email> <HH:mm>
 */
import { config } from "dotenv";
import { eq } from "drizzle-orm";
import { getDb } from "../src/db/client";
import { profiles, users } from "../src/db/schema";
import { parseHHmm } from "../src/lib/time";

config({ path: [".env.local", ".env"], quiet: true });

async function main() {
  const [email, time] = process.argv.slice(2);
  if (!email || !time)
    throw new Error("Usage: npx tsx scripts/set-morning-time.ts <email> <HH:mm>");
  const minute = parseHHmm(time);

  const db = getDb();
  const [user] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (!user) throw new Error(`no user with email ${email}`);
  await db
    .update(profiles)
    .set({ morningMessageMinute: minute })
    .where(eq(profiles.userId, user.id));
  console.log(`Đã đặt giờ tin sáng thành ${time}.`);
  process.exit(0);
}

main().catch((error: unknown) => {
  console.error("LỖI:", error instanceof Error ? error.message : error);
  process.exit(1);
});
