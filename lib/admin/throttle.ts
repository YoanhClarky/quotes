import { SlidingWindowLimiter } from "../security/rate-limit.ts";

/**
 * How often one visitor may try to sign in: 8 attempts in 15 minutes, whatever the result. It sits
 * in front of the account lock (lib/admin/store.ts), which counts per account: this one stops a
 * single address from trying many accounts, the lock stops many addresses from trying one.
 *
 * Like the rest of the abuse layer it lives in this process (see ecosystem.config.js: one
 * instance), and a visitor whose address is unknown is not limited here rather than put in a
 * bucket shared with everybody; the account lock still applies to them.
 */
export const LOGIN_LIMIT = { attempts: 8, windowMs: 15 * 60_000 };

const KEY = Symbol.for("quotes.admin.loginLimiter");

function limiter(): SlidingWindowLimiter {
  const store = globalThis as typeof globalThis & { [KEY]?: SlidingWindowLimiter };
  store[KEY] ??= new SlidingWindowLimiter(LOGIN_LIMIT.attempts, LOGIN_LIMIT.windowMs);
  return store[KEY];
}

export function allowLoginAttempt(ip: string | null, now: number = Date.now()): { allowed: true } | { allowed: false; retryAfterSeconds: number } {
  if (ip === null) return { allowed: true };
  const result = limiter().hit(ip, now);
  return result.allowed ? { allowed: true } : { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil(result.retryAfterMs / 1000)) };
}
