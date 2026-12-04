import { NO_STORE_CACHE_CONTROL } from "@utils/constants";

export function serviceUnavailableResponse({
  retryAfterSeconds,
  contentType,
  body = "",
}: {
  retryAfterSeconds: number;
  contentType: string;
  body?: string;
}): Response {
  return new Response(body, {
    status: 503,
    headers: {
      "Content-Type": contentType,
      "Cache-Control": NO_STORE_CACHE_CONTROL,
      "Retry-After": String(retryAfterSeconds),
    },
  });
}

export function feedResponse(
  kind: "fresh" | "stale",
  body: string,
  { contentType, cacheControl }: { contentType: string; cacheControl: string },
): Response {
  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Cache-Control": kind === "stale" ? NO_STORE_CACHE_CONTROL : cacheControl,
    },
  });
}
