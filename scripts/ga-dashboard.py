#!/usr/bin/env python3
"""
GA4 Analytics Dashboard for Esdeveniments.cat

Architecture: Collect-then-render. All GA4 data is fetched into a dict,
then rendered as either terminal text (default) or Markdown (--md for CI).

Usage:
    python3 scripts/ga-dashboard.py              # Quick overview (terminal)
    python3 scripts/ga-dashboard.py --all        # Full dashboard (terminal)
    python3 scripts/ga-dashboard.py --md         # Full Markdown (for CI/GH Issues)
    python3 scripts/ga-dashboard.py --days 30    # Change period
    python3 scripts/ga-dashboard.py --country Spain  # Filter to one country (removes bots)
    python3 scripts/ga-dashboard.py --events     # Custom events deep-dive
    python3 scripts/ga-dashboard.py --publish    # Publish funnel analysis
    python3 scripts/ga-dashboard.py --search     # Search terms + filters
    python3 scripts/ga-dashboard.py --md --json out.json  # Also save the collected data

Auth (in priority order):
  1. GOOGLE_APPLICATION_CREDENTIALS env var (service account — CI/CD)
  2. gcloud ADC (local dev: gcloud auth application-default login)
"""
import json
import os
import subprocess
import sys
import urllib.request
import urllib.error
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

PROPERTY_ID = "406884331"
PROPERTY_TIMEZONE = "Europe/Madrid"  # GA4 property reporting time zone
QUOTA_PROJECT = "esdeveniments-3"
BASE_URL = f"https://analyticsdata.googleapis.com/v1beta/properties/{PROPERTY_ID}"

# Events that indicate a user "took action" (North Star components)
ACTION_EVENTS = {"outbound_click", "add_to_calendar", "share", "favorite_add"}
# Paid-flow funnel, in order. begin_checkout/purchase carry checkout_flow
# (promote | sponsor); the *_checkout_return events carry outcome.
MONETIZATION_EVENTS = (
    "promote_modal_shown", "promote_page_view", "begin_checkout",
    "promote_checkout_error", "sponsor_checkout_error",
    "promote_checkout_return", "sponsor_checkout_return", "purchase",
)

# GA4 auto-collected events (filter from custom events view)
AUTO_EVENTS = {"session_start", "first_visit", "user_engagement", "page_view",
               "scroll", "click", "form_start", "form_submit", "file_download",
               "video_start", "video_progress", "video_complete", "view_search_results"}

# Day names for temporal analysis
DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]

# Funnel health thresholds (good, warn). The health check and the
# bottleneck share them, so a stage shown 🟢 is never also the bottleneck.
ACTION_RATE_THRESHOLDS = (0.05, 0.02)   # action takers / all users
VIEWER_RATE_THRESHOLDS = (0.10, 0.05)   # event page viewers / all users

# Minimum sample before a rate becomes an action. Below it a quiet week
# (6 starters, 0 publishes; 1 user retrying a search) reads as an outage.
PUBLISH_ALERT_MIN_STARTS = 15   # users who sent publish_form_start
CONTENT_GAP_MIN_USERS = 3       # distinct users who got 0 results for a term

# Pareto table rows. Views are fetched only for these pages; the 80% math
# runs over every page with an outbound click.
PARETO_TOP_N = 15


# ═══════════════════════════════════════════════════════════════
# AUTH & API
# ═══════════════════════════════════════════════════════════════

def get_token():
    """Get access token. Returns (token, is_service_account)."""
    sa_key = os.environ.get("GOOGLE_APPLICATION_CREDENTIALS")
    if sa_key and os.path.exists(sa_key):
        try:
            import google.auth
            import google.auth.transport.requests
            credentials, _ = google.auth.default(
                scopes=["https://www.googleapis.com/auth/analytics.readonly"]
            )
            credentials.refresh(google.auth.transport.requests.Request())
            return credentials.token, True
        except ImportError:
            pass
        except Exception as e:
            print(f"  ⚠️ SA auth failed ({e}), falling back to gcloud CLI",
                  file=sys.stderr)

    token = subprocess.check_output(
        ["gcloud", "auth", "application-default", "print-access-token"],
        text=True, stderr=subprocess.DEVNULL,
    ).strip()
    return token, False


def api_call(endpoint, body):
    """Make GA4 API call. Returns parsed JSON or empty-rows fallback."""
    token, is_sa = get_token()
    data = json.dumps(body).encode()
    headers = {
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json",
    }
    if not is_sa:
        headers["x-goog-user-project"] = QUOTA_PROJECT
    req = urllib.request.Request(
        f"{BASE_URL}:{endpoint}", data=data, headers=headers,
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            return json.loads(resp.read())
    except urllib.error.HTTPError as e:
        body_text = e.read().decode()
        try:
            err = json.loads(body_text)
            msg = err.get("error", {}).get("message", body_text)
        except json.JSONDecodeError:
            msg = body_text[:200]
        print(f"  API Error: {msg}", file=sys.stderr)
        return {"rows": []}


def extract_rows(data):
    """Extract rows as list of (dimensions, metrics) tuples."""
    rows = []
    for r in data.get("rows", []):
        dims = [d["value"] for d in r.get("dimensionValues", [])]
        mets = [m["value"] for m in r.get("metricValues", [])]
        rows.append((dims, mets))
    return rows


def safe_int(val):
    try:
        return int(val)
    except (ValueError, TypeError):
        return 0


def safe_float(val):
    try:
        return float(val)
    except (ValueError, TypeError):
        return 0.0


def fmt_bounce(val):
    try:
        return f"{float(val)*100:.0f}%"
    except (ValueError, TypeError):
        return val


def fmt_duration(val):
    try:
        secs = float(val)
        return f"{secs/60:.1f}m" if secs >= 60 else f"{secs:.0f}s"
    except (ValueError, TypeError):
        return val


def pct(num, den):
    """Return percentage string, e.g. '12.3%'. Returns '—' if den=0."""
    if den == 0:
        return "—"
    return f"{num / den * 100:.1f}%"


def health(rate, good, warn, count=None, min_n=10):
    """Return traffic light emoji based on thresholds.

    When ``count`` is supplied and falls below ``min_n`` (default 10), returns
    '⚪' to mark the signal as low-n (directional only). This prevents flagging
    a 0% → 100% swing as urgent when the absolute sample is just a handful of
    events. Callers that don't care about n can omit ``count``.
    """
    if count is not None and count < min_n:
        return "⚪"
    if rate >= good:
        return "🟢"
    if rate >= warn:
        return "🟡"
    return "🔴"


def load_holidays():
    """Load Spain + Catalonia holiday calendar from scripts/holidays.json.

    Returns an empty dict if the file is missing or malformed so the
    dashboard keeps working even without the calendar.
    """
    path = os.path.join(os.path.dirname(__file__), "holidays.json")
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except (FileNotFoundError, json.JSONDecodeError, OSError):
        return {}


def detect_holiday_overlap(start_date, end_date, holidays):
    """Return a sorted, de-duplicated list of holiday/period names that fall
    within [start_date, end_date] (both inclusive, ``date`` objects).

    Handles two shapes in ``holidays.json``:
      * top-level keys ``"YYYY-MM-DD": "Name"`` (single-day holidays)
      * ``_periods`` sub-object with ``{from, to, name}`` entries (multi-day)

    Underscore-prefixed keys (``_comment``, ``_periods``) are treated as
    metadata and skipped for the single-day pass.
    """
    hits = set()
    for date_key, name in holidays.items():
        if date_key.startswith("_"):
            continue
        try:
            d = datetime.strptime(date_key, "%Y-%m-%d").date()
        except ValueError:
            continue
        if start_date <= d <= end_date:
            hits.add(name)
    for period in (holidays.get("_periods") or {}).values():
        try:
            p_from = datetime.strptime(period["from"], "%Y-%m-%d").date()
            p_to = datetime.strptime(period["to"], "%Y-%m-%d").date()
        except (KeyError, ValueError, TypeError):
            continue
        # Ranges overlap unless one ends before the other starts.
        if not (p_to < start_date or p_from > end_date):
            hits.add(period.get("name", ""))
    hits.discard("")
    return sorted(hits)


def with_country_filter(existing_filter, country):
    """Wrap an existing dimensionFilter with an AND(country=X, existing).

    If country is None, returns the existing filter unchanged.
    If there's no existing filter, returns just the country filter.
    If there IS an existing filter, wraps both in an andGroup.
    """
    if not country:
        return existing_filter
    country_expr = {"filter": {
        "fieldName": "country",
        "stringFilter": {"value": country},
    }}
    if not existing_filter:
        return country_expr
    # Wrap both in andGroup
    return {"andGroup": {"expressions": [country_expr, existing_filter]}}


# ═══════════════════════════════════════════════════════════════
# DATA COLLECTION (single pass — all API calls happen here)
# ═══════════════════════════════════════════════════════════════

def collect_data(days, sections, country=None):
    """Fetch all needed GA4 data into a structured dict.

    If country is set (e.g. 'Spain'), all runReport calls are filtered
    to that country. Realtime reports are unfiltered (API limitation).
    """
    d = {}
    d["country_filter"] = country
    # Complete days only: "7daysAgo" → "yesterday" is 7 days. Ending at
    # "today" added an 8th, partial day (cut off at the run time).
    rng = [{"startDate": f"{days}daysAgo", "endDate": "yesterday"}]

    # ── Daily overview ──
    if "overview" in sections:
        d["daily"] = extract_rows(api_call("runReport", {
            "dateRanges": rng,
            "dimensions": [{"name": "date"}],
            "metrics": [
                {"name": "activeUsers"}, {"name": "sessions"},
                {"name": "screenPageViews"}, {"name": "bounceRate"},
                {"name": "averageSessionDuration"},
            ],
            "dimensionFilter": with_country_filter(None, country),
            "orderBys": [{"dimension": {"dimensionName": "date"}}],
        }))

    # ── Traffic sources ──
    if "traffic" in sections:
        d["sources"] = extract_rows(api_call("runReport", {
            "dateRanges": rng,
            "dimensions": [{"name": "sessionDefaultChannelGroup"}],
            "metrics": [
                {"name": "sessions"}, {"name": "activeUsers"},
                {"name": "screenPageViews"}, {"name": "bounceRate"},
            ],
            "dimensionFilter": with_country_filter(None, country),
            "orderBys": [{"metric": {"metricName": "sessions"}, "desc": True}],
        }))

    # ── Top pages ──
    if "pages" in sections:
        d["pages"] = extract_rows(api_call("runReport", {
            "dateRanges": rng,
            "dimensions": [{"name": "pagePath"}],
            "metrics": [
                {"name": "screenPageViews"}, {"name": "activeUsers"},
                {"name": "averageSessionDuration"},
            ],
            "dimensionFilter": with_country_filter(None, country),
            "orderBys": [{"metric": {"metricName": "screenPageViews"}, "desc": True}],
            "limit": 20,
        }))

    # ── Devices ──
    if "devices" in sections:
        d["devices"] = extract_rows(api_call("runReport", {
            "dateRanges": rng,
            "dimensions": [{"name": "deviceCategory"}],
            "metrics": [{"name": "sessions"}, {"name": "activeUsers"},
                        {"name": "screenPageViews"}],
            "dimensionFilter": with_country_filter(None, country),
            "orderBys": [{"metric": {"metricName": "sessions"}, "desc": True}],
        }))
        # Country breakdown — always unfiltered (shows where users come from)
        d["countries"] = extract_rows(api_call("runReport", {
            "dateRanges": rng,
            "dimensions": [{"name": "country"}],
            "metrics": [{"name": "sessions"}, {"name": "activeUsers"}],
            "orderBys": [{"metric": {"metricName": "sessions"}, "desc": True}],
            "limit": 8,
        }))

    # ── All custom events (used for behavior funnel + events view) ──
    # The limit must cover every event name (AUTO_EVENTS count against it too),
    # or low-count events like publish_success drop out of events_map.
    if "events" in sections or "behavior" in sections:
        d["events"] = extract_rows(api_call("runReport", {
            "dateRanges": rng,
            "dimensions": [{"name": "eventName"}],
            "metrics": [{"name": "eventCount"}, {"name": "totalUsers"}],
            "dimensionFilter": with_country_filter(None, country),
            "orderBys": [{"metric": {"metricName": "eventCount"}, "desc": True}],
            "limit": 250,
        }))

    # ── Publish funnel ──
    if "publish" in sections:
        publish_filter = {"filter": {
            "fieldName": "eventName",
            "stringFilter": {"matchType": "CONTAINS", "value": "publish"},
        }}
        d["publish"] = extract_rows(api_call("runReport", {
            "dateRanges": rng,
            "dimensions": [{"name": "eventName"}],
            "metrics": [{"name": "eventCount"}, {"name": "totalUsers"}],
            "dimensionFilter": with_country_filter(publish_filter, country),
            "orderBys": [{"metric": {"metricName": "eventCount"}, "desc": True}],
        }))
        errors_filter = {"orGroup": {"expressions": [
            {"filter": {"fieldName": "eventName",
                        "stringFilter": {"value": "publish_error"}}},
            {"filter": {"fieldName": "eventName",
                        "stringFilter": {"value": "publish_submit_blocked"}}},
            {"filter": {"fieldName": "eventName",
                        "stringFilter": {"value": "publish_poster_autofill_error"}}},
        ]}}
        # Paid flows (event promotion + place sponsorship). purchase is sent
        # only once the payment is confirmed (see utils/checkout-analytics.ts).
        d["revenue"] = extract_rows(api_call("runReport", {
            "dateRanges": rng,
            "metrics": [{"name": "transactions"}, {"name": "purchaseRevenue"}],
            "dimensionFilter": with_country_filter(None, country),
        }))
        d["publish_errors"] = extract_rows(api_call("runReport", {
            "dateRanges": rng,
            "dimensions": [{"name": "eventName"}, {"name": "customEvent:reason"}],
            "metrics": [{"name": "eventCount"}],
            "dimensionFilter": with_country_filter(errors_filter, country),
            "limit": 20,
        }))
        autofill_field_filter = {"filter": {
            "fieldName": "eventName",
            "stringFilter": {"value": "publish_poster_autofill_field"},
        }}
        d["poster_autofill_fields"] = extract_rows(api_call("runReport", {
            "dateRanges": rng,
            "dimensions": [
                {"name": "customEvent:element"},
                {"name": "customEvent:outcome"},
            ],
            "metrics": [{"name": "eventCount"}],
            "dimensionFilter": with_country_filter(autofill_field_filter, country),
            "limit": 30,
        }))
        autofill_model_filter = {"filter": {
            "fieldName": "eventName",
            "stringFilter": {"value": "publish_poster_autofill_success"},
        }}
        d["poster_autofill_models"] = extract_rows(api_call("runReport", {
            "dateRanges": rng,
            "dimensions": [
                {"name": "customEvent:mode"},
                {"name": "customEvent:outcome"},
            ],
            "metrics": [{"name": "eventCount"}],
            "dimensionFilter": with_country_filter(autofill_model_filter, country),
            "limit": 20,
        }))

    # ── Search & filters ──
    if "search" in sections:
        search_filter = {"filter": {
            "fieldName": "eventName",
            "stringFilter": {"value": "search"},
        }}
        d["search_terms"] = extract_rows(api_call("runReport", {
            "dateRanges": rng,
            "dimensions": [{"name": "searchTerm"}],
            "metrics": [{"name": "eventCount"}, {"name": "totalUsers"}],
            "dimensionFilter": with_country_filter(search_filter, country),
            "orderBys": [{"metric": {"metricName": "eventCount"}, "desc": True}],
            "limit": 15,
        }))
        # `search` never sends results_count; only search_results_loaded does
        # (components/ui/hybridEventsList/HybridEventsListClient.tsx). It fires
        # on every listing mount, so one user retrying in several places adds
        # several events: demand is measured in users.
        search_results_filter = {"filter": {
            "fieldName": "eventName",
            "stringFilter": {"value": "search_results_loaded"},
        }}
        d["search_results"] = extract_rows(api_call("runReport", {
            "dateRanges": rng,
            "dimensions": [{"name": "searchTerm"},
                           {"name": "customEvent:results_count"}],
            "metrics": [{"name": "eventCount"}, {"name": "totalUsers"}],
            "dimensionFilter": with_country_filter(search_results_filter, country),
            "orderBys": [{"metric": {"metricName": "eventCount"}, "desc": True}],
            "limit": 30,
        }))
        filter_filter = {"filter": {
            "fieldName": "eventName",
            "stringFilter": {"matchType": "CONTAINS", "value": "filter"},
        }}
        filter_rows = extract_rows(api_call("runReport", {
            "dateRanges": rng,
            "dimensions": [{"name": "eventName"},
                           {"name": "customEvent:filter_key"}],
            "metrics": [{"name": "eventCount"}],
            "dimensionFilter": with_country_filter(filter_filter, country),
            "orderBys": [{"metric": {"metricName": "eventCount"}, "desc": True}],
            "limit": 20,
        }))
        # Only filter_chip_click/filter_remove send filter_key; GA returns the
        # others as both "(not set)" and "", so merge those into one row.
        merged = {}
        for (event, key), mets in filter_rows:
            row = (event, key if key not in ("(not set)", "") else "—")
            merged[row] = merged.get(row, 0) + safe_int(mets[0])
        d["filters"] = [([event, key], [str(count)]) for (event, key), count
                        in sorted(merged.items(), key=lambda item: -item[1])]
        share_filter = {"filter": {
            "fieldName": "eventName",
            "stringFilter": {"matchType": "CONTAINS", "value": "share"},
        }}
        d["shares"] = extract_rows(api_call("runReport", {
            "dateRanges": rng,
            "dimensions": [{"name": "eventName"}, {"name": "method"}],
            "metrics": [{"name": "eventCount"}],
            "dimensionFilter": with_country_filter(share_filter, country),
            "orderBys": [{"metric": {"metricName": "eventCount"}, "desc": True}],
            "limit": 10,
        }))

    # ── Engagement detail ──
    # Outbound by link_type also feeds the restaurant trigger in compute_behavior.
    if "engagement" in sections or "behavior" in sections:
        outbound_filter = {"filter": {
            "fieldName": "eventName",
            "stringFilter": {"value": "outbound_click"},
        }}
        d["outbound"] = extract_rows(api_call("runReport", {
            "dateRanges": rng,
            "dimensions": [{"name": "eventName"},
                           {"name": "customEvent:link_type"}],
            "metrics": [{"name": "eventCount"}, {"name": "totalUsers"}],
            "dimensionFilter": with_country_filter(outbound_filter, country),
            "orderBys": [{"metric": {"metricName": "eventCount"}, "desc": True}],
            "limit": 50,
        }))

    if "engagement" in sections:
        restaurant_filter = {"filter": {
            "fieldName": "eventName",
            "stringFilter": {"matchType": "CONTAINS", "value": "restaurant"},
        }}
        d["restaurant"] = extract_rows(api_call("runReport", {
            "dateRanges": rng,
            "dimensions": [{"name": "eventName"}],
            "metrics": [{"name": "eventCount"}, {"name": "totalUsers"}],
            "dimensionFilter": with_country_filter(restaurant_filter, country),
            "orderBys": [{"metric": {"metricName": "eventCount"}, "desc": True}],
        }))
        calendar_filter = {"filter": {
            "fieldName": "eventName",
            "stringFilter": {"matchType": "CONTAINS", "value": "calendar"},
        }}
        d["calendar"] = extract_rows(api_call("runReport", {
            "dateRanges": rng,
            "dimensions": [{"name": "eventName"}, {"name": "method"}],
            "metrics": [{"name": "eventCount"}, {"name": "totalUsers"}],
            "dimensionFilter": with_country_filter(calendar_filter, country),
            "limit": 10,
        }))
        fav_filter = {"filter": {
            "fieldName": "eventName",
            "stringFilter": {"matchType": "CONTAINS", "value": "favorite"},
        }}
        d["favorites"] = extract_rows(api_call("runReport", {
            "dateRanges": rng,
            "dimensions": [{"name": "eventName"}],
            "metrics": [{"name": "eventCount"}, {"name": "totalUsers"}],
            "dimensionFilter": with_country_filter(fav_filter, country),
            "orderBys": [{"metric": {"metricName": "eventCount"}, "desc": True}],
        }))

    # ── Pareto: outbound clicks by page (which pages convert?) ──
    if "behavior" in sections:
        outbound_page_filter = {"filter": {
            "fieldName": "eventName",
            "stringFilter": {"value": "outbound_click"},
        }}
        d["outbound_by_page"] = extract_rows(api_call("runReport", {
            "dateRanges": rng,
            "dimensions": [{"name": "pagePath"}],
            "metrics": [{"name": "eventCount"}, {"name": "totalUsers"}],
            "dimensionFilter": with_country_filter(outbound_page_filter, country),
            "orderBys": [{"metric": {"metricName": "eventCount"}, "desc": True}],
            # Every page, not a top-N: the Pareto total and the "N of M
            # pages drive 80%" line must cover all outbound clicks.
            "limit": 10000,
        }))
        # Page views and users for the pages shown in the table (to compute
        # conversion). Listing the paths covers every locale prefix
        # (/es/e/, /en/e/) and low-traffic pages a top-N views query would miss.
        outbound_pages = [dims[0] for dims, _ in d["outbound_by_page"][:PARETO_TOP_N]]
        d["views_by_page"] = []
        if outbound_pages:
            outbound_pages_filter = {"filter": {
                "fieldName": "pagePath",
                "inListFilter": {"values": outbound_pages},
            }}
            d["views_by_page"] = extract_rows(api_call("runReport", {
                "dateRanges": rng,
                "dimensions": [{"name": "pagePath"}],
                "metrics": [{"name": "screenPageViews"}, {"name": "totalUsers"}],
                "dimensionFilter": with_country_filter(outbound_pages_filter, country),
                "limit": len(outbound_pages),
            }))

        # Section visibility breakdown (which detail page sections do users see?)
        section_view_filter = {"filter": {
            "fieldName": "eventName",
            "stringFilter": {"value": "section_view"},
        }}
        d["section_views"] = extract_rows(api_call("runReport", {
            "dateRanges": rng,
            "dimensions": [{"name": "customEvent:section"}],
            "metrics": [{"name": "eventCount"}, {"name": "totalUsers"}],
            "dimensionFilter": with_country_filter(section_view_filter, country),
            "orderBys": [{"metric": {"metricName": "totalUsers"}, "desc": True}],
            "limit": 20,
        }))

        # Listing scroll depth distribution
        scroll_depth_filter = {"filter": {
            "fieldName": "eventName",
            "stringFilter": {"value": "listing_scroll_depth"},
        }}
        d["scroll_depth"] = extract_rows(api_call("runReport", {
            "dateRanges": rng,
            "dimensions": [{"name": "customEvent:depth"}],
            "metrics": [{"name": "eventCount"}, {"name": "totalUsers"}],
            "dimensionFilter": with_country_filter(scroll_depth_filter, country),
            "limit": 10,
        }))
        # Sort numerically (GA4 returns strings, so "100" < "25" lexically)
        d["scroll_depth"].sort(key=lambda r: safe_int(r[0][0]) if r[0] else 0)

        # ── Instrumentation signals added April 2026 ──
        # Real-user Core Web Vitals (one event per metric per page load).
        wv_filter = {"filter": {
            "fieldName": "eventName",
            "stringFilter": {"value": "web_vitals"},
        }}
        d["web_vitals"] = extract_rows(api_call("runReport", {
            "dateRanges": rng,
            "dimensions": [
                {"name": "customEvent:metric"},
                {"name": "customEvent:rating"},
            ],
            "metrics": [{"name": "eventCount"}, {"name": "totalUsers"}],
            "dimensionFilter": with_country_filter(wv_filter, country),
            "orderBys": [{"metric": {"metricName": "eventCount"}, "desc": True}],
            "limit": 40,
        }))

        # CTA session summary (flushed once per session on pagehide).
        cta_filter = {"filter": {
            "fieldName": "eventName",
            "stringFilter": {"value": "cta_session"},
        }}
        d["cta_session"] = extract_rows(api_call("runReport", {
            "dateRanges": rng,
            "dimensions": [{"name": "customEvent:cta_id"}],
            "metrics": [{"name": "eventCount"}, {"name": "totalUsers"}],
            "dimensionFilter": with_country_filter(cta_filter, country),
            "orderBys": [{"metric": {"metricName": "eventCount"}, "desc": True}],
            "limit": 20,
        }))

        # Rage-click hotspots (3+ clicks within 1s on same element).
        rage_filter = {"filter": {
            "fieldName": "eventName",
            "stringFilter": {"value": "rage_click"},
        }}
        d["rage_click"] = extract_rows(api_call("runReport", {
            "dateRanges": rng,
            "dimensions": [{"name": "customEvent:element"}],
            "metrics": [{"name": "eventCount"}, {"name": "totalUsers"}],
            "dimensionFilter": with_country_filter(rage_filter, country),
            "orderBys": [{"metric": {"metricName": "eventCount"}, "desc": True}],
            "limit": 15,
        }))

    # ── Compute behavior metrics ──
    if "behavior" in sections:
        d["behavior"] = compute_behavior(d, days)

    return d


def compute_poster_autofill_summary(d):
    """Derive poster-autofill counts, per-field accuracy, and model mix from raw publish rows."""
    publish_rows = {dims[0]: (safe_int(mets[0]), safe_int(mets[1]))
                    for dims, mets in d.get("publish", [])}
    events_map = {dims[0]: {"count": safe_int(mets[0]), "users": safe_int(mets[1])}
                  for dims, mets in d.get("events", [])}

    def count_of(event_name):
        if event_name in publish_rows:
            return publish_rows[event_name][0]
        return events_map.get(event_name, {}).get("count", 0)

    field_stats = {}
    for dims, mets in d.get("poster_autofill_fields", []):
        field_name = dims[0]
        outcome = dims[1] if len(dims) > 1 else ""
        if field_name == "(not set)" or outcome not in ("kept", "edited"):
            continue
        bucket = field_stats.setdefault(field_name, {"kept": 0, "edited": 0})
        bucket[outcome] += safe_int(mets[0])
    fields_summary = [
        {
            "field": field,
            "kept": counts["kept"],
            "edited": counts["edited"],
            "accuracy": counts["kept"] / (counts["kept"] + counts["edited"]),
        }
        for field, counts in sorted(
            field_stats.items(),
            key=lambda kv: (kv[1]["kept"] + kv[1]["edited"]),
            reverse=True,
        )
        if counts["kept"] + counts["edited"] > 0
    ]

    model_stats = {}
    for dims, mets in d.get("poster_autofill_models", []):
        model_name = dims[0] if dims[0] != "(not set)" else "unknown"
        outcome = dims[1] if len(dims) > 1 else ""
        bucket = model_stats.setdefault(
            model_name, {"total": 0, "clean": 0, "warnings": 0}
        )
        cnt = safe_int(mets[0])
        bucket["total"] += cnt
        if outcome in ("clean", "warnings"):
            bucket[outcome] += cnt
    models_summary = [
        {"model": model, **counts}
        for model, counts in sorted(
            model_stats.items(),
            key=lambda kv: kv[1]["total"],
            reverse=True,
        )
    ]

    return {
        "starts": count_of("publish_poster_autofill_start"),
        "successes": count_of("publish_poster_autofill_success"),
        "empty": count_of("publish_poster_autofill_empty"),
        "errors": count_of("publish_poster_autofill_error"),
        "cancels": count_of("publish_poster_autofill_cancel"),
        "undos": count_of("publish_poster_autofill_undo"),
        "fields": fields_summary,
        "models": models_summary,
    }


def has_poster_autofill_activity(pa):
    """True when any poster-autofill counter, field accuracy row, or model row is present."""
    if not pa:
        return False
    return (
        any(pa.get(k, 0) > 0 for k in ("starts", "successes", "empty", "errors", "cancels", "undos"))
        or bool(pa.get("fields"))
        or bool(pa.get("models"))
    )


def compute_behavior(d, days):
    """Derive behavior metrics from raw event data.

    Mental models applied:
    - AARRR: maps events to Acquisition → Activation → Retention → Revenue → Referral
    - North Star: "Action Rate" = % of users who outbound_click/calendar/share/favorite
    - Theory of Constraints: identifies the biggest drop-off in the funnel
    - Pareto (80/20): which pages drive most outbound clicks?
    - Temporal patterns: which days drive engagement?
    - Content-Market Fit: search demand vs content supply
    - Fogg Behavior Model: categorizes triggers strength
    - Opportunity Sizing: estimates impact of improvements
    """
    events_map = {}  # event_name → {count, users}
    for dims, mets in d.get("events", []):
        events_map[dims[0]] = {"count": safe_int(mets[0]),
                               "users": safe_int(mets[1])}

    # Total users (from session_start or page_view — whichever is higher)
    total_users = max(
        events_map.get("session_start", {}).get("users", 0),
        events_map.get("page_view", {}).get("users", 0),
        1,  # avoid division by zero
    )

    # Event detail viewers (people who opened an event page)
    viewers = events_map.get("view_event_page", {}).get("users", 0)
    if not viewers:
        # Fallback: people who scrolled (implies they went deeper than listing)
        viewers = events_map.get("scroll", {}).get("users", 0)

    # Action takers (North Star)
    action_users = set()
    action_total = 0
    for ev in ACTION_EVENTS:
        ev_data = events_map.get(ev, {})
        action_total += ev_data.get("count", 0)
        action_users_count = ev_data.get("users", 0)
        # We can't get exact unique users across events via this API,
        # so we use the max single-event users as a lower bound
        if action_users_count:
            action_users.add(action_users_count)
    # Approximate unique action takers as max of individual event users
    action_taker_count = max(action_users) if action_users else 0

    # Feature adoption
    def adoption(event_name):
        return events_map.get(event_name, {}).get("users", 0) / total_users

    # Publish funnel: prefer the dedicated publish query, which has no row
    # limit, so the summary always matches the Publish Funnel table.
    # Conversion is by users (#531): one person retrying a failed submit, or
    # reopening the form, must not count as several starts.
    publish_rows = {dims[0]: (safe_int(mets[0]), safe_int(mets[1]))
                    for dims, mets in d.get("publish", [])}

    def publish_metric(event_name, index, key):
        if event_name in publish_rows:
            return publish_rows[event_name][index]
        return events_map.get(event_name, {}).get(key, 0)

    pub_starts = publish_metric("publish_form_start", 1, "users")
    pub_success = publish_metric("publish_success", 1, "users")
    pub_errors = publish_metric("publish_error", 0, "count")

    # Zero-result searches. `count` is search_results_loaded events (one per
    # listing mount), so users is the demand signal.
    zero_results = []
    for dims, mets in d.get("search_results", []):
        term = dims[0]
        results = dims[1] if len(dims) > 1 else ""
        if results == "0" and term != "(not set)":
            zero_results.append({
                "term": term,
                "count": safe_int(mets[0]),
                "users": safe_int(mets[1]) if len(mets) > 1 else 0,
            })

    b = {
        "total_users": total_users,
        "event_viewers": viewers,
        "event_viewers_rate": viewers / total_users,
        "action_takers": action_taker_count,
        "action_count": action_total,
        "action_rate": action_taker_count / total_users,
        "view_to_action_rate": (action_taker_count / viewers) if viewers else 0,
        "adoption": {
            "search": adoption("search"),
            "filter": adoption("filter_change"),
            "load_more": adoption("load_more"),
            "outbound": adoption("outbound_click"),
            "share": adoption("share"),
            "calendar": adoption("add_to_calendar"),
            "favorite": adoption("favorite_add"),
            "restaurant_view": adoption("restaurant_section_view"),
            "section_view": adoption("section_view"),
            "card_impression": adoption("card_impression_batch"),
            "zero_results": adoption("zero_results"),
            "favorites_page": adoption("favorites_page_view"),
            "pwa_installed": adoption("pwa_installed"),
        },
        "publish": {
            "starts": pub_starts,
            "successes": pub_success,
            "errors": pub_errors,
            "conversion": (pub_success / pub_starts) if pub_starts else 0,
            "poster_autofill": compute_poster_autofill_summary(d),
        },
        "monetization": {
            ev: (events_map.get(ev, {}).get("count", 0),
                 events_map.get(ev, {}).get("users", 0))
            for ev in MONETIZATION_EVENTS
        },
        "zero_result_searches": sorted(
            zero_results, key=lambda x: (x["users"], x["count"]),
            reverse=True)[:10],
    }

    # Identify biggest bottleneck (Theory of Constraints). A stage is a
    # candidate only while its health check is below 🟢, using the same
    # thresholds, so the report never shows a green stage as the bottleneck.
    discovery_drop = 1 - b["event_viewers_rate"]
    action_drop = 1 - b["view_to_action_rate"]
    h_discovery = health(b["event_viewers_rate"], *VIEWER_RATE_THRESHOLDS)
    h_action = health(b["action_rate"], *ACTION_RATE_THRESHOLDS)
    discovery_weak = h_discovery != "🟢"
    action_weak = h_action != "🟢"
    if discovery_weak and (not action_weak or discovery_drop > action_drop):
        b["bottleneck"] = "discovery"
        b["bottleneck_health"] = h_discovery
        b["bottleneck_label"] = "Discovery → Detail"
        b["bottleneck_msg"] = (
            f"Only {b['event_viewers_rate']:.0%} of users open an event page. "
            "Improve card design, titles, and images on listing pages."
        )
    elif action_weak:
        b["bottleneck"] = "action"
        b["bottleneck_health"] = h_action
        b["bottleneck_label"] = "Detail → Action"
        b["bottleneck_msg"] = (
            f"Only {b['view_to_action_rate']:.0%} of event viewers take action. "
            "Improve CTA visibility, add sticky bar, make outbound links prominent."
        )
    else:
        b["bottleneck"] = None
        b["bottleneck_health"] = "🟢"
        b["bottleneck_label"] = "None identified"
        b["bottleneck_msg"] = "Funnel is healthy."

    # ── Temporal patterns (day-of-week from daily data) ──
    dow_data = {}  # day_index → {users, sessions, views}
    for dims, mets in d.get("daily", []):
        dd = dims[0]
        try:
            dt = datetime(int(dd[:4]), int(dd[4:6]), int(dd[6:8]))
            day_idx = dt.weekday()  # 0=Mon, 6=Sun
            if day_idx not in dow_data:
                dow_data[day_idx] = {"users": 0, "sessions": 0, "views": 0,
                                     "count": 0}
            dow_data[day_idx]["users"] += safe_int(mets[0])
            dow_data[day_idx]["sessions"] += safe_int(mets[1])
            dow_data[day_idx]["views"] += safe_int(mets[2])
            dow_data[day_idx]["count"] += 1
        except (ValueError, IndexError):
            pass

    # Average per day-of-week
    temporal = []
    for idx in range(7):
        dd = dow_data.get(idx)
        if dd and dd["count"] > 0:
            temporal.append({
                "day": DAY_NAMES[idx],
                "day_idx": idx,
                "avg_users": round(dd["users"] / dd["count"]),
                "avg_sessions": round(dd["sessions"] / dd["count"]),
                "avg_views": round(dd["views"] / dd["count"]),
                "total_users": dd["users"],
            })
    b["temporal"] = temporal

    # Peak discovery day
    if temporal:
        peak = max(temporal, key=lambda x: x["avg_users"])
        valley = min(temporal, key=lambda x: x["avg_users"])
        b["peak_day"] = peak["day"]
        b["peak_users"] = peak["avg_users"]
        b["valley_day"] = valley["day"]
        b["valley_users"] = valley["avg_users"]
        # Weekend vs weekday ratio
        wkday = [t for t in temporal if t["day_idx"] < 5]
        wkend = [t for t in temporal if t["day_idx"] >= 5]
        avg_wkday = (sum(t["avg_users"] for t in wkday) / len(wkday)) if wkday else 0
        avg_wkend = (sum(t["avg_users"] for t in wkend) / len(wkend)) if wkend else 0
        b["weekday_avg"] = round(avg_wkday)
        b["weekend_avg"] = round(avg_wkend)

    # ── Pareto analysis (which pages drive outbound clicks?) ──
    views_map = {}  # pagePath → (views, users)
    for dims, mets in d.get("views_by_page", []):
        views_map[dims[0]] = (safe_int(mets[0]),
                              safe_int(mets[1]) if len(mets) > 1 else 0)

    pareto_pages = []
    total_outbound = 0
    for dims, mets in d.get("outbound_by_page", []):
        page = dims[0]
        clicks = safe_int(mets[0])
        users = safe_int(mets[1])
        total_outbound += clicks
        page_views, page_users = views_map.get(page, (0, 0))
        pareto_pages.append({
            "page": page,
            "clicks": clicks,
            "users": users,
            "views": page_views,
            "page_users": page_users,
            # Users who clicked out / users on the page. Clicks / views went
            # past 100% (one viewer clicking twice); clamp GA4's approximate
            # user counts so it never does.
            "conversion": min(users / page_users, 1.0) if page_users > 0 else 0,
        })

    # Calculate cumulative % for Pareto
    running_total = 0
    for p in pareto_pages:
        running_total += p["clicks"]
        p["cum_pct"] = (running_total / total_outbound) if total_outbound else 0

    b["pareto"] = pareto_pages[:PARETO_TOP_N]
    b["pareto_page_count"] = len(pareto_pages)
    b["total_outbound_clicks"] = total_outbound
    # How many pages drive 80% of outbound clicks? (first page reaching 80%)
    b["pareto_80_pages"] = next(
        (i + 1 for i, p in enumerate(pareto_pages) if p["cum_pct"] >= 0.80),
        len(pareto_pages),
    )

    # ── Content-Market Fit (search demand vs results) ──
    search_demand = []
    for dims, mets in d.get("search_results", []):
        term = dims[0]
        results_str = dims[1] if len(dims) > 1 else ""
        if term == "(not set)":
            continue
        results = safe_int(results_str)
        count = safe_int(mets[0])
        users = safe_int(mets[1]) if len(mets) > 1 else 0
        search_demand.append({"term": term, "results": results,
                              "searches": count, "users": users})

    # Aggregate by term (may have multiple result counts). Users take the
    # largest row, a lower bound: one user can appear under several counts.
    term_demand = {}
    for s in search_demand:
        t = s["term"]
        if t not in term_demand:
            term_demand[t] = {"term": t, "total_searches": 0, "users": 0,
                              "max_results": 0, "min_results": 999999}
        term_demand[t]["total_searches"] += s["searches"]
        term_demand[t]["users"] = max(term_demand[t]["users"], s["users"])
        term_demand[t]["max_results"] = max(term_demand[t]["max_results"],
                                            s["results"])
        term_demand[t]["min_results"] = min(term_demand[t]["min_results"],
                                            s["results"])

    # Classify: High demand + low results = content gap
    content_fit = []
    for t, info in sorted(term_demand.items(),
                          key=lambda x: x[1]["total_searches"], reverse=True):
        if info["max_results"] == 0:
            fit = "🔴 GAP"
        elif info["max_results"] < 5:
            fit = "🟡 THIN"
        else:
            fit = "🟢 OK"
        content_fit.append({
            "term": t,
            "searches": info["total_searches"],
            "users": info["users"],
            "results": info["max_results"],
            "fit": fit,
        })
    b["content_fit"] = content_fit[:15]

    # ── Opportunity sizing (Fogg: Trigger strength analysis) ──
    # How many users saw a trigger vs acted on it?
    triggers = {}
    # Sticky CTA = trigger on event page
    sticky_views = events_map.get("view_event_page", {}).get("users", 0)
    sticky_clicks = events_map.get("sticky_cta_click", {}).get("users", 0)
    if sticky_views > 0:
        triggers["Sticky CTA"] = {
            "exposed": sticky_views,
            "acted": sticky_clicks,
            "rate": sticky_clicks / sticky_views,
        }
    # Calendar view trigger
    cal_views = events_map.get("add_to_calendar_view", {}).get("users", 0)
    cal_clicks = events_map.get("add_to_calendar", {}).get("users", 0)
    if cal_views > 0:
        triggers["Calendar popup"] = {
            "exposed": cal_views,
            "acted": cal_clicks,
            "rate": cal_clicks / cal_views,
        }
    # Restaurant section as trigger for restaurant map clicks. Only the
    # maps_restaurant link_type comes from this section; other outbound
    # clicks (website, sticky CTA, directions) must not count here.
    rest_views = events_map.get("restaurant_section_view", {}).get("users", 0)
    maps_clicks = sum(safe_int(mets[1]) for dims, mets in d.get("outbound", [])
                      if len(dims) > 1 and dims[1] == "maps_restaurant")
    if rest_views > 0:
        triggers["Restaurant section"] = {
            "exposed": rest_views,
            "acted": maps_clicks,
            "rate": maps_clicks / rest_views,
        }
    b["triggers"] = triggers

    # ── Opportunity sizing (estimated impact) ──
    # If we improve discovery rate from current to target, how many more actions?
    current_viewer_rate = b["event_viewers_rate"]
    current_action_rate_on_viewers = b["view_to_action_rate"]
    target_viewer_rate = max(current_viewer_rate, 0.10)  # target: 10% minimum
    target_action_rate = max(current_action_rate_on_viewers, 0.20)  # 20% of viewers

    daily_users = total_users / max(days, 1)
    current_daily_actions = daily_users * current_viewer_rate * current_action_rate_on_viewers
    improved_discovery_actions = daily_users * target_viewer_rate * current_action_rate_on_viewers
    improved_both_actions = daily_users * target_viewer_rate * target_action_rate

    b["opportunity"] = {
        "daily_users": round(daily_users),
        "current_daily_actions": round(current_daily_actions, 1),
        "if_improve_discovery": round(improved_discovery_actions, 1),
        "if_improve_both": round(improved_both_actions, 1),
        "discovery_gain_monthly": round((improved_discovery_actions - current_daily_actions) * 30),
        "both_gain_monthly": round((improved_both_actions - current_daily_actions) * 30),
    }

    return b


def generate_actions(d):
    """Auto-generate prioritized actions from behavioral thresholds.

    Includes opportunity sizing (estimated monthly impact) where possible.
    """
    actions = []
    b = d.get("behavior", {})
    if not b:
        return actions

    opp = b.get("opportunity", {})

    ar = b["action_rate"]
    ar_good, ar_warn = ACTION_RATE_THRESHOLDS
    if ar > 0 and ar < ar_warn:
        gain = opp.get("both_gain_monthly", 0)
        actions.append(("P1", "Very low action rate",
                        f"Only {ar:.1%} take action. Improve event page CTAs. "
                        f"Potential: +{gain} actions/month if fixed."))
    elif ar > 0 and ar < ar_good:
        gain = opp.get("discovery_gain_monthly", 0)
        actions.append(("P2", f"Action rate {ar:.1%} — room to grow",
                        f"Test sticky CTA bar, larger buttons. "
                        f"Potential: +{gain} actions/month."))

    if b.get("bottleneck") == "discovery":
        gain = opp.get("discovery_gain_monthly", 0)
        actions.append(("P1", "Discovery bottleneck",
                        f"{b['bottleneck_msg']} "
                        f"Fixing this → +{gain} actions/month."))

    adopt = b.get("adoption", {})
    if adopt.get("share", 0) < 0.003 and adopt.get("calendar", 0) < 0.003:
        actions.append(("P2", "Share & Calendar nearly unused",
                        "Both <0.3% adoption. Make CTAs more prominent."))

    if adopt.get("search", 0) < 0.02 and adopt.get("search", 0) > 0:
        actions.append(("P2", "Search underused",
                        f"Only {adopt['search']:.1%} use search. "
                        "Make it more prominent."))

    pub = b.get("publish", {})
    if (pub.get("starts", 0) >= PUBLISH_ALERT_MIN_STARTS
            and pub.get("conversion", 1) < 0.3):
        actions.append(("P1", "Publish funnel broken",
                        f"Only {pub['conversion']:.0%} conversion. "
                        f"{pub['errors']} errors."))

    # Content-market fit gaps with high demand. This is the only zero-result
    # alert: a count of failed terms alone fired on one user per term (#929).
    gaps = [c for c in b.get("content_fit", [])
            if c["fit"].startswith("🔴")
            and c.get("users", 0) >= CONTENT_GAP_MIN_USERS]
    if gaps:
        terms = ", ".join(g["term"] for g in gaps[:3])
        actions.append(("P2", f"{len(gaps)} high-demand content gaps",
                        f"Users search for {terms} but find 0 results. "
                        "Add events or improve search."))

    # Temporal: suggest best days for social pushing
    if b.get("peak_day") and b.get("valley_day"):
        if b["peak_users"] > b["valley_users"] * 1.5:
            actions.append(("INFO", f"Best day: {b['peak_day']} "
                           f"({b['peak_users']} users avg)",
                           f"Worst: {b['valley_day']} ({b['valley_users']}). "
                           "Time social posts and email digests for peak days."))

    # Pareto insight: only a real 80/20 (≤ 20% of pages) is worth per-page work
    if b.get("pareto_80_pages", 0) > 0 and b.get("total_outbound_clicks", 0) > 5:
        n = b["pareto_80_pages"]
        total = b.get("pareto_page_count", 0)
        if n == 1 or n <= total * 0.2:
            actions.append(("INFO", f"Pareto: {n} of {total} pages drive 80% of outbound",
                            "Focus CTA optimization on these high-converting pages first."))
        else:
            actions.append(("INFO", f"Outbound clicks spread thin: {n} of {total} "
                            "pages needed for 80%",
                            "No small group of pages dominates. Improve the event "
                            "page CTA itself rather than individual pages."))

    if not actions:
        actions.append(("INFO", "All metrics healthy",
                        "No critical issues. Keep monitoring."))

    return sorted(actions, key=lambda a: {"P0": 0, "P1": 1, "P2": 2, "INFO": 3}[a[0]])


# ═══════════════════════════════════════════════════════════════
# TERMINAL RENDERER
# ═══════════════════════════════════════════════════════════════

def section(title):
    print(f"\n{'='*60}")
    print(f"  {title}")
    print(f"{'='*60}")


def render_text(d, days, sections):
    """Render collected data as terminal-friendly text."""

    if "overview" in sections and "daily" in d:
        section(f"DAILY OVERVIEW (last {days} days)")
        print(f"\n  {'Date':>10}  {'Users':>6}  {'Sessions':>8}  {'Views':>6}  {'Bounce':>7}  {'AvgDur':>7}")
        print(f"  {'─'*10}  {'─'*6}  {'─'*8}  {'─'*6}  {'─'*7}  {'─'*7}")
        tu = ts = tv = 0
        for dims, mets in d["daily"]:
            dd = dims[0]
            date_str = f"{dd[0:4]}-{dd[4:6]}-{dd[6:8]}"
            tu += safe_int(mets[0]); ts += safe_int(mets[1]); tv += safe_int(mets[2])
            print(f"  {date_str:>10}  {mets[0]:>6}  {mets[1]:>8}  {mets[2]:>6}  {fmt_bounce(mets[3]):>7}  {fmt_duration(mets[4]):>7}")
        print(f"  {'─'*10}  {'─'*6}  {'─'*8}  {'─'*6}")
        print(f"  {'TOTAL':>10}  {tu:>6}  {ts:>8}  {tv:>6}")

    if "traffic" in sections and "sources" in d:
        section(f"TRAFFIC SOURCES (last {days} days)")
        total_sess = sum(safe_int(m[0]) for _, m in d["sources"])
        print(f"\n  {'Channel':>20}  {'Sessions':>8}  {'%':>5}  {'Users':>6}  {'Views':>6}  {'Bounce':>7}")
        print(f"  {'─'*20}  {'─'*8}  {'─'*5}  {'─'*6}  {'─'*6}  {'─'*7}")
        for dims, mets in d["sources"]:
            p = f"{safe_int(mets[0])/total_sess*100:.0f}%" if total_sess else "?"
            print(f"  {dims[0]:>20}  {mets[0]:>8}  {p:>5}  {mets[1]:>6}  {mets[2]:>6}  {fmt_bounce(mets[3]):>7}")

    if "pages" in sections and "pages" in d:
        section(f"TOP PAGES (last {days} days)")
        print(f"\n  {'Views':>6}  {'Users':>6}  {'AvgDur':>7}  Page")
        print(f"  {'─'*6}  {'─'*6}  {'─'*7}  {'─'*50}")
        for dims, mets in d["pages"]:
            print(f"  {mets[0]:>6}  {mets[1]:>6}  {fmt_duration(mets[2]):>7}  {dims[0][:60]}")

    if "devices" in sections and "devices" in d:
        section(f"DEVICES & GEOGRAPHY (last {days} days)")
        print(f"\n  Devices:")
        for dims, mets in d["devices"]:
            print(f"    {dims[0]:>12}  sessions={mets[0]:>5}  users={mets[1]:>5}  views={mets[2]:>5}")
        print(f"\n  Top countries:")
        for dims, mets in d.get("countries", []):
            print(f"    {dims[0]:>20}  sessions={mets[0]:>5}  users={mets[1]:>5}")

    if "events" in sections and "events" in d:
        section(f"CUSTOM EVENTS (last {days} days)")
        print(f"\n  {'Count':>6}  {'Users':>6}  Event")
        print(f"  {'─'*6}  {'─'*6}  {'─'*35}")
        for dims, mets in d["events"]:
            marker = "" if dims[0] in AUTO_EVENTS else " ◀"
            print(f"  {mets[0]:>6}  {mets[1]:>6}  {dims[0]}{marker}")

    if "publish" in sections and "publish" in d:
        section(f"PUBLISH FUNNEL (last {days} days)")
        print(f"\n  {'Count':>6}  {'Users':>6}  Step")
        print(f"  {'─'*6}  {'─'*6}  {'─'*40}")
        for dims, mets in d["publish"]:
            print(f"  {mets[0]:>6}  {mets[1]:>6}  {dims[0]}")
        print(f"\n  Errors by reason:")
        if d.get("publish_errors"):
            for dims, mets in d["publish_errors"]:
                reason = dims[1] if dims[1] != "(not set)" else "unknown"
                print(f"    {mets[0]:>4}x  {dims[0]:35s}  reason={reason}")
        else:
            print("    (no error data)")
        pa = (
            d.get("behavior", {}).get("publish", {}).get("poster_autofill")
            or compute_poster_autofill_summary(d)
        )
        if has_poster_autofill_activity(pa):
            print(f"\n  Poster autofill: starts={pa['starts']}  ok={pa['successes']}  "
                  f"empty={pa['empty']}  err={pa['errors']}  cancel={pa['cancels']}  undo={pa['undos']}")
            if pa.get("fields"):
                print(f"  Field accuracy at publish (kept / total):")
                for row in pa["fields"]:
                    tot = row["kept"] + row["edited"]
                    print(f"    {row['field']:14s}  {row['accuracy']:5.0%}  "
                          f"({row['kept']} kept, {row['edited']} edited / {tot})")
            if pa.get("models"):
                print(f"  Serving models:")
                for row in pa["models"]:
                    print(f"    {row['model']:36s}  {row['total']:>4}x  "
                          f"(clean={row['clean']}, warnings={row['warnings']})")

    if "search" in sections and "search_terms" in d:
        section(f"SEARCH & FILTERS (last {days} days)")
        print(f"\n  Top search terms:")
        if d["search_terms"]:
            for dims, mets in d["search_terms"]:
                term = dims[0] if dims[0] != "(not set)" else "—"
                print(f"    {mets[0]:>4}x  {term}")
        else:
            print("    (no search term data)")
        print(f"\n  Filter usage:")
        if d.get("filters"):
            for dims, mets in d["filters"]:
                print(f"    {mets[0]:>4}x  {dims[0]}  {dims[1]}")
        else:
            print("    (no filter data)")

    if "engagement" in sections and "outbound" in d:
        section(f"USER ENGAGEMENT (last {days} days)")
        print(f"\n  Outbound clicks:")
        if d["outbound"]:
            for dims, mets in d["outbound"]:
                lt = dims[1] if dims[1] != "(not set)" else "general"
                print(f"    {mets[0]:>4}x ({mets[1]:>3} users)  {lt}")
        else:
            print("    (no data)")
        print(f"\n  Restaurant promotion:")
        if d.get("restaurant"):
            for dims, mets in d["restaurant"]:
                print(f"    {mets[0]:>4}x ({mets[1]:>3} users)  {dims[0]}")
        else:
            print("    (no data)")
        print(f"\n  Add to calendar:")
        if d.get("calendar"):
            for dims, mets in d["calendar"]:
                m = dims[1] if dims[1] != "(not set)" else "—"
                print(f"    {mets[0]:>4}x ({mets[1]:>3} users)  {dims[0]}  method={m}")
        else:
            print("    (no data)")
        print(f"\n  Favorites:")
        if d.get("favorites"):
            for dims, mets in d["favorites"]:
                print(f"    {mets[0]:>4}x ({mets[1]:>3} users)  {dims[0]}")
        else:
            print("    (no data)")

    # ── Behavior summary (if computed) ──
    b = d.get("behavior")
    if b:
        section("BEHAVIOR INSIGHTS")
        print(f"\n  ⭐ North Star — Action Rate: {b['action_rate']:.1%} "
              f"({b['action_takers']} of {b['total_users']} users)")
        print(f"\n  Funnel:")
        print(f"    Landing:      {b['total_users']:>6} users")
        print(f"    → Detail:     {b['event_viewers']:>6} ({b['event_viewers_rate']:.0%})")
        print(f"    → Action:     {b['action_takers']:>6} ({b['action_rate']:.1%} of all)")
        if b.get("bottleneck"):
            print(f"\n  {b['bottleneck_health']} Bottleneck: {b['bottleneck_label']}")
            print(f"     {b['bottleneck_msg']}")
        print(f"\n  Feature adoption:")
        for name, key in [("Search", "search"), ("Filters", "filter"),
                          ("Outbound", "outbound"), ("Share", "share"),
                          ("Calendar", "calendar"), ("Favorites", "favorite"),
                          ("Restaurant", "restaurant_view"),
                          ("Sections", "section_view"),
                          ("Card Impr.", "card_impression"),
                          ("Favs Page", "favorites_page"),
                          ("Zero Results", "zero_results"),
                          ("PWA Install", "pwa_installed")]:
            rate = b["adoption"][key]
            h = health(rate, 0.03, 0.01)
            print(f"    {h} {name:>12}: {rate:.1%}")
        zrs = b.get("zero_result_searches", [])
        if zrs:
            print(f"\n  🔍 Failed searches (0 results):")
            for r in zrs[:5]:
                print(f"    {r['users']:>4} users  {r['count']:>4} loads  {r['term']}")

        # ── Section Visibility (detail page) ──
        sv = d.get("section_views", [])
        if sv:
            print("\n  📐 Detail Page Section Visibility:")
            print(f"    {'Users':>6}  {'Events':>6}  Section")
            print(f"    {'─'*6}  {'─'*6}  {'─'*20}")
            for dims, mets in sv:
                print(f"    {safe_int(mets[1]):>6}  {safe_int(mets[0]):>6}  {dims[0]}")

        # ── Listing Scroll Depth ──
        sd = d.get("scroll_depth", [])
        if sd:
            print("\n  📏 Listing Scroll Depth:")
            print(f"    {'Users':>6}  {'Events':>6}  Depth")
            print(f"    {'─'*6}  {'─'*6}  {'─'*8}")
            for dims, mets in sd:
                print(f"    {safe_int(mets[1]):>6}  {safe_int(mets[0]):>6}  {dims[0]}%")

        # ── Temporal Patterns ──
        temporal = b.get("temporal", [])
        if temporal:
            print(f"\n  📅 Day-of-Week Patterns:")
            print(f"    {'Day':>5}  {'Avg Users':>10}  {'Avg Views':>10}")
            print(f"    {'─'*5}  {'─'*10}  {'─'*10}")
            for t in temporal:
                print(f"    {t['day']:>5}  {t['avg_users']:>10.0f}  {t['avg_views']:>10.0f}")
            if b.get("peak_day"):
                print(f"\n    Peak: {b['peak_day']} ({b['peak_users']:.0f} avg users)")
                print(f"    Valley: {b['valley_day']} ({b['valley_users']:.0f} avg users)")
            we = b.get("weekend_avg", 0)
            wd = b.get("weekday_avg", 0)
            if wd:
                ratio = we / wd
                lbl = "more" if ratio >= 1 else "fewer"
                print(f"    Weekend vs weekday: {ratio:.1f}x ({lbl} on weekends)")

        # ── Pareto Analysis ──
        pareto = b.get("pareto", [])
        if pareto:
            print(f"\n  📊 Pareto: Page Conversion (users who clicked out / page users)")
            print(f"    {'Clicks':>6}  {'Users':>6}  {'PgUsr':>6}  {'Conv%':>6}  {'Cum%':>5}  Page")
            print(f"    {'─'*6}  {'─'*6}  {'─'*6}  {'─'*6}  {'─'*5}  {'─'*40}")
            for p in pareto[:10]:
                print(f"    {p['clicks']:>6}  {p['users']:>6}  {p['page_users']:>6}  "
                      f"{p['conversion']:.1%}  {p['cum_pct']*100:.0f}%  {p['page'][:50]}")
            n80 = b.get("pareto_80_pages", 0)
            total_click = b.get("total_outbound_clicks", 0)
            if n80:
                print(f"\n    → {n80} of {b.get('pareto_page_count', 0)} pages drive "
                      f"80% of outbound ({total_click} total clicks)")

        # ── Content-Market Fit ──
        fits = b.get("content_fit", [])
        if fits:
            print(f"\n  🎯 Content-Market Fit (search demand vs results)")
            print(f"    {'Loads':>8}  {'Users':>5}  {'Results':>8}  {'Fit':>6}  Term")
            print(f"    {'─'*8}  {'─'*5}  {'─'*8}  {'─'*6}  {'─'*30}")
            for f in fits[:10]:
                print(f"    {f['searches']:>8}  {f.get('users', 0):>5}  "
                      f"{f['results']:>8}  {f['fit']:>6}  {f['term']}")

        # ── Fogg Trigger Analysis ──
        triggers = b.get("triggers", {})
        if triggers:
            print(f"\n  🔔 Trigger Effectiveness (Fogg Model)")
            print(f"    {'Exposed':>8}  {'Acted':>8}  {'Rate':>7}  Trigger")
            print(f"    {'─'*8}  {'─'*8}  {'─'*7}  {'─'*30}")
            for name, t in triggers.items():
                print(f"    {t['exposed']:>8}  {t['acted']:>8}  "
                      f"{t['rate']:.1%}  {name}")

        # ── Opportunity Sizing ──
        opp = b.get("opportunity", {})
        if opp and opp.get("daily_users", 0) > 0:
            print(f"\n  💰 Opportunity Sizing (estimated monthly impact)")
            print(f"    Current: ~{opp['current_daily_actions']:.0f} actions/day")
            if opp.get("discovery_gain_monthly", 0) > 0:
                print(f"    If discovery rate → 10%: "
                      f"+{opp['discovery_gain_monthly']} actions/month")
            if opp.get("both_gain_monthly", 0) > 0:
                print(f"    If both discovery+action improve: "
                      f"+{opp['both_gain_monthly']} actions/month")

    # ── Auto-generated actions ──
    actions = generate_actions(d)
    if actions:
        section("THIS WEEK'S ACTIONS")
        for pri, title, desc in actions:
            emoji = {"P0": "🚨", "P1": "🔴", "P2": "🟡", "INFO": "ℹ️"}[pri]
            print(f"\n  {emoji} [{pri}] {title}")
            print(f"     {desc}")


# ═══════════════════════════════════════════════════════════════
# MARKDOWN RENDERER (for CI / GitHub Issues)
# ═══════════════════════════════════════════════════════════════

def render_markdown(d, days):
    """Render all collected data as a Markdown document."""
    L = []  # lines
    now = datetime.now().strftime("%Y-%m-%d %H:%M")

    # Same window as collect_data(): the last N complete days, ending yesterday.
    # GA4 resolves "yesterday" in the property's time zone, not the runner's UTC.
    analysis_end = datetime.now(ZoneInfo(PROPERTY_TIMEZONE)).date() - timedelta(days=1)
    analysis_start = analysis_end - timedelta(days=days - 1)

    L.append(f"# 📊 Esdeveniments.cat — Weekly Dashboard")
    country = d.get("country_filter")
    filter_note = f" · Country: **{country}**" if country else ""
    L.append(f"> Property `{PROPERTY_ID}` · Period: **last {days} days** "
             f"({analysis_start} → {analysis_end}){filter_note} · Generated: {now}")
    L.append("")

    # ── Context: holiday / seasonality annotation ──
    # Annotate both the analysis window AND the comparison window (previous N
    # days) so readers can tell seasonal shifts from behavioral shifts.
    compare_end = analysis_start - timedelta(days=1)
    compare_start = compare_end - timedelta(days=days - 1)

    holidays_data = load_holidays()
    analysis_holidays = detect_holiday_overlap(analysis_start, analysis_end, holidays_data)
    compare_holidays = detect_holiday_overlap(compare_start, compare_end, holidays_data)

    if analysis_holidays or compare_holidays:
        L.append("## Context")
        L.append("")
        if analysis_holidays:
            L.append(
                f"- **Analysis window ({analysis_start} → {analysis_end})** overlaps: "
                f"{', '.join(analysis_holidays)}."
            )
        if compare_holidays:
            L.append(
                f"- **Comparison window ({compare_start} → {compare_end})** overlaps: "
                f"{', '.join(compare_holidays)}."
            )
        L.append("")
        L.append(
            "> Metric changes may reflect seasonality rather than product "
            "changes. Factor this in before attributing regressions to code."
        )
        L.append("")

    # ── Health Check ──
    b = d.get("behavior", {})
    if b:
        ar = b["action_rate"]
        vr = b["event_viewers_rate"]
        h_ar = health(ar, *ACTION_RATE_THRESHOLDS)
        h_vr = health(vr, *VIEWER_RATE_THRESHOLDS)

        L.append("## 🎯 Health Check")
        L.append("")
        L.append(f"| Metric | Value | Status |")
        L.append(f"|--------|-------|--------|")
        L.append(f"| **Users** | {b['total_users']:,} | — |")
        L.append(f"| **Event viewers** | {b['event_viewers']:,} ({b['event_viewers_rate']:.0%}) | {h_vr} |")
        L.append(f"| **Action takers** | {b['action_takers']:,} ({b['action_rate']:.1%}) | {h_ar} |")
        L.append(f"| ⭐ **Action Rate (North Star)** | **{ar:.1%}** | {h_ar} |")
        L.append("")
        if b.get("bottleneck"):
            L.append(f"> {b['bottleneck_health']} **Bottleneck: {b['bottleneck_label']}** — {b['bottleneck_msg']}")
            L.append("")

    # ── Actions (top of page — most important) ──
    actions = generate_actions(d)
    if actions:
        L.append("## ⚠️ This Week's Actions")
        L.append("")
        for pri, title, desc in actions:
            emoji = {"P0": "🚨", "P1": "🔴", "P2": "🟡", "INFO": "ℹ️"}[pri]
            L.append(f"- {emoji} **[{pri}] {title}** — {desc}")
        L.append("")

    # ── Behavior Funnel ──
    if b:
        L.append("## 🔍 User Journey Funnel")
        L.append("")
        L.append("```")
        L.append(f"Landing ({b['total_users']:,} users)")
        L.append(f"  └─ Viewed event detail: {b['event_viewers']:,} ({b['event_viewers_rate']:.0%})")
        L.append(f"       └─ Took action: {b['action_takers']:,} ({b['view_to_action_rate']:.0%} of viewers)")
        L.append("")
        L.append(f"⭐ Action Rate = {b['action_rate']:.1%}")
        L.append(f"   (outbound_click + add_to_calendar + share + favorite_add)")
        L.append(f"   Action takers = users of the most-used action event, a lower")
        L.append(f"   bound: GA4 can't dedupe users across events in this report.")
        L.append("```")
        L.append("")

        L.append("### Feature Adoption")
        L.append("")
        L.append("Legend: 🟢 healthy · 🟡 room to grow · 🔴 below warn threshold · ⚪ low-n (directional only, <10 users)")
        L.append("")
        L.append("| Feature | % of Users | n | Status |")
        L.append("|---------|-----------|--:|--------|")
        # (label, adoption_key, source_event_name, good, warn). The event name
        # is used to look up absolute user counts so n-gate can flag
        # statistically weak signals (⚪) regardless of the rate.
        items = [
            ("Search", "search", "search", 0.05, 0.02),
            ("Filters", "filter", "filter_change", 0.03, 0.01),
            ("Outbound Click", "outbound", "outbound_click", 0.05, 0.02),
            ("Share", "share", "share", 0.01, 0.003),
            ("Add to Calendar", "calendar", "add_to_calendar", 0.01, 0.003),
            ("Favorites", "favorite", "favorite_add", 0.01, 0.003),
            ("Restaurant Section", "restaurant_view", "restaurant_section_view", 0.03, 0.01),
            ("Section Views", "section_view", "section_view", 0.05, 0.02),
            ("Card Impressions", "card_impression", "card_impression_batch", 0.10, 0.05),
            ("Favorites Page", "favorites_page", "favorites_page_view", 0.01, 0.003),
        ]
        event_users = {
            dims[0]: safe_int(mets[1])
            for dims, mets in d.get("events", [])
            if dims
        }
        for name, key, event_name, good, warn in items:
            rate = b["adoption"].get(key, 0)
            count = event_users.get(event_name, 0)
            h = health(rate, good, warn, count=count)
            L.append(f"| {name} | {rate:.1%} | {count} | {h} |")
        L.append("")

        zrs = b.get("zero_result_searches", [])
        if zrs:
            L.append("### 🔍 Failed Searches (0 results)")
            L.append("")
            L.append("| Term | Users | Loads |")
            L.append("|------|------:|------:|")
            for r in zrs[:8]:
                L.append(f"| {r['term']} | {r['users']} | {r['count']} |")
            L.append("")
            L.append("> Loads = `search_results_loaded` events, one per listing "
                     "mount with `?search=`. Users is the demand signal.")
            L.append("")

        # ── Section Visibility ──
        sv = d.get("section_views", [])
        if sv:
            L.append("### 📐 Detail Page Section Visibility")
            L.append("")
            L.append("| Section | Users | Events |")
            L.append("|---------|------:|-------:|")
            for dims, mets in sv:
                L.append(f"| {dims[0]} | {safe_int(mets[1])} | {safe_int(mets[0])} |")
            L.append("")

        # ── Listing Scroll Depth ──
        sd = d.get("scroll_depth", [])
        if sd:
            L.append("### 📏 Listing Scroll Depth")
            L.append("")
            L.append("| Depth | Users | Events |")
            L.append("|------:|------:|-------:|")
            for dims, mets in sd:
                L.append(f"| {dims[0]}% | {safe_int(mets[1])} | {safe_int(mets[0])} |")
            L.append("")

        # ── Temporal Patterns ──
        temporal = b.get("temporal", [])
        if temporal:
            L.append("### 📅 Day-of-Week Patterns")
            L.append("")
            L.append("| Day | Avg Users | Avg Views |")
            L.append("|-----|----------:|----------:|")
            for t in temporal:
                L.append(f"| {t['day']} | {t['avg_users']:.0f} | {t['avg_views']:.0f} |")
            L.append("")
            if b.get("peak_day"):
                we = b.get("weekend_avg", 0)
                wd = b.get("weekday_avg", 0)
                ratio_str = ""
                if wd:
                    ratio = we / wd
                    lbl = "more" if ratio >= 1 else "fewer"
                    ratio_str = f" Weekend is {ratio:.1f}x ({lbl} than weekday)."
                L.append(f"> 📈 **Peak**: {b['peak_day']} "
                         f"({b['peak_users']:.0f} avg users) · "
                         f"**Valley**: {b['valley_day']} "
                         f"({b['valley_users']:.0f} avg users).{ratio_str}")
                L.append("")

        # ── Pareto Analysis ──
        pareto = b.get("pareto", [])
        if pareto:
            n80 = b.get("pareto_80_pages", 0)
            total_click = b.get("total_outbound_clicks", 0)
            L.append("### 📊 Pareto: Page Conversion")
            L.append("")
            if n80:
                L.append(f"> **{n80} of {b.get('pareto_page_count', 0)} pages** "
                         f"drive 80% of outbound clicks ({total_click} total).")
                L.append("")
            L.append("| Clicks | Clickers | Page users | Conv % | Cum % | Page |")
            L.append("|-------:|---------:|-----------:|-------:|------:|------|")
            for p in pareto[:10]:
                L.append(f"| {p['clicks']} | {p['users']} | {p['page_users']} | "
                         f"{p['conversion']:.1%} | {p['cum_pct']*100:.0f}% | "
                         f"`{p['page'][:50]}` |")
            L.append("")
            L.append("> Conv % = users who clicked out / users on the page.")
            L.append("")

        # ── Content-Market Fit ──
        fits = b.get("content_fit", [])
        if fits:
            L.append("### 🎯 Content-Market Fit")
            L.append("")
            L.append("| Term | Loads | Users | Results | Fit |")
            L.append("|------|--------:|------:|--------:|-----|")
            for f in fits[:10]:
                L.append(f"| {f['term']} | {f['searches']} | {f.get('users', 0)} | "
                         f"{f['results']} | {f['fit']} |")
            L.append("")

        # ── Trigger Effectiveness ──
        triggers = b.get("triggers", {})
        if triggers:
            L.append("### 🔔 Trigger Effectiveness (Fogg Model)")
            L.append("")
            L.append("| Trigger | Exposed | Acted | Rate |")
            L.append("|---------|--------:|------:|-----:|")
            for name, t in triggers.items():
                L.append(f"| {name} | {t['exposed']} | "
                         f"{t['acted']} | {t['rate']:.1%} |")
            L.append("")

        # ── Opportunity Sizing ──
        opp = b.get("opportunity", {})
        if opp and opp.get("daily_users", 0) > 0:
            L.append("### 💰 Opportunity Sizing")
            L.append("")
            L.append(f"| Scenario | Estimated Monthly Gain |")
            L.append(f"|----------|----------------------:|")
            L.append(f"| Current baseline | ~{opp['current_daily_actions']:.0f} actions/day |")
            if opp.get("discovery_gain_monthly", 0) > 0:
                L.append(f"| Discovery 3%→10% | "
                         f"+{opp['discovery_gain_monthly']} actions/month |")
            if opp.get("both_gain_monthly", 0) > 0:
                L.append(f"| Discovery + action improve | "
                         f"+{opp['both_gain_monthly']} actions/month |")
            L.append("")

    # ── Daily Overview ──
    if "daily" in d:
        L.append("## 📈 Daily Overview")
        L.append("")
        L.append("| Date | Users | Sessions | Views | Bounce | Avg Duration |")
        L.append("|------|------:|---------:|------:|-------:|-------------:|")
        tu = ts = tv = 0
        for dims, mets in d["daily"]:
            dd = dims[0]
            ds = f"{dd[0:4]}-{dd[4:6]}-{dd[6:8]}"
            tu += safe_int(mets[0]); ts += safe_int(mets[1]); tv += safe_int(mets[2])
            L.append(f"| {ds} | {mets[0]} | {mets[1]} | {mets[2]} | {fmt_bounce(mets[3])} | {fmt_duration(mets[4])} |")
        L.append(f"| **Total** | **{tu:,}** | **{ts:,}** | **{tv:,}** | | |")
        L.append("")

    # ── Traffic Sources ──
    if "sources" in d:
        total_sess = sum(safe_int(m[0]) for _, m in d["sources"])
        L.append("## 🌐 Traffic Sources")
        L.append("")
        L.append("| Channel | Sessions | % | Users | Views | Bounce |")
        L.append("|---------|--------:|--:|------:|------:|-------:|")
        for dims, mets in d["sources"]:
            p = f"{safe_int(mets[0])/total_sess*100:.0f}%" if total_sess else "?"
            L.append(f"| {dims[0]} | {mets[0]} | {p} | {mets[1]} | {mets[2]} | {fmt_bounce(mets[3])} |")
        L.append("")

    # ── Top Pages ──
    if "pages" in d:
        L.append("## 📄 Top Pages")
        L.append("")
        L.append("| Views | Users | Avg Duration | Page |")
        L.append("|------:|------:|-------------:|------|")
        for dims, mets in d["pages"][:15]:
            L.append(f"| {mets[0]} | {mets[1]} | {fmt_duration(mets[2])} | `{dims[0][:50]}` |")
        L.append("")

    # ── Devices ──
    if "devices" in d:
        L.append("## 📱 Devices & Geography")
        L.append("")
        L.append("| Device | Sessions | Users | Views |")
        L.append("|--------|--------:|------:|------:|")
        for dims, mets in d["devices"]:
            L.append(f"| {dims[0]} | {mets[0]} | {mets[1]} | {mets[2]} |")
        L.append("")
        if d.get("countries"):
            L.append("| Country | Sessions | Users |")
            L.append("|---------|--------:|------:|")
            for dims, mets in d["countries"]:
                L.append(f"| {dims[0]} | {mets[0]} | {mets[1]} |")
            L.append("")

    # ── Monetization ──
    if "revenue" in d:
        L.append("## 💶 Monetization")
        L.append("")
        mon = b.get("monetization", {}) if b else {}
        revenue_row = d["revenue"][0][1] if d["revenue"] else ["0", "0"]
        L.append(f"Purchases: **{safe_int(revenue_row[0])}** · "
                 f"Revenue: **€{safe_float(revenue_row[1]):.2f}**")
        L.append("")
        L.append("| Step | Users | Events |")
        L.append("|------|------:|-------:|")
        for name, (count, users) in mon.items():
            L.append(f"| {name} | {users} | {count} |")
        L.append("")

    # ── Publish Funnel ──
    if "publish" in d:
        L.append("## 📝 Publish Funnel")
        L.append("")
        pub = b.get("publish", {}) if b else {}
        if pub.get("starts", 0) > 0:
            L.append(f"Users who started: **{pub['starts']}** → "
                     f"published: **{pub['successes']}** "
                     f"(conversion: **{pub['conversion']:.0%}**)"
                     + (f" · ⚪ low-n (<{PUBLISH_ALERT_MIN_STARTS} starters, "
                        "directional only)"
                        if pub["starts"] < PUBLISH_ALERT_MIN_STARTS else ""))
            if pub["errors"] > 0:
                L.append(f"⚠️ {pub['errors']} errors")
            L.append("")
        L.append("| Count | Users | Step |")
        L.append("|------:|------:|------|")
        for dims, mets in d["publish"]:
            L.append(f"| {mets[0]} | {mets[1]} | {dims[0]} |")
        L.append("")
        if d.get("publish_errors"):
            L.append("**Errors by reason:**")
            L.append("")
            L.append("| Count | Event | Reason |")
            L.append("|------:|-------|--------|")
            for dims, mets in d["publish_errors"]:
                reason = dims[1] if dims[1] != "(not set)" else "unknown"
                L.append(f"| {mets[0]} | {dims[0]} | {reason} |")
            L.append("")
        pa = pub.get("poster_autofill") or compute_poster_autofill_summary(d)
        if has_poster_autofill_activity(pa):
            L.append(
                f"**Poster autofill:** starts **{pa['starts']}** · ok **{pa['successes']}** · "
                f"empty **{pa['empty']}** · errors **{pa['errors']}** · "
                f"cancels **{pa['cancels']}** · undos **{pa['undos']}**"
            )
            L.append("")
            if pa.get("fields"):
                L.append("| Field | Kept | Edited | Accuracy |")
                L.append("|-------|-----:|-------:|---------:|")
                for row in pa["fields"]:
                    L.append(
                        f"| {row['field']} | {row['kept']} | {row['edited']} | {row['accuracy']:.0%} |"
                    )
                L.append("")
            if pa.get("models"):
                L.append("| Serving model | Scans | Clean | With warnings |")
                L.append("|---------------|------:|------:|--------------:|")
                for row in pa["models"]:
                    L.append(
                        f"| {row['model']} | {row['total']} | {row['clean']} | {row['warnings']} |"
                    )
                L.append("")

    # ── Search & Filters ──
    if "search_terms" in d:
        L.append("## 🔎 Search & Filters")
        L.append("")
        if d["search_terms"]:
            L.append("**Top search terms:**")
            L.append("")
            L.append("| Term | Searches | Users |")
            L.append("|------|--------:|------:|")
            for dims, mets in d["search_terms"]:
                term = dims[0] if dims[0] != "(not set)" else "—"
                users = mets[1] if len(mets) > 1 else "—"
                L.append(f"| {term} | {mets[0]} | {users} |")
            L.append("")
        if d.get("filters"):
            L.append("**Filter usage:**")
            L.append("")
            L.append("| Count | Event | Filter |")
            L.append("|------:|-------|--------|")
            for dims, mets in d["filters"]:
                L.append(f"| {mets[0]} | {dims[0]} | {dims[1]} |")
            L.append("")

    # ── Engagement ──
    if "outbound" in d:
        L.append("## 🎯 Engagement Detail")
        L.append("")
        if d["outbound"]:
            L.append("**Outbound clicks:**")
            L.append("")
            L.append("| Count | Users | Type |")
            L.append("|------:|------:|------|")
            for dims, mets in d["outbound"]:
                lt = dims[1] if dims[1] != "(not set)" else "general"
                L.append(f"| {mets[0]} | {mets[1]} | {lt} |")
            L.append("")
        if d.get("restaurant"):
            L.append("**Restaurant promotion:**")
            L.append("")
            for dims, mets in d["restaurant"]:
                L.append(f"- {dims[0]}: **{mets[0]}** events ({mets[1]} users)")
            L.append("")
        if d.get("calendar"):
            L.append("**Add to calendar:**")
            L.append("")
            for dims, mets in d["calendar"]:
                m = dims[1] if dims[1] != "(not set)" else "—"
                L.append(f"- {dims[0]}: **{mets[0]}** ({mets[1]} users, method: {m})")
            L.append("")
        if d.get("favorites"):
            L.append("**Favorites:**")
            L.append("")
            for dims, mets in d["favorites"]:
                L.append(f"- {dims[0]}: **{mets[0]}** ({mets[1]} users)")
            L.append("")

    # ── Custom Events (raw, collapsed) ──
    if "events" in d:
        L.append("<details>")
        L.append("<summary>📋 All Custom Events (click to expand)</summary>")
        L.append("")
        L.append("| Count | Users | Event |")
        L.append("|------:|------:|-------|")
        for dims, mets in d["events"]:
            if dims[0] not in AUTO_EVENTS:
                L.append(f"| {mets[0]} | {mets[1]} | {dims[0]} |")
        L.append("")
        L.append("</details>")
        L.append("")

    # ── Instrumentation signals (web-vitals, CTA sessions, rage clicks) ──
    # Added April 2026 — see components/partials/AnalyticsBootstrap.tsx for the
    # client-side emitters. These sections stay empty until the first deploy
    # ships the new events, after which each render will surface them.

    wv = d.get("web_vitals") or []
    if wv:
        L.append("## ⚡ Real-User Core Web Vitals")
        L.append("")
        L.append("| Metric | Rating | Users | Events |")
        L.append("|--------|--------|------:|-------:|")
        for dims, mets in wv:
            metric_name = dims[0] if dims and len(dims) > 0 else "—"
            rating = dims[1] if dims and len(dims) > 1 else "—"
            L.append(f"| {metric_name} | {rating} | {safe_int(mets[1])} | {safe_int(mets[0])} |")
        L.append("")
        L.append("> Values sourced from the `web-vitals` package at session start (CLS×1000, others ms).")
        L.append("")

    cta = d.get("cta_session") or []
    if cta:
        L.append("## 🎯 CTA Session Health")
        L.append("")
        # Column is "Users" because the metric is `totalUsers` — one row per
        # distinct user that fired a `cta_session` event for this cta_id,
        # not the number of sessions (which would require `sessions` metric
        # + a session-scoped dimension, unavailable on event-scoped queries).
        L.append("| CTA | Users | Events |")
        L.append("|-----|------:|-------:|")
        for dims, mets in cta:
            cta_id = dims[0] if dims and len(dims) > 0 else "—"
            L.append(f"| {cta_id} | {safe_int(mets[1])} | {safe_int(mets[0])} |")
        L.append("")
        L.append("> One `cta_session` event per tracked CTA per pagehide. Impression/click counts live in event parameters — promote to GA4 custom metrics to surface CTR.")
        L.append("")

    rage = d.get("rage_click") or []
    if rage:
        L.append("## 😠 Rage-Click Hotspots")
        L.append("")
        L.append("| Element | Users | Events |")
        L.append("|---------|------:|-------:|")
        for dims, mets in rage[:10]:
            element = (dims[0] if dims and len(dims) > 0 else "—")[:80]
            L.append(f"| `{element}` | {safe_int(mets[1])} | {safe_int(mets[0])} |")
        L.append("")
        L.append("> 3+ clicks within 1s on the same element. Dedupes one emission per element per session — each row is a distinct UX friction point.")
        L.append("")

    L.append("---")
    L.append(f"*Generated by `ga-dashboard.py` on {now}*")
    return "\n".join(L)


# ═══════════════════════════════════════════════════════════════
# MAIN
# ═══════════════════════════════════════════════════════════════

def main():
    args = set(sys.argv[1:])
    days = 7
    country = None
    if "--days" in args:
        idx = sys.argv.index("--days")
        if idx + 1 < len(sys.argv):
            days = int(sys.argv[idx + 1])
    if "--country" in args:
        idx = sys.argv.index("--country")
        if idx + 1 < len(sys.argv):
            country = sys.argv[idx + 1]

    json_path = None
    if "--json" in args:
        idx = sys.argv.index("--json")
        if idx + 1 < len(sys.argv):
            json_path = sys.argv[idx + 1]

    is_md = "--md" in args
    show_all = "--all" in args or is_md
    skip_args = {"--days", str(days), "--country", "--json"}
    if json_path:
        skip_args.add(json_path)
    if country:
        skip_args.add(country)
    no_flags = not (args - skip_args)

    # Determine which sections to collect
    sections = set()

    if show_all:
        sections = {"overview", "traffic", "pages", "devices",
                    "events", "publish", "search", "engagement", "behavior"}
    elif no_flags:
        # Quick overview: core sections + behavior (most important)
        sections = {"overview", "traffic", "pages", "behavior", "events"}
    else:
        if "--events" in args:
            sections.add("events")
        if "--publish" in args:
            sections.add("publish")
        if "--search" in args:
            sections.add("search")
        if "--engagement" in args:
            sections.add("engagement")

    # Always need events data for behavior computation
    if "behavior" in sections:
        sections.add("events")
        sections.add("search")  # needed for zero-result searches

    # Collect all data in one pass
    country_label = f" | Country: {country}" if country else ""
    if not is_md:
        print(f"\n  📊 Esdeveniments.cat — GA4 Dashboard")
        print(f"  Property: {PROPERTY_ID} | Generated: {datetime.now().strftime('%Y-%m-%d %H:%M')}")
        print(f"  Period: last {days} days{country_label}")

    d = collect_data(days, sections, country=country)

    if json_path:
        with open(json_path, "w", encoding="utf-8") as f:
            json.dump({"generated": datetime.now().isoformat(timespec="seconds"),
                       "days": days, **d}, f, indent=2, default=str)

    if is_md:
        print(render_markdown(d, days))
    else:
        render_text(d, days, sections)
        print(f"\n{'='*60}")
        print(f"  Done.{' Run with --all for complete dashboard.' if not show_all else ''}")
        print(f"{'='*60}\n")


if __name__ == "__main__":
    main()
