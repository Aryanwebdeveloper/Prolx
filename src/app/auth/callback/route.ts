import { createClient } from "../../../../supabase/server";
import { NextResponse } from "next/server";

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code");
  const redirectTo = requestUrl.searchParams.get("redirect_to") === "/dashboard/reset-password"
    ? "/dashboard/reset-password" : "/dashboard";

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(redirectTo, requestUrl.origin));
  }

  return NextResponse.redirect(new URL("/sign-in?error=The+authentication+link+is+invalid+or+expired", requestUrl.origin));
} 
