# Profile statistics: API contract (draft for review)

Status: draft, tracked in esdeveniments-backend#125. The frontend already reads
this shape (version 2, `types/api/profile-stats.ts`) from local fixtures that act
as the backend, and validates it with Zod (`lib/validation/profile-stats.ts`).
Nothing here is built on the backend yet. Gerard owns the backend side. Change
this file in a PR to agree changes.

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

## Endpoint 1: overview

`GET /api/users/me/events/stats`

| Parameter | Values | Default | Notes |
| --- | --- | --- | --- |
| `range` | `7d` | `7d` | The reporting window. Only `7d` in the first release; `28d` and `90d` come later. Not called `period`, which already means `active` or `past` on `/users/{username}/events`. |
| `filter` | `all`, `upcoming`, `past` | `all` | Which events the page lists. Does not change `totals` or `counts`. |
| `page` | integer, 0-based | `0` | Same convention as the other paged endpoints. |
| `size` | integer | open question 1 | Maximum 100. Larger values return 400, as `GET /api/events` does. |

Response:

```json
{
  "window": { "from": "2026-11-24", "to": "2026-11-30" },
  "lastRefreshedAt": "2026-12-03T05:00:00.000Z",
  "totals": {
    "views": { "status": "complete", "count": 83 },
    "websiteClicks": { "status": "complete", "count": 11 },
    "favorites": 13
  },
  "counts": { "all": 5, "upcoming": 3, "past": 2 },
  "events": {
    "content": [],
    "currentPage": 0,
    "pageSize": 20,
    "totalElements": 5,
    "totalPages": 1,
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
- `totals.views` and `totals.websiteClicks` use the same four metric shapes as an
  event row. Proposed rule, over the events that have a count in the window:
  - `complete` only when every eligible event is `complete`.
  - `partial` when at least one event has a count but another is `partial`,
    `pending` or `unavailable`. `count` is the sum of the usable counts, and
    events without usable data add nothing. `from` and `to` are the window.
    This is not a coverage claim: the UI shows only "partial data" for it, and
    the event rows say which events are partial.
  - `pending` when no event has a count and at least one is `pending`
    (`expectedOn` is the earliest).
  - `unavailable` otherwise.

  See open question 9.
- `counts.all` equal to 0 means the account has no eligible events. The UI shows
  its "no events yet" state from that number, not from an empty page.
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
  "window": { "from": "2026-11-24", "to": "2026-11-30" },
  "lastRefreshedAt": "2026-12-03T05:00:00.000Z",
  "event": {}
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
| `slug` | string or null | Public page slug, for the link to `/e/<slug>`. Added after the spec, see open question 2. |
| `imageUrl` | string or null | The event's main image. Added after the spec, see open question 2. |
| `startDate` | `YYYY-MM-DD` | Madrid calendar day. |
| `endDate` | `YYYY-MM-DD` or null | Null for single-day imported events. |
| `city` | string or null | Display label of the town. |
| `phase` | `upcoming` or `past` | Decided by the backend. See open question 4. |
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
| `partial` | `count`, `from`, `to` | Only some days of the window are usable. `from` and `to` are the days the count actually covers. |
| `pending` | `expectedOn` (optional) | The source is still processing, for example a new event or a day inside the late-data window. `expectedOn` is the day the first report is expected. |
| `unavailable` | none | There is no coverage for these dates, history is missing, or coverage cannot be established. |

## Definitions

- Window: seven days that end on the latest complete day shared by both activity
  metrics. A day is complete after the late-data window (three calendar days for
  the daily GA4 export) has passed and the import verified coverage for that day
  and metric.
- `views`: measured `view_event_page` records with the event ID. A repeat open
  adds another view.
- `websiteClicks`: `outbound_click` records with the event ID and a `link_type`
  of `sidebar_visit_website` or `sticky_cta_more_info`.
- `favorites`: the current number of saves across accounts. An unsave reduces
  it. It is not part of the window.
- Dates are Europe/Madrid calendar days. `lastRefreshedAt` is an ISO 8601
  instant of the last successful refresh. If a refresh fails, keep serving the
  previous snapshot with its own timestamp.
- Eligible events: the owner's events with verified ownership for at least one
  day with coverage. Exclude service accounts used for imports. Deleted events
  leave every number.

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

1. Default page size. The maximum is 100. The frontend suggests 20, as the
   profile events list uses.
2. Can the stats endpoints return `slug` and `imageUrl` for each event? The
   design spec did not list them. They came from the frontend redesign. If they
   cannot, the frontend has to read them from another source, which is a second
   request per row.
3. Naming. `range` and `filter` are proposals. Use whatever the backend
   already uses for similar parameters.
4. Definition of `phase`. The frontend rule for "ended" is in
   `utils/event-window.ts`: Madrid time, multi-day events end on their last day,
   single-day events without an end time count as over 24 hours after they
   start. The backend should apply the same rule, or tell us where it differs.
   How a canceled event shows is not decided yet.
5. Ownership changes. The spec says a new owner sees activity from the first full
   reporting day of verified ownership and the previous owner loses access at
   transfer. Confirm that this is by calendar day and how `coverageStart`
   reflects it.
6. One `lastRefreshedAt` for the whole response, or one per metric? The
   frontend assumes one.
7. Cost of `counts` and `totals` over a large account. If they are expensive,
   say so now, because it decides whether the overview can recompute them on
   every page request.
8. Behavior for the largest real organizer account. We do not know how many
   events that is. It sets the page size and whether numbered pages are enough.
9. Is the rule above for the `status` of `totals.views` and `totals.websiteClicks`
   what you want, or should the backend decide it differently? The frontend only
   renders what it gets.
