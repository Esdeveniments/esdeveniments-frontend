import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";

// SitemapBreadcrumb pulls the async PressableAnchor; a sync stand-in keeps
// server components renderable under renderToStaticMarkup/RTL.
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

vi.mock("@components/ui/common/image/Thumbnail", () => ({
  default: () => <span aria-hidden="true" />,
}));

vi.mock("@heroicons/react/24/solid", () => ({
  ChevronDownIcon: () => <span aria-hidden="true" />,
}));

import HubHeader from "@components/ui/directory/HubHeader";
import DirectoryFilterBar from "@components/ui/directory/DirectoryFilterBar";
import FestivityActList from "@components/ui/festivity/FestivityActList";
import { buildDirectorySearchText } from "@utils/festivity";
import type { FestivityListItem } from "types/festivity";

describe("HubHeader", () => {
  const breadcrumbs = [
    { name: "Inici", url: "/" },
    { name: "Fires de Nadal", url: "/fires-de-nadal" },
  ];

  it("links the breadcrumb trail minus the current page", () => {
    const html = renderToStaticMarkup(
      <HubHeader breadcrumbs={breadcrumbs} title="Fires de Nadal" />,
    );
    expect(html).toContain('href="/"');
    expect(html).not.toContain('href="/fires-de-nadal"');
    expect(html).not.toContain(">Fires de Nadal</a>");
  });

  it("renders title, lead and stats", () => {
    const html = renderToStaticMarkup(
      <HubHeader
        breadcrumbs={breadcrumbs}
        title="Fires de Nadal"
        lead="Dates per pobles"
        stats={<span>88 pobles</span>}
      />,
    );
    expect(html).toContain("<h1");
    expect(html).toContain("Dates per pobles");
    expect(html).toContain("88 pobles");
  });
});

const REGIONS = [
  { slug: "maresme", name: "Maresme", count: 2 },
  { slug: "selva", name: "Selva", count: 1 },
];

const upcomingItem = (
  search: string,
  region = "",
  weekend = "0",
) => (
  <li
    data-directory-item="upcoming"
    data-region={region}
    data-weekend={weekend}
    data-search={search}
  >
    {search}
  </li>
);

const secondaryItem = (section: "pending" | "past", search: string, region = "") => (
  <li
    data-directory-item={section}
    data-region={region}
    data-search={search}
  >
    {search}
  </li>
);

function barJsx({
  regions = REGIONS,
  totalUpcoming = 2,
  totalPending = 1,
  totalPast = 1,
  showWhenFilter = true,
  pastOpen = false,
  upcoming = [
    upcomingItem(buildDirectorySearchText("Mataró", "Fira de Nadal"), "maresme", "1"),
    upcomingItem(buildDirectorySearchText("Premià de Dalt", "Mercat"), "maresme", "0"),
  ],
  pending = [secondaryItem("pending", buildDirectorySearchText("Girona", "Fira"), "selva")],
  past = [secondaryItem("past", buildDirectorySearchText("Reus", "Fira"), "baix-camp")],
}: Partial<{
  regions: { slug: string; name: string; count: number }[];
  totalUpcoming: number;
  totalPending: number;
  totalPast: number;
  showWhenFilter: boolean;
  pastOpen: boolean;
  upcoming: React.ReactNode[];
  pending: React.ReactNode[];
  past: React.ReactNode[];
}> = {}) {
  return (
    <DirectoryFilterBar
      regions={regions}
      totalUpcoming={totalUpcoming}
      totalPending={totalPending}
      totalPast={totalPast}
      showWhenFilter={showWhenFilter}
    >
      <section data-directory-section="upcoming">
        <ul>{upcoming}</ul>
      </section>
      <section data-directory-section="pending">
        <ul>{pending}</ul>
      </section>
      <section data-directory-section="past">
        <details open={pastOpen}>
          <summary>
            <span data-past-count="">{past.length}</span>
          </summary>
          <ul>{past}</ul>
        </details>
      </section>
    </DirectoryFilterBar>
  );
}

const renderBar = (opts?: Parameters<typeof barJsx>[0]) => render(barJsx(opts));

const items = (section: string) =>
  Array.from(
    document.querySelectorAll<HTMLElement>(`[data-directory-item="${section}"]`),
  );

const section = (name: string) =>
  document.querySelector<HTMLElement>(`[data-directory-section="${name}"]`)!;

const pastDetails = () => section("past").querySelector("details")!;

describe("DirectoryFilterBar", () => {
  it("Quan weekend hides non-weekend upcoming rows and never touches pending or past", () => {
    renderBar();
    fireEvent.click(screen.getByTestId("directory-when-weekend"));
    expect(items("upcoming").map((el) => el.hidden)).toEqual([false, true]);
    expect(items("pending").map((el) => el.hidden)).toEqual([false]);
    expect(items("past").map((el) => el.hidden)).toEqual([false]);
    expect(screen.getByTestId("directory-count").textContent).toBe(
      "Mostrant 1 de 2",
    );
  });

  it("hides the Quan pills when showWhenFilter is false", () => {
    renderBar({ showWhenFilter: false, totalUpcoming: 0, upcoming: [] });
    expect(screen.queryByTestId("directory-when-weekend")).toBeNull();
    expect(screen.queryByTestId("directory-when-all")).toBeNull();
  });

  it("the comarca select filters upcoming, pending and past; regionless rows stay under Totes", () => {
    renderBar({
      regions: [...REGIONS, { slug: "baix-camp", name: "Baix Camp", count: 1 }],
      totalUpcoming: 3,
      upcoming: [
        upcomingItem(buildDirectorySearchText("Mataró", "Fira de Nadal"), "maresme", "1"),
        upcomingItem(buildDirectorySearchText("Premià de Dalt", "Mercat"), "maresme", "0"),
        upcomingItem(buildDirectorySearchText("Olot", "Fira"), "", "0"),
      ],
    });
    const select = screen.getByTestId("directory-region-select");
    const labels = Array.from(select.querySelectorAll("option")).map(
      (o) => o.textContent,
    );
    expect(labels.every((l) => l && l.length > 0)).toBe(true);
    // Regionless row (data-region="") is visible under the default "Totes les comarques".
    expect(items("upcoming")[2].hidden).toBe(false);

    fireEvent.change(select, { target: { value: "selva" } });
    expect(items("upcoming").map((el) => el.hidden)).toEqual([true, true, true]);
    expect(items("pending").map((el) => el.hidden)).toEqual([false]);
    expect(items("past").map((el) => el.hidden)).toEqual([true]);

    fireEvent.change(select, { target: { value: "" } });
    expect(
      [...items("upcoming"), ...items("pending"), ...items("past")].every(
        (el) => !el.hidden,
      ),
    ).toBe(true);
  });

  it("matches towns accent-insensitively", () => {
    renderBar();
    const input = screen.getByTestId("directory-search-input");
    fireEvent.change(input, { target: { value: "mataro" } });
    expect(items("upcoming").map((el) => el.hidden)).toEqual([false, true]);
    fireEvent.change(input, { target: { value: "premia" } });
    expect(items("upcoming").map((el) => el.hidden)).toEqual([true, false]);
  });

  it("a pending-only match shows the inline note, keeps pending visible and no empty state", () => {
    renderBar();
    fireEvent.change(screen.getByTestId("directory-region-select"), {
      target: { value: "selva" },
    });
    expect(
      screen.getByTestId("directory-cross-section-note").textContent,
    ).toContain("Pendents de confirmar");
    expect(section("pending").hidden).toBe(false);
    expect(section("upcoming").hidden).toBe(true);
    expect(screen.queryByTestId("directory-empty-state")).toBeNull();
  });

  it("a past-only match points to the past section and auto-opens its details", () => {
    renderBar({ regions: [...REGIONS, { slug: "baix-camp", name: "Baix Camp", count: 1 }] });
    fireEvent.change(screen.getByTestId("directory-region-select"), {
      target: { value: "baix-camp" },
    });
    expect(
      screen.getByTestId("directory-cross-section-note").textContent,
    ).toContain("Ja han passat");
    expect(section("past").hidden).toBe(false);
    expect(pastDetails().open).toBe(true);
    expect(section("past").querySelector("[data-past-count]")!.textContent).toBe("1");
  });

  it("empty state only when all three sections are empty; reset restores rows and closes past", () => {
    renderBar();
    fireEvent.change(screen.getByTestId("directory-search-input"), {
      target: { value: "zzzzz" },
    });
    const empty = screen.getByTestId("directory-empty-state");
    expect(empty).toBeTruthy();
    fireEvent.click(screen.getByTestId("directory-reset-filters"));
    expect(screen.queryByTestId("directory-empty-state")).toBeNull();
    expect(
      [...items("upcoming"), ...items("pending"), ...items("past")].every(
        (el) => !el.hidden,
      ),
    ).toBe(true);
    expect(pastDetails().open).toBe(false);
    expect(screen.getByTestId("directory-region-select")).toHaveValue("");
    expect(screen.getByTestId("directory-search-input")).toHaveValue("");
    expect(screen.getByTestId("directory-when-all")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("with no upcoming and no pending, past stays open by default and after reset", () => {
    renderBar({
      totalUpcoming: 0,
      totalPending: 0,
      showWhenFilter: false,
      upcoming: [],
      pending: [],
      pastOpen: true,
    });
    expect(pastDetails().open).toBe(true);
    fireEvent.change(screen.getByTestId("directory-search-input"), {
      target: { value: "reus" },
    });
    expect(pastDetails().open).toBe(true);
    // Reset only exists on the global empty state, so filter everything out first.
    fireEvent.change(screen.getByTestId("directory-search-input"), {
      target: { value: "zzz" },
    });
    fireEvent.click(screen.getByTestId("directory-reset-filters"));
    expect(pastDetails().open).toBe(true);
  });

  it("a manually opened past details stays open when a search matches upcoming", () => {
    renderBar();
    pastDetails().open = true;
    fireEvent.change(screen.getByTestId("directory-search-input"), {
      target: { value: "mataro" },
    });
    expect(pastDetails().open).toBe(true);
    expect(items("past").map((el) => el.hidden)).toEqual([true]);
  });

  it("relinquishes auto-open ownership after the user toggles details", () => {
    renderBar();
    const input = screen.getByTestId("directory-search-input");
    fireEvent.change(input, { target: { value: "reus" } });
    expect(pastDetails().open).toBe(true);

    pastDetails().open = false;
    fireEvent(pastDetails(), new Event("toggle"));
    fireEvent.change(input, { target: { value: "reu" } });
    expect(pastDetails().open).toBe(false);

    pastDetails().open = true;
    fireEvent(pastDetails(), new Event("toggle"));
    fireEvent.change(input, { target: { value: "" } });
    expect(pastDetails().open).toBe(true);
  });

  it("recalculates counts and the past badge when rows refresh", () => {
    const { rerender } = renderBar();
    expect(section("past").querySelector("[data-past-count]")!.textContent).toBe("1");
    rerender(
      barJsx({
        totalPast: 2,
        past: [
          secondaryItem("past", buildDirectorySearchText("Reus", "Fira"), "baix-camp"),
          secondaryItem("past", buildDirectorySearchText("Tarragona", "Fira"), "tarragones"),
        ],
      }),
    );
    expect(section("past").querySelector("[data-past-count]")!.textContent).toBe("2");
    fireEvent.change(screen.getByTestId("directory-search-input"), {
      target: { value: "tarragona" },
    });
    expect(section("past").querySelector("[data-past-count]")!.textContent).toBe("1");
  });
});

const MONTHS = [
  {
    month: "07",
    anchorId: "mes-07",
    label: "Jul.",
    count: 2,
    isCurrent: true,
  },
  { month: "08", anchorId: "mes-08", label: "Ago.", count: 1 },
];

const MONTH_REGIONS = [
  {
    slug: "maresme",
    name: "Maresme",
    count: 2,
    href: "/festa-major/maresme",
    linkLabel: "Veure pàgina del Maresme",
  },
  { slug: "selva", name: "Selva", count: 1 },
];

function monthsBarJsx({ regions = MONTH_REGIONS } = {}) {
  return (
    <DirectoryFilterBar
      regions={regions}
      totalUpcoming={3}
      totalPending={0}
      totalPast={0}
      showWhenFilter={false}
      months={MONTHS}
    >
      <section data-directory-section="upcoming">
        <section data-directory-month="07" id="mes-07">
          <ul>
            {upcomingItem(buildDirectorySearchText("Mataró", "Festa Major"), "maresme")}
            {upcomingItem(buildDirectorySearchText("Blanes", "Festa Major"), "selva")}
          </ul>
        </section>
        <section data-directory-month="08" id="mes-08">
          <ul>
            {upcomingItem(buildDirectorySearchText("Calella", "Festa Major"), "maresme")}
          </ul>
        </section>
      </section>
    </DirectoryFilterBar>
  );
}

const monthSection = (month: string) =>
  document.querySelector<HTMLElement>(`[data-directory-month="${month}"]`)!;

describe("DirectoryFilterBar month rail", () => {
  it("renders a sticky rail with SSR counts and aria-current on the current month", () => {
    const ssr = renderToStaticMarkup(monthsBarJsx());
    expect(ssr).toMatch(/data-month-count=""[^>]*>2</);
    expect(ssr).toMatch(/data-month-count=""[^>]*>1</);
    render(monthsBarJsx());
    const rail = screen.getByTestId("directory-month-rail");
    expect(rail.hidden).toBe(false);
    const jul = screen.getByTestId("directory-month-07");
    const ago = screen.getByTestId("directory-month-08");
    expect(jul).toHaveAttribute("href", "#mes-07");
    expect(jul).toHaveAttribute("aria-current", "true");
    expect(ago.getAttribute("aria-current")).toBeNull();
    expect(jul.querySelector("[data-month-count]")!.textContent).toBe("2");
    expect(ago.querySelector("[data-month-count]")!.textContent).toBe("1");
    // WCAG 2.5.3: the accessible name is the visible label + count.
    expect(jul).not.toHaveAttribute("aria-label");
    expect(jul.textContent).toContain("Jul.");
    expect(jul.textContent).toContain("2");
  });

  it("comarca filter updates rail counts and hides 0-match months and their sections", () => {
    render(monthsBarJsx());
    fireEvent.change(screen.getByTestId("directory-region-select"), {
      target: { value: "selva" },
    });
    expect(
      screen.getByTestId("directory-month-07").querySelector("[data-month-count]")!
        .textContent,
    ).toBe("1");
    expect(screen.getByTestId("directory-month-08").hidden).toBe(true);
    expect(monthSection("08").hidden).toBe(true);
    expect(monthSection("07").hidden).toBe(false);
  });

  it.each(["mataro", "Mataró"])(
    "town search is accent-insensitive and updates the rail (%s)",
    (query) => {
      render(monthsBarJsx());
      fireEvent.change(screen.getByTestId("directory-search-input"), {
        target: { value: query },
      });
      expect(
        screen.getByTestId("directory-month-07").querySelector("[data-month-count]")!
          .textContent,
      ).toBe("1");
      expect(screen.getByTestId("directory-month-08").hidden).toBe(true);
      expect(monthSection("08").hidden).toBe(true);
    },
  );

  it("hides the rail when filters match nothing, then restores on reset", () => {
    render(monthsBarJsx());
    fireEvent.change(screen.getByTestId("directory-search-input"), {
      target: { value: "zzzzz" },
    });
    expect(screen.getByTestId("directory-month-rail").hidden).toBe(true);
    fireEvent.click(screen.getByTestId("directory-reset-filters"));
    expect(screen.getByTestId("directory-month-rail").hidden).toBe(false);
    expect(screen.getByTestId("directory-month-08").hidden).toBe(false);
    expect(monthSection("08").hidden).toBe(false);
    expect(
      items("upcoming").every((el) => !el.hidden),
    ).toBe(true);
  });

  it("reveals the inline comarca link only for href-carrying options", () => {
    render(monthsBarJsx());
    const select = screen.getByTestId("directory-region-select");
    fireEvent.change(select, { target: { value: "maresme" } });
    const link = screen.getByTestId("directory-region-link");
    expect(link).toHaveAttribute("href", "/festa-major/maresme");
    expect(link.textContent).toContain("Veure pàgina del Maresme");
    expect(monthSection("08").hidden).toBe(false);

    // A 1-town comarca filters rows but shows no link to its noindex hub.
    fireEvent.change(select, { target: { value: "selva" } });
    expect(screen.queryByTestId("directory-region-link")).toBeNull();
    expect(items("upcoming").map((el) => el.hidden)).toEqual([
      true,
      false,
      true,
    ]);

    fireEvent.change(select, { target: { value: "" } });
    expect(screen.queryByTestId("directory-region-link")).toBeNull();
  });
});

describe("FestivityActList", () => {
  const act = (over: Partial<FestivityListItem> = {}): FestivityListItem => ({
    id: "1",
    slug: "fira-olot",
    title: "Fira de Nadal",
    startDate: "2026-12-20",
    startTime: null,
    endDate: "2026-12-20",
    endTime: null,
    location: "Plaça Major",
    citySlug: "olot",
    cityName: "Olot",
    regionSlug: "garrotxa",
    regionName: "Garrotxa",
    ...over,
  });

  it("keeps item.title on pending rows so same-town acts read differently", () => {
    render(
      <FestivityActList
        title="Pendents de confirmar"
        items={[act(), act({ id: "2", slug: "mercat-olot", title: "Mercat de Nadal" })]}
        locale="ca"
        section="pending"
      />,
    );
    const rows = items("pending").map((el) => el.textContent);
    expect(rows[0]).toContain("Fira de Nadal");
    expect(rows[1]).toContain("Mercat de Nadal");
  });

  it("keeps the past heading outside the summary", () => {
    render(
      <FestivityActList
        title="Ja han passat"
        items={[act()]}
        locale="ca"
        section="past"
      />,
    );
    const past = section("past");
    expect(past.querySelector("h2")?.textContent).toBe("Ja han passat");
    expect(past.querySelector("summary h2")).toBeNull();
  });
});

function noRailMonthsBarJsx() {
  return (
    <DirectoryFilterBar
      regions={MONTH_REGIONS}
      totalUpcoming={3}
      totalPending={0}
      totalPast={0}
      showWhenFilter={false}
    >
      <section data-directory-section="upcoming">
        <section data-directory-month="07">
          <ul>
            {upcomingItem(buildDirectorySearchText("Mataró", "Festa Major"), "maresme")}
            {upcomingItem(buildDirectorySearchText("Blanes", "Festa Major"), "selva")}
          </ul>
        </section>
        <section data-directory-month="08">
          <ul>
            {upcomingItem(buildDirectorySearchText("Calella", "Festa Major"), "maresme")}
          </ul>
        </section>
      </section>
    </DirectoryFilterBar>
  );
}

describe("DirectoryFilterBar month groups without a rail", () => {
  it("hides empty month headings under comarca filters even with no months prop", () => {
    render(noRailMonthsBarJsx());
    expect(screen.queryByTestId("directory-month-rail")).toBeNull();
    fireEvent.change(screen.getByTestId("directory-region-select"), {
      target: { value: "selva" },
    });
    expect(monthSection("08").hidden).toBe(true);
    expect(monthSection("07").hidden).toBe(false);
    fireEvent.change(screen.getByTestId("directory-region-select"), {
      target: { value: "" },
    });
    expect(monthSection("08").hidden).toBe(false);
  });
});
