import type { NextRequest } from "next/server";

import { challengeFailure } from "@/lib/api/gate";
import { apiError, apiJson } from "@/lib/api/response";
import { getQuoteRepository } from "@/lib/quotes/repository";
import { toPublicQuote } from "@/lib/quotes/types";
import { clientIp } from "@/lib/security/client-ip";
import { getGuard } from "@/lib/security/guard";
import { isValidQuoteId } from "@/lib/security/validate";

export const dynamic = "force-dynamic";

/**
 * GET /api/quotes/<id>
 *
 * Ids are opaque and random, so they cannot be guessed by counting. A malformed id and an unknown
 * id get the very same answer, and each one adds to the visitor's abuse score: someone trying
 * ids one after another is held after a dozen attempts.
 */
export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const ip = clientIp(request.headers);
  const { pathname } = request.nextUrl;

  const stopped = await challengeFailure(request.headers, ip, pathname);
  if (stopped) return stopped;

  const { id } = await context.params;
  const quote = isValidQuoteId(id) ? await getQuoteRepository().findById(id) : null;
  if (quote === null) {
    getGuard().report(ip, "api_not_found", pathname);
    return apiError(404, "not_found", "No quote has this id.");
  }

  return apiJson({ data: toPublicQuote(quote) });
}
