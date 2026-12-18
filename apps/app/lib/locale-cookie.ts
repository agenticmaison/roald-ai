/** The app's language, read by i18n/request.ts. Kept for a year. */
export const LOCALE_COOKIE = {
  name: "NEXT_LOCALE",
  path: "/",
  maxAge: 60 * 60 * 24 * 365,
  sameSite: "lax",
} as const;
