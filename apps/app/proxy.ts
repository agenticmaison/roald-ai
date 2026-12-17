import { getSessionCookie } from "@repo/auth/proxy";
import { type NextRequest, NextResponse } from "next/server";

// Paths a request without a session cookie may reach. /api/jobs/run is
// called by Vercel Cron, which has no session: the route checks CRON_SECRET
// itself.
export const PUBLIC_PATHS = [
  "/sign-in",
  "/sign-up",
  "/verify-email",
  "/forgot-password",
  "/reset-password",
  "/api/auth",
  "/dev/design",
  "/api/jobs/run",
];

const isPublic = (pathname: string) =>
  PUBLIC_PATHS.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`)
  );

/**
 * Sends a visitor with no session cookie to /sign-in. That is all it does: a
 * cookie being present proves nothing, so every signed-in page and route
 * handler checks the session against the database itself (requireSession).
 */
export function proxy(request: NextRequest) {
  if (isPublic(request.nextUrl.pathname) || getSessionCookie(request)) {
    return NextResponse.next();
  }
  return NextResponse.redirect(new URL("/sign-in", request.url));
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon.png|apple-icon.png|opengraph-image.png).*)",
  ],
};
