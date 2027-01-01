import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { describe, it, expect } from "vitest";

describe("scripts/seo-audit.py action rules", () => {
  it("ignores <2% KPI noise, non-EVENT searchAppearance, and 3-segment lingering impressions as P1", () => {
    const scriptPath = join(process.cwd(), "scripts", "seo-audit.py");
    const output = execFileSync(
      "python3",
      [
        "-B",
        "-c",
        `
import importlib.util, json, sys

spec = importlib.util.spec_from_file_location("seo_audit", sys.argv[1])
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

prev = {
    "gsc": {"kpis": {"clicks": 3270, "impressions": 125452, "ctr": 0.0261, "position": 16.9}},
    "ga4": {"kpis": {"sessions": 5317, "organic_sessions": 3756, "ai_sessions": 592, "bounce_rate": 0.073, "avg_duration": 125.2}},
}
cur = {
    "meta": {"run_date": "2026-11-15", "period": {"start": "2026-08-14", "end": "2026-11-12"}},
    "gsc": {
        "kpis": {"clicks": 3326, "impressions": 125416, "ctr": 0.0265, "position": 16.7},
        "striking_distance": [],
        "cannibalization": [],
        "quick_wins": [],
        "trends": {"rising": [], "declining": []},
        "i18n_cannibalization": [],
        "three_segment_indexed": [{"page": "https://www.esdeveniments.cat/es/maresme/avui/musica", "impressions": 11, "clicks": 1, "position": 6.5}],
        "dead_pages": [],
        "search_appearance": [{"type": "FORUMS", "clicks": 0, "impressions": 12, "ctr": 0.0}],
        "ai_overview_suspects": [],
        "expired_events_indexed": [],
    },
    "ga4": {
        "kpis": {"sessions": 5206, "organic_sessions": 3614, "ai_sessions": 575, "bounce_rate": 0.074, "avg_duration": 125.0},
        "traffic_sources": [],
        "custom_events": {"share": {"count": 60, "users": 40}, "add_to_calendar": {"count": 60, "users": 40}, "ai_referrer": {"count": 57, "users": 50}},
        "high_bounce_pages": [],
        "behavior": {},
    },
    "cwv": {},
}

actions_flat = mod.generate_actions(cur, prev)
md = mod.generate_markdown(cur, prev)

severe = json.loads(json.dumps(cur))
severe["ga4"]["kpis"]["organic_sessions"] = 2800
severe["gsc"]["kpis"]["clicks"] = 3000
actions_drop = mod.generate_actions(severe, prev)

print(json.dumps({
    "flat_p1": [a["title"] for a in actions_flat if a["priority"] == "P1"],
    "flat_info": [a["title"] for a in actions_flat if a["priority"] == "INFO"],
    "has_false_rich_warning": "No Event rich results" in md,
    "drop_priorities": {a["title"]: a["priority"] for a in actions_drop if a["title"].startswith("Declining:")},
}))
`,
        scriptPath,
      ],
      { encoding: "utf8" },
    );

    const parsed = JSON.parse(output) as {
      flat_p1: string[];
      flat_info: string[];
      has_false_rich_warning: boolean;
      drop_priorities: Record<string, string>;
    };

    expect(parsed.flat_p1).toEqual([]);
    expect(parsed.flat_info).toEqual([
      "3-segment URLs in 90d GSC window: 1 pages (11 impressions)",
    ]);
    expect(parsed.has_false_rich_warning).toBe(false);
    expect(parsed.drop_priorities).toEqual({
      "Declining: GA4 Organic Sessions (-25.5%)": "P1",
      "Declining: GA4 Sessions (-2.1%)": "P2",
      "Declining: GA4 AI Sessions (-2.9%)": "P2",
      "Declining: GSC Clicks (-8.3%)": "P2",
    });
  });

  it("merges locale variants in cannibalization and checks expiry against the recent window", () => {
    const scriptPath = join(process.cwd(), "scripts", "seo-audit.py");
    const output = execFileSync(
      "python3",
      [
        "-B",
        "-c",
        `
import importlib.util, json, sys
from datetime import date

spec = importlib.util.spec_from_file_location("seo_audit", sys.argv[1])
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

site = "https://www.esdeveniments.cat"
def row(keys, impressions=10):
    return {"keys": keys, "position": 5.0, "clicks": 1, "impressions": impressions}

cannibal = mod.find_cannibalization([
    row(["arcadia vilafranca 2026", site + "/e/arcadia-26-de-desembre-del-2026-abc"]),
    row(["arcadia vilafranca 2026", site + "/es/e/arcadia-26-de-desembre-del-2026-abc"]),
    row(["agenda maresme", site + "/maresme/cap-de-setmana"]),
    row(["agenda maresme", site + "/maresme/avui"]),
    row(["agenda maresme", site + "/es/maresme"]),
])

expired = mod.find_expired_events([
    row([site + "/e/concert-oques-grasses-5-de-octubre-del-2026-2cf6"]),
    row([site + "/e/halloween-31-de-octubre-del-2025-9fl7"]),
    row([site + "/es/e/fira-1-de-setembre-del-2026-ff85"]),
    row([site + "/maresme/1-de-gener-del-2020"]),
], date(2026, 11, 30))

print(json.dumps({
    "queries": [c["query"] for c in cannibal],
    "expired": [e["event_date"] for e in expired],
}))
`,
        scriptPath,
      ],
      { encoding: "utf8" },
    );

    const parsed = JSON.parse(output) as { queries: string[]; expired: string[] };

    expect(parsed.queries).toEqual(["agenda maresme"]);
    // Cutoff is 2026-10-01: Oct 5 is still within 60 days of the window start.
    expect(parsed.expired.sort()).toEqual(["2025-10-31", "2026-09-01"]);
  });

  it("compares only queries present in both periods", () => {
    const scriptPath = join(process.cwd(), "scripts", "seo-audit.py");
    const output = execFileSync(
      "python3",
      [
        "-B",
        "-c",
        `
import importlib.util, json, sys

spec = importlib.util.spec_from_file_location("seo_audit", sys.argv[1])
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

def row(query, impressions):
    return {"keys": [query], "position": 5.0, "clicks": 1, "impressions": impressions}

trends = mod.find_query_trends(
    [row("agenda maresme", 150), row("agenda masnou", 40), row("only recent", 900)],
    [row("agenda maresme", 100), row("agenda masnou", 70), row("only previous", 900)],
)
print(json.dumps({k: [[t["query"], t["impressions_delta"]] for t in v] for k, v in trends.items()}))
`,
        scriptPath,
      ],
      { encoding: "utf8" },
    );

    expect(JSON.parse(output)).toEqual({
      rising: [
        ["agenda maresme", 50],
        ["agenda masnou", -30],
      ],
      declining: [
        ["agenda masnou", -30],
        ["agenda maresme", 50],
      ],
    });
  });

  it("raises a P2 content gap only for terms that enough users searched", () => {
    const scriptPath = join(process.cwd(), "scripts", "seo-audit.py");
    const output = execFileSync(
      "python3",
      [
        "-B",
        "-c",
        `
import importlib.util, json, sys

spec = importlib.util.spec_from_file_location("seo_audit", sys.argv[1])
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

def gap_actions(searches):
    data = {
        "gsc": {"quick_wins": [], "cannibalization": [], "search_appearance": []},
        "ga4": {
            "kpis": {},
            "custom_events": {},
            "high_bounce_pages": [],
            "behavior": {"zero_result_searches": searches},
        },
        "cwv": {},
    }
    return [[a["priority"], a["description"]] for a in mod.generate_actions(data) if "0 results" in a["title"]]

thin = [{"term": t, "users": 2, "count": 9} for t in ["blaned", "micro obert", "bahaus"]]
print(json.dumps({
    "thin": gap_actions(thin),
    "demand": gap_actions([{"term": "talleres", "users": 3, "count": 3}] + thin),
}))
`,
        scriptPath,
      ],
      { encoding: "utf8" },
    );

    const parsed = JSON.parse(output) as { thin: string[][]; demand: string[][] };

    expect(parsed.thin).toEqual([]);
    expect(parsed.demand).toEqual([
      ["P2", expect.stringContaining("Content gaps for: talleres.")],
    ]);
  });
});
