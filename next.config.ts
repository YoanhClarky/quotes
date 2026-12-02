import type { NextConfig } from "next";

import { staticSecurityHeaders } from "./lib/security/headers.ts";

const nextConfig: NextConfig = {
  // The "X-Powered-By: Next.js" header tells scanners what to try first.
  poweredByHeader: false,
  reactStrictMode: true,

  // Not used here, on purpose: `cacheComponents` and partial prerendering give pages a static
  // shell, and a per-request CSP nonce needs every page rendered on request (proxy.ts).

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
