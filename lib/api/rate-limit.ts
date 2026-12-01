/**
 * A small, per-instance rate limiter for the routes that spend money.
 *
 * Three endpoints call a paid model (`/api/ai/chat`, `/api/voice/generate`,
 * `/api/speaking/turn`, plus the shoulder-angel helpers used by the browser
 * extension). Two of them are deliberately anonymous, because an anonymous
 * learner is a first-class user of this product. That is the right product
 * decision and an open bill: one script can loop the endpoint.
 *
 * This is not a security boundary — it is a spam boundary. It counts in
 * process memory, so on a serverless host each instance keeps its own window
 * and a cold start forgets. That is enough to stop a loop from one machine,
 * which is the realistic failure; a distributed attacker is a hosting-level
 * problem (WAF, per-key spend caps) and is not solvable here.
 *
 * The counters are bounded: expired keys are swept when the map grows past
 * `MAX_KEYS`, so a stream of random IPs cannot grow it without limit.
 */

export interface RateDecision {
  ok: boolean;
  /** Requests left in the current window. */
  remaining: number;
  /** Whole seconds until the window resets; 0 when allowed. */
  retryAfterSeconds: number;
}

export interface RateLimiter {
  check(key: string): RateDecision;
  /** Forgotten-instance hook for tests and for a caller that must reset. */
  reset(): void;
  size(): number;
}

const MAX_KEYS = 10_000;

export function createRateLimiter(options: {
  limit: number;
  windowMs: number;
  now?: () => number;
}): RateLimiter {
  const { limit, windowMs } = options;
  const now = options.now ?? Date.now;
  const windows = new Map<string, { count: number; resetAt: number }>();
  let nextSweepAt = 0;

  function sweep(at: number): void {
    for (const [key, window] of windows) {
      if (window.resetAt <= at) windows.delete(key);
    }
  }

  return {
    check(key) {
      const at = now();
      // A sweep costs one pass over the map. Doing it at most once per window
      // keeps the common request O(1) while still bounding memory; the size
      // guard covers a burst of distinct keys between sweeps.
      if (at >= nextSweepAt || windows.size >= MAX_KEYS) {
        sweep(at);
        nextSweepAt = at + windowMs;
      }

      const existing = windows.get(key);
      if (!existing || existing.resetAt <= at) {
        windows.set(key, { count: 1, resetAt: at + windowMs });
        return { ok: true, remaining: Math.max(0, limit - 1), retryAfterSeconds: 0 };
      }

      if (existing.count >= limit) {
        return {
          ok: false,
          remaining: 0,
          retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - at) / 1000)),
        };
      }

      existing.count += 1;
      return {
        ok: true,
        remaining: Math.max(0, limit - existing.count),
        retryAfterSeconds: 0,
      };
    },
    reset() {
      windows.clear();
    },
    size() {
      return windows.size;
    },
  };
}

/**
 * The caller's address, for anonymous routes.
 *
 * This key is the whole rate limit, so it must be a value the caller cannot
 * choose. A bare `x-forwarded-for` is not that value: it is a comma-separated
 * chain the client can start, and on many proxies the leftmost entry is
 * whatever the client sent. One machine could then walk past the limiter by
 * rotating a header instead of an IP.
 *
 * So the platform's own header wins where it exists — Vercel writes
 * `x-vercel-forwarded-for` at the edge and overwrites a client-supplied copy —
 * then `x-real-ip`, which reverse proxies set to the socket peer. Only when
 * neither is present is `x-forwarded-for` read, and then the **last** hop,
 * because the nearest proxy is the one that appended it; the earlier entries
 * are the ones a client can forge.
 *
 * Behind no proxy at all there is no address, and everyone shares the
 * `unknown` bucket — a real limitation, but a shared generous window is still
 * better than none, and it cannot lock a learner out of a local build because
 * the limit is per window, not per lifetime.
 */
export function clientAddress(request: Request): string {
  const platform = request.headers.get("x-vercel-forwarded-for")?.trim();
  if (platform) {
    const first = platform.split(",")[0]?.trim() || platform;
    if (first) return first;
  }

  const real = request.headers.get("x-real-ip")?.trim();
  if (real) return real;

  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const hops = forwarded.split(",").map((hop) => hop.trim()).filter(Boolean);
    const nearest = hops[hops.length - 1];
    if (nearest) return nearest;
  }

  return "unknown";
}

/** The honest sentence a limited learner reads; no request is lost. */
export const RATE_LIMITED_MESSAGE =
  "That's a lot of requests at once. Wait a moment, then try again — your work is saved in this browser.";
