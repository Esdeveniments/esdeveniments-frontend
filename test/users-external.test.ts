import { describe, it, expect, vi, beforeEach } from "vitest";
import * as fetchWrapper from "../lib/api/fetch-wrapper";
import {
  getAuthenticatedUserExternal,
  getUserByUsernameExternal,
  getUserByUsernameExternalResult,
  getUserEventsExternal,
  getUserEventsExternalResult,
} from "../lib/api/users-external";

vi.mock("../lib/api/fetch-wrapper", () => ({
  fetchWithHmac: vi.fn(),
}));

// Pin the API URL so the test doesn't depend on env / api-defaults.json.
vi.mock("@utils/api-helpers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@utils/api-helpers")>()),
  getApiUrl: () => "http://localhost:8080/api",
  isApiUrlConfigured: () => true,
}));

const mockFetchWithHmac = vi.mocked(fetchWrapper.fetchWithHmac);

function pagedResponse(
  data: unknown,
  status = 200,
) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(),
    json: () => Promise.resolve(data),
    text: () => Promise.resolve(JSON.stringify(data)),
  } as Response;
}

const authenticatedUserDTO = {
  id: "orqbhkjfs6re",
  email: "gerard.rovellat@gmail.com",
  name: "gerard_rovellat",
  username: "gerard_rovellat",
  pictureUrl: "https://cdn.example.com/avatar.png",
  pictureSource: "LOGTO",
  role: "USER",
  lastLoginAt: "2026-07-02T10:00:00Z",
};

const emptyPage = {
  content: [],
  currentPage: 0,
  pageSize: 20,
  totalElements: 0,
  totalPages: 0,
  last: true,
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("getUserEventsExternal", () => {
  it("requests /users/{username}/events with page & size", async () => {
    mockFetchWithHmac.mockResolvedValue(pagedResponse(emptyPage));

    await getUserEventsExternal("sala-apolo", 2, 5);

    expect(mockFetchWithHmac).toHaveBeenCalledTimes(1);
    const [url] = mockFetchWithHmac.mock.calls[0];
    expect(url).toContain("/users/sala-apolo/events");
    expect(url).toContain("page=2");
    expect(url).toContain("size=5");
  });

  it("maps status to the backend's period param (upcoming -> active, past -> past)", async () => {
    mockFetchWithHmac.mockResolvedValue(pagedResponse(emptyPage));

    await getUserEventsExternal("sala-apolo", 0, 20, "upcoming");
    expect(mockFetchWithHmac.mock.calls[0][0]).toContain("period=active");

    await getUserEventsExternal("sala-apolo", 0, 20, "past");
    expect(mockFetchWithHmac.mock.calls[1][0]).toContain("period=past");
  });

  it("defaults to period=active when status is omitted", async () => {
    mockFetchWithHmac.mockResolvedValue(pagedResponse(emptyPage));

    await getUserEventsExternal("sala-apolo", 2, 5);

    expect(mockFetchWithHmac.mock.calls[0][0]).toContain("period=active");
  });

  it("returns an empty page (no fetch) for a blank username", async () => {
    const result = await getUserEventsExternal("   ");
    expect(result.content).toEqual([]);
    expect(mockFetchWithHmac).not.toHaveBeenCalled();
  });

  it("returns an empty page when the backend responds with an error", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mockFetchWithHmac.mockResolvedValue(
      pagedResponse({ error: "distinctive_backend_marker_9f2a" }, 500)
    );
    const result = await getUserEventsExternal("sala-apolo");
    expect(result.content).toEqual([]);
    expect(result.last).toBe(true);
    // Non-404 failures must be greppable as distinct from "no events" —
    // otherwise an auth/config failure looks identical to a normal empty
    // profile in the logs. Assert the body preview is actually logged, not
    // just the status: a test that only checked the status would still
    // pass if the body logging were silently dropped.
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("non-404 upstream failure HTTP 500")
    );
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("distinctive_backend_marker_9f2a")
    );
    errorSpy.mockRestore();
  });

  it("treats a 404 (unknown user) as an empty page", async () => {
    mockFetchWithHmac.mockResolvedValue(pagedResponse(null, 404));
    const result = await getUserEventsExternal("ghost");
    expect(result.content).toEqual([]);
  });

  it("treats a malformed 200 payload as an empty page (no throw)", async () => {
    // Backend returning 200 with a non-paged/error body must not surface as a
    // crash or as fake data: parsePagedEvents rejects it → empty page, so the
    // profile renders "no events" instead of throwing in a server component.
    mockFetchWithHmac.mockResolvedValue(
      pagedResponse({ error: "Internal Server Error" }, 200),
    );
    const result = await getUserEventsExternal("sala-apolo");
    expect(result.content).toEqual([]);
    expect(result.last).toBe(true);
  });
});

const userPublicDTO = {
  id: "e10c6a5f-306c-487f-9e71-876f67c7bbb2",
  displayName: "Esdeveniments Catalunya",
  username: "esdeveniments-catalunya-cat",
  avatarUrl: null,
  verified: false,
};

function jsonResponse(data: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(),
    json: () => Promise.resolve(data),
    text: () => Promise.resolve(JSON.stringify(data)),
  } as Response;
}

describe("getUserByUsernameExternal", () => {
  it("returns the parsed user on success", async () => {
    mockFetchWithHmac.mockResolvedValue(jsonResponse(userPublicDTO));
    const result = await getUserByUsernameExternal(
      "esdeveniments-catalunya-cat"
    );
    expect(result?.username).toBe("esdeveniments-catalunya-cat");
  });

  it("returns null (no log) for a genuine 404", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mockFetchWithHmac.mockResolvedValue(jsonResponse(null, 404));
    const result = await getUserByUsernameExternal("ghost");
    expect(result).toBeNull();
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it("returns null but logs a distinct, greppable message for a non-404 failure", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mockFetchWithHmac.mockResolvedValue(
      jsonResponse({ error: "distinctive_backend_marker_7c1e" }, 401)
    );
    const result = await getUserByUsernameExternal("ajuntament-riudellots");
    expect(result).toBeNull();
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("non-404 upstream failure HTTP 401")
    );
    // A test that only checked the status would still pass if the body
    // logging were silently dropped — assert the preview is actually there.
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("distinctive_backend_marker_7c1e")
    );
    errorSpy.mockRestore();
  });

  it("strips control characters from the logged body preview", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    // Includes ASCII controls (\n, \r, \x00), a C1 control (\x85, NEL), and
    // the Unicode line/paragraph separators (\u2028, \u2029) some log
    // viewers and JS engines also treat as line terminators.
    mockFetchWithHmac.mockResolvedValue({
      ok: false,
      status: 500,
      headers: new Headers(),
      json: () => Promise.resolve(null),
      text: () =>
        Promise.resolve(
          "line1\nline2\rline3\x00line4\x85line5\u2028line6\u2029marker_end"
        ),
    } as Response);
    const result = await getUserByUsernameExternal("sala-apolo");
    expect(result).toBeNull();
    const loggedCall = errorSpy.mock.calls.find(([msg]) =>
      typeof msg === "string" && msg.includes("marker_end")
    );
    expect(loggedCall?.[0]).not.toMatch(/[\n\r\x00\x85\u2028\u2029]/);
    errorSpy.mockRestore();
  });

  it("returns null on a network failure", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mockFetchWithHmac.mockRejectedValue(new Error("network down"));
    const result = await getUserByUsernameExternal("sala-apolo");
    expect(result).toBeNull();
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("getUserByUsernameExternal: failed"),
      expect.any(Error)
    );
    errorSpy.mockRestore();
  });

  it("returns 404 for the private me namespace without calling the backend", async () => {
    mockFetchWithHmac.mockResolvedValue(pagedResponse(null, 401));
    const notFound = { data: null, error: null, status: 404 };
    expect(await getUserByUsernameExternalResult("me")).toEqual(notFound);
    expect(await getUserEventsExternalResult("Me")).toEqual(notFound);
    expect(mockFetchWithHmac).not.toHaveBeenCalled();
  });

  it("treats HTTP 400 on a malformed username as 404 not-found, not an error", async () => {
    mockFetchWithHmac.mockResolvedValue(pagedResponse({ error: "bad" }, 400));

    const result = await getUserByUsernameExternalResult("<script>");

    expect(result).toEqual({ data: null, error: null, status: 404 });
  });

  it("keeps HTTP 400 on a valid username as an error (not cached as 404)", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mockFetchWithHmac.mockResolvedValue(pagedResponse({ error: "bad" }, 400));

    const result = await getUserByUsernameExternalResult("sala-apolo");

    expect(result.data).toBeNull();
    expect(result.status).toBe(400);
    expect(result.error).toBeInstanceOf(Error);
    errorSpy.mockRestore();
  });
});

describe("getAuthenticatedUserExternal", () => {
  it("requests /auth/me with a bearer token", async () => {
    mockFetchWithHmac.mockResolvedValue(pagedResponse(authenticatedUserDTO));

    await getAuthenticatedUserExternal("some-access-token");

    expect(mockFetchWithHmac).toHaveBeenCalledTimes(1);
    const [url, options] = mockFetchWithHmac.mock.calls[0];
    expect(url).toContain("/auth/me");
    expect((options?.headers as Record<string, string>).Authorization).toBe(
      "Bearer some-access-token",
    );
  });

  it("returns the backend profile fields on success", async () => {
    mockFetchWithHmac.mockResolvedValue(pagedResponse(authenticatedUserDTO));

    const result = await getAuthenticatedUserExternal("some-access-token");

    expect(result).toEqual(authenticatedUserDTO);
  });

  it("returns null (no fetch) without an access token", async () => {
    const result = await getAuthenticatedUserExternal("");
    expect(result).toBeNull();
    expect(mockFetchWithHmac).not.toHaveBeenCalled();
  });

  it("throws with .status when the backend responds with an error", async () => {
    // Round 4 behavior change: instead of returning null on non-OK,
    // getAuthenticatedUserExternal throws with `.status` so
    // enrichWithBackendProfile can distinguish a 4xx Bearer rejection
    // (which tags AuthUser.profileEnrichmentFailed = "auth") from a Zod
    // miss / network failure (which returns null).
    mockFetchWithHmac.mockResolvedValue(pagedResponse(null, 500));
    await expect(
      getAuthenticatedUserExternal("some-access-token"),
    ).rejects.toMatchObject({ status: 500 });
  });

  it("returns null (no throw) on a network failure", async () => {
    mockFetchWithHmac.mockRejectedValueOnce(new Error("network failure"));
    const result = await getAuthenticatedUserExternal("some-access-token");
    expect(result).toBeNull();
  });

  it("returns null on a malformed payload (no throw)", async () => {
    mockFetchWithHmac.mockResolvedValue(
      pagedResponse({ unexpected: "shape" }, 200),
    );
    const result = await getAuthenticatedUserExternal("some-access-token");
    expect(result).toBeNull();
  });

  it("normalizes explicit nulls on optional fields to undefined", async () => {
    // The backend serializes unset optional fields as `null`, not an omitted
    // key — the schema must accept that shape, not just a missing key.
    mockFetchWithHmac.mockResolvedValue(
      pagedResponse({
        ...authenticatedUserDTO,
        pictureUrl: null,
        pictureSource: null,
        role: null,
        lastLoginAt: null,
      }),
    );

    const result = await getAuthenticatedUserExternal("some-access-token");

    expect(result).toEqual({
      id: authenticatedUserDTO.id,
      email: authenticatedUserDTO.email,
      name: authenticatedUserDTO.name,
      username: authenticatedUserDTO.username,
      pictureUrl: undefined,
      pictureSource: undefined,
      role: undefined,
      lastLoginAt: undefined,
    });
  });
});
