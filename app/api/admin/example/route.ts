import type { NextRequest } from "next/server";

import { apiError } from "@/lib/api/response";
import { adminEnabled, currentAdmin } from "@/lib/admin/auth";
import { exampleFile } from "@/lib/admin/examples";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** A sample CSV to download from the import page. */
export async function GET(request: NextRequest) {
  if (!adminEnabled()) return apiError(404, "not_found", "No such endpoint.");
  if ((await currentAdmin()) === null) return apiError(401, "unauthenticated", "Sign in first.");

  const file = exampleFile(request.nextUrl.searchParams.get("kind") ?? "");
  if (file === null) return apiError(400, "invalid_kind", "kind must be quotes, authors or themes.");
  return new Response(file.content, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${file.name}"`,
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
