import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { getDataMode } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

const ALLOWED_TYPES: EmailOtpType[] = ["recovery", "invite", "magiclink"];

/**
 * One-time link handler (password setup / reset). Exchanges the token_hash for
 * a session, then sends the user to set a password. Tokens are single use and
 * expire (Supabase default: 1 hour).
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const fail = new URL("/login?error=link_invalid", request.url);

  if (getDataMode() !== "live" || !tokenHash || !type || !ALLOWED_TYPES.includes(type)) {
    return NextResponse.redirect(fail);
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
  if (error) {
    console.error("[auth] confirm link rejected", error.message);
    return NextResponse.redirect(fail);
  }
  return NextResponse.redirect(new URL("/set-password", request.url));
}
