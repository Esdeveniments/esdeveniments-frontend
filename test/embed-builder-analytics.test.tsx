import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, cleanup, fireEvent, waitFor } from "@testing-library/react";

const mockSendGoogleEvent = vi.fn();

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

vi.mock("../utils/analytics", () => ({
  sendGoogleEvent: (...args: unknown[]) => mockSendGoogleEvent(...args),
}));

import EmbedBuilderClient from "../components/ui/embed/EmbedBuilderClient";

const PLACES = [
  { id: 1, type: "CITY" as const, name: "Cardedeu", slug: "cardedeu" },
  { id: 2, type: "REGION" as const, name: "Vallès Oriental", slug: "valles-oriental" },
];

describe("EmbedBuilderClient deep-linking & GA4 funnel analytics", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState({}, "", "/embed");
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
  });

  afterEach(() => {
    cleanup();
    global.fetch = originalFetch;
    window.history.replaceState({}, "", "/embed");
  });

  it("preselects place from ?place= query parameter without server searchParams", async () => {
    window.history.replaceState({}, "", "/embed?place=cardedeu");

    const { getByTestId } = render(
      <EmbedBuilderClient
        places={PLACES}
        categories={[]}
        siteOrigin="https://www.esdeveniments.cat"
        initialLocale="ca"
      />
    );

    await waitFor(() => {
      expect(getByTestId("embed-code-output").textContent).toContain(
        'data-place="cardedeu"'
      );
    });
    expect(getByTestId("embed-preview-iframe").getAttribute("src")).toContain(
      "/embed/cardedeu"
    );
  });

  it("ignores unknown ?place= slugs when places catalogue is loaded", () => {
    window.history.replaceState({}, "", "/embed?place=not-a-town");

    const { getByTestId } = render(
      <EmbedBuilderClient
        places={PLACES}
        categories={[]}
        siteOrigin="https://www.esdeveniments.cat"
        initialLocale="ca"
      />
    );

    expect(getByTestId("embed-code-output").textContent).toContain(
      'data-place="catalunya"'
    );
  });

  it("preserves sanitized ?place= deep-link when places catalogue fails to load", () => {
    window.history.replaceState({}, "", "/embed?place=cardedeu");

    const { getByTestId } = render(
      <EmbedBuilderClient
        places={[]}
        categories={[]}
        siteOrigin="https://www.esdeveniments.cat"
        initialLocale="ca"
      />
    );

    expect(getByTestId("embed-code-output").textContent).toContain(
      'data-place="cardedeu"'
    );
    expect(getByTestId("embed-preview-iframe").getAttribute("src")).toContain(
      "/embed/cardedeu"
    );
  });

  it("sends structured GA4 events on tab switch, copy, example detect, and detect failure", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            siteUrl: "https://hotelmolicardedeu.com/",
            hostname: "hotelmolicardedeu.com",
            siteTitle: "Hotel Molí Cardedeu",
            locale: "ca",
            theme: "light",
            accent: "99A797",
            accentCandidates: ["99A797"],
            bg: "FFFFFF",
            text: "111111",
            radius: "md",
            font: "sans",
            detectedPlace: { slug: "cardedeu", name: "Cardedeu" },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ error: "Blocked", code: "blocked_host" }),
          { status: 400, headers: { "Content-Type": "application/json" } }
        )
      ) as typeof fetch;

    const { getByTestId, getByRole } = render(
      <EmbedBuilderClient
        places={PLACES}
        categories={[]}
        siteOrigin="https://www.esdeveniments.cat"
        initialLocale="ca"
      />
    );

    fireEvent.click(getByRole("button", { name: "hotelmolicardedeu.com" }));
    await waitFor(() => {
      expect(mockSendGoogleEvent).toHaveBeenCalledWith("embed_detect_site", {
        context: "embed_builder",
        hostname: "hotelmolicardedeu.com",
        place_slug: "cardedeu",
        theme: "light",
        used_example: true,
      });
    });

    fireEvent.click(getByTestId("embed-tab-iframe"));
    expect(mockSendGoogleEvent).toHaveBeenCalledWith("embed_tab_switch", {
      context: "embed_builder",
      embed_mode: "iframe",
    });

    fireEvent.click(getByTestId("embed-copy-button"));
    await waitFor(() => {
      expect(mockSendGoogleEvent).toHaveBeenCalledWith("embed_copy_code", {
        context: "embed_builder",
        embed_mode: "iframe",
        place_slug: "cardedeu",
        layout: "list",
        theme: "light",
        used_auto_detect: true,
      });
    });

    fireEvent.change(getByTestId("embed-site-url-input"), {
      target: { value: "http://127.0.0.1" },
    });
    fireEvent.click(getByTestId("embed-detect-submit"));
    await waitFor(() => {
      expect(mockSendGoogleEvent).toHaveBeenCalledWith(
        "embed_detect_site_error",
        {
          context: "embed_builder",
          error_code: "blocked_host",
          used_example: false,
        }
      );
    });
  });
});
