import { describe, expect, it } from "vitest";
import type { FestaEditionSummaryDTO } from "types/api/festa";
import {
  editionsBySeason,
  isTownIndexableFromEditions,
  pickFestaHubSeason,
} from "@utils/festa-major-hub";
import { addMonthsYmd, isWithinSwitchWindow } from "@utils/date-helpers";

let seq = 0;
const edition = (
  season: number,
  startDate: string,
  actCount: number,
  endDate?: string,
): FestaEditionSummaryDTO =>
  ({
    editionId: ++seq,
    festaId: 1,
    festaSlug: "festa-major-de-vic",
    season,
    startDate,
    endDate: endDate ?? startDate,
    actCount,
  }) as FestaEditionSummaryDTO;

describe("addMonthsYmd", () => {
  it("adds months and clamps at the end of the month", () => {
    expect(addMonthsYmd("2026-10-15", 4)).toBe("2027-02-15");
    expect(addMonthsYmd("2026-10-31", 4)).toBe("2027-02-28");
    expect(addMonthsYmd("2026-12-15", 2)).toBe("2027-02-15");
  });
});

describe("isWithinSwitchWindow", () => {
  it("is true on or before today + 4 months", () => {
    expect(isWithinSwitchWindow("2027-01-20", "2026-12-08")).toBe(true);
    expect(isWithinSwitchWindow("2027-04-08", "2026-12-08")).toBe(true);
    expect(isWithinSwitchWindow("2027-04-09", "2026-12-08")).toBe(false);
    expect(isWithinSwitchWindow("2026-11-01", "2026-12-08")).toBe(true);
  });
});

// 2-year indexing hysteresis: any season within [year-2, year+1] reaching the
// 5-act threshold keeps the town's hub indexable.
describe("isTownIndexableFromEditions", () => {
  it("is indexable when a recent season reached 5 acts", () => {
    expect(
      isTownIndexableFromEditions(
        [edition(2024, "2024-08-10", 5)],
        2026,
      ),
    ).toBe(true);
  });

  it("sums acts across several festes of the same season", () => {
    expect(
      isTownIndexableFromEditions(
        [
          edition(2026, "2026-08-10", 3),
          edition(2026, "2026-11-20", 2),
        ],
        2026,
      ),
    ).toBe(true);
  });

  it("drops out three years after the last qualifying season", () => {
    const editions = [edition(2023, "2023-08-10", 6)];
    expect(isTownIndexableFromEditions(editions, 2025)).toBe(true);
    expect(isTownIndexableFromEditions(editions, 2026)).toBe(false);
  });

  it("a thin current season doesn't drop a previously indexable town", () => {
    const editions = [
      edition(2025, "2025-12-10", 6),
      edition(2026, "2026-12-10", 2),
    ];
    expect(isTownIndexableFromEditions(editions, 2026)).toBe(true);
  });
});

// 4-month year switch: a next-year edition only takes over once it starts
// within four months and the current year is fully over.
describe("pickFestaHubSeason", () => {
  const today = "2026-12-08";

  it("keeps the current season while the next year is more than 4 months out", () => {
    const bySeason = editionsBySeason([
      edition(2026, "2026-08-15", 6),
      edition(2027, "2027-08-15", 6),
    ]);
    // August 2027 is >4 months away even from January 2027, so the hub
    // stays on 2026 until the window opens.
    expect(
      pickFestaHubSeason(bySeason, 2026, "2026-12-08").year,
    ).toBe(2026);
    expect(
      pickFestaHubSeason(bySeason, 2026, "2027-01-01").year,
    ).toBe(2026);
    expect(
      pickFestaHubSeason(bySeason, 2026, "2027-05-01").year,
    ).toBe(2027);
  });

  it("switches to next year once it starts within 4 months and this year ended", () => {
    const bySeason = editionsBySeason([
      edition(2026, "2026-01-15", 3, "2026-01-17"),
      edition(2027, "2027-01-20", 3, "2027-01-22"),
    ]);
    const choice = pickFestaHubSeason(bySeason, 2026, today);
    expect(choice).toMatchObject({ year: 2027, isCurrentYear: true });
  });

  it("does not switch to next year while a current-year edition is still running", () => {
    const bySeason = editionsBySeason([
      edition(2026, "2026-12-10", 6, "2026-12-20"),
      edition(2027, "2027-01-20", 3),
    ]);
    expect(pickFestaHubSeason(bySeason, 2026, today).year).toBe(2026);
  });

  it("falls back to the previous year when this year is empty", () => {
    const bySeason = editionsBySeason([
      edition(2025, "2025-12-10", 6, "2025-12-13"),
    ]);
    expect(pickFestaHubSeason(bySeason, 2026, today)).toMatchObject({
      year: 2025,
      isCurrentYear: false,
    });
  });

  it("shows the only populated season even when far in the future", () => {
    const bySeason = editionsBySeason([
      edition(2027, "2027-12-10", 4),
    ]);
    expect(pickFestaHubSeason(bySeason, 2026, today).year).toBe(2027);
  });

  it("prefers the current year over a richer previous year inside the window", () => {
    const bySeason = editionsBySeason([
      edition(2025, "2025-08-10", 9),
      edition(2026, "2026-01-05", 6),
    ]);
    // Current season starts within 4 months of today and clears pickYear.
    expect(
      pickFestaHubSeason(bySeason, 2026, "2025-12-01").year,
    ).toBe(2026);
  });

  it("keeps the previous year when the current one is thin or far out", () => {
    const bySeason = editionsBySeason([
      edition(2025, "2025-08-10", 9),
      edition(2026, "2026-01-05", 3),
    ]);
    // 3 acts loses pickYear against a 9-act previous season.
    expect(
      pickFestaHubSeason(bySeason, 2026, "2025-12-01").year,
    ).toBe(2025);
    const farOut = editionsBySeason([
      edition(2025, "2025-08-10", 9),
      edition(2026, "2026-08-15", 6),
    ]);
    // Current season starts more than 4 months out, previous wins.
    expect(
      pickFestaHubSeason(farOut, 2026, "2025-12-01").year,
    ).toBe(2025);
  });
});
