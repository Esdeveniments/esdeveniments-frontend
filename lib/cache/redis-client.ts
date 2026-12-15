import "server-only";
import { createClient } from "redis";

/**
 * App-level Redis cache, deliberately separate from the Next.js incremental
 * cache handler (cache-handler.mjs). That handler namespaces every key by
 * buildId, so its entries are dropped on each deploy — correct for prerender
 * shells, wrong for data we want to outlive deploys (e.g. Google Places
 * results). This client uses stable, unprefixed keys.
 *
 * Fails open: any connection or command error resolves to null / no-op so the
 * caller falls back to the origin. It never throws into the request path.
 */

/** Back off this long after a failure so a Redis outage can't trigger a connect attempt on every request. */
const FAILURE_COOLDOWN_MS = 30_000;
const CONNECT_WAIT_MS = 2_500;

function waitBounded<T>(
  promise: Promise<T | null>,
  timeoutMs: number
): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), timeoutMs);
    timer.unref?.();
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}

const globalForRedis = globalThis as unknown as {
  __appRedis?: Promise<ReturnType<typeof createClient> | null>;
  __appRedisFailedAt?: number;
};

/** Mirrors cache-handler.mjs so both layers resolve Redis the same way. */
function getRedisUrl(): string | null {
  if (process.env.REDIS_URL?.trim()) return process.env.REDIS_URL;

  const host = process.env.REDIS_HOST;
  if (!host) return null;

  const port = process.env.REDIS_PORT || "6379";
  const password = process.env.REDIS_PASSWORD;
  const username = process.env.REDIS_USERNAME;
  const auth = password
    ? `${username ? encodeURIComponent(username) : ""}:${encodeURIComponent(
        password
      )}@`
    : username
      ? `${encodeURIComponent(username)}@`
      : "";

  return `redis://${auth}${host}:${port}`;
}

async function getClient(): Promise<ReturnType<typeof createClient> | null> {
  // Fail open during the cooldown after any failure — checked before reusing a
  // cached client, so a client that errored *after* connecting is skipped too
  // (otherwise the cached promise would always short-circuit this check).
  if (
    globalForRedis.__appRedisFailedAt &&
    Date.now() - globalForRedis.__appRedisFailedAt < FAILURE_COOLDOWN_MS
  ) {
    return null;
  }

  if (globalForRedis.__appRedis) {
    return waitBounded(globalForRedis.__appRedis, CONNECT_WAIT_MS);
  }

  const url = getRedisUrl();
  if (!url) return null;

  const isTls = url.startsWith("rediss://");

  globalForRedis.__appRedis = (async () => {
    let client: ReturnType<typeof createClient> | null = null;
    try {
      client = createClient({
        url,
        pingInterval: 10_000,
        // Fail fast instead of queueing commands while disconnected, so a Redis
        // outage falls through to the origin immediately rather than hanging.
        disableOfflineQueue: true,
        socket: isTls
          ? { tls: true, rejectUnauthorized: false, connectTimeout: 2_000 }
          : { connectTimeout: 2_000 },
      });
      // node-redis needs a persistent error listener or it throws on errors.
      // It reconnects on its own, so we don't disconnect/recreate here — doing
      // that risked a late error from an old client wiping a newer one's
      // promise. We just stamp the failure (the cooldown check above uses it to
      // fail open) and log it so errors aren't silently swallowed.
      client.on("error", (err) => {
        globalForRedis.__appRedisFailedAt = Date.now();
        console.warn("[redis-cache] client error:", err?.message ?? err);
      });
      await client.connect();
      return client;
    } catch (error) {
      // Disconnect the failed client so it doesn't keep retrying in the
      // background — without this, each cooldown cycle during a prolonged
      // outage would orphan a new client. Log so a silent connect failure
      // (= running uncached, more paid Places calls) is noticeable.
      client?.disconnect().catch(() => {});
      console.warn("[redis-cache] connect failed:", error);
      globalForRedis.__appRedis = undefined;
      globalForRedis.__appRedisFailedAt = Date.now();
      return null;
    }
  })();

  return waitBounded(globalForRedis.__appRedis, CONNECT_WAIT_MS);
}

export async function getAppRedisClient(): Promise<
  ReturnType<typeof createClient> | null
> {
  return getClient();
}

export async function cacheGetJson<T>(key: string): Promise<T | null> {
  try {
    const client = await getClient();
    if (!client) return null;
    const raw = await client.get(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export async function cacheSetJson(
  key: string,
  value: unknown,
  ttlSeconds: number
): Promise<void> {
  try {
    const client = await getClient();
    if (!client) return;
    // SETEX (dedicated helper) avoids the deprecated { EX } option and is
    // stable across redis v5/v6.
    await client.setEx(key, ttlSeconds, JSON.stringify(value));
  } catch (error) {
    // best-effort: a failed cache write must never fail the request, but log
    // it so write failures aren't silently swallowed.
    console.warn("[redis-cache] set failed:", error);
  }
}

const ATOMIC_INCR_WITH_TTL_LUA =
  "local c = redis.call('INCR', KEYS[1]); local t = redis.call('TTL', KEYS[1]); if c == 1 or t < 0 then redis.call('EXPIRE', KEYS[1], tonumber(ARGV[1])); t = tonumber(ARGV[1]) end; return {c, t}";

/**
 * Atomic integer counter increment with TTL on first creation (or if key lacks
 * expiry), executed in a single Lua script so a crash can never orphan a key
 * without expiry. Returns `null` when Redis is unavailable so callers can fall back.
 */
export async function cacheIncrWithTtl(
  key: string,
  ttlSeconds: number,
): Promise<{ count: number; ttlSeconds: number } | null> {
  try {
    const client = await getClient();
    if (!client) return null;
    const raw = (await client.eval(ATOMIC_INCR_WITH_TTL_LUA, {
      keys: [key],
      arguments: [String(Math.max(1, Math.trunc(ttlSeconds)))],
    })) as unknown;
    if (!Array.isArray(raw) || raw.length < 2) return null;
    const count = Number(raw[0]);
    const ttl = Number(raw[1]);
    if (!Number.isFinite(count)) return null;
    return { count, ttlSeconds: Math.max(1, Number.isFinite(ttl) ? ttl : ttlSeconds) };
  } catch (error) {
    console.warn("[redis-cache] incr failed:", error);
    return null;
  }
}

const ATOMIC_DECR_CLEANUP_LUA =
  "local v = redis.call('DECR', KEYS[1]); if v <= 0 then redis.call('DEL', KEYS[1]); return 0 end; return v";

/** Atomic decrement + conditional delete (single Lua script) for counter rollback/refund. */
export async function cacheDecrClampZero(key: string): Promise<boolean> {
  try {
    const client = await getClient();
    if (!client) return false;
    await client.eval(ATOMIC_DECR_CLEANUP_LUA, { keys: [key], arguments: [] });
    return true;
  } catch (error) {
    console.warn("[redis-cache] decr failed:", error);
    return false;
  }
}

/** Read-only lookup of an integer counter + remaining TTL in seconds. */
export async function cacheGetCounter(
  key: string,
): Promise<{ count: number; ttlSeconds: number } | null> {
  try {
    const client = await getClient();
    if (!client) return null;
    const [raw, ttl] = await Promise.all([client.get(key), client.ttl(key)]);
    if (raw === null) return { count: 0, ttlSeconds: 0 };
    const count = Number(raw);
    return {
      count: Number.isFinite(count) ? count : 0,
      ttlSeconds: Math.max(1, ttl > 0 ? ttl : 60),
    };
  } catch {
    return null;
  }
}
