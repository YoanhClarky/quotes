import type { MetadataRoute } from "next";

import { SITE } from "@/lib/site";

/**
 * Crawlers are welcome on the pages. `/api/` is kept out of search results, which is about
 * indexing only: robots.txt does not stop anybody from fetching a URL. The real protection against
 * scraping is in proxy.ts and lib/security (rate limits, abuse holds, optional Turnstile).
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: "/api/" },
    sitemap: `${SITE.url}/sitemap.xml`,
  };
}
