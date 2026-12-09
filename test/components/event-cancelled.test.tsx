import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import EventHeader from "../../app/[locale]/e/[eventId]/components/EventHeader";
import EventSidebar from "../../app/[locale]/e/[eventId]/components/EventSidebar";

vi.mock("@components/ui/addToCalendar", () => ({
  default: () => <div data-testid="add-to-calendar" />,
}));
vi.mock("components/ui/weather", () => ({
  default: () => <div data-testid="weather-widget" />,
}));
vi.mock("../../app/[locale]/e/[eventId]/components/EventFacts", () => ({
  default: () => <div />,
}));
vi.mock("../../app/[locale]/e/[eventId]/components/EventLocation", () => ({
  default: () => <div />,
}));
vi.mock("../../app/[locale]/e/[eventId]/components/EventOrganizerCard", () => ({
  default: () => <div />,
}));

const baseProps = {
  title: "Correfoc",
  temporalStatus: { state: "upcoming" as const, label: "Properament" },
  visits: 0,
  interestedLabel: "0 interessats",
  owner: null,
  actions: null,
};

describe("EventHeader cancelled state", () => {
  it("replaces the status badge with the cancelled badge", () => {
    render(<EventHeader {...baseProps} isCancelled cancelledLabel="Cancel·lat" />);

    expect(screen.getByText("Cancel·lat")).toBeInTheDocument();
    expect(screen.queryByText("Properament")).not.toBeInTheDocument();
  });

  it("keeps the temporal status badge when not cancelled", () => {
    render(<EventHeader {...baseProps} />);

    expect(screen.getByText("Properament")).toBeInTheDocument();
    expect(screen.queryByText("Cancel·lat")).not.toBeInTheDocument();
  });
});

const sidebarEvent = (overrides: Record<string, unknown> = {}) =>
  ({
    id: "e1",
    slug: "correfoc",
    title: "Correfoc",
    url: "https://example.com/info",
    location: "Plaça Major",
    weather: { temperature: 20 },
    ...overrides,
  }) as never;

const renderSidebar = async (event: Record<string, unknown>) => {
  const jsx = await EventSidebar({
    event: event as never,
    cityName: "Cardedeu",
    regionName: "Vallès Oriental",
    calendar: {} as never,
    sponsorSlot: null,
  });
  return render(jsx);
};

describe("EventSidebar cancelled state", () => {
  it("hides AddToCalendar and Weather and demotes the link to outline", async () => {
    await renderSidebar(sidebarEvent({ cancelled: true }));

    expect(screen.queryByTestId("add-to-calendar")).not.toBeInTheDocument();
    expect(screen.queryByTestId("weather-widget")).not.toBeInTheDocument();
    const link = screen.getByRole("link");
    expect(link.className).toContain("btn-outline");
    expect(link.className).not.toContain("btn-primary");
  });

  it("hides the actions stack entirely when cancelled without an external url", async () => {
    await renderSidebar(
      sidebarEvent({ cancelled: true, url: null, weather: undefined }),
    );

    expect(screen.queryByTestId("add-to-calendar")).not.toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("keeps AddToCalendar, Weather and the primary link when not cancelled", async () => {
    await renderSidebar(sidebarEvent());

    expect(screen.getByTestId("add-to-calendar")).toBeInTheDocument();
    expect(screen.getByTestId("weather-widget")).toBeInTheDocument();
    expect(screen.getByRole("link").className).toContain("btn-primary");
  });
});
