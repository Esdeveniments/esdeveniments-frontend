import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { describe, it, expect } from "vitest";

const scriptPath = join(process.cwd(), "scripts", "serp-benchmark.py");
const competitorPath = join(process.cwd(), "scripts", "competitor-benchmark.py");

// Loads the script as `serp` and gives each scenario a local Serper endpoint:
// `serve()` returns (base URL, routes to fill, request log). Nothing leaves the machine.
const PRELUDE = String.raw`
import importlib.util, json, sys, threading, time
from datetime import date
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

spec = importlib.util.spec_from_file_location("serp_benchmark", sys.argv[1])
serp = importlib.util.module_from_spec(spec)
spec.loader.exec_module(serp)
spec2 = importlib.util.spec_from_file_location("competitor_benchmark", sys.argv[2])
competitor = importlib.util.module_from_spec(spec2)
spec2.loader.exec_module(competitor)
TODAY = date(2026, 12, 14)
KEY = "test-key-123"

def serve():
    routes, log = {}, []
    class Handler(BaseHTTPRequestHandler):
        def _handle(self, body=""):
            log.append({"path": self.path, "key": self.headers.get("X-API-KEY"), "body": body})
            route = routes.get(self.path.split("?")[0], (404, {}, b""))
            status, headers, payload = route() if callable(route) else route
            self.send_response(status)
            for key, value in headers.items():
                self.send_header(key, value)
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
        def do_GET(self):
            self._handle()
        def do_POST(self):
            length = int(self.headers.get("Content-Length", 0))
            self._handle(self.rfile.read(length).decode())
        def log_message(self, *args):
            pass
    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return "http://127.0.0.1:%d" % server.server_port, routes, log

def serp_json(organic, **extra):
    data = {"organic": organic, "credits": 1}
    data.update(extra)
    return (200, {"Content-Type": "application/json"}, json.dumps(data).encode())

def item(link, position=None, title="A page"):
    row = {"link": link, "title": title}
    if position is not None:
        row["position"] = position
    return row
`;

function runPython<T>(code: string): T {
  const output = execFileSync("python3", ["-B", "-c", PRELUDE + code, scriptPath, competitorPath], {
    encoding: "utf8",
    timeout: 60_000,
    env: { ...process.env, NO_PROXY: "*", no_proxy: "*" },
  });
  return JSON.parse(output) as T;
}

describe("scripts/serp-benchmark.py", () => {
  it("defines 20 unique evergreen queries across the four buckets", () => {
    const out = runPython<{ queries: [string, string, string, string][] }>(String.raw`
print(json.dumps({"queries": [(q.query, q.hl, q.bucket, q.location) for q in serp.QUERIES]}))`);

    expect(out.queries).toHaveLength(20);
    expect(new Set(out.queries.map(([query]) => query)).size).toBe(20);
    for (const [, hl, bucket, location] of out.queries) {
      expect(hl).toMatch(/^(ca|es|en)$/);
      expect(bucket).toMatch(/^(head_ca|head_es_en|places|verticals)$/);
      expect(location).toContain("Spain");
    }
    const byBucket = (bucket: string) => out.queries.filter(([, , b]) => b === bucket);
    expect(byBucket("head_ca")).toHaveLength(5);
    expect(byBucket("head_es_en")).toHaveLength(4);
    expect(byBucket("places")).toHaveLength(6);
    expect(byBucket("verticals")).toHaveLength(5);
  });

  it("tracks exactly the 17 domains of scripts/competitor-benchmark.py", () => {
    const out = runPython<{ tracked: [string, string][]; sites: string[] }>(String.raw`
print(json.dumps({
  "tracked": sorted(serp.TRACKED_DOMAINS.items()),
  "sites": sorted(site.id for site in competitor.SITES),
}))`);

    expect(out.tracked).toHaveLength(17);
    expect(out.tracked.map(([, id]) => id).sort()).toEqual(out.sites);
    for (const [domain] of out.tracked) {
      expect(domain).toBe(domain.toLowerCase());
      expect(domain.startsWith("www.")).toBe(false);
    }
  });

  it("normalizes result URLs to plain domains, keeping subdomains", () => {
    const out = runPython<string[]>(String.raw`
print(json.dumps([
  serp.normalize_domain("https://www.Vine.cat/esdeveniment/foo"),
  serp.normalize_domain("https://agenda.cultura.gencat.cat/ca/activitat.html/x"),
  serp.normalize_domain("not a url"),
  serp.normalize_domain("https://esdeveniments.cat/e/x"),
]))`);

    expect(out).toEqual(["vine.cat", "agenda.cultura.gencat.cat", "", "esdeveniments.cat"]);
  });

  it("posts each query with the key header, es geo, its own hl and location, num 10", () => {
    const out = runPython<{ log: { key: string; body: string }[] }>(String.raw`
base, routes, log = serve()
endpoint = base + "/search"
routes["/search"] = serp_json([item("https://vine.cat/e/1", 1)])
report = serp.run(list(serp.QUERIES)[:2], TODAY, serper_key=KEY, serper_endpoint=endpoint, delay=0)
print(json.dumps({"log": log, "ok": report["meta"]["queries_ok"]}))`);

    expect(out.log).toHaveLength(2);
    for (const entry of out.log) {
      expect(entry.key).toBe("test-key-123");
      const body = JSON.parse(entry.body);
      expect(body.gl).toBe("es");
      expect(body.num).toBe(10);
      expect(["ca", "es", "en"]).toContain(body.hl);
      expect(body.location).toContain("Spain");
      expect(body.q).toBeTruthy();
    }
    expect(JSON.parse(out.log[0].body).q).not.toBe(JSON.parse(out.log[1].body).q);
  });

  it("deduplicates a domain per query at its best position and scores visibility exactly", () => {
    const out = runPython<{
      domains: Record<string, { appearances: number; top3: number; best: number | null; avg: number | null; visibility: number }>;
    }>(String.raw`
base, routes, log = serve()
endpoint = base + "/search"
routes["/search"] = serp_json([
    item("https://vine.cat/a", 2),
    item("https://www.vine.cat/b", 5),      # same domain twice: counts once, at #2
    item("https://esdeveniments.cat/e/x", 7),
    item("https://other.cat/z"),            # no explicit position: falls back to rank
])
queries = [serp.Query("q%d" % n, "ca", "head_ca", "Catalonia, Spain") for n in range(4)]
report = serp.run(queries, TODAY, serper_key=KEY, serper_endpoint=endpoint, delay=0)
print(json.dumps({"domains": {d["domain"]: {
    "appearances": d["appearances"], "top3": d["top3"], "best": d["best_position"],
    "avg": d["avg_position"], "visibility": d["visibility"],
} for d in report["domains"]}}))`);

    // Each query: vine #2 (9 pts), esdeveniments #7 (4 pts), other #4 (7 pts).
    expect(out.domains["vine.cat"]).toEqual({
      appearances: 4, top3: 4, best: 2, avg: 2, visibility: 90,
    });
    expect(out.domains["esdeveniments.cat"]).toEqual({
      appearances: 4, top3: 0, best: 7, avg: 7, visibility: 40,
    });
    expect(out.domains["other.cat"]).toEqual({
      appearances: 4, top3: 0, best: 4, avg: 4, visibility: 70,
    });
  });

  it("always lists esdeveniments.cat, even with zero appearances", () => {
    const out = runPython<{ ours: { appearances: number; visibility: number; best: number | null } | undefined }>(String.raw`
base, routes, log = serve()
endpoint = base + "/search"
routes["/search"] = serp_json([item("https://vine.cat/a", 1)])
report = serp.run([serp.Query("q", "ca", "head_ca", "Catalonia, Spain")], TODAY, serper_key=KEY, serper_endpoint=endpoint, delay=0)
ours = next((d for d in report["domains"] if d["ours"]), None)
print(json.dumps({"ours": ours and {
    "appearances": ours["appearances"], "visibility": ours["visibility"], "best": ours["best_position"]}}))`);

    expect(out.ours).toEqual({ appearances: 0, visibility: 0, best: null });
  });

  it("retries once on a 5xx, never on a refusal, and saves the answers it already had", () => {
    const out = runPython<{
      requests: number;
      statuses: string[];
      domains: string[];
      answer: boolean;
      serializedHasKey: boolean;
    }>(String.raw`
base, routes, log = serve()
endpoint = base + "/search"
calls = {"n": 0}
def flaky():
    calls["n"] += 1
    if calls["n"] == 1:
        return (500, {}, b"server hiccup")
    if calls["n"] == 2:
        return serp_json([item("https://vine.cat/a", 1)], answerBox={"type": "ai_overview"})
    return (401, {}, b"invalid api key test-key-123")
routes["/search"] = flaky
report = serp.run(list(serp.QUERIES)[:4], TODAY, serper_key=KEY, serper_endpoint=endpoint, delay=0)
print(json.dumps({
    "requests": calls["n"],
    "statuses": [q["status"] for q in report["queries"]],
    "credits": report["meta"]["credits_used"],
    "answer": report["queries"][0]["answer_box"],
    "serializedHasKey": KEY in json.dumps(report),
}))`);

    // 500 retried once (request 2 answers), then a 401 stops the run without retrying.
    expect(out.requests).toBe(3);
    expect(out.statuses).toEqual(["ok", "blocked", "skipped", "skipped"]);
    expect(out.answer).toBe(true);
    expect(out.serializedHasKey).toBe(false);
  });

  it("treats a malformed JSON answer as an error, not a crash", () => {
    const out = runPython<{ statuses: string[] }>(String.raw`
base, routes, log = serve()
endpoint = base + "/search"
routes["/search"] = (200, {"Content-Type": "application/json"}, b"<html>oops</html>")
report = serp.run([serp.Query("q", "ca", "head_ca", "Catalonia, Spain")], TODAY, serper_key=KEY, serper_endpoint=endpoint, delay=0)
print(json.dumps({"statuses": [q["status"] for q in report["queries"]]}))`);

    expect(out.statuses).toEqual(["error"]);
  });

  it("uses SerpApi first: GET engine=google, organic_results and AI Overview citations", () => {
    const out = runPython<{
      paths: string[];
      statuses: string[];
      provider: string;
      domains: string[];
      overview: string[];
      serializedHasKey: boolean;
    }>(String.raw`
base, routes, log = serve()
routes["/search.json"] = (200, {"Content-Type": "application/json"}, json.dumps({
    "organic_results": [
        {"position": 1, "link": "https://esdeveniments.cat/e/x", "title": "Agenda"},
        {"position": 2, "link": "https://vine.cat/a", "title": "Vine"},
    ],
    "ai_overview": {"references": [
        {"link": "https://esdeveniments.cat/"},
        {"link": "https://www.timeout.cat/barcelona/ca/"},
        {"link": "https://timeout.cat/other"},  # cited twice: still one domain
    ]},
}).encode())
report = serp.run(
    [serp.Query("q", "ca", "head_ca", "Barcelona, Catalonia, Spain")],
    TODAY, serpapi_key=KEY, serpapi_endpoint=base + "/search.json", delay=0)
print(json.dumps({
    "paths": [entry["path"] for entry in log],
    "statuses": [q["status"] for q in report["queries"]],
    "provider": report["meta"]["provider"],
    "domains": [d["domain"] for d in report["domains"] if d["appearances"]],
    "overview": report["queries"][0]["ai_overview_domains"],
    "answer": report["queries"][0]["answer_box"],
    "serializedHasKey": KEY in json.dumps(report),
}))`);

    expect(out.statuses).toEqual(["ok"]);
    expect(out.provider).toBe("serpapi");
    // One GET to /search.json carrying the SerpApi params, key in the URL only.
    expect(out.paths).toHaveLength(1);
    const params = new URLSearchParams(out.paths[0].split("?")[1]);
    expect(params.get("engine")).toBe("google");
    expect(params.get("gl")).toBe("es");
    expect(params.get("num")).toBe("10");
    expect(out.domains).toContain("esdeveniments.cat");
    expect(out.overview).toEqual(["esdeveniments.cat", "timeout.cat"]);
    expect(out.serializedHasKey).toBe(false);
  });

  it("falls back from a refused SerpApi to Serper and marks the mixed run", () => {
    const out = runPython<{
      serperCalls: number;
      serpapiCalls: number;
      statuses: string[];
      provider: string;
      serializedHasKey: boolean;
    }>(String.raw`
base, routes, log = serve()
calls = {"serpapi": 0, "serper": 0}
def refused():
    calls["serpapi"] += 1
    return (429, {}, b"rate limit")
def answered():
    calls["serper"] += 1
    return serp_json([item("https://femplans.cat/e/1", 3)])
routes["/search.json"] = refused
routes["/search"] = answered
report = serp.run(
    list(serp.QUERIES)[:3], TODAY,
    serpapi_key=KEY, serper_key=KEY,
    serpapi_endpoint=base + "/search.json", serper_endpoint=base + "/search",
    delay=0)
print(json.dumps({
    "serperCalls": calls["serper"], "serpapiCalls": calls["serpapi"],
    "statuses": [q["status"] for q in report["queries"]],
    "provider": report["meta"]["provider"],
    "serializedHasKey": KEY in json.dumps(report),
}))`);

    // SerpApi's 429 hands the query and the rest of the run to Serper.
    expect(out.serpapiCalls).toBe(1);
    expect(out.serperCalls).toBe(3);
    expect(out.statuses).toEqual(["ok", "ok", "ok"]);
    expect(out.provider).toBe("serpapi+serper");
    expect(out.serializedHasKey).toBe(false);
  });

  it("treats a SerpApi outage like a refusal and finishes the run on Serper", () => {
    const out = runPython<{
      serpapiCalls: number;
      serperCalls: number;
      statuses: string[];
      provider: string;
    }>(String.raw`
base, routes, log = serve()
calls = {"serpapi": 0, "serper": 0}
def down():
    calls["serpapi"] += 1
    return (500, {}, b"server error")
def answered():
    calls["serper"] += 1
    return serp_json([item("https://vine.cat/a", 1)])
routes["/search.json"] = down
routes["/search"] = answered
report = serp.run(
    list(serp.QUERIES)[:3], TODAY,
    serpapi_key=KEY, serper_key=KEY,
    serpapi_endpoint=base + "/search.json", serper_endpoint=base + "/search",
    delay=0)
print(json.dumps({
    "serpapiCalls": calls["serpapi"], "serperCalls": calls["serper"],
    "statuses": [q["status"] for q in report["queries"]],
    "provider": report["meta"]["provider"],
}))`);

    // 500 + its one retry = 2 SerpApi requests, then Serper runs all 3 queries.
    expect(out.serpapiCalls).toBe(2);
    expect(out.serperCalls).toBe(3);
    expect(out.statuses).toEqual(["ok", "ok", "ok"]);
    expect(out.provider).toBe("serpapi+serper");
  });

  it("counts a successful empty SERP as ok, keeping it in the visibility denominator", () => {
    const out = runPython<{
      statuses: string[];
      ours: { appearances: number; visibility: number };
    }>(String.raw`
base, routes, log = serve()
calls = {"n": 0}
def mixed():
    calls["n"] += 1
    if calls["n"] == 1:
        return (200, {"Content-Type": "application/json"}, json.dumps({
            "search_metadata": {"status": "Success"},
            "error": "Google hasn't returned any results for this query.",
        }).encode())
    return (200, {"Content-Type": "application/json"}, json.dumps({
        "organic_results": [{"position": 1, "link": "https://esdeveniments.cat/e/x", "title": "A"}],
    }).encode())
routes["/search.json"] = mixed
report = serp.run(
    [serp.Query("q%d" % n, "ca", "head_ca", "Barcelona, Catalonia, Spain") for n in range(2)],
    TODAY, serpapi_key=KEY, serpapi_endpoint=base + "/search.json", delay=0)
ours = next(d for d in report["domains"] if d["ours"])
print(json.dumps({
    "statuses": [q["status"] for q in report["queries"]],
    "ours": {"appearances": ours["appearances"], "visibility": ours["visibility"]},
}))`);

    // One empty-but-valid SERP + one #1: 10 points over 2 queries = 50.0, not 100.
    expect(out.statuses).toEqual(["ok", "ok"]);
    expect(out.ours).toEqual({ appearances: 1, visibility: 50 });
  });

  it("marks a deferred AI Overview without pretending its citations were empty", () => {
    const out = runPython<{
      answer: boolean;
      domains: string[] | null;
    }>(String.raw`
base, routes, log = serve()
routes["/search.json"] = (200, {"Content-Type": "application/json"}, json.dumps({
    "organic_results": [{"position": 1, "link": "https://vine.cat/a", "title": "V"}],
    "ai_overview": {"page_token": "abc", "serpapi_link": "https://serpapi.com/x"},
}).encode())
report = serp.run(
    [serp.Query("q", "ca", "head_ca", "Barcelona, Catalonia, Spain")],
    TODAY, serpapi_key=KEY, serpapi_endpoint=base + "/search.json", delay=0)
q = report["queries"][0]
print(json.dumps({"answer": q["answer_box"], "domains": q["ai_overview_domains"]}))`);

    expect(out.answer).toBe(true);
    expect(out.domains).toBeNull();
  });
});
