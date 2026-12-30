import withBundleAnalyzer from "@next/bundle-analyzer";
import type { NextConfig } from "next";

export const config: NextConfig = {
  images: {
    formats: ["image/avif", "image/webp"],
  },
  poweredByHeader: false,
};

/**
 * Signed-in responses must never be cached (engineering conventions).
 * Applies `Cache-Control: private, no-store` to everything except static assets.
 */
export const noStoreHeaders: NextConfig["headers"] = async () => [
  {
    source:
      "/((?!_next/static|_next/image|favicon.ico|icon.png|icon.svg|apple-icon.png).*)",
    headers: [{ key: "Cache-Control", value: "private, no-store" }],
  },
];

export const withAnalyzer = (sourceConfig: NextConfig): NextConfig =>
  withBundleAnalyzer()(sourceConfig);
