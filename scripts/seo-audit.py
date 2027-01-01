#!/usr/bin/env python3
"""
Automated SEO audit: Google Search Console + Google Analytics 4.

Outputs structured JSON for trend comparison and Markdown for GitHub Issues.
Designed to run in GitHub Actions with a GCP service account.

Usage:
  python scripts/seo-audit.py [--previous path/to/previous.json]

Environment:
  GOOGLE_APPLICATION_CREDENTIALS - path to GCP service account key JSON
  GSC_SITE_URL                   - Search Console property (default: https://www.esdeveniments.cat/)
  GA4_PROPERTY_ID                - GA4 property ID (default: 406884331)
  SEO_AUDIT_OUTPUT_DIR           - output directory (default: current dir)
"""

import json
import os
import re
import argparse
from datetime import datetime, timedelta, timezone
from collections import defaultdict
from urllib.parse import urlparse

try:
    import google.auth
    import requests
    from googleapiclient.discovery import build
    from google.analytics.data_v1beta import BetaAnalyticsDataClient
    from google.analytics.data_v1beta.types import (
        RunReportRequest, DateRange, Dimension, Metric, OrderBy,
        FilterExpression, FilterExpressionList, Filter,
    )
except ImportError:
    google = None
    requests = None

# ─── CONFIGURATION ───
SITE = os.environ.get("GSC_SITE_URL", "https://www.esdeveniments.cat/")
GA_PROPERTY = f"properties/{os.environ.get('GA4_PROPERTY_ID', '406884331')}"
OUTPUT_DIR = os.environ.get("SEO_AUDIT_OUTPUT_DIR", ".")
BRAND_NAME = "esdeveniments.cat"


def is_brand_query(query):
    # "esdeveniments" alone is the generic Catalan word for "events"; only the
    # domain form ("esdeveniments.cat", "esdeveniments cat") is the brand, not
    # "esdeveniments catalunya".
    return re.search(r"\besdeveniments\W*cat\b", query.lower()) is not None

# Detection thresholds
QUICK_WIN_MIN_IMPRESSIONS = 100
QUICK_WIN_MAX_CTR = 0.03
STRIKING_MIN_POS = 5
STRIKING_MAX_POS = 20
STRIKING_MIN_IMPRESSIONS = 10
HIGH_BOUNCE_MIN_SESSIONS = 20
HIGH_BOUNCE_THRESHOLD = 0.7
BOUNCE_DIVERGENCE_THRESHOLD = 0.15
LOW_USAGE_THRESHOLD = 50
# Distinct users who got 0 results for a term before it counts as a content gap.
# Same floor as CONTENT_GAP_MIN_USERS in ga-dashboard.py.
CONTENT_GAP_MIN_USERS = 3
# KPIs compare two overlapping 90-day windows spaced ~14 days apart, so a 30%
# two-week drop moves the 90-day sum by ~4.7%: 2% filters rounding/jitter, 2-10%
# surfaces as P2, and >=10% fires P1.
KPI_NOISE_THRESHOLD = 0.02
KPI_SEVERE_DROP_THRESHOLD = 0.10
POSITION_NOISE_DELTA = 0.5
POSITION_SEVERE_DELTA = 2.0
BOUNCE_NOISE_DELTA = 0.02
BOUNCE_SEVERE_DELTA = 0.05

# Custom GA4 events to track
TRACKED_CUSTOM_EVENTS = [
    "filter_change", "search", "share", "share_error", "add_to_calendar",
    "add_to_calendar_view", "load_more", "outbound_click", "view_event_page",
    "hero_cta_click", "sponsor_click", "select_category", "home_chip_click",
    "ai_referrer", "select_event", "search_results_loaded", "filters_open",
    "filter_chip_click", "filter_remove", "restaurant_section_view",
    "restaurant_promote_click", "location_selected", "hero_date_filter_toggle",
    "favorite_add", "favorite_remove", "favorites_limit_reached",
    "publish_form_start", "publish_field_interact", "publish_form_abandon",
    "publish_submit_attempt", "publish_submit_blocked", "publish_error",
    "publish_success", "publish_preview_open", "publish_test_url_click",
    "sticky_cta_click", "related_event_click", "explore_more_click",
    "category_quicklink_click",
    "section_view", "card_impression_batch", "listing_scroll_depth",
    "zero_results", "favorites_page_view", "pwa_install_prompt", "pwa_installed",
    "date_filter_click", "explore_nearby_click", "house_ad_click",
    "ad_impression", "ad_click",
]

# AI referrer platforms (shared between traffic computation and breakdown)
AI_PLATFORMS = ["chatgpt", "perplexity", "copilot", "gemini", "claude", "bing.com/chat"]

# Expired event date pattern (Catalan date format in URLs)
# Event pages are noindexed this many days after the event ends. Keep in sync
# with EXPIRED_EVENT_NOINDEX_DAYS in utils/constants.ts (a test checks it).
EXPIRED_EVENT_NOINDEX_DAYS = 60
# Only recent impressions count: a 90-day total is mostly earned while the
# event was still live.
EXPIRED_EVENT_RECENT_DAYS = 14
EXPIRED_EVENT_DATE_RE = re.compile(r"(\d{1,2})-de-(\w+)-del-(\d{4})")
CATALAN_MONTHS = {
    "gener": 1, "febrer": 2, "marc": 3, "abril": 4, "maig": 5, "juny": 6,
    "juliol": 7, "agost": 8, "setembre": 9, "octubre": 10, "novembre": 11, "desembre": 12,
}

# 3-segment URL path prefixes to exclude from indexing checks
THREE_SEGMENT_EXCLUDE = ("e", "noticies", "api", "sitemap-places")

# Routes that aren't places; any other first path segment is a place (town,
# comarca, province or catalunya). Mirrors NON_PLACE_FIRST_SEGMENTS and
# FESTIVITY_SLUGS in utils/middleware-redirects.ts, the source of truth;
# test/middleware-redirects-non-place.test.ts keeps them in sync.
NON_PLACE_SEGMENTS = {
    "e", "e2e", "noticies", "perfil", "publica", "patrocina", "login",
    "iniciar-sessio", "registre", "preferits", "qui-som", "politica-privacitat",
    "termes-servei", "sitemap", "offline", "developers", "festa-major",
    "festes-majors", "cavalcades-de-reis", "fires-de-nadal", "pessebres-vivents",
    "carnaval",
    "api", "agent-view", "ask", "docs", "mcp", "openapi", "sitemap-events",
    "sitemap-places",
}
PLACE_KEYWORDS_PLACES = 30
PLACE_KEYWORDS_QUERIES = 5

# Features to check for low engagement
LOW_USAGE_FEATURES = ["share", "add_to_calendar"]

# Core Web Vitals thresholds: (good_max, poor_min, unit)
CWV_THRESHOLDS = {
    "LCP": (2500, 4000, "ms"), "CLS": (0.1, 0.25, ""), "INP": (200, 500, "ms"),
    "FCP": (1800, 3000, "ms"), "TTFB": (800, 1800, "ms"),
}

# i18n locale prefixes for URL parsing
I18N_EVENT_PREFIXES = [("/es/e/", "es"), ("/en/e/", "en"), ("/e/", "ca")]
LOCALE_PATH_PREFIXES = ["/es/", "/en/"]

TODAY = datetime.now(timezone.utc)
END = (TODAY - timedelta(days=3)).strftime("%Y-%m-%d")
START_90 = (TODAY - timedelta(days=93)).strftime("%Y-%m-%d")
START_30 = (TODAY - timedelta(days=32)).strftime("%Y-%m-%d")
START_RECENT = (TODAY - timedelta(days=EXPIRED_EVENT_RECENT_DAYS + 2)).strftime("%Y-%m-%d")
END_PREV = (TODAY - timedelta(days=33)).strftime("%Y-%m-%d")
START_PREV = (TODAY - timedelta(days=62)).strftime("%Y-%m-%d")

# ─── AUTH ───
gsc = None
ga = None


def init_clients():
    global gsc, ga
    if google is None:
        print("❌ Missing google-api-python-client / google-analytics-data dependencies.")
        raise SystemExit(1)
    try:
        credentials, _project = google.auth.default(
            scopes=[
                "https://www.googleapis.com/auth/webmasters.readonly",
                "https://www.googleapis.com/auth/analytics.readonly",
            ]
        )
        gsc = build("searchconsole", "v1", credentials=credentials)
        ga = BetaAnalyticsDataClient(credentials=credentials)
    except Exception as e:
        print(f"❌ Authentication failed: {e}")
        print("Set GOOGLE_APPLICATION_CREDENTIALS or configure ADC.")
        raise SystemExit(1)

# Country filter for GA4 (set via --country arg, applied to all GA reports)
GA_COUNTRY_FILTER = None  # set in main()


# ─── HELPERS ───
def gsc_query(dims, start, end, limit=500, filters=None):
    body = {"startDate": start, "endDate": end, "dimensions": dims, "rowLimit": limit}
    if filters:
        body["dimensionFilterGroups"] = [{"filters": filters}]
    try:
        return gsc.searchanalytics().query(siteUrl=SITE, body=body).execute().get("rows", [])
    except Exception as e:
        print(f"⚠️ GSC query failed (dims={dims}): {e}")
        return []


def ga_report(dimensions, metrics, start=START_90, end=END, limit=25, dim_filter=None):
    req = RunReportRequest(
        property=GA_PROPERTY,
        date_ranges=[DateRange(start_date=start, end_date=end)],
        dimensions=[Dimension(name=d) for d in dimensions],
        metrics=[Metric(name=m) for m in metrics],
        order_bys=[OrderBy(metric=OrderBy.MetricOrderBy(metric_name=metrics[0]), desc=True)],
        limit=limit,
    )
    # Merge country filter with any existing dimension filter
    combined = dim_filter
    if GA_COUNTRY_FILTER:
        if combined:
            combined = FilterExpression(
                and_group=FilterExpressionList(
                    expressions=[GA_COUNTRY_FILTER, combined]
                )
            )
        else:
            combined = GA_COUNTRY_FILTER
    if combined:
        req.dimension_filter = combined
    try:
        resp = ga.run_report(req)
    except Exception as e:
        print(f"⚠️ GA4 report failed (dims={dimensions}): {e}")
        return []
    return [
        {
            "dims": [v.value for v in row.dimension_values],
            "metrics": [v.value for v in row.metric_values],
        }
        for row in resp.rows
    ]


def sanitize_md(text):
    """Escape Markdown special characters that could break tables."""
    return re.sub(r"([\|*_`\[\]\(\)])", r"\\\1", str(text))


def place_of(url):
    """The place slug of a listing page URL, or None for events and other pages."""
    segments = [s for s in urlparse(url).path.split("/") if s]
    if segments[:1] in (["es"], ["en"]):
        segments = segments[1:]
    first = segments[0] if segments else None
    if not first or first in NON_PLACE_SEGMENTS or "." in first:
        return None
    return first


def locale_neutral_path(url):
    """The URL's path without its /es or /en prefix, so the locales of one page match."""
    segments = [s for s in urlparse(url).path.split("/") if s]
    if segments[:1] in (["es"], ["en"]):
        segments = segments[1:]
    return "/" + "/".join(segments)


def find_cannibalization(rows):
    """Queries that rank on 2+ different pages. The ca/es/en URLs of one page
    count as one: that's hreflang, reported in the i18n section."""
    q_pages = defaultdict(list)
    for r in rows:
        q_pages[r["keys"][0]].append(
            {
                "page": r["keys"][1],
                "position": round(r["position"], 1),
                "clicks": r["clicks"],
                "impressions": r["impressions"],
            }
        )
    return sorted(
        [
            {"query": q, "total_impressions": sum(p["impressions"] for p in pages), "pages": pages}
            for q, pages in q_pages.items()
            if len({locale_neutral_path(p["page"]) for p in pages}) >= 2
        ],
        key=lambda x: x["total_impressions"],
        reverse=True,
    )[:20]


def find_query_trends(recent_rows, previous_rows):
    """Impression changes of the queries returned for both periods. Search
    Console returns top rows by clicks, not all of them, so a query missing from
    one period has an unknown count there, not 0."""
    previous = {r["keys"][0]: r for r in previous_rows}
    trends = []
    for r in recent_rows:
        p = previous.get(r["keys"][0])
        if not p:
            continue
        trends.append({
            "query": r["keys"][0],
            "clicks_now": r["clicks"],
            "clicks_prev": p["clicks"],
            "impressions_now": r["impressions"],
            "impressions_prev": p["impressions"],
            "impressions_delta": r["impressions"] - p["impressions"],
        })
    return {
        "rising": sorted(trends, key=lambda x: x["impressions_delta"], reverse=True)[:15],
        "declining": sorted(trends, key=lambda x: x["impressions_delta"])[:15],
    }


def find_expired_events(rows, window_start):
    """Event pages with impressions in a window that starts on `window_start`
    (a date) whose slug date is more than EXPIRED_EVENT_NOINDEX_DAYS before it.
    The slug carries the start date, so a long multi-day event can still show up."""
    cutoff = window_start - timedelta(days=EXPIRED_EVENT_NOINDEX_DAYS)
    expired_events = []
    for r in rows:
        url = r["keys"][0]
        if "/e/" not in url:
            continue
        match = EXPIRED_EVENT_DATE_RE.search(url)
        if not match:
            continue
        day, month_name, year = match.groups()
        month_num = CATALAN_MONTHS.get(month_name)
        if not month_num:
            continue
        try:
            event_date = datetime(int(year), month_num, int(day)).date()
        except ValueError:
            continue
        if event_date < cutoff:
            expired_events.append({
                "page": url,
                "event_date": event_date.isoformat(),
                "impressions": r["impressions"],
                "clicks": r["clicks"],
                "position": round(r["position"], 1),
            })
    return sorted(expired_events, key=lambda r: r["impressions"], reverse=True)[:15]


def safe_float(val, default=0.0):
    try:
        return float(val)
    except (ValueError, TypeError):
        return default


def safe_int(val, default=0):
    try:
        return int(val)
    except (ValueError, TypeError):
        return default


def fetch_psi_data(url, strategy="MOBILE"):
    """Fetch CWV from PageSpeed Insights API (free, no auth needed with API key)."""
    api_key = os.environ.get("PSI_API_KEY", "")
    params = {"url": url, "category": "PERFORMANCE", "strategy": strategy}
    if api_key:
        params["key"] = api_key
    try:
        resp = requests.get(
            "https://www.googleapis.com/pagespeedonline/v5/runPagespeed",
            params=params,
            timeout=60,
        )
        if resp.status_code == 200:
            return resp.json()
        print(f"⚠️ PSI API returned {resp.status_code} for {strategy}")
    except requests.exceptions.Timeout:
        print(f"⚠️ PSI API timed out for {strategy}")
    except Exception as e:
        print(f"⚠️ PSI API error for {strategy}: {e}")
    return None


def parse_psi_cwv(psi_data):
    """Extract CWV metrics from PSI response (CrUX field data + Lighthouse score)."""
    if not psi_data:
        return None
    result = {}
    # CrUX field data (real user metrics)
    crux = psi_data.get("loadingExperience", {}).get("metrics", {})
    metric_map = {
        "LARGEST_CONTENTFUL_PAINT_MS": "LCP",
        "CUMULATIVE_LAYOUT_SHIFT_SCORE": "CLS",
        "INTERACTION_TO_NEXT_PAINT": "INP",
        "FIRST_CONTENTFUL_PAINT_MS": "FCP",
        "EXPERIMENTAL_TIME_TO_FIRST_BYTE": "TTFB",
    }
    for key, label in metric_map.items():
        m = crux.get(key, {})
        p75 = m.get("percentile")
        if p75 is not None:
            p75 = float(p75)
            # PSI returns CLS percentile as integer (12 = 0.12 CLS)
            result[label] = p75 / 100 if label == "CLS" else p75
        cat = m.get("category")
        if cat:
            result[f"{label}_category"] = cat  # FAST / AVERAGE / SLOW
    # Lighthouse performance score (0-1)
    lh = psi_data.get("lighthouseResult", {}).get("categories", {}).get("performance", {})
    score = lh.get("score")
    if score is not None:
        result["lighthouse_score"] = round(score * 100)
    return result if result else None


def collect_cwv_data():
    """Collect Core Web Vitals via PageSpeed Insights API."""
    print("🔬 Collecting Core Web Vitals (PageSpeed Insights)...")
    data = {}
    for strategy, label in [("MOBILE", "mobile"), ("DESKTOP", "desktop")]:
        psi = fetch_psi_data(SITE, strategy)
        parsed = parse_psi_cwv(psi)
        if parsed:
            data[label] = parsed
    # Compute overall as mobile (Google uses mobile-first indexing)
    if "mobile" in data:
        data["overall"] = data["mobile"]
    return data


# ═══════════════════════════════════════════════════════════════
# DATA COLLECTION
# ═══════════════════════════════════════════════════════════════

def collect_gsc_data():
    """Collect all Google Search Console metrics."""
    print("📊 Collecting GSC data...")
    data = {}

    # Overall KPIs
    overall = gsc_query([], START_90, END)
    if overall:
        r = overall[0]
        data["kpis"] = {
            "clicks": r["clicks"],
            "impressions": r["impressions"],
            "ctr": round(r["ctr"], 4),
            "position": round(r["position"], 1),
        }
    else:
        data["kpis"] = {"clicks": 0, "impressions": 0, "ctr": 0, "position": 0}

    # Quick wins: high impressions, low CTR
    rows = gsc_query(["page"], START_90, END, limit=200)
    data["quick_wins"] = sorted(
        [
            {
                "page": r["keys"][0],
                "clicks": r["clicks"],
                "impressions": r["impressions"],
                "ctr": round(r["ctr"], 4),
                "position": round(r["position"], 1),
            }
            for r in rows
            if r["impressions"] >= QUICK_WIN_MIN_IMPRESSIONS and r["ctr"] < QUICK_WIN_MAX_CTR
        ],
        key=lambda r: r["impressions"],
        reverse=True,
    )[:25]

    # Striking distance: position 5-20
    rows = gsc_query(["query", "page"], START_90, END, limit=500)
    data["striking_distance"] = sorted(
        [
            {
                "query": r["keys"][0],
                "page": r["keys"][1],
                "clicks": r["clicks"],
                "impressions": r["impressions"],
                "ctr": round(r["ctr"], 4),
                "position": round(r["position"], 1),
            }
            for r in rows
            if STRIKING_MIN_POS <= r["position"] <= STRIKING_MAX_POS and r["impressions"] >= STRIKING_MIN_IMPRESSIONS
        ],
        key=lambda r: r["impressions"],
        reverse=True,
    )[:30]

    data["cannibalization"] = find_cannibalization(rows)

    # Content gaps: impressions but 0 clicks at position 20+
    gaps_rows = gsc_query(["query"], START_90, END, 500)
    data["content_gaps"] = sorted(
        [
            {
                "query": r["keys"][0],
                "impressions": r["impressions"],
                "position": round(r["position"], 1),
            }
            for r in gaps_rows
            if r["clicks"] == 0 and r["position"] >= 20 and r["impressions"] >= 5
        ],
        key=lambda r: r["impressions"],
        reverse=True,
    )[:30]

    # Top performers: best CTR (min 50 impressions)
    perf_rows = gsc_query(["page"], START_90, END, 200)
    data["top_performers"] = sorted(
        [
            {
                "page": r["keys"][0],
                "clicks": r["clicks"],
                "impressions": r["impressions"],
                "ctr": round(r["ctr"], 4),
                "position": round(r["position"], 1),
            }
            for r in perf_rows
            if r["impressions"] >= 50
        ],
        key=lambda r: r["ctr"],
        reverse=True,
    )[:20]

    # Device breakdown
    data["devices"] = {}
    for device in ["MOBILE", "DESKTOP"]:
        dev_rows = gsc_query(
            ["page"], START_90, END, 10,
            filters=[{"dimension": "device", "operator": "equals", "expression": device}],
        )
        data["devices"][device.lower()] = [
            {
                "page": r["keys"][0],
                "clicks": r["clicks"],
                "ctr": round(r["ctr"], 4),
                "position": round(r["position"], 1),
            }
            for r in dev_rows
        ]

    # Trends: last 30d vs previous 30d
    data["trends"] = find_query_trends(
        gsc_query(["query"], START_30, END, limit=25000),
        gsc_query(["query"], START_PREV, END_PREV, limit=25000),
    )

    # Search appearance (rich results)
    sa_rows = gsc_query(["searchAppearance"], START_90, END)
    data["search_appearance"] = [
        {
            "type": r["keys"][0],
            "clicks": r["clicks"],
            "impressions": r["impressions"],
            "ctr": round(r["ctr"], 4),
        }
        for r in sa_rows
    ]

    # ── ENHANCED DETECTIONS ──

    # i18n cannibalization: same slug appearing under /e/, /es/e/, /en/e/
    i18n_cannibal = defaultdict(list)
    # Rows come most clicks first; zero-click (dead) pages are only in the long tail.
    all_pages_rows = gsc_query(["page"], START_90, END, limit=5000)
    for r in all_pages_rows:
        url = r["keys"][0]
        for prefix, locale in I18N_EVENT_PREFIXES:
            if prefix in url:
                slug = url.split(prefix)[-1].rstrip("/")
                i18n_cannibal[slug].append({
                    "locale": locale,
                    "page": url,
                    "clicks": r["clicks"],
                    "impressions": r["impressions"],
                    "ctr": round(r["ctr"], 4),
                    "position": round(r["position"], 1),
                })
                break
    # Only flag when genuinely different locales compete (not same locale dupes)
    data["i18n_cannibalization"] = sorted(
        [
            {"slug": slug, "total_impressions": sum(p["impressions"] for p in pages), "pages": pages}
            for slug, pages in i18n_cannibal.items()
            if len(set(p["locale"] for p in pages)) >= 2
        ],
        key=lambda x: x["total_impressions"],
        reverse=True,
    )[:15]

    # 3-segment URLs indexed (should not be): /place/date/category
    # Must have exactly 3 path segments after optional locale prefix
    # e.g., /catalunya/cap-de-setmana/fires-i-mercats or /es/tarragona/avui/familia
    data["three_segment_indexed"] = []
    for r in all_pages_rows:
        url = r["keys"][0]
        # Parse path, strip site URL and locale prefix
        path = url.replace(SITE, "/").rstrip("/")
        # Remove locale prefix if present
        for lp in LOCALE_PATH_PREFIXES:
            if path.startswith(lp):
                path = "/" + path[len(lp):]
                break
        segments = [s for s in path.split("/") if s]
        # 3 segments = place/date/category (exclude /e/ event detail, /noticies/, /api/, /sitemap)
        if len(segments) == 3 and segments[0] not in THREE_SEGMENT_EXCLUDE:
            data["three_segment_indexed"].append({
                "page": r["keys"][0],
                "clicks": r["clicks"],
                "impressions": r["impressions"],
                "position": round(r["position"], 1),
            })
    data["three_segment_indexed"] = sorted(
        data["three_segment_indexed"],
        key=lambda r: r["impressions"],
        reverse=True,
    )[:20]

    # Dead pages: high impressions, 0 clicks (wasted crawl budget)
    data["dead_pages"] = sorted(
        [
            {
                "page": r["keys"][0],
                "impressions": r["impressions"],
                "position": round(r["position"], 1),
            }
            for r in all_pages_rows
            if r["clicks"] == 0 and r["impressions"] >= 20
        ],
        key=lambda r: r["impressions"],
        reverse=True,
    )[:15]

    # Keywords per place: the non-brand queries that bring people to a town's
    # (or comarca's) listing pages, all dates, categories and languages together.
    place_rows = gsc_query(
        ["query", "page"], START_90, END, limit=25000,
        filters=[{"dimension": "page", "operator": "excludingRegex", "expression": "/e/"}],
    )
    places = defaultdict(lambda: {"clicks": 0, "impressions": 0, "queries": defaultdict(
        lambda: {"clicks": 0, "impressions": 0, "position_sum": 0.0})})
    for r in place_rows:
        query, page = r["keys"]
        place = place_of(page)
        if not place or is_brand_query(query):
            continue
        totals = places[place]
        totals["clicks"] += r["clicks"]
        totals["impressions"] += r["impressions"]
        q = totals["queries"][query]
        q["clicks"] += r["clicks"]
        q["impressions"] += r["impressions"]
        q["position_sum"] += r["position"] * r["impressions"]
    data["town_keywords"] = [
        {
            "place": place,
            "clicks": totals["clicks"],
            "impressions": totals["impressions"],
            "queries": [
                {
                    "query": query,
                    "clicks": q["clicks"],
                    "impressions": q["impressions"],
                    "position": round(q["position_sum"] / q["impressions"], 1) if q["impressions"] else None,
                }
                for query, q in sorted(
                    totals["queries"].items(), key=lambda item: item[1]["impressions"], reverse=True
                )[:PLACE_KEYWORDS_QUERIES]
            ],
        }
        for place, totals in sorted(places.items(), key=lambda item: item[1]["impressions"], reverse=True)[
            :PLACE_KEYWORDS_PLACES
        ]
    ]

    # AI Overview zero-click: queries at position 1-3 with 0 clicks
    # High position + 0 clicks strongly suggests AI Overview is answering the query
    query_rows = gsc_query(["query"], START_90, END, limit=500)
    data["ai_overview_suspects"] = sorted(
        [
            {
                "query": r["keys"][0],
                "impressions": r["impressions"],
                "position": round(r["position"], 1),
                "ctr": round(r["ctr"], 4),
            }
            for r in query_rows
            if r["position"] <= 3 and r["clicks"] == 0 and r["impressions"] >= 10
        ],
        key=lambda r: r["impressions"],
        reverse=True,
    )[:15]

    # Expired/past events still indexed: event pages with recent impressions
    recent_event_rows = gsc_query(
        ["page"], START_RECENT, END, limit=5000,
        filters=[{"dimension": "page", "operator": "contains", "expression": "/e/"}],
    )
    data["expired_events_indexed"] = find_expired_events(
        recent_event_rows, datetime.strptime(START_RECENT, "%Y-%m-%d").date()
    )

    return data


def collect_ga4_data():
    """Collect all Google Analytics 4 metrics."""
    print("📈 Collecting GA4 data...")
    data = {}

    # Top pages
    data["top_pages"] = [
        {
            "page": r["dims"][0],
            "sessions": safe_int(r["metrics"][0]),
            "engaged": safe_int(r["metrics"][1]),
            "bounce_rate": round(safe_float(r["metrics"][2]), 3),
            "duration": round(safe_float(r["metrics"][3]), 1),
        }
        for r in ga_report(
            ["pagePath"],
            ["sessions", "engagedSessions", "bounceRate", "averageSessionDuration"],
            limit=30,
        )
    ]

    # Traffic sources
    data["traffic_sources"] = [
        {
            "source": r["dims"][0],
            "medium": r["dims"][1],
            "sessions": safe_int(r["metrics"][0]),
            "engaged": safe_int(r["metrics"][1]),
            "bounce_rate": round(safe_float(r["metrics"][2]), 3),
        }
        for r in ga_report(
            ["sessionSource", "sessionMedium"],
            ["sessions", "engagedSessions", "bounceRate"],
            limit=20,
        )
    ]

    # Organic landing pages
    organic_filter = FilterExpression(
        filter=Filter(field_name="sessionMedium", string_filter=Filter.StringFilter(value="organic"))
    )
    data["organic_landing_pages"] = [
        {
            "page": r["dims"][0],
            "sessions": safe_int(r["metrics"][0]),
            "bounce_rate": round(safe_float(r["metrics"][2]), 3),
            "duration": round(safe_float(r["metrics"][3]), 1),
        }
        for r in ga_report(
            ["landingPage"],
            ["sessions", "engagedSessions", "bounceRate", "averageSessionDuration"],
            limit=25,
            dim_filter=organic_filter,
        )
    ]

    # Device categories
    data["devices"] = [
        {
            "device": r["dims"][0],
            "sessions": safe_int(r["metrics"][0]),
            "engaged": safe_int(r["metrics"][1]),
            "bounce_rate": round(safe_float(r["metrics"][2]), 3),
            "duration": round(safe_float(r["metrics"][3]), 1),
        }
        for r in ga_report(
            ["deviceCategory"],
            ["sessions", "engagedSessions", "bounceRate", "averageSessionDuration"],
        )
    ]

    # Channel groups
    data["channels"] = [
        {
            "channel": r["dims"][0],
            "sessions": safe_int(r["metrics"][0]),
            "bounce_rate": round(safe_float(r["metrics"][2]), 3),
            "duration": round(safe_float(r["metrics"][3]), 1),
            "pages_per_session": round(safe_float(r["metrics"][4]), 1),
        }
        for r in ga_report(
            ["sessionDefaultChannelGroup"],
            ["sessions", "engagedSessions", "bounceRate", "averageSessionDuration", "screenPageViewsPerSession"],
            limit=10,
        )
    ]

    # Custom events tracking (single batched API call)
    data["custom_events"] = {}
    rows = ga_report(
        ["eventName"], ["eventCount", "totalUsers"],
        dim_filter=FilterExpression(
            filter=Filter(
                field_name="eventName",
                in_list_filter=Filter.InListFilter(values=TRACKED_CUSTOM_EVENTS),
            )
        ),
        limit=len(TRACKED_CUSTOM_EVENTS),
    )
    returned_events = {r["dims"][0]: r for r in rows}
    for ev in TRACKED_CUSTOM_EVENTS:
        r = returned_events.get(ev)
        if r:
            data["custom_events"][ev] = {
                "count": safe_int(r["metrics"][0]),
                "users": safe_int(r["metrics"][1]),
            }
        else:
            data["custom_events"][ev] = {"count": 0, "users": 0}

    # High bounce pages
    all_pages = ga_report(
        ["pagePath"], ["sessions", "bounceRate", "averageSessionDuration"], limit=100
    )
    data["high_bounce_pages"] = sorted(
        [
            {
                "page": r["dims"][0],
                "sessions": safe_int(r["metrics"][0]),
                "bounce_rate": round(safe_float(r["metrics"][1]), 3),
                "duration": round(safe_float(r["metrics"][2]), 1),
            }
            for r in all_pages
            if safe_int(r["metrics"][0]) >= HIGH_BOUNCE_MIN_SESSIONS and safe_float(r["metrics"][1]) > HIGH_BOUNCE_THRESHOLD
        ],
        key=lambda r: r["sessions"],
        reverse=True,
    )[:20]

    # Countries and languages
    data["countries"] = [
        {"country": r["dims"][0], "sessions": safe_int(r["metrics"][0])}
        for r in ga_report(["country"], ["sessions", "engagedSessions"], limit=10)
    ]
    data["languages"] = [
        {"language": r["dims"][0], "sessions": safe_int(r["metrics"][0])}
        for r in ga_report(["language"], ["sessions"], limit=10)
    ]

    # Overall KPIs
    totals = ga_report([], ["sessions", "totalUsers", "engagedSessions", "bounceRate", "averageSessionDuration"])
    if totals:
        t = totals[0]
        data["kpis"] = {
            "sessions": safe_int(t["metrics"][0]),
            "users": safe_int(t["metrics"][1]),
            "engaged_sessions": safe_int(t["metrics"][2]),
            "bounce_rate": round(safe_float(t["metrics"][3]), 3),
            "avg_duration": round(safe_float(t["metrics"][4]), 1),
        }
    else:
        data["kpis"] = {"sessions": 0, "users": 0, "engaged_sessions": 0, "bounce_rate": 0, "avg_duration": 0}

    # Compute derived KPIs (separate queries to avoid truncation from top-20 source list)
    organic_rows = ga_report(
        ["sessionMedium"], ["sessions"],
        dim_filter=FilterExpression(
            filter=Filter(field_name="sessionMedium", string_filter=Filter.StringFilter(value="organic"))
        ),
        limit=1,
    )
    organic_sessions = safe_int(organic_rows[0]["metrics"][0]) if organic_rows else 0

    # AI sessions — use OR'd CONTAINS filters for accuracy
    ai_filter = FilterExpression(or_group=FilterExpressionList(expressions=[
        FilterExpression(filter=Filter(
            field_name="sessionSource",
            string_filter=Filter.StringFilter(
                match_type=Filter.StringFilter.MatchType.CONTAINS,
                value=p,
                case_sensitive=False,
            ),
        )) for p in AI_PLATFORMS
    ]))
    ai_rows = ga_report(["sessionSource"], ["sessions"], dim_filter=ai_filter, limit=100)
    ai_sessions = sum(safe_int(r["metrics"][0]) for r in ai_rows)
    data["kpis"]["organic_sessions"] = organic_sessions
    data["kpis"]["ai_sessions"] = ai_sessions

    # AI traffic breakdown by platform
    data["ai_traffic_breakdown"] = []
    for s in data["traffic_sources"]:
        for platform in AI_PLATFORMS:
            if platform in s["source"].lower():
                data["ai_traffic_breakdown"].append({
                    "platform": s["source"],
                    "medium": s["medium"],
                    "sessions": s["sessions"],
                    "engaged": s["engaged"],
                    "bounce_rate": s["bounce_rate"],
                })
                break
    data["ai_traffic_breakdown"].sort(key=lambda x: x["sessions"], reverse=True)

    # New vs returning users
    new_ret = ga_report(["newVsReturning"], ["sessions", "engagedSessions", "bounceRate", "averageSessionDuration"])
    data["new_vs_returning"] = [
        {
            "type": r["dims"][0],
            "sessions": safe_int(r["metrics"][0]),
            "engaged": safe_int(r["metrics"][1]),
            "bounce_rate": round(safe_float(r["metrics"][2]), 3),
            "duration": round(safe_float(r["metrics"][3]), 1),
        }
        for r in new_ret
    ]

    # Engagement depth: pages per session by channel
    data["kpis"]["new_user_sessions"] = sum(
        u["sessions"] for u in data["new_vs_returning"] if u["type"] == "new"
    )
    data["kpis"]["returning_user_sessions"] = sum(
        u["sessions"] for u in data["new_vs_returning"] if u["type"] == "returning"
    )

    # Publish funnel analysis
    publish_events = [
        "publish_form_start", "publish_field_interact", "publish_submit_attempt",
        "publish_submit_blocked", "publish_error", "publish_success",
    ]
    publish_rows = ga_report(
        ["eventName"], ["eventCount", "totalUsers"],
        dim_filter=FilterExpression(
            filter=Filter(
                field_name="eventName",
                in_list_filter=Filter.InListFilter(values=publish_events),
            )
        ),
        limit=len(publish_events),
    )
    data["publish_funnel"] = {
        r["dims"][0]: {"count": safe_int(r["metrics"][0]), "users": safe_int(r["metrics"][1])}
        for r in publish_rows
    }

    # Event drill-downs using custom dimensions
    data["event_drilldowns"] = {}

    # Publish errors by reason
    reason_rows = ga_report(
        ["eventName", "customEvent:reason"], ["eventCount"],
        dim_filter=FilterExpression(or_group=FilterExpressionList(expressions=[
            FilterExpression(filter=Filter(field_name="eventName", string_filter=Filter.StringFilter(value=ev)))
            for ev in ["publish_error", "publish_submit_blocked"]
        ])),
        limit=20,
    )
    data["event_drilldowns"]["publish_errors_by_reason"] = [
        {"event": r["dims"][0], "reason": r["dims"][1], "count": safe_int(r["metrics"][0])}
        for r in reason_rows
    ]

    # Search terms
    search_rows = ga_report(
        ["searchTerm"], ["eventCount"],
        dim_filter=FilterExpression(
            filter=Filter(field_name="eventName", string_filter=Filter.StringFilter(value="search"))
        ),
        limit=20,
    )
    data["event_drilldowns"]["top_search_terms"] = [
        {"term": r["dims"][0], "count": safe_int(r["metrics"][0])}
        for r in search_rows
    ]

    # Filter usage by place/date/category
    filter_rows = ga_report(
        ["customEvent:filter_place", "customEvent:filter_date", "customEvent:filter_category"], ["eventCount"],
        dim_filter=FilterExpression(
            filter=Filter(field_name="eventName", string_filter=Filter.StringFilter(value="filter_change"))
        ),
        limit=25,
    )
    data["event_drilldowns"]["filter_usage"] = [
        {"place": r["dims"][0], "date": r["dims"][1], "category": r["dims"][2], "count": safe_int(r["metrics"][0])}
        for r in filter_rows
    ]

    # Date filter mode: preset (byDate) vs custom range (#521). Needs the
    # Event-scoped custom dimension filter_date_mode registered in GA.
    date_mode_rows = ga_report(
        ["customEvent:filter_date_mode"], ["eventCount"],
        dim_filter=FilterExpression(
            filter=Filter(field_name="eventName", string_filter=Filter.StringFilter(value="filter_change"))
        ),
        limit=10,
    )
    data["event_drilldowns"]["filter_date_modes"] = [
        {"mode": r["dims"][0], "count": safe_int(r["metrics"][0])}
        for r in date_mode_rows
    ]

    # Outbound clicks by link type
    outbound_rows = ga_report(
        ["customEvent:link_type"], ["eventCount", "totalUsers"],
        dim_filter=FilterExpression(
            filter=Filter(field_name="eventName", string_filter=Filter.StringFilter(value="outbound_click"))
        ),
        limit=10,
    )
    data["event_drilldowns"]["outbound_by_type"] = [
        {"link_type": r["dims"][0], "count": safe_int(r["metrics"][0]), "users": safe_int(r["metrics"][1])}
        for r in outbound_rows
    ]

    # Share by method
    share_rows = ga_report(
        ["method"], ["eventCount"],
        dim_filter=FilterExpression(
            filter=Filter(field_name="eventName", string_filter=Filter.StringFilter(value="share"))
        ),
        limit=10,
    )
    data["event_drilldowns"]["share_by_method"] = [
        {"method": r["dims"][0], "count": safe_int(r["metrics"][0])}
        for r in share_rows
    ]

    # Mobile vs desktop bounce divergence
    mobile = next((d for d in data["devices"] if d["device"] == "mobile"), None)
    desktop = next((d for d in data["devices"] if d["device"] == "desktop"), None)
    if mobile and desktop:
        data["kpis"]["mobile_bounce"] = mobile["bounce_rate"]
        data["kpis"]["desktop_bounce"] = desktop["bounce_rate"]
        data["kpis"]["bounce_divergence"] = round(abs(mobile["bounce_rate"] - desktop["bounce_rate"]), 3)
    else:
        data["kpis"]["mobile_bounce"] = 0
        data["kpis"]["desktop_bounce"] = 0
        data["kpis"]["bounce_divergence"] = 0

    # ── Behavior Insights (computed from event data) ──
    # These transform raw events into decision-making metrics using funnel analysis.
    #
    # Mental models applied:
    #   - North Star Metric: "Event Actions" = users who take action on an event
    #   - AARRR funnel: Acquisition → Activation → Retention → Revenue → Referral
    #   - Theory of Constraints: identify the biggest bottleneck in user journey
    #   - Jobs to Be Done: users "hire" this app to find events worth attending
    #
    # The core user journey we measure:
    #   Landing → Browse → Select Event → View Detail → Take Action
    #   where "Action" = outbound_click | add_to_calendar | share | favorite_add

    total_users = data["kpis"].get("users", 0) or 1
    total_sessions = data["kpis"].get("sessions", 0) or 1
    ce = data["custom_events"]

    # Journey stage event counts (from custom events + core GA4)
    viewers = ce.get("view_event_page", {}).get("users", 0)  # Users who opened event detail
    selectors = ce.get("select_event", {}).get("users", 0)  # Users who clicked a card
    searchers = ce.get("search", {}).get("users", 0)
    filterers = ce.get("filter_change", {}).get("users", 0)

    # Action events (the "North Star" — user found value)
    action_events = ["outbound_click", "add_to_calendar", "share", "favorite_add"]
    action_users = sum(ce.get(ev, {}).get("users", 0) for ev in action_events)
    action_count = sum(ce.get(ev, {}).get("count", 0) for ev in action_events)

    # Engagement depth events
    scrollers = ce.get("scroll", {}).get("users", 0) if "scroll" in ce else 0
    load_more_users = ce.get("load_more", {}).get("users", 0)

    # Compute funnel rates
    data["behavior"] = {
        # ── Core Journey Funnel ──
        "funnel": {
            "total_users": total_users,
            "event_viewers": viewers,
            "event_viewers_rate": round(viewers / total_users, 3),
            "action_takers": action_users,
            "action_rate": round(action_users / total_users, 4),  # North Star
            "view_to_action_rate": round(action_users / viewers, 3) if viewers else 0,
        },
        # ── Feature Adoption ──
        "feature_adoption": {
            "search_rate": round(searchers / total_users, 3),
            "filter_rate": round(filterers / total_users, 3),
            "load_more_rate": round(load_more_users / total_users, 3),
            "scroll_rate": round(scrollers / total_users, 3),
            "share_rate": round(ce.get("share", {}).get("users", 0) / total_users, 4),
            "calendar_rate": round(ce.get("add_to_calendar", {}).get("users", 0) / total_users, 4),
            "favorite_rate": round(ce.get("favorite_add", {}).get("users", 0) / total_users, 4),
            "outbound_rate": round(ce.get("outbound_click", {}).get("users", 0) / total_users, 3),
        },
        # ── Search Effectiveness ──
        "search": {
            "searches": ce.get("search", {}).get("count", 0),
            "results_loaded": ce.get("search_results_loaded", {}).get("count", 0),
            "searcher_users": searchers,
        },
        # ── Publish Effectiveness ──
        # Starts/successes/conversion are by users (#531): a retry or a
        # reopened form must not count as another start.
        "publish": {
            "form_starts": ce.get("publish_form_start", {}).get("users", 0),
            "submit_attempts": ce.get("publish_submit_attempt", {}).get("count", 0),
            "successes": ce.get("publish_success", {}).get("users", 0),
            "errors": ce.get("publish_error", {}).get("count", 0),
            "blocked": ce.get("publish_submit_blocked", {}).get("count", 0),
            "conversion_rate": round(
                ce.get("publish_success", {}).get("users", 0) /
                max(ce.get("publish_form_start", {}).get("users", 0), 1), 2
            ),
        },
        # ── Content Engagement ──
        "content": {
            "actions_per_session": round(action_count / total_sessions, 2),
            "events_per_session": round(
                ce.get("view_event_page", {}).get("count", 0) / total_sessions, 2
            ),
            "pages_with_outbound": ce.get("outbound_click", {}).get("count", 0),
            "restaurant_views": ce.get("restaurant_section_view", {}).get("count", 0),
            "restaurant_view_rate": round(
                ce.get("restaurant_section_view", {}).get("users", 0) / total_users, 3
            ),
        },
    }

    # Zero-result searches (results_count = 0). `count` is search_results_loaded
    # events (one per listing mount), so users is the demand signal.
    zero_result_rows = ga_report(
        ["searchTerm"], ["totalUsers", "eventCount"],
        dim_filter=FilterExpression(and_group=FilterExpressionList(expressions=[
            FilterExpression(filter=Filter(
                field_name="eventName",
                string_filter=Filter.StringFilter(value="search_results_loaded"),
            )),
            FilterExpression(filter=Filter(
                field_name="customEvent:results_count",
                string_filter=Filter.StringFilter(value="0"),
            )),
        ])),
        limit=15,
    )
    data["behavior"]["zero_result_searches"] = [
        {"term": r["dims"][0], "users": safe_int(r["metrics"][0]), "count": safe_int(r["metrics"][1])}
        for r in zero_result_rows if r["dims"][0] != "(not set)"
    ]

    return data


# ═══════════════════════════════════════════════════════════════
# TREND COMPARISON
# ═══════════════════════════════════════════════════════════════

def compare_kpis(current, previous):
    """Compare current run KPIs with previous run. Returns list of changes."""
    changes = []
    gsc_cur = current["gsc"]["kpis"]
    gsc_prev = previous.get("gsc", {}).get("kpis", {})
    ga_cur = current["ga4"]["kpis"]
    ga_prev = previous.get("ga4", {}).get("kpis", {})

    kpi_defs = [
        ("GSC Clicks", gsc_cur.get("clicks", 0), gsc_prev.get("clicks", 0), False),
        ("GSC Impressions", gsc_cur.get("impressions", 0), gsc_prev.get("impressions", 0), False),
        ("GSC CTR", gsc_cur.get("ctr", 0), gsc_prev.get("ctr", 0), True),
        ("GSC Avg Position", gsc_cur.get("position", 0), gsc_prev.get("position", 0), True),
        ("GA4 Sessions", ga_cur.get("sessions", 0), ga_prev.get("sessions", 0), False),
        ("GA4 Organic Sessions", ga_cur.get("organic_sessions", 0), ga_prev.get("organic_sessions", 0), False),
        ("GA4 AI Sessions", ga_cur.get("ai_sessions", 0), ga_prev.get("ai_sessions", 0), False),
        ("GA4 Bounce Rate", ga_cur.get("bounce_rate", 0), ga_prev.get("bounce_rate", 0), True),
        ("GA4 Avg Duration", ga_cur.get("avg_duration", 0), ga_prev.get("avg_duration", 0), False),
    ]

    for name, cur, prev, is_rate in kpi_defs:
        if prev == 0:
            pct = "new" if cur > 0 else "—"
        elif is_rate:
            pct = f"{((cur - prev) / max(abs(prev), 0.0001)) * 100:+.1f}%"
        else:
            pct = f"{((cur - prev) / prev) * 100:+.1f}%"

        emoji = ""
        severity = None
        if prev > 0:
            delta = cur - prev
            rel_delta = delta / max(abs(prev), 0.0001)
            # For position, lower is better
            if name == "GSC Avg Position":
                emoji = "🟢" if delta < -POSITION_NOISE_DELTA else ("🔴" if delta > POSITION_NOISE_DELTA else "⚪")
                severity = "P1" if delta > POSITION_SEVERE_DELTA else ("P2" if delta > POSITION_NOISE_DELTA else None)
            # For bounce rate, lower is better
            elif name == "GA4 Bounce Rate":
                emoji = "🟢" if delta < -BOUNCE_NOISE_DELTA else ("🔴" if delta > BOUNCE_NOISE_DELTA else "⚪")
                severity = "P1" if delta > BOUNCE_SEVERE_DELTA else ("P2" if delta > BOUNCE_NOISE_DELTA else None)
            else:
                emoji = "🟢" if rel_delta >= KPI_NOISE_THRESHOLD else ("🔴" if rel_delta <= -KPI_NOISE_THRESHOLD else "⚪")
                severity = "P1" if rel_delta <= -KPI_SEVERE_DROP_THRESHOLD else ("P2" if rel_delta <= -KPI_NOISE_THRESHOLD else None)

        changes.append({
            "name": name,
            "current": cur,
            "previous": prev,
            "change": pct,
            "emoji": emoji,
            "severity": severity,
        })

    return changes


def format_kpi_value(name, value):
    """Format a KPI value for display in the markdown report."""
    if "CTR" in name or "Bounce" in name:
        return f"{value:.2%}"
    if "Position" in name:
        return f"{value:.1f}"
    if isinstance(value, (int, float)) and value > 1:
        return f"{value:,.0f}"
    return str(value)


# ═══════════════════════════════════════════════════════════════
# MARKDOWN REPORT GENERATION
# ═══════════════════════════════════════════════════════════════

def generate_markdown(data, previous=None):
    """Generate a Markdown report for a GitHub Issue."""
    lines = []
    run_date = data["meta"]["run_date"]
    period = data["meta"]["period"]

    lines.append(f"# 📊 SEO Audit Report — {run_date}")
    lines.append(f"\n**Period**: {period['start']} → {period['end']} (90 days)")
    lines.append(f"**Site**: {SITE}")
    lines.append("")

    # ── KPI Summary ──
    lines.append("## 📈 KPI Summary")
    lines.append("")

    if previous:
        changes = compare_kpis(data, previous)
        lines.append("| KPI | Current | Previous | Change |")
        lines.append("|-----|---------|----------|--------|")
        for c in changes:
            cur_fmt = format_kpi_value(c["name"], c["current"])
            prev_fmt = format_kpi_value(c["name"], c["previous"])
            lines.append(f"| {c['emoji']} {c['name']} | {cur_fmt} | {prev_fmt} | {c['change']} |")
    else:
        gsc_k = data["gsc"]["kpis"]
        ga_k = data["ga4"]["kpis"]
        lines.append("| KPI | Value |")
        lines.append("|-----|-------|")
        lines.append(f"| GSC Clicks | {gsc_k['clicks']:,.0f} |")
        lines.append(f"| GSC Impressions | {gsc_k['impressions']:,.0f} |")
        lines.append(f"| GSC CTR | {gsc_k['ctr']:.2%} |")
        lines.append(f"| GSC Avg Position | {gsc_k['position']:.1f} |")
        lines.append(f"| GA4 Sessions | {ga_k['sessions']:,.0f} |")
        lines.append(f"| GA4 Organic Sessions | {ga_k['organic_sessions']:,.0f} |")
        lines.append(f"| GA4 AI Sessions | {ga_k['ai_sessions']:,.0f} |")
        lines.append(f"| GA4 Bounce Rate | {ga_k['bounce_rate']:.2%} |")
        lines.append(f"| GA4 Avg Duration | {ga_k['avg_duration']:.0f}s |")
    lines.append("")

    # ── Quick Wins ──
    lines.append("## 🎯 Quick Wins (High Impressions, Low CTR)")
    lines.append("")
    if data["gsc"]["quick_wins"]:
        lines.append("| Page | Clicks | Impressions | CTR | Position |")
        lines.append("|------|--------|-------------|-----|----------|")
        for r in data["gsc"]["quick_wins"][:10]:
            path = sanitize_md(r["page"].replace(SITE, "/"))
            lines.append(f"| `{path}` | {r['clicks']} | {r['impressions']:,} | {r['ctr']:.1%} | {r['position']:.1f} |")
    else:
        lines.append("No quick wins identified (all pages with 100+ impressions have CTR ≥ 3%).")
    lines.append("")

    # ── Striking Distance ──
    lines.append("## 🎯 Striking Distance (Position 5-20)")
    lines.append("")
    if data["gsc"]["striking_distance"]:
        lines.append("| Query | Position | Impressions | Clicks | Page |")
        lines.append("|-------|----------|-------------|--------|------|")
        for r in data["gsc"]["striking_distance"][:10]:
            path = sanitize_md(r["page"].replace(SITE, "/"))
            lines.append(f"| \"{sanitize_md(r['query'])}\" | {r['position']:.1f} | {r['impressions']:,} | {r['clicks']} | `{path}` |")
    else:
        lines.append("No striking distance queries found.")
    lines.append("")

    # ── Cannibalization ──
    lines.append("## ⚠️ Cannibalization (Multiple Pages for Same Query)")
    lines.append("")
    if data["gsc"]["cannibalization"]:
        for item in data["gsc"]["cannibalization"][:5]:
            lines.append(f"**\"{sanitize_md(item['query'])}\"** ({item['total_impressions']:,} total impr)")
            for p in sorted(item["pages"], key=lambda x: x["position"]):
                path = sanitize_md(p["page"].replace(SITE, "/"))
                lines.append(f"- Pos {p['position']:.1f} | {p['clicks']} clicks | {p['impressions']:,} impr | `{path}`")
            lines.append("")
    else:
        lines.append("No cannibalization issues detected.")
        lines.append("")

    # ── Trends ──
    lines.append("## 📈 Query Trends (30d vs Previous 30d)")
    lines.append("")
    lines.append("Only queries Search Console returned for both periods; new and vanished queries are left out.")
    lines.append("")
    lines.append("### Rising")
    lines.append("| Query | Δ Impressions | Current | Previous |")
    lines.append("|-------|---------------|---------|----------|")
    for t in data["gsc"]["trends"]["rising"][:10]:
        if t["impressions_delta"] > 0:
            lines.append(f"| \"{t['query']}\" | +{t['impressions_delta']:,} | {t['impressions_now']:,} | {t['impressions_prev']:,} |")
    lines.append("")
    lines.append("### Declining")
    lines.append("| Query | Δ Impressions | Current | Previous |")
    lines.append("|-------|---------------|---------|----------|")
    for t in data["gsc"]["trends"]["declining"][:10]:
        if t["impressions_delta"] < 0:
            lines.append(f"| \"{t['query']}\" | {t['impressions_delta']:,} | {t['impressions_now']:,} | {t['impressions_prev']:,} |")
    lines.append("")

    # ── GA4 Traffic Sources ──
    lines.append("## 🔗 Traffic Sources")
    lines.append("")
    lines.append("| Source / Medium | Sessions | Engaged | Bounce |")
    lines.append("|-----------------|----------|---------|--------|")
    for s in data["ga4"]["traffic_sources"][:10]:
        lines.append(f"| {sanitize_md(s['source'])} / {sanitize_md(s['medium'])} | {s['sessions']:,} | {s['engaged']:,} | {s['bounce_rate']:.0%} |")
    lines.append("")

    # ── Custom Events ──
    lines.append("## 🖱️ Feature Usage (Custom Events)")
    lines.append("")
    lines.append("| Event | Count | Users |")
    lines.append("|-------|-------|-------|")
    for ev, vals in sorted(data["ga4"]["custom_events"].items(), key=lambda x: x[1]["count"], reverse=True):
        emoji = "🔴" if vals["count"] == 0 else ""
        lines.append(f"| {emoji} {ev} | {vals['count']:,} | {vals['users']:,} |")
    lines.append("")

    # ── Publish Funnel ──
    funnel = data["ga4"].get("publish_funnel", {})
    if funnel:
        lines.append("### 📝 Publish Funnel")
        lines.append("")
        lines.append("| Step | Count | Users |")
        lines.append("|------|-------|-------|")
        funnel_order = [
            "publish_form_start", "publish_field_interact", "publish_submit_attempt",
            "publish_submit_blocked", "publish_error", "publish_success",
        ]
        for step in funnel_order:
            vals = funnel.get(step)
            if vals:
                lines.append(f"| {step} | {vals['count']:,} | {vals['users']:,} |")
        lines.append("")

    # ── Event Drill-downs ──
    drilldowns = data["ga4"].get("event_drilldowns", {})

    # Publish errors by reason
    errors_by_reason = drilldowns.get("publish_errors_by_reason", [])
    if errors_by_reason:
        lines.append("### 🔴 Publish Errors by Reason")
        lines.append("")
        lines.append("| Event | Reason | Count |")
        lines.append("|-------|--------|-------|")
        for r in errors_by_reason:
            reason = r["reason"] if r["reason"] != "(not set)" else "unknown"
            lines.append(f"| {r['event']} | {reason} | {r['count']:,} |")
        lines.append("")

    # Top search terms
    search_terms = drilldowns.get("top_search_terms", [])
    if search_terms:
        lines.append("### 🔍 Top Search Terms")
        lines.append("")
        lines.append("| Term | Count |")
        lines.append("|------|-------|")
        for r in search_terms[:15]:
            term = sanitize_md(r["term"]) if r["term"] != "(not set)" else "—"
            lines.append(f"| {term} | {r['count']:,} |")
        lines.append("")

    # Filter usage
    filter_usage = drilldowns.get("filter_usage", [])
    if filter_usage:
        lines.append("### 🔧 Filter Usage (Place / Date / Category)")
        lines.append("")
        lines.append("| Place | Date | Category | Count |")
        lines.append("|-------|------|----------|-------|")
        for r in filter_usage[:15]:
            p = r["place"] if r["place"] != "(not set)" else "—"
            d = r["date"] if r["date"] != "(not set)" else "—"
            c = r["category"] if r["category"] != "(not set)" else "—"
            lines.append(f"| {p} | {d} | {c} | {r['count']:,} |")
        lines.append("")

    date_modes = [r for r in drilldowns.get("filter_date_modes", [])
                  if r["mode"] != "(not set)"]
    if date_modes:
        lines.append("**Date filter mode:** " + ", ".join(
            f"{r['mode']} {r['count']:,}" for r in date_modes))
        lines.append("")

    # Outbound clicks by type
    outbound = drilldowns.get("outbound_by_type", [])
    if outbound:
        lines.append("### 🔗 Outbound Clicks by Type")
        lines.append("")
        lines.append("| Link Type | Count | Users |")
        lines.append("|-----------|-------|-------|")
        for r in outbound:
            lt = r["link_type"] if r["link_type"] != "(not set)" else "general"
            lines.append(f"| {lt} | {r['count']:,} | {r['users']:,} |")
        lines.append("")

    # Share by method
    shares = drilldowns.get("share_by_method", [])
    if shares:
        lines.append("### 📤 Share by Method")
        lines.append("")
        lines.append("| Method | Count |")
        lines.append("|--------|-------|")
        for r in shares:
            m = r["method"] if r["method"] != "(not set)" else "—"
            lines.append(f"| {m} | {r['count']:,} |")
        lines.append("")

    # ── High Bounce Pages ──
    if data["ga4"]["high_bounce_pages"]:
        lines.append("## ⚠️ High Bounce Pages (>70%, 20+ sessions)")
        lines.append("")
        lines.append("| Page | Sessions | Bounce | Duration |")
        lines.append("|------|----------|--------|----------|")
        for p in data["ga4"]["high_bounce_pages"][:10]:
            lines.append(f"| `{p['page']}` | {p['sessions']:,} | {p['bounce_rate']:.0%} | {p['duration']:.0f}s |")
        lines.append("")

    # ── Search Appearance ──
    lines.append("## 🏷️ Rich Results (Search Appearance)")
    lines.append("")
    if data["gsc"]["search_appearance"]:
        has_event = any(sa["type"].upper() in ("EVENT", "EVENT_LISTING") for sa in data["gsc"]["search_appearance"])
        lines.append("| Type | Clicks | Impressions | CTR |")
        lines.append("|------|--------|-------------|-----|")
        for sa in data["gsc"]["search_appearance"]:
            lines.append(f"| {sa['type']} | {sa['clicks']:,} | {sa['impressions']:,} | {sa['ctr']:.1%} |")
        if not has_event:
            lines.append("")
            lines.append("ℹ️ Event rich results don't show up in Search Analytics `searchAppearance`; check URL Inspection.")
    else:
        lines.append("ℹ️ No search appearance types reported. Event rich results don't show up here; check URL Inspection.")
    lines.append("")

    # ── i18n Cannibalization ──
    i18n_cannibal = data["gsc"].get("i18n_cannibalization", [])
    if i18n_cannibal:
        lines.append("## 🌐 i18n Cannibalization (Same Event, Multiple Locales)")
        lines.append("")
        lines.append("Same event slug indexed under multiple locale prefixes (`/e/`, `/es/e/`, `/en/e/`), splitting ranking signals.")
        lines.append("")
        for item in i18n_cannibal[:8]:
            slug_short = item["slug"][:60] + "..." if len(item["slug"]) > 60 else item["slug"]
            lines.append(f"**{slug_short}** ({item['total_impressions']:,} total impr)")
            for p in sorted(item["pages"], key=lambda x: x["position"]):
                lines.append(f"- [{p['locale']}] Pos {p['position']:.1f} | {p['clicks']} clicks | {p['impressions']:,} impr")
            lines.append("")

    # ── 3-Segment URLs Indexed ──
    three_seg = data["gsc"].get("three_segment_indexed", [])
    if three_seg:
        lines.append("## 🚫 3-Segment URLs in 90d GSC Window")
        lines.append("")
        lines.append("URLs with pattern `/place/date/category` seen in GSC over 90 days. `proxy.ts` sends `X-Robots-Tag: noindex, follow` (and 301s `/tots/`), so rows are lingering impressions unless a sampled URL lacks the header.")
        lines.append("")
        lines.append("| Page | Impressions | Clicks | Position |")
        lines.append("|------|-------------|--------|----------|")
        for r in three_seg[:10]:
            path = sanitize_md(r["page"].replace(SITE, "/"))
            lines.append(f"| `{path}` | {r['impressions']:,} | {r['clicks']} | {r['position']:.1f} |")
        lines.append("")

    # ── Dead Pages ──
    dead = data["gsc"].get("dead_pages", [])
    if dead:
        lines.append("## 💀 Dead Pages (Impressions but Zero Clicks)")
        lines.append("")
        lines.append("Pages wasting crawl budget — visible in search but never clicked.")
        lines.append("")
        lines.append("| Page | Impressions | Position |")
        lines.append("|------|-------------|----------|")
        for r in dead[:10]:
            path = sanitize_md(r["page"].replace(SITE, "/"))
            lines.append(f"| `{path}` | {r['impressions']:,} | {r['position']:.1f} |")
        lines.append("")

    # ── Keywords per Town ──
    town_keywords = data["gsc"].get("town_keywords", [])
    if town_keywords:
        lines.append("## 🏘️ Keywords per Town")
        lines.append("")
        lines.append("Non-brand queries that lead to each place's listing pages.")
        lines.append("")
        lines.append("| Place | Impressions | Clicks | Top queries |")
        lines.append("|-------|-------------|--------|-------------|")
        for r in town_keywords[:10]:
            queries = ", ".join(
                f"{sanitize_md(q['query'])} ({q['impressions']:,})" for q in r["queries"][:3]
            )
            lines.append(f"| `{sanitize_md(r['place'])}` | {r['impressions']:,} | {r['clicks']} | {queries} |")
        lines.append("")

    # ── Mobile vs Desktop Bounce ──
    bounce_div = data["ga4"]["kpis"].get("bounce_divergence", 0)
    if bounce_div > BOUNCE_DIVERGENCE_THRESHOLD:
        mob_b = data["ga4"]["kpis"].get("mobile_bounce", 0)
        desk_b = data["ga4"]["kpis"].get("desktop_bounce", 0)
        higher = "Desktop" if desk_b > mob_b else "Mobile"
        lines.append("## 📱 Mobile vs Desktop Bounce Divergence")
        lines.append("")
        lines.append("| Device | Bounce Rate |")
        lines.append("|--------|-------------|")
        lines.append(f"| Mobile | {mob_b:.0%} |")
        lines.append(f"| Desktop | {desk_b:.0%} |")
        lines.append(f"| **Gap** | **{bounce_div:.0%}** |")
        lines.append("")
        lines.append(f"⚠️ {higher} bounce is significantly higher. May indicate bot traffic or UX issues on {higher.lower()}.")
        lines.append("")

    # ── Core Web Vitals ──
    cwv = data.get("cwv", {})
    if cwv:
        lines.append("## ⚡ Core Web Vitals (PageSpeed Insights)")
        lines.append("")
        cwv_thresholds = CWV_THRESHOLDS
        for device_key, device_label in [("mobile", "Mobile"), ("desktop", "Desktop")]:
            device_cwv = cwv.get(device_key)
            if device_cwv:
                lh_score = device_cwv.get("lighthouse_score", "—")
                lines.append(f"### {device_label} (Lighthouse: {lh_score}/100)")
                lines.append("| Metric | p75 | Category | Status |")
                lines.append("|--------|-----|----------|--------|")
                for metric in ["LCP", "CLS", "INP", "FCP", "TTFB"]:
                    p75 = device_cwv.get(metric)
                    category = device_cwv.get(f"{metric}_category", "—")
                    if p75 is not None:
                        threshold = cwv_thresholds.get(metric)
                        if threshold:
                            good_t, poor_t, unit = threshold
                            status = "🟢" if p75 <= good_t else ("🔴" if p75 >= poor_t else "🟡")
                        else:
                            status = "⚪"
                            unit = ""
                        p75_fmt = f"{p75:.3f}" if metric == "CLS" else f"{p75:,.0f}{unit}"
                        lines.append(f"| {metric} | {p75_fmt} | {category} | {status} |")
                lines.append("")
    else:
        lines.append("## ⚡ Core Web Vitals")
        lines.append("")
        lines.append("⚠️ CrUX data not available (site may not have enough traffic for Chrome UX Report).")
        lines.append("")

    # ── AI Overview Zero-Click ──
    ai_suspects = data["gsc"].get("ai_overview_suspects", [])
    if ai_suspects:
        lines.append("## 🤖 AI Overview Suspects (Position 1-3, Zero Clicks)")
        lines.append("")
        lines.append("Queries where you rank top 3 but get 0 clicks — likely answered by AI Overview/featured snippet.")
        lines.append("")
        lines.append("| Query | Position | Impressions |")
        lines.append("|-------|----------|-------------|")
        for r in ai_suspects[:10]:
            lines.append(f"| \"{sanitize_md(r['query'])}\" | {r['position']:.1f} | {r['impressions']:,} |")
        lines.append("")

    # ── AI Traffic Breakdown ──
    ai_breakdown = data["ga4"].get("ai_traffic_breakdown", [])
    if ai_breakdown:
        lines.append("## 🤖 AI Traffic Breakdown by Platform")
        lines.append("")
        lines.append("| Platform | Medium | Sessions | Engaged | Bounce |")
        lines.append("|----------|--------|----------|---------|--------|")
        for a in ai_breakdown:
            lines.append(f"| {sanitize_md(a['platform'])} | {sanitize_md(a['medium'])} | {a['sessions']:,} | {a['engaged']:,} | {a['bounce_rate']:.0%} |")
        total_ai = sum(a["sessions"] for a in ai_breakdown)
        total_sessions = data["ga4"]["kpis"].get("sessions", 0) or 1
        lines.append(f"\n**Total AI traffic: {total_ai:,} sessions ({total_ai/total_sessions:.1%} of all traffic)**")
        lines.append("")

    # ── Expired Events Still Indexed ──
    expired = data["gsc"].get("expired_events_indexed", [])
    if expired:
        lines.append("## 📅 Expired Events Still Indexed")
        lines.append("")
        lines.append(f"Event pages with impressions in the last {EXPIRED_EVENT_RECENT_DAYS} days although the event started more than {EXPIRED_EVENT_NOINDEX_DAYS} days before that window. Their pages should be noindexed (or 301 to a festa major hub), so each row is either Google catching up, a multi-day event whose end date is later than its slug date, or a bug.")
        lines.append("")
        lines.append("| Page | Event Date | Impressions | Clicks | Position |")
        lines.append("|------|------------|-------------|--------|----------|")
        for r in expired[:10]:
            path = sanitize_md(r["page"].replace(SITE, "/"))
            path_display = f"{path[:60]}..." if len(path) > 60 else path
            lines.append(f"| `{path_display}` | {r['event_date']} | {r['impressions']:,} | {r['clicks']} | {r['position']:.1f} |")
        lines.append("")

    # ── New vs Returning Users ──
    nvr = data["ga4"].get("new_vs_returning", [])
    if nvr:
        lines.append("## 👥 New vs Returning Users")
        lines.append("")
        lines.append("| Type | Sessions | Engaged | Bounce | Duration |")
        lines.append("|------|----------|---------|--------|----------|")
        for u in nvr:
            lines.append(f"| {u['type'].title()} | {u['sessions']:,} | {u['engaged']:,} | {u['bounce_rate']:.0%} | {u['duration']:.0f}s |")
        new_u = next((u for u in nvr if u["type"] == "new"), None)
        ret_u = next((u for u in nvr if u["type"] == "returning"), None)
        if new_u and ret_u and ret_u["sessions"] > 0:
            ratio = new_u["sessions"] / ret_u["sessions"]
            lines.append(f"\n**New:Returning ratio: {ratio:.1f}:1**")
            if ratio > 10:
                lines.append("⚠️ Very few returning users. Consider email newsletters, push notifications, or save-for-later features.")
        lines.append("")

    # ══════════════════════════════════════════════════════════
    # BEHAVIOR INSIGHTS — Computed metrics for decision-making
    # ══════════════════════════════════════════════════════════
    behavior = data["ga4"].get("behavior", {})
    if behavior:
        lines.append("## 🧠 User Behavior Insights")
        lines.append("")
        lines.append("> *Derived metrics that answer: are users finding value? Where do they drop off? What should we improve?*")
        lines.append("")

        # ── Core Journey Funnel ──
        f = behavior.get("funnel", {})
        lines.append("### User Journey Funnel")
        lines.append("")
        lines.append("```")
        lines.append(f"Landing ({f.get('total_users', 0):,} users)")
        lines.append(f"  └─ Viewed event detail: {f.get('event_viewers', 0):,} ({f.get('event_viewers_rate', 0):.0%})")
        lines.append(f"       └─ Took action: {f.get('action_takers', 0):,} ({f.get('view_to_action_rate', 0):.0%} of viewers)")
        lines.append(f"")
        lines.append(f"⭐ Action Rate (North Star): {f.get('action_rate', 0):.1%} of all users take action")
        lines.append(f"   Actions = outbound_click + add_to_calendar + share + favorite_add")
        lines.append("```")
        lines.append("")

        # Bottleneck analysis
        vr = f.get("event_viewers_rate", 0)
        vta = f.get("view_to_action_rate", 0)
        if vr < 0.05:
            lines.append("🔴 **Bottleneck: Discovery → Detail** — Less than 5% of users open an event page. "
                         "Improve card design, headlines, or event imagery to drive more clicks.")
        elif vr < 0.10:
            lines.append("🟡 **Bottleneck: Discovery → Detail** — Only {:.0%} of users open an event page. ".format(vr) +
                         "Consider testing card layouts, adding event previews, or better categorization.")
        if vta < 0.15:
            lines.append("🔴 **Bottleneck: Detail → Action** — Less than 15% of event viewers take action. "
                         "Improve CTA visibility, add sticky action bar, or make outbound links more prominent.")
        elif vta < 0.30:
            lines.append("🟡 **Bottleneck: Detail → Action** — {:.0%} of viewers take action. ".format(vta) +
                         "Room to improve event page CTAs and action buttons.")
        lines.append("")

        # ── Feature Adoption Table ──
        fa = behavior.get("feature_adoption", {})
        lines.append("### Feature Adoption Rates")
        lines.append("")
        lines.append("| Feature | % of Users | Status |")
        lines.append("|---------|-----------|--------|")
        adoption_items = [
            ("Search", fa.get("search_rate", 0), 0.05, 0.02),
            ("Filters", fa.get("filter_rate", 0), 0.03, 0.01),
            ("Load More", fa.get("load_more_rate", 0), 0.03, 0.01),
            ("Outbound Click", fa.get("outbound_rate", 0), 0.05, 0.02),
            ("Share", fa.get("share_rate", 0), 0.01, 0.003),
            ("Add to Calendar", fa.get("calendar_rate", 0), 0.01, 0.003),
            ("Favorite", fa.get("favorite_rate", 0), 0.01, 0.003),
        ]
        for name, rate, good_threshold, warn_threshold in adoption_items:
            if rate >= good_threshold:
                status = "🟢 Good"
            elif rate >= warn_threshold:
                status = "🟡 Low"
            else:
                status = "🔴 Very low"
            lines.append(f"| {name} | {rate:.1%} | {status} |")
        lines.append("")

        # ── Zero-Result Searches ──
        zrs = behavior.get("zero_result_searches", [])
        if zrs:
            lines.append("### 🔍 Failed Searches (0 results)")
            lines.append("")
            lines.append("Users searched for these but found nothing — content gaps or search issues:")
            lines.append("")
            lines.append("| Search Term | Users | Loads |")
            lines.append("|------------|-------|-------|")
            for r in zrs:
                lines.append(f"| {sanitize_md(r['term'])} | {r['users']:,} | {r['count']:,} |")
            lines.append("")

        # ── Publish Funnel Health ──
        pub = behavior.get("publish", {})
        if pub.get("form_starts", 0) > 0:
            lines.append("### 📝 Publish Funnel Health")
            lines.append("")
            lines.append(f"- Users who started: **{pub['form_starts']}** → published: **{pub['successes']}** "
                         f"(conversion: **{pub['conversion_rate']:.0%}**)")
            if pub["errors"] > 0:
                lines.append(f"- ⚠️ {pub['errors']} errors, {pub['blocked']} blocked submissions")
            if pub["conversion_rate"] < 0.3:
                lines.append(f"- 🔴 Low conversion. Investigate form UX, image upload issues, or validation friction.")
            lines.append("")

        # ── Content Engagement Depth ──
        content = behavior.get("content", {})
        lines.append("### 📊 Engagement Depth")
        lines.append("")
        lines.append(f"- **Actions per session**: {content.get('actions_per_session', 0):.2f}")
        lines.append(f"- **Event pages per session**: {content.get('events_per_session', 0):.2f}")
        if content.get("restaurant_views", 0) > 0:
            lines.append(f"- **Restaurant section views**: {content['restaurant_views']:,} "
                         f"({content.get('restaurant_view_rate', 0):.1%} of users)")
        lines.append("")

    # ── Actionable Items ──
    lines.append("## ✅ Actionable Items")
    lines.append("")
    actions = generate_actions(data, previous)
    for i, action in enumerate(actions, 1):
        lines.append(f"{i}. **{action['priority']}** — {action['title']}")
        lines.append(f"   {action['description']}")
        lines.append("")

    lines.append("---")
    lines.append(f"*Generated by [seo-audit.yml](../../.github/workflows/seo-audit.yml) on {run_date}*")

    return "\n".join(lines) + "\n"


def generate_actions(data, previous=None):
    """Generate actionable items based on the data."""
    actions = []

    # Check for brand term visibility (search all query-bearing datasets)
    all_brand = [
        q for q in data["gsc"].get("striking_distance", [])
        if is_brand_query(q.get("query", ""))
    ]
    # Also check cannibalization data for brand queries at any position
    for c in data["gsc"].get("cannibalization", []):
        if is_brand_query(c["query"]):
            for p in c["pages"]:
                all_brand.append({"query": c["query"], "position": p["position"]})
    if all_brand:
        worst_pos = max(q["position"] for q in all_brand)
        if worst_pos > 5:
            actions.append({
                "priority": "P0",
                "title": f"Brand term at position {worst_pos:.0f}",
                "description": f"Brand-related query \"{all_brand[0].get('query', BRAND_NAME)}\" is not in top 5. Optimize homepage meta title/H1 to include brand name.",
            })

    # Search Analytics doesn't report Event rich results as a search appearance,
    # so an empty list is not proof that Event JSON-LD is broken.
    if not data["gsc"]["search_appearance"]:
        actions.append({
            "priority": "INFO",
            "title": "No search appearance types reported",
            "description": "Check Event rich results with URL Inspection (richResultsResult) or the Rich Results Test before changing JSON-LD.",
        })

    # Check for dead features
    custom = data["ga4"]["custom_events"]
    for ev_name in LOW_USAGE_FEATURES:
        ev = custom.get(ev_name, {"count": 0})
        if ev["count"] < LOW_USAGE_THRESHOLD:
            actions.append({
                "priority": "P2",
                "title": f"Low usage: {ev_name} ({ev['count']} events)",
                "description": f"Feature '{ev_name}' has very low engagement. Consider improving UX visibility or placement.",
            })

    # Check AI referrer tracking
    ai_ev = custom.get("ai_referrer", {"count": 0})
    ai_sessions = data["ga4"]["kpis"].get("ai_sessions", 0)
    if ai_sessions > 0 and ai_ev["count"] == 0:
        actions.append({
            "priority": "P1",
            "title": "AI referrer tracking broken",
            "description": f"GA4 shows {ai_sessions} AI sessions but ai_referrer custom event fires 0 times. Check domain detection list in GoogleScripts.tsx.",
        })

    # Check cannibalization
    if data["gsc"]["cannibalization"]:
        top_cannibal = data["gsc"]["cannibalization"][0]
        actions.append({
            "priority": "P2",
            "title": f"Cannibalization: \"{top_cannibal['query']}\" ({len(top_cannibal['pages'])} pages)",
            "description": "Multiple pages compete for the same query. Consider consolidating content or differentiating meta titles.",
        })

    # Check quick wins
    if data["gsc"]["quick_wins"]:
        top_qw = data["gsc"]["quick_wins"][0]
        actions.append({
            "priority": "P1",
            "title": f"Quick win: {top_qw['impressions']:,} impressions at {top_qw['ctr']:.1%} CTR",
            "description": f"Page `{top_qw['page'].replace(SITE, '/')}` has high visibility but low click-through. Improve meta title/description.",
        })

    # i18n cannibalization
    i18n = data["gsc"].get("i18n_cannibalization", [])
    if i18n:
        actions.append({
            "priority": "INFO",
            "title": f"i18n: {len(i18n)} events rank under more than one locale URL",
            "description": "Expected with hreflang (each locale has a self-canonical). Act only if hreflang/canonical tags are wrong or one locale ranks for queries in another language.",
        })

    three_seg = data["gsc"].get("three_segment_indexed", [])
    if three_seg:
        total_impr = sum(r["impressions"] for r in three_seg)
        actions.append({
            "priority": "INFO",
            "title": f"3-segment URLs in 90d GSC window: {len(three_seg)} pages ({total_impr:,} impressions)",
            "description": "proxy.ts sends X-Robots-Tag: noindex, follow (and 301s /tots/). Spot-check the top URL with URL Inspection if impressions persist.",
        })

    # Dead pages
    dead = data["gsc"].get("dead_pages", [])
    if len(dead) >= 5:
        total_impr = sum(r["impressions"] for r in dead)
        actions.append({
            "priority": "P2",
            "title": f"Dead pages: {len(dead)} pages with {total_impr:,} impressions and 0 clicks",
            "description": "Pages visible in search but never clicked waste crawl budget. Consider improving meta or noindexing low-value pages.",
        })

    # Mobile vs desktop bounce divergence
    bounce_div = data["ga4"]["kpis"].get("bounce_divergence", 0)
    if bounce_div > BOUNCE_DIVERGENCE_THRESHOLD:
        mob_b = data["ga4"]["kpis"].get("mobile_bounce", 0)
        desk_b = data["ga4"]["kpis"].get("desktop_bounce", 0)
        higher = "Desktop" if desk_b > mob_b else "Mobile"
        actions.append({
            "priority": "P2",
            "title": f"{higher} bounce {bounce_div:.0%} higher than {'mobile' if higher == 'Desktop' else 'desktop'}",
            "description": f"{higher} bounce rate ({max(mob_b, desk_b):.0%}) diverges significantly. May indicate bot traffic or UX issues specific to {higher.lower()} experience.",
        })

    # AI traffic growth (when comparing with previous)
    if previous:
        ai_cur = data["ga4"]["kpis"].get("ai_sessions", 0)
        ai_prev = previous.get("ga4", {}).get("kpis", {}).get("ai_sessions", 0)
        if ai_cur > ai_prev and ai_prev > 0:
            growth = ((ai_cur - ai_prev) / ai_prev) * 100
            actions.append({
                "priority": "INFO",
                "title": f"AI traffic growing: {ai_prev} → {ai_cur} sessions (+{growth:.0f}%)",
                "description": "AI-referred traffic is increasing. Ensure AI referrer tracking is working and content is optimized for AI citation.",
            })
        elif ai_cur > 0 and ai_prev == 0:
            actions.append({
                "priority": "INFO",
                "title": f"New AI traffic detected: {ai_cur} sessions",
                "description": "AI-referred sessions appeared for the first time. Monitor growth and ensure tracking is configured.",
            })

    # Core Web Vitals issues
    cwv = data.get("cwv", {})
    cwv_labels = {"LCP": "Largest Contentful Paint", "INP": "Interaction to Next Paint", "CLS": "Cumulative Layout Shift"}
    cwv_advice = {
        "LCP": "Optimize images, reduce server response time, or defer non-critical resources.",
        "INP": "Reduce JavaScript execution time, break up long tasks.",
        "CLS": "Add size attributes to images/ads, avoid dynamic content injection above fold.",
    }
    for device_key, device_label in [("mobile", "Mobile"), ("desktop", "Desktop")]:
        device_cwv = cwv.get(device_key, {})
        if device_cwv:
            for metric in ["LCP", "INP", "CLS"]:
                val = device_cwv.get(metric)
                if val is None:
                    continue
                good_t, poor_t, unit = CWV_THRESHOLDS[metric]
                if val > poor_t:
                    fmt = f"{val:.3f}" if metric == "CLS" else f"{val:,.0f}{unit}"
                    actions.append({
                        "priority": "P1",
                        "title": f"Poor {metric} on {device_label}: {fmt} (poor threshold: {poor_t}{unit})",
                        "description": f"{device_label} {cwv_labels[metric]} is in the 'poor' range. {cwv_advice[metric]}",
                    })
                elif val > good_t:
                    fmt = f"{val:.3f}" if metric == "CLS" else f"{val:,.0f}{unit}"
                    actions.append({
                        "priority": "P2",
                        "title": f"{metric} needs improvement on {device_label}: {fmt}",
                        "description": f"{device_label} {metric} is above 'good' threshold ({good_t}{unit}). Consider optimization.",
                    })

    # AI Overview zero-click queries
    ai_suspects = data["gsc"].get("ai_overview_suspects", [])
    if len(ai_suspects) >= 3:
        total_impr = sum(r["impressions"] for r in ai_suspects)
        actions.append({
            "priority": "P2",
            "title": f"AI Overview impact: {len(ai_suspects)} queries with 0 clicks at top 3 ({total_impr:,} impressions)",
            "description": "Queries where you rank 1-3 but get no clicks — likely answered by AI Overview. Consider adding FAQ schema, unique data, or visual content to earn the click.",
        })

    # Expired events wasting crawl budget
    expired = data["gsc"].get("expired_events_indexed", [])
    if len(expired) >= 5:
        total_impr = sum(r["impressions"] for r in expired)
        actions.append({
            "priority": "P2",
            "title": f"Expired events: {len(expired)} past events still indexed ({total_impr:,} impressions in {EXPIRED_EVENT_RECENT_DAYS}d)",
            "description": f"Events that ended more than {EXPIRED_EVENT_NOINDEX_DAYS} days ago are noindexed (lib/meta.ts). Check a few rows: a page still sending index, follow is a bug; otherwise Google has not recrawled it yet.",
        })

    # Low returning user ratio
    new_sessions = data["ga4"]["kpis"].get("new_user_sessions", 0)
    ret_sessions = data["ga4"]["kpis"].get("returning_user_sessions", 0)
    if ret_sessions > 0 and new_sessions / ret_sessions > 10:
        actions.append({
            "priority": "P2",
            "title": f"Very low returning users ({ret_sessions:,} returning vs {new_sessions:,} new)",
            "description": "Most users don't come back. Consider push notifications, email digest, save/favorite features, or 'events near me' alerts.",
        })

    # ── Behavior-based recommendations ──
    behavior = data.get("ga4", {}).get("behavior", {})
    if behavior:
        f = behavior.get("funnel", {})
        fa = behavior.get("feature_adoption", {})
        pub = behavior.get("publish", {})
        zrs = behavior.get("zero_result_searches", [])

        # Low action rate (North Star)
        ar = f.get("action_rate", 0)
        if ar > 0 and ar < 0.02:
            actions.append({
                "priority": "P1",
                "title": f"Very low action rate: {ar:.1%} of users take action",
                "description": "Users browse but rarely click outbound, share, or save. Improve event page CTAs: larger buttons, sticky action bar, clearer 'Buy tickets' link.",
            })
        elif ar > 0 and ar < 0.05:
            actions.append({
                "priority": "P2",
                "title": f"Action rate below 5%: {ar:.1%}",
                "description": "Opportunity to increase event page engagement. Test prominent CTAs, 'Add to Calendar' placement, and share buttons.",
            })

        # Discovery bottleneck
        vr = f.get("event_viewers_rate", 0)
        if vr > 0 and vr < 0.05:
            actions.append({
                "priority": "P1",
                "title": f"Only {vr:.1%} of users open an event page",
                "description": "Most users leave from listing pages. Improve event card design: compelling images, clear dates, better titles. Consider adding event previews on hover.",
            })

        # Zero-result searches (content gaps)
        gaps = [r for r in zrs if r["users"] >= CONTENT_GAP_MIN_USERS]
        if gaps:
            terms = ", ".join(r["term"] for r in gaps[:5])
            actions.append({
                "priority": "P2",
                "title": f"{len(gaps)} search terms return 0 results for {CONTENT_GAP_MIN_USERS}+ users each",
                "description": f"Content gaps for: {terms}. Consider adding events/categories for these searches or improving search fuzzy matching.",
            })

        # Low search adoption
        sr = fa.get("search_rate", 0)
        if sr > 0 and sr < 0.02:
            actions.append({
                "priority": "P2",
                "title": f"Search underused: only {sr:.1%} of users search",
                "description": "Make search more prominent in the header. Consider adding search suggestions or popular search terms.",
            })

        # Publish funnel friction
        if pub.get("form_starts", 0) > 5 and pub.get("conversion_rate", 1) < 0.3:
            actions.append({
                "priority": "P1",
                "title": f"Publish conversion only {pub['conversion_rate']:.0%} ({pub['errors']} errors, {pub['blocked']} blocked)",
                "description": "Most organizers who start publishing fail to complete. Investigate form validation errors, image upload issues, and simplify required fields.",
            })

        # Low share/calendar adoption
        share_r = fa.get("share_rate", 0)
        cal_r = fa.get("calendar_rate", 0)
        if share_r > 0 and share_r < 0.003 and cal_r > 0 and cal_r < 0.003:
            actions.append({
                "priority": "P2",
                "title": "Share and Calendar features nearly unused",
                "description": "Both share and add-to-calendar have <0.3% adoption. Make these CTAs more visible on event pages — consider sticky bottom bar or inline placement.",
            })

    if previous:
        changes = compare_kpis(data, previous)
        inverse_metrics = {"GA4 Bounce Rate", "GSC Avg Position"}
        for c in changes:
            severity = c.get("severity")
            if severity and c["previous"] > 0:
                verb = "rose" if c["name"] in inverse_metrics else "dropped"
                actions.append({
                    "priority": severity,
                    "title": f"Declining: {c['name']} ({c['change']})",
                    "description": f"{c['name']} {verb} from {format_kpi_value(c['name'], c['previous'])} to {format_kpi_value(c['name'], c['current'])}. Investigate potential causes.",
                })

    if not actions:
        actions.append({
            "priority": "INFO",
            "title": "All metrics healthy",
            "description": "No critical issues detected. Continue monitoring.",
        })

    return sorted(actions, key=lambda a: {"P0": 0, "P1": 1, "P2": 2, "INFO": 3}.get(a["priority"], 4))


# ═══════════════════════════════════════════════════════════════
# MAIN
# ═══════════════════════════════════════════════════════════════

def main():
    global GA_COUNTRY_FILTER
    parser = argparse.ArgumentParser(description="SEO Audit: GSC + GA4")
    parser.add_argument("--previous", help="Path to previous audit JSON for trend comparison")
    parser.add_argument("--country", help="Filter GA4 data to a specific country (e.g. Spain)")
    args = parser.parse_args()

    init_clients()

    if args.country:
        GA_COUNTRY_FILTER = FilterExpression(
            filter=Filter(
                field_name="country",
                string_filter=Filter.StringFilter(value=args.country),
            )
        )
        print(f"🌍 GA4 country filter: {args.country}")

    # Collect data
    gsc_data = collect_gsc_data()
    ga4_data = collect_ga4_data()
    cwv_data = collect_cwv_data()

    # Build output
    audit_data = {
        "meta": {
            "run_date": TODAY.strftime("%Y-%m-%d"),
            "period": {"start": START_90, "end": END},
            "comparison_period": {"start": START_PREV, "end": END_PREV},
            "site": SITE,
            "ga4_property": GA_PROPERTY,
            "ga4_country_filter": args.country,
        },
        "gsc": gsc_data,
        "ga4": ga4_data,
        "cwv": cwv_data,
    }

    # Load previous data if available
    previous = None
    if args.previous and os.path.exists(args.previous):
        print(f"📂 Loading previous audit from {args.previous}")
        try:
            with open(args.previous, encoding="utf-8") as f:
                previous = json.load(f)
        except (json.JSONDecodeError, OSError) as e:
            print(f"⚠️ Failed to load previous audit: {e}")

    # Ensure output directory exists
    os.makedirs(OUTPUT_DIR, exist_ok=True)

    # Write JSON
    json_path = os.path.join(OUTPUT_DIR, "seo-audit-data.json")
    with open(json_path, "w", encoding="utf-8") as f:
        json.dump(audit_data, f, indent=2, default=str)
    print(f"✅ JSON saved to {json_path}")

    # Generate and write Markdown
    md_content = generate_markdown(audit_data, previous)
    md_path = os.path.join(OUTPUT_DIR, "seo-audit-report.md")
    with open(md_path, "w", encoding="utf-8") as f:
        f.write(md_content)
    print(f"✅ Markdown report saved to {md_path}")

    # Print summary to stdout for workflow logs
    print("\n" + "=" * 60)
    print("AUDIT SUMMARY")
    print("=" * 60)
    gsc_k = gsc_data["kpis"]
    ga_k = ga4_data["kpis"]
    print(f"  GSC: {gsc_k['clicks']:,} clicks | {gsc_k['impressions']:,} impr | CTR {gsc_k['ctr']:.2%} | Pos {gsc_k['position']:.1f}")
    print(f"  GA4: {ga_k['sessions']:,} sessions | {ga_k['organic_sessions']:,} organic | {ga_k['ai_sessions']:,} AI")
    print(f"  Bounce: {ga_k['bounce_rate']:.0%} | Avg duration: {ga_k['avg_duration']:.0f}s")
    print(f"  Quick wins: {len(gsc_data['quick_wins'])} | Cannibalization: {len(gsc_data['cannibalization'])}")
    print(f"  i18n cannibal: {len(gsc_data.get('i18n_cannibalization', []))} | 3-seg indexed: {len(gsc_data.get('three_segment_indexed', []))} | Dead pages: {len(gsc_data.get('dead_pages', []))}")
    print(f"  AI Overview suspects: {len(gsc_data.get('ai_overview_suspects', []))} | Expired events indexed: {len(gsc_data.get('expired_events_indexed', []))}")
    print(f"  Rich results: {'Yes' if gsc_data['search_appearance'] else 'None'} | Bounce gap: {ga_k.get('bounce_divergence', 0):.0%}")
    cwv_overall = cwv_data.get("overall", {})
    if cwv_overall:
        print(f"  CWV: LCP {cwv_overall.get('LCP', '?')}ms | CLS {cwv_overall.get('CLS', '?')} | INP {cwv_overall.get('INP', '?')}ms")
    print(f"  Users: {ga_k.get('new_user_sessions', 0):,} new | {ga_k.get('returning_user_sessions', 0):,} returning")

    actions = generate_actions(audit_data, previous)
    print(f"\n  Actionable items: {len(actions)}")
    for a in actions:
        print(f"    [{a['priority']}] {a['title']}")


if __name__ == "__main__":
    main()
