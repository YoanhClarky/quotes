/**
 * Headers for every API answer: never cached (the rate limit must see each request), never
 * indexed, never sniffed. There is no CORS header on purpose: only this site's own pages may call
 * the API from a browser.
 */
const API_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow",
  "X-Content-Type-Options": "nosniff",
} as const;

export function apiJson(body: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...API_HEADERS, ...extraHeaders } });
}

/** Errors are machine-first: a stable `code` to branch on, an English `message` for the developer. */
export function apiError(
  status: number,
  code: string,
  message: string,
  extraHeaders: Record<string, string> = {},
): Response {
  return apiJson({ error: { code, message } }, status, extraHeaders);
}
