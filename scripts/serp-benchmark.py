#!/usr/bin/env python3
"""
Weekly Google SERP share-of-voice: how visible esdeveniments.cat is next to the
other Catalan event sites on the evergreen searches that matter, measured with
SerpApi (primary) or Serper (fallback), one search per query.

For each evergreen query it asks Google for the organic top 10 in Spain
(`gl: es`) with the query's own interface language and location: SerpApi is
the provider of choice (`SERPAPI_KEY`, 250 free searches a month) and Serper
the fallback (`SERPER_API_KEY`, used on its own or for what is left of a run
when SerpApi refuses).
It then summarizes per domain how many queries it appeared on, how many in
the top 3, its best and average position, and a 0-100 visibility score
(position 1 counts 10 points down to position 10 counting 1, divided by the
best any domain could reach). The JSON feeds the admin dashboard's SEO views.

Politeness: strictly 10 organic results per query so each costs exactly one
search, at least half a second between requests, one retry on a 5xx or a
network error, and no retry on a 401, 402, 403 or 429 refusal: the run saves
the answers it already has and leaves the rest marked skipped. API keys are
sent in request headers or query params only; they are never printed, logged
or written to the output, and no error message ever carries a request URL.

Usage:
  SERPAPI_KEY=... SERPER_API_KEY=... python3 scripts/serp-benchmark.py --output serp-benchmark.json
  SERPER_API_KEY=... python3 scripts/serp-benchmark.py --limit 3   # smoke test
"""

import argparse
import http.client
import json
import os
import sys
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from datetime import datetime, timezone
from urllib.parse import urlencode, urlparse

SERPAPI_URL = "https://serpapi.com/search.json"  # primary: 250 free searches/month
SERPER_URL = "https://google.serper.dev/search"  # fallback: 2,500 backup credits
REQUEST_TIMEOUT = 20
MIN_DELAY = 0.5  # seconds between requests
NUM_RESULTS = 10  # strictly 10: every query costs exactly 1 search credit
STOP_STATUSES = (401, 402, 403, 429)  # auth, quota and rate-limit refusals: never retried

OUR_DOMAIN = "esdeveniments.cat"


@dataclass(frozen=True)
class Query:
    query: str
    hl: str  # Google's interface language: ca, es or en
    bucket: str  # head_ca, head_es_en, places or verticals
    location: str


# Evergreen searches with real volume behind them (GA4/Search Console), grouped
# so the dashboard can read Catalan head terms, Spanish/English head terms,
# local agendas and verticals separately.
QUERIES = (
    Query("que fer aquest cap de setmana", "ca", "head_ca", "Barcelona, Catalonia, Spain"),
    Query("que fer avui a barcelona", "ca", "head_ca", "Barcelona, Catalonia, Spain"),
    Query("que fer avui", "ca", "head_ca", "Barcelona, Catalonia, Spain"),
    Query("agenda catalunya", "ca", "head_ca", "Barcelona, Catalonia, Spain"),
    Query("agenda cap de setmana", "ca", "head_ca", "Barcelona, Catalonia, Spain"),
    Query("que hacer hoy en barcelona", "es", "head_es_en", "Barcelona, Catalonia, Spain"),
    Query("que hacer este fin de semana barcelona", "es", "head_es_en", "Barcelona, Catalonia, Spain"),
    Query("agenda cultural barcelona", "es", "head_es_en", "Barcelona, Catalonia, Spain"),
    Query("barcelona events", "en", "head_es_en", "Barcelona, Catalonia, Spain"),
    Query("agenda girona", "ca", "places", "Girona, Catalonia, Spain"),
    Query("agenda osona", "ca", "places", "Barcelona, Catalonia, Spain"),
    Query("agenda granollers", "ca", "places", "Barcelona, Catalonia, Spain"),
    Query("agenda mataro", "ca", "places", "Barcelona, Catalonia, Spain"),
    Query("agenda maresme", "ca", "places", "Barcelona, Catalonia, Spain"),
    Query("agenda valles oriental", "ca", "places", "Barcelona, Catalonia, Spain"),
    Query("festa major", "ca", "verticals", "Barcelona, Catalonia, Spain"),
    Query("fires catalunya", "ca", "verticals", "Barcelona, Catalonia, Spain"),
    Query("festes majors catalunya", "ca", "verticals", "Barcelona, Catalonia, Spain"),
    Query("programa festa major", "ca", "verticals", "Barcelona, Catalonia, Spain"),
    Query("que fer amb nens aquest cap de setmana", "ca", "verticals", "Barcelona, Catalonia, Spain"),
)

# The 17 sites the daily competitor benchmark tracks, by registrable domain.
TRACKED_DOMAINS = {
    "esdeveniments.cat": "esdeveniments",
    "vine.cat": "vine",
    "femturisme.cat": "femturisme",
    "surtdecasa.cat": "surtdecasa",
    "timeout.cat": "timeout",
    "festacatalunya.cat": "festacatalunya",
    "agenda.cultura.gencat.cat": "gencat",
    "festam.cat": "festam",
    "femplans.cat": "femplans",
    "kefem.cat": "kefem",
    "onanemavui.cat": "onanemavui",
    "programesfestamajor.cat": "programesfestamajor",
    "escapadaambnens.com": "escapadaambnens",
    "sortirambnens.com": "sortirambnens",
    "totnens.cat": "totnens",
    "culturaviva.cat": "culturaviva",
    "kabi.world": "kabi",
}


def normalize_domain(url):
    """The lowercase host without a leading www.; "" when the URL has none."""
    try:
        host = urlparse(url).hostname or ""
    except ValueError:
        return ""
    host = host.lower()
    return host[4:] if host.startswith("www.") else host


def _query_result(query):
    """The row a query contributes to the output, before any answer fills it."""
    return {
        "query": query.query,
        "hl": query.hl,
        "bucket": query.bucket,
        "location": query.location,
        "status": "skipped",
        "results": [],
        "answer_box": False,
        "ai_overview_domains": [],
        "credits": 0,
        "error": None,
    }


def _request(endpoint, body, api_key, timeout):
    """(status, raw body) for one request; raises on a network-level failure.
    `body=None` is the SerpApi GET: the endpoint already carries the params."""
    request = urllib.request.Request(
        endpoint,
        data=json.dumps(body).encode("utf-8") if body is not None else None,
        headers=(
            {"X-API-KEY": api_key, "Content-Type": "application/json"}
            if body is not None
            else {}
        ),
        method="POST" if body is not None else "GET",
    )
    try:
        handle = urllib.request.urlopen(request, timeout=timeout)
    except urllib.error.HTTPError as error:
        # A status line is still an answer; keep its body small.
        return error.status, error.read(65_536)
    with handle:
        return handle.status, handle.read(1_048_576)


def _fetch_query(query, request_args, result, timeout, api_key=None):
    """The shared fetch/parse loop behind `fetch_serper` and `fetch_serpapi`:
    `request_args` is (endpoint, body, header_key) and `result` is what
    `read_answer` fills on a 200; `api_key` only serves to scrub it back out."""
    for attempt in range(2):
        try:
            status, raw = _request(*request_args, timeout)
        except (OSError, http.client.HTTPException) as error:
            if attempt:
                result.update(status="error", error=type(error).__name__)
                return result
            continue
        if status in STOP_STATUSES:
            result.update(status="blocked", error=f"answered {status}")
            return result
        if status >= 500:
            if attempt:
                result.update(status="error", error=f"answered {status}")
                return result
            continue
        if status != 200:
            result.update(status="error", error=f"answered {status}")
            return result
        try:
            data = json.loads(raw)
        except (ValueError, RecursionError):
            result.update(status="error", error="answer was not JSON")
            return result
        if not isinstance(data, dict):
            result.update(status="error", error="unexpected JSON shape")
            return result
        read_answer(data, result, api_key)
        return result
    return result


def _organic(data, key):
    """The provider's organic items as uniform rows: position 1-10, normalized
    domain, the competitor site id when tracked, and the raw link + title."""
    organic = []
    for rank, item in enumerate(data.get(key) or [], start=1):
        if len(organic) >= NUM_RESULTS:
            break
        pos = item.get("position")
        if not isinstance(pos, int) or not 1 <= pos <= NUM_RESULTS:
            pos = rank
        if not 1 <= pos <= NUM_RESULTS:
            continue
        link = item.get("link") or ""
        domain = normalize_domain(link)
        organic.append({
            "position": pos,
            "domain": domain,
            "site_id": TRACKED_DOMAINS.get(domain),
            "url": link,
            "title": item.get("title") or "",
        })
    return organic


def fetch_serper(query, api_key, endpoint=SERPER_URL, timeout=REQUEST_TIMEOUT):
    """Serper: POST /search, key in the X-API-KEY header only, `organic` items."""
    body = {
        "q": query.query,
        "gl": "es",
        "hl": query.hl,
        "location": query.location,
        "num": NUM_RESULTS,
    }
    result = _query_result(query)
    return _fetch_query(query, (endpoint, body, api_key), result, timeout, api_key=api_key)


def fetch_serpapi(query, api_key, endpoint=SERPAPI_URL, timeout=REQUEST_TIMEOUT):
    """SerpApi: GET /search.json, key as a query param (never echoed anywhere),
    `organic_results` items plus the domains an AI Overview cites."""
    params = urlencode({
        "engine": "google",
        "q": query.query,
        "gl": "es",
        "hl": query.hl,
        "location": query.location,
        "num": NUM_RESULTS,
        "api_key": api_key,
    })
    result = _query_result(query)
    return _fetch_query(query, (f"{endpoint}?{params}", None, None), result, timeout, api_key=api_key)


def read_answer(data, result, api_key=None):
    """Fills `result` from a provider's 200 JSON: serper (`organic`,
    answerBox/aiOverview, credits) and serpapi (`organic_results`,
    answer_box/ai_overview) share the shape; serpapi may also answer an error."""
    if data.get("error"):  # serpapi can answer 200 with {"error": "..."}
        metadata = data.get("search_metadata")
        # A real query that simply had nothing to say is a valid empty SERP,
        # not a failure: it still counts in the visibility denominator.
        if (
            isinstance(metadata, dict)
            and metadata.get("status") == "Success"
            and ("no results" in str(data["error"]).lower()
                 or "hasn't returned any results" in str(data["error"]).lower())
        ):
            result.update(
                status="ok",
                results=[],
                answer_box=False,
                ai_overview_domains=[],
                credits=1,
                error=None,
            )
            return
        message = str(data["error"])
        if api_key:
            message = message.replace(api_key, "[redacted]")
        refused = any(word in message.lower() for word in ("key", "limit", "quota", "payment"))
        result.update(
            status="blocked" if refused else "error",
            error=message if len(message) <= 200 else message[:200],
        )
        return
    overview = data.get("aiOverview") or data.get("ai_overview")
    cited = []
    deferred = False
    if isinstance(overview, dict):
        # Citations can be deferred behind a page_token link we never follow.
        deferred = not overview.get("references") and bool(
            overview.get("page_token") or overview.get("serpapi_link")
        )
        for reference in overview.get("references") or []:
            domain = normalize_domain(reference.get("link", "") if isinstance(reference, dict) else "")
            if domain and domain not in cited:
                cited.append(domain)
    credits = data.get("credits")
    result.update(
        status="ok",
        results=_organic(data, "organic" if "organic" in data else "organic_results"),
        answer_box=bool(data.get("answerBox") or data.get("answer_box") or overview),
        # None marks a deferred AI Overview: present, but its citations unfetched.
        ai_overview_domains=None if deferred else cited,
        credits=int(credits) if isinstance(credits, (int, float)) else 1,
        error=None,
    )


def summarize_domains(queries):
    """Per domain: appearances, top-3 count, best and average position, and a
    0-100 visibility share. esdeveniments.cat is listed even when absent."""
    ok_queries = [query for query in queries if query["status"] == "ok"]
    ok_count = len(ok_queries)
    seen = {}  # domain -> one best position per query
    for query in ok_queries:
        best = {}
        for item in query["results"]:
            domain = item["domain"]
            if domain and (domain not in best or item["position"] < best[domain]):
                best[domain] = item["position"]
        for domain, position in best.items():
            seen.setdefault(domain, []).append(position)
    domains = []
    for domain in sorted(set(seen) | {OUR_DOMAIN}):
        positions = seen.get(domain, [])
        visibility = (
            round(sum(11 - pos for pos in positions) / (ok_count * NUM_RESULTS) * 100, 1)
            if ok_count
            else 0.0
        )
        domains.append({
            "domain": domain,
            "site_id": TRACKED_DOMAINS.get(domain),
            "ours": domain == OUR_DOMAIN,
            "appearances": len(positions),
            "top3": sum(1 for pos in positions if pos <= 3),
            "best_position": min(positions) if positions else None,
            "avg_position": round(sum(positions) / len(positions), 1) if positions else None,
            "visibility": visibility,
        })
    domains.sort(
        key=lambda row: (
            -row["visibility"],
            -row["appearances"],
            row["avg_position"] if row["avg_position"] is not None else 99,
            row["domain"],
        )
    )
    return domains


def run(
    queries,
    today,
    serpapi_key=None,
    serper_key=None,
    delay=MIN_DELAY,
    serpapi_endpoint=SERPAPI_URL,
    serper_endpoint=SERPER_URL,
):
    """One query per Query, SerpApi first with Serper taking over on a refusal;
    the run stops on the last refusal and always saves what it already had."""
    providers = set()  # "serpapi" and/or "serper", in the order the keys were tried
    use_serpapi = bool(serpapi_key)
    results = []
    credits_used = 0
    stopped = False
    for index, query in enumerate(queries):
        if stopped:
            results.append(_query_result(query))
            continue
        if index:
            time.sleep(delay)
        if use_serpapi:
            providers.add("serpapi")
            result = fetch_serpapi(query, serpapi_key, endpoint=serpapi_endpoint)
            if result["status"] in ("blocked", "error") and serper_key:
                use_serpapi = False  # refused or failing: Serper finishes this query and the run
                providers.add("serper")
                result = fetch_serper(query, serper_key, endpoint=serper_endpoint)
        else:
            providers.add("serper")
            result = fetch_serper(query, serper_key, endpoint=serper_endpoint)
        results.append(result)
        credits_used += result["credits"] if result["status"] == "ok" else 0
        if result["status"] == "blocked":
            stopped = True
    return {
        "meta": {
            "run_date": today.isoformat(),
            "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "provider": "+".join(sorted(providers)),
            "queries_total": len(results),
            "queries_ok": sum(1 for result in results if result["status"] == "ok"),
            "credits_used": credits_used,
        },
        "queries": results,
        "domains": summarize_domains(results),
    }


def summary_line(domain):
    best = f"best #{domain['best_position']}" if domain["best_position"] else "absent"
    avg = f", avg {domain['avg_position']}" if domain["avg_position"] else ""
    mark = " *" if domain["ours"] else ""
    return (
        f"{domain['domain']:<32} {domain['visibility']:>5.1f} vis, "
        f"{domain['appearances']:>2} queries ({domain['top3']} top-3), {best}{avg}{mark}"
    )


def main():
    parser = argparse.ArgumentParser(description="Weekly Google SERP share-of-voice benchmark")
    parser.add_argument("--output", default="serp-benchmark.json")
    parser.add_argument("--limit", type=int, help="run only the first N queries (smoke tests)")
    args = parser.parse_args()

    # Empty secrets count as unset; SerpApi is primary, Serper the fallback.
    serpapi_key = os.environ.get("SERPAPI_KEY") or None
    serper_key = os.environ.get("SERPER_API_KEY") or None
    if not serpapi_key and not serper_key:
        sys.exit("Neither SERPAPI_KEY nor SERPER_API_KEY is set")
    queries = list(QUERIES)[: args.limit] if args.limit else list(QUERIES)

    report = run(
        queries,
        datetime.now(timezone.utc).date(),
        serpapi_key=serpapi_key,
        serper_key=serper_key,
    )
    with open(args.output, "w") as handle:
        json.dump(report, handle, indent=2, ensure_ascii=False)
    meta = report["meta"]
    print(f"{meta['queries_ok']}/{meta['queries_total']} queries ok, {meta['credits_used']} credits")
    for domain in report["domains"]:
        if domain["appearances"] or domain["ours"]:
            print(summary_line(domain))
    if not meta["queries_ok"]:
        sys.exit("No query could be run")


if __name__ == "__main__":
    main()
