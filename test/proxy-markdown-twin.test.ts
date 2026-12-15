import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { getMarkdownTwinRewrite } from "@utils/proxy-agent";

const rewriteFor = (path: string) =>
  getMarkdownTwinRewrite(new NextRequest(`https://www.esdeveniments.cat${path}`));

// Next carries a rewritten request header on the response under this name.
const TWIN_PATH_HEADER = "x-middleware-request-x-markdown-path";

describe("getMarkdownTwinRewrite", () => {
  it.each([
    ["/developers.md", "/developers"],
    ["/embed.md", "/embed"],
    ["/en/embed.md", "/en/embed"],
    ["/en/sitemap.md", "/en/sitemap"],
    ["/en/developers/mcp.md", "/en/developers/mcp"],
  ])("rewrites %s to the markdown twin of %s", (from, page) => {
    const response = rewriteFor(from)!;
    const target = new URL(response.headers.get("x-middleware-rewrite")!);

    expect(target.pathname).toBe("/content.md");
    expect(response.headers.get(TWIN_PATH_HEADER)).toBe(page);
  });

  it.each(["/barcelona.md", "/developers", "/content.md"])(
    "leaves %s alone",
    (path) => {
      expect(rewriteFor(path)).toBeNull();
    },
  );
});
