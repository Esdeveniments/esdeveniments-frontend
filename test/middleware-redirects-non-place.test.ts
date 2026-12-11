import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { NON_PLACE_FIRST_SEGMENTS } from "@utils/middleware-redirects";

// Route folders, unwrapping Next.js route groups (`(name)` adds no segment).
const staticRouteDirs = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (!entry.isDirectory() || entry.name.startsWith("[")) return [];
    if (entry.name.startsWith("(")) {
      return staticRouteDirs(join(dir, entry.name));
    }
    return [entry.name];
  });

describe("NON_PLACE_FIRST_SEGMENTS", () => {
  it("lists every static route folder in app/[locale]", () => {
    const routeDirs = staticRouteDirs(join(process.cwd(), "app", "[locale]"));

    // A missing folder would be treated as a place and 404'd by proxy.ts.
    expect(routeDirs.filter((dir) => !NON_PLACE_FIRST_SEGMENTS.has(dir))).toEqual([]);
  });

  it("are all skipped by the SEO audit's keywords per town", () => {
    const script = readFileSync(join(process.cwd(), "scripts", "seo-audit.py"), "utf8");
    const set = script.match(/^NON_PLACE_SEGMENTS = \{([\s\S]*?)\}/m)?.[1] ?? "";
    const skipped = new Set([...set.matchAll(/"([^"]+)"/g)].map((match) => match[1]));

    // Files (rss.xml, sitemaps) never reach the audit as listing pages.
    const routes = [...NON_PLACE_FIRST_SEGMENTS].filter((segment) => !segment.includes("."));
    expect(routes.filter((segment) => !skipped.has(segment))).toEqual([]);
  });
});
