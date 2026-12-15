import type {
  EmbedFontFamily,
  EmbedRadius,
  EmbedRgb,
  ResolvedEmbedPalette,
} from "types/embed";

export const DEFAULT_EMBED_ACCENT = "D6002F";

const LIGHT_DEFAULTS = {
  bg: "FFFFFF",
  surface: "F7F7F7",
  text: "18181B",
};

const DARK_DEFAULTS = {
  bg: "111315",
  surface: "1B1E22",
  text: "F4F4F5",
};

export const EMBED_RADIUS_PX: Record<EmbedRadius, number> = {
  none: 0,
  sm: 6,
  md: 12,
  lg: 18,
};

export const EMBED_FONT_STACKS: Record<EmbedFontFamily, string> = {
  sans: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
  serif: "Georgia, 'Iowan Old Style', 'Palatino Linotype', Palatino, 'Times New Roman', serif",
  mono: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', monospace",
};

const HEX_6_RE = /^[0-9A-F]{6}$/;
const HEX_3_RE = /^[0-9A-F]{3}$/;

export function normalizeHexColor(value: string | null | undefined): string | null {
  if (!value) return null;
  const cleaned = value.trim().replace(/^#/, "").toUpperCase();
  if (HEX_6_RE.test(cleaned)) return cleaned;
  if (HEX_3_RE.test(cleaned)) {
    return cleaned
      .split("")
      .map((ch) => ch + ch)
      .join("");
  }
  return null;
}

export function hexToRgb(hex: string): EmbedRgb {
  const normalized = normalizeHexColor(hex) ?? "000000";
  return {
    r: Number.parseInt(normalized.slice(0, 2), 16),
    g: Number.parseInt(normalized.slice(2, 4), 16),
    b: Number.parseInt(normalized.slice(4, 6), 16),
  };
}

export function rgbToHex(rgb: EmbedRgb): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return [clamp(rgb.r), clamp(rgb.g), clamp(rgb.b)]
    .map((n) => n.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
}

export function parseCssColorToHex(
  raw: string,
  minAlpha = 0.8
): string | null {
  const value = raw.trim().toLowerCase();
  if (!value || value === "transparent" || value === "inherit" || value === "initial" || value === "currentcolor") {
    return null;
  }

  if (value.startsWith("#")) {
    const body = value.slice(1);
    if (body.length === 8) {
      const alpha = Number.parseInt(body.slice(6, 8), 16) / 255;
      if (alpha < minAlpha) return null;
      return normalizeHexColor(body.slice(0, 6));
    }
    if (body.length === 4) {
      const alpha = Number.parseInt(body[3] + body[3], 16) / 255;
      if (alpha < minAlpha) return null;
      return normalizeHexColor(body.slice(0, 3));
    }
    return normalizeHexColor(body);
  }

  const rgbMatch = value.match(
    /^rgba?\(\s*(\d+(?:\.\d+)?%?)\s*[,\s]\s*(\d+(?:\.\d+)?%?)\s*[,\s]\s*(\d+(?:\.\d+)?%?)(?:\s*[,/]\s*(var\([^)]+\)|\d*(?:\.\d+)?%?))?\s*\)$/
  );
  if (rgbMatch) {
    const parseChannel = (part: string) =>
      part.endsWith("%")
        ? (Number.parseFloat(part) / 100) * 255
        : Number.parseFloat(part);
    if (rgbMatch[4] !== undefined && !rgbMatch[4].startsWith("var(")) {
      const rawAlpha = rgbMatch[4];
      const alpha = rawAlpha.endsWith("%")
        ? Number.parseFloat(rawAlpha) / 100
        : Number.parseFloat(rawAlpha);
      if (Number.isNaN(alpha) || alpha < minAlpha) return null;
    }
    return rgbToHex({
      r: parseChannel(rgbMatch[1]),
      g: parseChannel(rgbMatch[2]),
      b: parseChannel(rgbMatch[3]),
    });
  }

  const hslMatch = value.match(
    /^hsla?\(\s*(-?\d+(?:\.\d+)?)(?:deg)?\s*[,\s]\s*(\d+(?:\.\d+)?)%\s*[,\s]\s*(\d+(?:\.\d+)?)%(?:\s*[,/]\s*(var\([^)]+\)|\d*(?:\.\d+)?%?))?\s*\)$/
  );
  if (hslMatch) {
    if (hslMatch[4] !== undefined && !hslMatch[4].startsWith("var(")) {
      const rawAlpha = hslMatch[4];
      const alpha = rawAlpha.endsWith("%")
        ? Number.parseFloat(rawAlpha) / 100
        : Number.parseFloat(rawAlpha);
      if (Number.isNaN(alpha) || alpha < minAlpha) return null;
    }
    return hslToHex(
      Number.parseFloat(hslMatch[1]),
      Number.parseFloat(hslMatch[2]) / 100,
      Number.parseFloat(hslMatch[3]) / 100
    );
  }

  if (value === "white") return "FFFFFF";
  if (value === "black") return "000000";

  return null;
}

export function rgbToHsl(rgb: EmbedRgb): { h: number; s: number; l: number } {
  const r = rgb.r / 255;
  const g = rgb.g / 255;
  const b = rgb.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };

  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;

  return { h: h * 60, s, l };
}

export function hslToHex(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(1, s));
  const lig = Math.max(0, Math.min(1, l));
  const c = (1 - Math.abs(2 * lig - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = lig - c / 2;

  let r = 0;
  let g = 0;
  let b = 0;
  if (hue < 60) {
    r = c;
    g = x;
  } else if (hue < 120) {
    r = x;
    g = c;
  } else if (hue < 180) {
    g = c;
    b = x;
  } else if (hue < 240) {
    g = x;
    b = c;
  } else if (hue < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }

  return rgbToHex({
    r: (r + m) * 255,
    g: (g + m) * 255,
    b: (b + m) * 255,
  });
}

export function getRelativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const linearize = (channel: number) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

export function getContrastRatio(hexA: string, hexB: string): number {
  const l1 = getRelativeLuminance(hexA);
  const l2 = getRelativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function isDarkColor(hex: string): boolean {
  return getRelativeLuminance(hex) < 0.35;
}

export function blendHex(hexA: string, hexB: string, ratioB: number): string {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const t = Math.max(0, Math.min(1, ratioB));
  return rgbToHex({
    r: a.r + (b.r - a.r) * t,
    g: a.g + (b.g - a.g) * t,
    b: a.b + (b.b - a.b) * t,
  });
}

export function colorDistance(hexA: string, hexB: string): number {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  return Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);
}

export function pickReadableForeground(bgHex: string): string {
  const whiteContrast = getContrastRatio("FFFFFF", bgHex);
  const darkInk = "111315";
  const darkContrast = getContrastRatio(darkInk, bgHex);
  return whiteContrast >= darkContrast ? "FFFFFF" : darkInk;
}

export function ensureContrastTextColor(
  accentHex: string,
  backgroundHex: string,
  minRatio = 4.5
): string {
  if (getContrastRatio(accentHex, backgroundHex) >= minRatio) {
    return accentHex;
  }

  const { h, s, l } = rgbToHsl(hexToRgb(accentHex));
  const bgIsDark = isDarkColor(backgroundHex);
  let low = bgIsDark ? l : 0.04;
  let high = bgIsDark ? 0.96 : l;
  let best = bgIsDark ? "F4F4F5" : "18181B";

  for (let i = 0; i < 16; i += 1) {
    const mid = (low + high) / 2;
    const candidate = hslToHex(h, Math.min(1, Math.max(s, 0.14)), mid);
    if (getContrastRatio(candidate, backgroundHex) >= minRatio) {
      best = candidate;
      if (bgIsDark) {
        high = mid;
      } else {
        low = mid;
      }
    } else if (bgIsDark) {
      low = mid;
    } else {
      high = mid;
    }
  }

  return best;
}

export function resolveEmbedPalette(input: {
  mode: "light" | "dark";
  accent: string | null;
  bg: string | null;
  surface: string | null;
  text: string | null;
}): ResolvedEmbedPalette {
  const defaults = input.mode === "dark" ? DARK_DEFAULTS : LIGHT_DEFAULTS;
  const bg = normalizeHexColor(input.bg) ?? defaults.bg;
  const bgIsDark = isDarkColor(bg);
  const resolvedMode: "light" | "dark" = bgIsDark ? "dark" : "light";

  const surface =
    normalizeHexColor(input.surface) ??
    (bgIsDark ? blendHex(bg, "FFFFFF", 0.06) : blendHex(bg, "000000", 0.03));

  const surfaceHover = bgIsDark
    ? blendHex(surface, "FFFFFF", 0.06)
    : blendHex(surface, "000000", 0.035);

  const requestedText = normalizeHexColor(input.text);
  const text =
    requestedText && getContrastRatio(requestedText, bg) >= 4.5
      ? requestedText
      : bgIsDark
        ? DARK_DEFAULTS.text
        : LIGHT_DEFAULTS.text;

  const mutedBase = blendHex(text, bg, 0.32);
  const muted =
    getContrastRatio(mutedBase, surface) >= 4.5 &&
    getContrastRatio(mutedBase, bg) >= 4.5
      ? mutedBase
      : ensureContrastTextColor(mutedBase, surface, 4.5);

  const accent = normalizeHexColor(input.accent) ?? DEFAULT_EMBED_ACCENT;
  const accentFg = pickReadableForeground(accent);
  const accentTextOnBg = ensureContrastTextColor(accent, bg, 4.5);
  const accentText =
    getContrastRatio(accentTextOnBg, surface) >= 4.5
      ? accentTextOnBg
      : ensureContrastTextColor(accent, surface, 4.5);

  const accentSoft = blendHex(bg, accent, bgIsDark ? 0.2 : 0.14);
  const border = bgIsDark
    ? blendHex(bg, "FFFFFF", 0.14)
    : blendHex(bg, "000000", 0.11);
  const borderSubtle = bgIsDark
    ? blendHex(bg, "FFFFFF", 0.08)
    : blendHex(bg, "000000", 0.06);

  return {
    mode: resolvedMode,
    accent: `#${accent}`,
    accentFg: `#${accentFg}`,
    accentText: `#${accentText}`,
    accentSoft: `#${accentSoft}`,
    bg: `#${bg}`,
    surface: `#${surface}`,
    surfaceHover: `#${surfaceHover}`,
    text: `#${text}`,
    muted: `#${muted}`,
    border: `#${border}`,
    borderSubtle: `#${borderSubtle}`,
  };
}
