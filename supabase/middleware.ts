import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";

function hasSupabaseAuthCookie(request: NextRequest): boolean {
  return request.cookies.getAll().some(({ name }) => name.startsWith("sb-"));
}

export const updateSession = async (request: NextRequest) => {
  const isProtectedDashboard = request.nextUrl.pathname.startsWith("/dashboard");

  // Fast-path anonymous public visitors: zero Supabase Auth roundtrips when no session cookie exists.
  if (!hasSupabaseAuthCookie(request)) {
    if (isProtectedDashboard) {
      return NextResponse.redirect(new URL("/sign-in", request.url));
    }
    return NextResponse.next({
      request: {
        headers: request.headers,
      },
    });
  }

  try {
    let response = NextResponse.next({
      request: {
        headers: request.headers,
      },
    });

    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() {
            return request.cookies.getAll().map(({ name, value }) => ({
              name,
              value,
            }));
          },
          setAll(cookiesToSet) {
            for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
            response = NextResponse.next({ request });
            for (const { name, value, options } of cookiesToSet) {
              response.cookies.set(name, value, options);
            }
          },
        },
      }
    );

    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (isProtectedDashboard && (!user || error)) {
      const redirect = NextResponse.redirect(new URL("/sign-in", request.url));
      for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
      return redirect;
    }

    return response;
  } catch {
    if (isProtectedDashboard) {
      return NextResponse.redirect(new URL("/sign-in", request.url));
    }
    return NextResponse.next({
      request: {
        headers: request.headers,
      },
    });
  }
};
