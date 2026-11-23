"use server";
import { headers } from "next/headers";
import { z } from "zod";
import { createSupabaseServer } from "@/server/supabase";

export type LoginResult =
  { ok: true } | { ok: false; error: "email" | "rate" | "config" | "server" };

export async function sendMagicLinkAction(rawEmail: string): Promise<LoginResult> {
  const parsed = z.string().trim().toLowerCase().email().safeParse(rawEmail);
  if (!parsed.success) return { ok: false, error: "email" };

  // Never let an exception crash the page: report a short code instead (docs/03 §5).
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    console.error(JSON.stringify({ event: "magic_link_failed", reason: "missing_supabase_env" }));
    return { ok: false, error: "config" };
  }
  try {
    const h = await headers();
    const origin =
      h.get("origin") ?? process.env.APP_URL ?? `https://${h.get("host") ?? "localhost:3000"}`;
    const supabase = await createSupabaseServer();
    const { error } = await supabase.auth.signInWithOtp({
      email: parsed.data,
      options: { emailRedirectTo: `${origin}/auth/callback`, shouldCreateUser: true },
    });
    if (!error) return { ok: true };
    console.error(
      JSON.stringify({
        event: "magic_link_failed",
        status: error.status ?? null,
        code: error.code ?? null,
      }),
    );
    return { ok: false, error: error.status === 429 ? "rate" : "server" };
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "magic_link_failed",
        error: error instanceof Error ? `${error.name}: ${error.message}` : "unknown",
      }),
    );
    return { ok: false, error: "server" };
  }
}
