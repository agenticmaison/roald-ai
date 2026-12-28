import { config, withAnalyzer } from "@repo/next-config";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { env } from "@/env";

const withNextIntl = createNextIntlPlugin("./i18n/request.ts");

let nextConfig: NextConfig = withNextIntl({
  ...config,
  // The addresses from before, and the waitlist page.
  redirects: async () => [
    { destination: "/en", permanent: true, source: "/en-hk/:path*" },
    { destination: "/zh", permanent: true, source: "/zh-hk/:path*" },
  ],
});

if (env.ANALYZE === "true") {
  nextConfig = withAnalyzer(nextConfig);
}

export default nextConfig;
