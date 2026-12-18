import { isLocale, type Locale } from "@repo/internationalization";

export interface SignUpClick {
  /** The first click from this browser (its localStorage says so). */
  readonly first: boolean;
  readonly locale: Locale;
}

/** Reads the beacon's JSON body. Null when it isn't one of ours. */
export const parseSignUpClick = (body: string): SignUpClick | null => {
  try {
    const value = JSON.parse(body) as { first?: unknown; locale?: unknown };
    return isLocale(value?.locale) && typeof value.first === "boolean"
      ? { first: value.first, locale: value.locale }
      : null;
  } catch {
    return null;
  }
};
