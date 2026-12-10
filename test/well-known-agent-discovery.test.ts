import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { siteUrl } from "@config/index";
import { buildOpenAiChallengeResponse } from "@lib/mcp/openai-challenge";
import { GET } from "../app/.well-known/[...slug]/route";

vi.mock("@utils/constants", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@utils/constants")>()),
  OPENAI_APPS_CHALLENGE_TOKEN: "abc123",
}));

const get = (path: string) =>
  GET(new Request(`https://www.esdeveniments.cat/.well-known/${path}`), {
    params: Promise.resolve({ slug: path.split("/") }),
  });

describe(".well-known agent discovery", () => {
  it("keeps the per-parameter required flag in the MCP discovery documents", async () => {
    for (const path of ["mcp.json", "mcp/server-card.json"]) {
      const document = await (await get(path)).json();
      const getEvent = document.tools.find((tool: { name: string }) => tool.name === "getEvent");

      expect(getEvent.required, path).toEqual(["slug"]);
      expect(getEvent.parameters.slug.required, path).toBe(true);
      expect(getEvent.parameters.place, path).toBeUndefined();
    }
  });

  it("lists a skill whose digest matches the served SKILL.md", async () => {
    const index = await (await get("agent-skills/index.json")).json();
    const [skill] = index.skills;
    const skillPath = new URL(skill.url).pathname.replace("/.well-known/", "");

    const response = await get(skillPath);
    const bytes = Buffer.from(await response.arrayBuffer());

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/markdown");
    expect(bytes.toString()).toMatch(new RegExp(`^---\\nname: ${skill.name}\\n`));
    expect(skill.digest).toBe(
      `sha256:${createHash("sha256").update(bytes).digest("hex")}`,
    );
  });

  it("serves an ARD manifest with valid entry identifiers", async () => {
    const manifest = await (await get("ard.json")).json();

    expect(manifest.entries.length).toBeGreaterThan(0);
    for (const entry of manifest.entries) {
      expect(entry.identifier).toMatch(
        /^urn:air:[a-zA-Z0-9.-]+(:[a-zA-Z0-9._-]+)+$/,
      );
      expect(() => new URL(entry.url)).not.toThrow();
    }
  });

  it("serves the OpenAI challenge token from the route", async () => {
    const response = await get("openai-apps-challenge");

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/plain");
    expect(await response.text()).toBe("abc123");
  });

  it("returns the token as plain text and nothing else", async () => {
    const response = buildOpenAiChallengeResponse("abc123");

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/plain");
    expect(await response.text()).toBe("abc123");
  });

  it("answers 404 for an empty token", () => {
    expect(buildOpenAiChallengeResponse("").status).toBe(404);
  });

  it("points all icon fields at the shipped 512px icon", async () => {
    const iconUrl = `${siteUrl}/static/icons/icon-512x512.png`;

    const mcpJson = await (await get("mcp.json")).json();
    expect(mcpJson.icon).toBe(iconUrl);

    const serverCard = await (await get("mcp/server-card.json")).json();
    expect(serverCard.icon).toBe(iconUrl);

    const aiPlugin = await (await get("ai-plugin.json")).json();
    expect(aiPlugin.logo_url).toBe(iconUrl);

    expect(
      existsSync(
        join(process.cwd(), "public/static/icons/icon-512x512.png"),
      ),
    ).toBe(true);
  });
});
