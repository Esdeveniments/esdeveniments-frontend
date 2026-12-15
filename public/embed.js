/*
 * Esdeveniments.cat smart embed loader.
 * Auto-adapts to the host website's colors, typography, radius, and language,
 * and smoothly resizes the isolated iframe without scrollbars.
 */
(function () {
  "use strict";

  var DEFAULT_ORIGIN = "https://www.esdeveniments.cat";
  var DEFAULT_LOCALE = "ca";
  var SUPPORTED_LOCALES = { ca: 1, es: 1, en: 1 };
  function resolveOrigin(scriptEl) {
    try {
      if (scriptEl && scriptEl.src) {
        return new URL(scriptEl.src).origin;
      }
    } catch (e) {}
    return DEFAULT_ORIGIN;
  }

  var CURRENT_SCRIPT = document.currentScript;
  var LOADER_ORIGIN =
    CURRENT_SCRIPT && CURRENT_SCRIPT.src
      ? resolveOrigin(CURRENT_SCRIPT)
      : null;
  var frames = (window.__esdevenimentsEmbedFrames =
    window.__esdevenimentsEmbedFrames || {});
  function nextId() {
    window.__esdevenimentsEmbedSeq = (window.__esdevenimentsEmbedSeq || 0) + 1;
    return "esd-" + window.__esdevenimentsEmbedSeq;
  }

  function parseRgb(colorStr) {
    if (!colorStr || colorStr === "transparent") return null;
    var m = colorStr.match(
      /rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)(?:\s*,\s*(\d*(?:\.\d+)?))?\s*\)/
    );
    if (!m) return null;
    var alpha = m[4] !== undefined ? parseFloat(m[4]) : 1;
    if (isNaN(alpha) || alpha < 0.8) return null;
    return {
      r: Math.round(parseFloat(m[1])),
      g: Math.round(parseFloat(m[2])),
      b: Math.round(parseFloat(m[3])),
    };
  }

  function toHex(rgb) {
    if (!rgb) return null;
    var parts = [rgb.r, rgb.g, rgb.b];
    var out = "";
    for (var i = 0; i < parts.length; i++) {
      var n = Math.max(0, Math.min(255, parts[i]));
      var h = n.toString(16);
      out += h.length === 1 ? "0" + h : h;
    }
    return out.toUpperCase();
  }

  function isAccentCandidate(rgb) {
    if (!rgb) return false;
    var max = Math.max(rgb.r, rgb.g, rgb.b);
    var min = Math.min(rgb.r, rgb.g, rgb.b);
    var spread = max - min;
    var lum = (0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b) / 255;
    return spread >= 8 && lum >= 0.08 && lum <= 0.92;
  }

  function detectHostBackground(startEl) {
    var el = startEl;
    while (el && el.nodeType === 1) {
      var bg = parseRgb(window.getComputedStyle(el).backgroundColor);
      if (bg) return toHex(bg);
      el = el.parentElement;
    }
    var bodyBg = document.body
      ? parseRgb(window.getComputedStyle(document.body).backgroundColor)
      : null;
    return bodyBg ? toHex(bodyBg) : null;
  }

  function detectHostText(startEl) {
    var el = startEl || document.body || document.documentElement;
    if (!el) return null;
    var fg = parseRgb(window.getComputedStyle(el).color);
    return fg ? toHex(fg) : null;
  }

  function detectHostFont(startEl) {
    var el = startEl || document.body || document.documentElement;
    if (!el) return null;
    var family = (window.getComputedStyle(el).fontFamily || "")
      .toLowerCase()
      .replace(/\bsans-serif\b/g, "");
    if (/monospace|menlo|consolas|courier|fira code|jetbrains/.test(family)) {
      return "mono";
    }
    if (
      /\b(georgia|garamond|playfair|merriweather|lora|palatino|baskerville|cormorant|times new roman)\b|(?:^|[,\s'"])serif(?=$|[,\s'"])/.test(
        family
      )
    ) {
      return "serif";
    }
    return "sans";
  }

  function detectHostAccentAndRadius() {
    var accent = null;
    var radius = null;
    var rootStyle = window.getComputedStyle(document.documentElement);
    var varNames = [
      "--primary",
      "--color-primary",
      "--brand",
      "--accent",
      "--wp--preset--color--primary",
      "--e-global-color-primary",
    ];
    for (var i = 0; i < varNames.length; i++) {
      var val = (rootStyle.getPropertyValue(varNames[i]) || "").trim();
      if (/^#[0-9a-fA-F]{6}$/.test(val)) {
        accent = val.slice(1).toUpperCase();
        break;
      }
      var rgbVal = parseRgb(val);
      if (isAccentCandidate(rgbVal)) {
        accent = toHex(rgbVal);
        break;
      }
    }

    var selectors = [
      ".bg-primary",
      ".btn-primary",
      ".wp-block-button__link",
      ".elementor-button",
      "button",
      "a.btn",
      "a[class*='btn']",
      "header a",
      "a",
    ];
    for (var s = 0; s < selectors.length; s++) {
      var nodes;
      try {
        nodes = document.querySelectorAll(selectors[s]);
      } catch (e) {
        continue;
      }
      var limit = Math.min(nodes.length, 10);
      for (var n = 0; n < limit; n++) {
        var cs = window.getComputedStyle(nodes[n]);
        if (!accent) {
          var bgRgb = parseRgb(cs.backgroundColor);
          if (isAccentCandidate(bgRgb)) {
            accent = toHex(bgRgb);
          } else {
            var fgRgb = parseRgb(cs.color);
            if (isAccentCandidate(fgRgb)) {
              accent = toHex(fgRgb);
            }
          }
        }
        if (!radius && s < 7) {
          var rPx = parseFloat(cs.borderRadius);
          if (!isNaN(rPx) && rPx >= 0 && rPx < 100) {
            if (rPx <= 1) radius = "none";
            else if (rPx <= 7) radius = "sm";
            else if (rPx <= 14) radius = "md";
            else radius = "lg";
          }
        }
        if (accent && radius) return { accent: accent, radius: radius };
      }
    }
    return { accent: accent, radius: radius };
  }

  function detectLang(explicitLang) {
    var raw = (explicitLang || document.documentElement.lang || DEFAULT_LOCALE)
      .toLowerCase()
      .slice(0, 2);
    return SUPPORTED_LOCALES[raw] ? raw : DEFAULT_LOCALE;
  }

  function stripHash(hex) {
    return hex ? hex.replace(/^#/, "").trim() : "";
  }

  function mountWidget(anchorEl, isScriptTag, origin) {
    if (!anchorEl || anchorEl.getAttribute("data-esd-mounted") === "1") return;
    anchorEl.setAttribute("data-esd-mounted", "1");

    var place = (anchorEl.getAttribute("data-place") || "catalunya")
      .trim()
      .toLowerCase();
    var lang = detectLang(anchorEl.getAttribute("data-lang"));
    var theme = (anchorEl.getAttribute("data-theme") || "auto")
      .trim()
      .toLowerCase();
    var parentForStyle = isScriptTag ? anchorEl.parentElement : anchorEl;

    var accent = stripHash(anchorEl.getAttribute("data-accent"));
    var bg = stripHash(anchorEl.getAttribute("data-bg"));
    var surface = stripHash(anchorEl.getAttribute("data-surface"));
    var text = stripHash(anchorEl.getAttribute("data-text"));
    var radius = anchorEl.getAttribute("data-radius") || "";
    var font = anchorEl.getAttribute("data-font") || "";

    if (theme === "auto") {
      var detected = detectHostAccentAndRadius();
      if (!accent && detected.accent) accent = detected.accent;
      if (!bg) bg = detectHostBackground(parentForStyle) || "";
      if (!text) text = detectHostText(parentForStyle) || "";
      if (!radius && detected.radius) radius = detected.radius;
      if (!font) font = detectHostFont(parentForStyle) || "";
    }

    var id = nextId();
    var params = new URLSearchParams();
    params.set("eid", id);

    var passMap = [
      ["data-category", "category"],
      ["data-date", "date"],
      ["data-free", "free"],
      ["data-limit", "limit"],
      ["data-layout", "layout"],
      ["data-title", "title"],
      ["data-images", "images"],
      ["data-categories", "categories"],
      ["data-header", "header"],
      ["data-footer", "footer"],
    ];
    for (var i = 0; i < passMap.length; i++) {
      var attrVal = anchorEl.getAttribute(passMap[i][0]);
      if (attrVal !== null && attrVal !== "") {
        params.set(passMap[i][1], attrVal);
      }
    }

    var hostCreditLink = !isScriptTag ? anchorEl.querySelector("a[href]") : null;
    if (hostCreditLink && !params.has("footer")) {
      params.set("footer", "0");
    }

    if (theme && theme !== "auto") params.set("theme", theme);
    if (accent) params.set("accent", accent);
    if (bg) params.set("bg", bg);
    if (surface) params.set("surface", surface);
    if (text) params.set("text", text);
    if (radius) params.set("radius", radius);
    if (font) params.set("font", font);

    var hostAttr =
      anchorEl.getAttribute("data-host") ||
      (window.location && window.location.hostname) ||
      "";
    if (hostAttr) params.set("host", hostAttr);

    var localePrefix = lang === DEFAULT_LOCALE ? "" : "/" + lang;
    var iframeSrc =
      origin + localePrefix + "/embed/" + encodeURIComponent(place) + "?" + params.toString();

    var iframe = document.createElement("iframe");
    iframe.src = iframeSrc;
    iframe.title =
      anchorEl.getAttribute("data-title") ||
      (hostCreditLink && hostCreditLink.textContent
        ? hostCreditLink.textContent.trim()
        : "Esdeveniments.cat — " + place);
    iframe.loading = "lazy";
    iframe.referrerPolicy = "strict-origin-when-cross-origin";
    iframe.style.border = "0";
    iframe.style.width = "100%";
    iframe.style.maxWidth = "100%";
    iframe.style.minHeight = "260px";
    iframe.style.height = "460px";
    iframe.style.display = "block";
    iframe.style.overflow = "hidden";

    frames[id] = { iframe: iframe, origin: origin };

    if (isScriptTag && anchorEl.parentNode) {
      anchorEl.parentNode.insertBefore(iframe, anchorEl.nextSibling);
    } else if (hostCreditLink) {
      anchorEl.insertBefore(iframe, anchorEl.firstChild);
      if (!hostCreditLink.getAttribute("style")) {
        hostCreditLink.style.display = "block";
        hostCreditLink.style.marginTop = "6px";
        hostCreditLink.style.fontSize = "12px";
        hostCreditLink.style.lineHeight = "1.4";
        hostCreditLink.style.textAlign = "right";
        hostCreditLink.style.color = "inherit";
        hostCreditLink.style.opacity = "0.75";
        hostCreditLink.style.textDecoration = "none";
      }
    } else {
      anchorEl.appendChild(iframe);
    }

    sendTelemetryPing(
      origin,
      hostAttr,
      place,
      normalizeEnum(
        anchorEl.getAttribute("data-layout"),
        ["list", "cards", "compact"],
        "list"
      ),
      normalizeEnum(theme, ["auto", "light", "dark"], "auto"),
      lang,
      isScriptTag
    );
  }

  function normalizeEnum(raw, allowed, fallback) {
    if (!raw) return fallback;
    var candidate = String(raw).trim().toLowerCase();
    return allowed.indexOf(candidate) !== -1 ? candidate : fallback;
  }

  function sendTelemetryPing(
    origin,
    host,
    place,
    layout,
    theme,
    locale,
    isScriptTag
  ) {
    try {
      if (!host || !place) return;
      var pageHost = (window.location && window.location.hostname) || "";
      if (
        host === "localhost" ||
        host === "127.0.0.1" ||
        host === "[::1]" ||
        pageHost === "localhost" ||
        pageHost === "127.0.0.1" ||
        pageHost === "[::1]" ||
        (window.location && window.location.origin === origin)
      ) {
        return;
      }
      var pinged = (window.__esdevenimentsEmbedPinged =
        window.__esdevenimentsEmbedPinged || {});
      var dedupeKey = host + "|" + place;
      if (pinged[dedupeKey]) return;
      pinged[dedupeKey] = 1;

      var pingUrl = origin + "/api/embed/ping";
      var body = JSON.stringify({
        host: host,
        place: place,
        layout: layout,
        theme: theme,
        locale: locale,
        mode: isScriptTag ? "script" : "container",
      });

      if (typeof fetch === "function") {
        fetch(pingUrl, {
          method: "POST",
          body: body,
          mode: "cors",
          keepalive: true,
          credentials: "omit",
        }).catch(function () {});
      }
    } catch (e) {}
  }

  if (!window.__esdevenimentsEmbedListener) {
    window.__esdevenimentsEmbedListener = true;
    window.addEventListener("message", function (event) {
      var data = event && event.data;
      if (!data || data.type !== "esdeveniments:resize") return;
      var entry = frames[data.id];
      if (!entry || event.origin !== entry.origin) return;
      var height = parseInt(data.height, 10);
      if (!isNaN(height) && height >= 120 && height <= 4000) {
        entry.iframe.style.height = height + "px";
      }
    });
  }

  function resolveContainerOrigin() {
    if (LOADER_ORIGIN) return LOADER_ORIGIN;
    var ownScripts = document.querySelectorAll(
      'script[src*="esdeveniments"][src*="embed.js"], script[data-place][src*="embed.js"]'
    );
    if (ownScripts.length > 0) {
      return resolveOrigin(ownScripts[ownScripts.length - 1]);
    }
    return DEFAULT_ORIGIN;
  }

  function init() {
    var scriptWidgets = document.querySelectorAll(
      'script[data-place][src*="embed.js"]'
    );
    for (var i = 0; i < scriptWidgets.length; i++) {
      var sc = scriptWidgets[i];
      mountWidget(sc, true, resolveOrigin(sc));
    }

    var containerOrigin = resolveContainerOrigin();
    var containers = document.querySelectorAll(
      ".esdeveniments-widget[data-place]"
    );
    for (var j = 0; j < containers.length; j++) {
      mountWidget(containers[j], false, containerOrigin);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
