import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import "@testing-library/jest-dom";
import type { ReactElement, ReactNode } from "react";

const mocks = vi.hoisted(() => ({
  idToken: vi.fn(),
  refreshToken: vi.fn(),
  currentUser: vi.fn(),
  fetchStats: vi.fn(),
  captureException: vi.fn(),
}));

vi.mock("@utils/auth-cookies", () => ({
  getIdTokenFromCookies: mocks.idToken,
  getRefreshTokenFromCookies: mocks.refreshToken,
}));
vi.mock("@lib/auth/session", () => ({ getCurrentUser: mocks.currentUser }));
vi.mock("@lib/api/profile-stats", () => ({ fetchProfileStats: mocks.fetchStats }));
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
    refetchUser: async () => {},
  }),
}));
vi.mock("@components/partials/RouteClientMessages", () => ({
  default: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

import ProfileStatsLayout, {
  generateMetadata,
} from "app/[locale]/perfil/me/estadistiques/layout";
import ProfileStatsGate from "app/[locale]/perfil/me/estadistiques/ProfileStatsGate";
import ProfileStatsPage from "app/[locale]/perfil/me/estadistiques/page";
import ProfileStatsEventPage from "app/[locale]/perfil/me/estadistiques/[eventId]/page";
import { buildProfileStatsFixture } from "@lib/api/profile-stats-fixtures";
import type { ProfileStatsReport } from "types/api/profile-stats";

const report = buildProfileStatsFixture("2026-12-03");
const query = (value?: string) => Promise.resolve(value ? { escenari: value } : {});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.idToken.mockResolvedValue("id-token");
  mocks.refreshToken.mockResolvedValue("refresh-token");
  mocks.currentUser.mockResolvedValue({ id: "uuid", logtoId: "owner" });
  mocks.fetchStats.mockResolvedValue(report);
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
    scenario?: string;
    withHeading?: boolean;
  }) => {
    const element = await ProfileStatsGate({
      searchParams: query(props.scenario),
      withHeading: props.withHeading,
      children: () => <p>report</p>,
    });
    return render(element as never);
  };

  it("shows the sign-in gate, and reads nothing, with neither an id_token nor a refresh token", async () => {
    mocks.idToken.mockResolvedValue(null);
    mocks.refreshToken.mockResolvedValue(null);
    await renderGate({});
    expect(screen.getByTestId("profile-stats-auth-gate")).toBeInTheDocument();
    expect(mocks.fetchStats).not.toHaveBeenCalled();
  });

  it("shows the retry state, not the sign-in gate, when the cookies exist but the user can't be verified", async () => {
    mocks.currentUser.mockResolvedValue(null);
    await renderGate({});
    expect(screen.getByTestId("profile-stats-error")).toBeInTheDocument();
    expect(screen.queryByTestId("profile-stats-auth-gate")).not.toBeInTheDocument();
    expect(mocks.fetchStats).not.toHaveBeenCalled();
  });

  it("shows the retry state for a refresh token alone, since only /api/auth/me can renew the id_token", async () => {
    mocks.idToken.mockResolvedValue(null);
    mocks.currentUser.mockResolvedValue(null);
    await renderGate({});
    expect(screen.getByTestId("profile-stats-error")).toBeInTheDocument();
    expect(screen.queryByTestId("profile-stats-auth-gate")).not.toBeInTheDocument();
    expect(mocks.fetchStats).not.toHaveBeenCalled();
  });

  it("reports a failed read and shows the retry state", async () => {
    const failure = new Error("backend down");
    mocks.fetchStats.mockRejectedValue(failure);
    await renderGate({});
    expect(screen.getByTestId("profile-stats-error")).toBeInTheDocument();
    expect(mocks.captureException).toHaveBeenCalledWith(failure);
  });

  it("renders the report for a signed-in owner", async () => {
    await renderGate({});
    expect(screen.getByText("report")).toBeInTheDocument();
  });

  it.each([
    ["its Logto id when the backend id is present", { id: "uuid", logtoId: "owner" }, "owner"],
    ["its id when enrichment failed and there is no Logto id", { id: "owner" }, "owner"],
  ])("hands the guard the account by %s", async (_label, user, expected) => {
    mocks.currentUser.mockResolvedValue(user);
    const element = (await ProfileStatsGate({
      searchParams: query(),
      children: () => <p>report</p>,
    })) as ReactElement<{ owner: string }>;
    expect(element.props.owner).toBe(expected);
  });

  it("passes a known preview scenario to the reader and ignores an unknown one", async () => {
    await renderGate({ scenario: "empty" });
    expect(mocks.fetchStats).toHaveBeenLastCalledWith("7d", "empty");
    await renderGate({ scenario: "nope" });
    expect(mocks.fetchStats).toHaveBeenLastCalledWith("7d", "default");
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

describe("detail page", () => {
  // The page is <Suspense><ProfileStatsGate>{resolve}</ProfileStatsGate></Suspense>:
  // pull the resolver out of the element tree to run it against the report.
  const resolver = (eventId: string) => {
    const page = ProfileStatsEventPage({
      params: Promise.resolve({ locale: "ca", eventId }),
      searchParams: query(),
    } as never) as ReactElement<{ children: ReactElement<{ children: unknown }> }>;
    return page.props.children.props.children as (
      stats: ProfileStatsReport,
    ) => Promise<ReactElement<{ event: { id: string }; window: unknown }>>;
  };

  it("resolves the event by its stable ID and passes only what the detail reads", async () => {
    const [event] = report.events;
    const element = await resolver(event.id)(report);
    expect(element.props.event).toBe(event);
    expect(Object.keys(element.props).sort()).toEqual(["event", "lastRefreshedAt", "window"]);
  });

  it("is not found for an event that is not in the report", async () => {
    await expect(resolver("removed-event")(report)).rejects.toThrow(
      "NEXT_HTTP_ERROR_FALLBACK;404",
    );
  });
});
