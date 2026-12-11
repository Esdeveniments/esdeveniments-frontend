# Festa Major & Festivities Phase 2: Architecture, Full-Year Taxonomy & Backfill Plan (2026-12-10)

Supersedes the Phase 2 data-supply notes in `plans/2026-12-04-festa-major-page.md` and extends `plans/2026-12-07-festivity-directory-hubs.md` to all 12 months of Catalonia festivities. Hardened after staff-engineer red-team review against both codebases, `ArchitectureTest`, `LESSONS.md`, and repo skills (`poteto-mode`, `ponytail`, `codebase-design`, `java-springboot`, `api-layer-patterns`, `url-canonicalization`, `i18n-best-practices`, `data-validation-patterns`, `design-system-conventions`, `catalan-natural`, `seo-audit`).

## 1. Core Design Goals

1. **Zero hacks, normalized relational architecture.** Proper PostgreSQL tables, foreign keys, and `CHECK` constraints. No loose geography strings on `festa`, no hardcoded festival lists in Java, no duplicate fingerprint columns, no per-year manual setup.
2. **Evergreen URLs that build authority from January 1.** One permanent URL per town (`/festa-major/<town>`) and per holiday (`/sant-joan`, `/fires-medievals`, ...). Never put the year in URLs.
3. **Minimal, clean UI with fewer filters.** Zero `searchParams` (one CDN cache entry per hub). Only show filters that actually narrow the visible list. Never show an empty off-season hub.
4. **Strict trust boundary between official feeds and small businesses.** Council feeds populate Festa Major programmes automatically; user/business posts stay on the general town agenda unless verified or approved by an admin.

## 2. How Year-Over-Year Editions & SEO Authority Work

- **The URL already exists on January 1.** `/festa-major/cardedeu` never changes and stays indexed via 2-year hysteresis (any season in `[currentYear - 2, currentYear + 1]` with `>= 5` acts).
- **Title and H1 roll over on January 1.** `lib/seo/festa-major.ts` uses `currentYear` immediately, so on 2027-01-01 the page targets `"Festa Major de Cardedeu 2027"` while displaying 2026's full programme with `"Aquest és el programa del 2026"` (never a thin/empty page).
- **No fake guessed dates on January 1.** Dates shift by a few days every year (e.g., Aug 12-16 vs Aug 11-15), so we never pre-create guessed editions.
- **Immediate creation when real dates arrive.** The `±14 days` window compares the **event's scheduled `start_date`** against the festival's typical window, not today's calendar date. If Cardedeu council publishes an August 11, 2027 act on March 5, 2027, the backend creates the `2027` edition on March 5 with the real dates. The hub switches to 2027 once 2027 starts within 4 months (`pickFestaHubSeason`).

## 3. Competitor Audit & Demand Evidence (19 Sites, Checked 2026-12-10)

Audited 10 primary Catalan portals (`festacatalunya.cat`, `vine.cat`, `femturisme.cat`, `surtdecasa.cat`, `timeout.cat`, `agenda.cultura.gencat.cat`, `festes.org`, `descobrir.cat`, `totnens.cat`, `catalunya.com`) plus 9 SERP specialists (`festam.cat`, `programesfestamajor.cat`, `firescatalanes.cat`, `festamajor.biz`, `festesmajorsdecatalunya.cat`, `escapadesenparella.cat`, `culturaviva.cat`, `catalunyainfo.com`, `festesmajors.cat`).

### Key Market Gaps

- `vine.cat` has strong Christmas hubs (`/nadal/*`) but returns 404 for every other holiday (`/carnaval/`, `/sant-joan/`, `/festes-majors/`, `/setmana-santa/`, `/castanyada/`).
- `surtdecasa.cat/agenda/sant-joan` shows `"No hi ha cap resultat"` off-season.
- `festam.cat` mixes food fairs and toy fairs into Festes Majors and uses year-scoped URLs (`/festes/<town>/2026/...`) that split SEO authority yearly.
- `programesfestamajor.cat` uses year-scoped URLs, pushes the first act 4.6 screens down on mobile, and covers ~64 towns.
- `festesmajors.net` and `festesmajorsdecatalunya.cat` rank #1-#2 for Fires Medievals with outdated (2021) or approximate dates; `escapadesenparella.cat/fires-medievals` has strong month-grouped UX and schema but thin inventory.
- `agenda.cultura.gencat.cat` and `catalunya.com` lack indexable seasonal hubs; `festes.org` is an encyclopedia without live times; `timeout.cat` and `descobrir.cat` are Barcelona-heavy editorial lists with no filters.

### Demand & Supply Summary

- **GSC:** `sc-domain:esdeveniments.cat`, `2025-08-10` to `2026-12-09` (16 months, top 25,000 queries, noise excluded).
- **GA4:** Property `406884331`, `country = Spain`, `2025-12-10` to `2026-12-09` (12 months).
- **Prod API:** `www.esdeveniments.cat/api/events`, checked `2026-12-10` (53,976 events in 2026).

| Slug | Window | GSC 16m (impr / clicks / pos) | GA4 Spain 12m (hub / `/e/`) | Prod 2026 Supply (filtered) | Status |
|---|---|---|---|---|---|
| `nadal` | Nov 1 - Jan 10 | 2,398 / 19 / 15.9 | `/e/`: 219 (all Nadal) | 1,317 raw | Existing |
| `fires-de-nadal` | Nov 1 - Jan 10 | 1,668 / 14 / 15.0 | Hub: 65 (92% eng) | 88 towns | Existing |
| `pessebres-vivents` | Nov 1 - Jan 10 | 724 / 2 / 20.2 | Hub: 38 (89% eng) | 50 towns | Existing |
| `cavalcades-de-reis` | Nov 1 - Jan 10 (`yearOffset=1`) | 1,526 / 17 / 11.1 | Hub: 2 · `/e/`: 155 | 85 (2026) | Existing |
| `carnaval` | Easter -60d to -33d | 4,012 / 46 / 9.1 | Hub: 43 · `/e/`: 192 | ~260 / 47+ towns | Existing |
| `setmana-santa` | Easter -14d to +2d | 106 / 1 / 25.8 | `/e/`: 63 | 141 / 60 towns / 17 comarques | **New** |
| `sant-jordi` | Apr 15 - Apr 28 | 151 / 0 / 52.5 | `/e/`: 15 | 228 / 77 towns / 17 comarques | **New** |
| `sant-joan` | Jun 18 - Jun 26 | 367 / 4 / 37.7 | `/e/`: 205 (Jun: 194) | 193 / 92 towns / 17 comarques | **New** |
| `castanyada` | Oct 18 - Nov 4 | 776 / 16 / 10.9 (2.06% CTR) | `/e/`: 53 | 180 / 75 towns / 13 comarques | **New** |
| `fires-medievals` | Rolling 12 months | 3,704 / 23 / 11.9 | `/e/`: 11 (top-250 cap) | 17 / 11 towns / 7 comarques (3x YoY) | **New** |

Skipped as routes: `tres-tombs` (71 GSC impr) and `diada` (institutional floral offerings). Verified zero slug collisions across all 947 Catalan towns in Postgres.

## 4. Normalized Database Architecture (`V40__festa_architecture_and_classification.sql`)

Builds cleanly on `V38` (`event.row_version`, `event.manually_edited`, `event_date_change`) and `V39` (`festa`, `festa_edition`, `event_festivity`, `event.cancelled`, `event.festa_edition_id`, `event.festa_claim_approved`).

### 4.1 `public.festivity` (Catalog Reference Table)

Replaces loose unconstrained strings in `event_festivity`:

- `slug VARCHAR(100) PRIMARY KEY`
- `window_type VARCHAR(20) NOT NULL CHECK (window_type IN ('FIXED_DATES', 'EASTER_RELATIVE', 'ROLLING_YEAR'))`
- `start_month SMALLINT`, `start_day SMALLINT`, `end_month SMALLINT`, `end_day SMALLINT`
- `easter_offset_start SMALLINT`, `easter_offset_end SMALLINT`
- `year_offset SMALLINT NOT NULL DEFAULT 0`
- `enabled BOOLEAN NOT NULL DEFAULT TRUE`
- `created_at TIMESTAMP`, `updated_at TIMESTAMP`
- Foreign key: `event_festivity.festivity_slug REFERENCES public.festivity(slug) ON DELETE CASCADE`.

Seed the 10 active Catalonia festivities directly in `V40`.

### 4.2 `public.festa` (Pure Identity + 1:1 Recurrence Anchor)

- Constrain `kind` via `CHECK (kind IN ('FESTA_MAJOR', 'BARRI_FESTA', 'FIRA', 'FESTIVAL'))`, mapped to Java enum `FestaKind`:
  - `FESTA_MAJOR`: municipal Festa Major (summer, winter, or canonical patron-saint festival like La Mercè, Les Santes, Santa Tecla, Sant Narcís, Festes del Tura, La Patum, Blancs i Blaus, Festes de Maig, Sant Bartomeu, Sant Pere, Misericòrdia, Santa Eulàlia).
  - `BARRI_FESTA`: neighborhood festival inside a major city (Gràcia, Sants, Poblenou, Sant Andreu, La Sagrera, Horta, Sarrià, Poble-sec, Barceloneta, Tarragona/Girona/Reus barris).
  - `FIRA`: multi-day municipal fair (e.g. Mercat Medieval de Vic).
  - `FESTIVAL`: recurring multi-day festival (e.g. Temps de Flors, FiraTàrrega, Aquelarre, Festa del Renaixement).
- 1:1 recurrence anchor columns (strict 3NF, nullable for inferred festes):
  - `typical_month SMALLINT CHECK (typical_month BETWEEN 1 AND 12)`
  - `typical_day SMALLINT CHECK (typical_day BETWEEN 1 AND 31)`
  - `typical_duration_days SMALLINT CHECK (typical_duration_days BETWEEN 1 AND 31)`
- **No `neighborhood_slug` column on `festa`.** Neighborhood festes use their own `festa.slug`, `legacy_key`, `city_id`, and `kind = 'BARRI_FESTA'`.

### 4.3 `public.festa_alias` (Normalized 1:N Alias Table)

- `id BIGSERIAL PRIMARY KEY`
- `festa_id BIGINT NOT NULL REFERENCES public.festa(id) ON DELETE CASCADE`
- `alias VARCHAR(255) NOT NULL`
- `normalized_alias VARCHAR(255) NOT NULL`
- `UNIQUE (festa_id, normalized_alias)` + index on `normalized_alias`.
- **City-scoped matching invariant:** All alias lookups filter by `festa.city_id = event.city_id` first, preventing cross-city collisions on shared patron saints (`Sant Pere`, `Sant Antoni`, `Santa Eulàlia`, `Sant Roc`).

### 4.4 `public.event` (Lifecycle & Human-Edit Protection)

- `edited_fields JSONB NOT NULL DEFAULT '[]'::jsonb`: canonical field names edited by a human (`title`, `startDate`, `startTime`, `endDate`, `endTime`, `description`, `location`, `imageUrl`, `url`, `city`, `festaEdition`, `festivities`).
  - Kept strictly in sync with `manually_edited` via one domain method `Event.recordHumanEdits(Set<String>)` so `V38` `PeriodicDateRecheck` keeps working unchanged.
  - Putting `"festaEdition"` or `"festivities"` in `edited_fields` ensures backfill and ongoing classification **never overwrite admin curation**.
- `missing_source_runs SMALLINT NOT NULL DEFAULT 0`
- `cancellation_flagged_at TIMESTAMP NULL`
- Partial indexes on flagged cancellations and unapproved festa claims.
- **No `festa_classification_fingerprint` column (Ponytail cut):** The importer already knows whether an event is new or changed; classifying only new/changed events (and explicitly on backfill) eliminates a redundant column.

## 5. Module Boundaries & Importer Safety (ArchUnit + `LESSONS.md`)

1. **Strict module boundaries (`ArchitectureTest`):** `importer` never imports `event` or `festa` repositories; `festa` never imports `event` repositories. All cross-module reads and writes go through owning module services (`EventLookupService`, `EventFestaWriteService`, `FestaClassificationService`, `FestivityTaggingService`).
2. **Accurate `missing_source_runs` tracking (fixing the `feedHash` / skipped-item trap):**
   - `ExtractionResult` returns `Set<String> seenHashes` and `boolean listingComplete` from the **raw feed/listing items before deduplication and quarantine**.
   - On `UNCHANGED` (`feedHash` / `htmlListHash` matched with `maxItems == null`), all active upcoming events for that source are reset to `missing_source_runs = 0` in one batch update.
   - On a complete, uncapped, non-empty run (`listingComplete && maxItems == null && !seenHashes.isEmpty()`), events in `seenHashes` reset to `0`, and upcoming non-cancelled events of that source NOT in `seenHashes` increment `missing_source_runs` (flagging `cancellation_flagged_at` at `>= 3`).
   - Partial runs (`maxItems != null`), interrupted listings, or failed/empty runs never increment `missing_source_runs`.
3. **Cost-safe update path respecting `LESSONS.md`:**
   - **RSS feeds (zero AI cost):** When a feed changes (`feedHash` differs), parse all items and compare against existing `Event` rows loaded in one batch by `(source_id, hash)`. Skip untouched events (0 DB writes). For changed events, update only fields absent from `edited_fields`. If dates shift `> 7 days`, route to `event_date_change` (reusing `V38`); if title contains `cancel·lat`/`suspès`/`ajornat`, set `cancellation_flagged_at`.
   - **HTML Scrape and JSON API (`EventCandidateBatchProcessor`, AI-extracted per detail page):** Continue skipping existing hashes during daily imports so unchanged pages never burn AI tokens; existing `PeriodicDateRecheck` / `AdminDateChangeService` (`V38`) owns rechecking scraped/JSON-API URLs on a bounded budget.
   - **Dedup before enrichment:** `EnrichmentPipelineService` runs strictly on **new** events after filtering out existing hashes, never on unchanged or updated events.
   - **Optimistic locking & visits (`LESSONS.md`):** Keep `visits` non-updatable and clear/reload fresh entities on update writes so `@Version rowVersion` conflicts never corrupt concurrent edits.
   - **Shared reconciliation seam:** `ExtractionResult` carries `seenHashes` and `listingComplete` for all 3 strategies (`RSS`, `SCRAPE`, `JSON_API`), so `SourceImporter` runs one shared missing-run reconciler instead of duplicating logic per strategy.

## 6. Automated Classification, Trust Boundaries & Season Rules

### 6.1 Trust Boundary: Council Feeds vs Small Businesses

| Event origin | Festa Major membership | Appears on `/festa-major/<town>`? |
|---|---|---|
| `MANUAL` without Festa picked in `/publica` | Never auto-classified into a Festa Major edition, even during the festa dates. | No (general `/<town>` agenda only). |
| `MANUAL` with Festa picked by unverified user/business | Saved with `festa_claim_approved = false` (new edition gets `PENDING_REVIEW`). | Hidden until admin approves; immediately live on `/<town>`. |
| `MANUAL` with Festa picked by verified council/org or admin | Saved with `festa_claim_approved = true`; recomputes edition dates if unlocked. | Immediately visible. |
| Imported (`RSS`, `SCRAPE`, `JSON_API`) | Automated classifier runs on new or changed events (skipping events with `"festaEdition"` in `edited_fields`). | Visible when matched (big-city untitled candidates wait in review). |

### 6.2 Deterministic-First Classification & Season Edge Cases

1. **Cross-town guard:** Reject events whose title explicitly names another Catalan municipality (fixing Girona/Reus regional feed leaks).
2. **City-scoped explicit match:** Match `"festa major"` or a `festa_alias` belonging to `event.city_id`. Never auto-publish a `PENDING_REVIEW` edition during automated classification or backfill.
3. **Year-crossing winter seasons (Dec 28 - Jan 6):** Resolve `season` using the festa's `typical_month` anchor (e.g., Dec 20-31 acts for a January festa join `year + 1`; Jan 1-10 acts for a December festa join `year - 1`) and cluster nearby acts within a 14-day gap so a winter festa crossing New Year never splits across two seasons.
4. **Council window matching & negative exclusions:**
   - Small-town official council feeds: untitled acts within `[edition.start - 1d, edition.end + 1d]` join unless excluded (`duration > 10 days` without festa keyword, or routine civic terms: `piscina municipal`, `horari`, `mercat setmanal`, `ple municipal`, `donació de sang`, `deixalleria`, `casal d'estiu`, `inscripcions`).
   - Big cities: untitled acts in `[edition.start - 2d, edition.end + 2d]` are saved with `festa_claim_approved = false` for review rather than auto-published.
   - Recompute `start_date`/`end_date` from approved non-cancelled acts (ignoring `> 21`-day outliers unless `dates_locked = true`), and compute `coverage_mode` (`SINGLE_EVENT` / `PROGRAMME` / `INCOMPLETE_AGENDA`).
   - Hide `PUBLISHED` editions that drop to 0 approved non-cancelled acts from `listFestes` while keeping `ANNOUNCED` editions visible.
5. **Seasonal `event_festivity` tagging (all 10 festivities):**
   - Backend is the **sole owner of membership** for all 10 `public.festivity` rows, skipping any event with `"festivities"` in `edited_fields`.
   - For `ROLLING_YEAR` (`fires-medievals`), each event stores its real `season_year = start_date.getYear()`, and `FestivityQueryService.getFestivityCollection` returns the union of `(slug, year)` plus upcoming `(slug, year + 1)` events (`start_date >= today && start_date <= today + 365d`) in `current`, and `(slug, year - 1)` in `previous`. Existing API DTOs stay unchanged.
6. **Backfill CLI runner (Ponytail cut: CLI, not long-running HTTP endpoint):**
   - Spring Boot `ApplicationRunner` gated by `--app.festa.backfill=dry-run|apply` (off by default). Idempotently seeds canonical Catalonia festes + aliases, scans all events across all 947 cities, and prints a full coverage table (towns, festes, editions, acts linked, events per festivity slug, unlinked candidates, anomalies).
7. **Lean `AdminFestaController` (`/api/admin/festes`):**
   - Pending festa claims: list, approve, reject.
   - Flagged cancellations: list, confirm (`cancelled = true`), restore (`cancelled = false`).
   - Manage `festa_alias` and `event_festivity` tags (recording `"festaEdition"` / `"festivities"` in `edited_fields` on manual admin edits).

## 7. Frontend Adjustments & DRY Architecture

1. **Next.js Route Group `app/[locale]/(festivities)/` (DRY):** Move all 10 festivity folders (`nadal`, `fires-de-nadal`, `pessebres-vivents`, `cavalcades-de-reis`, `carnaval`, `setmana-santa`, `sant-jordi`, `sant-joan`, `castanyada`, `fires-medievals`) under `app/[locale]/(festivities)/` (zero URL change). Replaces 20 duplicated `layout.tsx` + `loading.tsx` files with 1 shared `layout.tsx` and 1 shared `loading.tsx`. Each holiday stays a clean 8-line `page.tsx`.
2. **Shared Festa Major range & kind constants (DRY):** Extract `FESTA_MAJOR_KIND`, `BARRI_FESTA_KIND`, and `festaEditionRange(year)` once and reuse across `lib/api/festes-majors.ts`, `lib/api/events-proxy.ts`, and `app/api/festes/route.ts`.
3. **Kind filtering & clean `BARRI_FESTA` split:**
   - Backend `GET /api/festes` accepts comma-separated `kind` values (e.g. `FESTA_MAJOR,BARRI_FESTA`).
   - Pass `kind: "FESTA_MAJOR"` in `fetchFestaMajorCalendar()`, `fetchFestaMajorPage()` (region branch), `isTownFestaHubIndexableForProxy()`, and `app/api/festes/route.ts`.
   - On town hubs (`/festa-major/<city>`), fetch `kind: "FESTA_MAJOR,BARRI_FESTA"` in one cached call and partition cleanly in `lib/api/festes-majors.ts`: only `FESTA_MAJOR` feeds `pickFestaHubSeason`, `town` programme, `main`, and `indexable`; `BARRI_FESTA` populates a separate secondary "Festes de barri" list below the programme without inflating counts or replacing La Mercè.
4. **5 new seasonal hubs + subtract legacy client regexes (DRY single source of truth):**
   - Add `setmana-santa`, `sant-jordi`, `sant-joan`, `castanyada`, `fires-medievals` to `types/festivity.ts`, `config/festivities.ts`, route folders, `scripts/seo-audit.py` (`NON_PLACE_SEGMENTS`), and all 3 `messages/{ca,es,en}.json` files (including every ICU `{type, select, ...}` branch, checked with `catalan-natural`).
   - Delete dead client-side title-filtering code (`selectSeasonEvents` and unused title regexes) so backend `event_festivity` is the single source of truth.
5. **Rolling-year month grouping for `/fires-medievals` reusing `syncMonthSections` (DRY):**
   - Group upcoming cards under clean month headers (`data-directory-month`) when items span `> 2` months, and call existing `syncMonthSections(scope)` in `DirectoryFilterBar` whenever `[data-directory-month]` wrappers exist so empty month headers hide automatically when filtering.
   - Keep `fires-medievals` out of the peak-December homepage/listing chip bar (`showInNavBar` / seasonal gating) while permanently linked from `/festes-majors` and festivity cross-links.
6. **Smart `DirectoryFilterBar` (`Quan` pill):**
   - Gate `showWhenFilter={weekendCount > 0 && weekendCount < upcoming.length}` in `FestivityPageView.tsx` so weekday 1-day holidays (`sant-joan`, `sant-jordi`, `cavalcades-de-reis`) never display a dead 0-result button.
7. **Boundary-safe named-festa redirects in `utils/proxy-event.ts`:**
   - Replace substring `.includes("festa-major")` with strict hyphen word-boundary regex matching `festa-major` plus unambiguous canonical slugs (`festes-de-la-merce`, `les-santes`, `santa-tecla`, `festes-de-sant-narcis`, `festes-del-tura`, `la-patum`, `blancs-i-blaus`, `festes-de-maig`), avoiding bare `merce` or `sant-pere` false positives.
8. **`/publica` review clarity:**
   - Add a 1-line note in `PublishFestaSection` (in `ca`, `es`, `en`) stating that unverified Festa Major posts go live in the town agenda right away and join the official Festa Major programme after review.

### Backend DRY Rules
- **One classification engine for both import and backfill:** Backfill CLI invokes the exact same `FestaClassificationService` and `FestivityTaggingService` used on daily imports (with a dry-run mode that computes the report without writing).
- **One `FestaEditionDateService.recomputeFromApprovedActs`:** Every write path (publish, edit, import update, backfill, admin approve/cancel/restore) calls one shared recompute method instead of scattering date-widening logic.
- **One `CatalanTextNormalizer` & one data-driven `FestivityWindowResolver`:** One Easter formula (`easterSunday(year)`) and one window resolver driven purely from `public.festivity` rows, with zero per-holiday switch statements.

### Final Pre-Implementation Surface Check (All Verified 2026-12-10)
- **Cancelled-event leaks fixed in `EventRepository.java`:** Add `AND e.cancelled = false` to `findEventsByCategoryId`, `findUpcomingEventsByCategoriesAndCity`, `findUpcomingEventsByCategoriesAndRegion` (related events), and `findDateRecheckCandidates`.
- **Optional frontend revalidation client:** Add a config-gated, rate-limited (max 5 req/min, chunks of up to 10 events, no-op when unconfigured in local/test) client calling frontend `POST /api/revalidate` on RSS updates, admin cancellations/restores, and approved festa claims.
- **Test & CI sync:** Update `test/i18n-client-namespaces.test.ts` (`ROUTE_SCOPES.directory.layouts` to `app/[locale]/(festivities)/layout.tsx`), `test/middleware-redirects-non-place.test.ts` (unwrap `(...)` route groups), and `scripts/seo-audit.py` (`NON_PLACE_SEGMENTS`).
- **Safe CLI boot:** Gate backfill `ApplicationRunner` behind `@ConditionalOnProperty(name = "app.festa.backfill.mode")` so `BackendApplicationTests` and normal server boots never trigger it.
- **Verified zero changes needed:** `SecurityConfig.java` already guards `/api/admin/**`, `lib/cdn/cache-tags.ts` / `utils/proxy-place.ts` / `utils/middleware-redirects.ts` already derive from `FESTIVITY_SLUGS`, `lib/validation/festa.ts` already accepts `kind: z.string()`, `public/sw-template.js` has no hardcoded festivity paths, `V40` is conflict-free, and frontend's 1 commit behind `origin/develop` (`a90d2202`, MCP) is unrelated.

## 8. Execution & Verification Plan

### Throughput Checkpoint
- **Blocking first steps:** Backend migration `V40`, entities/enums, and service seams must compile and pass `ArchitectureTest` before backfill, importer hooks, and frontend integration.
- **Independent workstreams:** Once backend API contracts (`kind` comma-list, rolling-year `GET /api/festivities`, admin endpoints) are locked, backend backfill/importer work and frontend routes/UI adjustments run cleanly in separate worktrees with zero shared mutable files.
- **Shared mutable state:** None across the two git worktrees; inside backend, serialize migration + repository changes before service tests.
- **Smallest safe decomposition:** (1) Backend schema + entities + seed + classifier + backfill CLI, (2) Backend importer update/cancel hook + `AdminFestaController`, (3) Frontend hubs + kind split + `DirectoryFilterBar`/proxy polish, (4) Local backfill run + end-to-end verification (`verify-que-fer`).

### Verification
- **Backend:** `./mvnw test` (including `ArchitectureTest`, unit tests for year-crossing seasons, cross-town guard, city-scoped aliases, `missing_source_runs` on `UNCHANGED`/partial/complete runs, `edited_fields` protection, rolling-year queries, and idempotent re-runs).
- **Frontend:** `yarn lint`, `yarn typecheck`, `yarn test`, `yarn i18n:check`, `yarn build --debug-prerender`.
- **Local full-stack proof:** Run backfill dry-run + apply on `postgres_dev`, print full coverage table, start backend (`localhost:8080`) + frontend (`localhost:3000`), and run `verify-que-fer` across all hubs at 390 px and 1280 px (zero console/page errors, zero mobile overflow, valid sitemaps, accurate counts).

## 9. Post-Prod-Audit Architecture Revision (2026-12-11, Approved Exact Spec)

Restoring the 128,666-event production dump into `esdeveniments_prod_local` exposed a core flaw in Section 6.2: inferring official Festa Major dates and untitled acts from general council RSS feeds (`culturacardedeu.com`) is fragile. Cardedeu's RSS only published 1 summary item with `end_date = NULL` (Aug 12 instead of the official Aug 12-16 programme on `cardedeu.cat` / `festamajorcardedeu.cat`), and 35 of 160 towns with 2026 editions had the same 1-day problem. Adding word blocklists (`ioga`, `constel·lacions`, `eix festival`) to patch an untitled council-window vacuum is hacky.

### Approved 3-Layer Long-Term Architecture

1. **Layer 1 (Implement now): Official Yearly Local-Holiday Anchor (all 947 municipalities, free, automatic).**
   - Source: Generalitat de Catalunya DOGC open dataset **Calendari de festes locals a Catalunya** (`https://analisi.transparenciacatalunya.cat/resource/b4eh-r8up.json`, updated annually).
   - Gives every municipality its 2 official yearly bank holidays (e.g. Cardedeu `2026-08-14`, Barcelona `2026-09-24`, Parets `2026-01-26` + `2026-07-27`, Polinyà `2026-01-20` + `2026-07-13`).
2. **Layer 2 (Phase 3, out of scope for now): Seasonal Official Festa Major Page + PDF Programme Fetcher.**
   - Store `official_source_url` on `festa`; 60 days before each town's Layer 1 holiday anchor, fetch the official council Festa Major page / PDF via the existing AI pipeline, lock exact `start_date`/`end_date` (`dates_locked = true`) + `official_url` on `festa_edition`, and ingest full acts.
3. **Layer 3 (Implement now): Strict, Non-Hacky General Event Classifier.**
   - Delete the untitled council-window vacuum and whack-a-mole `CIVIC_NOISE` word denylist. General imported events link ONLY on explicit Festa Major title or city-scoped alias match, guided by Layer 1 anchors, and never overwrite `dates_locked = true` dates.

---

### Exact Implementation Spec for Layer 1 + Layer 3 (Zero Assumptions)

#### A. New Migration `V41__city_local_holiday.sql` (do NOT edit `V40`)

`V40` is already applied to local `esdeveniments_dev` and `esdeveniments_prod_local`; editing `V40` triggers a Flyway checksum error. Create a new file `src/main/resources/db/migration/V41__city_local_holiday.sql`:

```sql
CREATE TABLE public.city_local_holiday (
    id BIGSERIAL PRIMARY KEY,
    city_id BIGINT NOT NULL REFERENCES public.city(id) ON DELETE CASCADE,
    season SMALLINT NOT NULL CHECK (season BETWEEN 2000 AND 2100),
    holiday_date DATE NOT NULL,
    ine_code VARCHAR(10),
    source_label VARCHAR(255),
    synced_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_city_local_holiday_city_date UNIQUE (city_id, holiday_date)
);

CREATE INDEX idx_city_local_holiday_city_season
    ON public.city_local_holiday(city_id, season);
```

#### B. Module Placement & ArchUnit Rules (`ArchitectureTest.java`)

All new classes live under `com.esdeveniments.backend.festa.*`:
- Entity: `festa/entity/CityLocalHoliday.java` (must NOT depend on services/controllers; `@ManyToOne(fetch = LAZY)` to `City`).
- Repository: `festa/repository/CityLocalHolidayRepository.java` (ONLY accessed from `festa..` or `admin..`).
  - Methods: `findByCityIdAndSeasonIn(Long cityId, Collection<Integer> seasons)`, `findBySeasonIn(Collection<Integer> seasons)` (with `JOIN FETCH h.city`), `existsByCityIdAndHolidayDate(Long cityId, LocalDate holidayDate)`.
- Service: `festa/service/LocalHolidaySyncService.java` (constructor injection; accesses `City` strictly via `CityService.getAllCityEntities()`, NEVER `CityRepository`).

#### C. Exact Generalitat `b4eh-r8up` Sync Logic (`LocalHolidaySyncService`)

- **Configurable endpoint:** `@Value("${app.festa.local-holidays.url:https://analisi.transparenciacatalunya.cat/resource/b4eh-r8up.json}")` (pass `?any_calendari={year}&pedania=000&$limit=5000`).
- **HTTP client:** Spring `RestClient` with explicit `SimpleClientHttpRequestFactory` timeouts (connect `5s`, read `15s`). Inject a `RestClient` or fetcher seam so unit tests never hit the network.
- **Verified JSON shape** (live-checked 2026-12-11; `public.city` has NO `ine_code` column, only `id, name, slug`):
  ```json
  {
    "any_calendari": "2026",
    "data": "2026-10-02T00:00:00.000",
    "ajuntament_o_nucli_municipal": "Abella de la Conca",
    "codi_municipi_ine": "25001",
    "pedania": "000",
    "festiu": "Festiu local"
  }
  ```
- **Exact city matching algorithm (verified 870/870 = 100% match on 2026 `pedania=000` rows):**
  1. Require `"000".equals(row.pedania())`, non-blank `data` (parse `LocalDate.parse(data.substring(0, 10))`), parsed date year == requested `year`, and ignore test labels starting with `"prueba"` (case-insensitive).
  2. Un-invert Catalan trailing articles BEFORE normalizing:
     - Regex `^(.+),\\s*(l'|el|la|els|les|sa|es|s')$` (case-insensitive): if article ends with `'`, produce `article + base` (`"Albiol, l'"` -> `"l'Albiol"`); otherwise `article + " " + base` (`"Alamús, els"` -> `"els Alamús"`).
  3. Normalize with `CatalanTextNormalizer.normalize(...)` and look up against `cityService.getAllCityEntities()` indexed by `CatalanTextNormalizer.normalize(city.getName())`.
  4. Apply the exact 5 verified DOGC-to-IDESCAT renamed municipality overrides (mapped to `city.slug`):
     - `"brunyola"` -> `"brunyola-i-sant-marti-sapresa"`
     - `"calonge"` -> `"calonge-i-sant-antoni"`
     - `"castell platja d aro"` -> `"castell-d-aro-platja-d-aro-i-s-agaro"`
     - `"cornella de terri"` -> `"cornella-del-terri"`
     - `"masarac"` -> `"masarac-i-vilarnadal"`
  5. Deduplicate in-memory by `(cityId, holidayDate)` (`b4eh-r8up` has duplicate rows in 2022-2025) and skip rows already present in `city_local_holiday` for that season (load existing keys for the year in 1 query, batch-save only new rows, zero N+1 queries!).
  6. Return `SyncReport(int yearsSynced, int rowsFetched, int inserted, int skippedExisting, Set<String> unmatchedNames)`.
- **Triggers:**
  - CLI support via `FestaBackfillRunner` (or when `app.festa.local-holidays.sync-on-backfill=true`, default `false` in tests; or CLI flag `--app.festa.local-holidays.sync-years=2025,2026`). Keep normal boots and `BackendApplicationTests` free of network calls!
  - Optional yearly `@Scheduled(cron = "${app.festa.local-holidays.cron:-}")` (disabled unless configured; set `0 30 3 15 11 *` only in non-test config if desired, syncing `currentYear` and `currentYear + 1`).
- **Segona Pasqua / Carnaval helper:**
  - ~50% of Catalan towns declare Segona Pasqua (`easterSunday(year).plusDays(50)`) as one of their 2 bank holidays (e.g., Cardedeu has `2026-05-25` + `2026-08-14`; Barcelona has `2026-05-25` + `2026-09-24`).
  - Store ALL official local holidays in `city_local_holiday` (never drop Segona Pasqua from the DB, since some towns celebrate Festa Major then).
  - Add a pure helper `isMovableGeneralHoliday(LocalDate d)` checking `easterSunday(year).plusDays(50)` (Segona Pasqua) and `easterSunday(year).minusDays(47)` (Dimarts de Carnaval) reusing the existing `easterSunday(int year)` math (extract shared helper if needed so there is zero duplicated Easter formula!). When selecting a town's Festa Major anchor dates, prefer non-movable local holidays if at least one exists for that city/season; fall back to all local holidays otherwise.

#### D. Exact Deletions & Simplification in `FestaClassificationService` and `FestaBackfillService`

- **DELETE from `FestaClassificationService.java`:**
  - `CIVIC_NOISE` regex (lines 61-65)
  - `COUNCIL_WINDOW_STATUSES` (lines 105-106)
  - `councilWindows` map (line 222)
  - The `planCouncilWindowAct` fallback block in `classifyAndAttachOnImport(...)` (lines 175-184)
  - `planCouncilWindowAct(...)`, `councilWindow(...)`, `computeCouncilWindow(...)`, `densestCluster(...)`, `betterCluster(...)`, `isCouncilSource(...)` (lines 203-205, 321-466)
- **DELETE from `FestaBackfillService.java`:**
  - `COUNCIL_WINDOW_STATUSES` (lines 45-46), `citiesWithCandidates` set, and `councilWindowPass(...)` (lines 103, 176-225).
- **KEEP intact (clean structural rules):**
  - `MANUAL` origin guard and `edited_fields` (`"festaEdition"`) protection
  - Cross-town guard (`otherTownMentioned`)
  - `PRE_FESTA_NOISE` (poster/programme launches, poster contests, committee meetings, registrations)
  - `BARRI_TITLE` / `BARRI_SUFFIX` (`BARRI_FESTA` separation in every town)
  - City-scoped alias matching (`festa_alias`), `NAMED_VARIANT`, `cleanVariantSuffix`, `AUTHOR_NAME_AFTER_MERCE`, year-crossing season resolution, never auto-publishing `PENDING_REVIEW` editions
  - `FestaEditionDateService.recomputeFromApprovedActs(...)` (respects `datesLocked = true` and caps exhibition tails)
- **USE Layer 1 `city_local_holiday` anchors in `FestaClassificationService`:**
  - Preload `Map<Long, Map<Integer, List<LocalDate>>> localHolidaysByCityAndSeason` in `ClassificationSession` when `preload = true` (one query via `findBySeasonIn`), or load on demand per city in single-event import.
  - When a town's `Festa` has `typicalMonth == null` (unseeded town), derive candidate anchor date(s) from the town's `city_local_holiday` rows for that season (or latest synced season if that season is absent), preferring non-Segona-Pasqua dates:
    - If a bare `"Festa Major"` event falls within `±21` days of a winter local holiday (Nov to Feb) when the town also has a warm-season holiday (e.g., Parets `Jan 26` + `Jul 27`, Polinyà `Jan 20` + `Jul 13`), route it to `Festa Major d'Hivern`.
    - If a bare `"Festa Major"` event is > 45 days away from EVERY known anchor (neither `typicalMonth` nor any `city_local_holiday` for that city), do NOT force it onto the main Festa Major (prevents March strays like Cardedeu's *"Tarambanada berenar de festa major"* from landing in August even for unseeded towns!).
  - NEVER create a `FestaEdition` row from `city_local_holiday` alone. Editions still require real event evidence or locked official dates (`dates_locked = true`).

#### E. Environment, Reset Recipe & Verification Checklist

- **Worktrees (uncommitted, zero pushes/PRs):**
  - Backend: `/Users/albertolive/Repos/esdeveniments-backend.worktrees/festa-phase-2` (branch `feat/festa-phase-2`)
  - Frontend: `/Users/albertolive/Repos/que-fer.worktrees/feat-festa-phase-2` (branch `feat/festa-phase-2`). Frontend already passed 4,826 tests, lint, typecheck, i18n, build; do NOT modify frontend unless strictly needed.
- **JDK:** `JAVA_HOME=/Library/Java/JavaVirtualMachines/microsoft-25.jdk/Contents/Home`
- **Local DBs (`postgres_dev` on `localhost:5118`, user `root`):**
  - `esdeveniments_dev`: DO NOT modify or overwrite with prod data.
  - `esdeveniments_prod_local`: 128,666-event restored prod dump (`/Users/albertolive/Downloads/pg-dump-postgres-1796878810-0o1tysltplfvk58kfrjursrq.dmp`).
  - **CRITICAL:** NEVER run `TRUNCATE ... CASCADE` on `festa` tables (it cascades into `event`). To reset Festa data on `esdeveniments_prod_local` before re-running backfill, run ONLY:
    ```sql
    UPDATE event SET festa_edition_id = NULL, festa_claim_approved = FALSE;
    DELETE FROM event_festivity;
    DELETE FROM festa_edition;
    DELETE FROM festa_alias;
    DELETE FROM festa;
    ```
    Then confirm `SELECT count(*) FROM event;` still equals `128666`.
- **Ports (DO NOT touch `:3000` or `:3001`):**
  - Backend: `:8080` (pointing at `esdeveniments_prod_local` when testing prod dump)
  - Our frontend preview: `:3100`
  - `:3000` belongs to another session (`feat-per-a-tu`), `:3001` is Logto. Leave both untouched.
- **Required verification before reporting done:**
  1. Unit tests: new `LocalHolidaySyncServiceTest` (article un-inversion, 5 renamed towns, duplicate dedup, Segona Pasqua helper, idempotent re-sync) + updated `FestaClassificationServiceTest` (council-window tests removed, Layer 1 anchor routing + stray rejection tested) + full `bash ./mvnw test` (including `ArchitectureTest`, `AdminRoutesTest`) = 0 failures.
  2. Live sync & backfill on `esdeveniments_prod_local`:
     - Apply `V41`, sync 2025 + 2026 from `b4eh-r8up`, verify `SELECT season, count(*), count(DISTINCT city_id) FROM city_local_holiday GROUP BY season ORDER BY season;` (expect 2026: `~1739` rows / `870` distinct towns).
     - Reset festa tables safely (SQL above), run backfill `dry-run` (verify 0 DB writes), run `apply`, run `apply` a second time (verify 0 new links / idempotent).
  3. Inspect real SQL output for Cardedeu, Polinyà, Parets del Vallès, Dosrius, Barcelona, Girona + Catalonia totals (festes by kind, editions by coverage, editions > 21 days, all 10 festivity counts).
  4. Restart backend on `:8080` against `esdeveniments_prod_local`, verify `:3100` returns HTTP 200 on `/festes-majors`, `/festa-major/cardedeu`, `/festa-major/barcelona`, `/festa-major/polinya`, `/festa-major/parets-del-valles`, and `/server-festa-major-sitemap.xml`.
  5. Do NOT commit, push, or open PRs until Albert approves (when approved, run pre-commit gates: `poteto-mode`, `unslop`, `deslop`, `code-simplifier`, `no-comments`, `doc-sync`).
