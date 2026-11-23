/**
 * Change a user's morning or evening message time (handy for a live test; the web profile step
 * does the same). Was scripts/set-morning-time.ts.
 *   npx tsx scripts/set-message-time.ts <email> <morning|evening> <HH:mm>
 */
import { config } from "dotenv";
import { eq } from "drizzle-orm";
import { getDb } from "../src/db/client";
import { profiles, users } from "../src/db/schema";
import { parseHHmm } from "../src/lib/time";

config({ path: [".env.local", ".env"], quiet: true });

async function main() {
  const [email, which, time] = process.argv.slice(2);
  if (!email || (which !== "morning" && which !== "evening") || !time)
    throw new Error("Usage: npx tsx scripts/set-message-time.ts <email> <morning|evening> <HH:mm>");
  const minute = parseHHmm(time);

  const db = getDb();
  const [user] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (!user) throw new Error("no user with this email");
  await db
    .update(profiles)
    .set(which === "morning" ? { morningMessageMinute: minute } : { eveningMessageMinute: minute })
    .where(eq(profiles.userId, user.id));
  console.log(`Đã đặt giờ tin ${which === "morning" ? "sáng" : "tối"} thành ${time}.`);
  process.exit(0);
}

main().catch((error: unknown) => {
  console.error("LỖI:", error instanceof Error ? error.message : error);
  process.exit(1);
});
