import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom";
import type { ReactNode } from "react";
import type { EventSummaryResponseDTO } from "types/api/event";
import type { MyEventsRowLabels } from "types/props";

const mocks = vi.hoisted(() => ({
  idToken: vi.fn(),
  refreshToken: vi.fn(),
  currentUser: vi.fn(),
  fetchEventsResult: vi.fn(),
  redirect: vi.fn(),
  captureException: vi.fn(),
}));

vi.mock("@utils/auth-cookies", () => ({
  getIdTokenFromCookies: mocks.idToken,
  getRefreshTokenFromCookies: mocks.refreshToken,
}));
vi.mock("@lib/auth/session", () => ({
  getCurrentUser: mocks.currentUser,
}));
vi.mock("@lib/api/profiles", () => ({
  fetchUserEventsResult: mocks.fetchEventsResult,
}));
vi.mock("@sentry/nextjs", () => ({
  captureException: mocks.captureException,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock("@i18n/routing", () => ({
  Link: ({
    children,
    href,
    ...props
  }: { children: ReactNode; href: string } & Record<string, unknown>) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
  redirect: (...args: unknown[]) => {
    mocks.redirect(...args);
    throw Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT" });
  },
}));
vi.mock("@components/hooks/useAuth", () => ({
  useAuth: () => ({
    isAuthenticated: true,
    isLoading: false,
    user: { id: "owner-1", username: "sala-apolo", profileCompleted: true },
    refetchUser: async () => ({ id: "owner-1" }),
  }),
}));

import MyEventsRow from "@components/ui/account/MyEventsRow";
import MyEventsCatalog from "@components/ui/account/MyEventsCatalog";
import MyEventsGate from "app/[locale]/perfil/me/actes/MyEventsGate";

const ROW_LABELS: MyEventsRowLabels = {
  dateLabel: "Data",
  updatedLabel: "Actualitzat",
  promote: "Destaca'l",
  promoted: "Destacat",
  edit: "Edita",
  stats: "Estadístiques",
  view: "Veure l'acte",
};

function makeEvent(overrides: Partial<EventSummaryResponseDTO> = {}): EventSummaryResponseDTO {
  return {
    id: "evt-1",
    hash: "h1",
    slug: "concert-de-jazz",
    title: "Concert de Jazz",
    isPromoted: false,
    url: null,
    description: "Nit de jazz.",
    imageUrl: null,
    startDate: "2026-12-20",
    startTime: "20:00",
    endDate: null,
    endTime: null,
    location: "Sala Apolo",
    visits: 42,
    origin: "MANUAL",
    city: {
      id: 1,
      name: "Barcelona",
      slug: "barcelona",
      latitude: 41.38,
      longitude: 2.17,
      postalCode: "08001",
      rssFeed: null,
      enabled: true,
    },
    categories: [],
    updatedAt: "2026-12-10T10:00:00Z",
    ...overrides,
  };
}

describe("MyEventsRow", () => {
  it("renders promote, edit, stats, and view actions for upcoming events", () => {
    render(
      <MyEventsRow
        event={makeEvent()}
        status="upcoming"
        locale="ca"
        showStats
        labels={ROW_LABELS}
      />,
    );
    const row = screen.getByTestId("my-events-row");
    expect(within(row).getByText("Concert de Jazz")).toBeInTheDocument();
    expect(within(row).getByText("Barcelona")).toBeInTheDocument();
    expect(within(row).getByTestId("my-events-promote-link")).toHaveAttribute(
      "href",
      "/e/concert-de-jazz/promote",
    );
    expect(within(row).getByTestId("my-events-edit-link")).toHaveAttribute(
      "href",
      "/e/concert-de-jazz/edita",
    );
    expect(within(row).getByTestId("my-events-stats-link")).toHaveAttribute(
      "href",
      "/perfil/me/estadistiques/evt-1",
    );
    expect(within(row).getByTestId("my-events-view-link")).toHaveAttribute(
      "href",
      "/e/concert-de-jazz",
    );
  });

  it("renders Destacat once as a promote link on upcoming promoted rows", () => {
    render(
      <MyEventsRow
        event={makeEvent({ isPromoted: true })}
        status="upcoming"
        locale="ca"
        showStats={false}
        labels={ROW_LABELS}
      />,
    );
    expect(screen.getAllByText("Destacat")).toHaveLength(1);
    expect(screen.getByTestId("my-events-promote-link")).toHaveAttribute(
      "href",
      "/e/concert-de-jazz/promote",
    );
  });

  it("hides Promote on past events and hides Stats when preview flag is off", () => {
    render(
      <MyEventsRow
        event={makeEvent({ isPromoted: true, updatedAt: "not-a-date" })}
        status="past"
        locale="ca"
        showStats={false}
        labels={ROW_LABELS}
      />,
    );
    expect(screen.queryByTestId("my-events-promote-link")).not.toBeInTheDocument();
    expect(screen.queryByTestId("my-events-stats-link")).not.toBeInTheDocument();
    expect(screen.queryByText("Actualitzat")).not.toBeInTheDocument();
    expect(screen.getByText("Destacat")).toBeInTheDocument();
  });
});

describe("MyEventsCatalog", () => {
  it("offers favorites link without duplicating header publish CTA when upcoming and past are empty", async () => {
    const element = await MyEventsCatalog({
      events: [],
      status: "upcoming",
      username: "alba",
      hasMore: false,
      pageSize: 20,
      upcomingCount: 0,
      pastCount: 0,
      showStats: false,
    });
    render(element);
    const empty = screen.getByTestId("my-events-empty");
    expect(within(empty).queryByRole("link", { name: /Publica un acte/ })).not.toBeInTheDocument();
    expect(within(empty).getByRole("link", { name: "Ves als teus preferits" })).toHaveAttribute(
      "href",
      "/preferits",
    );
  });

  it("offers a link to past events when upcoming is empty but past events exist", async () => {
    const element = await MyEventsCatalog({
      events: [],
      status: "upcoming",
      username: "alba",
      hasMore: false,
      pageSize: 20,
      upcomingCount: 0,
      pastCount: 4,
      showStats: false,
    });
    render(element);
    const empty = screen.getByTestId("my-events-empty");
    expect(within(empty).getByRole("link", { name: "Veure els actes passats" })).toHaveAttribute(
      "href",
      "/perfil/me/actes/passats",
    );
  });
});

describe("MyEventsGate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.idToken.mockResolvedValue("id-tok");
    mocks.refreshToken.mockResolvedValue("ref-tok");
    mocks.currentUser.mockResolvedValue({
      id: "owner-1",
      username: "sala-apolo",
      profileCompleted: true,
    });
    mocks.fetchEventsResult.mockImplementation(
      (_username: string, _page: number, _size: number, status: string) =>
        Promise.resolve({
          data: {
            content: status === "upcoming" ? [makeEvent()] : [],
            currentPage: 0,
            pageSize: status === "upcoming" ? 20 : 1,
            totalElements: status === "upcoming" ? 1 : 2,
            totalPages: 1,
            last: true,
          },
          error: null,
          status: 200,
        }),
    );
  });

  it("shows sign-in gate with return URL for anonymous visitors", async () => {
    mocks.idToken.mockResolvedValue(null);
    mocks.refreshToken.mockResolvedValue(null);
    const element = await MyEventsGate({ status: "upcoming" });
    render(element);
    const gate = screen.getByTestId("my-events-auth-gate");
    expect(within(gate).getByRole("link")).toHaveAttribute(
      "href",
      "/iniciar-sessio?redirect=%2Fperfil%2Fme%2Factes",
    );
  });

  it("redirects incomplete profiles to /perfil/edita", async () => {
    mocks.currentUser.mockResolvedValue({
      id: "owner-1",
      username: "user-1234",
      profileCompleted: false,
    });
    await expect(MyEventsGate({ status: "upcoming" })).rejects.toThrow("NEXT_REDIRECT");
    expect(mocks.redirect).toHaveBeenCalledWith({
      href: "/perfil/edita?redirect=%2Fperfil%2Fme%2Factes",
      locale: "ca",
    });
  });

  it("renders error state instead of empty catalog when backend fetch fails", async () => {
    mocks.fetchEventsResult.mockResolvedValue({
      data: null,
      error: new Error("502"),
      status: 502,
    });
    const element = await MyEventsGate({ status: "upcoming" });
    render(element);
    expect(screen.getByTestId("my-events-error")).toBeInTheDocument();
  });
});
