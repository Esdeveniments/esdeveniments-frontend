import { describe, expect, it, vi } from "vitest";
import { fetchWithHmac } from "@lib/api/fetch-wrapper";
import { searchEvents } from "@lib/mcp/events";

vi.mock("@lib/api/fetch-wrapper", () => ({ fetchWithHmac: vi.fn() }));

const { cacheKeys } = vi.hoisted(() => ({ cacheKeys: [] as (string | number)[] }));
vi.mock("@lib/api/cache", () => ({
  createKeyedCache: () => ({
    cache: (key: string | number, fetcher: (key: string | number) => Promise<unknown>) => {
      cacheKeys.push(key);
      return fetcher(key);
    },
    get: () => undefined,
    clear: () => {},
    delete: () => {},
  }),
}));

describe("searchEvents cache key", () => {
  it("keeps the search text out of the key", async () => {
    vi.mocked(fetchWithHmac).mockResolvedValue(
      Response.json({
        content: [],
        currentPage: 0,
        pageSize: 100,
        totalElements: 0,
        totalPages: 1,
        last: true,
      }),
    );

    await searchEvents({
      page: 0,
      size: 8,
      term: "cerca-secreta",
      from: "2026-12-11",
      to: "2026-12-12",
    });

    expect(cacheKeys).toHaveLength(1);
    expect(cacheKeys[0]).toMatch(/^[0-9a-f]{64}$/);
    expect(String(cacheKeys[0])).not.toContain("cerca-secreta");
  });
});
