import type { MetadataRoute } from "next";

// Not ready for the public yet: no crawling. Restore `allow: "/"` and the
// sitemap line at launch.
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", disallow: "/" } };
}
