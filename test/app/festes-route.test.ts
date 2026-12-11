import { describe, expect, it, vi } from "vitest";
import { fetchFestesExternal } from "@lib/api/festes-external";
import { GET } from "../../app/api/festes/route";

vi.mock("@lib/api/festes-external", () => ({ fetchFestesExternal: vi.fn() }));

async function forwardedParams(query: string) {
  const fetchFestes = vi.mocked(fetchFestesExternal);
  fetchFestes.mockResolvedValue([]);
  await GET(new Request(`https://www.esdeveniments.cat/api/festes${query}`));
  return fetchFestes.mock.calls[fetchFestes.mock.calls.length - 1][0];
}

describe("GET /api/festes", () => {
  it("reads municipal festes by default", async () => {
    expect(await forwardedParams("")).toEqual({ kind: "FESTA_MAJOR" });
  });

  it("keeps known kinds and drops unknown ones", async () => {
    expect(await forwardedParams("?kind=FIRA, NOPE ,BARRI_FESTA")).toEqual({
      kind: "FIRA,BARRI_FESTA",
    });
  });

  it("falls back to the default when no known kind is given", async () => {
    expect(await forwardedParams("?kind=NOPE")).toEqual({ kind: "FESTA_MAJOR" });
  });
});
