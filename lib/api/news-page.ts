import "server-only";
import { gzipSync, gunzipSync } from "node:zlib";
import { cache } from "react";
import { headers } from "next/headers";
import { NEWS_PAGE_SIZE } from "@utils/constants";
import type { NewsListResult } from "types/api/news";
import { parsePagedNews } from "@lib/validation/news";
import { readNewsList } from "./news";

export const NEWS_PAGE_SNAPSHOT_HEADER = "x-news-page-snapshot";
const MAX_SNAPSHOT_BYTES = 64 * 1024;
const MAX_HEADER_BYTES = 4096;

const pageParams = (page: number, place?: string) => ({
  page: page - 1,
  size: NEWS_PAGE_SIZE,
  place,
});

export async function prepareNewsPage(page: number, place?: string) {
  const result = await readNewsList(pageParams(page, place), {
    skipConnection: true,
  });
  if (result.kind === "unavailable") {
    return { status: 503, snapshot: "unavailable", cacheable: false };
  }

  // Next starts streaming before the page reads. Pass the selected data
  // through so cache admission never depends on a second lookup.
  const payload = JSON.stringify(result.data);
  if (Buffer.byteLength(payload) > MAX_SNAPSHOT_BYTES) {
    return { status: 200, cacheable: false };
  }
  const snapshot = `${result.kind}:${gzipSync(payload).toString("base64url")}`;
  const fits = snapshot.length <= MAX_HEADER_BYTES;
  return {
    status: 200,
    snapshot: fits ? snapshot : undefined,
    cacheable: result.kind === "fresh" && fits,
  };
}

export const readNewsPage = cache(
  async (page: number, place?: string): Promise<NewsListResult> => {
    const snapshot = (await headers()).get(NEWS_PAGE_SNAPSHOT_HEADER);
    if (!snapshot) return readNewsList(pageParams(page, place));
    if (snapshot === "unavailable") return { kind: "unavailable" };

    const [kind, payload] = snapshot.split(":", 2);
    if ((kind === "fresh" || kind === "stale") && payload) {
      const json: unknown = JSON.parse(
        gunzipSync(Buffer.from(payload, "base64url"), {
          maxOutputLength: MAX_SNAPSHOT_BYTES,
        }).toString(),
      );
      const data = parsePagedNews(json);
      if (data) return { kind, data };
    }
    throw new Error("Invalid News page snapshot");
  },
);
