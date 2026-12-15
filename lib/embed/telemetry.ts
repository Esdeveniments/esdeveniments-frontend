import "server-only";
import { getAppRedisClient } from "@lib/cache/redis-client";
import type {
  EmbedDailyUsage,
  EmbedHostUsage,
  EmbedPingPayload,
  EmbedPlaceUsage,
  EmbedStatsResponse,
} from "types/embed";

const KEY_PREFIX = "embed:v1";
export const EMBED_TELEMETRY_TTL_SECONDS = 90 * 24 * 60 * 60;
const MAX_DAILY_HOSTS = 5_000;
const MAX_DAILY_PLACES = 1_500;
const MAX_DAILY_HOST_PLACES = 10_000;
const MAX_RETURNED_HOSTS = 200;
const MAX_RETURNED_PLACES = 50;
const MAX_PLACES_PER_HOST = 20;
const OVERFLOW_BUCKET = "_other";

const RECORD_IMPRESSION_LUA = `
local totalKey = KEYS[1]
local hostsKey = KEYS[2]
local placesKey = KEYS[3]
local pairsKey = KEYS[4]

local host = ARGV[1]
local place = ARGV[2]
local pair = ARGV[3]
local ttl = tonumber(ARGV[4])
local maxHosts = tonumber(ARGV[5])
local maxPlaces = tonumber(ARGV[6])
local maxPairs = tonumber(ARGV[7])
local overflow = ARGV[8]

local total = redis.call('INCR', totalKey)
if total == 1 or redis.call('TTL', totalKey) < 0 then
  redis.call('EXPIRE', totalKey, ttl)
end

local hostField = host
if redis.call('HEXISTS', hostsKey, host) == 0 and redis.call('HLEN', hostsKey) >= maxHosts then
  hostField = overflow
end
redis.call('HINCRBY', hostsKey, hostField, 1)
if redis.call('TTL', hostsKey) < 0 then
  redis.call('EXPIRE', hostsKey, ttl)
end

local placeField = place
if redis.call('HEXISTS', placesKey, place) == 0 and redis.call('HLEN', placesKey) >= maxPlaces then
  placeField = overflow
end
redis.call('HINCRBY', placesKey, placeField, 1)
if redis.call('TTL', placesKey) < 0 then
  redis.call('EXPIRE', placesKey, ttl)
end

if hostField ~= overflow and placeField ~= overflow then
  if redis.call('HEXISTS', pairsKey, pair) == 1 or redis.call('HLEN', pairsKey) < maxPairs then
    redis.call('HINCRBY', pairsKey, pair, 1)
    if redis.call('TTL', pairsKey) < 0 then
      redis.call('EXPIRE', pairsKey, ttl)
    end
  end
end

return total
`;

export function formatUtcDateKey(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export function buildDateWindowKeys(
  windowDays: number,
  now: Date = new Date()
): string[] {
  const clamped = Math.max(1, Math.min(90, Math.trunc(windowDays)));
  const endUtcMs = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate()
  );
  const dates: string[] = [];
  for (let offset = clamped - 1; offset >= 0; offset -= 1) {
    dates.push(formatUtcDateKey(new Date(endUtcMs - offset * 86_400_000)));
  }
  return dates;
}

export async function recordEmbedImpression(
  payload: EmbedPingPayload,
  now: Date = new Date()
): Promise<boolean> {
  try {
    const client = await getAppRedisClient();
    if (!client) return false;

    const dateKey = formatUtcDateKey(now);
    const pairKey = `${payload.host}|${payload.place}`;
    await client.eval(RECORD_IMPRESSION_LUA, {
      keys: [
        `${KEY_PREFIX}:total:${dateKey}`,
        `${KEY_PREFIX}:hosts:${dateKey}`,
        `${KEY_PREFIX}:places:${dateKey}`,
        `${KEY_PREFIX}:host_places:${dateKey}`,
      ],
      arguments: [
        payload.host,
        payload.place,
        pairKey,
        String(EMBED_TELEMETRY_TTL_SECONDS),
        String(MAX_DAILY_HOSTS),
        String(MAX_DAILY_PLACES),
        String(MAX_DAILY_HOST_PLACES),
        OVERFLOW_BUCKET,
      ],
    });
    return true;
  } catch (error) {
    console.warn("[embed-telemetry] record failed:", error);
    return false;
  }
}

function toCount(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : 0;
}

function toStringRecord(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }
  return value as Record<string, string>;
}

export async function getEmbedTelemetryStats(
  windowDays = 30,
  now: Date = new Date()
): Promise<EmbedStatsResponse> {
  const dates = buildDateWindowKeys(windowDays, now);
  const empty: EmbedStatsResponse = {
    windowDays: dates.length,
    totalImpressions: 0,
    uniqueHosts: 0,
    hosts: [],
    topPlaces: [],
    daily: dates.map((date) => ({ date, impressions: 0, uniqueHosts: 0 })),
    redisAvailable: false,
  };

  try {
    const client = await getAppRedisClient();
    if (!client) return empty;

    const multi = client.multi();
    for (const date of dates) {
      multi.get(`${KEY_PREFIX}:total:${date}`);
      multi.hGetAll(`${KEY_PREFIX}:hosts:${date}`);
      multi.hGetAll(`${KEY_PREFIX}:places:${date}`);
      multi.hGetAll(`${KEY_PREFIX}:host_places:${date}`);
    }

    const replies = await multi.exec();
    if (!Array.isArray(replies)) return empty;

    let totalImpressions = 0;
    const hostTotals = new Map<
      string,
      { impressions: number; lastSeen: string; places: Set<string> }
    >();
    const placeTotals = new Map<string, number>();
    const daily: EmbedDailyUsage[] = [];

    for (let i = 0; i < dates.length; i += 1) {
      const date = dates[i];
      const base = i * 4;
      const dayTotal = toCount(replies[base]);
      const dayHosts = toStringRecord(replies[base + 1]);
      const dayPlaces = toStringRecord(replies[base + 2]);
      const dayPairs = toStringRecord(replies[base + 3]);

      totalImpressions += dayTotal;
      let dayUniqueHosts = 0;

      for (const [host, rawCount] of Object.entries(dayHosts)) {
        if (host === OVERFLOW_BUCKET) continue;
        const count = toCount(rawCount);
        if (count === 0) continue;
        dayUniqueHosts += 1;
        const existing = hostTotals.get(host);
        if (existing) {
          existing.impressions += count;
          existing.lastSeen = date;
        } else {
          hostTotals.set(host, {
            impressions: count,
            lastSeen: date,
            places: new Set<string>(),
          });
        }
      }

      for (const [place, rawCount] of Object.entries(dayPlaces)) {
        if (place === OVERFLOW_BUCKET) continue;
        const count = toCount(rawCount);
        if (count === 0) continue;
        placeTotals.set(place, (placeTotals.get(place) ?? 0) + count);
      }

      for (const pair of Object.keys(dayPairs)) {
        const sepIdx = pair.indexOf("|");
        if (sepIdx <= 0) continue;
        const host = pair.slice(0, sepIdx);
        const place = pair.slice(sepIdx + 1);
        const entry = hostTotals.get(host);
        if (entry && place && entry.places.size < MAX_PLACES_PER_HOST) {
          entry.places.add(place);
        }
      }

      daily.push({
        date,
        impressions: dayTotal,
        uniqueHosts: dayUniqueHosts,
      });
    }

    const hosts: EmbedHostUsage[] = Array.from(hostTotals.entries())
      .map(([host, info]) => ({
        host,
        impressions: info.impressions,
        places: Array.from(info.places).sort(),
        lastSeen: info.lastSeen,
      }))
      .sort((a, b) => b.impressions - a.impressions || a.host.localeCompare(b.host))
      .slice(0, MAX_RETURNED_HOSTS);

    const topPlaces: EmbedPlaceUsage[] = Array.from(placeTotals.entries())
      .map(([place, impressions]) => ({ place, impressions }))
      .sort((a, b) => b.impressions - a.impressions || a.place.localeCompare(b.place))
      .slice(0, MAX_RETURNED_PLACES);

    return {
      windowDays: dates.length,
      totalImpressions,
      uniqueHosts: hostTotals.size,
      hosts,
      topPlaces,
      daily,
      redisAvailable: true,
    };
  } catch (error) {
    console.warn("[embed-telemetry] read failed:", error);
    return empty;
  }
}
