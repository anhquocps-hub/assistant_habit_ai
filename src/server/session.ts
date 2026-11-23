/**
 * Data access entry point for the web (Next.js "Data Access Layer" pattern): verifies the
 * Supabase session on the server and maps it to our app user. Server-only.
 */
import "server-only";
import { redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { ensureAppUser, type AppUser } from "@/db/accounts";
import { createSupabaseServer } from "./supabase";

export async function getCurrentUser(): Promise<AppUser | null> {
  const supabase = await createSupabaseServer();
  const { data } = await supabase.auth.getClaims();
  const sub = data?.claims?.sub;
  const email = data?.claims?.email;
  if (!sub || typeof email !== "string") return null;
  return ensureAppUser(getDb(), sub, email);
}

export async function requireUser(): Promise<AppUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}
