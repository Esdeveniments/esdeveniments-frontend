import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup, fireEvent } from "@testing-library/react";
import EventImage from "../app/[locale]/e/[eventId]/components/EventImage";
import ShareMenu from "@components/ui/common/share/ShareMenu";

vi.mock("@lib/context/AdContext", () => ({ ADS_SCRIPT_SETTLED_EVENT: "ads-script-settled" }));

type GtagCall = [string, string, Record<string, unknown>];

async function setup() {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_GOOGLE_ANALYTICS", "G-TEST");
  const gtag = vi.fn();
  (window as unknown as { gtag: typeof gtag }).gtag = gtag;
  const GoogleScriptsHeavy = (await import("../app/GoogleScriptsHeavy")).default;
  render(<GoogleScriptsHeavy adsAllowed={true} adsScriptReady={false} />);
  return () => (gtag.mock.calls as GtagCall[]).filter(([cmd]) => cmd === "event");
}

describe("GoogleScriptsHeavy click analytics", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
    delete (window as unknown as { gtag?: unknown }).gtag;
  });

  it("keeps the listing's place and category and adds the clicked event's own", async () => {
    const events = await setup();
    const { getByText } = render(
      <div
        data-analytics-container="true"
        data-analytics-place-slug="barcelona"
        data-analytics-category-slug="concerts"
      >
        <a
          href="#card"
          data-analytics-event-name="select_event"
          data-analytics-event-category-slug="teatre"
          data-analytics-event-place-slug="badalona"
          data-analytics-position="4"
        >
          Card
        </a>
      </div>,
    );

    fireEvent.click(getByText("Card"));

    expect(events()).toContainEqual([
      "event",
      "select_event",
      expect.objectContaining({
        place_slug: "barcelona",
        category_slug: "concerts",
        event_place_slug: "badalona",
        event_category_slug: "teatre",
        position: 4,
      }),
    ]);
  });

  it("forwards event category and place slugs on outbound ticket clicks", async () => {
    const events = await setup();
    const { getByText } = render(
      <a
        href="https://tickets.example.com/buy"
        data-analytics-link-type="sidebar_visit_website"
        data-analytics-context="event_sidebar"
        data-analytics-event-id="99"
        data-analytics-event-slug="concert-girona"
        data-analytics-category-slug="musica"
        data-analytics-place-slug="girona"
      >
        Tickets
      </a>,
    );

    fireEvent.click(getByText("Tickets"));

    expect(events()).toContainEqual([
      "event",
      "outbound_click",
      expect.objectContaining({
        link_type: "sidebar_visit_website",
        context: "event_sidebar",
        event_id: "99",
        event_slug: "concert-girona",
        category_slug: "musica",
        place_slug: "girona",
      }),
    ]);
  });

  it("types the hero image open as image_open with the event's id and slug", async () => {
    const events = await setup();
    const { container } = render(
      <EventImage
        image="https://fitxers.example.cat/agenda/concert.jpg"
        title="Concert"
        eventId="99"
        eventSlug="concert-girona"
      />,
    );

    fireEvent.click(container.querySelector("a") as HTMLAnchorElement);

    expect(events()).toContainEqual([
      "event",
      "outbound_click",
      expect.objectContaining({
        link_type: "image_open",
        context: "event_image",
        event_id: "99",
        event_slug: "concert-girona",
      }),
    ]);
  });

  it("does not count a share menu link as an outbound website click", async () => {
    const events = await setup();
    const { container } = render(
      <ShareMenu
        id="share-menu"
        target={{ title: "Concert", text: "Concert", url: "https://www.esdeveniments.cat/e/concert" }}
        onClose={vi.fn()}
        onShared={vi.fn()}
      />,
    );

    fireEvent.click(container.querySelector('a[href^="https://wa.me/"]') as HTMLAnchorElement);

    expect(events()).toContainEqual([
      "event",
      "outbound_click",
      expect.objectContaining({ link_type: "share" }),
    ]);
  });

  it.each([
    ["https://www.google.com/calendar/render?action=TEMPLATE", "calendar"],
    ["https://outlook.live.com/owa/?path=%2Fcalendar%2Faction%2Fcompose", "calendar"],
    ["https://outlook.office.com/calendar/action/compose", "calendar"],
    ["https://outlook.office.com/calendar/0/deeplink/compose", "calendar"],
    ["https://www.google.com/maps/search/?q=girona", "maps"],
    ["https://calendar.google.com/calendar/embed?src=agenda%40example.cat", "external_website"],
    ["https://outlook.live.com/mail/", "external_website"],
    ["https://outlook.live.com/owa/?path=%2Fmail%2Finbox", "external_website"],
    ["https://outlook.office.com/calendar/published/abc/calendar.html", "external_website"],
  ])("classifies %s as %s", async (href, linkType) => {
    const events = await setup();
    const { getByText } = render(<a href={href}>Link</a>);

    fireEvent.click(getByText("Link"));

    expect(events()).toContainEqual([
      "event",
      "outbound_click",
      expect.objectContaining({ link_type: linkType }),
    ]);
  });
});

describe("GoogleScriptsHeavy ad-free checkout routes", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
    window.history.pushState({}, "", "/");
    delete document.documentElement.dataset.adFree;
    document
      .querySelectorAll('script[src*="adsbygoogle"]')
      .forEach((el) => el.remove());
  });

  it("matches /patrocina and /e/[slug]/promote across all locales", async () => {
    const { isAdFreePath } = await import("@utils/analytics");
    expect(isAdFreePath("/patrocina")).toBe(true);
    expect(isAdFreePath("/patrocina/upload")).toBe(true);
    expect(isAdFreePath("/es/patrocina")).toBe(true);
    expect(isAdFreePath("/en/patrocina/success")).toBe(true);
    expect(isAdFreePath("/publica")).toBe(true);
    expect(isAdFreePath("/es/publica")).toBe(true);
    expect(isAdFreePath("/en/publica")).toBe(true);
    expect(isAdFreePath("/e/festa-major/promote")).toBe(true);
    expect(isAdFreePath("/es/e/festa-major/promote/cancel")).toBe(true);
    expect(isAdFreePath("/")).toBe(true);
    expect(isAdFreePath("/es")).toBe(true);
    expect(isAdFreePath("/en")).toBe(true);
    expect(isAdFreePath("/barcelona")).toBe(false);
    expect(isAdFreePath("/e/festa-major")).toBe(false);
  });

  it("suppresses adsbygoogle.js and marks html[data-ad-free] on /patrocina", async () => {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_ADS", "ca-pub-123456");
    window.history.pushState({}, "", "/es/patrocina/upload");
    const GoogleScriptsHeavy = (await import("../app/GoogleScriptsHeavy")).default;

    render(<GoogleScriptsHeavy adsAllowed={true} adsScriptReady={true} />);

    expect(document.documentElement.dataset.adFree).toBe("true");
    expect(document.querySelector('script[src*="adsbygoogle"]')).toBeNull();
  });

  it("loads adsbygoogle.js normally on non-ad-free routes", async () => {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_GOOGLE_ADS", "ca-pub-123456");
    window.history.pushState({}, "", "/barcelona");
    const GoogleScriptsHeavy = (await import("../app/GoogleScriptsHeavy")).default;

    render(<GoogleScriptsHeavy adsAllowed={true} adsScriptReady={true} />);

    expect(document.documentElement.dataset.adFree).toBeUndefined();
    expect(
      document.querySelector('script[src*="adsbygoogle"]'),
    ).not.toBeNull();
  });

  it("cancels a queued idle callback if unmounted before Auto Ads initializes", async () => {
    vi.useFakeTimers();
    try {
      vi.resetModules();
      vi.stubEnv("NEXT_PUBLIC_GOOGLE_ADS", "ca-pub-123456");
      window.history.pushState({}, "", "/barcelona");
      delete window.__autoAdsInitialized;
      delete window.__autoAdsInitPending;
      const pushSpy = vi.fn();
      (window as unknown as { adsbygoogle: { push: typeof pushSpy } }).adsbygoogle = {
        push: pushSpy,
      };
      let queuedIdle: (() => void) | null = null;
      const cancelIdleSpy = vi.fn(() => {
        queuedIdle = null;
      });
      const origRic = window.requestIdleCallback;
      const origCic = window.cancelIdleCallback;
      window.requestIdleCallback = vi.fn((cb: IdleRequestCallback) => {
        queuedIdle = () => cb({ didTimeout: false, timeRemaining: () => 50 });
        return 42;
      });
      window.cancelIdleCallback = cancelIdleSpy;

      try {
        const GoogleScriptsHeavy = (await import("../app/GoogleScriptsHeavy")).default;
        const { unmount } = render(
          <GoogleScriptsHeavy adsAllowed={true} adsScriptReady={false} />,
        );
        // Fire the 1s timer so pushAutoAds queues the idle callback.
        vi.advanceTimersByTime(1000);
        expect(queuedIdle).not.toBeNull();

        // Simulate navigating away before the idle callback fires.
        unmount();
        expect(cancelIdleSpy).toHaveBeenCalledWith(42);
        expect(pushSpy).not.toHaveBeenCalled();
      } finally {
        window.requestIdleCallback = origRic;
        window.cancelIdleCallback = origCic;
        delete (window as unknown as { adsbygoogle?: unknown }).adsbygoogle;
      }
    } finally {
      vi.useRealTimers();
    }
  });
});
