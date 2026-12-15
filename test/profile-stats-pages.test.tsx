import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import "@testing-library/jest-dom";
import type { ReactElement, ReactNode } from "react";

const mocks = vi.hoisted(() => ({
  idToken: vi.fn(),
  refreshToken: vi.fn(),
  currentUser: vi.fn(),
  read: vi.fn(),
  fetchOverview: vi.fn(),
  fetchEvent: vi.fn(),
  captureException: vi.fn(),
}));

vi.mock("@utils/auth-cookies", () => ({
  getIdTokenFromCookies: mocks.idToken,
  getRefreshTokenFromCookies: mocks.refreshToken,
}));
vi.mock("@lib/auth/session", () => ({ getCurrentUser: mocks.currentUser }));
vi.mock("@lib/api/profile-stats", () => ({
  fetchProfileStatsOverview: mocks.fetchOverview,
  fetchProfileStatsEvent: mocks.fetchEvent,
}));
vi.mock("@sentry/nextjs", () => ({ captureException: mocks.captureException }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw Object.assign(new Error("NEXT_HTTP_ERROR_FALLBACK;404"), { digest: "404" });
  },
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock("@components/hooks/useAuth", () => ({
  useAuth: () => ({
    isAuthenticated: true,
    isLoading: false,
    user: { id: "owner" },
    refetchUser: async () => ({ id: "owner" }),
  }),
}));
vi.mock("@components/partials/RouteClientMessages", () => ({
  default: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("@components/ui/account/AccountShell", () => ({
  default: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

import ProfileStatsLayout, {
  generateMetadata,
} from "app/[locale]/perfil/me/estadistiques/layout";
import ProfileStatsGate from "app/[locale]/perfil/me/estadistiques/ProfileStatsGate";
import ProfileStatsPage from "app/[locale]/perfil/me/estadistiques/page";
import ProfileStatsEventPage from "app/[locale]/perfil/me/estadistiques/[eventId]/page";
import {
  buildEventResponse,
  buildOverviewResponse,
  buildProfileStatsDataset,
} from "@lib/api/profile-stats-fixtures";

const dataset = buildProfileStatsDataset("2026-12-03");
const overview = buildOverviewResponse(dataset, { filter: "all", page: 0, size: 20 });
const query = (params: Record<string, string | string[]> = {}) =>
  Promise.resolve(params);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.idToken.mockResolvedValue("id-token");
  mocks.refreshToken.mockResolvedValue("refresh-token");
  mocks.currentUser.mockResolvedValue({ id: "uuid", logtoId: "owner" });
  mocks.read.mockResolvedValue(overview);
  mocks.fetchOverview.mockResolvedValue(overview);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("stats layout", () => {
  it("is a 404 unless the local preview flag is on", () => {
    expect(() => ProfileStatsLayout({ children: <p>page</p> })).toThrow(
      "NEXT_HTTP_ERROR_FALLBACK;404",
    );
  });

  it("renders its pages with the flag on", () => {
    vi.stubEnv("NEXT_PUBLIC_PROFILE_STATS_PREVIEW", "1");
    render(ProfileStatsLayout({ children: <p>page</p> }) as never);
    expect(screen.getByText("page")).toBeInTheDocument();
  });

  it("keeps every page below it out of search results", async () => {
    const metadata = await generateMetadata();
    expect(metadata.robots).toBe("noindex, nofollow");
    expect(metadata.title).toBe("Estadístiques");
  });
});

describe("ProfileStatsGate", () => {
  const renderGate = async (props: {
    params?: Record<string, string | string[]>;
    withHeading?: boolean;
  }) => {
    const element = await ProfileStatsGate({
      searchParams: query(props.params),
      withHeading: props.withHeading,
      read: mocks.read,
      children: () => <p>report</p>,
    });
    return render(element as never);
  };

  it("shows the sign-in gate, and reads nothing, with neither an id_token nor a refresh token", async () => {
    mocks.idToken.mockResolvedValue(null);
    mocks.refreshToken.mockResolvedValue(null);
    await renderGate({});
    expect(screen.getByTestId("profile-stats-auth-gate")).toBeInTheDocument();
    expect(mocks.read).not.toHaveBeenCalled();
  });

  it("keeps the filtered page as the sign-in destination", async () => {
    mocks.idToken.mockResolvedValue(null);
    mocks.refreshToken.mockResolvedValue(null);
    await renderGate({ params: { filtre: "passats", pagina: "2", escenari: "many" } });
    const href = screen.getByTestId("profile-stats-auth-gate").querySelector("a")?.href;
    expect(new URL(href ?? "").searchParams.get("redirect")).toBe(
      "/perfil/me/estadistiques?filtre=passats&pagina=2",
    );
  });

  it("shows the retry state, not the sign-in gate, when the cookies exist but the user can't be verified", async () => {
    mocks.currentUser.mockResolvedValue(null);
    await renderGate({});
    expect(screen.getByTestId("profile-stats-error")).toBeInTheDocument();
    expect(screen.queryByTestId("profile-stats-auth-gate")).not.toBeInTheDocument();
    expect(mocks.read).not.toHaveBeenCalled();
  });

  it("shows the retry state for a refresh token alone, since only /api/auth/me can renew the id_token", async () => {
    mocks.idToken.mockResolvedValue(null);
    mocks.currentUser.mockResolvedValue(null);
    await renderGate({});
    expect(screen.getByTestId("profile-stats-error")).toBeInTheDocument();
    expect(screen.queryByTestId("profile-stats-auth-gate")).not.toBeInTheDocument();
    expect(mocks.read).not.toHaveBeenCalled();
  });

  it("reports a failed read and shows the retry state", async () => {
    const failure = new Error("backend down");
    mocks.read.mockRejectedValue(failure);
    await renderGate({});
    expect(screen.getByTestId("profile-stats-error")).toBeInTheDocument();
    expect(mocks.captureException).toHaveBeenCalledWith(failure);
  });

  it("is a 404 when the read finds nothing", async () => {
    mocks.read.mockResolvedValue(null);
    await expect(renderGate({})).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
  });

  it("renders the data for a signed-in owner, with the view and the username", async () => {
    mocks.currentUser.mockResolvedValue({ id: "uuid", logtoId: "owner", username: "sala-apolo" });
    const children = vi.fn(() => <p>report</p>);
    render(
      (await ProfileStatsGate({
        searchParams: query({ filtre: "passats", pagina: "2" }),
        read: mocks.read,
        children,
      })) as never,
    );
    expect(screen.getByText("report")).toBeInTheDocument();
    expect(children).toHaveBeenCalledWith(overview, {
      view: { period: "7d", filter: "past", page: 2 },
      username: "sala-apolo",
    });
  });

  it.each([
    ["its Logto id when the backend id is present", { id: "uuid", logtoId: "owner" }, "owner"],
    ["its id when enrichment failed and there is no Logto id", { id: "owner" }, "owner"],
  ])("hands the guard the account by %s", async (_label, user, expected) => {
    mocks.currentUser.mockResolvedValue(user);
    const element = (await ProfileStatsGate({
      searchParams: query(),
      read: mocks.read,
      children: () => <p>report</p>,
    })) as ReactElement<{ owner: string }>;
    expect(element.props.owner).toBe(expected);
  });

  it("passes the view and a known preview scenario to the read, and ignores an unknown one", async () => {
    vi.stubEnv("NEXT_PUBLIC_PROFILE_STATS_PREVIEW", "1");
    await renderGate({ params: { escenari: "many", filtre: "propers" } });
    expect(mocks.read).toHaveBeenLastCalledWith({
      view: { period: "7d", filter: "upcoming", page: 1, scenario: "many" },
      scenario: "many",
    });
    await renderGate({ params: { escenari: "nope", pagina: ["3", "4"] } });
    expect(mocks.read).toHaveBeenLastCalledWith({
      view: { period: "7d", filter: "all", page: 3 },
      scenario: "default",
    });
  });

  it("adds the page title to the sign-in and error states on request", async () => {
    mocks.idToken.mockResolvedValue(null);
    mocks.refreshToken.mockResolvedValue(null);
    await renderGate({ withHeading: true });
    expect(screen.getByRole("heading", { level: 1, name: "Estadístiques" })).toBeInTheDocument();
  });
});

describe("loading fallbacks", () => {
  // The reader never answers, so the gate stays suspended and the page's own
  // Suspense fallback is what a visitor sees first.
  beforeEach(() => {
    mocks.idToken.mockReturnValue(new Promise(() => {}));
  });

  const fulfilled = <T,>(value: T): Promise<T> =>
    Object.assign(Promise.resolve(value), { status: "fulfilled", value });

  it("overview shows its title and the overview skeleton, without a second title block", async () => {
    const html = renderToString(
      await ProfileStatsPage({
        params: fulfilled({ locale: "ca" }),
        searchParams: fulfilled({}),
      } as never),
    );
    expect(html).toContain('data-variant="overview"');
    expect(html.match(/<h1/g)).toHaveLength(1);
  });

  it("detail shows the detail skeleton, which has its own title block", () => {
    const html = renderToString(
      ProfileStatsEventPage({
        params: fulfilled({ locale: "ca", eventId: "abc" }),
        searchParams: fulfilled({}),
      } as never),
    );
    expect(html).toContain('data-variant="detail"');
    expect(html).not.toContain("<h1");
  });
});

describe("pages read through the API layer", () => {
  const gateProps = (element: ReactElement) =>
    (element as ReactElement<{ children: ReactElement<{
      getReturnHref: (view: { period: "7d"; filter: "upcoming"; page: number }) => Promise<string>;
      read: (query: unknown) => Promise<unknown>;
      children: (data: unknown, context: unknown) => ReactElement<Record<string, unknown>>;
    }> }>).props.children.props;

  it("reads the overview page of the view the URL asks for", async () => {
    const { read } = gateProps(
      (await ProfileStatsPage({ searchParams: query() } as never)).props.children[1],
    );
    const view = { period: "7d", filter: "past", page: 2 };
    await read({ view, scenario: "many" });
    expect(mocks.fetchOverview).toHaveBeenCalledWith(view, "many");
  });

  it("reads the event by its stable ID, not from a list", async () => {
    mocks.fetchEvent.mockResolvedValue(buildEventResponse(dataset, dataset.events[0].id));
    const { read, children, getReturnHref } = gateProps(
      ProfileStatsEventPage({
        params: Promise.resolve({ locale: "ca", eventId: dataset.events[0].id }),
        searchParams: query(),
      } as never),
    );
    const view = { period: "7d", filter: "upcoming", page: 2 } as const;
    const response = await read({ view, scenario: "default" });
    expect(mocks.fetchEvent).toHaveBeenCalledWith(dataset.events[0].id, "7d", "default");
    const element = children(response, { view, username: "x" });
    expect(Object.keys(element.props).sort()).toEqual(["event", "lastRefreshedAt", "view", "window"]);
    expect(element.props.view).toBe(view);
    expect(await getReturnHref(view)).toBe(
      `/perfil/me/estadistiques/${dataset.events[0].id}?filtre=propers&pagina=2`,
    );
  });
});
