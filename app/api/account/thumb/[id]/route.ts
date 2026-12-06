import type { NextRequest } from "next/server";

import { apiError } from "@/lib/api/response";
import { currentUser } from "@/lib/account/auth";
import { getThumbnail } from "@/lib/account/creations";
import { getPool } from "@/lib/db/pool";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * The gallery thumbnail of one of the signed-in visitor's own creations. Somebody else's creation, a
 * creation without a thumbnail and one that does not exist all answer the same 404.
 */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (user === null) return apiError(401, "unauthenticated", "Sign in first.");
  const { id } = await params;
  const image = await getThumbnail(getPool(), user.id, id);
  if (image === null) return apiError(404, "not_found", "No such image.");
  return new Response(new Uint8Array(image), {
    headers: {
      "Content-Type": "image/jpeg",
      "Content-Length": String(image.length),
      // The address carries the time of the last change (?v=), so a browser may keep it: but only this browser.
      "Cache-Control": "private, max-age=86400",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex, nofollow",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Content-Disposition": 'inline; filename="thumbnail.jpg"',
    },
  });
}
