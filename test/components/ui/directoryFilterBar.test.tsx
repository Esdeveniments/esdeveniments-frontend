import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";

// SitemapBreadcrumb pulls the async PressableAnchor; a sync stand-in keeps
// server components renderable under renderToStaticMarkup/RTL.
vi.mock("@components/ui/primitives/PressableAnchor", () => ({
  default: ({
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
  ),
}));

import HubHeader from "@components/ui/directory/HubHeader";
import DirectoryFilterBar from "@components/ui/directory/DirectoryFilterBar";
import { buildDirectorySearchText } from "@utils/festivity";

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

function renderBar({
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
  return render(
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
      <details data-directory-section="past" open={pastOpen}>
        <summary>
          <span data-past-count="">{past.length}</span>
        </summary>
        <ul>{past}</ul>
      </details>
    </DirectoryFilterBar>,
  );
}

const items = (section: string) =>
  Array.from(
    document.querySelectorAll<HTMLElement>(`[data-directory-item="${section}"]`),
  );

const section = (name: string) =>
  document.querySelector<HTMLElement>(`[data-directory-section="${name}"]`)!;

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
    const details = section("past") as HTMLDetailsElement;
    expect(details.hidden).toBe(false);
    expect(details.open).toBe(true);
    expect(details.querySelector("[data-past-count]")!.textContent).toBe("1");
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
    expect((section("past") as HTMLDetailsElement).open).toBe(false);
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
    const details = section("past") as HTMLDetailsElement;
    expect(details.open).toBe(true);
    fireEvent.change(screen.getByTestId("directory-search-input"), {
      target: { value: "reus" },
    });
    expect(details.open).toBe(true);
    // Reset only exists on the global empty state, so filter everything out first.
    fireEvent.change(screen.getByTestId("directory-search-input"), {
      target: { value: "zzz" },
    });
    fireEvent.click(screen.getByTestId("directory-reset-filters"));
    expect(details.open).toBe(true);
  });
});
