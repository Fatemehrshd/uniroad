/**
 * The chat rate limiter: a sliding window per client, kept in this process's memory.
 *
 * Pure apart from the clock, which is passed in, so the tenth and eleventh message in a window can be
 * tested without waiting a minute.
 *
 * The phase-3 decision (Q4) is **in memory**, and its cost is recorded rather than glossed: on a
 * platform that runs several instances, each one counts separately, so the real ceiling is looser than
 * the ten messages per minute the contract promises. A table would give an exact limit and would cost
 * a database write on every message, which is the wrong trade for a feature whose purpose is to
 * protect a free tier. Phase 5 can revisit it with the deployment in front of it.
 */

export type RateLimitDecision = {
  allowed: boolean;
  /** How many more messages fit in the current window. */
  remaining: number;
  /** Seconds until the next message is accepted. Zero when `allowed`. */
  retryAfterSeconds: number;
};

export type RateLimiter = {
  check(key: string, now?: number): RateLimitDecision;
};

export function createRateLimiter({
  windowSeconds,
  maxRequests,
  maxKeys = 10_000,
}: {
  windowSeconds: number;
  maxRequests: number;
  /**
   * A ceiling on how many clients are remembered at once, so the limiter cannot itself become the
   * memory leak.
   */
  maxKeys?: number;
}): RateLimiter {
  const windowMs = windowSeconds * 1000;
  const hits = new Map<string, number[]>();

  /**
   * How many keys are looked at when the map is full. Bounded on purpose.
   *
   * The first version of this swept **every** key on **every** request, which is O(clients) work per
   * request — and with it, an easy way to make the endpoint more expensive the more clients there are:
   * a flood from many addresses makes each request sweep the whole map. Only the requested key is
   * pruned on the normal path, and the map is examined — in a bounded slice — only when it is at its
   * ceiling and a new client arrives.
   */
  const EVICTION_SAMPLE = 64;

  return {
    check(key: string, now = Date.now()): RateLimitDecision {
      const times = (hits.get(key) ?? []).filter((at) => now - at < windowMs);
      const oldest = times[0];

      if (times.length >= maxRequests && oldest !== undefined) {
        hits.set(key, times);
        return {
          allowed: false,
          remaining: 0,
          retryAfterSeconds: Math.max(1, Math.ceil((oldest + windowMs - now) / 1000)),
        };
      }

      if (!hits.has(key) && hits.size >= maxKeys) {
        let examined = 0;
        for (const [existing, existingTimes] of hits) {
          if (examined >= EVICTION_SAMPLE) break;
          examined += 1;
          if (existingTimes.every((at) => now - at >= windowMs)) hits.delete(existing);
        }
        // Everything sampled was still live, so the oldest-seen client makes way. Map preserves
        // insertion order, which is enough for a ceiling that exists only to bound memory.
        if (hits.size >= maxKeys) {
          const oldestKey = hits.keys().next().value;
          if (oldestKey !== undefined) hits.delete(oldestKey);
        }
      }

      hits.set(key, [...times, now]);
      return { allowed: true, remaining: maxRequests - times.length - 1, retryAfterSeconds: 0 };
    },
  };
}

/**
 * The client's address, as best it can be known behind a proxy.
 *
 * Single-value proxy headers (`cf-connecting-ip`, `x-vercel-forwarded-for`, `x-real-ip`) are read
 * before `x-forwarded-for` so a client cannot spoof the left-hand entry when a reverse proxy sets
 * the real peer IP; an absent header becomes one shared bucket rather than an exemption.
 */
export function clientKey(request: Request): string {
  for (const header of ["cf-connecting-ip", "x-vercel-forwarded-for", "x-real-ip"]) {
    const value = request.headers.get(header)?.split(",")[0]?.trim();
    if (value) return value;
  }
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return "unknown";
}
