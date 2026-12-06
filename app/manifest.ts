import type { MetadataRoute } from "next";

import { SITE } from "@/lib/site";

/**
 * What a browser needs to install the site on a home screen and open it like an app: its own window, the
 * site's name and icons. It opens `/`, which sends the visitor to the language they chose last (or their
 * browser's), so a person who switches language is not stuck in the one they had when they installed it.
 * The icons are drawn from the site's mark (public/icons, see README, "Phones and the app").
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: SITE.name,
    short_name: SITE.name,
    description: "Quotes from around the world, to keep and share as images.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    categories: ["books", "lifestyle", "education"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
