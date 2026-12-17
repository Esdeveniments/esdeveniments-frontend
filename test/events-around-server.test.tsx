import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const { cardCalls, preloadCalls } = vi.hoisted(() => ({
  cardCalls: [] as Array<{ id: string; isPriority?: boolean }>,
  preloadCalls: [] as Array<{ count: number }>,
}));

vi.mock("next/root-params", () => ({
  locale: vi.fn(async () => "ca"),
}));

vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}));

vi.mock("@components/ui/common/cardContent/getCardLabels", () => ({
  getCardLabels: vi.fn(async () => ({
    locale: "ca",
    tCard: (k: string) => k,
    tCategories: (k: string) => k,
  })),
}));

vi.mock("@components/ui/common/HorizontalScroll", () => ({
  default: ({ children }: { children: React.ReactNode }) => <ul>{children}</ul>,
}));

vi.mock("@components/ui/common/cardContent/CardContentServer", () => ({
  default: ({
    event,
    isPriority,
  }: {
    event: EventSummaryResponseDTO;
    isPriority?: boolean;
  }) => {
    cardCalls.push({ id: event.id, isPriority });
    return <div data-testid={`card-${event.id}`} data-priority={String(Boolean(isPriority))} />;
  },
}));

vi.mock("@components/ui/common/image/CardImagePreload", () => ({
  default: ({ events }: { events: EventSummaryResponseDTO[] }) => {
    preloadCalls.push({ count: events.length });
    return <div data-testid="card-image-preload" />;
  },
}));

import EventsAroundServer, {
  dedupeEvents,
} from "../components/ui/eventsAround/EventsAroundServer";
import type { EventSummaryResponseDTO } from "../types/api/event";

const baseEvent: EventSummaryResponseDTO = {
  id: "event-1",
  hash: "hash-1",
  slug: "event-one",
  title: "Event One",
  isPromoted: false,
  url: "https://example.com/event-one",
  description: "Description",
  imageUrl: "https://example.com/image.jpg",
  startDate: "2099-01-01",
  startTime: "10:00",
  endDate: "2099-01-01",
  endTime: "12:00",
  location: "Barcelona",
  visits: 0,
  origin: "SCRAPE",
  categories: [],
};

describe("dedupeEvents", () => {
  it("deduplicates events with identical ids before rendering", () => {
    const events = [
      baseEvent,
      { ...baseEvent, title: "Duplicate Event" },
      { ...baseEvent, id: "event-2", slug: "event-two", title: "Event Two" },
    ];

    const deduped = dedupeEvents(events);
    expect(deduped).toHaveLength(2);
    expect(deduped[0].title).toBe("Event One");
    expect(deduped[1].title).toBe("Event Two");
  });

  it("uses the slug as fallback when ids are missing", () => {
    const events = [
      { ...baseEvent, id: undefined as unknown as string, slug: "shared-slug" },
      {
        ...baseEvent,
        id: undefined as unknown as string,
        slug: "shared-slug",
        title: "Duplicate slug",
      },
      {
        ...baseEvent,
        id: undefined as unknown as string,
        slug: "unique-slug",
        title: "Unique slug",
      },
    ];

    const deduped = dedupeEvents(events);
    expect(deduped).toHaveLength(2);
    expect(deduped[0].title).toBe("Event One");
    expect(deduped[1].title).toBe("Unique slug");
  });
});

describe("EventsAroundServer priority LCP handling", () => {
  it("marks only the first photo-backed card as priority and emits CardImagePreload", async () => {
    cardCalls.length = 0;
    preloadCalls.length = 0;

    const events: EventSummaryResponseDTO[] = [
      { ...baseEvent, id: "no-img", slug: "no-img", imageUrl: "" },
      { ...baseEvent, id: "first-img", slug: "first-img", imageUrl: "https://example.com/1.jpg" },
      { ...baseEvent, id: "second-img", slug: "second-img", imageUrl: "https://example.com/2.jpg" },
    ];

    const element = await EventsAroundServer({
      events,
      usePriority: true,
      title: "Popular",
    });

    render(element);

    expect(screen.getByTestId("card-image-preload")).toBeInTheDocument();
    expect(preloadCalls).toEqual([{ count: 3 }]);
    expect(cardCalls).toEqual([
      { id: "no-img", isPriority: false },
      { id: "first-img", isPriority: true },
      { id: "second-img", isPriority: false },
    ]);
  });
});

