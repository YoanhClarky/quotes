import type { NextConfig } from "next";

import { staticSecurityHeaders } from "./lib/security/headers.ts";

const nextConfig: NextConfig = {
  // The "X-Powered-By: Next.js" header tells scanners what to try first.
  poweredByHeader: false,
  reactStrictMode: true,

  // Not used here, on purpose: `cacheComponents` and partial prerendering give pages a static
  // shell, and a per-request CSP nonce needs every page rendered on request (proxy.ts).

  experimental: {
    // Turbopack's build cache (.next/cache) once served a stylesheet without the Tailwind classes
    // that a build had just added, which would have shipped a page missing part of its styling. The
    // site is small and builds in seconds, so every build starts clean instead.
    turbopackFileSystemCacheForBuild: false,

    // The proxy keeps a copy of every request body, up to this size, and silently cuts what is
    // beyond it (default 10 MB). The import route (app/api/admin/import) refuses files over 10 MiB,
    // so this stays above that: a file is either read whole or refused, never read in part.
    proxyClientMaxBodySize: "12mb",

    // A Server Action refuses a body over 1 MB by default. Making a public link sends a PNG of up to
    // 1.5 MB (lib/account/creations.ts), so the limit is 3 MB: that, and the form around it.
    serverActions: { bodySizeLimit: "3mb" },
  },

  async headers() {
    return [
      { source: "/:path*", headers: staticSecurityHeaders() },
      // A browser looks for a new service worker at every visit and at least once a day, whatever this says;
      // "no-cache" makes it ask the server each time instead of trusting a copy.
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }] },
      { source: "/icons/:file", headers: [{ key: "Cache-Control", value: "public, max-age=86400" }] },
    ];
  },

  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
