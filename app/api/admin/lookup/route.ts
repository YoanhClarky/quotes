import type { NextRequest } from "next/server";

import { apiError, apiJson } from "@/lib/api/response";
import { adminEnabled, currentAdmin } from "@/lib/admin/auth";
import { lookup } from "@/lib/admin/catalogue";
import { getPool } from "@/lib/db/pool";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Suggestions for the author and theme pickers: a few matches for what was typed so far. */
export async function GET(request: NextRequest) {
  if (!adminEnabled()) return apiError(404, "not_found", "No such endpoint.");
  if ((await currentAdmin()) === null) return apiError(401, "unauthenticated", "Sign in first.");

  const kind = request.nextUrl.searchParams.get("kind");
  if (kind !== "authors" && kind !== "themes") return apiError(400, "invalid_kind", "kind must be authors or themes.");
  const q = (request.nextUrl.searchParams.get("q") ?? "").slice(0, 100);
  return apiJson({ data: await lookup(getPool(), kind, q) });
}
