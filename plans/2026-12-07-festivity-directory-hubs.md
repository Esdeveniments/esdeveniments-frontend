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
3. `FestaMajorTownList.tsx` stacks 154+ towns in a single column of 56 px `border-b` rows. No month rail, no comarca filter, no search.
4. `FestivityActList` renders the full past list uncollapsed. `/fires-de-nadal` today shows 35 past rows under the upcoming ones.
5. Towns announce early and the pending list sits between upcoming and past with no visual difference.

## The page design

Semantic classes only. Zero `gray-*`. Cards are a hairline border with no shadow. 44 px touch targets on coarse pointers. Inputs pinned to 16 px against iOS zoom.

### Shared `HubHeader`

- Left-aligned. Breadcrumbs via `SitemapBreadcrumb`, ending at the parent.
- `heading-1` title, `body-large` lead, then an inline live stat line: "88 pobles · N aquest cap de setmana" built from the view-model counts.
- Replaces the centred `text-center` header in `FestivityPageView` and the festes-majors header.

### Shared `DirectoryFilterBar` (`"use client"`)

- Zero `searchParams`, zero URL mutations. Every filter is an attribute toggle on the wrapper, so the page keeps exactly 1 CDN cache entry.
- Seasonal hubs (`/fires-de-nadal`, `/pessebres-vivents`, `/cavalcades-de-reis`, `/carnaval`):
  - `Quan`: `Tots` / `Aquest cap de setmana` / `Properes`.
  - `Comarca`: Variant A is a native `<select>`, Variant B is scrollable chips with per-comarca counts.
  - Town quick-search: 16 px input, accent-insensitive match on the town name.
  - Existing `EventCardList` items are wrapped with `data-region`, `data-weekend` and `data-search`. The bar hides what does not match and shows a live count, "Mostrant X de 19". An empty result offers "Treu els filtres" to reset.
- `/festes-majors` and `/festa-major/<region>`:
  - "Aquest cap de setmana" / "Aquests dies" spotlight cards at the top, from the same view-model.
  - A sticky month rail (`Gen` … `Des` with town counts) that jumps to `#mes-MM`.
  - The same Comarca filter (omitted on region hubs) and town search.
  - A responsive 1/2/3-column `FestaMajorTownGrid` replaces the one-column `FestaMajorTownList`, grouped by month.
- Secondary sections stay full SSR HTML for SEO. `Ja han passat` folds into `<details className="details-animated">` per `DESIGN.md`. `Pendents de confirmar` becomes a compact 2 or 3-column grid of small rows.

## Backend handoff boundary

The pages keep the current view-models.

- Seasonal hubs read `FestivityPageData` (`upcoming`, `past`, `pending`, `towns`) from `fetchFestivityPage` in `lib/api/festivities.ts`.
- `/festes-majors` reads `FestaMajorCalendar` from `fetchFestaMajorCalendar`; `/festa-major/<region>` reads `FestaMajorPageData` from `fetchFestaMajorPage`, both in `lib/api/festes-majors.ts`.

Two lightweight fields are derived server-side from the existing `EventSummaryResponseDTO`, no DTO change needed:

- `isThisWeekend`, computed with `weekend()` from `lib/dates.ts`.
- `regionSlug`/`regionName` on the card wrappers, from the event's existing place fields.

When the backend ships `GET /api/festes` and `GET /api/festivities`, only the two readers change. The 180 to 300-request fan-out dies inside `fetchAllEventPagesExternal` and the UI does not move.

Not doing:

- No `/nadal` hub. `term=nadal` returns 768 noisy events, so a Nadal directory needs backend term work first. No frontend regexes to fake it.
- No new endpoints that fake backend data.
- No new `searchParams` anywhere on these routes.
- No second brand colour.

## Phased plan

Two small PRs, about 2.5 days total.

1. **PR 1, seasonal hubs (about 1.5 days).** `HubHeader` + `DirectoryFilterBar` on the four festivity pages. `Ja han passat` folds into `details-animated`. `Pendents de confirmar` becomes a compact grid. Ship one Comarca variant per the decision below.
2. **PR 2, festes majors (about 1 day).** Same header and bar on `/festes-majors` and `/festa-major/<region>`, plus spotlight cards, the sticky month rail and `FestaMajorTownGrid` replacing `FestaMajorTownList`.

## Risks

| Risk | Handling |
|---|---|
| SEO content lost in `<details>` | `Ja han passat` keeps full SSR HTML inside the element; it collapses visually, not in the markup. |
| Client filtering looks like thin content | Filters only hide or show SSR rows. Zero `searchParams`, so no extra cache entries and no filter URLs to index. |
| `cacheComponents` determinism | `isThisWeekend` derives from the `today` the readers already produce after `connection()`; the filter bar itself is a client leaf. |
| iOS auto-zoom | The search input is pinned to 16 px. |
| Sticky bar eats the phone viewport | One row, 44 px, horizontal scroll; measure at 390 px in `verify-que-fer`. |
| Empty filter state | Live count plus a "Treu els filtres" reset; the empty state never links out. |
| Cold-cache rebuild budget | Unchanged by this plan. The 180 to 300-request fan-out stays in the readers until the backend endpoints exist. |

## Verify

- Unit tests for `isThisWeekend`, the accent-insensitive town match and the empty-filter reset.
- `yarn lint && yarn typecheck && yarn test && yarn i18n:check`.
- `yarn build --debug-prerender` clean.
- With JavaScript off, the SSR HTML still lists every card and every pending or past row.
- `verify-que-fer` at 390 px and 1280 px on `/fires-de-nadal`, `/pessebres-vivents` and `/festes-majors`.

## Measure

- GA4: filter engagement (share of hub sessions that touch `Quan` or `Comarca`), and click-through from hub to event or town pages.
- Search Console: CTR on the 6 routes against the December baselines above (`/festes-majors` at position 16.2 to 21.9 has the most to gain).

## Decisions I need from you

1. Comarca filter: Variant A (`<select>`) or Variant B (scrollable chips with counts)? I recommend B on desktop and A on phone, or just A everywhere to keep it boring.
2. `Ja han passat` collapsed by default in the `<details>`, or open when it is the only content left (early season)? I recommend collapsed always.
3. Town search in PR 1, or defer to PR 2? I recommend shipping it in PR 1. It is the same input everywhere.
4. Keep `/nadal` deferred until the backend owns festivity terms? I recommend yes.
