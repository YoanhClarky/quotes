/** What a visitor did that looks like scraping, enumeration or probing. */
export type AbuseReason =
  | "rate_limited" // kept asking after being told to slow down
  | "unknown_path" // asked for a page that does not exist (scanners try dozens of paths)
  | "api_not_found" // asked the API for ids that do not exist (enumeration)
  | "api_invalid" // sent the API parameters it does not accept
  | "challenge_failed"; // failed the bot challenge

/**
 * Weights are chosen so that normal use never comes close: a person who mistypes one address
 * scores 2, while a scanner trying thirty paths in a few seconds reaches the threshold.
 */
export const ABUSE_WEIGHTS: Record<AbuseReason, number> = {
  rate_limited: 8,
  unknown_path: 2,
  api_not_found: 5,
  api_invalid: 3,
  challenge_failed: 6,
};

export interface AbuseOptions {
  /** Score within `windowMs` at which a visitor is put on hold. */
  threshold: number;
  windowMs: number;
  /** How long the hold lasts. It is temporary: nobody is banned for good. */
  blockMs: number;
  maxKeys?: number;
}

export interface AbuseRecord {
  score: number;
  blocked: boolean;
  /** True only on the call that started the hold, so it is logged once. */
  justBlocked: boolean;
  retryAfterMs: number;
}

interface Entry {
  events: Array<{ time: number; weight: number }>;
  blockedUntil: number;
}

/**
 * Adds up suspicious events per visitor over a sliding window. Past the threshold the visitor is
 * put on hold for `blockMs`, then starts again from zero. In-memory and bounded, like the limiter.
 */
export class AbuseTracker {
  private readonly entries = new Map<string, Entry>();
  private readonly options: AbuseOptions;
  private readonly maxKeys: number;

  constructor(options: AbuseOptions) {
    this.options = options;
    this.maxKeys = options.maxKeys ?? 20_000;
  }

  status(key: string, now: number): { blocked: boolean; retryAfterMs: number } {
    const entry = this.entries.get(key);
    if (entry && entry.blockedUntil > now) return { blocked: true, retryAfterMs: entry.blockedUntil - now };
    return { blocked: false, retryAfterMs: 0 };
  }

  record(key: string, reason: AbuseReason, now: number): AbuseRecord {
    const held = this.status(key, now);
    if (held.blocked) return { score: this.options.threshold, blocked: true, justBlocked: false, retryAfterMs: held.retryAfterMs };

    const entry = this.entries.get(key) ?? { events: [], blockedUntil: 0 };
    const windowStart = now - this.options.windowMs;
    entry.events = entry.events.filter((event) => event.time > windowStart);
    entry.events.push({ time: now, weight: ABUSE_WEIGHTS[reason] });
    const score = entry.events.reduce((sum, event) => sum + event.weight, 0);

    let justBlocked = false;
    if (score >= this.options.threshold) {
      entry.blockedUntil = now + this.options.blockMs;
      entry.events = [];
      justBlocked = true;
    }

    this.entries.delete(key);
    this.entries.set(key, entry);
    if (this.entries.size > this.maxKeys) this.evict(now);

    return {
      score,
      blocked: justBlocked,
      justBlocked,
      retryAfterMs: justBlocked ? this.options.blockMs : 0,
    };
  }

  get size(): number {
    return this.entries.size;
  }

  private evict(now: number): void {
    const windowStart = now - this.options.windowMs;
    for (const [key, entry] of this.entries) {
      const last = entry.events[entry.events.length - 1];
      if (entry.blockedUntil <= now && (!last || last.time <= windowStart)) this.entries.delete(key);
    }
    for (const key of this.entries.keys()) {
      if (this.entries.size <= this.maxKeys) break;
      this.entries.delete(key);
    }
  }
}
