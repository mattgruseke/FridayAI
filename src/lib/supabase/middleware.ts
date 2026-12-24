import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isLocalMode } from "@/lib/local";

export async function updateSession(request: NextRequest) {
  if (isLocalMode) {
    // Always signed in, so the auth pages just bounce home.
    if (request.nextUrl.pathname.match(/^\/(login|signup)$/)) {
      return NextResponse.redirect(new URL("/", request.url));
    }
    return NextResponse.next({ request });
  }

  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({
            request,
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // Refresh session if expired
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Signed-out visitors to the home page see the landing page. It's a rewrite, not a
  // redirect, so the address bar stays on "/". Session cookies refreshed above are
  // carried over to the new response.
  if (!user && request.nextUrl.pathname === "/") {
    const url = request.nextUrl.clone();
    url.pathname = "/welcome";
    const response = NextResponse.rewrite(url);
    supabaseResponse.cookies.getAll().forEach((cookie) => response.cookies.set(cookie));
    return response;
  }

  // Everything is protected except the landing and auth pages, the link-preview
  // picture (opengraph-image), which iMessage etc. fetch signed out, and the
  // home-screen app icon and manifest. API routes do their
  // own checks (requireUser) and return 401 JSON instead of a redirect.
  const isPublicRoute = request.nextUrl.pathname.match(
    /^\/(welcome|privacy|login|signup|reset-password|api|opengraph-image|apple-icon|manifest\.webmanifest)(\/|$)/
  );

  if (!user && !isPublicRoute) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("from", request.nextUrl.pathname);
    return NextResponse.redirect(url);
  }

  // Auth routes - redirect to home if already authenticated
  const isAuthRoute = request.nextUrl.pathname.match(/^\/(login|signup)$/);

  if (user && isAuthRoute) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    return NextResponse.redirect(url);
  }

  return supabaseResponse;
}
