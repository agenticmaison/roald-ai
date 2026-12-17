import { locales } from "@repo/internationalization";
import type { MetadataRoute } from "next";
import { env } from "@/env";

const protocol = env.VERCEL_PROJECT_PRODUCTION_URL?.startsWith("localhost")
  ? "http"
  : "https";
const url = new URL(`${protocol}://${env.VERCEL_PROJECT_PRODUCTION_URL}`);

const sitemap = (): MetadataRoute.Sitemap =>
  locales.map((locale) => ({
    url: new URL(locale === "en" ? "/" : `/${locale}`, url).href,
    lastModified: new Date(),
  }));

export default sitemap;
