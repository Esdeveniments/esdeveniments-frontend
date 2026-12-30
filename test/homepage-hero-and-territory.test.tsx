import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { buildHeroUrl, getDefaultPlaceLabel } from "@components/ui/hero/utils";
import { HeroProvider } from "@components/ui/hero/HeroContext";
import DateQuickFilters from "@components/ui/hero/DateQuickFilters";
import { HomeTerritoryHub } from "@components/ui/serverEventsCategorized/HomeTerritoryHub";
import { HOMEPAGE_TERRITORIES } from "@config/homepage-territories";

const startNavigationFeedbackMock = vi.fn();

vi.mock("@lib/navigation-feedback", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@lib/navigation-feedback")>();
  return {
    ...actual,
    startNavigationFeedback: (...args: unknown[]) =>
      startNavigationFeedbackMock(...args),
  };
});

vi.mock("next-intl", () => ({
  useLocale: () => "ca",
  useTranslations: () => (key: string) => {
    const map: Record<string, string> = {
      today: "Avui",
      tomorrow: "Demà",
      weekend: "Cap de setmana",
    };
    return map[key] ?? key;
  },
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    prefetch, // eslint-disable-line @typescript-eslint/no-unused-vars
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    prefetch?: boolean;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@components/ui/primitives/PressableAnchor", () => ({
  LocalizedPressableAnchor: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

describe("homepage hero helpers and 1-click date links", () => {
  beforeEach(() => {
    startNavigationFeedbackMock.mockReset();
  });

  it("localizes default place labels for ca, es, and en", () => {
    expect(getDefaultPlaceLabel("ca")).toBe("Catalunya");
    expect(getDefaultPlaceLabel("es")).toBe("Cataluña");
    expect(getDefaultPlaceLabel("en")).toBe("Catalonia");
  });

  it("renders 1-click date links preserving place and search term", () => {
    render(
      <HeroProvider initialPlace="girona" initialSearchTerm="jazz">
        <DateQuickFilters />
      </HeroProvider>,
    );

    const todayLink = screen.getByRole("link", { name: "Avui" });
    expect(todayLink).toHaveAttribute(
      "href",
      buildHeroUrl("girona", "avui", "jazz"),
    );
    expect(screen.getByRole("link", { name: "Demà" })).toHaveAttribute(
      "href",
      "/girona/dema?search=jazz",
    );
    expect(
      screen.getByRole("link", { name: "Cap de setmana" }),
    ).toHaveAttribute("href", "/girona/cap-de-setmana?search=jazz");
    expect(screen.getAllByRole("link")).toHaveLength(3);

    fireEvent.click(todayLink, { metaKey: true });
    expect(startNavigationFeedbackMock).not.toHaveBeenCalled();

    fireEvent.click(todayLink);
    expect(startNavigationFeedbackMock).toHaveBeenCalledTimes(1);
  });
});

describe("HomeTerritoryHub", () => {
  it("renders dynamic territories without scope subtitles plus editorial SEO links", () => {
    const dynamicTerritories = [
      ...HOMEPAGE_TERRITORIES.slice(0, 4),
      { slug: "ripolles", label: "Ripollès", type: "region" as const },
    ];

    render(
      <HomeTerritoryHub
        locale="ca"
        withLocale={(p) => p}
        territories={dynamicTerritories}
        seoLinkSections={[
          {
            id: "today",
            title: "Avui",
            links: [{ href: "/girona/avui", label: "Avui a Girona" }],
          },
        ]}
        labels={{
          title: "Explora Catalunya per territori",
          subtitle: "Capitals i comarques amb més activitat cultural ara mateix.",
        }}
      />,
    );

    for (const territory of dynamicTerritories) {
      expect(
        screen.getByRole("link", { name: territory.label }),
      ).toHaveAttribute("href", `/${territory.slug}`);
    }

    expect(screen.queryByText("Capital")).not.toBeInTheDocument();
    expect(screen.queryByText("Comarca")).not.toBeInTheDocument();

    expect(
      screen.getByRole("link", { name: "Avui a Girona" }),
    ).toHaveAttribute("href", "/girona/avui");
  });
});
