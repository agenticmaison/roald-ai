import { cn } from "@repo/design-system/lib/utils";
import { Mona_Sans, Noto_Sans_HK } from "next/font/google";

// Both are downloaded at build time and self-hosted by next/font. globals.css
// maps the variables to `font-sans`, the only family.
const monaSans = Mona_Sans({
  subsets: ["latin", "latin-ext"],
  display: "swap",
  variable: "--font-mona-sans",
});

// Traditional Chinese. Comes after Mona Sans, so Han characters fall through
// to it. Not preloaded: Google serves it in unicode-range slices and the
// browser only fetches the slices a page uses.
const notoSansHK = Noto_Sans_HK({
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  variable: "--font-noto-sans-hk",
});

export const fonts = cn(
  monaSans.variable,
  notoSansHK.variable,
  "touch-manipulation font-sans antialiased"
);
