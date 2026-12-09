import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { fireEvent, render, screen } from "@testing-library/react";
import type { FestaMajorAct, FestaMajorEdition } from "types/festa-major";

vi.mock("@components/ui/primitives/PressableAnchor", () => {
  const AnchorMock = ({
    href,
    className,
    children,
  }: {
    href: string;
    className?: string;
    children: React.ReactNode;
  }) => (
    <a href={href} className={className}>
      {children}
    </a>
  );
  return { default: AnchorMock, LocalizedPressableAnchor: AnchorMock };
});

vi.mock("@app/[locale]/e/[eventId]/components/EventReportLink", () => ({
  default: () => <span data-testid="event-report-link" />,
}));

import FestaMajorProgramme from "@components/ui/festaMajor/FestaMajorProgramme";
import FestaMajorProgrammeControls from "@components/ui/festaMajor/FestaMajorProgrammeControls";
import FestaMajorActBlock from "@components/ui/festaMajor/FestaMajorActBlock";
import FestaMajorSingleEventCard from "@components/ui/festaMajor/FestaMajorSingleEventCard";

let nextId = 0;
const act = (
  title: string,
  startDate: string,
  extra: Partial<FestaMajorAct> = {},
): FestaMajorAct => ({
  id: String(++nextId),
  slug: `act-${nextId}`,
  title,
  startDate,
  startTime: null,
  endDate: startDate,
  endTime: null,
  location: "",
  ...extra,
});

describe("FestaMajorProgrammeControls", () => {
  const days = [
    {
      day: "2026-08-15",
      anchorId: "festa-major-2026-08-15",
      label: "Ds 15",
      count: 2,
      isToday: false,
      isPast: false,
    },
    {
      day: "2026-08-16",
      anchorId: "festa-major-2026-08-16",
      label: "Dg 16",
      count: 1,
      isToday: true,
      isPast: false,
    },
  ];

  const body = (
    <>
      <div id="programa" />
      <div data-programme-day="2026-08-15" id="festa-major-2026-08-15">
        <ul>
          <li data-slot="mati">Act 1</li>
          <li data-slot="nit">Act 2</li>
        </ul>
      </div>
      <div data-programme-day="2026-08-16" id="festa-major-2026-08-16">
        <ul>
          <li data-slot="nit">Act 3</li>
        </ul>
      </div>
    </>
  );

  const renderControls = () =>
    render(
      <FestaMajorProgrammeControls
        days={days}
        hasSlots
        programmeAnchorId="programa"
      >
        {body}
      </FestaMajorProgrammeControls>,
    );

  it("renders day chips linking to #festa-… anchors, today labeled Avui", () => {
    renderControls();
    const chip = screen.getByTestId("festa-day-chip-2026-08-15");
    expect(chip).toHaveAttribute("href", "#festa-major-2026-08-15");
    expect(screen.getByTestId("festa-day-chip-2026-08-16")).toHaveTextContent(
      "Avui",
    );
    expect(screen.getByTestId("festa-day-rail")).toBeInTheDocument();
    // Desktop-only vertical rail heading (hidden below lg).
    expect(screen.getByText("Dies")).toBeInTheDocument();
    // Desktop two-column grid classes.
    expect(
      screen.getByTestId("festa-day-rail").className,
    ).toContain("lg:flex-col");
    expect(chip.className).toContain("lg:justify-between");
  });

  it("filters acts by slot, hides empty days and shows the reset notice", () => {
    const { container } = renderControls();
    const scope = container.querySelector("[data-programme-scope]")!;

    fireEvent.click(screen.getByRole("button", { name: "Matí" }));
    expect(scope).toHaveAttribute("data-active-slot", "mati");
    const day15 = container.querySelector<HTMLElement>(
      '[data-programme-day="2026-08-15"]',
    )!;
    const day16 = container.querySelector<HTMLElement>(
      '[data-programme-day="2026-08-16"]',
    )!;
    expect(day15.hidden).toBe(false);
    expect(day16.hidden).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Tarda" }));
    expect(screen.getByTestId("festa-slot-empty")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Mostra'ls tots" }));
    expect(scope).not.toHaveAttribute("data-active-slot");
    expect(day15.hidden).toBe(false);
    expect(day16.hidden).toBe(false);
  });

  it("hides the day chip of a filtered-out day and restores it on reset", () => {
    const { container } = renderControls();
    const chip15 = screen.getByTestId("festa-day-chip-2026-08-15");
    const chip16 = screen.getByTestId("festa-day-chip-2026-08-16");
    const rail = screen.getByTestId("festa-day-rail");

    fireEvent.click(screen.getByRole("button", { name: "Matí" }));
    expect(chip15.hidden).toBe(false);
    expect(chip16.hidden).toBe(true);
    expect(chip15).toHaveTextContent("1");
    expect(rail.hidden).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Tarda" }));
    expect(rail.hidden).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Tots" }));
    expect(chip15.hidden).toBe(false);
    expect(chip16.hidden).toBe(false);
    expect(chip15).toHaveTextContent("2");
    expect(rail.hidden).toBe(false);
    expect(
      container.querySelector("[data-programme-scope]"),
    ).not.toHaveAttribute("data-active-slot");
  });

  it("scrolls to the programme anchor when the hash matches nothing", () => {
    Element.prototype.scrollIntoView ??= () => {};
    const spy = vi
      .spyOn(Element.prototype, "scrollIntoView")
      .mockImplementation(() => {});
    window.location.hash = "#festa-gone";
    renderControls();
    expect(document.getElementById("festa-gone")).toBeNull();
    expect(spy).toHaveBeenCalledTimes(1);
    window.location.hash = "";
    spy.mockRestore();
  });
});

describe("FestaMajorProgramme", () => {
  const now = new Date("2026-08-15T20:00:00Z"); // 22:00 CEST on the 15th
  const edition: FestaMajorEdition = {
    key: "",
    label: null,
    start: "2026-08-14",
    end: "2026-08-17",
    acts: [
      act("Festa Major: Pregó", "2026-08-14", {
        startTime: "20:00",
        endTime: "21:00",
      }),
      act("Expo", "2026-08-14", { endDate: "2026-08-17" }),
      act("Festa Major: Concert", "2026-08-15", {
        startTime: "21:00",
        endTime: "23:00",
      }),
      act("Afterparty", "2026-08-16", { startTime: "01:00", endTime: "03:00" }),
      act("Festa Major: Ball", "2026-08-16", { startTime: "22:00" }),
    ],
  };

  it("renders festa-day anchors, stripped titles and live/started tags", async () => {
    const html = renderToStaticMarkup(
      await FestaMajorProgramme({
        id: "programa",
        title: "Programa",
        editions: [edition],
        locale: "ca",
        today: "2026-08-15",
        now,
        mutePast: true,
        showControls: true,
        ownFestaLabel: "Festa Major",
      }),
    );
    expect(html).toContain('id="festa-major-2026-08-15"');
    expect(html).toContain('data-programme-day="2026-08-15"');
    expect(html).toContain('data-testid="festa-day-rail"');
    // Afterparty (01:00 on the 16th) belongs to the 15th's festa day.
    const day15 = html.indexOf('id="festa-major-2026-08-15"');
    const day16 = html.indexOf('id="festa-major-2026-08-16"');
    const afterparty = html.indexOf("Afterparty", day15);
    expect(afterparty).toBeGreaterThan(day15);
    expect(afterparty).toBeLessThan(day16);
    expect(html).toContain("de matinada");
    expect(html).toContain(">Concert<");
    expect(html).toContain("En curs");
    expect(html).toContain("També:");
    expect(html).toContain('data-slot=""');
    expect(html).toContain('data-testid="festa-past-days"');
    expect(html).toContain("1 dia ja passat");
  });

  it("omits the rail and time filter on a 1-day 1-slot edition", async () => {
    const single: FestaMajorEdition = {
      key: "",
      label: null,
      start: "2026-08-15",
      end: "2026-08-15",
      acts: [act("Ball", "2026-08-15", { startTime: "21:00" })],
    };
    const html = renderToStaticMarkup(
      await FestaMajorProgramme({
        id: "programa",
        title: "Programa",
        editions: [single],
        locale: "ca",
        today: "2026-08-15",
        now,
        showControls: true,
        ownFestaLabel: "Festa Major",
      }),
    );
    expect(html).not.toContain("festa-day-rail");
    expect(html).not.toContain("festa-time-filters");
    expect(html).toContain('id="festa-major-2026-08-15"');
  });

  it("renders rail and time filter on a 2-day 2-slot edition", async () => {
    const two: FestaMajorEdition = {
      key: "",
      label: null,
      start: "2026-08-15",
      end: "2026-08-16",
      acts: [
        act("Pregó", "2026-08-15", { startTime: "10:00" }),
        act("Ball", "2026-08-16", { startTime: "22:00" }),
      ],
    };
    const html = renderToStaticMarkup(
      await FestaMajorProgramme({
        id: "programa",
        title: "Programa",
        editions: [two],
        locale: "ca",
        today: "2026-08-15",
        now,
        showControls: true,
        ownFestaLabel: "Festa Major",
      }),
    );
    expect(html).toContain('data-testid="festa-day-rail"');
    expect(html).toContain('data-testid="festa-time-filters"');
  });

  it("omits controls on editions without showControls", async () => {
    const html = renderToStaticMarkup(
      await FestaMajorProgramme({
        title: "Programa",
        editions: [edition],
        locale: "ca",
        today: "2026-08-15",
        now,
        ownFestaLabel: "Festa Major",
      }),
    );
    expect(html).not.toContain("festa-day-rail");
    expect(html).toContain('id="festa-major-2026-08-15"');
  });
});

describe("FestaMajorActBlock", () => {
  const acts = [
    act("Festa Major: Pregó", "2026-08-15", { startTime: "19:00" }),
    act("Festa Major: Concert", "2026-08-15", { startTime: "21:00" }),
    act("Afterparty", "2026-08-16", { startTime: "01:00" }),
  ];
  const props = {
    citySlug: "cardedeu",
    festaLabel: "Festa Major",
    year: 2026,
    festaDay: "2026-08-15",
    dayAnchorId: "festa-festa-major-de-cardedeu-2026-08-15",
    editionStart: "2026-08-14",
    editionEnd: "2026-08-17",
    editionTotalActs: 9,
    dayTotalActs: 8,
    acts,
    currentActId: acts[1].id,
    locale: "ca" as const,
    report: {
      title: "Concert",
      url: "https://www.esdeveniments.cat/e/act-2",
    },
  };

  it("links siblings, marks the current act and links the full programme", async () => {
    const html = renderToStaticMarkup(
      await FestaMajorActBlock({ ...props }),
    );
    expect(html).toContain('data-testid="festa-major-act-block"');
    expect(html).toContain("Part de la Festa Major");
    expect(html).toContain("Dissabte, 15 d’agost");
    expect(html).toContain(`href="/e/${acts[0].slug}"`);
    expect(html).toContain("Ets aquí");
    expect(html).toContain('aria-current="location"');
    expect(html).toContain("bg-primary/10");
    expect(html).not.toContain(`href="/e/${acts[1].slug}"`);
    expect(html).toContain("de matinada");
    expect(html).toContain(
      'href="/festa-major/cardedeu#festa-festa-major-de-cardedeu-2026-08-15"',
    );
    expect(html).toContain("Veure el programa complet");
    expect(html).toContain('data-testid="event-report-link"');
    expect(html).toContain(">Concert<");
    expect(html).not.toContain("Festa Major: Pregó");
  });

  it("links to the full day when the day has more acts than the slice", async () => {
    const html = renderToStaticMarkup(
      await FestaMajorActBlock({ ...props }),
    );
    // dayTotalActs (8) > shown slice (3): count + "more acts" link.
    expect(html).toContain("8 actes");
    expect(html).toContain("Veure els 8 actes del dia");
  });

  it("omits the more-acts link when the slice covers the day", async () => {
    const html = renderToStaticMarkup(
      await FestaMajorActBlock({ ...props, dayTotalActs: acts.length }),
    );
    expect(html).not.toContain("actes del dia");
    expect(html).toContain("Veure el programa complet");
  });
});

describe("FestaMajorSingleEventCard", () => {
  it("renders the act, its page link and the official source", async () => {
    const single = act("Cagar el tió", "2026-12-24", {
      location: "Plaça Major",
      url: "https://llinars.cat/tio",
    });
    const html = renderToStaticMarkup(
      await FestaMajorSingleEventCard({
        act: single,
        officialUrl: null,
        today: "2026-12-01",
        locale: "ca",
      }),
    );
    expect(html).toContain('data-testid="festa-single-event-card"');
    expect(html).toContain("Cagar el tió");
    expect(html).toContain("Plaça Major");
    expect(html).toContain(`href="/e/${single.slug}"`);
    expect(html).toContain('href="https://llinars.cat/tio"');
    expect(html).toContain("Obre el programa oficial a llinars.cat");
    expect(html).toContain("sol esdeveniment");
  });
});
