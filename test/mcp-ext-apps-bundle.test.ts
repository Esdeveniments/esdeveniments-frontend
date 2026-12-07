import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { MCP_APP_BUNDLE_PATH, MCP_APP_SDK_VERSION } from "@utils/constants";

const require = createRequire(import.meta.url);

beforeAll(() => {
  execFileSync("node", ["scripts/copy-ext-apps-bundle.mjs"]);
});

describe("MCP Apps bundle", () => {
  it("matches the installed SDK version", () => {
    const resolved = require.resolve("@modelcontextprotocol/ext-apps/app-with-deps");

    expect(resolved.endsWith("dist/src/app-with-deps.js")).toBe(true);
    expect(require("../package.json").devDependencies["@modelcontextprotocol/ext-apps"]).toBe(
      MCP_APP_SDK_VERSION,
    );
  });

  it("copies the bundle in every script that serves the app", () => {
    const scripts = require("../package.json").scripts as Record<string, string>;

    for (const name of ["dev", "dev:inspect", "build", "prebuild"]) {
      expect(scripts[name], name).toContain("copy-ext-apps-bundle.mjs");
    }
  });

  it("copies the browser bundle to the versioned static folder", () => {
    const bundle = fs.readFileSync(path.join("public", MCP_APP_BUNDLE_PATH), "utf8");

    expect(bundle).toMatch(/export\s*\{[^}]*\bApp\b/);
    expect(bundle).toContain("applyDocumentTheme");
    expect(bundle).toContain("applyHostStyleVariables");
  });
});
