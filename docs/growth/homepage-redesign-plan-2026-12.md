# Homepage Research and Redesign Plan (`esdeveniments.cat`)

**Date:** 2026-12-17
**Baseline branch:** `origin/develop` (`d9c5d324`, including `#936` branded home titles)
**Scope:** Full research, competitor and cross-industry design-system audit, mental-model analysis, adversarial critique, and end-to-end redesign specification for `app/[locale]/page.tsx` and its supporting homepage components.

---

## 1. Evidence Foundation (Zero Assumptions)

### 1.1 Multi-Year Google Analytics 4 (`property 406884331`, Spain human segment)

Unfiltered site traffic includes ~75% to 80% non-Spanish bots. All engagement and revenue numbers below filter strictly to `country == "Spain"` across four full calendar years (`2023-01-01` through `2026-12-16`).

| Year | Home Sessions (`/`, `/es`, `/en`, `/ca`) | Share of Site Sessions | Home Users | Home Pageviews | Bounce Rate | Engagement Rate | Avg Session Dur. | Home AdSense Rev. | Site AdSense Rev. |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 2023 | 776 | 83.4% | 367 | 1,348 | 39.6% | 60.4% | 302s | €0.01 | €0.01 |
| 2024 | 5,358 | 5.3% | 4,173 | 10,455 | 19.6% | 80.4% | 148s | €2.30 | €110.19 |
| 2025 | 5,945 | 7.8% | 4,414 | 11,936 | 18.5% | 81.5% | 147s | €1.35 | €73.37 |
| 2026 (YTD) | 2,396 | 6.3% | 1,799 | 4,690 | 17.8% | 82.2% | 103s | €2.92 | €38.32 |

**Locale and device split (`2025-01-01` to `2026-12-16`, Spain):**

| Path | Device | Sessions | Users | Bounce Rate | Avg Session Dur. |
|---|---|---:|---:|---:|---:|
| `/` | Mobile | 3,816 | 3,002 | 18.0% | 101s |
| `/` | Desktop | 3,796 | 2,642 | 19.4% | 171s |
| `/es` | Mobile | 303 | 263 | 8.9% | 55s |
| `/es` | Desktop | 254 | 207 | 10.2% | 135s |
| `/en` | Desktop | 127 | 104 | 26.8% | 46s |
| `/en` | Mobile | 66 | 63 | 16.7% | 49s |

**Landing channel breakdown (`2025-01-01` to `2026-12-16`, Spain):**
- Organic Search: 3,067 sessions (81.6% engagement)
- Direct: 2,453 sessions (78.9% engagement)
- Referral: 782 sessions (85.3% engagement)
- Organic Social: 100 sessions (85.0% engagement)
- AI Assistant: 47 sessions (**97.9% engagement, 2.1% bounce**, highest of any channel)

**Key takeaways from 4-year GA4 data:**
1. Homepage share has stayed at 5.3% to 7.8% of total sessions for three consecutive years. Over 92% of visitors land directly on event or place pages.
2. Desktop (49.9%) and mobile (50.1%) carry identical session volume on `/`. Both viewports are first-class targets.
3. Homepage AdSense earned **€6.58 across four full years** (€2.92 in 2026, or €0.24/month). Removing Auto Ads from `/` costs virtually zero revenue while improving UX and page stability.
4. English desktop sessions show the worst bounce rate (26.8%) and shortest session duration (46s).

### 1.2 Full 16-Month Google Search Console (`sc-domain:esdeveniments.cat`, `2025-08-15` to `2026-12-15`)

| URL | Clicks | Impressions | CTR | Avg Position |
|---|---:|---:|---:|---:|
| `https://www.esdeveniments.cat/` | 428 | 28,879 | 1.48% | 26.5 |
| `https://www.esdeveniments.cat/es` | 0 | 94 | 0.00% | 24.3 |
| `https://www.esdeveniments.cat/en` | 0 | 71 | 0.00% | 26.8 |

Device breakdown on `/`: Mobile earns 2.15% CTR (pos 24.2), while Desktop earns 0.25% CTR (16,711 impressions, pos 34.1).

High-impression non-brand queries sitting just off page 1:
- `esdeveniments` (4,900 impr, pos 11.5)
- `que fer aquest cap de setmana` (801 impr, pos 31.0)
- `agenda catalunya` (674 impr, pos 26.7)
- `activitats catalunya` (497 impr, pos 28.5)
- `que fer avui a catalunya` (290 impr, pos 22.0)
- `on anar aquest cap de setmana` (180 impr, pos 31.6)
- `que fer avui` (174 impr, pos 33.4)
- `que fer dema a catalunya` (131 impr, pos 15.8)
- `agenda cultural catalunya` (110 impr, pos 22.6)
- `esdeveniments catalunya` (74 impr, pos 15.3)

### 1.3 BigQuery Event-Level Interaction Funnel (`2026-11-14` to `2026-12-16`, Spain)

Counts are directional because of Consent Mode v2 and small daily sample size (~5 to 8 human sessions/day):
- Hero date filter toggles: 28 events across 22 users. Because date pills toggle state instead of navigating, ~17.4% of toggles never reached a listing page.
- Hero search submissions: 27 events across 20 users. Users frequently type town names (`sant cugat`, `tiana`, `cardedeu`).
- Hero H1 location dropdown: only 2 selections in 33 days (hidden interaction disguised as underlined title text, requiring 4 clicks to reach a town page).
- Top SEO pill wall clicks: 14 weekend, 8 today, 1 tomorrow, 2 festes. Almost all weekend clicks compensated for the hero weekend pill requiring two clicks.
- Quick category clicks: 7 total (`musica`, `fires`, `familia`).
- Popular / Featured Place / Category card clicks: near zero in 33 days because the first event card sits 1.73 desktop screens (`1,553 px`) and 2.42 mobile screens (`2,039 px`) below the top.
- Sponsor house ad banner above events: 0 clicks in 90 days.

### 1.4 Live Baseline Build Audit (`origin/develop` `d9c5d324`, `localhost:3000` prod build with live API)

| Metric | Baseline (`origin/develop`) | Defect / Finding |
|---|---:|---|
| SSR HTML size (`/`) | 697.5 KB (90.6 KB gzip) | 4.9x heavier than `vine.cat` (142 KB) |
| RSC `__next_f` payload | 397.7 KB | Inflated by 9 carousels + 3 extra place fetches |
| JSON-LD blocks / `ItemList`s | 17 blocks / 10 `ItemList`s (25.3 KB) | 9 redundant carousel `ItemList`s dilute canonical `ItemList` |
| Inline `<svg>` elements | 147 | Heavy DOM repetition |
| `noindex` 3-segment internal links | 18 links | 15 from category `DateFilterBadges` + 3 from top weekend chips |
| First event card Y (Desktop `1440x900`) | 1,553 px (1.73 screens) | Dead last of 20+ benchmarked sites |
| First event card Y (Mobile `390x844`) | 2,039 px (2.42 screens) | Buried under 896 px SEO pills + 275 px empty house ad |
| Total page height | 8,021 px desktop / 9,257 px mobile | 8.91 desktop screens / 10.97 mobile screens |
| Imageless cards on `/` | 13 of 46 cards (28.3%) | Municipal utility junk (`Banca Mòbil`, `Bibliobús`) + grey boxes |
| Duplicate cards across sections | 3 to 4 overlaps | Violates `DESIGN.md` "Render once" rule |
| Filled `.btn-primary` buttons on `/` | 4 buttons | Violates `DESIGN.md` "Exactly one filled `btn-primary`" rule |
| H1 localization | `/es`: `Qué hacer en Catalunya`, `/en`: `What to do in Catalunya` | Hardcoded Catalan `"Catalunya"` in `HeroContext`, `HeroSearch`, `HeroSectionSkeleton` |
| Catalan H2 grammar | `dels festes populars`, `dels fires i mercats` | `classifyCategory` missing feminine plural exceptions |
| Geographic representation | Barcelona, Maresme, Vallès Occ. + 13 Maresme/Vallès towns | Zero Girona, Tarragona, Lleida, Osona, or Empordà links |
| Duplicate blocks on `/` | 2x 13-town Local Agendas (body + footer), 2x Sponsor house CTA | Pure vertical bloat |
| Route JS bundle (`/[locale]`) | 123.03 KB (8 chunks) | Includes `HeroCTA` client code + global `HeroCTA` i18n namespace |

---

## 2. Competitor and Cross-Industry Benchmark (25 Sites Audited)

### 2.1 Catalan Direct Competitors (SEO Leaders vs UX Leaders)

A key discovery from our 20-query SERP benchmark (`2026-12-15`) and live DOM audit (`2026-12-17`): **SEO winners and modern UX leaders in Catalonia are disjoint sets.**

| Site | Type | Home HTML / TTFB | Mobile CrUX (LCP / INP / CLS) | First Card (Desktop `1440x900`) | Total Screens | SERP Score (20 queries) | Reusable Pattern |
|---|---|---:|---:|---:|---:|---:|---|
| **`esdeveniments.cat`** (current) | Aggregator (CA/ES/EN) | 698 to 771 KB / 63ms | 1.91s / 161ms / 0.01 | **1,553 px (1.73)** | 8.9 (11.0 mob) | 2.5 (1/20) | Green CWV, trilingual, `llms.txt`/MCP; events buried too deep |
| `surtdecasa.cat` | Regional editorial | 278 KB / 981ms | 2.35s / 144ms / 0.10 | 499 px (0.55) | 13.5 | 30.5 (10/20) | All-Catalonia territorial links + seasonal showcase |
| `festacatalunya.cat` | Traditional directory | 2,202 KB / 2.3s | 3.43s / 128ms / 0.05 | 565 px (0.63) | 9.9 | 28.5 (7/20) | Fast access to weekend/territory hubs; slow legacy stack |
| `femturisme.cat` | Tourism + agenda | WAF / - | 1.74s / 207ms / 0.00 | Visual seasonal hero | 12.4 | 25.0 (9/20) | Visual seasonal cards right at top (`Fires de Nadal`, `Pessebres`) |
| `guia.barcelona.cat` | Municipal BCN | - | - | Above fold | 6.2 | 23.0 (6/20) | Search + single-row category tabs immediately |
| `barcelona.cat/capdesetmana` | Municipal weekend | - | - | 675 px (0.75) | 2.4 | Top 3 | Clean horizontal category bar above immediate visual cards |
| `firescatalanes.cat` | Vertical (Fires) | - | - | 196 px (0.22) | 6.5 | Top 3 | Hero search + immediate visual grid with time tabs |
| `beteve.cat/agenda` | Local media | - | - | Above fold | 4.7 | Top 5 | Compact editorial agenda |
| `vine.cat` | Modern aggregator | 142 KB / 89ms | 1.10s / 88ms / 0.00 | 389 px (0.43) | 3.5 | 0.0 (0/20) | Compact hero, immediate events, low HTML; weak territory hubs |
| `femplans.cat` | Modern aggregator | 438 KB / 703ms | 1.53s / 153ms / 0.00 | 815 px (0.91) | 9.0 | 0.0 (0/20) | Explicit `[Què | On | Quan]` search pill + quick chips |
| `festam.cat` | Festes Majors | 802 KB / 32ms | - | 175 px (0.19) | 10.8 | 0.0 (0/20) | 1-click chips + visual cards immediately |
| `kefem.cat` | Activity explorer | 164 KB / 425ms | 1.69s / 193ms / 0.00 | 372 px (0.41) | 1.0 | 0.0 (0/20) | Anti-pattern: blocking welcome modal on first load |
| `agenda.cultura.gencat.cat` | Generalitat | 60 KB / 30ms | 2.40s / 316ms / 0.00 | 361 px (0.40) | 3.0 | 7.5 | Simple `Què / Quan / On`; poor INP, shallow supply (1,395) |
| `quefemavui.cat` | Aggregator | - | - | 1,318 px (1.46) | 4.0 | 0.0 | Same mistake as our old homepage: buries cards past fold |

Also audited for category/vertical context: `escapadaambnens.com`, `sortirambnens.com`, `totnens.cat`, `agendaosona.cat`, `festesmajorsdecatalunya.cat`, `onanemavui.cat`, `programesfestamajor.cat`, `entrapolis.com`. (`timeout.cat`, `dice.fm`, and `ra.co` returned WAF/Cloudflare challenges and are noted as access-limited.)

### 2.2 Cross-Industry Global Design Systems (Do Not Reinvent the Wheel)

| Benchmark | Design System Pattern | First Visual Card | Lesson Applied to `esdeveniments.cat` |
|---|---|---:|---|
| **Airbnb Experiences** (`airbnb.com/things-to-do`) | Focused search module with explicit `Location` + `Date` inputs; popular photo cards peek right at the desktop fold edge (`0.95` screens); calm white canvas, hairline borders | 0.95 screens | Explicit location trigger inside the hero search pill; zero text-link walls before visual proof |
| **Meetup** (`meetup.com`) | Unified `[Search | Location | Submit]` pill + single-row scrollable icon category bar + photo grid at `321 px` | 0.36 screens | Single-row horizontal category + seasonal pill strip right under the hero |
| **Luma Discover** (`luma.com/discover`) | Short focused page (`2.8` screens), crisp featured events at top, clean category/city links below | 0.27 screens | Keep total homepage depth tight (~4.5 to 5.5 screens) with high signal density |
| **Fever** (`feverup.com`) | Single-row scrollable category pill bar directly above `Top 10` visual row | 0.74 screens | Category bar feeds directly into `Popular ara a Catalunya` |
| **Eventbrite** (`eventbrite.es`) | Compact hero banner + immediate time-filtered visual showcase | 0.73 screens | Keep documentary photo hero compact so first cards appear above the fold |
| **Sortiraparis** (`sortiraparis.com`) | Anti-pattern: aggressive pay-or-accept cookie wall blocks entire viewport | Blocked | Keep homepage free of Auto Ads and heavy interruptions |

**Unanimous convergence across 8+ leaders:**
1. Explicit Location + Search controls in one unified bar.
2. One-click date shortcuts (`Avui`, `Demà`, `Cap de setmana`) with zero extra confirmation button.
3. A single horizontal row of category and seasonal pills directly below the hero.
4. High-quality, photo-backed event cards visible on Screen 1 (above the desktop fold).
5. Full geographic and SEO directory links placed **below** the visual showcase, where crawlers read them identically without burying human discovery.

---

## 3. Mental Models Applied

1. **Jobs-to-be-Done (JTBD):**
   - *Consumer discovery (~65%):* Find appealing plans near me today or this weekend in under 5 seconds.
   - *Direct town/event lookup (~15%):* Search a town (`sant cugat`, `girona`, `mataró`) or topic directly.
   - *Organizer / Partner vetting (~10%):* Publish an event (`/publica`), evaluate local sponsorship (`/patrocina`), or assess site quality.
   - *Crawler / AI agent discovery:* Route root PageRank to indexable hubs with clean canonical Schema, `llms.txt`, and `openapi.json`.
2. **Information Scent and Time-to-First-Value (TTFV):** Moving photo-backed `Popular ara` from `y=1,553 px` (desktop) / `y=2,039 px` (mobile) to `<600 px` and filtering `serveis-municipals` fixes both delayed scent and poisoned scent.
3. **Hick's Law:** Reducing 17 H2 sections, 9 carousels, 4 top pill walls, and 18 `noindex` links into 6 clear, non-overlapping bands lowers cognitive load and exit rate.
4. **Fogg Behavior Model (`B = MAP`):** Converting `Avui / Demà / Cap de setmana` into 1-click `<Link>` pills and making the Location trigger explicit (navigating directly on pick) removes pure interaction friction.
5. **Jakob's Law:** Users arrive expecting the unified `[Location | Search | Submit]` + single-row category strip + immediate photo cards convention established by Airbnb, Meetup, Fever, Eventbrite, and Vine.
6. **Aesthetic-Usability Effect:** Curating photo-backed cultural events first (3-tier quality ranking) and fixing Catalan/Spanish/English copy errors raises perceived reliability before any click occurs.
7. **Progressive Disclosure:** Put the best plans first, category highlights second, and the full Catalonia territory and date directory third.
8. **Signal-to-Noise Ratio (Tufte):** Remove 9 redundant `ItemList` JSON-LD scripts, 18 `noindex` internal links, duplicate Local Agendas, duplicate Sponsor house ad, and 3 redundant Featured Place carousels.
9. **Kano Model:** Fast LCP, zero CLS, accurate grammar, and instant search are basic expectations. Photo-first curation, seasonal festivity pills (`Fires de Nadal`, `Festes Majors`), and all-Catalonia territory coverage are performance/delight drivers.
10. **Inversion and Chesterton's Fence (`DESIGN.md` alignment):**
    - Keep one preloaded LCP image per page (`<CardImagePreload>` on the first photo-backed `Popular ara` card after removing the cropped hero photo) and cache `getCategorizedEventsCached(8)` with `"use cache"` so warm requests do not block LCP on the backend.
    - Protect `ActiveLink`'s 500-byte static-shell outlining rule in `NavbarClient.tsx` while adding concise mobile bottom-nav labels (`.bottom-nav-label`) with AA-compliant `text-primary-dark` active contrast.
    - Protect site-wide `#706` top-agenda SEO links (keep the 13 towns in `<Footer />` once; delete the duplicate block in homepage body).
    - Respect `DESIGN.md` Page Composition rules: one filled `btn-primary` per view, render every block and event once, calm `bg-muted` bento with hairline borders, zero layout shift, keep `ImgDefaultCore` as the uniform fallback when a category lacks photos.

---

## 4. Section-by-Section Decision Matrix

| # | Section | Decision | Rationale and Concrete Change |
|---|---|---|---|
| 1 | Global Navbar & Mobile Bottom Nav | **IMPROVE (MOBILE LABELS & CONTRAST)** | Keep `ActiveLink` under the 500-byte static-shell outlining limit in `NavbarClient.tsx`, add concise `.bottom-nav-label` labels under the 5 mobile nav icons (44px touch targets), and use `text-primary-dark` on `bg-primary/10` so active labels pass WCAG AA contrast. |
| 2 | AdSense Auto Ads on `/` | **REMOVE** | Add `/` to `isAdFreePath` (`utils/analytics.ts`). Saves script work and visual clutter; 4-year revenue impact is €0.24/month. Keep Funding Choices CMP untouched for GA4 Consent Mode v2. |
| 3a | Hero Surface (`HomeHero.tsx`) | **SIMPLIFY TO LIGHT SURFACE** | Replace the cropped full-bleed hero photo (which turned into a ~7:1–9:1 letterbox strip once compacted and cost 30–113 KB on LCP) with a clean `bg-muted/50` discovery band (Airbnb/Luma/Meetup pattern). Remove hero image `<preload>` and promote the first photo-backed `Popular ara` card to `priority` with `<CardImagePreload>`. |
| 3b | Hero H1, Location Picker & Search (`HeroSearch.tsx`) | **IMPROVE** | Localize default place (`Catalunya` / `Cataluña` / `Catalonia`). Combine explicit `📍` Location trigger + Search input + single red circular submit button into one elevated white pill bar (`shadow-card`). Picking a town navigates immediately. Prefetch search places on input focus. Tighten mobile subtitle and placeholder. |
| 3c | Hero Date Filters & Red CTA (`DateQuickFilters.tsx`, `HeroCTA.tsx`) | **IMPROVE / REMOVE `HeroCTA`** | Convert `Avui`, `Demà`, `Cap de setmana` into 1-click `<Link>` pills (`buildHeroUrl`) on a single row (no duplicate `Tota l'agenda` pill) with clean bordered light-surface chips and GA4 `hero_date_click`. Delete `HeroCTA.tsx` and drop `"HeroCTA"` from global `lib/i18n/client-namespaces.ts` (saves client bundle on every page and removes the 2nd filled `btn-primary`). |
| 3d | Hero & Page Skeletons (`HeroSectionSkeleton.tsx`, `HomePageSkeleton.tsx`, `HomeEventsSkeleton.tsx`) | **IMPROVE** | Mirror the exact new Hero + single-row category bar + horizontal card row geometry so streamed replacement produces `0.00` CLS. |
| 4 | Top SEO Link Wall (`homeSeoLinkSections`) | **MOVE & CLEAN** | Move below event carousels into the unified `Explora Catalunya` directory as compact editorial text columns (Airbnb-style, no pill wall). Delete the 3 `noindex` 3-segment weekend+category links (`/catalunya/cap-de-setmana/<cat>`). Expand date links to include Girona, Tarragona, and Lleida alongside Barcelona, Maresme, Vallès Oriental, Baix Llobregat, and Mataró without repeating hero `/catalunya/*` links. |
| 5 | Top Sponsor Banner (`SponsorBannerSlot.tsx`) | **IMPROVE** | Move below `Popular ara`. Add `hideHouseAd?: boolean` so `/` renders this slot **only when a paid Catalunya sponsor exists** (eliminates empty house ad above events, inaccurate `"Your town's events page"` copy, and `fallback={null}` CLS risk). Footer keeps the single clean sponsor CTA. |
| 6 | Quick Categories + In-Season Festivities | **IMPROVE & ELEVATE** | Place directly below the Hero as a compact single-row horizontal scrollable strip (~56 px) that fits cleanly on desktop across CA/ES/EN without right-edge clipping. Lead with active seasonal festivity link(s) (`Fires de Nadal`, `Pessebres vivents`, `Festes Majors`) followed by the 6 core categories. |
| 7 | Promoted Events (`PromotedEventsSection.tsx`) | **PRESERVE & ELEVATE** | Keep directly above `Popular ara` so active paid event boosts appear on Screen 1; renders nothing when empty. |
| 8 | Popular Now (`Popular ara a Catalunya`) | **IMPROVE & ELEVATE TO #1** | Elevate directly below the compact interest bar (above the desktop fold / Screen 1 mobile) with `usePriority` (single LCP image + `<CardImagePreload>`). Read `getCategorizedEventsCached(8)` (`"use cache"`, `cacheTag(eventsTag, eventsCategorizedTag)`) and rank with pure `utils/homepage-curation.ts` (3-tier quality ranker: excludes `serveis-municipals` in Tiers 1 and 2, filters generic scraper titles, prioritizes photo-backed clean titles, caps at 8 cards, never empties). Add `"Veure més → /catalunya"` header link. Set `showJsonLd={false}`. |
| 9 | 3 Featured Place Carousels (`Barcelona`, `Maresme`, `Vallès Occ.`) | **CONSOLIDATE INTO DYNAMIC TERRITORY HUB** | Replace 3 heavy carousels (which cost 3 extra `fetchEvents` API calls, ~1,800 px height, and showcased `Banca Mòbil` / `Bibliobús`) with a dynamic **Explora Catalunya per territori** grid derived from live `categorizedEvents` supply (zero extra API calls, 4 capitals anchored + active comarques/towns ranked by event count, fallback list when empty, no redundant `Capital`/`Comarca` subtitles). |
| 10 | Category Event Carousels (`CategoryEventsSection.tsx`) | **IMPROVE & TRIM (5 → 4)** | Fix Catalan grammar (`de les festes populars`, `de les fires i mercats`, `de la salut i benestar`) in `i18n/locale-lists.json`. Use concise editorial row titles (`Festes Populars`, `Fires i Mercats`, `Activitats en Família`, `Concerts`) and hide redundant per-card category badges (`hideCategoryBadge`) inside single-category rows. Rank each row with `selectCategoryHomepageEvents` and deduplicate IDs already shown in `Popular ara`. Remove `<DateFilterBadges>` (eliminates 15 `noindex` 3-segment links). Set `showJsonLd={false}`. |
| 11 | Body Local Agendas Block | **REMOVE DUPLICATE** | Delete the duplicate 13-town block from homepage body. Keep the single canonical 13-town `Featured agendas` block in `<Footer />` across all pages (preserves `#706` SEO equity and `test/footer-server-links.test.tsx`). |
| 12 | Bottom Final CTA | **IMPROVE** | Replace the duplicate consumer `/catalunya` CTA and extra red `btn-primary` with a single slim inline organizer strip (`"Publica'l gratis → /publica"`) using a neutral outline button so the Hero search button remains the sole filled `btn-primary`. |
| 13 | Technical SEO & Structured Data (`app/[locale]/page.tsx`) | **IMPROVE & PRESERVE AI MOAT** | Keep `HomeStaticFallback` (`llms.txt`, `openapi.json`, `/.well-known/mcp`), `WebPage`, `CollectionPage`, `SiteNavigationElement`, and the single canonical deduplicated `ItemList`. Stop emitting 9 per-carousel `ItemList`s. Update `SiteNavigationElement` to include all-Catalonia territory hubs and zero `noindex` URLs. |

### Explicitly Deferred / Rejected (Not Built Now)
- **Per-user personalization ("For You"):** 8.8% returning visitors is too low; breaks Cloudflare `s-maxage=1800` caching and Hetzner 1-CPU Postgres limits.
- **Interactive map or date-range calendar on `/`:** Heavy JS/INP cost; `/catalunya` already owns map and full filters.
- **Weather / indoor-outdoor filters:** 0% backend data, near-zero search demand.
- **Live daily event counts on hero date pills:** Deferred until `#748` A/B test on today pages reports conversion data.
- **Embed widget promo link (`/embed`):** Deferred until open PR `#931`/`#933` merges into `develop`.

---

## 5. Target Architecture and Named Domain Data Shapes

Following `principle-model-the-domain`, curation and territory routing live in pure typed modules rather than scattered inline conditionals:

1. **`utils/homepage-curation.ts`**
   - `HomepageCurationTier = 1 | 2 | 3`
   - `isShowcaseExcludedCategory(event)`: identifies `serveis-municipals`
   - `hasCleanShowcaseTitle(title)`: rejects ALL-CAPS (`>= 70%` uppercase letters when `>= 5` letters), excessive length (`> 100` chars), scraper boilerplate (`"Dades del lloc"`), and generic placeholder titles (`Agenda`, `Actualitat`, `Notícies`, `Activitats`, `Esdeveniments`, etc.)
   - `classifyHomepageEventTier(event): HomepageCurationTier`
     - Tier 1: non-excluded category + `hasCardImage(event)` + clean title
     - Tier 2: non-excluded category (photo-backed sorted before imageless)
     - Tier 3: fallback pool so no section ever renders empty
   - `selectPopularHomepageEvents(categorizedEvents, limit = 8)`: deduplicates across categories, prefers `visits >= 10` within Tier 1 → Tier 2 → Tier 3, fills up to `limit` cleanly
   - `selectCategoryHomepageEvents(events, excludeIds, limit = 5)`: deprioritizes IDs already shown in `Popular ara` (falling back only if fewer than 3 unique events remain) and orders Tier 1 → Tier 2 → Tier 3 while preserving chronological order inside each tier
   - `selectHomepageCuratedSections(categorizedEvents, categories)`: single shared curation entry point consumed by both rendered carousels and `HomeStructuredData` `ItemList` JSON-LD
   - `selectDynamicHomepageTerritories(categorizedEvents, fallbackTerritories, limit = 10)`: anchors the 4 capitals, ranks active comarques and towns by live event supply, and fills remaining slots from fallback coverage
2. **`config/homepage-territories.ts`**
   - Exports `HOMEPAGE_CAPITALS` and `HOMEPAGE_TERRITORIES` (`HomepageTerritoryItem` with `slug`, `label`, `type: "town" | "region"`), covering Catalonia's 4 provincial capitals plus fallback high-supply comarques (`maresme`, `valles-oriental`, `valles-occidental`, `baix-llobregat`, `osona`, `alt-emporda`).
   - Shared fallback and anchor source for `selectDynamicHomepageTerritories`, consumed by both `HomeTerritoryHub` and `SiteNavigationElement` JSON-LD.
3. **`getDefaultPlaceLabel(locale: AppLocale): string`** (`components/ui/hero/utils.ts`)
   - Shared lookup `{ ca: "Catalunya", es: "Cataluña", en: "Catalonia" }` consumed by `HeroContext`, `HeroSearch`, and `HeroSectionSkeleton`.

---

## 6. Performance, SEO, and Analytics Targets

| Dimension | Baseline (`origin/develop`) | Target (After) | Verification Method |
|---|---:|---:|---|
| Desktop First Event Card Y (`1440x900`) | 1,553 px (1.73 screens) | **<= 620 px (<= 0.70 screens, above fold)** | Playwright DOM measurement |
| Mobile First Event Card Y (`390x844`) | 2,039 px (2.42 screens) | **<= 560 px (<= 0.66 screens, Screen 1)** | Playwright DOM measurement |
| Total Page Height (Mobile `390x844`) | 9,257 px (10.97 screens) | **<= 5,200 px (<= 6.2 screens)** | Playwright DOM measurement |
| SSR HTML size (`/`) | 697.5 KB | **<= 480 KB (-30%+)** | Local prod server curl + gzip |
| `ItemList` JSON-LD scripts on `/` | 10 (17 total LD blocks) | **1 canonical `ItemList` (<= 8 total)** | HTML regex & JSON parse |
| `noindex` 3-segment internal links on `/` | 18 | **0** | HTML link audit |
| Imageless cards on `/` | 13 / 46 (28.3%) | **<= 2 (ideally 0)** | Playwright DOM check |
| Duplicate event cards across sections | 3 to 4 | **0** | Playwright DOM check |
| Filled `.btn-primary` count on `/` | 4 | **1** | Playwright DOM check |
| CLS (Desktop & Mobile) | 0.00 | **0.00** | Playwright PerformanceObserver |
| Route JS bundle (`/[locale]`) | 123.03 KB | **<= 123.03 KB (smaller after removing `HeroCTA`)** | `scripts/analyze-bundles-cli.mjs` |
| Backend API calls on `/` | 5 (`categorized` + `categories` + 3 featured place fetches) | **2 (`categorized(8)` + `categories`)** | Code audit & server trace |
| H1 localization (`/`, `/es`, `/en`) | Wrong on `/es`, `/en` | **100% localized across `ca`, `es`, `en`** | Playwright across all 3 locales |
| Catalan category grammar | 2 broken H2s | **0 grammar errors** | Vitest unit tests + DOM check |

### Analytics Instrumentation (GA4)
- `hero_date_click` (`context: "home_hero"`, `date_slug`, `place_slug`) on 1-click date links.
- `location_selected` (`context: "hero_search"`, `place_slug`) with immediate navigation.
- `select_category` (`context: "home_quick_categories"`, `category_slug`, `place_slug: "catalunya"`) on top interest bar.
- `home_chip_click` (`context: "home_festivity_strip" | "home_territory_hub" | "home_seo_weekend" | "home_seo_today" | "home_seo_tomorrow" | "home_seo_festes"`, `place_slug`, `date_slug`) on seasonal, territory, and directory links.
- `select_event` + `view_item_list` (`home_popular`, `home_category`) preserved on carousels.
- `home_organizer_cta_click` (`context: "home_utility_strip"`) on the `/publica` CTA.

### Post-Launch Measurement Plan (28-Day Cohort, Not 50/50 A/B)
At ~5 to 8 human Spain homepage sessions/day, a 50/50 A/B test needs ~9 months to detect a +50% CTR lift and >4 years for +20%. Measure 28-day pre/post cohorts against:
- Primary: homepage card click rate (`select_event` / home sessions), hero date navigation completion rate, `/es` and `/en` GSC impressions and desktop bounce rate.
- Guardrails: Phone CrUX LCP <= 2.0s, INP <= 180ms, CLS <= 0.02, zero ranking drop across `/maresme` and the 13 `#706` top-agenda towns.

---

## 7. Adversarial Red-Team Critique Log

1. **Risk: Moving `Popular ara` inside `<Suspense>` above static sections could cause CLS.**
   - *Mitigation:* `HomePageSkeleton` and `HomeEventsSkeleton` reserve exact matching heights for Hero, single-row interest strip, and the first horizontal card row (`aspect-[3/2]` cards + heading). Removing `SponsorBannerSlot`'s `fallback={null}` above content eliminates an existing CLS vector.
2. **Risk: Removing `FeaturedPlaceSection` carousels might reduce internal link signals to Barcelona, Maresme, and Vallès Occidental.**
   - *Mitigation:* All three remain prominently linked in the `Explora per territori` hub AND in the `Avui` / `Demà` date links, while adding Girona, Tarragona, Lleida, Osona, Baix Llobregat, Vallès Oriental, and Alt Empordà for full Catalonia-wide PageRank distribution.
3. **Risk: Removing `localAgendasSection` from `<Footer />` would drop `#706` top-agenda links on non-home pages.**
   - *Mitigation:* Keep the 13-town block in `<Footer />` untouched; delete only the redundant duplicate inside `ServerEventsCategorizedContent` on `/`.
4. **Risk: Strict curation filters could leave carousels empty during quiet weeks (e.g., mid-August).**
   - *Mitigation:* `rankHomepageEvents` uses a 3-tier priority sort, never a hard drop. Even if every event lacked an image, Tier 2 and Tier 3 guarantee non-empty rows using `ImgDefaultCore`.
5. **Risk: Dropping `HeroCTA` and converting `DateQuickFilters` to `<Link>`s could break users who typed a keyword before clicking `Cap de setmana`.**
   - *Mitigation:* Each date `<Link>` computes `href={buildHeroUrl(place, filter.value, searchTerm)}` dynamically, so both 1-click visitors and keyword-then-date visitors land on the exact filtered URL in a single click.
6. **Risk: Removing `HeroCTA` from `lib/i18n/client-namespaces.ts` might fail `test/i18n-client-namespaces.test.ts` if any consumer still reads `Components.HeroCTA`.**
   - *Mitigation:* Checked with `git grep HeroCTA`: zero callers outside `HeroSection.tsx` and `HeroSectionSkeleton.tsx`. Delete `HeroCTA.tsx` and clean up `HeroSectionSkeleton.tsx` and `client-namespaces.ts` in one atomic wave (`principle-migrate-callers-then-delete-legacy-apis`).
7. **Risk: Adding `"festes"`, `"fires"`, `"salut"` to `feminineExceptions` could misclassify a masculine phrase containing those words later in the string.**
   - *Mitigation:* Match `feminineExceptions` against phrase start (`full === e || full.startsWith(\`${e} \`)`) in `classifyCategory`, covered by dedicated unit tests in `test/catalan-de-formatting.test.ts`.
8. **Risk: `isAdFreePath("/")` could accidentally hide the GDPR Funding Choices consent banner.**
   - *Mitigation:* Verified `app/GoogleScripts.tsx`: Funding Choices CMP loads independently of `isAdFreePath` to serve GA4 Consent Mode v2. `isAdFreePath` disables only AdSense Auto Ads.
9. **Risk: Dropping `DateFilterBadges` from `CategoryEventsSection` could break `test/server-events-categorized.test.tsx`.**
   - *Mitigation:* Line 162 of `test/server-events-categorized.test.tsx` explicitly checked `/catalunya/avui/patrimoni-cultural` (a `noindex` 3-segment URL). Update that assertion to assert that `noindex` 3-segment date badges are NOT rendered on category sections while indexable `/catalunya/<slug>` links ARE rendered, and add thorough tests for ranking, deduplication, and `serveis-municipals` exclusion.
10. **Risk: `e2e/home.flow.spec.ts` asserts `"Veure més"` links match `/^\/(catalunya\/[a-z0-9-]+|[a-z0-9-]+)$/`.**
    - *Mitigation:* Every category `"Veure més"` link matches `/catalunya/<slug>` and `Popular ara`'s `"Veure més"` link is `/catalunya` (which also matches `[a-z0-9-]+`). Verify by running `e2e/home.flow.spec.ts` against the local production build.

---

## 8. Measured Results (Before vs After, PR `#937`)

### 8.1 GitHub Actions Lighthouse CI (median of 3 runs)

Measured on identical GitHub Actions runners (`origin/develop` `d9c5d324`, run `49822492874` vs PR `#937` `e8a607c2`, run `50114190705`). Localhost CI sets `X-Robots-Tag: noindex`, so synthetic Lighthouse SEO remains `50` on both branches.

| Route & Metric | Before (`develop`, `d9c5d324`) | After (`e8a607c2`) | Delta |
|---|---:|---:|---:|
| **Desktop `/` Performance** | 99 | **99** | Maintained |
| Desktop `/` FCP / LCP / SI | 330 ms / 893 ms / 445 ms | **303 ms** / 934 ms (run 2: 874 ms) / 475 ms | FCP -27 ms |
| Desktop `/` TBT / CLS / Accessibility | 0 ms / 0.000 / 100 | **0 ms / 0.000 / 100** | Maintained |
| **Mobile `/` Performance** | 91 | **96** (run 2: 99; `08d3bfa7` median: 100) | **+5 pts** |
| Mobile `/` FCP / LCP | 1,359 ms / 3,336 ms | **1,209 ms / 1,209 ms** (image run: 3,033 ms) | **-150 ms / -2,127 ms** |
| Mobile `/` TBT / CLS / Accessibility | 68 ms / 0.000 / 100 | **70 ms / 0.000 / 100** | Maintained |
| `/` Document transfer (CI) | 105.2 KB | **83.6 KB** | **-20.5%** |
| Desktop `/catalunya` Perf / A11y | 98 / 100 | **98 / 100** | Maintained |
| Mobile `/catalunya` Perf / A11y | 78 / 100 | **78 / 100** | Maintained |
| Client bundle total (`bundle-sizes`) | 3,609.8 KB | **3,609.1 KB** | **-0.7 KB** |

### 8.2 Layout, HTML, and SEO (local production build)

Measured on identical local production builds (`yarn prebuild && NEXT_PUBLIC_SITE_URL=http://localhost:3000 yarn build && yarn start -p 3000`) against the live API. Byte counts use decimal KB (bytes / 1000).

| Metric | Before (`origin/develop`) | After (`feat/homepage-redesign`) | Delta |
|---|---:|---:|---:|
| Desktop first event card Y (`1440x900`) | 1,553 px (1.73 screens) | **486 px (0.54 screens)** | **-68.7% (above the fold)** |
| Mobile first event card Y (`390x844`) | 2,039 px (2.42 screens) | **468 px (0.55 screens)** | **-77.0% (Screen 1)** |
| Desktop `Popular ara` H2 Y | 1,454 px | **435 px** | **-70.1%** |
| Mobile `Popular ara` H2 Y | 1,947 px | **423 px** | **-78.3%** |
| Desktop page height | 8,021 px (8.91 screens) | **4,352 px (4.84 screens)** | **-45.7%** |
| Mobile page height | 9,257 px (10.97 screens) | **5,755 px (6.82 screens)** | **-37.8%** |
| Raw SSR HTML (`/`, Googlebot) | 714.3 KB (714,256 B) | **545.2 KB (545,245 B)** | **-23.7% (-169.0 KB)** |
| Gzipped SSR HTML (`/`) | 92.7 KB (92,737 B) | **81.8 KB (81,770 B)** | **-11.8% (-11.0 KB)** |
| RSC streaming payload (`/`) | 407.2 KB (407,210 B) | **320.4 KB (320,397 B)** | **-21.3% (-86.8 KB)** |
| Hero background image download | 30-113 KB (`hero-castellers`) | **0 KB (removed)** | **-100%** |
| JSON-LD script blocks / bytes | 17 blocks (26.0 KB) | **8 blocks (16.7 KB)** | **-52.9% blocks / -35.8% bytes** |
| `ItemList` schemas on `/` | 10 | **1** | **-9 duplicate ItemLists** |
| `noindex` 3-segment internal links | 18 | **0** | **-100%** |
| `<h2>` sections on `/` | 17 | **9** | **-47.1%** |
| Event cards (unique / duplicates / imageless) | 46 (43 / 3 / 13) | **28 (28 / 0 / 1)** | **-100% dups / -92.3% imageless** |
| House ads above events | 1 (275 px mobile) | **0** | **Removed** |
| Desktop / Mobile CLS | 0.00 / 0.00 | **0.00 / 0.00** | Maintained |
| Localized H1 (`ca` / `es` / `en`) | `Catalunya` on `/es` and `/en` | `Catalunya` / `Cataluña` / `Catalonia` | Fixed |
| Catalan grammar H2s | `dels festes populars`, `dels fires i mercats` | Concise category titles + fixed locale-list contractions | Fixed |
| Unit tests / E2E tests | 377 files | **381 files (4,906 tests) + 3/3 home E2E pass** | Green |
