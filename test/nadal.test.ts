import { describe, expect, it } from "vitest";
import { FESTIVITY_SLUGS, FESTIVITY_TYPES } from "@config/festivities";
import { buildFestivityMetadata } from "@lib/seo/festivity";
import caMessages from "../messages/ca.json";

// /nadal is a festivity directory hub like /fires-de-nadal: it must exist as a
// configured slug so the route, sitemap links and event hub links resolve.
describe("/nadal festivity hub", () => {
  it("registers nadal as a festivity slug", () => {
    expect(FESTIVITY_SLUGS).toContain("nadal");
    const type = FESTIVITY_TYPES.find((t) => t.slug === "nadal");
    expect(type).toBeDefined();
    expect(type!.messageKey).toBe("nadal");
    expect(type!.yearOffset).toBe(0);
    // Nadal season: 1 November of the season year to 10 January.
    const window = type!.window(2026);
    expect(window.from).toBe("2026-11-01");
    expect(window.to).toBe("2027-01-10");
  });

  it("has Catalan copy for the hub pages", () => {
    const nadal = (
      caMessages.Pages.Festivity.types as Record<string, { name: string; title: string }>
    ).nadal;
    expect(nadal).toBeDefined();
    expect(nadal.name).toBeTruthy();
    expect(nadal.title).toBeTruthy();
  });

  it("builds metadata for the route", async () => {
    const meta = await buildFestivityMetadata("nadal");
    expect(meta.title).toBeTruthy();
  });
});
