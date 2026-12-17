import { routing } from "@repo/internationalization/routing";
import createMiddleware from "next-intl/middleware";

// The proxy only picks the locale. It never decides access (engineering conventions).
export default createMiddleware(routing);

export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|txt|xml|webmanifest)).*)",
  ],
};
