# Project Documentation

Index of `docs/`. Agent rules live in [AGENTS.md](../AGENTS.md) and the skills in
[.claude/skills](../.claude/skills/README.md). Hard-won gotchas live in
[LESSONS.md](../LESSONS.md). Design tokens live in [DESIGN.md](../DESIGN.md).

Finished plans, audits and specs are deleted once shipped; git history keeps
them (`git log --diff-filter=D --name-only -- docs/`).

## Auth & Profiles

- [`logto-auth-setup.md`](./logto-auth-setup.md) — Logto instance/env setup,
  the `LOGTO_*` var table, CI guard. See also the `auth-patterns` skill.

## Incidents

[`incidents/README.md`](./incidents/README.md) indexes postmortems. Read it
before touching CDN caching, ISR/PPR, analytics tags or the Coolify deploy
pipeline.

## Performance

- [`performance/baselines.md`](./performance/baselines.md) — lab and field
  numbers per change, the measuring method and Google tool limits.

## Design

- `DESIGN.md` (repo root) — current design tokens and components. Read first
  for any UI work.
- [`design-rationale.md`](./design-rationale.md) — competitive UI/UX
  benchmarking and card/layout decisions. Screenshots in
  `competitor-screenshots/`.

## Infra & Deploys

- [`ci-build-push-migration.md`](./ci-build-push-migration.md) — build in CI,
  deploy a prebuilt image to Coolify.
- [`self-hosted-resource-limits.md`](./self-hosted-resource-limits.md) —
  Coolify/Hetzner box resource limits.
- [`mcp-registry.md`](./mcp-registry.md): publish the remote MCP server to the
  official MCP Registry under the domain namespace (`server.domain.json`, DNS
  verification, update steps).

## Growth

- [`growth/paid-acquisition-research-2026-11.md`](./growth/paid-acquisition-research-2026-11.md)
  — real traffic baseline (bot and Zaraz cleanup), the town-page ranking
  drop, free-first growth plan, ad channel costs and a parked paid test.
- [`growth/festivity-hubs-research-2026-11.md`](./growth/festivity-hubs-research-2026-11.md)
  — festa major hubs: demand (Search Console, Keyword Planner), our data,
  competitors, URL fit, and the plan for Carnaval and Nadal pages.
- [`growth/ticketing-viability-2026-11.md`](./growth/ticketing-viability-2026-11.md)
  — per-ticket-fee ticketing for small venues: data, revenue math, outside
  facts, a parked backend build plan and the triggers to revisit it.
- [`growth/competitor-features-research-2026-11.md`](./growth/competitor-features-research-2026-11.md)
  — who really ranks (15 Google result pages), search volumes, our Search
  Console and GA4 numbers, what femturisme, surtdecasa and the editorial
  guides do, and which features to copy or skip, each with its evidence.
- [`growth/traffic-decline-analysis-2026-11.md`](./growth/traffic-decline-analysis-2026-11.md)
  — why search clicks fell: town pages and home lost ranking from December
  2025, causes ruled out (indexing, robots, titles, inventory, GA4/Zaraz),
  Google updates, AI Mode, the event `noindex` lead and crawl health.
- [`growth/personalization-plan-2026-11.md`](./growth/personalization-plan-2026-11.md)
  — "Per a tu" personalisation checked against GA4: 92% one-time visitors,
  why we measure first, the event-page test, on-device profile, and when to
  move to each next phase.

- [`growth/top-agenda-strategy-2026-11.md`](./growth/top-agenda-strategy-2026-11.md)
  — path to #1 agenda in Catalonia: ChatGPT brainstorm audit, live city supply
  and metadata gaps (`vine.cat`, Socrata, DIBA, GA4, Search Console `ca`/`es`/`en`
  CTRs), and six 80/20 bets ordered by ROI.

- [`growth/network-effect-monetization-competitors-2026-12.md`](./growth/network-effect-monetization-competitors-2026-12.md):
  red-teamed Dec 2026 baseline (76.2% non-seasonal 3.3x GSC breakout, 96.7%
  1-day visitors, town-name search bug, 0 affiliate clicks), 18-site competitor
  and global model audit (`festam.cat`, `femplans.cat`, `kefem.cat`, `vine.cat`,
  `kabi.world`, `CitySpark`, `Data Thistle`, `6AM City`, `Zvents`), full
  competitor feature bank, and tightened 3-pillar syndicated widget + self-serve
  API plan (tracked in `#925`).
- [`growth/homepage-redesign-plan-2026-12.md`](./growth/homepage-redesign-plan-2026-12.md):
  4-year GA4 + 16-month GSC baseline, 25-site Catalan and global design-system
  benchmark, section-by-section homepage redesign spec (light hero, curated
  `Popular ara`, dynamic territory hub, `getCategorizedEventsCached`, `/`
  ad-free), and verified before/after Lighthouse CI and DOM metrics (PR `#937`).

## Product

- [`strategy-pricing.md`](./strategy-pricing.md) — self-service sponsor
  banner system (`/patrocina`, Stripe checkout and webhook).
- [`restaurant-promotion-implementation.md`](./restaurant-promotion-implementation.md)
  — "Where to eat" section and restaurant promotion flow on event pages.
