import type { NextRequest } from "next/server";

import { accountsProblem } from "@/lib/account/auth";
import { getPublicImage } from "@/lib/account/creations";
import { getPool } from "@/lib/db/pool";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * The image of a public creation: what Facebook and other sites fetch to show a shared link, and
 * what the public page shows. Anyone with the address may fetch it; nobody can guess one.
 *
 * It is a PNG the visitor's browser drew without any photo of theirs, and it was rebuilt from its
 * pixels before it was stored (lib/account/image-safety.ts). It is served as an image and nothing
 * else: a fixed type that never comes from the file, nosniff so a browser does not guess another,
 * a policy that forbids anything to run or load if it is opened by itself, and a download name
 * that cannot be taken for a page.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const notFound = () => new Response("Not found\n", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
  if ((await accountsProblem()) !== null) return notFound();
  const { slug } = await params;
  const found = await getPublicImage(getPool(), slug);
  if (found === null) return notFound();

  // The address the public page uses carries the time of the last refresh (?v=): for that address the
  // image can never change, so it may be kept for a year. Without it, only briefly: it may be refreshed.
  const versioned = request.nextUrl.searchParams.get("v") === String(found.publishedAt.getTime());
  return new Response(new Uint8Array(found.image), {
    headers: {
      "Content-Type": "image/png",
      "Content-Length": String(found.image.length),
      "Cache-Control": versioned ? "public, max-age=31536000, immutable" : "public, max-age=300",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex, nofollow",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Content-Disposition": 'inline; filename="quote.png"',
    },
  });
}
