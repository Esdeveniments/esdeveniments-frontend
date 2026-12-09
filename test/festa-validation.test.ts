import { describe, expect, it } from "vitest";
import {
  parseFestaDetail,
  parseFestaEditionSummaries,
  parseFestivityCollection,
} from "@lib/validation/festa";
import { parseEventSummaryList } from "@lib/validation/event";

const city = {
  id: 148,
  name: "Cardedeu",
  slug: "cardedeu",
  latitude: 41.6398,
  longitude: 2.3542,
  postalCode: "08440",
  enabled: true,
};
const region = { id: 40, name: "Vallès Oriental", slug: "valles-oriental" };

const editionSummary = {
  editionId: 21,
  festaId: 10,
  festaSlug: "festa-major-de-cardedeu",
  legacyKey: "",
  festaName: "Festa Major de Cardedeu",
  kind: "FESTA_MAJOR",
  season: 2026,
  startDate: "2026-12-10",
  endDate: "2026-12-13",
  status: "PUBLISHED",
  coverageMode: "PROGRAMME",
  officialUrl: "https://cardedeu.cat/festa-major",
  actCount: 9,
  imageUrl: "https://example.com/cardedeu.jpg",
  firstActSlug: "prego",
  firstActEndDate: "2026-12-10",
  city,
  region,
  updatedAt: "2026-12-01T10:00:00Z",
};

const eventSummary = {
  id: "1",
  hash: "abc",
  slug: "correfoc",
  title: "Correfoc",
  url: null,
  description: "Foc",
  imageUrl: null,
  startDate: "2026-12-12",
  startTime: "22:00",
  endDate: "2026-12-12",
  endTime: "23:00",
  location: "Plaça Major",
  visits: 0,
  origin: "MANUAL",
  categories: [],
};

describe("parseFestaEditionSummaries", () => {
  it("parses a real backend payload", () => {
    const result = parseFestaEditionSummaries([editionSummary]);

    expect(result).toHaveLength(1);
    expect(result![0]).toMatchObject({
      editionId: 21,
      festaSlug: "festa-major-de-cardedeu",
      legacyKey: "",
      season: 2026,
      actCount: 9,
      coverageMode: "PROGRAMME",
      officialUrl: "https://cardedeu.cat/festa-major",
    });
  });

  it("sanitizes a non-http officialUrl and nullables", () => {
    const result = parseFestaEditionSummaries([
      {
        ...editionSummary,
        legacyKey: null,
        officialUrl: "javascript:alert(1)",
        imageUrl: null,
        firstActSlug: null,
        region: null,
        updatedAt: null,
      },
    ]);

    expect(result![0]).toMatchObject({
      legacyKey: null,
      officialUrl: null,
      imageUrl: null,
      region: null,
      updatedAt: undefined,
    });
  });

  it("defaults coverageMode and actCount when absent", () => {
    const minimal = { ...editionSummary };
    delete (minimal as Record<string, unknown>).coverageMode;
    delete (minimal as Record<string, unknown>).actCount;

    const result = parseFestaEditionSummaries([minimal]);

    expect(result![0].coverageMode).toBe("PROGRAMME");
    expect(result![0].actCount).toBe(0);
  });

  it("accepts an empty array", () => {
    expect(parseFestaEditionSummaries([])).toEqual([]);
  });

  it.each([[null], ["nope"], [[{ festaSlug: "" }]], [[{ editionId: "21" }]]])(
    "rejects a broken payload %j",
    (input) => {
      expect(parseFestaEditionSummaries(input)).toBeNull();
    },
  );
});

describe("parseFestaDetail", () => {
  const detail = {
    id: 10,
    slug: "festa-major-de-cardedeu",
    legacyKey: "",
    name: "Festa Major de Cardedeu",
    kind: "FESTA_MAJOR",
    city,
    region,
    edition: {
      id: 21,
      season: 2026,
      startDate: "2026-12-10",
      endDate: "2026-12-13",
      status: "PUBLISHED",
      coverageMode: "PROGRAMME",
      officialUrl: null,
      datesLocked: true,
      actCount: 2,
      updatedAt: "2026-12-01T10:00:00Z",
    },
    editions: [],
    acts: [{ ...eventSummary, cancelled: true, festaEditionId: 21 }],
  };

  it("parses a real detail payload with acts", () => {
    const result = parseFestaDetail(detail);

    expect(result).toMatchObject({
      slug: "festa-major-de-cardedeu",
      edition: { actCount: 2, datesLocked: true },
    });
    expect(result!.acts[0].cancelled).toBe(true);
    expect(result!.acts[0].festaEditionId).toBe(21);
  });

  it("rejects a payload with a broken edition status", () => {
    expect(
      parseFestaDetail({
        ...detail,
        edition: { ...detail.edition, status: "WEIRD" },
      }),
    ).toBeNull();
  });
});

describe("parseFestivityCollection", () => {
  it("parses current/previous act lists", () => {
    const result = parseFestivityCollection({
      slug: "nadal",
      seasonYear: 2026,
      current: [eventSummary],
      previous: [],
    });

    expect(result!.seasonYear).toBe(2026);
    expect(result!.current[0].slug).toBe("correfoc");
    expect(result!.previous).toEqual([]);
  });

  it("rejects a non-collection payload", () => {
    expect(parseFestivityCollection({ slug: "nadal" })).toBeNull();
    expect(parseFestivityCollection("nadal")).toBeNull();
    expect(parseFestivityCollection({ seasonYear: 2026 })).toBeNull();
  });
});

describe("event summary cancelled + festa fields", () => {
  it("reads the Phase 2 fields and defaults them when absent", () => {
    const [withFesta] = parseEventSummaryList([
      {
        ...eventSummary,
        cancelled: true,
        festaSlug: "festa-major-de-cardedeu",
        festaEditionId: 21,
        festaName: "Festa Major de Cardedeu",
        festaStartDate: "2026-12-10",
        festaEndDate: "2026-12-13",
      },
    ]);
    expect(withFesta).toMatchObject({
      cancelled: true,
      festaSlug: "festa-major-de-cardedeu",
      festaEditionId: 21,
      festaName: "Festa Major de Cardedeu",
      festaStartDate: "2026-12-10",
      festaEndDate: "2026-12-13",
    });

    const [plain] = parseEventSummaryList([eventSummary]);
    expect(plain).toMatchObject({
      cancelled: false,
      festaSlug: null,
      festaEditionId: null,
      festaName: null,
      festaStartDate: null,
      festaEndDate: null,
    });
  });
});
