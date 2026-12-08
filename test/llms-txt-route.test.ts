import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "../app/llms.txt/route";
import { GET as agentTxt } from "../app/agent.txt/route";
import { GET as docsLlmsTxt } from "../app/docs/llms.txt/route";
import { GET as pricingMd } from "../app/pricing.md/route";
import { MCP_RATE_LIMIT_TEXT, PUBLIC_RATE_LIMIT_TEXT } from "@utils/constants";

describe("GET /llms.txt", () => {
  it("keeps the markdown served for another page's URL out of the CDN", async () => {
    // proxy.ts rewrites `Accept: text/markdown` requests for any page here.
    const request = new NextRequest(
      "https://example.com/llms.txt",
      { headers: { "x-markdown-negotiation": "1" } },
    );

    const response = await GET(request);

    expect(response.headers.get("Content-Type")).toBe(
      "text/markdown; charset=utf-8",
    );
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("keeps a direct markdown /llms.txt out of the CDN", async () => {
    const response = await GET(
      new NextRequest("https://example.com/llms.txt", {
        headers: { accept: "text/markdown" },
      }),
    );

    expect(response.headers.get("Content-Type")).toBe(
      "text/markdown; charset=utf-8",
    );
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("stays CDN-cacheable when /llms.txt is requested directly", async () => {
    const response = await GET(new NextRequest("https://example.com/llms.txt"));

    expect(response.headers.get("Content-Type")).toBe(
      "text/plain; charset=utf-8",
    );
    expect(response.headers.get("Cache-Control")).toContain("public");
  });
});

describe("agent docs rate limits", () => {
  it("states one /mcp limit and keeps the public API text off /mcp", async () => {
    expect(PUBLIC_RATE_LIMIT_TEXT).not.toContain("/mcp");
    expect(MCP_RATE_LIMIT_TEXT).toContain("240");
    expect(MCP_RATE_LIMIT_TEXT).toContain("900");

    for (const handler of [GET, docsLlmsTxt, agentTxt, pricingMd]) {
      const text = await (await handler(new NextRequest("https://example.com/"))).text();

      expect(text.split(MCP_RATE_LIMIT_TEXT)).toHaveLength(2);
    }
  });
});
