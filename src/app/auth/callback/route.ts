/** Magic link lands here: exchange the one-time code for a session cookie, then go to /setup. */
import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServer } from "@/server/supabase";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const target = request.nextUrl.clone();
  target.search = "";

  if (code) {
    const supabase = await createSupabaseServer();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      target.pathname = "/setup";
      return NextResponse.redirect(target);
    }
  }
  target.pathname = "/login";
  target.searchParams.set("error", "link");
  return NextResponse.redirect(target);
}
