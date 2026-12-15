import { Activity, type ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom";

type TestAccount = {
  id?: string;
  logtoId?: string;
  name?: string;
  username?: string;
  avatarUrl?: string;
  profileCompleted?: boolean;
  profileEnrichmentFailed?: "auth";
};
type TestAuth = {
  isAuthenticated: boolean;
  isLoading: boolean;
  user?: TestAccount | null;
  refetchUser?: () => Promise<TestAccount | null | "unverified">;
};
let auth: TestAuth = { isAuthenticated: true, isLoading: false };
const refresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));
vi.mock("@components/hooks/useAuth", () => ({ useAuth: () => auth }));

import ProfileStatsOverview from "@components/ui/profile-stats/ProfileStatsOverview";
import ProfileStatsDetail from "@components/ui/profile-stats/ProfileStatsDetail";
import ProfileStatsSessionGuard from "@components/ui/profile-stats/ProfileStatsSessionGuard";
import ProfileStatsSidebar from "@components/ui/profile-stats/ProfileStatsSidebar";
import ProfileStatsError from "@components/ui/profile-stats/ProfileStatsError";
import ProfileStatsEntry from "@components/ui/profile/ProfileStatsEntry";
import {
  buildOverviewResponse,
  buildProfileStatsDataset,
} from "@lib/api/profile-stats-fixtures";
import type { ProfileStatsView } from "types/profile-stats";

const dataset = buildProfileStatsDataset("2026-12-03");
const [jazz, cinema, nadal, fira, expo] = dataset.events;
const defaultView: ProfileStatsView = { period: "7d", filter: "all", page: 1 };

// What the page hands the overview: the backend's answer for this view.
const overviewOf = (
  data: typeof dataset,
  view: ProfileStatsView = defaultView,
  size = 20,
) =>
  buildOverviewResponse(data, {
    filter: view.filter,
    page: view.page - 1,
    size,
  });
const renderOverview = (
  view: ProfileStatsView = defaultView,
  {
    data = dataset,
    size = 20,
    username = "sala-apolo",
  }: { data?: typeof dataset; size?: number; username?: string | null } = {},
) =>
  render(
    <ProfileStatsOverview
      overview={overviewOf(data, view, size)}
      view={view}
      username={username}
    />,
  );

const detailProps = (event: typeof jazz) => ({
  window: dataset.window,
  lastRefreshedAt: dataset.lastRefreshedAt,
  event,
  view: defaultView,
});

beforeEach(() => {
  Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
  auth = { isAuthenticated: true, isLoading: false };
  vi.clearAllMocks();
});

describe("ProfileStatsOverview", () => {
  it("shows the three metrics, the reporting dates and the last update", () => {
    renderOverview();
    const summary = screen.getByRole("region", { name: "Tots els teus actes" });
    expect(within(summary).getByText("Vistes registrades")).toBeInTheDocument();
    expect(within(summary).getByText("Clics registrats al web")).toBeInTheDocument();
    expect(within(summary).getByText("Favorits actuals")).toBeInTheDocument();
    expect(within(summary).getByText("Ara")).toBeInTheDocument();
    expect(within(summary).getByText("7 dies")).toBeInTheDocument();
    expect(summary).not.toHaveTextContent(/Dades del/);
    expect(summary).toHaveTextContent(
      "Vistes i clics registrats del 23 al 29 de novembre. Actualitzat el 3 de desembre.",
    );
  });

  it("reads the update day in Madrid time, not UTC", () => {
    renderOverview(defaultView, {
      data: { ...dataset, lastRefreshedAt: "2026-12-02T23:30:00.000Z" },
    });
    expect(screen.getByText(/Actualitzat el 3 de desembre\./)).toBeInTheDocument();
  });

  it("links back to the owner's profile", () => {
    renderOverview();
    expect(screen.getByRole("link", { name: /Torna al perfil/ })).toHaveAttribute(
      "href",
      "/perfil/sala-apolo",
    );
  });

  it("leaves the profile link out when the session has no username", () => {
    renderOverview(defaultView, { username: null });
    expect(screen.queryByRole("link", { name: /Torna al perfil/ })).not.toBeInTheDocument();
  });

  it("shows each filter as a link with its count, in the site's tab style", () => {
    renderOverview();
    for (const [name, href] of [
      ["5 Tots", "/perfil/me/estadistiques"],
      ["3 Propers", "/perfil/me/estadistiques?filtre=propers"],
      ["2 Passats", "/perfil/me/estadistiques?filtre=passats"],
    ]) {
      const tab = screen.getByRole("link", { name });
      expect(tab).toHaveClass("border-b-2");
      expect(tab).toHaveAttribute("href", href);
    }
    expect(screen.getByRole("link", { name: "5 Tots" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "3 Propers" })).not.toHaveAttribute("aria-current");
  });

  it("sends a filter change back to the first page", () => {
    renderOverview({ ...defaultView, page: 2 }, { data: buildProfileStatsDataset("2026-12-03", "many") });
    expect(screen.getByRole("link", { name: /Passats/ })).toHaveAttribute(
      "href",
      "/perfil/me/estadistiques?filtre=passats",
    );
  });

  it("keeps the totals and the counts when the list filter changes", () => {
    renderOverview({ ...defaultView, filter: "past" });
    const summary = screen.getByRole("region", { name: "Tots els teus actes" });
    expect(within(summary).getByText("83")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "5 Tots" })).toBeInTheDocument();
    const rows = screen
      .getAllByRole("link")
      .filter((link) => link.getAttribute("href")?.includes("/estadistiques/"));
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining(fira.title),
      expect.stringContaining(expo.title),
    ]);
  });

  it("links each row to its event ID and carries the filter and the page", () => {
    renderOverview({ ...defaultView, filter: "upcoming" });
    expect(
      screen.getByRole("link", { name: new RegExp(cinema.title) }),
    ).toHaveAttribute(
      "href",
      `/perfil/me/estadistiques/${cinema.id}?filtre=propers`,
    );
  });

  it("tells recorded zero, partial, pending and missing data apart", () => {
    renderOverview();
    const row = (event: typeof jazz) =>
      screen.getByRole("link", { name: new RegExp(event.title) });
    expect(row(cinema)).toHaveTextContent("0 registrats");
    expect(row(fira)).toHaveTextContent("Dades parcials");
    expect(row(nadal)).toHaveTextContent("Dades pendents");
    expect(row(expo)).toHaveTextContent("Sense dades");
    expect(row(jazz)).not.toHaveTextContent("Dades parcials");
  });

  it("shows the later coverage start of an event", () => {
    renderOverview();
    expect(
      screen.getByRole("link", { name: new RegExp(fira.title) }),
    ).toHaveTextContent(
      "Les estadístiques d'aquest acte estan disponibles a partir del 26 de novembre.",
    );
  });

  it("shows the shared illustrated empty state when the account has no events", () => {
    renderOverview(defaultView, { data: buildProfileStatsDataset("2026-12-03", "empty") });
    expect(screen.getByTestId("no-events-found")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Torna al perfil/ })).toBeInTheDocument();
    expect(screen.getByText("Encara no has publicat cap acte")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Afegeix un esdeveniment" })).toHaveAttribute(
      "href",
      "/publica",
    );
  });

  it("gives each row a thumbnail: the initial letter when the event has no image", () => {
    renderOverview();
    const cinemaRow = screen.getByRole("link", { name: new RegExp(cinema.title) });
    expect(within(cinemaRow).getByText("C")).toBeInTheDocument();
    const jazzRow = screen.getByRole("link", { name: new RegExp(jazz.title.slice(0, 20)) });
    expect(within(jazzRow).queryByText("N")).not.toBeInTheDocument();
  });

  it("uses a status pill in the tiles and light text in a row", () => {
    render(<ProfileStatsDetail {...detailProps(nadal)} />);
    expect(screen.getAllByText("Dades pendents")[0]).toHaveClass("badge-default");
    cleanup();
    renderOverview();
    const row = screen.getByRole("link", { name: new RegExp(nadal.title) });
    expect(within(row).getAllByText("Dades pendents")[0]).not.toHaveClass("badge-default");
  });

  it("keeps non-complete metric statuses visually distinct from complete figures", () => {
    renderOverview();
    const jazzRow = screen.getByRole("link", { name: new RegExp(jazz.title.slice(0, 20)) });
    const completeValue = within(jazzRow).getByText("44");
    expect(completeValue).toHaveClass("heading-4", "text-foreground-strong");

    const firaRow = screen.getByRole("link", { name: new RegExp(fira.title) });
    const partialValue = within(firaRow).getByText("21");
    expect(partialValue).not.toHaveClass("heading-4");
    expect(within(firaRow).getAllByText("Dades parcials")[0]).toHaveClass("text-warning-dark");

    const nadalRow = screen.getByRole("link", { name: new RegExp(nadal.title) });
    expect(within(nadalRow).getAllByText("Dades pendents")[0].parentElement).toHaveClass(
      "text-muted-foreground",
    );

    const expoRow = screen.getByRole("link", { name: new RegExp(expo.title) });
    expect(within(expoRow).getAllByText("Sense dades")[0]).toHaveClass(
      "body-small",
      "text-muted-foreground",
    );

    const cinemaRow = screen.getByRole("link", { name: new RegExp(cinema.title) });
    expect(within(cinemaRow).getByText("0 registrats")).not.toHaveClass("heading-4");

    cleanup();
    render(<ProfileStatsDetail {...detailProps(fira)} />);
    expect(screen.getAllByText("Dades parcials")[0]).toHaveClass(
      "badge-default",
      "text-warning-dark",
    );
  });

  it("keeps the filters when a filter has no events", () => {
    const onlyUpcoming = { ...dataset, events: [jazz, cinema, nadal] };
    renderOverview({ ...defaultView, filter: "past" }, { data: onlyUpcoming });
    expect(screen.getByText("Cap acte en aquest filtre")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "3 Tots" })).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Paginació dels actes" })).not.toBeInTheDocument();
  });
});

describe("ProfileStatsOverview pages", () => {
  const many = buildProfileStatsDataset("2026-12-03", "many");
  const pager = () => screen.queryByRole("navigation", { name: "Paginació dels actes" });

  it("shows no pager when everything fits on one page", () => {
    renderOverview();
    expect(pager()).not.toBeInTheDocument();
  });

  it("lists one page of rows and a pager that only goes forward on the first page", () => {
    renderOverview(defaultView, { data: many });
    expect(
      screen.getAllByRole("link").filter((l) => l.getAttribute("href")?.includes("/estadistiques/")),
    ).toHaveLength(20);
    expect(within(pager()!).getByText("Pàgina 1 de 3")).toBeInTheDocument();
    expect(within(pager()!).queryByRole("link", { name: "Anterior" })).not.toBeInTheDocument();
    expect(within(pager()!).getByRole("link", { name: "Següent" })).toHaveAttribute(
      "href",
      "/perfil/me/estadistiques?pagina=2",
    );
  });

  it("goes both ways in the middle and keeps the filter", () => {
    renderOverview({ ...defaultView, filter: "upcoming", page: 2 }, { data: many, size: 10 });
    const nav = pager()!;
    expect(within(nav).getByRole("link", { name: "Anterior" })).toHaveAttribute(
      "href",
      "/perfil/me/estadistiques?filtre=propers",
    );
    expect(within(nav).getByRole("link", { name: "Següent" })).toHaveAttribute(
      "href",
      "/perfil/me/estadistiques?filtre=propers&pagina=3",
    );
  });

  it("only goes back on the last page", () => {
    renderOverview({ ...defaultView, page: 3 }, { data: many });
    expect(within(pager()!).queryByRole("link", { name: "Següent" })).not.toBeInTheDocument();
    expect(within(pager()!).getByRole("link", { name: "Anterior" })).toBeInTheDocument();
  });

  it("carries the page into a row link, so Back and reload return to it", () => {
    renderOverview({ ...defaultView, page: 2 }, { data: many });
    const [row] = screen
      .getAllByRole("link")
      .filter((l) => l.getAttribute("href")?.includes("/estadistiques/"));
    expect(row.getAttribute("href")).toMatch(/\?pagina=2$/);
  });

  it("explains a page past the last one and sends back to the last real page", () => {
    renderOverview({ ...defaultView, page: 9 }, { data: many });
    expect(screen.getByText("Aquesta pàgina no té actes")).toBeInTheDocument();
    expect(within(pager()!).getByRole("link", { name: "Anterior" })).toHaveAttribute(
      "href",
      "/perfil/me/estadistiques?pagina=3",
    );
  });
});

describe("ProfileStatsOverview past the last page", () => {
  const pager = () => screen.getByRole("navigation", { name: "Paginació dels actes" });

  it("still offers a way back when the filter has a single page", () => {
    renderOverview({ ...defaultView, filter: "past", page: 2 });
    expect(within(pager()).getByRole("link", { name: "Anterior" })).toHaveAttribute(
      "href",
      "/perfil/me/estadistiques?filtre=passats",
    );
    expect(within(pager()).queryByText(/Pàgina/)).not.toBeInTheDocument();
  });

  it("never links to page 0 when the filter has no events at all", () => {
    const onlyUpcoming = { ...dataset, events: [jazz, cinema, nadal] };
    renderOverview({ ...defaultView, filter: "past", page: 3 }, { data: onlyUpcoming });
    const href = within(pager()).getByRole("link", { name: "Anterior" }).getAttribute("href");
    expect(href).toBe("/perfil/me/estadistiques?filtre=passats");
  });
});

describe("ProfileStatsDetail", () => {
  it("goes back to the overview with the same filter and page", () => {
    render(
      <ProfileStatsDetail
        {...detailProps(fira)}
        view={{ period: "7d", filter: "past", page: 2 }}
      />,
    );
    expect(screen.getByRole("link", { name: /Torna al resum/ })).toHaveAttribute(
      "href",
      "/perfil/me/estadistiques?filtre=passats&pagina=2",
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(fira.title);
  });

  it("gives the dates of partial data with a verified interval", () => {
    render(<ProfileStatsDetail {...detailProps(fira)} />);
    expect(screen.getAllByText(/Dades del 26 al 29 de novembre/)).toHaveLength(2);
    expect(screen.getAllByText("Dades parcials")).toHaveLength(2);
  });

  it("links to the public event page", () => {
    render(<ProfileStatsDetail {...detailProps(cinema)} />);
    expect(screen.getByRole("link", { name: "Veure l'acte" })).toHaveAttribute(
      "href",
      `/e/${cinema.slug}`,
    );
  });

  it("leaves the public page link out when the event has no slug", () => {
    render(<ProfileStatsDetail {...detailProps({ ...cinema, slug: null })} />);
    expect(screen.queryByRole("link", { name: "Veure l'acte" })).not.toBeInTheDocument();
  });

  it("explains missing data of an old event", () => {
    render(<ProfileStatsDetail {...detailProps(expo)} />);
    expect(screen.getAllByText("Sense dades")).toHaveLength(2);
  });
});

describe("ProfileStatsSessionGuard", () => {
  // A new element each time: the mocked useAuth isn't React state, so the same
  // element object would skip the re-render.
  const guarded = (owner = "A") => (
    <ProfileStatsSessionGuard owner={owner}>
      <p>private</p>
    </ProfileStatsSessionGuard>
  );
  const hidden = () => screen.getByText("private").parentElement;
  const gate = () => screen.queryByTestId("profile-stats-auth-gate");

  // Each /api/auth/me answer moves the shared store, as the real refetch does.
  const store = (
    initial: TestAccount | null,
    ...answers: (TestAccount | null | "unverified")[]
  ) => {
    const queue = [...answers];
    const refetchUser = vi.fn(async () => {
      const next = (queue.length > 1 ? queue.shift() : queue[0]) ?? null;
      if (next === "unverified") return next;
      auth = { ...auth, user: next, isAuthenticated: !!next };
      return next;
    });
    auth = { isAuthenticated: !!initial, isLoading: false, user: initial, refetchUser };
    return refetchUser;
  };
  const settle = async (
    refetchUser: ReturnType<typeof vi.fn>,
    times: number,
    rerender: (ui: ReactElement) => void,
    ui: () => ReactElement,
  ) => {
    await waitFor(() => expect(refetchUser).toHaveReturnedTimes(times));
    rerender(ui());
  };

  it("keeps the report invisible until the check ends, then shows it for its owner", async () => {
    const refetchUser = store({ id: "A" }, { id: "A" });
    const { rerender } = render(guarded());
    expect(hidden()).toHaveClass("invisible");
    await settle(refetchUser, 1, rerender, guarded);
    expect(hidden()).not.toHaveClass("invisible");
  });

  it("offers Retry, not the sign-in prompt, when the check cannot finish, and shows the report after a good retry", async () => {
    const refetchUser = store({ id: "A" }, "unverified", { id: "A" });
    const { rerender } = render(guarded());
    await settle(refetchUser, 1, rerender, guarded);
    expect(screen.getByTestId("profile-stats-error")).toBeInTheDocument();
    expect(screen.queryByText("private")).not.toBeInTheDocument();
    expect(gate()).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Torna-ho a provar" }));
    await settle(refetchUser, 2, rerender, guarded);
    expect(hidden()).not.toHaveClass("invisible");
  });

  it("keeps the Retry card on screen while the retry is checking", async () => {
    let release!: (account: TestAccount) => void;
    const refetchUser = vi
      .fn()
      .mockResolvedValueOnce("unverified")
      .mockImplementationOnce(() => new Promise((resolve) => (release = resolve)));
    auth = { isAuthenticated: true, isLoading: false, user: { id: "A" }, refetchUser };
    const { rerender } = render(guarded());
    await waitFor(() => expect(screen.getByTestId("profile-stats-error")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Torna-ho a provar" }));
    await waitFor(() => expect(refetchUser).toHaveBeenCalledTimes(2));
    expect(screen.getByTestId("profile-stats-error")).toBeInTheDocument();

    await act(async () => release({ id: "A" }));
    rerender(guarded());
    expect(screen.queryByTestId("profile-stats-error")).not.toBeInTheDocument();
    expect(hidden()).not.toHaveClass("invisible");
  });

  it("matches the account by its Logto id when the backend id is present", async () => {
    const refetchUser = store({ id: "uuid", logtoId: "A" }, { id: "uuid", logtoId: "A" });
    const { rerender } = render(guarded());
    await settle(refetchUser, 1, rerender, guarded);
    expect(hidden()).not.toHaveClass("invisible");
  });

  it("shows the report once the first check confirms its owner, with auth still hydrating", async () => {
    const refetchUser = store(null, { id: "uuid", logtoId: "A" });
    auth = { ...auth, isLoading: true };
    const { rerender } = render(guarded());
    expect(hidden()).toHaveClass("invisible");
    await settle(refetchUser, 1, rerender, guarded);
    expect(hidden()).not.toHaveClass("invisible");
    expect(gate()).not.toBeInTheDocument();
  });

  it("shows the sign-in gate when auth was still hydrating and ends signed out", async () => {
    const refetchUser = store(null, null);
    auth = { ...auth, isLoading: true };
    const { rerender } = render(guarded());
    await settle(refetchUser, 1, rerender, guarded);
    expect(gate()).toBeInTheDocument();
  });

  it("shows the sign-in gate when the session ended while the report was cached", async () => {
    const refetchUser = store({ id: "A" }, null);
    const { rerender } = render(guarded());
    await settle(refetchUser, 1, rerender, guarded);
    expect(screen.queryByText("private")).not.toBeInTheDocument();
    expect(gate()).toBeInTheDocument();
  });

  it("never shows one account's report to another account", async () => {
    const refetchUser = store({ id: "A" }, { id: "B" });
    const { rerender } = render(guarded());
    await settle(refetchUser, 1, rerender, guarded);
    expect(screen.queryByText("private")).not.toBeInTheDocument();
    expect(gate()).toBeInTheDocument();
  });

  it("keeps hiding it on every later return, after another page moved the store to B", async () => {
    const refetchUser = store({ id: "A" }, { id: "B" });
    const page = (mode: "visible" | "hidden") => (
      <Activity mode={mode}>{guarded("A")}</Activity>
    );
    const { rerender } = render(page("visible"));
    await settle(refetchUser, 1, rerender, () => page("visible"));
    expect(gate()).toBeInTheDocument();

    rerender(page("hidden"));
    expect(auth.user).toEqual({ id: "B" });
    rerender(page("visible"));
    await settle(refetchUser, 2, rerender, () => page("visible"));
    expect(screen.queryByText("private")).not.toBeInTheDocument();
    expect(gate()).toBeInTheDocument();
  });

  it("shows a report freshly rendered for B while the client store still holds A", async () => {
    const refetchUser = store({ id: "A" }, { id: "B" });
    const { rerender } = render(guarded("B"));
    await settle(refetchUser, 1, rerender, () => guarded("B"));
    expect(hidden()).not.toHaveClass("invisible");
    expect(gate()).not.toBeInTheDocument();
  });

  it("checks again when its tab returns to the foreground, and hides the report meanwhile", async () => {
    const refetchUser = store({ id: "A" }, { id: "A" }, { id: "B" });
    const { rerender } = render(guarded());
    await settle(refetchUser, 1, rerender, guarded);
    expect(hidden()).not.toHaveClass("invisible");

    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(refetchUser).toHaveBeenCalledTimes(2);
    expect(hidden()).toHaveClass("invisible");

    await settle(refetchUser, 2, rerender, guarded);
    expect(screen.queryByText("private")).not.toBeInTheDocument();
    expect(gate()).toBeInTheDocument();
  });

  it("does not check while the tab is going to the background", async () => {
    const refetchUser = store({ id: "A" }, { id: "A" });
    const { rerender } = render(guarded());
    await settle(refetchUser, 1, rerender, guarded);

    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(refetchUser).toHaveBeenCalledTimes(1);
    expect(hidden()).toHaveClass("invisible");
  });

  it("hides before the browser caches the page and checks the session on restore", async () => {
    const refetchUser = store({ id: "A" }, { id: "A" }, { id: "B" });
    const { rerender } = render(guarded());
    await settle(refetchUser, 1, rerender, guarded);

    act(() => window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true })));
    expect(hidden()).toHaveClass("invisible");

    act(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
    expect(hidden()).toHaveClass("invisible");
    await settle(refetchUser, 2, rerender, guarded);
    expect(gate()).toBeInTheDocument();
  });

  it("checks again when Back shows the same hidden instance", async () => {
    const refetchUser = store({ id: "A" }, { id: "A" }, null);
    const page = (mode: "visible" | "hidden") => (
      <Activity mode={mode}>{guarded()}</Activity>
    );
    const { rerender } = render(page("visible"));
    await settle(refetchUser, 1, rerender, () => page("visible"));
    expect(hidden()).not.toHaveClass("invisible");

    rerender(page("hidden"));
    rerender(page("visible"));
    expect(refetchUser).toHaveBeenCalledTimes(2);
    expect(hidden()).toHaveClass("invisible");

    await settle(refetchUser, 2, rerender, () => page("visible"));
    expect(screen.queryByText("private")).not.toBeInTheDocument();
    expect(gate()).toBeInTheDocument();
  });
});

describe("ProfileStatsError", () => {
  it("renews the session through /api/auth/me, then refreshes the route", async () => {
    const order: string[] = [];
    auth = {
      isAuthenticated: true,
      isLoading: false,
      refetchUser: vi.fn(async () => {
        order.push("refetchUser");
        return null;
      }),
    };
    refresh.mockImplementation(() => order.push("refresh"));
    render(<ProfileStatsError />);
    fireEvent.click(screen.getByRole("button", { name: "Torna-ho a provar" }));
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(order).toEqual(["refetchUser", "refresh"]);
  });
});

describe("ProfileStatsEntry", () => {
  it("renders nothing while the session is still loading", () => {
    auth = { isAuthenticated: false, isLoading: true };
    render(<ProfileStatsEntry username="sala-apolo" />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("shows to the owner only", () => {
    auth = { isAuthenticated: true, isLoading: false, user: { username: "sala-apolo" } };
    const { unmount } = render(<ProfileStatsEntry username="sala-apolo" />);
    expect(screen.getByRole("link", { name: "Estadístiques" })).toHaveAttribute(
      "href",
      "/perfil/me/estadistiques",
    );
    unmount();

    render(<ProfileStatsEntry username="someone-else" />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});

describe("ProfileStatsSidebar", () => {
  it("renders nothing for anonymous visitors or failed enrichment", () => {
    auth = { isAuthenticated: false, isLoading: false, user: null };
    const { unmount } = render(<ProfileStatsSidebar />);
    expect(screen.queryByTestId("profile-stats-sidebar")).not.toBeInTheDocument();
    unmount();

    auth = {
      isAuthenticated: true,
      isLoading: false,
      user: { id: "A", username: "sala-apolo", profileEnrichmentFailed: "auth" },
    };
    render(<ProfileStatsSidebar />);
    expect(screen.queryByTestId("profile-stats-sidebar")).not.toBeInTheDocument();
  });

  it("shows organizer identity and account links with Estadístiques active", () => {
    auth = {
      isAuthenticated: true,
      isLoading: false,
      user: { id: "A", name: "Sala Apolo", username: "sala-apolo" },
    };
    render(<ProfileStatsSidebar />);
    const sidebar = screen.getByTestId("profile-stats-sidebar");
    expect(within(sidebar).getByText("Sala Apolo")).toBeInTheDocument();
    expect(within(sidebar).getByText("@sala-apolo")).toBeInTheDocument();
    const statsLink = within(sidebar).getByRole("link", { name: "Estadístiques" });
    expect(statsLink).toHaveAttribute("aria-current", "page");
    expect(statsLink).toHaveAttribute("href", "/perfil/me/estadistiques");
    expect(within(sidebar).getByRole("link", { name: "El meu perfil" })).toHaveAttribute(
      "href",
      "/perfil/sala-apolo",
    );
    expect(within(sidebar).getByRole("link", { name: "Preferits" })).toHaveAttribute(
      "href",
      "/preferits",
    );
    expect(within(sidebar).getByRole("link", { name: "Publica un acte" })).toHaveAttribute(
      "href",
      "/publica",
    );
    expect(within(sidebar).getByRole("link", { name: "Edita el perfil" })).toHaveAttribute(
      "href",
      "/perfil/edita",
    );
  });

  it("omits the public profile link while onboarding is incomplete", () => {
    auth = {
      isAuthenticated: true,
      isLoading: false,
      user: { id: "A", name: "Nova Sala", username: "nova-sala", profileCompleted: false },
    };
    render(<ProfileStatsSidebar />);
    const sidebar = screen.getByTestId("profile-stats-sidebar");
    expect(within(sidebar).queryByRole("link", { name: "El meu perfil" })).not.toBeInTheDocument();
    expect(within(sidebar).getByRole("link", { name: /Nova Sala/ })).toHaveAttribute(
      "href",
      "/perfil/edita",
    );
  });
});
