import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const DIR = join(process.cwd(), "plugins", "esdeveniments-cat");
const pluginText = readFileSync(join(DIR, "plugin.json"), "utf8");
const mcpText = readFileSync(join(DIR, "mcp.json"), "utf8");
const plugin = JSON.parse(pluginText);
const mcp = JSON.parse(mcpText);
const listing = plugin.extensions["com.openai"].interface;
const review = plugin.extensions["com.openai"].review.test_cases;
const logoPath = join(DIR, "assets", "logo.png");

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255);
  const [red, green, blue] = channels.map((value) =>
    value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(first: string, second: string): number {
  const [light, dark] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

describe("OpenAI plugin package", () => {
  it("keeps the listing fields within the OpenAI limits", () => {
    expect(listing.shortDescription.length).toBeLessThanOrEqual(30);
    expect(listing.displayName.length).toBeLessThanOrEqual(30);
    expect(listing.developerName.length).toBeLessThanOrEqual(80);
    expect(listing.defaultPrompt.length).toBeLessThanOrEqual(3);
    for (const prompt of listing.defaultPrompt) {
      expect(prompt.length).toBeLessThanOrEqual(128);
    }
    expect(plugin.name).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    for (const key of ["websiteURL", "supportURL", "privacyPolicyURL", "termsOfServiceURL"]) {
      expect(listing[key]).toMatch(/^https:\/\//);
    }
    expect(listing.capabilities).toEqual(["Read"]);
    expect(listing.category).toBe("Entertainment");
    // OpenAI's documented plugin_category_unknown enum.
    expect([
      "Productivity",
      "Creativity",
      "Developer Tools",
      "Business & Operations",
      "Data & Analytics",
      "Communication",
      "Education & Research",
      "Security",
      "Finance",
      "Healthcare",
      "Travel",
      "Entertainment",
      "Other",
    ]).toContain(listing.category);
    expect(pluginText).not.toMatch(/[‘’“”]/);
    expect(contrast(listing.brandColor, "#ffffff")).toBeGreaterThanOrEqual(2);
    expect(contrast(listing.brandColorDark, "#212121")).toBeGreaterThanOrEqual(2);
  });

  it("points at the production MCP server without auth", () => {
    expect(mcp.mcpServers["esdeveniments-cat"]).toEqual({
      type: "streamable-http",
      url: "https://www.esdeveniments.cat/mcp",
      extensions: { "com.openai": { auth: { type: "none" } } },
    });
  });

  it("ships a square logo of at least 48 pixels", () => {
    const logo = readFileSync(logoPath);

    expect([...logo.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(logo.readUInt32BE(16)).toBe(logo.readUInt32BE(20));
    expect(logo.readUInt32BE(16)).toBeGreaterThanOrEqual(48);
    expect(statSync(logoPath).size).toBeLessThanOrEqual(5 * 1024 * 1024);
  });

  it("lists five positive and three negative review cases", () => {
    expect(review.positive).toHaveLength(5);
    expect(review.negative).toHaveLength(3);
    for (const testCase of review.positive) {
      expect(testCase).toEqual(
        expect.objectContaining({
          description: expect.any(String),
          prompt: expect.any(String),
          tools_triggered: expect.any(String),
          expected_behavior: expect.any(String),
        }),
      );
    }
  });

  it("carries no secret fields", () => {
    expect(pluginText + mcpText).not.toMatch(
      /clientSecret|test_credentials|reviewer_instructions/,
    );
  });

  it("links the demo recording over https", () => {
    expect(plugin.extensions["com.openai"].review.demo_recording_url).toMatch(
      /^https:\/\//,
    );
  });
});

describe("server.json", () => {
  const server = JSON.parse(
    readFileSync(join(process.cwd(), "server.json"), "utf8"),
  );

  it("describes the registry entry", () => {
    expect(server.name).toBe("io.github.Esdeveniments/esdeveniments-cat");
    expect(server.description.length).toBeLessThanOrEqual(100);
    expect(server.remotes[0]).toEqual({
      type: "streamable-http",
      url: "https://www.esdeveniments.cat/mcp",
    });
  });
});

describe("server.domain.json", () => {
  const server = JSON.parse(
    readFileSync(join(process.cwd(), "server.domain.json"), "utf8"),
  );

  it("describes the domain registry entry", () => {
    expect(server.name).toBe("cat.esdeveniments/esdeveniments");
    expect(server.description.length).toBeLessThanOrEqual(100);
    expect(server.remotes[0]).toEqual({
      type: "streamable-http",
      url: "https://www.esdeveniments.cat/mcp",
    });
  });
});
