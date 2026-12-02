import type { MetadataRoute } from "next";

import { LOCALES } from "@/lib/i18n/config";
import { alternateUrls } from "@/lib/seo";
import { PAGE_PATHS, absoluteUrl, localePath } from "@/lib/site";

/**
 * One entry per page and language, each listing all the languages of that page as alternates
 * (hreflang). No `lastModified`: a date that changes on every build tells crawlers nothing, and
 * they learn to ignore it. `/` is not listed, it only redirects. There are no quote pages yet, and
 * the demo quotes are not published content, so nothing else belongs here.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  return PAGE_PATHS.flatMap((page) => {
    const languages = alternateUrls(page);
    return LOCALES.map((locale) => ({ url: absoluteUrl(localePath(locale, page)), alternates: { languages } }));
  });
}
