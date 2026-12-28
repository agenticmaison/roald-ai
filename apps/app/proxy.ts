import { getSessionCookie } from "@repo/auth/proxy";
import { isLocale } from "@repo/internationalization";
import { type NextRequest, NextResponse } from "next/server";
import { LOCALE_COOKIE } from "@/lib/locale-cookie";

// Paths a request without a session cookie may reach. /api/jobs/run is
// called by the Jobs workflow, which has no session: the route checks CRON_SECRET
// itself.
export const PUBLIC_PATHS = [
  "/sign-in",
  "/create-account",
  "/confirm",
  "/invite",
  "/forgot-password",
  "/reset-password",
  "/api/auth",
  "/dev/design",
  "/api/jobs/run",
  // Cal.com, which signs what it sends.
  "/api/calls",
];

const isPublic = (pathname: string) =>
  PUBLIC_PATHS.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`)
  );

/**
 * Links from the public site and from emails say which language to open in
 * (?locale=). Remembers it and drops it from the address.
 *
 * Sends a visitor with no session cookie to /sign-in. That is all it does
 * for access: a cookie being present proves nothing, so every signed-in page and route
 * handler checks the session against the database itself (requireSession).
 */
export function proxy(request: NextRequest) {
  const locale = request.nextUrl.searchParams.get("locale");
  if (isLocale(locale)) {
    const url = request.nextUrl.clone();
    url.searchParams.delete("locale");
    const response = NextResponse.redirect(url);
    response.cookies.set({ ...LOCALE_COOKIE, value: locale });
    return response;
  }
  if (isPublic(request.nextUrl.pathname) || getSessionCookie(request)) {
    return NextResponse.next();
  }
  return NextResponse.redirect(new URL("/sign-in", request.url));
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon.png|apple-icon.png|opengraph-image.png|robots.txt).*)",
  ],
};
