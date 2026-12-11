import { describe, expect, it } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { withApiVersion } from "../utils/api-gate";
import { PUBLIC_API_VERSION } from "../utils/constants";

const requestWith = (version?: string) =>
  new NextRequest("https://www.esdeveniments.cat/api/events", {
    headers: version === undefined ? {} : { "x-api-version": version },
  });

describe("withApiVersion", () => {
  it("labels the response with the current version", () => {
    const response = withApiVersion(requestWith(), NextResponse.next());

    expect(response.headers.get("X-API-Version")).toBe(PUBLIC_API_VERSION);
  });

  it("passes a request that pins the current version through", () => {
    const response = withApiVersion(
      requestWith(PUBLIC_API_VERSION),
      NextResponse.next(),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("X-API-Version")).toBe(PUBLIC_API_VERSION);
  });

  it.each(["2", ""])(
    "rejects the version %j with a 400 that is never cached",
    async (version) => {
      const response = withApiVersion(
        requestWith(version),
        NextResponse.next(),
      );

      expect(response.status).toBe(400);
      expect(response.headers.get("X-API-Version")).toBe(PUBLIC_API_VERSION);
      expect(response.headers.get("Cache-Control")).toBe(
        "private, no-store",
      );
      const body = await response.json();
      expect(body.status).toBe(400);
      expect(body.error).toContain(PUBLIC_API_VERSION);
    },
  );
});
