export interface LimitResult {
  allowed: boolean;
  /** Requests still allowed in the current window (0 once refused). */
  remaining: number;
  /** When refused: how long until the oldest counted request leaves the window. */
  retryAfterMs: number;
}

/**
 * A sliding-window limiter: at most `limit` requests in any `windowMs`, counted per key.
 *
 * It keeps the timestamps of the requests it let through, so the answer is exact (no burst of
 * twice the limit across a window boundary, as a fixed window allows). The memory is bounded:
 * `maxKeys` keys, `limit` timestamps each. The state is in this process only, so it resets on
 * restart and is not shared between processes (see ecosystem.config.js).
 */
export class SlidingWindowLimiter {
  private readonly hits = new Map<string, number[]>();
  readonly limit: number;
  readonly windowMs: number;
  private readonly maxKeys: number;

  // Plain fields rather than constructor parameter properties: Node's type stripping, which runs
  // the tests, only supports syntax that is erasable.
  constructor(limit: number, windowMs: number, maxKeys = 20_000) {
    this.limit = limit;
    this.windowMs = windowMs;
    this.maxKeys = maxKeys;
  }

  hit(key: string, now: number): LimitResult {
    const windowStart = now - this.windowMs;
    const previous = this.hits.get(key);
    const recent = previous ? previous.filter((time) => time > windowStart) : [];

    if (recent.length >= this.limit) {
      this.hits.set(key, recent);
      return { allowed: false, remaining: 0, retryAfterMs: Math.max(1, recent[0] + this.windowMs - now) };
    }

    recent.push(now);
    // Re-insert so the Map's order stays "least recently used first".
    this.hits.delete(key);
    this.hits.set(key, recent);
    if (this.hits.size > this.maxKeys) this.evict(windowStart);
    return { allowed: true, remaining: this.limit - recent.length, retryAfterMs: 0 };
  }

  get size(): number {
    return this.hits.size;
  }

  /** Drops keys with nothing left in the window, then the least recently used ones if still too many. */
  private evict(windowStart: number): void {
    for (const [key, times] of this.hits) {
      if (times[times.length - 1] <= windowStart) this.hits.delete(key);
    }
    for (const key of this.hits.keys()) {
      if (this.hits.size <= this.maxKeys) break;
      this.hits.delete(key);
    }
  }
}
