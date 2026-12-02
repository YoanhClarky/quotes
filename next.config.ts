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
  },

  async headers() {
    return [{ source: "/:path*", headers: staticSecurityHeaders() }];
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
