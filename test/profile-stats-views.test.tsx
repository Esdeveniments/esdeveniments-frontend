import { Activity, type ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom";

let search = "";
type TestAuth = {
  isAuthenticated: boolean;
  isLoading: boolean;
  user?: { id?: string; logtoId?: string; username?: string } | null;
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
  Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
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

  it("shows each filter with its count, in the site's tab style", () => {
    render(<ProfileStatsOverview report={report} />);
    for (const name of ["5 Tots", "3 Propers", "2 Passats"]) {
      expect(screen.getByRole("button", { name })).toHaveClass("border-b-2");
    }
    expect(screen.getByRole("button", { name: "5 Tots" })).toHaveClass("border-primary");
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
    fireEvent.click(screen.getByRole("button", { name: /Passats/ }));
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
    expect(screen.getByRole("button", { name: /Tots/ })).toBeInTheDocument();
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
  const guarded = (owner = "A") => (
    <ProfileStatsSessionGuard owner={owner}>
      <p>private</p>
    </ProfileStatsSessionGuard>
  );
  const hidden = () => screen.getByText("private").parentElement;
  const gate = () => screen.queryByTestId("profile-stats-auth-gate");

  type Account = TestAuth["user"];
  // Each /api/auth/me answer moves the shared store, as the real refetch does.
  const store = (initial: Account, ...answers: Account[]) => {
    const queue = [...answers];
    const refetchUser = vi.fn(async () => {
      const next = queue.length > 1 ? queue.shift() : queue[0];
      auth = { ...auth, user: next, isAuthenticated: !!next };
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
    expect(hidden()).not.toHaveClass("invisible");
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
