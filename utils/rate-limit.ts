import { NextResponse } from "next/server";
import type {
  RateLimitEntry,
  RateLimiterOptions,
  RateLimiter,
} from "types/rate-limit";

/**
 * Lightweight in-memory rate limiter for API routes.
 *
 * Uses a sliding-window counter per IP. Safe for single-instance deployments
 * (single container). For multi-instance, move to Redis.
 *
 * Memory is bounded: entries expire after `windowMs` and are lazily pruned
 * every `PRUNE_INTERVAL_MS` (default 60s).
 *
 * Usage:
 *   const limiter = createRateLimiter({ maxRequests: 10, windowMs: 60_000 });
 *   // In route handler:
 *   const blocked = limiter.check(request);
 *   if (blocked) return blocked; // NextResponse 429
 */

const PRUNE_INTERVAL_MS = 60_000;

/**
 * Extract client IP from request headers.
 *
 * Prefer x-real-ip (set by trusted reverse proxy like Traefik/Cloudflare).
 * Fall back to the LAST entry in x-forwarded-for, which is the one
 * appended by the outermost trusted proxy (the first entry is
 * client-controlled and can be spoofed to bypass rate limiting).
 */
function getClientIp(request: Request): string {
  const realIp = request.headers.get("x-real-ip");
  if (realIp) return realIp.trim();

  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const ips = forwarded.split(",");
    return ips[ips.length - 1]?.trim() || "unknown";
  }

  return "unknown";
}

export function createRateLimiter({
  maxRequests,
  maxTotal,
  windowMs,
}: RateLimiterOptions): RateLimiter {
  const map = new Map<string, RateLimitEntry>();
  let lastPrune = Date.now();
  let windowTotal = 0;
  let totalResetAt = Date.now() + windowMs;

  function prune(now: number) {
    if (now - lastPrune < PRUNE_INTERVAL_MS) return;
    lastPrune = now;
    for (const [key, entry] of map) {
      if (now >= entry.resetAt) map.delete(key);
    }
  }

  function tooMany(resetAt: number, now: number): NextResponse {
    const retryAfterSec = Math.ceil((resetAt - now) / 1000);
    return NextResponse.json(
      { error: "Too many requests. Please try again later." },
      {
        status: 429,
        headers: { "Retry-After": String(retryAfterSec) },
      },
    );
  }

  function checkWithKey(request: Request): { blocked: NextResponse | null; key: string } {
    const now = Date.now();
    prune(now);

    const key = getClientIp(request);

    // The total cap comes first: while it is full no key is created or counted,
    // so a client retrying during a shared block keeps its own allowance.
    if (maxTotal !== undefined) {
      if (now >= totalResetAt) {
        windowTotal = 0;
        totalResetAt = now + windowMs;
      }
      if (windowTotal >= maxTotal) {
        const own = map.get(key);
        const ownResetAt =
          own && now < own.resetAt && own.count >= maxRequests ? own.resetAt : 0;
        return { blocked: tooMany(Math.max(totalResetAt, ownResetAt), now), key };
      }
    }

    const entry = map.get(key);
    if (entry && now < entry.resetAt) {
      entry.count += 1;
      if (entry.count > maxRequests) {
        return { blocked: tooMany(entry.resetAt, now), key };
      }
    } else {
      map.set(key, { count: 1, resetAt: now + windowMs });
    }

    // Only requests that passed their own key's limit count, so one abusive
    // IP cannot fill the shared window and lock everyone else out.
    if (maxTotal !== undefined) {
      windowTotal += 1;
    }

    return { blocked: null, key };
  }

  return {
    check: (request) => checkWithKey(request).blocked,
    checkWithKey,
  };
}
