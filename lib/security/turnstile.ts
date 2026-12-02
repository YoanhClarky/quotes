export const TURNSTILE_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/** Cloudflare's own limit for a token is 2048 characters. A longer one is refused without a network call. */
const MAX_TOKEN_LENGTH = 2048;

export type TurnstileResult =
  | { ok: true }
  | { ok: false; reason: "missing_token" | "invalid_token" | "unavailable" };

export interface TurnstileOptions {
  token: string | null | undefined;
  secret: string;
  /** The visitor's address, passed to Cloudflare as a hint when it is known. */
  ip?: string | null;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

/**
 * Checks a Cloudflare Turnstile token on the server. Used by the API when TURNSTILE_SECRET_KEY is
 * set. The secret never leaves the server. If Cloudflare cannot be reached the answer is
 * "unavailable", not "invalid": the caller should say 503, not blame the visitor.
 */
export async function verifyTurnstile({
  token,
  secret,
  ip,
  fetchImpl = fetch,
  timeoutMs = 3_000,
}: TurnstileOptions): Promise<TurnstileResult> {
  if (typeof token !== "string" || token.trim() === "") return { ok: false, reason: "missing_token" };
  if (token.length > MAX_TOKEN_LENGTH) return { ok: false, reason: "invalid_token" };

  const body = new URLSearchParams({ secret, response: token });
  if (ip) body.set("remoteip", ip);

  try {
    const response = await fetchImpl(TURNSTILE_VERIFY_URL, {
      method: "POST",
      body,
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) return { ok: false, reason: "unavailable" };
    const result = (await response.json()) as { success?: unknown };
    return result.success === true ? { ok: true } : { ok: false, reason: "invalid_token" };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}

/** The secret, when Turnstile is switched on. */
export function turnstileSecret(env: Record<string, string | undefined> = process.env): string | null {
  const secret = env.TURNSTILE_SECRET_KEY?.trim();
  return secret ? secret : null;
}
