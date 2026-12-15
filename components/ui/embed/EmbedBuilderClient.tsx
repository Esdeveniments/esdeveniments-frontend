"use client";

import { useCallback, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import type {
  DetectSiteOptions,
  EmbedBuilderProps,
  EmbedConfig,
  EmbedDateFilter,
  EmbedFontFamily,
  EmbedLayout,
  EmbedRadius,
  EmbedThemeMode,
} from "types/embed";
import type { AppLocale } from "types/i18n";
import type { PlacePhraseType } from "types/common";
import {
  createDefaultEmbedConfig,
  sanitizeEmbedSlug,
} from "@lib/validation/embed";
import { DEFAULT_EMBED_ACCENT, normalizeHexColor } from "@utils/embed-colors";
import { getCategoryLabel } from "@utils/category-helpers";
import { DEFAULT_FILTER_VALUE } from "@utils/constants";
import { formatPlacePhrases } from "@utils/string-helpers";
import { useDetectSiteBrand } from "@components/hooks/useDetectSiteBrand";
import EmbedSiteDetector from "./EmbedSiteDetector";
import EmbedPlaceAutocomplete from "./EmbedPlaceAutocomplete";
import EmbedPreviewPanel from "./EmbedPreviewPanel";

const LIMIT_OPTIONS = [3, 5, 8, 10] as const;

export default function EmbedBuilderClient({
  places,
  categories,
  siteOrigin,
  initialLocale,
}: EmbedBuilderProps) {
  const t = useTranslations("Components.EmbedBuilder");
  const tCategories = useTranslations("Config.Categories");
  const searchParams = useSearchParams();

  const [config, setConfig] = useState<EmbedConfig>(() => {
    const slug = sanitizeEmbedSlug(searchParams.get("place"), "");
    const isKnownPlace =
      slug === "catalunya" ||
      places.length === 0 ||
      places.some((p) => p.slug === slug);
    const initialPlace = slug && isKnownPlace ? slug : "catalunya";
    return createDefaultEmbedConfig(initialLocale, initialPlace);
  });
  const [accentInput, setAccentInput] = useState<string>("");
  const [bgInput, setBgInput] = useState<string>("");

  const {
    detectSite,
    isDetecting,
    detectedBrand,
    errorCode,
    resetDetection,
  } = useDetectSiteBrand();

  const updateConfig = useCallback(
    <K extends keyof EmbedConfig>(key: K, value: EmbedConfig[K]) => {
      setConfig((prev) => ({ ...prev, [key]: value }));
    },
    []
  );

  const handleDetectSite = useCallback(
    async (rawUrl: string, options?: DetectSiteOptions) => {
      const brand = await detectSite(rawUrl, options);
      if (!brand) return;
      setConfig((prev) => ({
        ...prev,
        place: brand.detectedPlace?.slug ?? prev.place,
        locale: brand.locale ?? prev.locale,
        theme: brand.theme,
        accent: brand.accent,
        bg: brand.bg,
        text: brand.text,
        radius: brand.radius,
        font: brand.font,
        utmSource: brand.hostname,
      }));
      setAccentInput(brand.accent ? `#${brand.accent}` : "");
      setBgInput(brand.bg ? `#${brand.bg}` : "");
    },
    [detectSite]
  );

  const handleResetDetection = useCallback(() => {
    resetDetection();
    setConfig(createDefaultEmbedConfig(initialLocale, "catalunya"));
    setAccentInput("");
    setBgInput("");
  }, [resetDetection, initialLocale]);

  const handleSelectSwatch = useCallback((hex: string) => {
    const normalized = normalizeHexColor(hex);
    if (!normalized) return;
    setConfig((prev) => ({ ...prev, accent: normalized }));
    setAccentInput(`#${normalized}`);
  }, []);

  const handleAccentTextChange = (raw: string) => {
    setAccentInput(raw);
    if (!raw.trim()) {
      updateConfig("accent", null);
      return;
    }
    const normalized = normalizeHexColor(raw);
    if (normalized) {
      updateConfig("accent", normalized);
    }
  };

  const handleBgTextChange = (raw: string) => {
    setBgInput(raw);
    if (!raw.trim()) {
      updateConfig("bg", null);
      return;
    }
    const normalized = normalizeHexColor(raw);
    if (normalized) {
      updateConfig("bg", normalized);
    }
  };

  const selectedPlacePhrases = useMemo(() => {
    if (config.place === "catalunya") {
      return formatPlacePhrases(t("cataloniaShort"), "region", config.locale);
    }
    const found = places.find((p) => p.slug === config.place);
    const label = found?.name ?? config.place;
    const type: PlacePhraseType = found?.type === "CITY" ? "town" : "region";
    return formatPlacePhrases(label, type, config.locale);
  }, [places, config.place, config.locale, t]);

  const placeIn = selectedPlacePhrases.placeIn;
  const placeOf = selectedPlacePhrases.placeOf;

  const iframeTitle =
    config.title?.trim() || t("iframeTitleDefault", { placeOf });

  const colorPickerAccent = `#${config.accent ?? DEFAULT_EMBED_ACCENT}`;
  const colorPickerBg = `#${config.bg ?? (config.theme === "dark" ? "111315" : "FFFFFF")}`;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-5 stack gap-5">
        <EmbedSiteDetector
          isDetecting={isDetecting}
          detectedBrand={detectedBrand}
          errorCode={errorCode}
          selectedAccent={config.accent}
          onDetect={handleDetectSite}
          onSelectSwatch={handleSelectSwatch}
          onReset={handleResetDetection}
        />

        <section
          className="card-bordered bg-background border-border"
          aria-labelledby="embed-content-heading"
        >
          <div className="card-body stack gap-4">
            <h2 id="embed-content-heading" className="heading-4 text-foreground-strong">
              {t("contentTitle")}
            </h2>

            <div className="stack gap-1.5">
              <label htmlFor="embed-place-select" className="label text-foreground-strong">
                {t("placeLabel")}
              </label>
              <EmbedPlaceAutocomplete
                places={places}
                value={config.place}
                onChange={(slug) => updateConfig("place", slug)}
                inputId="embed-place-select"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="stack gap-1.5">
                <label htmlFor="embed-category" className="label text-foreground-strong">
                  {t("categoryLabel")}
                </label>
                <select
                  id="embed-category"
                  value={config.category}
                  onChange={(e) => updateConfig("category", e.target.value)}
                  className="rounded-input border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                >
                  <option value={DEFAULT_FILTER_VALUE}>{t("categoryAll")}</option>
                  {categories.map((cat) => (
                    <option key={cat.slug} value={cat.slug}>
                      {getCategoryLabel(cat.slug, cat.name, (key) =>
                        tCategories(key)
                      )}
                    </option>
                  ))}
                </select>
              </div>

              <div className="stack gap-1.5">
                <label htmlFor="embed-date" className="label text-foreground-strong">
                  {t("dateLabel")}
                </label>
                <select
                  id="embed-date"
                  value={config.byDate}
                  onChange={(e) =>
                    updateConfig("byDate", e.target.value as EmbedDateFilter)
                  }
                  className="rounded-input border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                >
                  <option value="all">{t("dateAll")}</option>
                  <option value="avui">{t("dateToday")}</option>
                  <option value="dema">{t("dateTomorrow")}</option>
                  <option value="cap-de-setmana">{t("dateWeekend")}</option>
                  <option value="setmana">{t("dateWeek")}</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="stack gap-1.5">
                <label htmlFor="embed-limit" className="label text-foreground-strong">
                  {t("limitLabel")}
                </label>
                <select
                  id="embed-limit"
                  value={config.limit}
                  onChange={(e) =>
                    updateConfig("limit", Number.parseInt(e.target.value, 10))
                  }
                  className="rounded-input border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                >
                  {LIMIT_OPTIONS.map((n) => (
                    <option key={n} value={n}>
                      {t("limitCount", { count: n })}
                    </option>
                  ))}
                </select>
              </div>

              <div className="stack gap-1.5">
                <label htmlFor="embed-locale" className="label text-foreground-strong">
                  {t("localeLabel")}
                </label>
                <select
                  id="embed-locale"
                  value={config.locale}
                  onChange={(e) =>
                    updateConfig("locale", e.target.value as AppLocale)
                  }
                  data-testid="embed-locale-select"
                  className="rounded-input border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                >
                  <option value="ca">{t("localeCa")}</option>
                  <option value="es">{t("localeEs")}</option>
                  <option value="en">{t("localeEn")}</option>
                </select>
              </div>
            </div>

            <div className="stack gap-1.5">
              <label htmlFor="embed-custom-title" className="label text-foreground-strong">
                {t("customTitleLabel")}
              </label>
              <input
                id="embed-custom-title"
                type="text"
                maxLength={80}
                value={config.title ?? ""}
                onChange={(e) =>
                  updateConfig("title", e.target.value || null)
                }
                placeholder={t("customTitlePlaceholder", { placeIn })}
                className="rounded-input border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
              />
            </div>

            <label className="flex items-center gap-2.5 text-sm text-foreground cursor-pointer select-none">
              <input
                type="checkbox"
                checked={config.freeOnly}
                onChange={(e) => updateConfig("freeOnly", e.target.checked)}
                className="h-4 w-4 rounded border-input accent-primary"
              />
              {t("freeOnlyLabel")}
            </label>
          </div>
        </section>

        <section
          className="card-bordered bg-background border-border"
          aria-labelledby="embed-style-heading"
        >
          <div className="card-body stack gap-4">
            <h2 id="embed-style-heading" className="heading-4 text-foreground-strong">
              {t("styleTitle")}
            </h2>

            <div className="stack gap-1.5">
              <span className="label text-foreground-strong">
                {t("layoutLabel")}
              </span>
              <div className="grid grid-cols-3 gap-2">
                {(["list", "cards", "compact"] as const).map((layout: EmbedLayout) => {
                  const active = config.layout === layout;
                  const label =
                    layout === "list"
                      ? t("layoutList")
                      : layout === "cards"
                        ? t("layoutCards")
                        : t("layoutCompact");
                  return (
                    <button
                      key={layout}
                      type="button"
                      onClick={() => updateConfig("layout", layout)}
                      aria-pressed={active}
                      data-testid={`embed-layout-${layout}`}
                      className={`rounded-input border px-3 py-2 text-xs font-semibold transition-interactive ${
                        active
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border bg-background text-foreground hover:bg-muted"
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="stack gap-1.5">
              <span className="label text-foreground-strong">
                {t("themeLabel")}
              </span>
              <div className="grid grid-cols-3 gap-2">
                {(["auto", "light", "dark"] as const).map((mode: EmbedThemeMode) => {
                  const active = config.theme === mode;
                  const label =
                    mode === "auto"
                      ? t("themeAuto")
                      : mode === "light"
                        ? t("themeLight")
                        : t("themeDark");
                  return (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => {
                        setConfig((prev) => ({
                          ...prev,
                          theme: mode,
                          bg: null,
                          text: null,
                        }));
                        setBgInput("");
                      }}
                      aria-pressed={active}
                      data-testid={`embed-theme-${mode}`}
                      className={`rounded-input border px-3 py-2 text-xs font-semibold transition-interactive ${
                        active
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border bg-background text-foreground hover:bg-muted"
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="stack gap-1.5">
                <label htmlFor="embed-accent-hex" className="label text-foreground-strong">
                  {t("accentColorLabel")}
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    aria-label={t("accentColorLabel")}
                    value={colorPickerAccent}
                    onChange={(e) => {
                      const hex = normalizeHexColor(e.target.value);
                      if (hex) {
                        updateConfig("accent", hex);
                        setAccentInput(`#${hex}`);
                      }
                    }}
                    className="h-9 w-10 rounded-input border border-input bg-background p-0.5 cursor-pointer shrink-0"
                  />
                  <input
                    id="embed-accent-hex"
                    type="text"
                    autoComplete="off"
                    spellCheck={false}
                    value={accentInput}
                    placeholder={`#${DEFAULT_EMBED_ACCENT}`}
                    onChange={(e) => handleAccentTextChange(e.target.value)}
                    data-testid="embed-accent-input"
                    className="w-full rounded-input border border-input bg-background px-2.5 py-2 text-xs font-mono text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                  />
                </div>
              </div>

              <div className="stack gap-1.5">
                <label htmlFor="embed-bg-hex" className="label text-foreground-strong">
                  {t("bgColorLabel")}
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    aria-label={t("bgColorLabel")}
                    value={colorPickerBg}
                    onChange={(e) => {
                      const hex = normalizeHexColor(e.target.value);
                      if (hex) {
                        updateConfig("bg", hex);
                        setBgInput(`#${hex}`);
                      }
                    }}
                    className="h-9 w-10 rounded-input border border-input bg-background p-0.5 cursor-pointer shrink-0"
                  />
                  <input
                    id="embed-bg-hex"
                    type="text"
                    autoComplete="off"
                    spellCheck={false}
                    value={bgInput}
                    placeholder={t("bgAutoPlaceholder")}
                    onChange={(e) => handleBgTextChange(e.target.value)}
                    data-testid="embed-bg-input"
                    className="w-full rounded-input border border-input bg-background px-2.5 py-2 text-xs font-mono text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="stack gap-1.5">
                <label htmlFor="embed-radius" className="label text-foreground-strong">
                  {t("radiusLabel")}
                </label>
                <select
                  id="embed-radius"
                  value={config.radius}
                  onChange={(e) =>
                    updateConfig("radius", e.target.value as EmbedRadius)
                  }
                  className="rounded-input border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                >
                  <option value="none">{t("radiusNone")}</option>
                  <option value="sm">{t("radiusSm")}</option>
                  <option value="md">{t("radiusMd")}</option>
                  <option value="lg">{t("radiusLg")}</option>
                </select>
              </div>

              <div className="stack gap-1.5">
                <label htmlFor="embed-font" className="label text-foreground-strong">
                  {t("fontLabel")}
                </label>
                <select
                  id="embed-font"
                  value={config.font}
                  onChange={(e) =>
                    updateConfig("font", e.target.value as EmbedFontFamily)
                  }
                  className="rounded-input border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
                >
                  <option value="sans">{t("fontSans")}</option>
                  <option value="serif">{t("fontSerif")}</option>
                  <option value="mono">{t("fontMono")}</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap gap-4 pt-1">
              <label className="flex items-center gap-2 text-sm text-foreground cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={config.showImages}
                  onChange={(e) => updateConfig("showImages", e.target.checked)}
                  className="h-4 w-4 rounded border-input accent-primary"
                />
                {t("toggleImages")}
              </label>
              <label className="flex items-center gap-2 text-sm text-foreground cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={config.showHeader}
                  onChange={(e) => updateConfig("showHeader", e.target.checked)}
                  className="h-4 w-4 rounded border-input accent-primary"
                />
                {t("toggleHeader")}
              </label>
              <label className="flex items-center gap-2 text-sm text-foreground cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={config.showCategory}
                  onChange={(e) =>
                    updateConfig("showCategory", e.target.checked)
                  }
                  className="h-4 w-4 rounded border-input accent-primary"
                />
                {t("toggleCategories")}
              </label>
            </div>
          </div>
        </section>
      </div>

      <div className="lg:col-span-7">
        <EmbedPreviewPanel
          config={config}
          siteOrigin={siteOrigin}
          iframeTitle={iframeTitle}
          detectedHostname={detectedBrand?.hostname ?? null}
        />
      </div>
    </div>
  );
}
