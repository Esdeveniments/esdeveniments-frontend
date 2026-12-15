import { describe, it, expect } from "vitest";
import {
  DEFAULT_EMBED_ACCENT,
  ensureContrastTextColor,
  getContrastRatio,
  isDarkColor,
  normalizeHexColor,
  parseCssColorToHex,
  pickReadableForeground,
  resolveEmbedPalette,
} from "../utils/embed-colors";

describe("embed-colors", () => {
  it("normalizes 3-char and 6-char hex values with or without #", () => {
    expect(normalizeHexColor("#99a797")).toBe("99A797");
    expect(normalizeHexColor("99A797")).toBe("99A797");
    expect(normalizeHexColor("#abc")).toBe("AABBCC");
    expect(normalizeHexColor("not-a-color")).toBeNull();
    expect(normalizeHexColor("#12345")).toBeNull();
    expect(normalizeHexColor(null)).toBeNull();
  });

  it("parses CSS hex, rgb, rgba, hsl, and rejects low-alpha colors", () => {
    expect(parseCssColorToHex("#a6b3a4")).toBe("A6B3A4");
    expect(parseCssColorToHex("rgb(153, 167, 151)")).toBe("99A797");
    expect(parseCssColorToHex("rgb(153 167 151 / 0.9)")).toBe("99A797");
    expect(
      parseCssColorToHex("rgb(153 167 151 / var(--tw-bg-opacity))")
    ).toBe("99A797");
    expect(
      parseCssColorToHex("rgb(153 167 151 / var(--tw-bg-opacity, 1))")
    ).toBe("99A797");
    expect(parseCssColorToHex("rgb(59 130 246 / 0.5)")).toBeNull();
    expect(parseCssColorToHex("rgba(153, 167, 151, 0.2)")).toBeNull();
    expect(parseCssColorToHex("hsl(113, 9%, 62%)")).toBe("97A795");
    expect(parseCssColorToHex("hsl(113 9% 62% / 95%)")).toBe("97A795");
    expect(parseCssColorToHex("hsl(113 9% 62% / 0.2)")).toBeNull();
    expect(parseCssColorToHex("hsl(113 9% 62% / var(--tw-bg-opacity))")).toBe(
      "97A795"
    );
    expect(parseCssColorToHex("#99A79733")).toBeNull();
    expect(parseCssColorToHex("#99A797FF")).toBe("99A797");
    expect(parseCssColorToHex("transparent")).toBeNull();
    expect(parseCssColorToHex("white")).toBe("FFFFFF");
    expect(parseCssColorToHex("black")).toBe("000000");

    const start = performance.now();
    expect(parseCssColorToHex(`rgb(1${" ".repeat(32000)})`)).toBeNull();
    expect(parseCssColorToHex(`hsl(113${" ".repeat(32000)})`)).toBeNull();
    expect(performance.now() - start).toBeLessThan(50);
  });

  it("enforces WCAG AA (>= 4.5:1) contrast for Hotel Moli Cardedeu sage #99A797 on white", () => {
    const rawContrast = getContrastRatio("99A797", "FFFFFF");
    expect(rawContrast).toBeLessThan(4.5);

    const readable = ensureContrastTextColor("99A797", "FFFFFF", 4.5);
    expect(getContrastRatio(readable, "FFFFFF")).toBeGreaterThanOrEqual(4.5);

    const fgOnSage = pickReadableForeground("99A797");
    expect(getContrastRatio(fgOnSage, "99A797")).toBeGreaterThanOrEqual(4.5);
  });

  it("resolves complete WCAG AA palettes for light, dark, and custom backgrounds", () => {
    const moliPalette = resolveEmbedPalette({
      mode: "light",
      accent: "99A797",
      bg: "FFFFFF",
      surface: null,
      text: "000000",
    });

    expect(moliPalette.mode).toBe("light");
    expect(moliPalette.accent).toBe("#99A797");
    expect(moliPalette.bg).toBe("#FFFFFF");
    expect(
      getContrastRatio(moliPalette.accentText.slice(1), moliPalette.bg.slice(1))
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      getContrastRatio(moliPalette.muted.slice(1), moliPalette.surface.slice(1))
    ).toBeGreaterThanOrEqual(4.5);

    const darkPalette = resolveEmbedPalette({
      mode: "dark",
      accent: null,
      bg: null,
      surface: null,
      text: null,
    });
    expect(darkPalette.mode).toBe("dark");
    expect(darkPalette.accent).toBe(`#${DEFAULT_EMBED_ACCENT}`);
    expect(isDarkColor(darkPalette.bg.slice(1))).toBe(true);
    expect(
      getContrastRatio(darkPalette.accentText.slice(1), darkPalette.bg.slice(1))
    ).toBeGreaterThanOrEqual(4.5);
  });

  it("overrides low-contrast custom text color automatically", () => {
    const palette = resolveEmbedPalette({
      mode: "light",
      accent: "99A797",
      bg: "FFFFFF",
      surface: null,
      text: "F0F0F0",
    });
    expect(
      getContrastRatio(palette.text.slice(1), palette.bg.slice(1))
    ).toBeGreaterThanOrEqual(4.5);
  });
});
