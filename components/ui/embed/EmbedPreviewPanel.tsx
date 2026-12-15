"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import {
  CheckIcon,
  ClipboardDocumentIcon,
  ArrowTopRightOnSquareIcon,
  ComputerDesktopIcon,
  DeviceTabletIcon,
  DevicePhoneMobileIcon,
} from "@heroicons/react/24/outline";
import type { EmbedPreviewPanelProps } from "types/embed";
import { buildEmbedSnippets } from "@utils/embed-snippet";
import { resolveEmbedPalette } from "@utils/embed-colors";
import { sendGoogleEvent } from "@utils/analytics";

const PREVIEW_FRAME_ID = "builder-preview";

const WIDTH_MODES = [
  { id: "full", maxWidth: "100%", Icon: ComputerDesktopIcon },
  { id: "medium", maxWidth: "520px", Icon: DeviceTabletIcon },
  { id: "sidebar", maxWidth: "340px", Icon: DevicePhoneMobileIcon },
] as const;

export default function EmbedPreviewPanel({
  config,
  siteOrigin,
  iframeTitle,
  detectedHostname,
}: EmbedPreviewPanelProps) {
  const t = useTranslations("Components.EmbedBuilder");
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [widthMode, setWidthMode] = useState<"full" | "medium" | "sidebar">("full");
  const [codeTab, setCodeTab] = useState<"script" | "iframe">("script");
  const [copied, setCopied] = useState(false);
  const [frameHeight, setFrameHeight] = useState(520);

  const snippets = useMemo(
    () => buildEmbedSnippets(siteOrigin, config, iframeTitle),
    [siteOrigin, config, iframeTitle]
  );

  const previewPath = useMemo(() => {
    try {
      const parsed = new URL(snippets.widgetUrl);
      return `${parsed.pathname}${parsed.search}`;
    } catch {
      return snippets.widgetUrl;
    }
  }, [snippets.widgetUrl]);

  const previewSrc = useMemo(() => {
    const sep = previewPath.includes("?") ? "&" : "?";
    return `${previewPath}${sep}eid=${PREVIEW_FRAME_ID}`;
  }, [previewPath]);

  const resolvedPalette = useMemo(
    () =>
      resolveEmbedPalette({
        mode: config.theme === "dark" ? "dark" : "light",
        accent: config.accent,
        bg: config.bg,
        surface: config.surface,
        text: config.text,
      }),
    [config.theme, config.accent, config.bg, config.surface, config.text]
  );

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data;
      if (
        data &&
        data.type === "esdeveniments:resize" &&
        data.id === PREVIEW_FRAME_ID
      ) {
        const nextHeight = Number.parseInt(String(data.height), 10);
        if (!Number.isNaN(nextHeight) && nextHeight >= 160 && nextHeight <= 2400) {
          setFrameHeight(nextHeight);
        }
      }
    };
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, []);

  useEffect(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(
      {
        type: "esdeveniments:theme",
        palette: resolvedPalette,
        radius: config.radius,
        font: config.font,
      },
      window.location.origin
    );
  }, [resolvedPalette, config.radius, config.font]);

  const activeSnippet =
    codeTab === "script" ? snippets.scriptSnippet : snippets.iframeSnippet;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeSnippet);
      setCopied(true);
      sendGoogleEvent("embed_copy_code", {
        context: "embed_builder",
        embed_mode: codeTab,
        place_slug: config.place,
        layout: config.layout,
        theme: config.theme,
        used_auto_detect: Boolean(detectedHostname),
      });
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleSwitchCodeTab = (nextTab: "script" | "iframe") => {
    if (nextTab === codeTab) return;
    setCodeTab(nextTab);
    sendGoogleEvent("embed_tab_switch", {
      context: "embed_builder",
      embed_mode: nextTab,
    });
  };

  const handleOpenPreview = () => {
    sendGoogleEvent("embed_open_preview", {
      context: "embed_builder",
      place_slug: config.place,
      layout: config.layout,
      theme: config.theme,
    });
  };

  const activeWidth =
    WIDTH_MODES.find((m) => m.id === widthMode)?.maxWidth ?? "100%";

  return (
    <div className="stack gap-5 lg:sticky lg:top-24">
      <section className="card-bordered bg-background border-border overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-border bg-muted/40">
          <div className="flex items-center gap-2 min-w-0">
            <span className="label text-foreground-strong">
              {t("previewTitle")}
            </span>
            {detectedHostname && (
              <span className="body-small text-muted-foreground truncate">
                · {detectedHostname}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1" role="group" aria-label={t("previewWidthLabel")}>
            {WIDTH_MODES.map(({ id, Icon }) => {
              const isSelected = widthMode === id;
              const label =
                id === "full"
                  ? t("previewDesktop")
                  : id === "medium"
                    ? t("previewMedium")
                    : t("previewSidebar");
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setWidthMode(id)}
                  aria-pressed={isSelected}
                  title={label}
                  className={`inline-flex items-center gap-1 rounded-button px-2.5 py-1 text-xs font-medium transition-interactive ${
                    isSelected
                      ? "bg-foreground-strong text-background"
                      : "text-muted-foreground hover:text-foreground hover:bg-muted"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">{label}</span>
                </button>
              );
            })}
            <a
              href={previewPath}
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleOpenPreview}
              title={t("previewOpenTab")}
              aria-label={t("previewOpenTab")}
              className="inline-flex items-center justify-center rounded-button p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted transition-interactive"
            >
              <ArrowTopRightOnSquareIcon className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>
        </div>

        <div
          className="p-4 sm:p-5 transition-colors"
          style={{ backgroundColor: resolvedPalette.surface }}
        >
          <div
            className="mx-auto transition-[max-width] duration-200"
            style={{ maxWidth: activeWidth }}
          >
            <iframe
              ref={iframeRef}
              src={previewSrc}
              title={iframeTitle}
              data-testid="embed-preview-iframe"
              width="100%"
              height={frameHeight}
              style={{
                border: 0,
                width: "100%",
                height: `${frameHeight}px`,
                display: "block",
                overflow: "hidden",
              }}
            />
          </div>
        </div>
      </section>

      <section className="card-bordered bg-background border-border">
        <div className="card-body stack gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="heading-4 text-foreground-strong">
              {t("codeTitle")}
            </h2>
            <div className="inline-flex rounded-button border border-border bg-muted p-0.5">
              <button
                type="button"
                onClick={() => handleSwitchCodeTab("script")}
                data-testid="embed-tab-script"
                className={`rounded-button px-3 py-1 text-xs font-semibold transition-interactive ${
                  codeTab === "script"
                    ? "bg-background text-foreground-strong shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {t("codeTabScript")}
              </button>
              <button
                type="button"
                onClick={() => handleSwitchCodeTab("iframe")}
                data-testid="embed-tab-iframe"
                className={`rounded-button px-3 py-1 text-xs font-semibold transition-interactive ${
                  codeTab === "iframe"
                    ? "bg-background text-foreground-strong shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {t("codeTabIframe")}
              </button>
            </div>
          </div>

          <p className="body-small text-muted-foreground">
            {codeTab === "script" ? t("codeScriptHint") : t("codeIframeHint")}
          </p>

          <pre
            data-testid="embed-code-output"
            className="overflow-x-auto rounded-input border border-border bg-muted p-3 text-xs font-mono text-foreground-strong leading-relaxed whitespace-pre-wrap break-words"
          >
            <code>{activeSnippet}</code>
          </pre>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="body-small text-muted-foreground">
              {t("codeFreeNote")}
            </span>
            <button
              type="button"
              onClick={handleCopy}
              data-testid="embed-copy-button"
              className="btn-primary flex items-center gap-2"
            >
              {copied ? (
                <>
                  <CheckIcon className="h-4 w-4" aria-hidden="true" />
                  {t("codeCopied")}
                </>
              ) : (
                <>
                  <ClipboardDocumentIcon className="h-4 w-4" aria-hidden="true" />
                  {t("codeCopyButton")}
                </>
              )}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
