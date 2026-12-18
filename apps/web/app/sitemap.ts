import { sitePaths } from "@repo/internationalization";
import type { MetadataRoute } from "next";
import { env } from "@/env";

const protocol = env.VERCEL_PROJECT_PRODUCTION_URL?.startsWith("localhost")
  ? "http"
  : "https";
const url = new URL(`${protocol}://${env.VERCEL_PROJECT_PRODUCTION_URL}`);

const sitemap = (): MetadataRoute.Sitemap =>
  Object.values(sitePaths).map((path) => ({
    url: new URL(path, url).href,
    lastModified: new Date(),
  }));

export default sitemap;
