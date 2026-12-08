# Festa Major page plan (2026-12-04)

## Request (2026-12-04)

> I want to research online how I can have the best page about "Festa Major". The problem that I see in all cultural events websites, or the competency and so on, is that Festa Major has different days, like 3, 5, and on each of those days there are several activities.
>
> I think that right now no one has fixed the problem: if a user wants to go to a specific event, then now we show it, but we cannot show the full Festa Major. There are some competitors like Festas Majors (I don't remember). You can search online: they can try to handle this. Also, big councils and towns have their own website of Festa Major.
>
> I was thinking of researching the designs and/or thinking about what will be the best user experience for a user that is landing on our site. He sees an event for that festivity, but then he can see all other events. I don't know how, because this could involve the backend also and so on.
>
> What do you think? Can you investigate deeply, researching online best practices and so on?

> One of the other issues I see that we have to work on is that every year the dates changes, and ideally, this configuration would need to live in the backend.

> The final goal is to write a md plan file and also some html wireframes with your proposals so I can see it live and we can iterate from there.

## Decision

Build three things.

1. **Act page block.** An act page shows the other acts of its day and links to the full programme. Most visitors arrive on an act page, so this is the door to the festa.
2. **Hub programme.** `/festa-major/[place]` gets a sticky day rail, today's state, a time-of-day filter and cleaner rows.
3. **Festa in the backend.** A `festa` table and a `festa_edition` table per season hold the name, the town and the dates. Acts link to an edition. The title guess goes away.

Order. A data audit on 2026-12-04 changed the sequence. The backend work (item 3, plus an update path for changed council data) is the critical path for the 2027 season and starts in January. The page (items 1 and 2) ships in parallel, any time before May. Read "Critique" before the phases.

Wireframes: `plans/2026-12-04-festa-major-wireframes.html`. Serve the folder with `python3 -m http.server 8765 --directory plans` and open `http://localhost:8765/2026-12-04-festa-major-wireframes.html`. They are a throwaway sketch for deciding the design.

Research notes stay local and are not in the repo: `plans/2026-12-04-festa-major-research/`. They are raw notes with screenshots, and the plan quotes the numbers that matter.

## Why

- 73.7% of Spain sessions start on an event page (GA4, 14 to 24 Nov 2026, `docs/growth/personalization-plan-2026-11.md`). The hub is not the first thing most people see.
- Search Console, 1 Jul 2025 to 2 Dec 2026, queries matching "festa major": 1,256 queries, 23,905 impressions, 183 clicks. "programa" is in 131 of them (821 impressions, position 16.6). People search for the programme and we rank badly for it.
- The hub already exists and works for search. It lacks what a visitor needs once there: a way to move between days, a way to see what is on today, and a way back from an act.

## What we have (checked 2026-12-04)

| Area | Today |
|---|---|
| Hub | `app/[locale]/festa-major/[place]`: acts grouped by day, with title, time and the location when the act has one. No day links, no filters. The page is dynamic (`connection()` in `fetchFestaMajorPage`) and already has `today`. |
| Act page | `FestaMajorHubLink` in `app/[locale]/e/[eventId]/page.tsx:573-575`, inside the cached `EventPageBody`. One link to the town hub. No other acts of the festa. |
| Report link | `EventReportLink` (`app/[locale]/e/[eventId]/components/EventReportLink.tsx`, placed at `app/[locale]/e/[eventId]/page.tsx:665`) already opens a prefilled `mailto:` to `info@esdeveniments.cat` with the text "Alguna dada no és correcta? Avisa'ns". |
| Membership | Backend `lower(title) LIKE '%festa major%'` (`EventSpecification.java:143`). No grouping field in the backend event package. |
| Dates | Derived from the acts. The year is picked by `pickYear` in `utils/festa-major.ts`. |
| Structured data | Hub has `CollectionPage` and `BreadcrumbList`, plus the site-wide FAQ. Act pages have `Event`. |
| Act data | The list DTO has no price. It has an optional `updatedAt` that the backend never fills, because the `Event` entity has no such column. Of the 1,331 festa major acts of 2026, 78% have a real start time, 9% are 00:00 (all day) and 13% have none. 27% have a category and 17% a venue, and none of those come from the RSS feeds (73% of acts). esdeveniments-backend#93 tracks an explicit `allDay` flag and `timeZone`, which would retire the 00:00 workaround. The full audit is in "Critique". |
| Known backend bugs | #63, no `ORDER BY` for `from`/`to` queries (`EventSpecification.java:250`). #64, 17% of images fail. |

## What the research found

### Competitors (20 sites checked, 3 not reached)

| Site | Programme | Act pages | Act to programme | Notes |
|---|---|---|---|---|
| programesfestamajor.cat | By day, filters, "El meu programa" | Yes | Crumb, deep link to the row, previous and next | First act is 4.6 screens down on a phone |
| barcelona.cat/lamerce | Type, then day, sticky day bar with counts | No | None | Best list: time, type, title, venue in 56 px |
| festamajor.vilafranca.cat | Search form, 17 categories | Yes | Crumb | Duration, price, age, add to calendar |
| terrassa.cat | Flat list, no days | Yes | "També et pot interessar" | 28 types, 90 venues |
| tarragona.cat | One page per day | No | Broken | Act titles link to their own day page |
| sitgesfestamajor.cat | Day headings | Yes | None | Rows are not links, 19 MB PDF |
| 14 others | PDF, one event, empty, or 404 | No | None | No event structured data on most |

No site has all of: full programme, act pages, event structured data on acts, saved acts, and a link to the official source. That gap is the opportunity.

What to copy:

- The dense row. Time range, type, title, venue.
- The sticky day bar with counts.
- "Tornar al programa" that lands on the act's row, plus previous and next act.
- The official source and a last-updated date. "Obre el programa oficial, pàgina 10", "Actualitzada el 30 de novembre".

What to avoid:

- An editorial block before the programme on a phone. It pushed the first act 4.6 screens down on programesfestamajor.cat.
- Rows that are not links.
- Date filters that leave the page empty.

### Best practices elsewhere

- Default to today. BBC Olympics says its schedule answers "what's on today and what's happening right now".
- Put times and places in text, never in an image. Cruïlla publishes its timetable as a JPG only.
- Show type, place and audience on the row.
- Give the act page its own slot in the festa and a way back. Cruïlla lists "Més actuacions del Divendres" under each act.
- Saved acts are expected. Sziget has a favourite per artist and a "Favorites" filter.

### Google

From the Event structured data page, read 2026-12-04:

- "Each event MUST have a unique URL (a leaf page) and markup on that URL."
- "The event experience on Google only supports pages that focus on a single event."
- "We recommend focusing on adding markup to your event posting pages instead of pages that list schedules or multiple events."

So the hub cannot be an event rich result. It keeps `CollectionPage` and `BreadcrumbList`. Each act page keeps its `Event`. The page does not mention `subEvent`, `superEvent` or `EventSeries`, so they buy nothing in Search today.

From the AI features page, read 2026-12-04:

- "Structured data isn't required for generative AI search, and there's no special schema.org markup you need to add."
- "There's no requirement to break your content into tiny pieces for AI to better understand it."

So one hub page with a section per day is enough.

## The page

### Hub `/festa-major/[place]`

- **Header (phase 1).** Name, year, dates, number of acts and days. `lib/seo/festa-major.ts` builds the full `breadcrumbs` trail (including the current place) for JSON-LD `BreadcrumbList`. `FestaMajorPageView.tsx:72` currently passes that full array to `SitemapBreadcrumb`, so Phase 1 changes it to pass `breadcrumbs.slice(0, -1)` and the visual breadcrumbs end at the parent (`Inici › Festes majors › <Comarca>`) per `DESIGN.md`, matching the event-page pattern in `app/[locale]/e/[eventId]/page.tsx:514-531`. Phase 1 removes the top 3:2 `cover` block and its `<ImagePreload>` at every width (`FestaMajorPageView.tsx:100-113`, removed rather than CSS-hidden, so phones never fire a wasted high-priority preload) so the day rail and the first act start above the fold; an optional desktop sidebar poster card in phase 3 loads without a mobile preload.
- **Above the rail (phase 1).** `SponsorBannerSlot` sits above the sticky day rail and scrolls away cleanly. On desktop the sticky rails use `nav:top-14` (56 px) to clear the sticky `NavbarClient` navbar, with matching `scroll-mt` on the day anchors.
- **Day rail (phase 1).** Sticky chips from today onward, with act counts. "Avui" for today. Each chip links to the day's id, `festa-<key>-<YYYY-MM-DD>`. If every day is past, the rail shows all days. The rail is rendered on the server from `today`, which is the festa day of the current time. Before 06:00 that is the previous calendar date, so the night that is happening is not folded away as past. A small client leaf does scroll-spy and falls back to `#programa` when the hash matches nothing.
- **Festa day (phase 1).** A day runs from 06:00 to 05:59. An act that starts at 01:30 belongs to the night before. It is listed at the end of that day with a "de matinada" tag. An act stored at 00:00 has no real time and stays on its calendar date. Grouping, the rail, the today state and the act block all use the festa day. 23 acts in 2026 start between 00:00 and 05:59.
- **Filters (phase 1).** Time of day (matí, tarda, vespre, nit), from the start time. A start time of 00:00 counts as no time. Rows stay server-rendered with a `data-slot` attribute. The client leaf sets one attribute on the wrapper and CSS hides the rest. The URL does not change.
- **Rows (phase 1).** Start time, end time, title, venue when known. A location that is only the town name is not a venue. Drop the repeated "Festa Major 2026:" prefix.
- **Today (phase 1).** Past acts dimmed, the running act marked "En curs" with `computeTemporalStatus`, past days folded into one line. "En curs" needs an end time. An act that started with no end time gets "ja ha començat" and is not dimmed, because we do not know when it ends. 30% of acts have no end time, and `computeTemporalStatus` counts them as live for 24 h.
- **Acts that run for days (phase 1).** An act whose end day is two or more days after its start shows once, on its first day, with its range. Every day it covers gets a "També" line under the heading with its end date. 220 acts in 2026 run for days. An act that only crosses midnight stays on its day.
- **Past edition (phase 1).** When the hub shows a year that is over, the header says which year it is and links to the council's page. It does not claim that the new programme is not published.
- **Whole festa as one act (phase 2).** When a council publishes the festa as a single event, the hub shows one card with the dates and the official link.
- **Big town (phase 2).** When the council's agenda has the acts but no festa flag, the header says that the council publishes one event, links to the official programme and warns that the list may not be complete. The dates come from the acts. Badalona is the example in the wireframes.
- **Other editions (phase 2).** The current or next edition gets the rail. The other festes of the town in the same year are cards with dates and act counts. Llinars has four more in 2026. In phase 1 a town with 2+ editions keeps the same rule: only the main or active edition gets the sticky day rail, and the other editions stay anchor-linked sections through `FestaMajorFestaList`.
- **Below.** Last year's programme, as today.

Variant A keeps every day on one page. Variant B shows one day at a time. I recommend A.

### Act page `/e/[slug]`

- **Block after the facts (phase 1).** Festa name, year and the day. The same-day read lives in its own `"use cache"` helper `getFestaDayActs(place, festaDay)` (`cacheLife` 1 hour, `cacheTag(eventsTag, placeTag(place))`), which calls `fetchAllEventPagesExternal` inside `reportCachedReadFailure` so errors are reported to Sentry, are not cached, and never touch `markEventReadFailed`. `EventPageBody` calls it inside a `try/catch`, guarded by `isFestaMajorTitle(event.title)` and tagged with `cacheTag(placeTag(citySlug))`. On `null`, a thrown error, a timeout, `complete: false`, or no other act on that festa day, the body renders the `FestaMajorHubLink` fallback, so this read never fails the cached `EventPageBody`. No request-time `<Suspense>` slot, so nothing expands from a 36 px fallback to a ~350 px block and there is no above-the-fold CLS on `/e/[eventId]`. The helper is keyed by `(place, festaDay)`, so the ~30 acts and 3 locales of one festa day share a single backend read; worst-case added latency on a cold body miss is up to ~4 s (two sequential batches at a 2,000 ms per-request timeout, well inside the 10 s uptime check).
- **The day's acts (phase 1).** Time and title for each act the title match finds on the same festa day. `groupEditions(acts, townLabel)` keeps only the edition containing the current act before picking the neighbors, so two overlapping named festes in the same town never mix acts. The current act is marked and not linked. Phase 2 lists every act of the edition, which the act reads from its own `festaEditionId`.
- **Cap (phase 1).** At most 5 acts, 2 before and 3 after the current one, then "Veure el programa complet".
- **Link (phase 1).** "Veure el programa complet" opens the hub programme.
- **Report a change (phase 1).** The existing `EventReportLink` ("Alguna dada no és correcta? Avisa'ns") sits in the footer of the festa block, right below "Veure el programa complet". The page keeps one report link and suppresses the bottom duplicate at `page.tsx:665` when the block renders.
- **Desktop placement (phase 1).** On `lg+`, `EventFacts` uses `placeOnlyOnDesktop` while date, time, price and the CTA live in `EventSidebar`. The festa block renders in the left main column right below `EventFacts` and above `EventDescription`, visible without competing with the sidebar card.
- **No other act that day (phase 1).** The block hides and only the hub link stays. This is the case for a festa published as one event.
- **Phase 2.** The festa's dates and total, and a link to the exact day.

Variant A is the full block. Variant B is a slim banner, close to today's link. I recommend A.

## Data model

```
festa          id, slug, name, city_id, kind
festa_edition  id, festa_id, season, start_date, end_date, status, updated_at, dates_locked, official_url NULL
event          ..., festa_edition_id NULL
event_festivity  event_id, festivity_slug, season_year
```

Two explicit concepts, so an event can belong to a town's winter Festa Major and a Catalonia-wide seasonal collection at once without a single-FK collision. `festa` + `festa_edition` + `event.festa_edition_id` hold town programmes (`GET /api/festes`). `event_festivity` is a many-to-many table for seasonal collections (`fires-de-nadal`, `pessebres-vivents`, `cavalcades-de-reis`, `carnaval`, future `nadal`, served by `GET /api/festivities`).

- One `festa` per town and name. "Festa Major de Llinars del Vallès" is one row.
- One `festa_edition` per season. The dates live here, so a new season is a new row and past seasons stay as they were. A season can cross the calendar year. Nadal runs from 1 November to 10 January.
- A council can announce dates before any act exists. The edition holds the dates and the hub says the programme is pending.
- `dates_locked` is set when an admin fixes the dates, so later imports leave them alone. `official_url` is filled in phase 3. Until then the hub links to the source URL of the edition's first act.

Reads:

- Hub. `GET /festes/{slug}` returns the festa, the edition the hub shows and its acts ordered by start. `?edition={id}` returns another edition, such as last year's.
- Act page. The event carries `festaSlug` and `festaEditionId`. The page reads `GET /festes/{slug}?edition={id}` for the act's own edition and takes the acts of the same day.
- Region hub and calendar. `GET /festes?place=&from=&to=` returns the editions that overlap the range.

Writes:

- The importer sends nothing new. A feed has no festa field.
- The backend derives membership on import and in a backfill: town, source and the edition's date window.
- The backend sets the edition dates from the earliest and latest act on every import. It leaves dates alone once `dates_locked` is set. No manual step per year.
- An admin can rename, merge, fix dates and assign acts.

## Critique (2026-12-04)

I audited the plan against five years of live data and the import code. The page design fits the data we have. The plan is thin on data supply, and that is what decides the 2027 season.

### Five years of data

Read-only audit of the public list endpoint. All acts with "festa major" in the title, 2022 to 2026.

| Year | Festa acts | Towns | Towns with 5+ acts | Source hosts | All events |
|---|---|---|---|---|---|
| 2022 | 0 | 0 | 0 | 0 | 12 |
| 2023 | 14 | 5 | 1 | 5 | 1,976 |
| 2024 | 1,029 | 109 | 52 | 111 | 32,768 |
| 2025 | 1,096 | 114 | 54 | 114 | 37,739 |
| 2026 | 1,331 | 139 | 63 | 173 | 51,557 |

Coverage is growing, and most of the growth came after the 2026 festa season. Terrassa, Sabadell, Manresa, Vic, Vilafranca, Rubí, Sant Boi and Cornellà got their first events between September and December 2026. So 2027 is the first season with big-town data, if their sources carry the programme.

### What a 2026 act carries (1,331 acts)

| Field | Share | Note |
|---|---|---|
| Real start time | 78% | 9% are 00:00 (all day), 13% have none |
| End time | 70% | |
| Image | 71% | |
| Category | 27% | 0% of RSS acts |
| Venue | 17% | 0% of RSS acts |

By origin. RSS has 969 acts in 98 towns, 87% with a real time, no category and no venue. MANUAL has 193 acts in 30 towns, 39% with a real time. SCRAPE has 168 acts in 23 towns, 73% with a real time. One act comes from an old migration.

Time is the axis to design around. Type and venue are not there yet.

### Big towns are a different shape

| Town | 2026 events | Source | Acts with "festa major" in the title |
|---|---|---|---|
| Tarragona | 3,306 | tarragona.cat scrape | 17. One generic event, 13 acts of two neighbourhood festes, two other towns |
| Lleida | 953 | turismedelleida.cat and paeria.cat scrape | 3. The generic event twice, one university festa |
| Mataró | 925 | culturamataro.cat scrape | 1 generic event |
| Badalona | 469 | badalona.cat scrape | 6. One act in May, two exhibitions, the August festa as one event per day |
| Reus | 411 | reus.cat scrape | 3. One generic event, one neighbourhood, Cambrils |
| Granollers | 216 | visitgranollers.com scrape | 6, none with a time |
| Girona | 575 | gencat and surtdecasa.cat | 8. Three neighbourhoods, five other towns |
| Vilanova | 79 | ccgarraf.cat, the county council | 0. The festa is "Festes de Sant Pere" |
| Terrassa, Sabadell, Manresa, Vic, Vilafranca, Sitges, Sant Cugat, Rubí, Sant Boi, Cornellà | 1 to 50 | gencat and barcelonaesmoltmes | 0. Their sources started after the season |

Four consequences.

1. The title rule misses the programme where the council has one. Badalona's May programme is in our data under "Correfoc" and "Concert de festes".
2. Regional sources file other towns' festes under the capital. Five of the eight Girona acts are from Llagostera, Albanyà, Sant Feliu de Guíxols, Aiguaviva and Canet d'Adri.
3. A big city mixes its own festa, neighbourhood festes and daily copies in one list. Tarragona's 17 acts are one generic event, 13 neighbourhood acts and two other towns.
4. Many councils publish the whole festa as one event, or one event per day. That needs its own state.

### The supply chain

- **179 feeds for 947 municipalities**, seeded in April 2026. 146 are RSS and all 146 share one config. 128 are `https://www.<town>.cat/rss/12`. A probe of 24 other council domains found one more (Cardedeu). Big towns do not use that platform.
- **No update path.** An imported item is skipped when its hash exists, so a changed time, title or date is lost, and a cancelled act stays. It never deletes either.
- **Enrichment is off.** The backend has an AI categorizer, a date extractor and a description improver. All three are off for all 179 feeds. They run before deduplication, so switching one on would pay for every feed item on every run. The date extractor reads only the stored start date and time and then overwrites the schedule, so it is not usable as written.
- **Daily copies.** 14% of acts are the whole festa copied per day, 53 title and town pairs in 29 towns.

### Runway to June 2027

The page can be ready. The data work is the critical path and has to start in January, because councils publish programmes from April.

| Track | Work | When |
|---|---|---|
| Backend, critical path | Update path, then festa tables and membership, then categories | January to March |
| Feeds | Probe every municipality for `/rss/12` and add the ones that answer. Check that gencat carries the big towns' 2027 programmes | January to April |
| Page | Phase 1, 4 to 5 days | Any time before May |
| Programme reader | Pilot on the 5 biggest towns with no programme | April |

### What this changes in the plan

| Plan item | Change |
|---|---|
| Order | Phase 2 starts first, in January. Phase 1 ships in parallel, before May. |
| Phase 1 filters | A start time of 00:00 counts as no time, like the hub rows already do. |
| Phase 1 act block | Hidden when the day has no other act, for example a festa published as one event. |
| Phase 1 hub | Says which year it shows when the new programme is not there yet. |
| Phase 2, new first item | Update path for changed feed items. |
| Phase 2, importer | Does not send `festaSlug`. The feed has no festa field. The backend derives membership. |
| Phase 2, membership | Town, source and the edition's date window. The window is seeded from the title-matched acts, then every act of that town and source inside it joins. Acts whose title names another town are left out. Test the rule on 2026 before the backfill. |
| Phase 2, backfill | Groups by town and date cluster. A big city has several neighbourhood festes in one year. |
| Phase 2, dates | Recomputed from the acts on every import. No manual step per year. |
| Phase 2, categories | Enrichment moves after deduplication, the cost is measured on a sample, then it is switched on for RSS. |
| Phase 2, reads | `GET /festes?place=&from=&to=` is a requirement at 947 towns. The 8 s sitemap budget cannot loop over all of them. |
| Not doing | Splitting a council PDF into acts stays out of the 2027 season. |

## How we solve the data problems

Five problems came out of the audit. Two of the fixes need new AI work. The daily job we need already exists.

### 1. A council changes an act after we imported it

**The problem.** Every day our importer reads every item in every council feed. When it sees an item it already has, it skips it. So a new time or date is lost, and a cancelled act stays on our site.

**The fix.** Make the importer compare instead of skip. It loads the act we already have, checks the title, the dates, the times, the description, the image and the place, and saves what is different. The feed already tells us the new values. No AI is needed here.

**Four safety rules.**

- Never overwrite a field that a person has edited. The event table has no mark for that yet, so we add one that lists the edited fields, and the edit form adds a field to the list when someone changes it. The update path still writes the other fields, so a feed correction is not lost on the rest of the act.
- Never delete an act. If an upcoming act disappears from the feed, it goes to a review list. When a person confirms a cancellation, the act disappears from listings, hubs and sitemaps. Opening `/e/<slug>` directly still shows the act with a cancelled notice and `noindex`.
- Send big changes to the review list too. That means a date that moves more than 7 days, or a title with "ajornat" or "cancel·lat" in it.
- Write down every change, so we can count them during the season.

**Why not a daily AI.** An AI that visits every council page every day would cost one page fetch and one AI call per town per day. It would find what the feed gives us for free.

### 2. We cannot tell which acts belong to the festa

**The problem.** Today an act belongs to the festa when its title contains "festa major". That misses acts like "Correfoc", and it adds other towns' festes.

**The fix, in four steps.**

1. The acts with "festa major" in the title give us the dates of each festa.
2. Every act of the town inside those dates, or within two weeks of them, is a candidate, whatever feed it comes from, so a programme act a few days before the only titled act is still seen. In big cities the untitled candidate window narrows to `[edition.start - 2d, edition.end + 2d]`, unless the title or description names the festa or its patron saint, and uncertain big-city matches go to the review list instead of joining automatically.
3. An AI answers once for each candidate: is this part of the Festa Major of this town? It reads the title, the description and the date. We save the answer, so it never decides the same act twice.
4. We drop acts whose title names another town. That cleans the Girona and Reus hubs. Those acts should also be moved to their real town.

**What to check first.** Half of the acts have a description under 80 characters, so the AI will mostly go by title and date. Test it by hand on 200 acts from 10 towns before we trust it.

### 3. The council publishes the whole festa as one event, or as a PDF

**The problem.** Some councils do not publish separate acts. We get one event, or nothing.

**The fix.** Read the council's programme page with an AI and create one act for each activity. Our importer can already read a council page with an AI and create one act per item, but pulling 30 acts out of one programme page is new work, about a week by my estimate.

**Why it is worth it.** Every act comes from the festa's own page, so membership is certain. A person still checks each town.

**How to start.** Try it on the 5 biggest towns that have no programme, after the update path is in.

### 4. A council wants to send us its programme

**The problem.** We have no way for a council to give us its festa programme.

**The fix.** Use the publish form we already have. Add a festa field and a way to enter several acts at once. The council can then fix a time itself in the edit form, and its edit wins over the import.

**The limit.** Someone has to ask the councils and check who they are. For June, aim at the 10 to 20 biggest towns that have no programme.

**A report link, already built.** `EventReportLink` opens a prefilled `mailto:` to `info@esdeveniments.cat`. Phase 1 moves it into the footer of the festa block on festa act pages, below "Veure el programa complet", keeping one link per page per `DESIGN.md`. A custom `POST /api/report` route and an admin queue wait until email volume justifies them. The link catches what no feed says.

### 5. Acts have no category

**The problem.** The AI that adds categories is switched off for every feed. It also runs before we drop the items we already have, so switching it on today would make it work on every item in every feed on every run.

**The fix.** Move it after that drop, then switch it on for the 146 RSS feeds. Type filters follow.

**What to leave off.** The AI that fills in missing dates and times is not worth switching on. Only 15 to 18% of the acts without a time have one in their text.

## Where else this applies

The same design fits any programme that lasts several days with several acts a day. Winter festa majors, Nadal, Setmana Santa and Carnaval are the obvious ones. `plans/2026-12-07-festivity-directory-hubs.md` covers the Catalonia-wide and comarca directory hubs (`/fires-de-nadal`, `/pessebres-vivents`, `/cavalcades-de-reis`, `/carnaval`, `/festes-majors`, `/festa-major/<region>`). They use a separate directory template, not the single-town hourly timetable.

General as it is:

- **Update path and categories.** They work on every event from every feed, not only festa acts.
- **Hub pattern and act block.** The day rail, the time filter, the today state and the block on the act page fit any multi-day programme.
- **Classifier and programme reader.** They work for any programme with a name and dates.

Three things change:

1. **The edition is a season.** Nadal runs from 1 November to 10 January, so one edition spans two calendar years. The data model keys an edition by its season and start date.
2. **The seed comes from a config entry.** Festa major seeds on the title. Nadal, Reis and Carnaval already have terms and title patterns in `config/festivities.ts`. Setmana Santa has none yet. Membership reads its seed from that config.
3. **The URLs stay per festivity.** A town hub for every festivity would make hundreds of thin pages. Nadal and Carnaval keep one page for all Catalonia, as today. Only festa major gets town hubs.

Two content differences to expect:

- Nadal has many acts that run for days and many with no time. The time filter matters less there, and the "També" line matters more.
- Setmana Santa is mostly processions, so the place is a route.

## Plan

### Phase 0. Backend ordering fix (about 2 hours)

Fix esdeveniments-backend#63. Add an `ORDER BY` with an `id` tiebreaker to the `from`/`to` branch in `EventSpecification.from()`. Phase 1 does not wait for it. `fetchAllEventPagesExternal` already works around #63 by splitting a range into day windows that fit one page, and the hub and the act block read through it.

### Phase 1. Frontend only (4 days)

No backend change and no new API route. Membership stays the title match.

1. **Day ids and rail** in `components/ui/festaMajor/FestaMajorProgramme.tsx`. One id per day and edition, `festa-<key>-<YYYY-MM-DD>`, because the programme renders twice on a town hub. The rail is server-rendered from `today`, the festa day of the current time. One client leaf does scroll-spy and the hash fallback. Phase 1 removes the top 3:2 `cover` block and its `<ImagePreload>` at every width (`FestaMajorPageView.tsx:100-113`, removed rather than CSS-hidden, so phones never fire a wasted high-priority preload), puts `SponsorBannerSlot` above the rail so it scrolls away, and on desktop sticks the rails at `nav:top-14` (56 px) with matching `scroll-mt`. Breadcrumbs: `lib/seo/festa-major.ts` builds the full trail for JSON-LD `BreadcrumbList`; `FestaMajorPageView.tsx:72` currently passes the full array to `SitemapBreadcrumb`, and Phase 1 changes it to `breadcrumbs.slice(0, -1)` so visual breadcrumbs end at the parent. On towns with 2+ editions only the main or active edition gets the rail; the rest stay anchor-linked via `FestaMajorFestaList`.
2. **Festa day and long acts.** `groupByDay` groups by festa day, 06:00 to 05:59, and sorts by minutes since 06:00 with acts that have no time last. An act stored at 00:00 stays on its calendar date (the workaround esdeveniments-backend#93 retires with an explicit `allDay` flag and `timeZone`). An act that runs for two or more days shows once with its range, and every day it covers gets a "També" line. A day is covered when the act's window touches that festa day, so an act that ends at 00:00 has no line on its last day.
3. **Today state** on the server with `computeTemporalStatus`. `mutePast` already dims past days. "En curs" only when the end time is known. An act that started with no end time gets "ja ha començat" and is not dimmed.
4. **Time-of-day filter.** `data-slot` on each server-rendered row, one client leaf, CSS hides the rows that do not match. A start time of 00:00 has no slot, the way `formatEventTimeDisplay` already treats it.
5. **Act page block inside `EventPageBody`.** Wrap the same-day read in its own `"use cache"` helper `getFestaDayActs(place, festaDay)` (`cacheLife` 1 hour, `cacheTag(eventsTag, placeTag(place))`), calling `fetchAllEventPagesExternal({ place, term: FESTA_MAJOR_TERM, from: festaDay, to: addDaysYmd(festaDay, 1) }, { maxRequests: 3, timeout: 2000 })` inside `reportCachedReadFailure`. Errors are reported to Sentry, are not cached, and never touch `markEventReadFailed`. `EventPageBody` calls it inside a `try/catch`, guarded by `isFestaMajorTitle(event.title)` and adding `cacheTag(placeTag(citySlug))` so a place purge refreshes the block. On `null`, a thrown error, a timeout, `complete: false`, or no other act on that festa day, the body renders the `FestaMajorHubLink` fallback: a failure on this read never fails the cached `EventPageBody`. A request-time `<Suspense>` slot above `EventDescription` would expand from a 36 px fallback to ~350 px and cause above-the-fold CLS on `/e/[eventId]`, which `DESIGN.md` forbids, so the block is part of the cached body instead. It **replaces** the existing `FestaMajorHubLink` inside `EventHeader` (`app/[locale]/e/[eventId]/page.tsx:573-575`), so the hub link never appears twice. On desktop (`lg+`), `EventFacts` uses `placeOnlyOnDesktop` and the block renders in the left main column right below `EventFacts` and above `EventDescription`. The read covers the act's festa day and the next calendar day, keeps the acts whose festa day is the same, then runs `groupEditions(acts, townLabel)` and keeps only the edition containing the current act before picking the 2 before and 3 after, so two overlapping named festes in the same town never mix acts. When the current act is missing or alone in its edition, the block falls back to `FestaMajorHubLink`. In phase 2 the act reads its own `festa_edition_id` directly instead. Keying the helper by `(place, festaDay)` means the ~30 acts and 3 locales of one festa day share a single backend read, and worst-case added latency on a cold body miss is up to ~4 s (two sequential batches at a 2,000 ms per-request timeout, since `timeout: 2000` applies per request and a 2-day window that overflows one page runs a second batch in `events-external.ts:179-198`), well inside the 10 s uptime check. The block shows at most 5 acts, 2 before and 3 after the current one. In phase 1 it lists only the acts the title match finds, the same limit as the hub, so it does not show a count for the day.
6. **Text** in `messages/{ca,es,en}.json`. New client text goes through `lib/i18n/client-namespaces.ts`, which `test/i18n-client-namespaces.test.ts` checks. Two data fixes come with it. `toFestaMajorAct` in `utils/festa-major.ts` drops `event.url` even though `EventSummaryResponseDTO` carries it, so phase 1 adds an optional `url` to `FestaMajorAct` to power the council link on past editions (and phase 2's fallback before `official_url` exists). Update `previousYearNotice` in `messages/{ca,es,en}.json` and `lib/seo/festa-major.ts` so a past year states the year without claiming the next programme is unpublished.
7. **Report a change.** Render the existing `EventReportLink` in the footer of the festa block, right below "Veure el programa complet", keeping one link per page per `DESIGN.md` and suppressing the bottom duplicate at `page.tsx:665` when the block renders. No `POST /api/report` route and no `PUBLIC_API_EXACT_PATHS` change in phase 1. A report route is a phase 3 upgrade only if `mailto:` volume grows.

### Phase 2. Data supply in the backend (about 2 weeks, start in January)

This is the critical path for the 2027 season. Phase 1 does not wait for it.

1. **Update path for changed feed items (2 to 3 days).** On import, find the stored event by source and source URL. Compare title, dates, times, description, image and place. Update the fields that changed. Four rules. Never overwrite a field a person edited, which needs a new per-field mark set by the edit flow. Never delete. Send a date that moves more than 7 days, a title with "ajornat" or "cancel·lat", and an upcoming act that vanished from the feed to a review list. Add a DB migration for `event.cancelled`, a boolean that defaults to false. Include the flag in the event detail DTO. Filter cancelled acts out of the queries for listings, hubs and sitemaps. Confirming a cancellation sets the flag and keeps the row. The direct event page at `/e/<slug>` shows a cancelled notice and sends `noindex`; `app/[locale]/e/[eventId]/page.tsx:205` currently calls `notFound()` when `event.title === "CANCELLED"`, so that branch must change too. Clear the flag when the feed restores the act or an admin reverses the cancellation. Log every change. After an import change, a confirmed cancellation or a restore, call `/api/revalidate` to purge and revalidate the affected place pages, event pages and sitemaps. Include both the old and new place and event URLs if they changed. Limit purges to 5 requests per minute. The current `events` branch of `/api/revalidate` (`app/api/revalidate/route.ts`) purges event and place pages but not sitemap responses, so phase 2 extends `/api/revalidate` (or adds a dedicated sitemap CDN tag or URL purge) to invalidate affected sitemap responses on confirmed cancellations and restores. Flag same source, same title and same day as a possible duplicate, across the sources of the town. The review list has a "refresh from source" action that clears the edited fields.
2. **Festa tables and membership (about 5 days).** A Flyway migration with the two festa tables, `festa_edition_id` on `event`, and the `event_festivity (event_id, festivity_slug, season_year)` many-to-many table for the seasonal collections. `Festa` entity, repository, `FestaController`, DTOs and mapper. `festaSlug`, `festaEditionId`, `festaName`, `festaStartDate`, `festaEndDate` on both event DTOs. `GET /api/festes/{slug}?edition=`, `GET /api/festes?place=&from=&to=`, a `festa` filter on `GET /events`, and `GET /api/festivities` for the seasonal collections. Membership is derived in the backend. Seed the edition window from the title-matched acts of the town, plus a curated seed list of the ~50 biggest Catalan cities with canonical festa names, aliases and typical month windows (Barcelona La Mercè, Mataró Les Santes, Tarragona Santa Tecla, Girona Fires de Sant Narcís, Badalona Festes de Maig, Vilanova Festes de Sant Pere, Olot Festes del Tura, Sitges Sant Bartomeu, and so on), so major cities do not depend on "festa major" appearing in titles. Every act of the town that starts inside the window or within 14 days of it is a candidate, whatever its source, so a programme act a few days from the only titled act is still seen. In big cities the untitled candidate window narrows to `[edition.start - 2d, edition.end + 2d]`, unless the title or description names the festa or its patron saint, and uncertain big-city matches go to the review list instead of auto-including. An LLM classifier answers once per candidate using title, description, date, source and place. Store the answer with a fingerprint of those five inputs and rerun the classifier when any changes. If the place changes, clear `festa_edition_id` before checking membership in the new town, even if nothing else changed. Leave out acts whose title names another town, and re-file them to their real town. The classifier returns the edition, not only yes or no. On small towns, where the whole agenda is small, it includes uncertain acts because a missing act is worse than an extra one; on big cities, it sends uncertain acts to the review list instead of auto-including them. Small-town editions use a 3-day margin and split on gaps over 14 days; big-city untitled candidates use the tighter `[edition.start - 2d, edition.end + 2d]` window and send uncertain matches to the review list. Test the rule and the classifier by hand on 200 acts from 10 towns before the backfill, and count the candidates per town, because a big town's agenda can be large.
3. **Categories (2 days plus a cost check).** Move enrichment after deduplication, so only new events are enriched. Run the categorizer on a sample of RSS acts and measure the cost. Then switch `categorizationEnabled` on for the 146 RSS feeds and backfill the festa acts. Leave the date extractor off.
4. **Backfill.** One script that creates festes and editions from the existing acts, by town and date cluster. Start with the 63 towns that have 5 or more acts and review them by hand.
5. **Frontend.** `lib/api/festes-external.ts` and `lib/api/festes.ts`. Switch every call site: the town and region hubs, the calendar, the act block, `isFestaMajorTitle` on the event page, `festaMajorHubPathsFor` for IndexNow, the sitemap and `checkExpiredFestaAct`. The backfill keeps the title-derived key of each existing edition as an alias, so old `#festa-<key>` links from the calendar and from shared pages still land on their section. New editions use the backend slug. Add a festa field and multi-act entry to `/publica`. The proxy keeps a generic festa event page indexed when its hub has fewer than 5 acts. A town that passed the 5-act gate in the last two years stays indexed. The hub switches to a new edition only when it starts within four months or has already started. A council account can claim its festa, which assigns the edition's acts to it. Festa claims from `/publica` need a verified account or a manual check.
6. **CDN.** When a festa changes, purge `place:<slug>` and the affected `event:<slug>` tags.
7. **Delete the title reader** one release after the backfill.

### Programme reader pilot (about a week, after phase 2 item 1)

Read one council programme page with an LLM and create one act per activity, on the 5 biggest towns that have no programme. A person checks each town. It accepts a time only when the page text has it. This is the only automated way to get a real programme where the council publishes one event or a PDF.

### Feeds (ops, January to April)

1. Probe every municipality domain for `https://www.<domain>/rss/12`, the platform 128 of the 179 feeds use. Add the ones that answer through the admin API, with the shared config.
2. Check in February whether gencat and barcelonaesmoltmes carry the 2027 festa programmes of the big towns that only have those sources.
3. Where a council publishes one generic event, keep its dates and its source link. Do not split PDFs before the season.
4. Ask the 10 to 20 biggest towns with no programme to use the publish form. Check who they are before giving them ownership.
5. A source with upcoming acts that has not imported in 24 h raises an alert.

### Phase 3. Better act data (after phase 2)

Each item makes the page more useful. None blocks phase 1 or 2.

- Type pills and type filters, once categories exist (phase 2, item 3).
- Price in the list DTO. Then a "Gratuït" filter and price on the row.
- The list DTO's `updatedAt`, filled by the backend, or `festa_edition.updated_at`. Then "Actualitzada el ...".
- A venue field, or coordinates per act. Then a venue map.
- Poster and official programme URL on the festa.
- Image storage on import (#64).
- Splitting a council programme into acts (#542). Needs a labelled set first.
- Saved acts. Hearts on rows (the title becomes the link, the button a sibling) and "Els meus actes". This hydrates up to 100 buttons on a page that ships no JS today, so it waits.
- Key acts ("No t'ho perdis"). Desktop only, or after the first day on a phone.
- An admin page to rename, merge and fix festes.

## Not doing

- **One page per day.** The URL would multiply by 13 days per town, and Google says one page with a section per day is fine.
- **Pages per named festa.** They stay sections of the town hub (`docs/growth/festivity-hubs-research-2026-11.md`).
- **`subEvent` and `superEvent` markup.** Google documents neither.
- **`llms.txt` changes.** Google says it does not use them.
- **A "Gratuït" filter.** The list DTO has no price yet.
- **Type filters and type pills in phase 1.** Only 27% of festa acts have a category, and none from the RSS feeds. They come back with phase 2, item 3.
- **A FAQ block on the hub.** The header already states the dates and the count.

## Risks

| Risk | Handling |
|---|---|
| The act block adds a read to the most visited page | One read per `(place, festaDay)`, 1 to 3 requests, through `getFestaDayActs`, a `"use cache"` helper shared by every act and locale of that festa day. Today's link is the fallback. |
| The block read fails or times out | `EventPageBody` calls `getFestaDayActs` in a `try/catch` and renders `FestaMajorHubLink` on `null`, error, timeout, or `complete: false`. `reportCachedReadFailure` reports to Sentry without caching the failure and never touches `markEventReadFailed`. Added latency on a cold body miss is bounded to ~4 s (two sequential batches at a 2,000 ms per-request timeout), inside the 10 s uptime check. |
| The block read lands in the cached event body | Zero CLS and zero request-time hop on cache hits. A transient `complete: false` fallback lasts until `EVENT_PAGE_CACHE_LIFE` expires or `place:<slug>` revalidates. |
| Day ids collide | The id carries the festa key and the date. |
| A deep link points at a day the hub does not show | The client leaf falls back to `#programa`. Phase 1 links to `#programa` anyway. |
| New cache entries | The hub stays town by year. Days are fragments. Filters do not touch the URL. |
| Title match misses acts and adds false ones | Same limit as today. Phase 2 removes it. |
| A council changes an act after import | Phase 2, item 1 updates it. Until then the act page links to the official source. |
| A council publishes the whole festa as one event | The hub stays out of the index and shows one card with the dates and the official link. |
| The 2027 programmes arrive late | The hub shows the year it has and links to the council. It does not say the new programme is not published. |
| Backfill groups a festa wrongly | Review the 63 towns by hand. Fix with a script until the admin page exists. |
| A calendar day has more than 100 acts | The read makes one request for the range and one per day, and a page holds 100 acts. Past that it reports `complete: false` and the block shows the hub link, as today. |
| An act starts after midnight and lands on the next day | Phase 1, item 2 groups by festa day. 23 acts in 2026 start between 00:00 and 05:59. |
| An act runs for several days and shows only on its first day | Phase 1, item 2 adds a "També" line under each day it covers. 220 acts in 2026 run for days. |
| An act that ends at 00:00 has no "També" line on its last day, although its range names that day | Phase 1, item 2 compares the act's window with the festa day. "Catifa per a Sant Anastasi" (Badalona, 10 to 17 May) is one. |
| "En curs" shows for 24 h on an act with no end time | Phase 1, item 3 marks "En curs" only with a known end time and shows "ja ha començat" otherwise. 30% of acts have no end time. |
| The act block lists every act of a busy day | Phase 1, item 5 caps the block at 5 acts with a link to the day. |
| The site is not told when an import changes an act | Phase 2, item 1 calls the revalidate endpoint. Without it a changed time stays wrong for up to about 1.5 h, because the hub cache is 1 h and the CDN 30 min. |
| A council moves an act to a new page and we get two acts | Phase 2, item 1 flags same source, same title and same day. The fingerprint is source plus link, so a new link is a new act. |
| The same act comes from two sources | The same duplicate check runs across the sources of the town. "Festa Major de Lleida" is already in the data twice. |
| A feed goes quiet during the season | A source with upcoming acts that has not imported in 24 h raises an alert. |
| A feed glitch looks like mass cancellation | The vanished-act rule fires only after three runs in a row, and only when the run found items. |
| A person fixes an act and the council never does | The review list has a "refresh from source" action. |
| A town has several festes in one year | Phase 2, item 4 groups by date cluster. The hub gives the rail to the current or next edition and shows the others as cards. Llinars has four more in 2026. |
| Neighbourhood festes in a big city | The classifier returns the edition. Tarragona has 13 acts from two neighbourhood festes, each titled with the festa name and then the act. |
| Prefesta acts stretch the window | Small-town editions use a 3-day margin and split on gaps over 14 days; big-city untitled candidates use `[edition.start - 2d, edition.end + 2d]` and go to the review list when uncertain. |
| The classifier says "no" to a real act | On small towns it includes uncertain acts because a missing act is worse than an extra one; on big cities uncertain matches go to the review list. |
| The generic festa page redirects to a hub that is not indexed | Phase 2, item 5 keeps the generic event page indexed when its hub has fewer than 5 acts. |
| A hub flips in and out of the index | Phase 2, item 5 keeps a town indexed once it has passed the gate in the last two years. |
| Next year's programme arrives early | Phase 2, item 5 switches year only when the new edition starts within four months or has already started. |
| `/publica` requires sign-in but does not verify council accounts | Festa claims need a verified account or a manual check before they join a hub. |
| A council cannot edit the acts we imported | A claim step assigns the edition's acts to the council account. `/edita` is owner-only. |
| The programme reader invents a time | It accepts a time only when the page text has it. |
| A council asks us to remove its programme | The "Avisa'ns" form is also the contact and opt-out channel. |
| Adding hundreds of feeds at once | Onboard in batches and watch the import summary. |

## Verify

- Unit tests for day ids, festa day (an act at 01:30 lands on the previous day), the long-act line, today state, time-of-day slots and the day read.
- `yarn lint && yarn typecheck && yarn test && yarn i18n:check`.
- `yarn build` with `--debug-prerender` clean.
- The event page still resumes from the cached body with the new slot.
- A proxy regression test for the 301 on expired festa acts.
- `verify-que-fer` on a local build with `API_URL=https://www.esdeveniments.cat/api` for the hub. Opening act pages against prod adds one visit each, so open a handful.
- The hub HTML has every act and every day id with JavaScript off.
- Screenshots at 390 px and 1280 px.

## Measure

- Search Console impressions and position for "programa festa major" queries (821 impressions, position 16.6) and clicks on `/festa-major/` pages. The 42-click baseline is too small to detect a change on its own.
- In GA4, count sessions that start on a festa act and then open the hub. Keep `festa_major_hub_click` on the block's link.
- Share of hub visitors who use a filter.

Data, every week in season:

- Share of festa acts with a real start time, per edition.
- Number of acts the update path changed, and how late.
- Number of towns with a festa edition, and with 5 or more acts.
- Sources with upcoming acts that have not imported in 24 h.

## Decisions locked

1. Hub variant A, one scroll, locked.
2. Act block variant A, full, locked.
3. The act block computes inside `EventPageBody` in phase 1 through the cached `getFestaDayActs(place, festaDay)` helper, zero CLS, `FestaMajorHubLink` as the fallback on any failure, the duplicate link removed from `EventHeader`.
4. `EventReportLink` lives in the footer of the festa block, below "Veure el programa complet". One link per page.
5. Phase 2 ships the unified backend model starting in January: `festa` + `festa_edition` for town programmes and `event_festivity` for seasonal collections, plus the update path, the top-50 city seed list and the `[start - 2d, end + 2d]` big-city candidate window with a review list.
6. Saved acts and key acts stay in phase 3.
