# Profile statistics: API contract (draft for review)

This draft is tracked in [backend issue #125](https://github.com/Esdeveniments/esdeveniments-backend/issues/125).
Gerard Rovellat owns the backend API and import job. The frontend validates
this response shape from local fixtures today (`types/api/profile-stats.ts`
and `lib/validation/profile-stats.ts`). Agree changes in this document before
connecting the private API.

## Principle

The backend decides everything that is data. The frontend only renders it, keeps
the URL state, formats dates and numbers, and validates the response with Zod.
When the backend returns something unexpected, the UI shows a retry state. It
never repairs or guesses a value.

| Backend decides | Frontend decides |
| --- | --- |
| Which events the owner may see | How rows, tiles and pages look |
| Upcoming or past, per event | Catalan, Spanish and English wording |
| Filtering, sorting, pagination, counts | The `?filtre=` and `?pagina=` URL state |
| Totals and counts over the full eligible set | Date and number formatting |
| Coverage and status of each metric | The sign-in gate and the retry state |

## Authentication and caching

- Owner only. The server reads the signed-in owner from the Bearer access token,
  as `GET /auth/me` does. No username or user ID appears in the path.
- The frontend portal server calls the backend with the usual service key
  (`X-Backend-Key`) plus `Authorization: Bearer <access_token>`.
- Responses are `Cache-Control: private, no-store`.
- No access token or an expired one returns 401.
- Both paths sit under `/api/users/me/**`, which `SecurityConfig` already limits to
  the `USER` and `ORGANIZATION` roles, so the role check needs no new rule.
- Before enabling the report, bypass Cloudflare caching for `/perfil/me` and
  its children in every locale. Purge earlier cached variants and verify
  HTML and RSC responses in staging with two accounts. Keep the profile link
  and report disabled in production until these checks pass.

## Endpoint 1: overview

`GET /api/users/me/events/stats`

| Parameter | Values | Default | Notes |
| --- | --- | --- | --- |
| `range` | `7d` | `7d` | The reporting window. Only `7d` in the first release; `28d` and `90d` come later. Not called `period`, which already means `active` or `past` on `/users/{username}/events`. |
| `filter` | `all`, `upcoming`, `past` | `all` | Which events the page lists. Does not change `totals` or `counts`. |
| `page` | integer, 0-based | `0` | Same convention as the other paged endpoints. |
| `size` | integer | `20` | The frontend requests 20, as the public profile list does. Proposed maximum 100. Larger values return 400, as `GET /api/events` does. |

Response:

```json
{
  "window": { "from": "2026-11-23", "to": "2026-11-29" },
  "lastRefreshedAt": "2026-12-03T05:00:00.000Z",
  "totals": {
    "views": { "status": "unavailable" },
    "websiteClicks": { "status": "unavailable" },
    "favorites": 0
  },
  "counts": { "all": 0, "upcoming": 0, "past": 0 },
  "events": {
    "content": [],
    "currentPage": 0,
    "pageSize": 20,
    "totalElements": 0,
    "totalPages": 0,
    "last": true
  }
}
```

`events` uses the same wrapper as every other paged response
(`PagedResponseDTO`). Each item is an event row, defined below.

Rules:

- `totals` and `counts` cover every eligible event of the owner, whatever
  `filter` and `page` say. `totals.views` and `totals.websiteClicks` cover the
  whole window; `totals.favorites` is the current number and is not tied to it.
- Evaluate the status of each activity total independently over all eligible
  events. The local fixtures use this proposed rule.
  - `complete` when at least one event contributes and every event is `complete`.
  - `partial` when at least one event contributes a count and any event's
    status is `partial`, `pending`, or `unavailable`. Sum the usable counts.
    A recorded zero is a usable count. Omit `coverage` on the total. Show
    **Dades parcials** alongside the sum. Event rows can provide their own dates.
  - `pending` when no event contributes a count and at least one is `pending`.
    Use the earliest known `expectedOn` when available.
  - `unavailable` otherwise.

- `counts.all` equal to 0 means the account has no eligible events. The UI shows
  its "no events yet" state from that number. An empty page can also mean the
  filter or page has no results.
- Order, for a stable result across pages:
  - `upcoming`: by `startDate` ascending, then `id` ascending.
  - `past`: by `startDate` descending, then `id` ascending.
  - `all`: all upcoming events first, then all past events, each as above.
- A page past the last one returns an empty `content` with `last: true`, not an
  error.

## Endpoint 2: one event

`GET /api/users/me/events/{eventId}/stats?range=7d`

```json
{
  "window": { "from": "2026-11-23", "to": "2026-11-29" },
  "lastRefreshedAt": "2026-12-03T05:00:00.000Z",
  "event": {
    "id": "6f1c1b52-0d2c-4f55-9d6a-1a1d6a0f0001",
    "title": "Concert de Nadal",
    "slug": "concert-de-nadal",
    "imageUrl": null,
    "startDate": "2026-12-15",
    "endDate": null,
    "city": "Terrassa",
    "phase": "upcoming",
    "views": { "status": "partial", "count": 4, "coverage": { "from": "2026-11-26", "to": "2026-11-29" } },
    "websiteClicks": { "status": "partial", "count": 0 },
    "favorites": 1,
    "coverageStart": "2026-11-26"
  }
}
```

`event` is the same event row as in the overview. The UI opens this when a
visitor follows a row, reloads, or arrives from a link, so it must not depend on
the event being in any list page.

Return 404 when the event does not exist, was deleted, or belongs to someone
else. Use the same 404 for all three, so the response does not reveal which
events exist.

## Event row

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | string | Stable event ID. Never changes with the slug, language or dates. |
| `title` | string | Event title as published. |
| `slug` | string or null | Public page slug for the link to `/e/<slug>`. Use the field already served in the public profile event list. |
| `imageUrl` | string or null | The main image field already served in the public profile event list. |
| `startDate` | `YYYY-MM-DD` | Madrid calendar day. |
| `endDate` | `YYYY-MM-DD` or null | Null for single-day imported events. |
| `city` | string or null | Display label of the town. |
| `phase` | `upcoming` or `past` | Decided by the backend. See open question 2. |
| `views` | metric | Recorded views in the window. |
| `websiteClicks` | metric | Recorded website clicks in the window. |
| `favorites` | integer | Current favorites. Not tied to the window. |
| `coverageStart` | `YYYY-MM-DD`, optional | The first day with verified ownership and coverage, when it is later than `window.from`. |

## Metric

A metric is one of four shapes. The UI renders each one differently, so the
backend must pick the right one.

| `status` | Fields | Return it when |
| --- | --- | --- |
| `complete` | `count` | Tracking was active for the whole window for this event, the source is complete, and the count may be 0. A 0 here means "recorded zero". |
| `partial` | `count`, optional `coverage: { from, to }` | Some activity is usable. Supply `coverage` for an event if its usable days form one continuous interval. Omit it for overview totals and when event coverage has gaps inside the interval. |
| `pending` | `expectedOn` (optional) | The source is still processing, for example a new event or a day inside the late-data window. `expectedOn` is the day the first report is expected. |
| `unavailable` | none | There is no coverage for these dates, history is missing, or coverage cannot be established. |

## Definitions

- The window ends on the latest complete day shared by both activity metrics.
  A day is complete after the three calendar days following it have ended and
  the import verifies coverage for that day and metric. For example, on 3 December
  the latest possible complete day is 29 November. Re-read that day before closing it.
- `views`: measured `view_event_page` records with the event ID. A repeat open
  adds another view.
- `websiteClicks`: `outbound_click` records with the event ID and a `link_type`
  of `sidebar_visit_website` or `sticky_cta_more_info`.
- `favorites`: the current number of saves across accounts. An unsave reduces
  it. It is not part of the window.
- Dates are Europe/Madrid calendar days. `lastRefreshedAt` is an ISO 8601
  instant of the last successful refresh. If a refresh fails, keep serving the
  previous snapshot with its own timestamp.
- Eligibility is based on current verified ownership. Keep eligible new or
  older events in the list and counts when metrics are pending or unavailable.
  Clip the metrics to days with authorized coverage. Exclude service accounts
  used for imports. Deleted events leave every number.

## Errors

| Status | When |
| --- | --- |
| 400 | An invalid `range`, `filter`, `page` or `size`, or `size` over 100. |
| 401 | No Bearer token, or an expired or rejected one. |
| 404 | Endpoint 2 only, as described above. |
| 5xx | Any failure. The UI shows a retry state and keeps the title and controls. |

## What the frontend does with a response

- It validates every response with Zod. A missing required field, a wrong type
  or an unknown `status` is an error and shows the retry state.
- Extra fields are ignored.
- A null `imageUrl` shows the event's initial letter. A null `slug` hides the
  link to the public page. The UI never invents either.

## Open questions

These are unknown today. Each needs an answer from Gerard before the frontend
builds on it.

1. Naming. `range` and `filter` are proposals. Use whatever the backend
   already uses for similar parameters.
2. Definition of `phase`. The frontend rule for "ended" is in
   `utils/event-window.ts`: Madrid time, multi-day events end on their last day,
   single-day events without an end time count as over 24 hours after they
   start. The backend should apply the same rule, or tell us where it differs.
   How a canceled event shows is not decided yet.
3. Ownership changes. Confirm how the backend will verify the first full reporting
   day for the current owner. The previous owner loses access at transfer.
4. Confirm the proposed totals status rule and whether both activity metrics can
   share one `lastRefreshedAt` in the first release.
5. The event row fields. Checked on 2026-12-03: the public
   `GET /users/{username}/events` already returns `slug` and `imageUrl`, so the
   data exists. `imageUrl` is null for many imported events (3 of 3 in a sample),
   which the UI shows as the event's initial letter. That list returns `city` as an
   object (`id`, `name`, `slug`, ...), but this contract asks for the display label
   as a string. Say which one the stats endpoints return. An object fails the
   frontend's Zod check and shows the retry state.
6. The largest account. Checked on 2026-12-03: `esdeveniments`, the account the
   importer publishes under, has 1,766 upcoming and 705 past events (2,471). This
   contract excludes import accounts, so it would get no report. Please query the
   largest owner that is not an import account: it sets the page size, whether
   numbered pages with previous and next links are enough, and how much work
   `counts` and `totals` do on every request. If the import account must get a
   report, that is about 124 pages at a size of 20.
