# Festivity directory hubs plan (2026-12-07)

## Decision

Build one shared Directory Hub UI on top of the existing view-models `FestivityPageData`, `FestaMajorCalendar` and `FestaMajorPageData`. It covers all 6 routes: `/fires-de-nadal`, `/pessebres-vivents`, `/cavalcades-de-reis`, `/carnaval`, `/festes-majors` and `/festa-major/<region>`.

No backend work now. The pages keep reading `lib/api/festivities.ts` and `lib/api/festes-majors.ts`. When the backend ships real festivity and festa endpoints, the swap happens inside those two readers and changes zero UI.

The single-town festa programme (day rail, time filters, act block) is a different template and is covered in `plans/2026-12-04-festa-major-page.md`. These hubs are directories of towns and editions, not hourly timetables.

Wireframes: `plans/2026-12-07-festivity-directory-wireframes.html`. Serve the folder with `python3 -m http.server 8765 --directory plans` and open `http://localhost:8765/2026-12-07-festivity-directory-wireframes.html`. They are a throwaway sketch for deciding the design.

## Why

- GA4 Spain, 2026-11-07 to 2026-12-06. Weekly landing sessions on the festivity hubs grew from 23 (Nov 9 to 15) to 53 (Nov 30 to Dec 6), about 5% of the 1,066 total Spain sessions that week, with 42 of 53 engaged (79%).
- Landing sessions by hub, all locales: `/fires-de-nadal` 43, `/carnaval` 37, `/pessebres-vivents` 32, `/festa-major/<town>` about 45 (winter towns: Malgrat 18, Tona 8, Lluçà 4), `/festes-majors` 5, `/cavalcades-de-reis` 2.
- Search Console, 2026-11-07 to 2026-12-05. `/fires-de-nadal` plus es/en: 25 clicks, 926 impressions, position 6.7 to 8.8. `/pessebres-vivents` plus es: 21 clicks, 757 impressions, position 8.0 to 8.3. `/carnaval` plus es/en: 12 clicks, 1,983 impressions, position 8.2 to 13.6. `/cavalcades-de-reis` plus es/en: 3 clicks, 506 impressions, position 6.2 to 9.7. `/festes-majors` plus es: 8 clicks, 428 impressions, position 16.2 to 21.9. The pages rank and the click-through is weak.
- Live prod on 2026-12-07. `/fires-de-nadal`: 88 towns announced, about 81 upcoming cards, 23 pending, 35 past. `/pessebres-vivents`: 50 towns announced, 55 upcoming cards, 13 pending, 8 past. Live API `term=pessebre`: 34 of 50 (68%) run several days and 35 of 50 (70%) have a 00:00 or missing start time. `/cavalcades-de-reis`: 19 towns announced, 49 pending. `/festes-majors`: 154+ towns in one vertical column.
- Cold-cache origin hits on `/festes-majors`, `/fires-de-nadal` and `/cavalcades-de-reis` timed out past 10 s before Cloudflare cached them, then answered in 0.15 to 0.19 s on HIT. `lib/api/festes-majors.ts` and `lib/api/festivities.ts` fan out up to 180 to 300 backend requests per cache rebuild.
- `term=nadal` (Dec 2026 to Jan 2027) returns 768 noisy events (workshops, concerts, fairs, parcs). `term=festa major` (Dec 2026 to Feb 2027) returns only 23 events. The seasonal terms work only because each festivity type picks its own terms and window in `config/festivities.ts`.

## What is wrong today

Audited against `DESIGN.md` on 2026-12-07.

1. `FestivityPageView` renders `SitemapLayout` with `header className="stack gap-2 text-center"`. The centred header breaks "One left edge".
2. Every upcoming card is dumped in one `EventCardList` with no way to filter. 55 to 81 cards of mixed comarques and weekends. No comarca, no weekend, no town search.
3. `app/[locale]/festes-majors/page.tsx` already renders `FestaMajorChips` for the months, indexable `/festa-major/<region>` links, and `thisWeekend` and 14-day `upcoming` lists. But every list stacks 154+ towns in a single column of 56 px rows (`FestaMajorTownList.tsx`). No sticky month rail, no in-page comarca filter, no town search.
4. `FestivityActList` renders the full past list uncollapsed. `/fires-de-nadal` today shows 35 past rows under the upcoming ones.
5. Towns announce early and the pending list sits between upcoming and past with no visual difference.

## The page design

Semantic classes only. Zero `gray-*`. Cards are a hairline border with no shadow. 44 px touch targets on coarse pointers. Inputs pinned to 16 px against iOS zoom.

### Shared `HubHeader`

- Left-aligned. `getFestivityCopy` in `lib/seo/festivity.ts` builds the full `breadcrumbs` trail for the 4 seasonal hubs, `app/[locale]/festes-majors/page.tsx` builds it for `/festes-majors`, and `lib/seo/festa-major.ts` builds it for `/festa-major/<region>`. Today all three pass the full trail to `SitemapBreadcrumb`, so PR 1 and PR 2 update them to pass `breadcrumbs.slice(0, -1)` to visual `SitemapBreadcrumb` while keeping the full trail in JSON-LD `BreadcrumbList`. Visual breadcrumbs end at the parent per `DESIGN.md`, matching `app/[locale]/e/[eventId]/page.tsx:514-531`.
- `heading-1` title, `body-large` lead, then an inline live stat line: "88 pobles · N aquest cap de setmana" built from the view-model counts.
- Replaces the centred `text-center` header in `FestivityPageView` and the festes-majors header.

### Shared `DirectoryFilterBar` (`"use client"`)

- Zero `searchParams`, zero URL mutations. Every filter is an attribute toggle on the wrapper, so the page keeps exactly 1 CDN cache entry.
- Seasonal hubs (`/fires-de-nadal`, `/pessebres-vivents`, `/cavalcades-de-reis`, `/carnaval`):
  - `Quan`: two pills only, `Totes` and `Aquest cap de setmana`. `FestivityPageData.upcoming` holds raw `EventSummaryResponseDTO` items whose `endDate` is `null` for single-day events (`types/api/event.ts:49`), so `isThisWeekend` first normalizes `effectiveEnd = endDate && endDate >= startDate ? endDate : startDate` (matching `toFestaMajorAct`), then checks date-range overlap (`startDate <= weekendUntil && effectiveEnd >= weekendFrom`), so a multi-day event such as a pessebre running 13 Dec to 10 Jan still matches. `weekend()` in `lib/dates.ts` takes no arguments and reads its own clock, so we add a pure `weekendFor(today: string)` helper (or a `weekend(today)` overload) fed by the reader's `today`; `isThisWeekend` and the page share one clock and unit tests can fix the date deterministically. The pills hide when `upcoming.length === 0`.
  - `Comarca`: a native `<select>` everywhere, phone and desktop, because it scales to 42 comarques and keeps the code simple. Options are built from the union of regions across `upcoming`, `pending` and `past`, so towns only present in `pending` or `past` (Girona, Reus) are reachable by comarca.
  - Town quick-search: 16 px input, accent-insensitive match on the town name. It sits non-sticky right above the sticky bar.
  - Mobile sticky chrome is one row of about 48 px holding `Quan` plus the `Comarca` `<select>`. `SponsorBannerSlot` sits above the controls and scrolls away cleanly. On desktop the sticky bar uses `nav:top-14` (56 px) to clear the sticky navbar in `NavbarClient.tsx`, with matching `scroll-mt` on month anchors.
  - An optional `getItemProps` prop on `List` (`components/ui/list/index.tsx`) and `EventCardList` (`components/ui/card/EventCardList.tsx`) puts `data-region`, `data-weekend`, `data-search` and `hidden` directly on the `<li>` grid item. No inner wrappers, so filtering leaves no blank grid holes.
  - `EventSummaryResponseDTO.region` is optional (`types/api/event.ts`). Regionless items render `data-region=""`, stay visible under "Totes les comarques", and produce no blank `<option>` entries.
  - Search and comarca apply across `upcoming`, `pending` and `past`. A match in `pending` or `past` stays visible when `upcoming` has none, the `past` `<details>` auto-opens, and an inline note says where the matches are. The global empty state plus "Treu els filtres" shows only when all three sections have 0 matches. `Quan` never filters `pending` or `past`.
- `/festes-majors` and `/festa-major/<region>`:
  - "Aquest cap de setmana" / "Aquests dies" spotlight cards at the top, from the same view-model.
  - A sticky month rail (`Gen` … `Des` with town counts) that jumps to `#mes-MM`. When comarca or town search filters are active, the rail updates its counts to the visible towns and hides months with 0 matches.
  - The same Comarca `<select>` (omitted on region hubs) and town search.
  - A responsive 1/2/3-column `FestaMajorTownGrid` replaces the one-column `FestaMajorTownList`, grouped by month.
  - Town cards keep the "dates del YYYY" indicator on `!town.isCurrentYear`, matching `FestaMajorTownList.tsx`, so last-year dates never look confirmed for the current year.
  - Crawlable `<a href="/festa-major/<region>">` links stay in the SSR HTML inside a compact "Festes majors per comarca" link grid below the calendar on the Catalunya scope. Selecting a comarca in the `<select>` reveals an inline "Veure pàgina de <Comarca>" link next to the count, gated by the same `listRegions` eligibility rule (`>= 2` indexable towns, `MIN_INDEXABLE_REGION_TOWNS` in `utils/festa-major-calendar.ts`) as the SSR grid and the sitemap, so a 1-town comarca never links to a `noindex` thin region hub.
- Secondary sections stay full SSR HTML for SEO. `Ja han passat` folds into `<details className="details-animated">` per `DESIGN.md`, closed by default and open automatically when `upcoming.length === 0 && pending.length === 0`. `Pendents de confirmar` becomes a compact 2 or 3-column grid of small rows.

## Backend handoff boundary

The pages keep the current view-models.

- Seasonal hubs read `FestivityPageData` (`upcoming`, `past`, `pending`, `towns`) from `fetchFestivityPage` in `lib/api/festivities.ts`.
- `/festes-majors` reads `FestaMajorCalendar` from `fetchFestaMajorCalendar`; `/festa-major/<region>` reads `FestaMajorPageData` from `fetchFestaMajorPage`, both in `lib/api/festes-majors.ts`.

Two lightweight fields are derived server-side from the existing `EventSummaryResponseDTO`, no DTO change needed:

- `isThisWeekend`, computed with a pure `weekendFor(today: string)` helper in `lib/dates.ts` fed by the reader's `today`, so the server and the filter share one clock.
- `regionSlug`/`regionName` on the card wrappers, from the event's existing place fields.

The backend keeps two explicit concepts. Town programmes live on `festa` + `festa_edition` + `event.festa_edition_id`, served by `GET /api/festes`. Catalonia-wide seasonal collections (`fires-de-nadal`, `pessebres-vivents`, `cavalcades-de-reis`, `carnaval`, future `nadal`) live in a many-to-many `event_festivity` table, served by `GET /api/festivities`. An event can belong to a town's winter Festa Major and a seasonal collection at once.

When the backend ships `GET /api/festes` and `GET /api/festivities`, only the two readers change. The 180 to 300-request fan-out dies inside `fetchAllEventPagesExternal` and the UI does not move. `/nadal` stays deferred until the backend owns `event_festivity`, since `term=nadal` returns 768 noisy events.

Not doing:

- No `/nadal` hub. `term=nadal` returns 768 noisy events, so a Nadal directory needs backend term work first. No frontend regexes to fake it.
- No new endpoints that fake backend data.
- No new `searchParams` anywhere on these routes.
- No second brand colour.

## Phased plan

Two small PRs, about 2.5 days total.

1. **PR 1, seasonal hubs (about 1.5 days).** `HubHeader` + `DirectoryFilterBar` on the four festivity pages. `Ja han passat` folds into `details-animated`. `Pendents de confirmar` becomes a compact grid. Ship one Comarca variant per the decision below.
2. **PR 2, festes majors (about 1 day).** Same header and bar on `/festes-majors` and `/festa-major/<region>`, plus spotlight cards, the sticky month rail and `FestaMajorTownGrid` replacing `FestaMajorTownList`. `/festa-major/<region>` and `/festa-major/<town>` share one route, `app/[locale]/festa-major/[place]/page.tsx`, and one component, `FestaMajorPageView.tsx`, which branches on `data.region` vs `data.town`. PR 2 replaces only the `data.region` branch (`FestaMajorPageView.tsx:151-158`) with the shared Directory Hub (`HubHeader`, `DirectoryFilterBar` without the Comarca `<select>`, month rail, `FestaMajorTownGrid`) and leaves the `data.town` timetable branch untouched.

## Risks

| Risk | Handling |
|---|---|
| SEO content lost in `<details>` | `Ja han passat` keeps full SSR HTML inside the element; it collapses visually, not in the markup. |
| Client filtering looks like thin content | Filters only hide or show SSR rows. Zero `searchParams`, so no extra cache entries and no filter URLs to index. |
| `cacheComponents` determinism | `isThisWeekend` derives from the `today` the readers already produce after `connection()`, passed into `weekendFor(today)` rather than a clock-reading `weekend()`; the filter bar itself is a client leaf. |
| iOS auto-zoom | The search input is pinned to 16 px. |
| Sticky bar eats the phone viewport | One sticky row of about 48 px for `Quan` plus `Comarca`. The 16 px search input is non-sticky above it; measure at 390 px in `verify-que-fer`. |
| Filter hides matches in `pending` or `past` | Search and comarca apply to all three sections. `past` auto-opens on a match; the global empty state shows only when all three are empty. |
| Desktop sticky bar slips under the navbar | `nav:top-14` (56 px) offset plus matching `scroll-mt` on anchors. |
| SEO internal links lost on `/festes-majors` | The "Festes majors per comarca" link grid stays crawlable SSR HTML, and the `<select>` reveals a "Veure pàgina de <Comarca>" link. |
| Grid filtering leaves blank holes | `getItemProps` puts `hidden` on the `<li>` itself. |
| Regionless events vanish under a comarca filter | `data-region=""` keeps them visible under "Totes les comarques". |
| Empty filter state | Live count plus a "Treu els filtres" reset; the empty state never links out. |
| Cold-cache rebuild budget | Unchanged by this plan. The 180 to 300-request fan-out stays in the readers until the backend endpoints exist. |

## Verify

- Unit tests for `isThisWeekend` date-range overlap on single-day (`endDate: null`, normalized via `effectiveEnd`) and multi-day events, the accent-insensitive town match, the `listRegions` gate on the inline comarca link (a 1-town comarca filters but shows no "Veure pàgina de" link), cross-section search (`pending` and `past` matches, `past` auto-open), regionless events, comarca options built from the union of `upcoming`, `pending` and `past`, month-rail counts updating and empty months hiding under an active filter, and the empty-filter reset.
- `yarn lint && yarn typecheck && yarn test && yarn i18n:check`.
- `yarn build --debug-prerender` clean.
- With JavaScript off, the SSR HTML still lists every card and every pending or past row.
- `verify-que-fer` at 390 px and 1280 px on `/fires-de-nadal`, `/pessebres-vivents` and `/festes-majors`.

## Measure

- GA4: filter engagement (share of hub sessions that touch `Quan` or `Comarca`), and click-through from hub to event or town pages.
- Search Console: CTR on the 6 routes against the December baselines above (`/festes-majors` at position 16.2 to 21.9 has the most to gain).

## Decisions locked

1. Comarca filter: Variant A (`<select>`) everywhere, phone and desktop. It scales to 42 comarques and keeps the code simple.
2. `Quan` pills: `Totes` and `Aquest cap de setmana` only. No "Properes". `isThisWeekend` is a date-range overlap so multi-day events match.
3. `Ja han passat` folded in `details-animated` by default. It opens automatically when `upcoming` and `pending` are both empty, and when a search or comarca filter matches only past rows.
4. Town search ships in PR 1. It is the same input everywhere.
5. `/nadal` stays deferred until the backend owns the `event_festivity` table.
6. Mobile sticky chrome is one row. The town search sits non-sticky above it and `SponsorBannerSlot` scrolls away above the controls.
