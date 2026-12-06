import { SlidingWindowLimiter } from "../security/rate-limit.ts";

/**
 * How often one address may try the doors that anybody can knock on. Per address, in this process
 * (see ecosystem.config.js: one instance), like the rest of the abuse layer. An address that is
 * unknown is not limited here rather than put in a bucket shared with everybody; the per-account
 * limits (codes, locks) still apply to it.
 */
const RULES = {
  register: { attempts: 5, windowMs: 60 * 60_000 },
  login: { attempts: 10, windowMs: 15 * 60_000 },
  forgot: { attempts: 5, windowMs: 60 * 60_000 },
  verify: { attempts: 20, windowMs: 60 * 60_000 },
  resend: { attempts: 5, windowMs: 60 * 60_000 },
  /** Per signed-in person, not per address: saving, moving, deleting. */
  write: { attempts: 240, windowMs: 60 * 60_000 },
  publish: { attempts: 20, windowMs: 60 * 60_000 },
  /** Per address: the count of downloads the creator reports, so nobody can fill the statistics from one machine. */
  track: { attempts: 120, windowMs: 60 * 60_000 },
} as const;

export type LimitedAction = keyof typeof RULES;

const KEY = Symbol.for("quotes.account.limiters");

function limiter(action: LimitedAction): SlidingWindowLimiter {
  const store = globalThis as typeof globalThis & { [KEY]?: Partial<Record<LimitedAction, SlidingWindowLimiter>> };
  const all = (store[KEY] ??= {});
  return (all[action] ??= new SlidingWindowLimiter(RULES[action].attempts, RULES[action].windowMs));
}

export type Allowance = { allowed: true } | { allowed: false; retryAfterSeconds: number };

/** Counts one attempt by `who` (an address, or a person's id) and says whether it may go ahead. */
export function allow(action: LimitedAction, who: string | null, now: number = Date.now()): Allowance {
  if (who === null) return { allowed: true };
  const result = limiter(action).hit(who, now);
  return result.allowed ? { allowed: true } : { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil(result.retryAfterMs / 1000)) };
}

/** The same schedule as the database's lock on a known account, for an e-mail that has none. */
export function lockSecondsFor(failures: number): number {
  return failures < 5 ? 0 : Math.min(1800, 60 * 2 ** (failures - 5));
}

/**
 * Failed sign-ins for an address that has no account, locked on the same schedule as a real one, so
 * that "this address is locked" cannot be used to find out which addresses exist.
 */
export class FailureTracker {
  private readonly entries = new Map<string, { failures: number; lockedUntil: number }>();
  private readonly maxKeys: number;

  constructor(maxKeys = 20_000) {
    this.maxKeys = maxKeys;
  }

  lockRemainingSeconds(key: string, now: number): number {
    const entry = this.entries.get(key);
    return entry ? Math.max(0, Math.ceil((entry.lockedUntil - now) / 1000)) : 0;
  }

  recordFailure(key: string, now: number): void {
    const failures = (this.entries.get(key)?.failures ?? 0) + 1;
    this.entries.delete(key);
    this.entries.set(key, { failures, lockedUntil: now + lockSecondsFor(failures) * 1000 });
    if (this.entries.size > this.maxKeys) {
      const oldest = this.entries.keys().next().value;
      if (oldest !== undefined) this.entries.delete(oldest);
    }
  }
}

const TRACKER = Symbol.for("quotes.account.failureTracker");

export function unknownAddressFailures(): FailureTracker {
  const store = globalThis as typeof globalThis & { [TRACKER]?: FailureTracker };
  return (store[TRACKER] ??= new FailureTracker());
}
