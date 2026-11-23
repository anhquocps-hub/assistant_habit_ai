"use server";
import { headers } from "next/headers";
import { z } from "zod";
import { createSupabaseServer } from "@/server/supabase";

export type LoginResult = { ok: true } | { ok: false; error: "email" | "rate" | "server" };

export async function sendMagicLinkAction(rawEmail: string): Promise<LoginResult> {
  const parsed = z.string().trim().toLowerCase().email().safeParse(rawEmail);
  if (!parsed.success) return { ok: false, error: "email" };

  const h = await headers();
  const origin =
    h.get("origin") ?? process.env.APP_URL ?? `https://${h.get("host") ?? "localhost:3000"}`;

  const supabase = await createSupabaseServer();
  const { error } = await supabase.auth.signInWithOtp({
    email: parsed.data,
    options: { emailRedirectTo: `${origin}/auth/callback`, shouldCreateUser: true },
  });
  if (!error) return { ok: true };
  console.error(JSON.stringify({ event: "magic_link_failed", status: error.status ?? null }));
  return { ok: false, error: error.status === 429 ? "rate" : "server" };
}
