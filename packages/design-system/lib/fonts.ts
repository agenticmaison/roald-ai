import { cn } from "@repo/design-system/lib/utils";
import { Anton, Chiron_Hei_HK, Geist, Geist_Mono } from "next/font/google";

// All four faces are downloaded at build time and self-hosted by next/font.
// globals.css maps the variables to `font-display`, `font-sans` and `font-mono`.

// Display: the wordmark, page titles, the one oversized figure, empty states.
const anton = Anton({
  weight: "400",
  subsets: ["latin"],
  display: "swap",
  variable: "--font-anton",
});

// Text: everything else, weights 400 to 650.
const geist = Geist({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-geist",
});

// Small capital labels.
const geistMono = Geist_Mono({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-geist-mono",
});

// Traditional Chinese. Comes after Geist in every stack, so Han characters
// fall through to it. Not preloaded: Google serves it in unicode-range slices
// and the browser only fetches the slices a page uses.
const chironHeiHK = Chiron_Hei_HK({
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  variable: "--font-chiron-hei-hk",
});

export const fonts = cn(
  anton.variable,
  geist.variable,
  geistMono.variable,
  chironHeiHK.variable,
  "touch-manipulation font-sans antialiased"
);
