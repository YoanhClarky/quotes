import { AbuseTracker, type AbuseReason } from "./abuse.ts";
import { AbuseLogger } from "./log.ts";
import { SlidingWindowLimiter } from "./rate-limit.ts";

export type Bucket = "api" | "page";

export interface GuardConfig {
  /** Requests per window, per visitor, for each kind of route. */
  limits: Record<Bucket, { limit: number; windowMs: number }>;
  abuse: { threshold: number; windowMs: number; blockMs: number };
}

/**
 * Limits chosen to be invisible to people and to well-behaved crawlers:
 * - pages: a person loads a page and a few files, so 120 a minute is far above any real use,
 *   and search engine crawlers fetch a handful of pages;
 * - the API: 30 a minute is plenty for a client that shows quotes, and low enough that copying
 *   a library through it takes hours, not minutes.
 */
export const DEFAULT_GUARD_CONFIG: GuardConfig = {
  limits: {
    page: { limit: 120, windowMs: 60_000 },
    api: { limit: 30, windowMs: 60_000 },
  },
  abuse: { threshold: 60, windowMs: 10 * 60_000, blockMs: 15 * 60_000 },
};

export type GuardDecision =
  | { action: "allow" }
  | { action: "reject"; reason: "blocked" | "rate_limited"; retryAfterSeconds: number; bucket: Bucket };

export function bucketFor(pathname: string): Bucket {
  return pathname === "/api" || pathname.startsWith("/api/") ? "api" : "page";
}

/**
 * The first line of defence against scraping and abuse: per-visitor rate limits, and a short
 * hold for visitors whose behaviour looks like scanning or enumeration.
 *
 * A request whose visitor is unknown (`ip` null) is let through, because the alternative is one
 * shared counter for everybody, which would turn a missing header into an outage.
 */
export class Guard {
  private readonly limiters: Record<Bucket, SlidingWindowLimiter>;
  private readonly tracker: AbuseTracker;
  private readonly logger: AbuseLogger;
  private readonly now: () => number;

  constructor(
    config: GuardConfig = DEFAULT_GUARD_CONFIG,
    logger: AbuseLogger = new AbuseLogger(process.env.ABUSE_LOG_SECRET || undefined),
    now: () => number = Date.now,
  ) {
    this.logger = logger;
    this.now = now;
    this.limiters = {
      page: new SlidingWindowLimiter(config.limits.page.limit, config.limits.page.windowMs),
      api: new SlidingWindowLimiter(config.limits.api.limit, config.limits.api.windowMs),
    };
    this.tracker = new AbuseTracker(config.abuse);
  }

  check(ip: string | null, pathname: string): GuardDecision {
    if (ip === null) return { action: "allow" };
    const now = this.now();
    const bucket = bucketFor(pathname);

    const held = this.tracker.status(ip, now);
    if (held.blocked) return { action: "reject", reason: "blocked", retryAfterSeconds: seconds(held.retryAfterMs), bucket };

    const result = this.limiters[bucket].hit(ip, now);
    if (result.allowed) return { action: "allow" };

    this.note(ip, "rate_limited", pathname, { bucket });
    return { action: "reject", reason: "rate_limited", retryAfterSeconds: seconds(result.retryAfterMs), bucket };
  }

  /** Counts something suspicious a visitor did. Called by the proxy and by the API routes. */
  report(ip: string | null, reason: AbuseReason, pathname: string): void {
    if (ip === null) return;
    this.note(ip, reason, pathname, {});
  }

  private note(ip: string, reason: AbuseReason, pathname: string, detail: Record<string, string | number | boolean>): void {
    const record = this.tracker.record(ip, reason, this.now());
    this.logger.log({ event: reason, ip, path: pathname, score: record.score, ...detail });
    if (record.justBlocked) {
      this.logger.log({ event: "hold_started", ip, path: pathname, seconds: seconds(record.retryAfterMs) });
    }
  }
}

function seconds(ms: number): number {
  return Math.max(1, Math.ceil(ms / 1000));
}

const GLOBAL_KEY = Symbol.for("quotes.guard");

/**
 * One guard per process. The proxy and the route handlers are compiled into separate bundles, so
 * a module-level variable would give each of them its own counters. A symbol on `globalThis` is
 * shared by every bundle running in this process.
 */
export function getGuard(): Guard {
  const store = globalThis as typeof globalThis & { [GLOBAL_KEY]?: Guard };
  store[GLOBAL_KEY] ??= new Guard();
  return store[GLOBAL_KEY];
}
