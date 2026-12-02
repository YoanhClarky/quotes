import type { NextRequest } from "next/server";

import { challengeFailure } from "@/lib/api/gate";
import { apiError, apiJson } from "@/lib/api/response";
import { getQuoteRepository } from "@/lib/quotes/repository";
import { toPublicQuote } from "@/lib/quotes/types";
import { clientIp } from "@/lib/security/client-ip";
import { getGuard } from "@/lib/security/guard";
import { parseListQuery } from "@/lib/security/validate";

// The answer depends on the request, and the guard must see every one of them.
export const dynamic = "force-dynamic";

/**
 * GET /api/quotes?limit=&page=&theme=
 *
 * Rate limited by the proxy before it gets here. Parameters are validated strictly, results are
 * capped (see MAX_LIMIT and MAX_PAGE) and the total is never revealed, so the API cannot be used
 * to copy a library quickly or to measure its size.
 */
export async function GET(request: NextRequest) {
  const ip = clientIp(request.headers);
  const { pathname, searchParams } = request.nextUrl;

  const stopped = await challengeFailure(request.headers, ip, pathname);
  if (stopped) return stopped;

  const query = parseListQuery(searchParams);
  if (!query.ok) {
    getGuard().report(ip, "api_invalid", pathname);
    return apiError(400, query.code, query.message);
  }

  const { items, hasMore } = await getQuoteRepository().list(query.value);
  return apiJson({
    data: items.map(toPublicQuote),
    meta: { page: query.value.page, limit: query.value.limit, hasMore },
  });
}
