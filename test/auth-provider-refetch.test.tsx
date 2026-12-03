import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import { useContext } from "react";
import { AuthContext, AuthProvider } from "@lib/auth/AuthProvider";
import { useAuth } from "@components/hooks/useAuth";
import type { AuthCheckResult } from "types/auth";

function Consumer({ onRefetched }: { onRefetched?: (result: AuthCheckResult) => void }) {
  const { user, refetchUser } = useAuth();
  return (
    <div>
      <span data-testid="username">{user?.username ?? "none"}</span>
      <button type="button" onClick={() => void refetchUser().then(onRefetched)}>
        refetch
      </button>
    </div>
  );
}

const accountResponse = (username: string, id = username) =>
  Response.json({ user: { id, email: "a@b.com", name: "A", username } });

const renderConsumer = (onRefetched?: (result: AuthCheckResult) => void) =>
  render(
    <AuthProvider>
      <Consumer onRefetched={onRefetched} />
    </AuthProvider>,
  );

describe("AuthProvider.refetchUser", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  it("replaces `user` with the result of a fresh /api/auth/me call", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(accountResponse("first", "u1"))
      .mockResolvedValueOnce(accountResponse("second", "u1"));

    renderConsumer();

    await waitFor(() =>
      expect(screen.getByTestId("username")).toHaveTextContent("first"),
    );

    fireEvent.click(screen.getByRole("button", { name: "refetch" }));

    await waitFor(() =>
      expect(screen.getByTestId("username")).toHaveTextContent("second"),
    );
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("does not hang forever on a stalled refetch: it is unverified once the abort timeout fires, and the user stays", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(accountResponse("first"))
      .mockImplementationOnce((_url, init) => {
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        });
      });

    const results: AuthCheckResult[] = [];
    renderConsumer((result) => results.push(result));

    // Hydration settles with real timers first, so its own fetch/json/state
    // microtask chain doesn't get tangled up with fake-timer advancement.
    await waitFor(() =>
      expect(screen.getByTestId("username")).toHaveTextContent("first"),
    );

    vi.useFakeTimers();
    try {
      fireEvent.click(screen.getByRole("button", { name: "refetch" }));
      await act(() => vi.advanceTimersByTimeAsync(0));
      // Stalled fetch hasn't resolved yet — still the pre-refetch value.
      expect(screen.getByTestId("username")).toHaveTextContent("first");

      await act(() => vi.advanceTimersByTimeAsync(10_000));
      expect(results).toEqual(["unverified"]);
      expect(screen.getByTestId("username")).toHaveTextContent("first");
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps the newest answer when an older refetch resolves after it", async () => {
    const older = Promise.withResolvers<Response>();
    vi.mocked(fetch)
      .mockResolvedValueOnce(accountResponse("hydrated"))
      .mockReturnValueOnce(older.promise)
      .mockResolvedValueOnce(accountResponse("newer"));
    renderConsumer();
    await waitFor(() =>
      expect(screen.getByTestId("username")).toHaveTextContent("hydrated"),
    );

    const refetch = screen.getByRole("button", { name: "refetch" });
    fireEvent.click(refetch);
    fireEvent.click(refetch);
    await waitFor(() =>
      expect(screen.getByTestId("username")).toHaveTextContent("newer"),
    );

    await act(async () => {
      older.resolve(accountResponse("older"));
    });
    expect(screen.getByTestId("username")).toHaveTextContent("newer");
  });

  it("keeps the refreshed session when the initial response arrives late", async () => {
    const initial = Promise.withResolvers<Response>();
    vi.mocked(fetch)
      .mockReturnValueOnce(initial.promise)
      .mockResolvedValueOnce(accountResponse("newer"));
    renderConsumer();

    fireEvent.click(screen.getByRole("button", { name: "refetch" }));
    await waitFor(() =>
      expect(screen.getByTestId("username")).toHaveTextContent("newer"),
    );

    await act(async () => {
      initial.resolve(accountResponse("older"));
    });
    expect(screen.getByTestId("username")).toHaveTextContent("newer");
  });

  it("waits for the latest answer before settling a superseded check", async () => {
    const older = Promise.withResolvers<Response>();
    const newer = Promise.withResolvers<Response>();
    const onRefetched = vi.fn();
    vi.mocked(fetch)
      .mockResolvedValueOnce(accountResponse("hydrated"))
      .mockReturnValueOnce(older.promise)
      .mockReturnValueOnce(newer.promise);
    renderConsumer(onRefetched);
    await waitFor(() =>
      expect(screen.getByTestId("username")).toHaveTextContent("hydrated"),
    );

    const refetch = screen.getByRole("button", { name: "refetch" });
    fireEvent.click(refetch);
    fireEvent.click(refetch);
    await act(async () => older.resolve(accountResponse("older")));
    expect(onRefetched).not.toHaveBeenCalled();

    await act(async () => newer.resolve(accountResponse("newer")));
    expect(onRefetched.mock.calls.map(([user]) => user.username)).toEqual([
      "newer",
      "newer",
    ]);
  });

  // A changed root context value makes React client-render every streamed
  // boundary that hasn't hydrated yet (lib/context/external-store.ts).
  it("keeps the context value stable while the session loads", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(accountResponse("first"));
    const seen = new Set<unknown>();
    function ContextProbe() {
      seen.add(useContext(AuthContext));
      return null;
    }

    render(
      <AuthProvider>
        <ContextProbe />
        <Consumer />
      </AuthProvider>,
    );

    await waitFor(() =>
      expect(screen.getByTestId("username")).toHaveTextContent("first"),
    );
    expect(seen.size).toBe(1);
  });

  it("cancels the response body on 401 so Chromium does not hold the stream open", async () => {
    const cancel = vi.fn().mockResolvedValue(undefined);
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: false,
      status: 401,
      body: { cancel } as unknown as ReadableStream<Uint8Array>,
    } as Response);

    renderConsumer();

    await waitFor(() => expect(cancel).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId("username")).toHaveTextContent("none");
  });
  it("keeps the signed-in user and reports unverified when Logto stays unavailable", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(accountResponse("first"))
      .mockResolvedValue(new Response(null, { status: 503 }));
    const results: AuthCheckResult[] = [];
    renderConsumer((result) => results.push(result));
    await waitFor(() =>
      expect(screen.getByTestId("username")).toHaveTextContent("first"),
    );

    fireEvent.click(screen.getByRole("button", { name: "refetch" }));

    await waitFor(() => expect(results).toEqual(["unverified"]), { timeout: 4000 });
    expect(screen.getByTestId("username")).toHaveTextContent("first");
  });

  it("clears the user and reports null when the session is confirmed gone", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(accountResponse("first"))
      .mockResolvedValueOnce(new Response(null, { status: 401 }));
    const results: AuthCheckResult[] = [];
    renderConsumer((result) => results.push(result));
    await waitFor(() =>
      expect(screen.getByTestId("username")).toHaveTextContent("first"),
    );

    fireEvent.click(screen.getByRole("button", { name: "refetch" }));

    await waitFor(() => expect(results).toEqual([null]));
    expect(screen.getByTestId("username")).toHaveTextContent("none");
  });
});
