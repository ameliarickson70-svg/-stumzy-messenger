
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) => {
            request.cookies.set(name, value);
          });

          supabaseResponse = NextResponse.next({ request });

          cookiesToSet.forEach(({ name, value, options }) => {
            supabaseResponse.cookies.set(name, value, options);
          });

          Object.entries(headers).forEach(([key, value]) => {
            supabaseResponse.headers.set(key, value);
          });
        },
      },
    }
  );

  const { data, error } = await supabase.auth.getClaims();

  const isAuthenticated = !error && Boolean(data?.claims);
  const userId = data?.claims?.sub;
  const pathname = request.nextUrl.pathname;

  const isPublicRoute =
    pathname === "/login" ||
    pathname === "/signup" ||
    pathname.startsWith("/auth/") ||
    pathname.startsWith("/_next/") ||
    pathname === "/favicon.ico";

  function redirectTo(path: string) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = path;
    redirectUrl.search = "";

    const response = NextResponse.redirect(redirectUrl);

    supabaseResponse.cookies.getAll().forEach((cookie) => {
      response.cookies.set(cookie);
    });

    return response;
  }

  // Require authentication.
  if (!isAuthenticated && !isPublicRoute) {
    return redirectTo("/login");
  }

  if (isAuthenticated && typeof userId === "string") {
    // Check suspended accounts first.
    const { data: profile } = await supabase
      .from("profiles")
      .select("is_suspended")
      .eq("id", userId)
      .maybeSingle();

    const isSuspended = profile?.is_suspended === true;

    const allowedSuspendedRoutes =
      pathname === "/suspended" ||
      pathname === "/appeal" ||
      pathname.startsWith("/_next/") ||
      pathname === "/favicon.ico" ||
      pathname.startsWith("/auth/");

    if (isSuspended && !allowedSuspendedRoutes) {
      return redirectTo("/suspended");
    }

    // Require six-digit PIN verification when two-step verification is enabled.
    const allowedTwoStepRoutes =
      pathname === "/verify-two-step" ||
      pathname.startsWith("/_next/") ||
      pathname === "/favicon.ico" ||
      pathname.startsWith("/auth/");

    if (!allowedTwoStepRoutes) {
      const { data: verified, error: verificationError } =
        await supabase.rpc("is_two_step_verified");

      if (verificationError || verified !== true) {
        return redirectTo("/verify-two-step");
      }
    }
  }

  return supabaseResponse;
}
