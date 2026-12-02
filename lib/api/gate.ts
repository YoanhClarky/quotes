import { getGuard } from "../security/guard.ts";
import { turnstileSecret, verifyTurnstile } from "../security/turnstile.ts";
import { apiError } from "./response.ts";

/**
 * The bot challenge for API routes. Off unless TURNSTILE_SECRET_KEY is set. When it is on, a
 * request needs a valid Cloudflare Turnstile token in the `x-turnstile-token` header.
 *
 * Returns the response to send when the request must stop, or null to carry on.
 */
export async function challengeFailure(
  headers: { get(name: string): string | null },
  ip: string | null,
  pathname: string,
): Promise<Response | null> {
  const secret = turnstileSecret();
  if (secret === null) return null;

  const result = await verifyTurnstile({ token: headers.get("x-turnstile-token"), secret, ip });
  if (result.ok) return null;

  if (result.reason === "unavailable") {
    return apiError(503, "challenge_unavailable", "The bot check could not be completed. Try again shortly.", {
      "Retry-After": "10",
    });
  }
  getGuard().report(ip, "challenge_failed", pathname);
  return apiError(403, "challenge_failed", "A valid x-turnstile-token header is required.");
}
