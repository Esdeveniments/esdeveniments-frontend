import { describe, expect, it } from "vitest";
import { GET } from "../app/content.md/route";

const get = (path: string | null, host = "www.esdeveniments.cat") =>
  GET(
    new Request("https://www.esdeveniments.cat/content.md", {
      headers: {
        host,
        ...(path !== null && { "x-markdown-path": path }),
      },
    }),
  );

describe("/content.md", () => {
  it("serves the twin of a known page", async () => {
    const response = await get("/developers/mcp");

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe(
      "text/markdown; charset=utf-8",
    );
    expect(response.headers.get("Link")).toBe(
      '<https://www.esdeveniments.cat/developers/mcp>; rel="canonical"',
    );
    expect(await response.text()).toMatch(/^# Esdeveniments\.cat MCP server/);
  });

  it("serves the /embed markdown twin with canonical Link header", async () => {
    const response = await get("/en/embed");

    expect(response.status).toBe(200);
    expect(response.headers.get("Link")).toBe(
      '<https://www.esdeveniments.cat/embed>; rel="canonical"',
    );
    const body = await response.text();
    expect(body).toContain("# Free Cultural Agenda Widget for Websites");
    expect(body).toContain("/embed.js");
    expect(body).toContain("`data-place`");
    expect(body).toContain("`data-lang`");
  });

  it.each(["/ca/developers", "/es/developers", "/en/developers"])(
    "points the canonical of %s at the unprefixed page",
    async (path) => {
      const response = await get(path);

      expect(response.status).toBe(200);
      expect(response.headers.get("Link")).toBe(
        '<https://www.esdeveniments.cat/developers>; rel="canonical"',
      );
    },
  );

  it.each([null, "/barcelona", "constructor", "__proto__"])(
    "answers 404 for the page %j",
    async (path) => {
      const response = await get(path);

      expect(response.status).toBe(404);
      expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    },
  );

  it("noindexes the twin on a non-production host", async () => {
    const staging = await get("/developers", "staging.esdeveniments.cat");
    const production = await get("/developers");

    expect(staging.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
    expect(production.headers.get("X-Robots-Tag")).toBeNull();
  });
});
