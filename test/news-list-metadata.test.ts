import { beforeEach, describe, expect, it, vi } from "vitest";
import { readNewsPage } from "@lib/api/news-page";
import { buildNewsListMetadata } from "@components/noticies/newsListMetadata";

vi.mock("@lib/api/news-page", () => ({ readNewsPage: vi.fn() }));
vi.mock("next-intl/server", () => ({
  getTranslations: async () => (key: string) => key,
}));
vi.mock("@components/partials/seo-meta", () => ({
  buildPageMeta: (meta: unknown) => meta,
}));

const page = (totalPages: number) => ({
  content: [],
  currentPage: 0,
  pageSize: 10,
  totalElements: 0,
  totalPages,
  last: true,
});

async function robotsFor(pageNumber: number) {
  const meta = (await buildNewsListMetadata({
    title: "Notícies",
    description: "d",
    page: pageNumber,
    locale: "ca",
  })) as { robotsOverride?: string };
  return meta.robotsOverride;
}

describe("buildNewsListMetadata robots", () => {
  beforeEach(() => vi.resetAllMocks());

  it("noindexes a fresh page past the last one", async () => {
    vi.mocked(readNewsPage).mockResolvedValue({ kind: "fresh", data: page(3) });
    expect(await robotsFor(4)).toBe("noindex, follow");
  });

  it.each([
    ["a fresh page inside the range", 2, { kind: "fresh", data: page(3) }],
    ["a genuinely empty list", 4, { kind: "fresh", data: page(0) }],
    ["a stale copy", 4, { kind: "stale", data: page(3) }],
    ["an unavailable read", 4, { kind: "unavailable" }],
  ] as const)("keeps the default robots for %s", async (_name, pageNumber, result) => {
    vi.mocked(readNewsPage).mockResolvedValue(result);
    expect(await robotsFor(pageNumber)).toBeUndefined();
  });

  it("does not read the list for page 1", async () => {
    expect(await robotsFor(1)).toBeUndefined();
    expect(readNewsPage).not.toHaveBeenCalled();
  });
});
