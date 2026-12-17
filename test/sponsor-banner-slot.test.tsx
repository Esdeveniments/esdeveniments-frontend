import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";

const { getActiveSponsorForPlaceMock, getHouseAdForSlotMock } = vi.hoisted(
  () => ({
    getActiveSponsorForPlaceMock: vi.fn(),
    getHouseAdForSlotMock: vi.fn(),
  }),
);

vi.mock("@config/sponsors", () => ({
  getActiveSponsorForPlace: getActiveSponsorForPlaceMock,
  getHouseAdForSlot: getHouseAdForSlotMock,
}));

vi.mock("@components/ui/sponsor/SponsorBanner", () => ({
  default: ({ sponsor }: { sponsor: { businessName: string } }) => (
    <div data-testid="paid-sponsor">{sponsor.businessName}</div>
  ),
}));

vi.mock("@components/ui/sponsor/SponsorEmptyState", () => ({
  default: () => <div data-testid="empty-slot">empty</div>,
}));

vi.mock("@components/ui/sponsor/TextHouseAd", () => ({
  default: ({ place }: { place: string }) => (
    <div data-testid="house-ad-slot">{place}</div>
  ),
}));

import { SponsorBannerSlotContent } from "@components/ui/sponsor/SponsorBannerSlot";

describe("SponsorBannerSlot hideHouseAd", () => {
  it("returns null when no paid sponsor exists and hideHouseAd is true", async () => {
    getActiveSponsorForPlaceMock.mockResolvedValueOnce(null);
    const ui = await SponsorBannerSlotContent({
      place: "catalunya",
      hideHouseAd: true,
    });
    expect(ui).toBeNull();
  });

  it("returns null when only an unpaid backfill sponsor exists and hideHouseAd is true", async () => {
    getActiveSponsorForPlaceMock.mockResolvedValueOnce({
      matchedPlace: "catalunya",
      sponsor: {
        businessName: "Backfill Promo",
        imageUrl: "https://example.com/backfill.jpg",
        targetUrl: "https://example.com/backfill",
        geoScope: "country",
        kind: "backfill",
      },
    });
    const ui = await SponsorBannerSlotContent({
      place: "catalunya",
      hideHouseAd: true,
    });
    expect(ui).toBeNull();
  });

  it("preserves backfill rendering when hideHouseAd is false", async () => {
    getActiveSponsorForPlaceMock.mockResolvedValueOnce({
      matchedPlace: "catalunya",
      sponsor: {
        businessName: "Backfill Promo",
        imageUrl: "https://example.com/backfill.jpg",
        targetUrl: "https://example.com/backfill",
        geoScope: "country",
        kind: "backfill",
      },
    });
    const ui = await SponsorBannerSlotContent({
      place: "catalunya",
      hideHouseAd: false,
    });
    const { getByTestId } = render(ui!);
    expect(getByTestId("paid-sponsor")).toHaveTextContent("Backfill Promo");
  });

  it("still renders the paid sponsor when hideHouseAd is true", async () => {
    getActiveSponsorForPlaceMock.mockResolvedValueOnce({
      matchedPlace: "catalunya",
      sponsor: {
        businessName: "Teatre Nacional",
        imageUrl: "https://example.com/banner.jpg",
        targetUrl: "https://example.com",
        geoScope: "country",
        kind: "paid",
      },
    });
    const ui = await SponsorBannerSlotContent({
      place: "catalunya",
      hideHouseAd: true,
    });
    const { getByTestId } = render(ui!);
    expect(getByTestId("paid-sponsor")).toHaveTextContent("Teatre Nacional");
  });

  it("renders house ad CTA by default when hideHouseAd is omitted", async () => {
    getActiveSponsorForPlaceMock.mockResolvedValueOnce(null);
    getHouseAdForSlotMock.mockReturnValueOnce({
      houseAd: { type: "text" },
    });
    const ui = await SponsorBannerSlotContent({ place: "mataro" });
    const { getByTestId } = render(ui!);
    expect(getByTestId("house-ad-slot")).toHaveTextContent("mataro");
  });
});
