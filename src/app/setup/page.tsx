import { Suspense } from "react";
import { getDb } from "@/db/client";
import { loadSetup } from "@/db/setup-repo";
import { toDateKey } from "@/lib/time";
import { requireUser } from "@/server/session";
import { SetupApp } from "./setup-app";

// Server Actions on this page include "Tạo lộ trình bằng AI": usually 20–60 s, but a slow gateway
// plus one retry took ~230 s in the eval (giaidoan3.md log), so allow Vercel's maximum.
export const maxDuration = 300;

export default function SetupPage() {
  // Reading the session is request-time data: with Cache Components it must sit in Suspense.
  return (
    <Suspense fallback={<p className="hint page">Đang tải…</p>}>
      <SetupLoader />
    </Suspense>
  );
}

async function SetupLoader() {
  const user = await requireUser();
  const data = await loadSetup(getDb(), user.id);
  return (
    <SetupApp
      initial={data}
      today={toDateKey(new Date(), data.timeZone)}
      botUsername={process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME ?? ""}
    />
  );
}
