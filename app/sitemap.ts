import type { MetadataRoute } from "next";

import { LOCALES } from "@/lib/i18n/config";
import { alternateUrls } from "@/lib/seo";
import { absoluteUrl, localePath } from "@/lib/site";

/**
 * One entry per language home page, each listing all the others as alternates (hreflang). No
 * `lastModified`: a date that changes on every build tells crawlers nothing, and they learn to
 * ignore it. `/` is not listed, it only redirects. There are no quote pages yet, and the demo
 * quotes are not published content, so nothing else belongs here.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const languages = alternateUrls();
  return LOCALES.map((locale) => ({
    url: absoluteUrl(localePath(locale)),
    alternates: { languages },
  }));
}
