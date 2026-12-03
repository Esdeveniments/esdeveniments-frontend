import { Activity } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom";

let search = "";
type TestAuth = {
  isAuthenticated: boolean;
  isLoading: boolean;
  user?: { id?: string; username?: string } | null;
  refetchUser?: () => Promise<void>;
};
let auth: TestAuth = { isAuthenticated: true, isLoading: false };
const refresh = vi.fn();

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(search),
  useRouter: () => ({ refresh }),
}));
vi.mock("@components/hooks/useAuth", () => ({ useAuth: () => auth }));

import ProfileStatsOverview from "@components/ui/profile-stats/ProfileStatsOverview";
import ProfileStatsDetail from "@components/ui/profile-stats/ProfileStatsDetail";
import ProfileStatsSessionGuard from "@components/ui/profile-stats/ProfileStatsSessionGuard";
import ProfileStatsError from "@components/ui/profile-stats/ProfileStatsError";
import ProfileStatsEntry from "@components/ui/profile/ProfileStatsEntry";
import { buildProfileStatsFixture } from "@lib/api/profile-stats-fixtures";

const report = buildProfileStatsFixture("2026-12-03");
const [jazz, cinema, nadal, fira, expo] = report.events;

const detailProps = (event: typeof jazz) => ({
  window: report.window,
  lastRefreshedAt: report.lastRefreshedAt,
  event,
});

beforeEach(() => {
  search = "";
  auth = { isAuthenticated: true, isLoading: false };
  vi.clearAllMocks();
});

describe("ProfileStatsOverview", () => {
  it("shows the three metrics, the reporting dates and the last update", () => {
    render(<ProfileStatsOverview report={report} />);
    const summary = screen.getByRole("region", { name: "Tots els teus actes" });
    expect(within(summary).getByText("Vistes registrades")).toBeInTheDocument();
    expect(within(summary).getByText("Clics registrats al web")).toBeInTheDocument();
    expect(within(summary).getByText("Favorits actuals")).toBeInTheDocument();
    expect(within(summary).getByText("Ara")).toBeInTheDocument();
    expect(within(summary).getByText("7 dies")).toBeInTheDocument();
    expect(summary).not.toHaveTextContent("Dades del 24 al 30");
    expect(summary).toHaveTextContent(
      "Vistes i clics registrats del 24 al 30 de novembre. Actualitzat el 3 de desembre.",
    );
  });

  it("reads the update day in Madrid time, not UTC", () => {
    const lateEvening = { ...report, lastRefreshedAt: "2026-12-02T23:30:00.000Z" };
    render(<ProfileStatsOverview report={lateEvening} />);
    expect(screen.getByText(/Actualitzat el 3 de desembre\./)).toBeInTheDocument();
  });

  it("keeps the totals when the list filter changes", () => {
    search = "filtre=passats";
    render(<ProfileStatsOverview report={report} />);
    const summary = screen.getByRole("region", { name: "Tots els teus actes" });
    expect(within(summary).getByText("83")).toBeInTheDocument();
    const rows = screen.getAllByRole("link");
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining(fira.title),
      expect.stringContaining(expo.title),
    ]);
  });

  it("links each row to its event ID and carries the filter", () => {
    search = "filtre=propers";
    render(<ProfileStatsOverview report={report} />);
    expect(
      screen.getByRole("link", { name: new RegExp(cinema.title) }),
    ).toHaveAttribute(
      "href",
      `/perfil/me/estadistiques/${cinema.id}?filtre=propers`,
    );
  });

  it("writes a clicked filter to the URL without navigating", () => {
    const replaceState = vi.spyOn(window.history, "replaceState");
    render(<ProfileStatsOverview report={report} />);
    fireEvent.click(screen.getByRole("button", { name: "Passats 2" }));
    expect(replaceState).toHaveBeenCalledWith(
      null,
      "",
      expect.stringContaining("?filtre=passats"),
    );
  });

  it("tells recorded zero, partial, pending and missing data apart", () => {
    render(<ProfileStatsOverview report={report} />);
    const row = (event: typeof jazz) =>
      screen.getByRole("link", { name: new RegExp(event.title) });
    expect(row(cinema)).toHaveTextContent("0 registrats");
    expect(row(fira)).toHaveTextContent("Dades parcials");
    expect(row(nadal)).toHaveTextContent("Dades pendents");
    expect(row(expo)).toHaveTextContent("Sense dades");
    expect(row(jazz)).not.toHaveTextContent("Dades parcials");
  });

  it("shows the later coverage start of an event", () => {
    render(<ProfileStatsOverview report={report} />);
    expect(
      screen.getByRole("link", { name: new RegExp(fira.title) }),
    ).toHaveTextContent(
      "Les estadístiques d'aquest acte estan disponibles a partir del 27 de novembre.",
    );
  });

  it("asks to publish when there are no events", () => {
    render(
      <ProfileStatsOverview report={buildProfileStatsFixture("2026-12-03", "empty")} />,
    );
    expect(screen.getByText("Encara no has publicat cap acte")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Publica un acte" })).toHaveAttribute(
      "href",
      "/publica",
    );
  });

  it("keeps the filters when a filter has no events", () => {
    search = "filtre=passats";
    const onlyUpcoming = { ...report, events: [jazz, cinema, nadal] };
    render(<ProfileStatsOverview report={onlyUpcoming} />);
    expect(screen.getByText("Cap acte en aquest filtre")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tots 3" })).toBeInTheDocument();
  });
});

describe("ProfileStatsDetail", () => {
  it("goes back to the overview with the same filter", () => {
    search = "filtre=passats";
    render(<ProfileStatsDetail {...detailProps(fira)} />);
    expect(screen.getByRole("link", { name: /Torna al resum/ })).toHaveAttribute(
      "href",
      "/perfil/me/estadistiques?filtre=passats",
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(fira.title);
  });

  it("gives the dates of partial data only when they differ from the window", () => {
    render(<ProfileStatsDetail {...detailProps(fira)} />);
    expect(screen.getAllByText(/Dades del 27 al 30 de novembre/)).toHaveLength(2);
  });

  it("explains missing data of an old event", () => {
    render(<ProfileStatsDetail {...detailProps(expo)} />);
    expect(screen.getAllByText("Sense dades")).toHaveLength(2);
  });
});

describe("ProfileStatsSessionGuard", () => {
  // A new element each time: the mocked useAuth isn't React state, so the same
  // element object would skip the re-render.
  const guarded = () => (
    <ProfileStatsSessionGuard>
      <p>private</p>
    </ProfileStatsSessionGuard>
  );
  const hidden = () => screen.getByText("private").parentElement;

  // The next /api/auth/me answer: what the store holds once the check ends.
  const answer = (next: TestAuth["user"], loading = false) => {
    const refetchUser = vi.fn(async () => {
      auth = { ...auth, isLoading: false, user: next, isAuthenticated: !!next };
    });
    auth = {
      isAuthenticated: !loading && !!next,
      isLoading: loading,
      user: loading ? null : { id: "owner" },
      refetchUser,
    };
    return refetchUser;
  };

  it("keeps the report invisible until the check ends, then shows it for the same account", async () => {
    const refetchUser = answer({ id: "owner" });
    const { rerender } = render(guarded());
    expect(hidden()).toHaveClass("invisible");
    await waitFor(() => expect(refetchUser).toHaveReturned());
    rerender(guarded());
    expect(hidden()).not.toHaveClass("invisible");
  });

  it("accepts the signed-in account when auth was still hydrating", async () => {
    const refetchUser = answer({ id: "owner" }, true);
    const { rerender } = render(guarded());
    await waitFor(() => expect(refetchUser).toHaveReturned());
    rerender(guarded());
    expect(hidden()).not.toHaveClass("invisible");
  });

  it("shows the sign-in gate when the session ended while the report was cached", async () => {
    const refetchUser = answer(null);
    const { rerender } = render(guarded());
    await waitFor(() => expect(refetchUser).toHaveReturned());
    rerender(guarded());
    expect(screen.queryByText("private")).not.toBeInTheDocument();
    expect(screen.getByTestId("profile-stats-auth-gate")).toBeInTheDocument();
  });

  it("never shows one account's cached report to another account", async () => {
    const refetchUser = answer({ id: "someone-else" });
    const { rerender } = render(guarded());
    await waitFor(() => expect(refetchUser).toHaveReturned());
    rerender(guarded());
    expect(screen.queryByText("private")).not.toBeInTheDocument();
    expect(screen.getByTestId("profile-stats-auth-gate")).toBeInTheDocument();
  });

  it("shows the gate when hydration ends signed out", async () => {
    const refetchUser = answer(null, true);
    const { rerender } = render(guarded());
    await waitFor(() => expect(refetchUser).toHaveReturned());
    rerender(guarded());
    expect(screen.getByTestId("profile-stats-auth-gate")).toBeInTheDocument();
  });

  it("checks again when Back shows the same hidden instance", async () => {
    const refetchUser = answer({ id: "owner" });
    const page = (mode: "visible" | "hidden") => (
      <Activity mode={mode}>{guarded()}</Activity>
    );
    const { rerender } = render(page("visible"));
    await waitFor(() => expect(refetchUser).toHaveReturned());
    rerender(page("visible"));
    expect(hidden()).not.toHaveClass("invisible");

    rerender(page("hidden"));
    // The session ends while the page is hidden; Back shows the instance again.
    refetchUser.mockImplementation(async () => {
      auth = { ...auth, user: null, isAuthenticated: false };
    });
    rerender(page("visible"));
    expect(refetchUser).toHaveBeenCalledTimes(2);
    expect(hidden()).toHaveClass("invisible");

    await waitFor(() => expect(refetchUser).toHaveReturnedTimes(2));
    rerender(page("visible"));
    expect(screen.queryByText("private")).not.toBeInTheDocument();
    expect(screen.getByTestId("profile-stats-auth-gate")).toBeInTheDocument();
  });
});

describe("ProfileStatsError", () => {
  it("offers a retry that refreshes the route", () => {
    render(<ProfileStatsError />);
    fireEvent.click(screen.getByRole("button", { name: "Torna-ho a provar" }));
    expect(refresh).toHaveBeenCalledTimes(1);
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
