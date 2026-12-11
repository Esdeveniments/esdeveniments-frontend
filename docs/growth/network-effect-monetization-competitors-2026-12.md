# Network effects, competitor audit and monetization plan (2026-12-11, red-teamed revision)

Scraping municipal events no longer creates an advantage. In 2026, four Catalan and Spanish projects list 9,700 to 94,000 items (`vine.cat`, `femplans.cat`, `kefem.cat`, `kabi.world`), and `festam.cat` publishes structured festa major programs in Catalan, Spanish and English.

Our live data on 2026-12-11 shows two opposite facts at the same time:

1. **Organic growth is breaking out.** Search Console clicks jumped 3.3x in four weeks (`1,059 -> 3,511`), and **76.2% of those clicks are non-seasonal**, not just Christmas traffic.
2. **Retention and direct revenue are still near zero.** 96.7% of Spain visitors come on only 1 day in 28 days, AdSense earns €11.85 in 30 days, and affiliate ticket links got zero clicks.

After red-teaming the first draft of this plan against real local-event company postmortems (`Zvents`, `Plancast`, `Playdate`), published unit economics (`6AM City`, `CitySpark`, `Data Thistle`), and live `Entràpolis` pricing, we cut two weak bets from the original draft (43 separate comarca newsletters and a Luma-style free RSVP clone) and narrowed the roadmap from 12 features to **3 focused pillars** centered on a **syndicated calendar widget network (the CitySpark + Data Thistle model)**.

This doc builds on [`top-agenda-strategy-2026-11.md`](./top-agenda-strategy-2026-11.md), [`competitor-features-research-2026-11.md`](./competitor-features-research-2026-11.md), [`personalization-plan-2026-11.md`](./personalization-plan-2026-11.md), [`ticketing-viability-2026-11.md`](./ticketing-viability-2026-11.md), and GitHub issues `#550`, `#706`, `#744`, `#745`, `#885`.

## 0. Sources and limits

| Source | What and when | Limits |
| --- | --- | --- |
| Production API | Full census of all 157 pages (`7,807` upcoming events) plus 13 city counts on `www.esdeveniments.cat/api/events`, 2026-12-11 | Summary DTO omits `price` and venue coordinates |
| GA4 Data API | Property `406884331`, `country = Spain`, last 28 days to 2026-12-10, plus 365-day `/patrocina`, `/promote` and `/publica` pages | Consent Mode v2 lower bound; non-Spain traffic is ~75 to 80% bots |
| BigQuery GA4 Export | `esdeveniments.analytics_406884331.events_*`, `geo.country = "Spain"`, 28 days to 2026-12-10 (outbound clicks, exact search terms, active days per user) | Consent floor applies |
| Search Console API | `sc-domain:esdeveniments.cat`, weekly trend (`2026-09-01..2026-12-09`), seasonal vs non-seasonal split, locale split, top queries, `#706` 30-town test | 2-day lag; top-5,000 page slice for page-group split |
| AdSense Management API v2 | `scripts/adsense-check.py` for `esdeveniments.cat`, 30d (`2026-11-11..2026-12-10`) and 365d (`2025-12-11..2026-12-10`) | Revenue for `esdeveniments.cat` only |
| Competitor sites fetched live | 18 sites checked on 2026-12-11 (`festam.cat`, `femplans.cat`, `quedem.cat`, `kefem.cat`, `vine.cat`, `programesfestamajor.cat`, `onanemavui.cat`, `festesmajors.cat`, `femturisme.cat`, `surtdecasa.cat`, `festacatalunya.cat`, `escapadaambnens.com`, `sortirambnens.com`, `totnens.cat`, `entrapolis.com/ca/tarifa/`, `kabi.world`, `appica.events`, `lu.ma/discover`) | No private revenue/traffic data for Catalan competitors; `cultura.gencat.cat`, `feverup.com`, `barcelonasecreta.com` returned 403 and `datathistle.com` failed direct fetch (checked via web search results) |
| External business benchmarks | Published interviews, pricing pages and postmortems for `6AM City`, `CitySpark`, `Data Thistle`, `PredictHQ`, `Fever`, `Zvents`, `Plancast`, `Playdate` (fetched 2026-12-11) | US/UK benchmarks have larger ad markets than Catalonia; treat dollar figures as upper bounds |
| ChatGPT brainstorm | `ChatGPT-Sou i convocatòria agent rural-20261210-1445.md` (6 turns, 2026-12-08) | Used stale Nov 15 repo numbers and a 9-event sample |

## 1. Live baseline on 2026-12-11 vs November 15

### 1.1 Headline metrics

| Metric | Nov 15 baseline | Dec 11 live | Takeaway |
| --- | ---: | ---: | --- |
| Upcoming events (live API) | 4,063 | 7,807 | +92%. City counts: Barcelona `1,662 -> 2,191`, Girona `74 -> 104`, Terrassa `3 -> 76`, Vic `3 -> 84`, Reus `9 -> 84`, Manresa `0 -> 71`, Mataró `19 -> 57`, Granollers `15 -> 46`, Cardedeu `18 -> 32`, Sabadell `0 -> 20`, Sitges `2 -> 13` |
| Events with image / category | 70.7% / ~68% | 71.5% / 72.7% | 27.3% of upcoming events still lack a category (`esdeveniments-backend#115`) |
| Search Console clicks (28d) | 1,059 (`10-15..11-11`) | 3,511 (`11-12..12-09`) | 3.3x clicks; impressions `37,129 -> 136,500`; avg position `15.4 -> 10.8` |
| Town pages in GSC (31d) | 20 clicks (`10-08..11-07`) | 139 clicks (`11-09..12-09`) | 7x clicks; impressions `2,692 -> 13,396`; avg position `41.9 -> 22.9` |
| GA4 Spain active users (28d) | 1,740 | 3,284 | +89%; 3,670 sessions; 6,282 page views; 3,541 `view_event_page` |
| Returning users (28d, Spain) | 8.0% (138) | 7.9% (258) | Unchanged. Traffic grew, habit did not |
| Active days per user (BQ, 28d) | not checked | **96.7% 1 day only** | Out of `3,073` Spain users: `2,973` visited 1 day, `82` visited 2 days, `13` visited 3 to 4 days, and only **5 users** visited 5+ days |
| AI assistant traffic (28d) | ~194 sessions | 271 `ai_referrer` (`194` `chatgpt.com`) | ChatGPT is our #4 source behind Google (2,590), direct (346) and Bing (226) |
| Engagement signals (28d) | 50 related, 5 fav, 8 share, 1 cal | 104 related, 26 fav, 28 share, 5 cal | Growing with traffic, still small |
| Push opt-ins (28d) | 0 of 408 views | 0 of 162 views | 0 total sign-ups across 570 views. Stop spending time on browser push |
| Organizers publishing (28d) | 5 | 7 (27 starts) | Poster autofill just launched (4 starts, 2 successes) |
| Promote and sponsor funnel (28d) | 1 promote view | 5 promote views, 2 checkouts (1 user), 5 `sponsor_click` | Near-zero commercial volume reaches checkout |
| AdSense (`esdeveniments.cat`) | ~€6/mo | €11.85 (30d) / €41.31 (365d) | Up ~2x after `#875`/`#877`, still negligible |
| Internal search `zero_results` | 26 / 28 (93%) | 28 / 54 (52%) | Half of internal searches still fail |

### 1.2 Three discoveries hidden inside the live data

1. **The 3.3x search breakout is 76.2% non-seasonal.** Weekly Search Console clicks held flat at `205 to 386` per week from September through `2026-11-02`, then stepped up right after the Nov 2 to 4 crawl/5xx fix and new open-data imports:
   - Week of `2026-11-09`: `463` clicks (pos `13.3`)
   - Week of `2026-11-16`: `731` clicks (pos `10.3`)
   - Week of `2026-11-23`: `867` clicks (pos `11.4`)
   - Week of `2026-11-30`: `1,121` clicks (`40,362` impressions, pos `10.3`)
   - `2026-12-07..09` (3 days): `411` clicks (~950/week pace)
   Only **23.8%** (`844` clicks) went to Christmas/Nadal/Pessebres/Reis/Tió URLs; **76.2%** (`2,699` clicks) went to non-seasonal events and agendas. (Shares use the `3,543` page-grouped total: GSC counts the ungrouped site total for `Nov 12..Dec 9` as `3,511` clicks, while the `dimensions: ["page"]` query's top-5,000 rows sum to `3,543` because Google aggregates the two views separately.) By locale: `ca` **55.7%** (`1,974`), `es` **38.6%** (`1,369`), `en` **5.6%** (`200`). In `#706`, Control (`C`) rose just as much as Group B (`pos 34.5 -> 18.1` vs `32.4 -> 16.7`; Group A `34.0 -> 23.4`), confirming a domain-wide lift.
2. **Half of `zero_results` searches happen because users type town names or months into the event search box.** BigQuery's exact 28-day search terms include `girona`, `vic`, `maresme`, `canet de mar`, `tiana`, `tremp`, `barcelona`, `rialp`, `palaf`, `carde`, `montca`, `tarrag`, `palau sol`, `febrer`, `20 21 febrer`, and `ferias mercadillos`. Because backend search only runs `LOWER(title) LIKE`, typing a town name returns zero results. Matching places, categories and months directly in the frontend search bar fixes this without touching Spring.
3. **Affiliate links on current events are dead on arrival.** Across **all 7,807 live upcoming events**, only **61 events (0.78%)** link to a verified affiliate network (`ticketmaster.es` 23, `feverup.com` 22, `entradas.com` 12, `elcorteingles.es` 4; `tiqets`/`getyourguide`/`civitatis`: 0; `entrapolis.com`: 3). In BigQuery over the last 28 days (Spain), out of **441 real external event clicks**, clicks to **all affiliate networks combined equal 0**, and all local theatres/ticketing combined got **16 clicks (3.6%)**.

### 1.3 Already live on `main` (Claude/ChatGPT MCP lead, Festa Major Phase 1, and dashboard `0%` diagnosis)

Checked against `origin/main` (`#901`, `#905` to `#919`) and the `2026-12-10` benchmark artifact (`run 48645628305`):

1. **Approved in BOTH official AI directories (unique lead in Catalonia):** `esdeveniments.cat` is live with 1-click installation in the **Claude Connectors Directory**, the **ChatGPT / Codex Plugin Directory** (with interactive MCP Apps cards in `ca`, `es` and `en`), and the **Official MCP Registry** (`#917`, `#919`). Probing 8 Catalan competitors live on `2026-12-11` (`festam.cat`, `femplans.cat`, `kefem.cat`, `vine.cat`, `onanemavui.cat`, `femturisme.cat`, `surtdecasa.cat`, `programesfestamajor.cat`) showed **0 of 8** expose `/mcp` or an AI directory connector (three serve a plain `/llms.txt`). Only Spain-wide `kabi.world` exposes an MCP, gated behind a paid API key.
2. **Hard monetization policy from `#915`:** Anthropic Software Directory Section 4.C rejected `promoted` flags and badges in `/mcp` outputs. Public `/mcp` must stay 100% organic and serve as free top-of-funnel discovery that sends clicks to `esdeveniments.cat/e/...` (and counts event reads as visits for organizer stats). Paid placements stay on the website, widgets and email; commercial API/MCP access stays separate on `/developers`.
3. **Festa Major town programmes Phase 1 (`#910`), rolling 12-month calendar (`#908`), and seasonal festivity hubs (`#905`, `#907`) are already live on `main`.**
4. **Why the Competitors dashboard showed `0%` and missing-reading dashes on `2026-12-10`:**
   - `surtdecasa.cat` and `agenda.cultura.gencat.cat` returned `status: ok` (`12/12` pages read) with `0%` `Event` JSON-LD, `0%` breadcrumbs and `0%` hreflang because their 12 sampled event pages emitted none of that markup. `vine.cat` omits `<lastmod>` from its sitemaps (`0%` dated URLs) and is Catalan-only (`0%` hreflang).
   - `femturisme.cat` (`403` home) and `timeout.cat` (`403` robots.txt) show dashes because the collector stops immediately on a WAF refusal; `festacatalunya.cat` (non-200 home, `sitemap.xml` answered `520`) was retried and logged as an error. Their CrUX rows still populate via Google's Chrome UX Report API.
   - `esdeveniments.cat` showed `50%` `image` and `25%` `offers` due to missing upstream images/prices on sampled events, and `17.6%` dated sitemap URLs because listing/archive sitemaps omit `<lastmod>`.

## 2. Red-team critique: what breaks in the ChatGPT thread AND in our first draft

Putting the ChatGPT brainstorm and our own first draft under harsh scrutiny kills five tempting ideas before we waste months building them:

1. **Affiliate link rewriting and Fever/Ticketmaster catalog ingestion (ChatGPT's final pitch): cut.** Existing catalog has 0 affiliate clicks in 28 days. Ingesting Fever/Ticketmaster feeds fights Fever and Ticketmaster on their own brand searches with a 1-day Fever Tradedoubler cookie and 2% Entradas.com commission (~€30 to €80/mo upside at 3.3K MAU).
2. **43 separate comarca newsletters (our first draft's Phase 1): broken math.** At 3,284 Spain users/month and 1% to 2% organic opt-in, you get **33 to 66 emails/month across all of Catalonia**, or ~1 subscriber per comarca per month. `6AM City`'s published rate card shows a 1,818-subscriber city list (`5AM Memphis`) only sells event text ads for **$25**; charging $200 to $750 self-serve takes 50,000+ subscribers (which 6AM City buys with $60,000 in paid marketing at <$1/sub). **Fix:** never split into 43 empty comarca lists. Run **one** dynamic automated Thursday email (3 nearby events for the reader's town + 2 Catalonia highlights) so every subscriber gets a full email on Day 1, and treat organic email as a retention tool rather than a fast cash machine.
3. **Luma-style free RSVP network effect (our first draft's Stage 2): wrong market fit.**
   - Live check on `entrapolis.com/ca/tarifa/`: **Entràpolis already gives Catalan organizers €0 ticketing/inscriptions for free events** (up to 1,000 tickets/year, then €0.10 + IVA), plus 1% Mini paid plans, white-label embeds, attendee newsletters, ICEC cinema sync and a door-scanner app (`TicTacTiquet`).
   - Most of our traffic searches for **open-street events** (`arcadia vilafranca`, `fira medieval montcada`, `festa major malgrat de mar`, `agenda maresme`) that never use RSVP.
   - `96.7%` of our users visit only 1 day per month, matching `Plancast` and `Playdate` postmortems: low-frequency local browsing kills consumer social apps before density forms.
4. **The Zvents trap ("The Expectation of Completeness"):** Zvents reached **14 million monthly unique visitors** as a local event directory and still failed to monetize listings. When visitors expect every public event to be listed automatically, organizers know their event will appear for free anyway and refuse to pay just to exist on the site. Organizers only pay for **extra distribution they cannot get for free**.
5. **Scope creep (12 features in our first draft):** A solo or two-person team cannot simultaneously build a Festa Major app (`festam.cat`), an editorial family portal (`sortirambnens.com`), a Luma RSVP clone (`lu.ma`), a newsletter empire (`6AM City`) and a Spain-wide B2B Data API (`kabi.world`). Pick **one primary distribution model** and cut the rest.

## 3. Full 2026 competitor audit (Catalonia, Spain and global models)

### 3.1 New 2026 Catalan tech agendas

| Competitor | Scope and languages | Standout features verified live | Monetization | Weaknesses we can beat |
| --- | --- | --- | --- | --- |
| **festam.cat** | 389 festes/seasonal programs; `CA / ES / EN` | Parent festa -> child acts day-by-day (`Reus és Nadal`, 63 acts); **map with live hour slider**; paste up to 5 links (IG/PDF/web) to submit; saved venue pins; council approval flow; friend QR + live location in `app.festam.cat` | Free for public and submission; custom B2G exclusivity quotes on `/ajuntaments`. No ads | Festes only, not daily cultural agenda; date bugs (`2020-2027`); slow B2G sales |
| **femplans.cat** (`DeployMeUp S.L.`) | 9,750 plans across 54 comarques (Països Catalans); `CA` only | **14-day date strip with daily counts**; weather-matched picks; **Top 10 de la setmana**; "Sorprèn-me" randomizer; self-serve `entitats.femplans.cat` card-paid 1 to 2 week boosts; **free customizable iframe widget** (`/entitats/widget`) | Feeds users into `quedem.cat` (Catalan dating + meetup groups app with Premium) + self-serve featured boosts | Catalan-only (misses 59% Spanish browsers and `/es/` + `/en/` SEO) |
| **kefem.cat** (`xkno.cat`) | 94,697 activities, places and routes (Països Catalans); `CA / EN` | Blends events + permanent places; **`Anticipa'm`** (month-by-month annual calendar); `Planifica'm` (itineraries + visited map); `Proposa'm` (200 km + weather + 5 questions); `Impulsa'm` (community upvotes); local-first PWA, zero accounts | Voluntary tips only ("Convida Kefem a un Cacaolat"). Zero ads | No revenue model; zero Spanish SEO |
| **vine.cat** | 17,800+ activities across 350+ towns from 170+ scraped agendas; `CA` only | Massive nightly scraping (Barcelona 8,729, Girona 709, Sabadell 217, Granollers 144); day strip with counts; Nadal countdown hub; multi-session anchors (`#sessio-...`); sold-out badges (`ENTRADES EXHAURIDES`) | Non-profit / free | Catalan-only; weak SEO titles (0/15 Google SERPs in Nov); no monetization |
| **programesfestamajor.cat** | Structured Catalan festes majors; `CA` only | Day/hour/space/category program filters; zero-login **"El meu programa"** bookmark list; dedicated `/concerts` search across festes | Independent free project | Ranked in **8 of 19** `"programa festa major"` Google searches where we ranked in 0 (`#885`), but narrow niche and unmonetized |

### 3.2 Established Catalan SEO and commercial winners

| Competitor | Scope and languages | Why they rank or get paid (verified live) | Monetization model |
| --- | --- | --- | --- |
| **femturisme.cat** | Catalonia and Andorra; `CA / ES / EN / FR` | #1 SEO winner (12 of 15 SERPs in Nov). Combines indexed `Agenda {Town}` + 20 km radius with evergreen **Experiències, On dormir, On menjar, Rutes**, WhatsApp channel and **Sortejos** (giveaways) | Paid `Destacats` for museums, wineries, hotels, restaurants and ski resorts + institutional tourism campaigns (revenue **unverified**) |
| **surtdecasa.cat** | 10 territorial editions; `CA` only | #2 SEO winner (8 of 15 SERPs). Editorial picks, regional newsletters, `/agenda/avui`, `/agenda/cap-de-setmana`, `/agenda/familia`, `/experiencies` | Multi-year municipal/institutional ads + cooperative/public grants (high editorial cost; total revenue **unverified**) |
| **festacatalunya.cat** | Catalonia; `CA / ES` | 5 of 15 SERPs. Small-town fairs, **weekly markets**, Christmas campaigns, `Què fer amb nens` | Documented **€67,321 across 36 public contracts in 12 months** (~€390 to €690/town) + banners |
| **escapadaambnens.com** | Catalonia and Andorra families; `CA / ES` | 3-axis family planner (`Destí x Activitat x Temps: 1/2/7 dies`), permanent family outings + seasonal fairs | Live UTM-tracked `Destacat` cards and homepage banners from Zoo de Barcelona, Món Sant Benet, Ara Lleida, Port de Tarragona, Vilafranca, Ripollet, Blanes, El Vendrell |
| **sortirambnens.com** & **totnens.cat** | Catalonia families (`CA / ES` and `CA`) | 18-year evergreen editorial libraries (excursions, parks, museums, crafts, recipes, family hotels, giveaways/`sortejos`) | Direct commercial/institutional sponsorships (Casa Batlló, Poble Espanyol, Centre Comercial Finestrelles, Món Sant Benet, Tram, museums). High editorial maintenance |
| **onanemavui.cat** & **festesmajors.cat** | Catalonia (`CA` only) | Owned distribution channels: provincial WhatsApp groups (claims 5,000+ families, **unverified**) and Instagram reach | Self-serve tiers bundling channel reach: `onanemavui.cat` **€25 / €100 / €250** (+€50 IG); `festesmajors.cat` **€0 / €5 / €40 / €80** |
| **entrapolis.com** | Catalonia local venues; 6 languages | Standard local ticketing tool with organizer scanner app (`TicTacTiquet`), ICEC cinema sync and attendee newsletters | **€0 for free events** (up to 1,000/yr), **1% / 2.5% / 5% + IVA** on paid tickets |

### 3.3 Spain-wide and global profitable models (what actually scales)

| Benchmark | Model and verified facts | Why it works and fit for `esdeveniments.cat` |
| --- | --- | --- |
| **CitySpark** (US, powers 6AM City and hundreds of local media sites) | Embeds auto-populated event calendars onto local media, blogs and radio sites. Sells **self-serve syndicated boosts** (site + partner widgets + newsletters + email). Reports **~1 in 5 event submitters buys a promotion** across its network | **Best network-effect model for us.** Beats the Zvents curse because paying once promotes an event across dozens of local partner sites, widgets and emails at once |
| **Data Thistle** (UK, grew out of *The List* cultural guide) | 40,000 future UK events, 500,000 performances, 80,000 venues, archive back to 2017. Sells structured B2B APIs from **£50/month**, **free publisher widgets**, print-ready feeds, and hotel/transport/media data | Proves a local cultural guide can turn structured data + free publisher widgets into recurring B2B API revenue |
| **kabi.world** (Spain-wide, 2026) | **30,000 events across 3,088 Spanish towns** scraped from 1,936 agendas (including Catalonia). Rural travel app + **self-serve API and MCP** (`kabi.world/datos/`) with 14-day instant no-card trial key and Stripe automatic CIF billing (targets hotels, beverage brands, tourism offices, apps; revenue **unverified**) | Proves self-serve B2B API/MCP can be tested cheaply without sales calls; also warns that Spain-wide municipal scraping already has a live contender |
| **Appica** (Austria) | AI event ingestion (Mistral AI in EU) from websites, Instagram, emails and flyers into tourism/municipal calendars (Tourismus Salzburg replaced ~4,500 manual entries/year). Custom monthly fee via founder sales calls | Validates B2B pain for tourism boards, but requires founder-led B2B sales (clashes with our low-sales constraint) |
| **6AM City** (US local newsletters) | $5M+ annual revenue, $10 to $15 ARPU/subscriber, self-serve placements ($25 on 1.8K lists up to $200 to $1,250 on 50K+ lists), uses CitySpark for automated event boosts | Proves self-serve local ad revenue works once audience scale exists, and proves small lists (<2K) cannot charge high rates |
| **Fever + Secret Media Network** (Spain and global) | 200+ local media channels (300M+ monthly interactions) feeding exclusive tickets and Fever Originals (Candlelight). Charges a 3 to 5x "marketing fee"; calls plain ticketing a low-margin dead end | Validates that owned distribution captures the margin, not commodity ticket processing |

**Benchmark dashboard tracking:** Added `festam.cat`, `femplans.cat`, `kefem.cat`, `onanemavui.cat`, `programesfestamajor.cat`, `escapadaambnens.com`, `sortirambnens.com`, `totnens.cat`, `culturaviva.cat`, and `kabi.world` to `scripts/competitor-benchmark.py` so they appear alongside the original 7 sites on `https://dashboard.esdeveniments.cat/seo?view=competitors` once merged and run. (`festesmajors.cat` and `entrapolis.com` return 404 on `/sitemap.xml` and have no sitemap in `robots.txt`, so they are omitted to avoid permanent partial errors.) Next dashboard upgrade in `esdeveniments-dashboard`: an Artificial Analysis style Cultural Events Leaderboard (0 to 100 composite index bars, 2D Quality vs Speed scatter plot, multi-competitor race chart over time, and a sortable row-per-site table so 17 sites stay readable without horizontal scrolling).

## 4. The real network effect for `esdeveniments.cat`: syndicated distribution

Because pure consumer social loops fail at 1-day/month visit frequency and Entràpolis already owns €0 free RSVPs in Catalonia, our cleanest defensible network effect is the **CitySpark + Data Thistle syndicated widget loop**:

```text
1. FREE EMBEDDABLE AGENDA WIDGET (/embed/[place], ca/es/en, auto-updated)
   Hotels, campsites, local blogs, comarcal media, associations and town portals
   embed one line of HTML to get an always-fresh local agenda for free.

2. EVERY WIDGET COMPOUNDS TWO ASSETS AT ONCE:
   - SEO and brand reach: "Powered by esdeveniments.cat" links back to us,
     growing domain authority and direct visits across Catalonia.
   - Paid promotion reach: when an organizer pays €29 to €149 on /e/*/promote
     or /patrocina, their featured event appears on esdeveniments.cat AND inside
     every partner widget in that town/comarca AND inside the Thursday email.

3. THE NETWORK EFFECT LOCKS IN:
   More partner widgets -> bigger local reach per boost -> higher share of
   organizers submitting and paying (CitySpark sees ~1 in 5) -> higher value
   and optional revenue share for media partners -> more sites embed the widget.
   A standalone scraper (vine.cat, kabi.world) cannot match syndicated reach.
```

### Catalonia -> Països Catalans -> Spain

Do not scrape all of Spain while retention is 7.9%.

1. **Win Catalonia in `ca`, `es` and `en` first.** 38.6% of our clicks are already `/es/` and 5.6% `/en/`, while most new Catalan tech rivals are Catalan-only.
2. **Next ring: Països Catalans (València, Illes Balears, Andorra)** under the same `esdeveniments.cat` brand once Catalonia hits sustained growth and first self-serve revenue.
3. **Spain-wide play:** Only expand to all of Spain through either (a) the **self-serve B2B Data API / MCP track** if Pillar 3 proves paying B2B demand (where `.cat` does not hurt API buyers), or (b) a Spanish-domain sister brand on the same stack once Catalonia passes €2,000/month.

## 5. Tightened 3-pillar plan and hard gates

Instead of 12 parallel ideas, focus exclusively on **three pillars** with strict validation gates.

| Pillar and timing | Concrete work | Needs Spring backend? | Hard gate before scaling |
| --- | --- | --- | --- |
| **Pillar 1: Ride the 3.3x SEO + AI directory breakout and plug leaks** (Dec 2026 to Feb 2027) | 1. Fix search box in frontend to autocomplete/route places, categories and months (fixes town-name `zero_results`). 2. Finish Dec 16 BigQuery and Dec 20 `#706` readouts; ship invisible `related_events` ranking on `/e/[eventId]`. 3. Offline AI translation and `price`/`free`/`family` enrichment for high-traffic `/es/` and `/en/` pages (`ai-gateway.ts`), which upgrades Google SEO, Claude MCP and ChatGPT MCP together. 4. Iterate Festa Major town programmes (Phase 1 already live in `#910`) to close the 0/19 Google gap before spring 2027, and track server-side `/mcp` tool calls and click-throughs | Mostly No (accent-insensitive backend search and `event_translation` `#117` optional later) | `zero_results` drops under 25%; monthly GSC clicks pass **6,000+**; rank top 5 on at least **5 of 19** `"programa festa major"` queries |
| **Pillar 2: Build the syndicated widget network + ONE dynamic weekly email** (Feb to May 2027) | 1. Ship customizable free **`/embed/[place]`** widget (`ca`/`es`/`en`, light/dark, category filter, `frame-ancestors` exception in `proxy-csp.ts`) with a clean `/embed` builder page for hotels, blogs, local media and associations. 2. Ship **one** dynamic automated Thursday email in Turso (3 nearby events for the user's town + 2 Catalonia top picks) captured on past events (*"Avisa'm de la propera edició"*) and `/[place]/cap-de-setmana`. 3. Once widgets + email have real reach, upgrade `/e/*/promote` and `/patrocina` into **syndicated featured packs** (site + widgets + Thursday email + owner stats + **Stripe automatic CIF invoice**, €29/€79/€149; keep public `/mcp` strictly organic per Anthropic Section 4.C) | No (Next.js + Turso + Stripe `tax_id_collection`) | **15+ external sites** actively embedding `/embed/[place]`; **1,500+ active email subscribers** with 35%+ opens; returning users rise from **7.9% to 15%+** |
| **Pillar 3: One clean self-serve B2B API / commercial MCP test** (Q2 2027) | Keep public `/mcp` free and organic for Claude/ChatGPT users, and add an instant 14-day no-card trial key + **Stripe CIF self-serve commercial subscription (€49 / €149/mo)** on `/developers` (Turso API keys, higher limits, `updated_since` delta sync, commercial license). Zero cold outreach; test if inbound hotels, local media, agencies or AI builders pay for clean structured data | No (wrapper + Turso keys in Next.js; backend venue coordinates/clean categories improve data quality over time) | First **5 paying API customers** or **€500/mo combined self-serve revenue** (syndicated boosts + API) within 90 days |

### Explicitly parked or cut

- **Free RSVP / Luma clone and paid ticketing (`#744`):** Cut for now (`Entràpolis` already offers €0 free events up to 1,000/yr; open-street events do not need RSVP). Revisit only on `#744` triggers.
- **43 separate comarca newsletters:** Replaced by one dynamic personalized weekly email.
- **Affiliate link rewriting and Fever/Ticketmaster catalog ingestion:** 0 clicks in 28d; poor unit economics.
- **On-site AI chatbot and €4.99/mo consumer subscription:** Premature at 96.7% 1-day visitors.
- **Standalone `/experiencies` editorial portal:** Requires editorial staff (`Sortir amb nens` / `Escapada amb nens` model). Only revisit if you intentionally choose to become a family media publisher.
- **Cold B2G municipal contracts and paid restaurant sales:** Clashes with low-sales / sane-hours constraints.

## 6. Competitor feature bank (saved for future reference)

Every notable feature observed across the 18 audited competitors is recorded here so nothing is lost if we revisit it later. Do not build items from this list until their trigger is met.

### 6.1 Discovery, search and browsing UX

| Feature | Source competitor | How it works | Trigger to revisit |
| --- | --- | --- | --- |
| 14-day date strip with daily event counts | `femplans.cat`, `vine.cat` | Horizontal strip (`Avui 11 des · 252`, `Demà 12 des · 458`) showing volume per day before clicking | Easy quick win once Pillar 1 search fix ships |
| Top 10 de la setmana (trending events) | `femplans.cat` | Ranked list of the most viewed/stopped events this week using `visits` and `card_stop` data we already collect | Once weekly views per comarca pass ~1,000 |
| Weather-matched daily picks | `femplans.cat`, `kefem.cat` | Shows local forecast (`12°, núvols`) paired with indoor/calm vs outdoor suggestions | Only if we add reliable indoor/outdoor tags across 60%+ of events |
| "Sorprèn-me" random plan button | `femplans.cat` | One-click random event picker for today or this weekend | Low effort; nice optional engagement test on home |
| Semantic topic search | `kefem.cat` | Typing a theme like `medieval` returns the whole thematic cluster, not just literal title substrings | After fixing place/category/month search routing in Pillar 1 |
| 5-question guided mood picker (`Proposa'm`) | `kefem.cat` | Short flow: when, where, how you travel, with whom, mood -> filtered nearby picks up to 200 km | Only if returning users exceed 15% and filter-modal use rises |
| 3-axis family trip planner (`Destí x Activitat x Temps`) | `escapadaambnens.com` | Filters plans by destination, family activity type (`amb cotxet`, `animals`, `coves`, `trenets`, `pícnic`) and trip length (1, 2 or 7 days) | Only if we build an evergreen family vertical |
| Sold-out and multi-session badges/anchors | `vine.cat` | Surfaces `ENTRADES EXHAURIDES` / `PLACES EXHAURIDES` and links individual dates with `#sessio-...` anchors | When backend/ingestion exposes availability and multi-session schedules |
| Seasonal countdown hubs | `vine.cat` | Live countdown banner (`Falten 14 dies per Nadal`) with sub-counts (`Fires 123`, `Pessebres 180`, `Cavalcades 130`, `Concerts 407`) | Reusable on `/fires-de-nadal`, `/carnaval`, `/festes-majors` |
| Weekly markets directory (`Mercat setmanal`) | `festacatalunya.cat` | Recurring weekly town market listings | Only after evergreen/recurring event modeling exists |
| Permanent places, routes and heritage catalog | `kefem.cat`, `femturisme.cat`, `onanemavui.cat`, `sortirambnens.com`, `totnens.cat` | Museums, farms, adventure parks, routes and villages that never expire Monday | Only if we intentionally add a curated `/experiencies` track |

### 6.2 Festa Major and multi-act festival programs

| Feature | Source competitor | How it works | Trigger to revisit |
| --- | --- | --- | --- |
| Live hour-slider program map | `festam.cat` | Inside a festival, pick a day and drag an hour slider so the map shows only acts happening at that exact time | After structured Festa Major programs (Pillar 1) plus venue coordinates ship |
| Reusable municipal venue pins ("Llocs que es recorden") | `festam.cat` | Saves town spaces (`Plaça Vella`, `Pg. del Comte`) once and reuses coordinates every year | When backend adds a `Venue` entity (`top-agenda-strategy-2026-11.md` Bet 4) |
| Zero-login "El meu programa" + shareable plan URL | `programesfestamajor.cat`, `kefem.cat` | Bookmark acts inside a festa in `localStorage` grouped by day/time (or share as a stateless URL `/tria`) | Pair directly with structured Festa Major program pages in Pillar 1 |
| Cross-festa `/concerts` finder | `programesfestamajor.cat` | Dedicated view to search bands or compare live music each night across all active festes majors | Once Festa Major programs cover 20+ towns |
| Late-night grouping rule (`until 06:00`) + practical services block | `programesfestamajor.cat` | Groups 00:00 to 06:00 acts under the previous night; lists practical services like `Punt Lila` and official PDF page citations | Include when building Festa Major program pages in Pillar 1 |
| Venue index per festa (`/espais/{venue}`) | `programesfestamajor.cat`, `culturaviva.cat` | Shows all acts happening at each plaza or theatre | After backend adds a `Venue` entity |

### 6.3 Retention, personalization and social

| Feature | Source competitor | How it works | Trigger to revisit |
| --- | --- | --- | --- |
| `Anticipa'm` annual must-not-miss calendar / Next-Edition pages | `kefem.cat`, `#745` | Month-by-month calendar of major annual festes and fairs using multi-year history, paired with email reminders when dates publish | Strong Pillar 1/2 addition once 1-email capture is live |
| `Planifica'm` itinerary builder + visited Catalonia map | `kefem.cat` | Turn saved items into a dated day plan with before/after stops and mark visited towns on a personal map | Only after monthly returning users pass 20% |
| Community upvoting (`Impulsa'm`) | `kefem.cat` | Readers upvote hidden gems so small local events rise to the top | Only after dense logged-in/repeat traffic (10K+ returning users/mo) |
| Offline downloadable maps + zero-knowledge encrypted sync vault | `kefem.cat` | Local-first privacy without accounts, optional encrypted backup key | Niche differentiator; unnecessary since we already run Logto |
| Group trips: shared itinerary, expense split and photo album | `kabi.world` | Collaborative weekend group planning | Only if we ever pivot into weekend getaways |
| Live friend QR and temporary location sharing | `festam.cat` (`app.festam.cat`) | Share live location during a Festa Major and signal "going to concert at 23:00" | Requires high local app density; skip on web |
| Dating and local meetup groups funnel | `femplans.cat` -> `quedem.cat` | Uses the cultural agenda as top-of-funnel acquisition for a social/dating app | Different business; skip unless pivoting out of events |
| Giveaways (`Sortejos`) for list growth | `femturisme.cat`, `sortirambnens.com` | Partner with venues/museums to raffle free tickets in exchange for email/social signups | Best low-cost accelerator if Pillar 2 email growth needs a boost |
| Regional WhatsApp channel and province groups | `onanemavui.cat`, `femturisme.cat` | Thursday weekend digest sent via WhatsApp Channel / regional groups | Test once Thursday email content pipeline is automated |

### 6.4 Organizers, intake and distribution

| Feature | Source competitor | How it works | Trigger to revisit |
| --- | --- | --- | --- |
| Paste-links / Instagram / email / flyer automated intake | `festam.cat`, `appica.events` | Organizers drop up to 5 links (IG post, PDF, town URL) or forward an email/WhatsApp poster (`#745`), and AI extracts the program | Natural extension of our existing `/publica` AI poster autofill |
| Automatic reschedule and cancellation detection | `appica.events` | Daily source re-checks automatically update changed times or cancelled acts | High-value data quality upgrade if Pillar 3 B2B API gets paying customers |
| Council approval queue for local commissions and associations | `festam.cat`, `CitySpark` | Local entities submit acts and town-hall editors approve them before publishing | Only if municipalities actively request moderation |
| Free organizer link-in-bio page + follower notifications | `lu.ma`, `#745` | Associations with no website use `/perfil/[username]` as their IG link in bio and notify followers when posting | Revisit after `#550` event claiming is defined |
| Free RSVP / QR check-in and attendee newsletter segmentation | `lu.ma`, `entrapolis.com`, `#744` | Free registration for small events plus segmented emails to past attendees | Parked on `#744` triggers (50+ monthly organizers or 20+ venue waitlist signups) |
| Print-ready / weekly local press calendar export | `Data Thistle`, `Appica`, `#745` | Ready-to-publish weekly comarca agenda for local newspapers and radio in exchange for attribution links | Low-effort partner hook alongside Pillar 2 `/embed/[place]` widgets |

### 6.5 Monetization and B2B data

| Feature | Source competitor | How it works | Trigger to revisit |
| --- | --- | --- | --- |
| Syndicated self-serve boosts across partner widgets and newsletters | `CitySpark`, `6AM City` | One checkout highlights an event on our site, across embedded partner widgets, and inside the weekly email | Core Pillar 2 monetization target |
| Self-serve Data API + MCP with instant 14-day trial and Stripe CIF invoices | `kabi.world/datos/`, `Data Thistle` | Self-serve key generation, `updated_since` delta sync, INE municipality codes, source licenses and automated monthly Stripe CIF billing | Core Pillar 3 validation test |
| Event-impact and hotel demand intelligence | `PredictHQ`, `kabi.world`, `Data Thistle` | Alerts hotels, campsites and beverage brands about village festes and demand spikes within X km | Expand only if Pillar 3 B2B API shows hotel/brand buyers |
| Branded promotion tiers with social add-ons | `onanemavui.cat` (€25/€100/€250 + €50 IG), `festesmajors.cat` (€5/€40/€80) | Clear reach-based tiers bundled with social/newsletter distribution | Apply to `/patrocina` and `/e/*/promote` once owned reach justifies €29 to €149 |
| Digital Festa Major booklet (`llibret`) shop sponsorships | `#745`, `#885` | Local shops pay €20 to €50 to sponsor their town's Festa Major program page (or partner with agencies like GPL) | Test on one high-traffic town in summer 2027 after Festa Major hubs rank |
| Direct B2G municipal calendar / CMS integration (Feratel, TOURDATA) | `appica.events`, `festacatalunya.cat` | Fixed monthly B2G contract syncing into municipal/tourism systems | Only if inbound councils ask; avoid cold B2G outreach |
| Paid consumer club / ad-free membership | `Fever` (Secret Club), ChatGPT Plus idea | Paid perks, discounts and ad-free experience | Only after 20K+ monthly returning users |

## 7. How to re-run the checks

- **Full API inventory and domain census:** page `https://www.esdeveniments.cat/api/events?page=N&size=50` up to `totalPages` (max 5 concurrent workers) and count `origin`, `imageUrl`, `categories`, and `url` hostname distribution.
- **AdSense:** `python3 scripts/adsense-check.py --days 30` and `--days 365`.
- **GA4 Spain:** `python3 scripts/ga-dashboard.py --days 28 --all --country Spain`.
- **BigQuery checks (`esdeveniments.analytics_406884331.events_*`, `geo.country = 'Spain'`, 28d):** (1) `outbound_click` by `link_domain` and `link_type`, (2) `search` and `zero_results` by `search_term` and `place_slug`, (3) distinct `event_date` active days per `user_pseudo_id`.
- **Search Console (`sc-domain:esdeveniments.cat`):** weekly `date` rollup, seasonal vs non-seasonal `page` split, locale split (`ca`/`es`/`en`), and `#706` 30-town regex comparison (`config/town-seo-test.ts`).
