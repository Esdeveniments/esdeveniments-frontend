import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const mockConnect = vi.fn();
const mockOn = vi.fn();
const mockDisconnect = vi.fn().mockResolvedValue(undefined);
const mockCreateClient = vi.fn(() => ({
  connect: mockConnect,
  on: mockOn,
  disconnect: mockDisconnect,
}));

vi.mock("redis", () => ({
  createClient: mockCreateClient,
}));

describe("lib/cache/redis-client bounded connect wait", () => {
  const g = globalThis as unknown as {
    __appRedis?: unknown;
    __appRedisFailedAt?: number;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    g.__appRedis = undefined;
    g.__appRedisFailedAt = undefined;
    vi.stubEnv("REDIS_URL", "redis://127.0.0.1:6399");
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    g.__appRedis = undefined;
    g.__appRedisFailedAt = undefined;
  });

  it("returns null within bounded wait when Redis connect hangs, then reuses client once background connect resolves", async () => {
    let resolveConnect!: () => void;
    mockConnect.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveConnect = resolve;
        })
    );

    const { getAppRedisClient } = await import("../lib/cache/redis-client");

    const pendingFirst = getAppRedisClient();
    await vi.advanceTimersByTimeAsync(2_600);
    await expect(pendingFirst).resolves.toBeNull();
    expect(mockDisconnect).not.toHaveBeenCalled();

    resolveConnect();
    await Promise.resolve();
    const connected = await getAppRedisClient();
    expect(connected).not.toBeNull();
    expect(mockCreateClient).toHaveBeenCalledTimes(1);
  });
});
