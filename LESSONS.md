# LESSONS.md

Repo-specific gotchas worth sharing. Read this during research on any task here.

## A page can't set its own 404 or 301: decide it in `proxy.ts`

With PPR the static shell is flushed, with its status line, before the page's
dynamic part runs. A page-level `notFound()` then serves 200 with
`noindex`, and `redirect()` becomes a client-side meta refresh. Google files
the first as a Soft 404 and the second as a weak redirect. Unknown place slugs
are therefore resolved in Proxy (`resolvePlaceForProxy`, `lib/api/places-proxy.ts`):
an alias gets a 301 and a missing place gets
`NextResponse.rewrite(url, { status: 404 })`. `NextResponse.next()` can't set a
status, but a rewrite can and still renders the page. The page itself must then render
`notFound()`, not redirect: a page `redirect()` under the 404 becomes a meta
refresh that sends visitors (and mixed signals) to another URL. The check fails open
(`unknown`) on any backend error or after 1.5 s, then skips the backend for
30 s, so an outage never serves a false 404 or slows every request. Proxy shares the
app's places list (`globalKey`), so `/api/revalidate` clears it; Proxy's own 1 h
per-slug cache isn't cleared, so a slug cached as missing can 404 for up to an hour
plus CDN TTL.
A new top-level route folder must be added to `NON_PLACE_FIRST_SEGMENTS`
(`utils/middleware-redirects.ts`, guarded by
`test/middleware-redirects-non-place.test.ts`) or it would be checked as a place.
Unknown category slugs (`/barcelona/concerts`) get the same treatment: `checkCategory`
(`utils/proxy-place.ts`) 301s them to the URL the page's `getRedirectUrl` would pick,
with the same cache, timeout and back-off (`lib/api/proxy-list.ts`). That 301 carries
`private, max-age` equal to the list TTL, so a browser doesn't keep it after a new
category shows up (`private` because it may set the `NEXT_LOCALE` cookie).
Missing events still serve 200 + `noindex`: a 404 there would need a full event
fetch in Proxy.

## Event JSON-LD must only state what the backend knows

Google's Event rich results read `performer`, `organizer`, `image` and the
date offsets literally. We used to put the venue name in `performer` and
`organizer`, and the site logo in `image` (also in the event sitemap's
`<image:image>`), which Search Console can flag as misleading. Leave a property
out when there is no real value. `organizer` comes only from a verified
`ORGANIZATION` owner (e.g. a town council), linked to its profile; admins and
regular users only publish, so they never count. Full `Event` markup goes
only on the event's own page: Google reads it only there, and repeating it in
lists (related events, listings, archives) made Search Console count each
event many times as "missing organizer". Lists use `buildEventListItems`
(`url` + `name`). Timed `startDate`/`endDate` carry the
Europe/Madrid offset (`withMadridOffset`, `@date-fns/tz`, DST-aware); date-only
values stay plain dates.

## Event meta descriptions: clean the text, cut it once, keep the facts in front

`generateEventMetadata` pasted the backend description, which often holds
Markdown and line breaks, straight after the title, cut it with
`smartTruncate`, and then appended the date and place. On the 4,242 current
and upcoming events in the public API on 2026-11-17, 2,285 (54%) of the
Catalan descriptions had a defect such as Markdown, line breaks or a doubled
"...", and only 34% still showed the date. Google cuts a snippet to the
device width, so the end is what a phone loses
([Search Central: snippets](https://developers.google.com/search/docs/appearance/snippet)).
The description is now title, date and place, then the text from
`descriptionToPlainLine` (the helper the news rows use), cut once with
`truncateAtWord`. That leaves 37 defects (0.9%), all typed by organizers in a
title or place, and the date shows in at least 99.7% in all three locales. The
13 Catalan descriptions without it have a title of 120 characters or more.
Catalan has 54 identical descriptions instead of 215. Never put raw description
text in a meta tag, and never move the date and place behind it.
`test/meta-helpers.test.ts` covers both.

The date is the whole range, not `formattedStart`. For a same-month range
`getFormattedDate` returns a bare day ("21") in ca and es, because it is made
to sit next to `formattedEnd`; the old Spanish description used it alone on 391
events (9%). It also ignored the year, so a range from December 2024 to
December 2026 read as 9 to 31 December 2026 (21 events). One-day unit tests
missed both; a production build against real events found them.
`test/date-helpers.test.ts` and the multi-day rows in `test/meta-helpers.test.ts`
pin the range. A third defect sat in the same function: `isMultipleDays`
compared only the day of the month, so 6 December to 6 January, or the same day
a year later, read as one date (50 of 4,488 events, 1.1%). It now compares the
whole date. When you test a range check, give the end the same day number as the
start.

## Event start and end come from one place, in Madrid time

The "Finalitzat" bug fixed in #761 came from a rule written for one combination of
fields (no end time → live 24 h) that never checked another (a later end
date). Events arrive with any mix of `startDate`, `endDate`, `startTime` and
`endTime`: times with seconds ("19:00:00"), "00:00" meaning "Consultar
horaris", an end time and no end date, overnight 22:00–02:00 on one date, an
end date before the start, full timestamps with an offset. The server runs in
UTC (no `TZ` in the Docker image), so parsing "19:00" as runtime-local time or
comparing days with `getDate()` was 1–2 h off from Madrid, and all-day events
flipped at 00:00 UTC instead of Madrid midnight.
`resolveEventWindow` (`utils/event-window.ts`) turns the raw fields into one
Madrid wall-clock window; `computeTemporalStatus` (status pill, card lists,
`filterActiveEvents`) and the JSON-LD dates both read it, so they can't drift
apart. When you change a rule, add its cases to
`test/event-status-matrix.test.ts`: it runs every combination under four
runtime time zones, plus an invariant (a multi-day event is live on every
inner day and past after its last, whatever its times).

## Guest and account publish drafts need an explicit choice after login

A guest can finish all three steps while the same browser still holds an older
account draft. Rejecting the handoff and offering a generic Restore loaded that
older draft, which looked like lost location, dates and image. Keep both until
the user chooses one. Replacing the account draft must check the saved revision
again. Browser checks need both slots populated, a full login navigation and
assertions on the restored controls as well as the stored bytes.

## Auth return must preserve the user's publish choice and wizard step

Saving the fields and poster does not save the wizard position. Store the step
in the same snapshot and restore it when the editor remounts. Early sign-in and
ordinary Restore must not publish. Only an explicit Publish click records a
one-use publish intent, tied to the exact draft revision. Claim that revision
atomically before continuing, since two tabs can copy the same sessionStorage
intent. Consume the intent before creation and do not retry an uncertain network
response automatically; backend idempotency is still needed for exactly-once
creation.

## The edit form holds one local datetime per field

`eventDtoToFormData` used to put the stored `startTime` and `endTime` next to a
date-only `startDate`, and `formDataToBackendDTO` preferred the stored time. The
date picker therefore showed 09:00 for a 21:00 event, and a time changed in the
picker was ignored on save. The form now holds `YYYY-MM-DDTHH:mm` in
`startDate`/`endDate` and leaves `startTime`/`endTime` empty, the same shape the
create form uses. The backend has no all-day flag. It stores an event made with
the all-day toggle as 09:00 to 23:59, so the edit form shows that one as timed. A
stored null start time is the site's own all-day mark (`utils/event-status.ts`), so
the edit form loads null or 00:00 start with null or 23:59 end with the toggle on,
00:00 to 23:59. That is also what an all-day save stores, so it reopens the same
way. Treating every 00:00 start as all-day would overwrite a stored end such as
03:00 with 23:59. The picker cannot leave
an end open, so a null end time loads as 23:59: the backend lists a null end and a
23:59 end the same way, while an end equal to the start would drop the event from
lists at its start time. A bare date used to save as 00:00, an end before the start.
Turning the toggle off moves a 00:00 start to 09:00 and the end to 10:00, because
the site would still show a 00:00 start as all-day.

## Never `waitUntil: "networkidle"` in an e2e against a deployed build

`load_more_with_filters.spec.ts` did `page.goto(..., { waitUntil: "networkidle" })`. Locally it passed; against the Vercel preview it timed out `page.goto` at 45s **every** retry, hard-failing the required E2E gate and blocking every develop PR — even a docs-only one. The cause isn't the test's data or mocks (that spec fully mocks `/api/events`): analytics, ads and Sentry keep the network busy on a deployed build, so "networkidle" (500ms of silence) never fires. Use `waitUntil: "domcontentloaded"` plus an explicit auto-waiting assertion for the element you need (`expect(getByTestId(...))`), the way `home.flow.spec.ts` does reliably. For a mid-test settle after an action, bound it: `page.waitForLoadState("networkidle", { timeout: 5000 }).catch(() => {})`, never an unbounded wait. Grep `e2e/` for `networkidle` before trusting the gate.

## A test that skips on its own failure mode is worse than no test

The image-proxy e2e tests skipped on any 502 (`test.skip("Test image service unavailable")`). When the dispatcher broke and 502'd every image, the suite read it as a flaky upstream and shipped green — for weeks (the May 2026 autoSelectFamily regression). If a test exists to catch failure X, it must **fail** on X, never skip. Retry to absorb genuine flakiness, then fail once retries are exhausted. Before trusting a green e2e run, grep for `if (status >= 500) test.skip` shapes.

## `yarn build` does NOT run `prebuild`

Yarn 4 (Berry) dropped automatic `pre*`/`post*` lifecycle scripts — npm runs them, Yarn doesn't. `prebuild` generates `public/sw.js` and `public/robots.txt`, both gitignored. Every deploy path must invoke it explicitly: the Dockerfile/Coolify and CI already do; Vercel needs the `vercel.json` `buildCommand` (`yarn prebuild && yarn build`). The env-specific builds (`build:development|staging|production`) already chain prebuild. A bare `yarn build` ships without the service worker or robots.txt.

`yarn dev` does not generate these files either. A fresh integration runner must run `yarn prebuild` with the same API URL before starting dev. Otherwise `/sw.js` returns 404 and service-worker-enabled recovery never reaches an active controller.

## Vercel previews are a preview, not production

Production runs on Coolify/Docker/Node 26; Vercel previews are a different runtime. Sharp is bundled via the Dockerfile and excluded on Vercel — the Sharp e2e test self-skips on `*.vercel.app`. Vercel previews also sit behind a 401 protection wall, so automated probes need the `x-vercel-protection-bypass` secret. A green Vercel preview does not prove production works (PR E2E no longer uses previews); gate promotion to `main` on the Coolify/Docker path.

## Image-proxy/dispatcher bugs only surface through a real socket

`buildPinnedDnsDispatcher`'s `lookup` callback runs only when undici opens a real connection — autoSelectFamily (Happy Eyeballs, default since Node 20) calls it with `{ all: true }` and expects an array of records. Mocked-fetch unit tests never reach it. `test/pinned-dns-dispatcher.test.ts` fetches through a loopback server to exercise the real path; keep that style for any proxy or dispatcher change.

That real-socket design has a cost: it's a real HTTP server on a real (ephemeral) port, so it can flake under CPU/port contention rather than a code bug. It failed once in `yarn test --run` right after a `git push` (2213/2215) while a dev server and browser automation were still running in the background, then passed 3/3 in isolation and 2215/2215 once those processes were killed. Before "fixing" a failure here, rule out background load (`next dev`, headless browsers, other test runs) rather than touching the dispatcher code.

## An upstream `Content-Type` is a claim, and a comma list means its last type

The image proxy sent the upstream `Content-Type` back when it started with `image/`. A host that answers `image/png,text/html` passes that check, and browsers read a comma list as its last valid type, so the browser showed the body as HTML on our origin. `X-Content-Type-Options: nosniff` does not stop it, because the header names the type and the browser has nothing to guess. A route that relays bytes from another host sets the type from the bytes or from a fixed list. `test/image-proxy-content-type.test.ts` checks it on a real socket.

## Council WAFs block the image proxy's default User-Agent

Some council sites sit behind a CloudFront WAF that answers 403 to undici's default `user-agent: undici` and to an empty one, while browsers get the image. The proxy turned that 403 into a 502, so the card showed the default image and nothing else looked broken. Seen on 2026-11-13 with Santa Susanna on staging. Probing the home pages of the 947 town websites in the dashboard registry found 7 that answer the same way (Badalona, Figueres, Matadepera, Mollet del Vallès, Salou, Santa Susanna, Vic), and two more (L'Esquirol, and Lleida's paeria.cat) block an empty User-Agent only.

Every upstream request sends `IMAGE_PROXY_USER_AGENT` (`utils/constants.ts`), including the lenient `http.get` fallback, which sends no User-Agent at all by default. The WAF rule is opaque: a bare `Mozilla/5.0`, `Mozilla/5.0 (compatible; X)` and a spoofed Googlebot are all rejected, and the current string passes. Before changing it, probe a Santa Susanna or Badalona image with curl `-A`. `test/image-proxy-upstream-headers.test.ts` checks the header on a real socket.

## E2E sources must be hosts we control

The image-proxy e2e fetched `picsum.photos`. On 2026-11-12 it returned 522 and timed out for hours, and the required E2E check failed on every PR. The specs need a real public https image (the proxy refuses anything else), so `PROXY_TEST_UPSTREAMS` in `e2e/image-proxy.spec.ts` lists our own hero photo on two independent hosts: GitHub `raw` pinned to a merged commit, then our own site. `getLiveTestImage` probes them directly and uses the first that answers, so a 502 from the proxy afterwards means the proxy is broken. If neither answers, the test fails; it doesn't skip. Never point an e2e at a third-party demo or placeholder service.

## Back-merge main hotfixes into develop the same day

main and develop diverge. A fix that lands directly on main (a hotfix) does not reach develop on its own, so develop can re-ship a bug main already fixed — and merging develop→main can even revert main's fix. This caused the Jun 11 2026 incident: `097e1275 fix(cache): scope Redis entries by build id` sat on main for weeks while develop kept the broken handler. The `branch-drift` CI workflow flags when main is ahead of develop on infra files (`cache-handler.mjs`, `next.config.js`, `Dockerfile`, `proxy.ts`). When you see that warning, back-merge before promoting.

Merge the back-merge PR with a **merge commit, never squash**. A squash copies main's changes but leaves main's commits outside develop's history, so the next develop→main merge conflicts on them again. Back-merge #340 was squashed; that is why five main hotfixes still showed as "main only" in November 2026.

## `proxy.ts` can't see RSC requests

Next strips the router headers (`rsc`, `next-router-state-tree`, `next-router-prefetch`, `next-router-segment-prefetch`) and the `_rsc` query param before `proxy.ts` runs (`FLIGHT_HEADERS` loop in `next/dist/server/web/adapter.js`). So `request.headers.get("RSC")` is always `null` there. A unit test that builds the request with that header by hand passes anyway. The RSC check from `0cdf6f8e` never fired for this reason. Cloudflare RSC cache poisoning is prevented by the Cloudflare bypass rule; Next's `_rsc` validation only narrows it (an empty `307` on the plain URL instead of a flight payload) (`docs/incidents/2026-04-04-cloudflare-rsc-cache-poisoning.md`).

## A Cloudflare purge during a Coolify rollover re-caches the old build

Coolify keeps the old container in the Traefik pool until the new one is healthy, plus its stop grace period. A purge in that window lets the old container refill Cloudflare with old HTML and with 404s for the new build's chunks, and the `/_next/static` cache rule keeps those 404s. Pages return 200 but render unstyled and dead. The deploy workflow now waits until 10 health checks in a row report the new commit before it purges or checks assets, then loads every referenced asset with `scripts/check-static-assets.sh`. That check reads the raw HTML, where the inlined Flight stream can cut a chunk name with a row header (`0fd_r_s25:o3f4,ckp-62.js` failed a healthy staging deploy on 2026-11-18), so it skips names containing `:` or `,`. See [docs/incidents/2026-11-08-cloudflare-cached-chunk-404.md](docs/incidents/2026-11-08-cloudflare-cached-chunk-404.md).

## The Redis cacheHandler is self-hosted-only — and HTTP 200 ≠ rendered

`next.config.js` enables the Redis `cacheHandler` only off-Vercel (`isVercel ? {} : { cacheHandler }`). So localhost and Vercel can never reproduce cache-handler bugs; only Coolify (persistent Redis across deploys) can. Keys are scoped by `buildId` so a new build never reads a previous build's prerendered shell — a stale shell makes React's resume mismatch (`Expected the resume to render ...`), fall back to client rendering, and emit HTML with no SSR `<title>`/description/canonical. The page still returns 200, so assert metadata in the **raw** HTML, not the status code. See [docs/incidents/2026-06-11-coolify-redis-stale-prerender.md](docs/incidents/2026-06-11-coolify-redis-stale-prerender.md).

## Don't assert data-conditional UI in an e2e against uncontrolled live data

`place-page-explore-nav.spec.ts` asserted the place explore nav on `/barcelona` against whatever the backend held. Once #313 gated that nav on a place having `>= SITEMAP_MIN_EVENTS_FOR_EXPANSION` events, the e2e broke in any test-data environment (a place can legitimately fall below the threshold) and rotted as test events aged past "upcoming". A page that fetches its gating data **server-side** can't be made deterministic with Playwright route interception either (that only mocks browser requests). Test such logic at the layer that owns its inputs: a component test with controlled props (see `test/components/ui/placePageExploreNav.test.tsx`). Reserve e2e for critical journeys against **seeded** data.

## Never lower preview/test-env fidelity to make a test pass

It's tempting to drop a threshold (e.g. `SITEMAP_MIN_EVENTS_FOR_EXPANSION`) or relax gating in non-prod so a flaky test goes green. Don't: that makes the preview behave differently from production, which is the exact parity gap that caused the cache and image-proxy incidents. Fix the mis-layered test, not the environment. Environment parity is the asset.

## Places API cost is controlled in three layers — two of them are NOT in this repo

`/api/places/nearby` (Google `searchNearby`, billed per request) has its cost held down by three controls, and only the first lives in git:

1. **Code** — `lib/cache/redis-client.ts` + `lib/places/nearby-cache-key.ts` cache results in Redis keyed by `~1.1km-snapped` coordinates. This is a **separate Redis layer from `cache-handler.mjs`** on purpose: the Next handler scopes keys by `buildId` and wipes them every deploy, which is wrong for data that should outlive deploys. The app cache is deploy-independent (12h TTL) and fails open.
2. **Cloudflare WAF** (dashboard, zone `esdeveniments.cat`) — managed-challenge for SG/JP/CN bot traffic + a per-IP rate-limit on the endpoint.
3. **GCP quota** (`places.googleapis.com/SearchNearbyRequest`, project **`esdeveniments`** (owned by the project owner's personal account) — not `esdeveniments-3`, which has no Places API) — **50/day** consumer override. This is the hard ceiling. The €10 "budget" is only an alert, never a cap. Verify it exists: `curl -s -H "Authorization: Bearer $(gcloud auth print-access-token)" "https://serviceusage.googleapis.com/v1beta1/projects/esdeveniments/services/places.googleapis.com/consumerQuotaMetrics/places.googleapis.com%2FSearchNearbyRequest/limits/%2Fd%2Fproject/consumerOverrides"` (expects `"overrideValue": "50"`). On Oct 27 2026 it was found missing (default 75,000/day) and re-applied.

Until late Oct 2026, staging and prod shared one API key ("API key 1") with **separate Redis caches**, so each ~1km cell was billed once per environment, and staging sat outside the `www`-scoped WAF. As of Nov 2026 staging has no key (`/api/places/nearby` returns `Api.PlacesNearby.notConfigured`); keep it that way. The SKU is Nearby Search *Enterprise* (the field mask asks for rating/price/opening hours): 1,000 free calls/month, then billed per call — so cost appears only once a month's cumulative calls pass ~1,000.

Since Nov 2026 the widget is click-to-load (`restaurant_load_click`): Google is only called when a person clicks, so scroll-triggered bot calls are gone. Don't revert to an `IntersectionObserver` trigger.

So if restaurants suddenly stop showing, or a request 429s, the cause may be the WAF or the quota — not the code. See [docs/incidents/2026-06-26-places-api-cost.md](docs/incidents/2026-06-26-places-api-cost.md).

## Never block DE / Hetzner / datacenter ASNs at the Cloudflare edge — that's the own origin

~40% of Cloudflare traffic shows country **DE** hitting `api.esdeveniments.cat` on SSR data paths (`/api/events`, `/api/places/regions/options`, …). That is **not** a bot — it's the Coolify box on **Hetzner** (ASN 24940, Germany) calling its own backend through Cloudflare on every render. A disabled "block non-ES" WAF rule already exists from a past attempt, and a Cloudflare AI assistant will recommend challenging datacenter ASNs (incl. 24940 / AWS). Applying either takes down SSR. Use *managed challenge* on named bot-source countries (SG/JP/CN), never *block* by geography/ASN, and always verify origin egress before any country/ASN edge rule.

## Behind Coolify/Traefik, `request.nextUrl.origin` is the container's internal bind

In a route handler on the self-hosted box, `request.nextUrl.origin` (and `request.url`) is `https://0.0.0.0:3000`, **not** the public host — Next sees the internal bind, not what the browser used. This silently broke the Logto OIDC `redirect_uri` on the first preview deploy: it pointed at `0.0.0.0:3000/api/auth/callback`, which the IdP rejects (and tests on localhost never caught it, because there the bind *is* the public origin). Curiously, the same value is correct inside `proxy.ts` (middleware sees the real host), so the bug only bites route handlers.

Rule: any externally-facing URL built in a route handler (OAuth redirect URIs, post-logout URIs, absolute links in emails/webhooks) must derive the origin from `x-forwarded-host` / `x-forwarded-proto`, not `nextUrl.origin`. Use `getRequestOrigin()` in `lib/auth/logto.ts`. It's safe to trust the forwarded headers because the proxy overwrites client-supplied ones, and Logto's exact-match redirect allowlist is the real gate. This can only be caught against a real proxied deployment — the `prod-arch-smoke` localhost build can't see it; the post-deploy smoke in `deploy-coolify.yml` asserts the deployed sign-in `redirect_uri` matches `DEPLOY_URL`.

## The service worker must never cache `/api/auth/*` — a stale cache outlives logout

Logout looked broken on the first Logto preview: after sign-out the navbar stayed logged-in and `/api/auth/me` kept returning 200 with the user. The cookies were actually cleared (a `curl` and a `?cb=` cache-buster both returned 401) — the lie was in the **service worker**. The catch-all `/api/` `StaleWhileRevalidate` route in `public/sw-template.js` cached `/api/auth/me`; it only gates on status 200 and ignores the route's `Cache-Control: no-store` (the `respectCacheControlPlugin` is wired into the pages cache, not the API cache). So the SW served the logged-in response from before logout. `/api/auth/sign-out` likewise landed in the pages cache as a navigation. Note `cache: 'no-store'` on a `fetch` does NOT bypass the SW — that flag only touches the HTTP cache, so the symptom survives a hard fetch and only `curl` (no SW) tells the truth.

Fix: a `NetworkOnly` route for `/api/auth/*` registered **before** the navigation and catch-all `/api/` routes (Workbox is first-match-wins). Any future auth-state or per-user endpoint needs the same treatment — never let it fall into a caching strategy. `test/service-worker.test.ts` asserts the auth route exists and is ordered before the catch-all. Generated `public/sw.js` is gitignored; edit the template and run `yarn prebuild`.

**Deploying the fix to existing users — the SW lifecycle trap (2026-07-26):** Adding `NetworkOnly` alone is not enough. Workbox-managed caches invalidate on a `suffix` bump or `cleanupOutdatedCaches()`, but the catch-all `/api/` route uses a **literal** `cacheName: "esdeveniments-local-api-cache"` outside Workbox's rename system, so the stale `/api/auth/me` 200 survives a suffix bump. Worse, Workbox's `CacheableResponsePlugin({ statuses: [0, 200] })` means an in-flight SWR update with a 401 will *not* overwrite the cached 200 — the SW keeps serving the pre-logout response until that exact cache key is wiped. Without `self.skipWaiting()` on `install`, the new SW stays in `WAITING` until every tab of the app closes, so any SW-side fix silently fails to reach users that already have the broken SW installed.

Three things go together: (1) `self.addEventListener("install", () => self.skipWaiting())` so the new SW forces a takeover the moment it installs; (2) bump `suffix: "v4"` → `"v5"` so precache/runtime caches are renamed and `cleanupOutdatedCaches` prunes them; (3) `await caches.delete("esdeveniments-local-api-cache")` inside the `activate` handler so the hardcoded poison cache is explicitly purged. Skip any one and the bug returns.

## The CSRF origin allowlist makes `/api/favorites` a localhost-only false green

The favorites POST is CSRF-guarded by an origin allowlist that includes `localhost:3000` in dev. So on localhost the write passes; it only **403s on a non-localhost / non-www host** — i.e. a Coolify PR preview or staging. Same shape as the proxy-origin bug: the environment that's convenient to test on is exactly the one that can't reproduce the failure. Test any origin/CSRF-gated write (favorites, and future authed mutations) on the Coolify preview, and if a POST 403s only off-localhost, suspect the allowlist host set, not the client. Manual runbook: `docs/logto-auth-setup.md`.

## `NEXT_PUBLIC_*` are baked at build (from GitHub) — not read from Coolify at runtime

The prebuilt-image deploy (PR #371) builds the image in GitHub Actions and runs it in Coolify, so env vars split in two: `NEXT_PUBLIC_*` are inlined **at build** from the **GitHub** environment secrets; runtime secrets (`HMAC_SECRET`, `REDIS_URL`, `STRIPE_*`, …) are read **at runtime** from **Coolify**. The `getApiUrl`/`getApiOrigin` "indirect lookup" in `utils/api-helpers.ts` was meant to keep `NEXT_PUBLIC_API_URL` runtime-readable, but it does **not** — Turbopack still inlines it (grep `/app/.next/server` and you'll find literal copies). So for a Docker-Image app the Coolify `NEXT_PUBLIC_*` values are dead; GitHub's are authoritative.

On 2026-06-27 the GitHub `staging` secret `NEXT_PUBLIC_API_URL` was missing the `/api` suffix → every fetch hit `/events` (→ 500) → `fetchEventsExternal` swallowed it into an empty list → blank events with HTTP 200 and **no logs** (`removeConsole` had stripped the error; now fixed to keep `console.error`). The Coolify-built (dockerfile) staging app was fine because its build bakes Coolify's own correct value, which hid the mismatch. Rules: GitHub secrets are the source of truth for `NEXT_PUBLIC_*` in image builds; `NEXT_PUBLIC_API_URL` must include `/api` (backend serves `/api/events`); the prod `:main` build uses **repo-level** secrets (there is no `production` GH environment) so verify `https://api.esdeveniments.cat/api` before cutover; confirm a baked value with `docker exec <c> sh -c "grep -rhoE 'https://api[a-zA-Z0-9._/-]*' /app/.next/server | sort -u"`. The post-deploy smoke test now asserts `/api/events` returns data so this can't ship silently again. See [docs/ci-build-push-migration.md](docs/ci-build-push-migration.md).

## Cloudflare Zaraz runs zone-wide — a Google tag there fires on every host, bypassing app gating

On 2026-08-18 the prod GA4 property (`G-1F86ZBKSJ0`) showed `staging.esdeveniments.cat` and `coolify.esdeveniments.cat` traffic. The app was innocent — `app/GoogleScripts.tsx` gates gtag/Ads behind an `isProductionHost` allowlist. The source was **Cloudflare Zaraz**: the zone-level tag manager injects its loader into every hostname in the `esdeveniments.cat` zone and carried a GA4 integration with the prod measurement ID, so it fired `stats.g.doubleclick.net/g/collect?t=dc&tid=G-1F86ZBKSJ0` on staging and on the Coolify dashboard itself. Anything that runs at the CDN/zone level (Zaraz, Workers, edge injections) executes *outside* the app and cannot be stopped by app-side host gating. When "foreign traffic in GA" appears, check what Cloudflare injects — and probe with a live browser that logs network requests: `curl`/grep of the served HTML misses Zaraz because the loader is UA-gated/inline. Fix = remove the GA4/Ads integration from Zaraz (the app already implements GA4 + Ads + Consent Mode v2 natively); detect with the nightly `no-google-tracking` E2E against the deployed staging host; clean up with a GA4 hostname data filter. See [docs/incidents/2026-08-18-zaraz-zone-wide-google-tags.md](docs/incidents/2026-08-18-zaraz-zone-wide-google-tags.md).

## Cutting a Coolify app to Docker Image: `BUILD_VERSION` survives a naive env copy

When standing up the new Docker Image apps (2026-07-03, both staging and prod),
copying env vars over from the old Dockerfile app also copied `BUILD_VERSION` —
no copy method excludes it automatically. Left in place, it shadows the value
the image bakes at build time and silently breaks the `/api/health` version
check `deploy-coolify.yml` polls after every deploy (the deploy job then times
out waiting for a SHA that never appears, even though the container is
actually healthy). After any env-var copy onto a Docker Image app, check for
and delete `BUILD_VERSION` before wiring in the CI webhook. See
[docs/ci-build-push-migration.md](docs/ci-build-push-migration.md).

Also: Coolify's "Deploy Webhook" is a distinct URL from the app's public FQDN
and from the "Manual Git Webhooks" section on the same page — grab it from the
top of the app's Webhooks tab, it needs the `Authorization: Bearer` header the
same way `COOLIFY_WEBHOOK_URL`/`_STAGING` are consumed in the workflow.

## PR review-loop must wait for AI bot re-reviews to settle before declaring convergence
After a push that should re-trigger bots, the GitHub review-thread stream
arrives over a few minutes (Copilot + CodeRabbit + Greptile + Cubic + Gemini
each have their own polling cadence). A single `gh api graphql` filtered
list at time T is conclusive evidence of *that instant*, not the eventual
stable state. Round 2 on PR #426 fetched 1 unresolved thread and declared
convergence; another 12 landed within ten minutes, including two P1
regressions the same PR's round-1 commit had introduced. Rule: poll twice,
≥ 4 min apart, and only call convergence when `totalCount` is stable AND
`unresolved == 0` (or new threads are declines of previously-declined
items). See `docs/incidents/2026-07-26-pr-review-loop-missed-threads.md`.

## An enrichment wrapper that `return null`s on backend 401 masks every authenticated-session regression
`lib/auth/enrichment.ts.enrichWithBackendProfile` used to call
`getAuthenticatedUserExternal(accessToken)` and silently `return user` on any
failure — so when the backend rejected the Bearer with 401 (audience
mismatch, JWKS not imported in preprod, etc.), the session *looked* valid
because the id_token was itself correct. The navbar then rendered with an
empty `username` (`getProfileSlug(user) => ""`) and the profile menu item
disappeared. Users reported "I can't see my profile in the menu" with no
breadcrumb to the actual cause. Rule of thumb: any "best-effort" wrapper
that can silently down-grade to a less-privileged user view MUST surface the
failure mode on the result (here: `profileEnrichmentFailed: "auth" | "transient"`)
so the UI can render an honest warning. Also: log JWT `iss`/`aud`/`exp` claim
hints at the rejection site so the next log scrape immediately tells you
whether the audience is wrong, the issuer is wrong, or the JWT expired —
don't redact everything, just enough PII to stay safe.

## `AuthProvider`'s client session is hydrated once — nothing keeps it in sync

`lib/auth/AuthProvider.tsx` fetches `/api/auth/me` exactly once, in a
`useEffect` on mount, and caches the result in React state for the tab's
lifetime. `useAuth().user` never updates on its own again. A plan to fix the
profile-completion onboarding (`/perfil/edita`, avatar upload) originally
assumed `router.push()` / `router.refresh()` after a successful `PATCH
/api/users/me/profile` would be enough to reflect the new
`profileCompleted`/`username`/`avatarUrl` — it isn't: `router.refresh()`
only re-runs Server Component data fetching, and `AuthProvider` sits above
the navigating route segment so it never remounts. Without an explicit
resync, the `/publica` profile-completion gate would re-check a stale
`false` even after a successful save. Fix: `AuthProvider` now exposes
`refetchUser(): Promise<void>` (extracted the mount-time fetch into a
reusable `load()` so both paths share the retry/abort logic) — any client
mutation that changes session-derived fields (profile PATCH, avatar
upload/remove) must call it explicitly. `router.refresh()` alone is not
enough for anything read from `useAuth()`.

## The profile events endpoint takes `period=active|past`, not `status=upcoming|past`

The profile events split plan (2026-07-30, now in git history) was drafted against a param
named `status`. Gerard's actual contract (confirmed 2026-07-30, live on PRE)
is `period`, required, lowercase, on both
`/api/users/{username}/events?period=active|past` and
`/api/users/me/favorites/events?period=active|past` (same spec, for the
future favourites split). `active` includes upcoming *and* in-progress
events; `past` sorts most-recent-first. `lib/api/users-external.ts`
`getUserEventsExternal` keeps `status: "upcoming" | "past"` as its own
parameter name (a domain word, matching `ProfileEventsSectionProps`) and
translates it to `period` at that one boundary — see `PERIOD_BY_STATUS`.
If a future endpoint needs the same split, translate at the API-layer
boundary rather than renaming the domain-level `status` everywhere it's
threaded through.

**Update, 2026-07-31:** the fix above only touched `users-external.ts`. It
missed `/api/users/me/favorites/events` — the plan's own finding #2 argued
favourites didn't need a `period` split yet, so `favorites-external.ts` was
left sending just `page`/`size`. The backend enforces `period` there too,
live, independent of whether the frontend favourites split has shipped:
every `listFavoriteEventsExternal` call was failing with
`HTTP 500 "Required request parameter 'period' ... is not present"`
(confirmed via Coolify staging logs), which `/api/favorites` turns into a
hardcoded 502, breaking `/preferits` and — because homepage cards never
pass `initialIsFavorite` (`components/ui/hybridEventsList/index.tsx`) and
rely entirely on the client fetch to `/api/favorites` to learn favorite
state — leaving homepage hearts stuck unfavorited on every fresh load.
There is no `period=all`; `listFavoriteEventsExternal` now fetches both
`active` and `past` and merges them, since `/preferits` needs both (display
+ `FavoritesAutoPrune`'s expired-favourite cleanup, PR #430) in one list.

`upcomingEventCount`/`pastEventCount` on `UserPublicResponseDTO`
(`lib/validation/user.ts`) are unconfirmed — still `.nullish()`, degrading to
a label-only tab until the backend starts sending them.

## A field the backend drops can empty every event list, with HTTP 200

Backend v2 (PRE, 2026-10-18) removed event `type`. Two frontend checks still
required it: the Zod event schema and the `isEventSummaryResponseDTO` type
guard. Zod rejected every payload and the guard filtered every remaining
event out, so lists rendered empty with no error page. v2 also answers 401
to any request without `X-Backend-Key`, which the safe fallbacks turn into
the same empty lists. When the backend contract changes, grep for the
removed field in `lib/validation/` and `types/api/is*.ts` first, and check
PRE's `/v3/api-docs` (it needs no key) before trusting an empty page.

## Backend text can be the word "null"

Since the Spring AI 2 upgrade (2026-09-24) the backend's AI importer saved
the text "null" for missing values (Jackson 3 ignored the Jackson 2
annotations that cleaned it; esdeveniments-backend#114). Zod accepted it as a
normal string, so event pages showed "null" as the price and venue, on
staging and production, for weeks. The event schemas in
`lib/validation/event.ts` now read "null" and blank text as missing
(`optionalText`, `requiredText`). Use them for any new free-text event field,
and never show backend text on a page without going through a schema.

## A DTO type must not promise more than its Zod schema

Imported single-day events arrive with `endDate: null` (the backend column is
nullable; only the publish form requires it). The Zod schema allowed it, but
`EventSummaryResponseDTO` said `endDate: string` and the parsers cast
`result.data as …DTO`, so the `null` vanished from the types. `lib/meta.ts`
trusted the type and checked only `endDate` for its 60-day noindex, so those
events stayed indexed forever, while the events sitemap and the festa major
proxy had added `|| startDate` by hand and dropped them (#808). The parsers in
`lib/validation/event.ts` now assign `result.data` to the DTO type instead
of casting, so a type stricter than its schema fails `yarn typecheck`. That
check found more of the same (`city`, `region`, `province`, `weather` and
`metaTitle` could be `null` against non-null types). Don't add `as` back;
fix the type, or turn `null` into `undefined` in the schema
(`nullAsMissing`). The one cast left is `relatedEvents`, whose schema is
lenient on purpose. Whether an event is past its noindex window
comes from `isExpiredEventDates` (`utils/event-helpers.ts`), shared by the
page, the sitemap and the proxy.

## Module-level state is not shared between a server action and a route handler

`lib/cache/event-detail-cache.ts` kept its cache in a module-level `Map` and
documented that the edit action and `/api/events/[slug]` shared it. A production
build bundles them separately, so each got its own copy. The action cleared its
copy, the route kept serving the old event, and owners saw their edit only after
the 30-minute TTL. `next dev` uses one module graph, so it never showed. Keep
state that two entry points must share on `globalThis`, as `redis-client.ts`
does, and test it by importing the module again after `vi.resetModules()`.
The same split applies to `instrumentation.ts`: a startup warm-up there fills its own copy, and `connection()` throws outside a request. `createCache({ globalKey })` and the `warm*` readers (`skipConnection: true`) handle both (`warmReferenceCaches`). In a build of 2026-11-04 the listing pages shared one copy of the categories reader (`chunks/ssr/lib_api_categories_ts…`), while `instrumentation.ts` was compiled into a separate chunk with its own, so a warm-up there left the pages cold.
The sponsor caches in `lib/db/sponsors.ts` had the same split, and it showed even in `next dev`: the webhook and image-upload routes cleared their own copy, so a paid banner stayed off its town page for up to 10 minutes and `/api/sponsors/checkout` could sell a town for 5 minutes after it was booked. Both caches now pass `globalKey`; `payment.sponsor-flow.spec.ts` would catch a regression.

## Pin `NEXT_PUBLIC_SITE_URL` when you run e2e against pre-production

`NEXT_PUBLIC_SITE_URL` is inlined at build time, and the event page fetches its
own `/api/events/{slug}` through that origin. Unset, it falls back to the
production site, so an event that exists only on pre-production renders "not
found" while the backend serves it. Build with `NEXT_PUBLIC_SITE_URL=http://localhost:3000`
for local runs. The e2e-integration workflow already does. The sponsor checkout
refuses a non-https site URL in production, so the payment specs need an https
value instead.

## Specs that type a password must hide it from the report and the trace

Playwright prints every `fill()`, `type()`, `press()` and `keyboard.insertText()`
value in the step title, and the staging workflows upload `playwright-report/`.
The repo is public, so the artifact is too. The nightly of 2026-11-16 carried the
staging password in 41 `Fill` steps (`completeHostedLogin`) with `trace: "off"`
already set: the trace and the step titles are separate leaks. Fill credentials
with `fillSecret` (`e2e/helpers/login.ts`). It selects the field, inserts the
text with the CDP command `Input.insertText`, which Playwright doesn't list as a
step, and checks the value with a boolean so a mismatch prints nothing either.
ESLint fails a `fill`, `type`, `pressSequentially` or `insertText` call whose
argument is named `password`, `secret` or `token`.

Keep `test.use({ trace: "off" })` too. The trace records the CDP arguments and
API request headers, `Authorization` included (`payment.sponsor-flow.spec.ts`).
Do both in any new spec that logs in with a real credential or sends a secret
through `request`. If a report already carried a credential, rotate it: the
artifact stays downloadable for 7 days.

`console.log` output reaches the report too, as the `stdout` attachment. GitHub
masks secrets in the job log but not there. `publish-integration.spec.ts` printed
every `/api/` response body, so `/api/auth/me` put the staging account email in
the report while the job log showed `***`. It now prints `<hidden>` for
`/api/auth/*` bodies. A spec that logs responses needs the same filter.

The CI HTML report keeps only failed and flaky tests (`onlyFailures` in
`playwright.remote.config.ts`), so a green run uploads no step titles. It is a
second layer: a failing run still publishes its steps, so keep using `fillSecret`.

## A spec that reloads the event page after publishing must dismiss the promote upsell

Publishing stores `esdeveniments:post_publish_upsell:<slug>` in localStorage, and
every owner visit to `/e/<slug>` reopens the promote modal while that marker
exists. Only `PromoteUpsellModal` clears it, when its lazy chunk mounts, and
`publishTestEvent` returns as soon as the URL matches. After #793,
`event-delete-creator-only.spec.ts` reloaded the page before that: the modal
opened, everything behind it went `inert` and the owner menu click timed out on
all 3 attempts. Call `dismissPromoteUpsell(page)` (`e2e/helpers/publish.ts`)
between publishing and the reload. Only a spec that revisits the event page as
the owner in the same browser context needs it, because the marker is in
localStorage.

## Stripe Checkout can't be driven by a bot, and returns to another origin

Filling the card form on `checkout.stripe.com` from Playwright got an hCaptcha
challenge on half the runs (Nov 2026), and Stripe says its hosted pages "have
security measures in place that prevent automated testing". The payment specs
stop at Stripe's page and pay through `/v1/payment_pages/{id}/confirm`, as
`stripe trigger checkout.session.completed` does (`e2e/helpers/stripe.ts`).
Stripe then returns to the configured public origin (production `www` for the CI
build, `staging` for the backend's promotions), not to the app under test, so
the specs redirect those URLs back (`routeReturnsToApp`). The sponsor return URLs
used to drop the buyer's language as well: they now keep the `/en` or `/es` prefix.

Until 2026-11-14 the test-mode Stripe account had no webhook endpoint at all, so a
sponsor paid on staging never activated (every event showed `pending_webhooks: 0`
with nowhere to go). It now has `we_1Ubdfy2YmrmwO0bSac8xOkpp` for
`https://staging.esdeveniments.cat/api/sponsors/webhook`, and Coolify staging's
`STRIPE_WEBHOOK_SECRET` is its signing secret. Check with
`stripe trigger checkout.session.completed`: the new event's `pending_webhooks`
drops to 0 only after staging answers 2xx.

## A rejected refresh token must not leave its claim open

`coordinateRefresh` claims a refresh token in the database before it calls Logto.
When Logto answered 4xx, the claim stayed open with no result. Every later
request with that token waited 20 seconds, then threw an error without a status,
which `resolveSession` treats as transient (503), so the dead cookie was never
cleared. Leaving timeouts and 5xx unresolved had the same effect for 30 days.
The code now stores every failed exchange for 5 seconds (with its status when
there is one), so waiting requests fail fast, and then releases the claim. If the
provider had used the token, the retry gets `invalid_grant` and signs the user
out. Nobody holds the rotated tokens then, so nothing better is possible. A rotated
token whose result expired throws 401, not a statusless error, so the cookie is cleared.

## A refresh claim needs a lease, keyed on `result_until`, not `result`

A process that died mid-exchange (a deploy restart, a crash) left its
`auth_refresh` claim open with no result. Every later request with that token
waited 20 seconds and got 503 until the user signed in again. The claim now has
`claimed_at` and a lease; after it, a request may take the claim over. The lease
must cover everything a live owner does after the claim commits: reading the
claim reply, the Logto call and the result write, each up to its own timeout.
The first version covered only the Logto call, so a slow but live owner could be
stolen from. Test "no result" as `result_until IS NULL`: the
cleanup step sets `result = NULL` on expired results, so a spent rotated token
also has a NULL `result`, and a lease keyed on it would replay that token.
Derive the lease from `TURSO_TIMEOUT_MS` and `LOGTO_TOKEN_TIMEOUT_MS`, never a
separate number, so a longer timeout cannot make the lease shorter than a live
owner.

## PR E2E builds and runs the app in the runner

The required "E2E tests (Playwright)" check no longer waits for a Vercel
preview (the Vercel quota ran out and previews stopped). The job in `ci.yml`
runs `yarn build` and `yarn start` with `E2E_TEST_MODE=1` and
`NEXT_PUBLIC_E2E_TEST_MODE=1`, then Playwright against `http://localhost:3000`.
`NEXT_PUBLIC_API_URL` is inlined by `yarn build`, so the build step sets it.
The secrets are read at runtime, so the start step needs `HMAC_SECRET`,
`BACKEND_SERVICE_SECRET` and the `*_TEST` Stripe and Turso secrets. It also
sets `INTERNAL_SITE_URL=http://localhost:3000`: cached readers resolve the
app's own `/api` from config, not from the request Host, so without it they
read production `www` instead of the build under test. If the
backend rejects the request, safe-fallback routes (categories, places, news)
return 200 with empty data, while `/api/events` passes the upstream error on;
either way the data specs fail. The job does not reuse the quality job's build
or its `.next/cache` key, because `NEXT_PUBLIC_E2E_TEST_MODE` is inlined at
build time.

## E2E runs on pull requests only

The E2E job has `if: github.event_name == 'pull_request'`. On a code push to
`main` the Coolify deploy workflow runs its own build and E2E (it ignores
`**/*.md`, so docs-only pushes run no E2E). A skipped E2E check on a
push run is expected, not a pass.

## Test-mode specs read `E2E_TEST_MODE` in the Playwright process

`publica_to_event.flow.spec.ts` calls `test.skip` on `process.env.E2E_TEST_MODE`
inside Playwright, so setting it only on the server step skipped the spec on
every deploy. Set it on the step that runs `yarn test:e2e` too.

## Playwright hooks keep the 30 s default under a describe-level timeout

`test.setTimeout()` at describe level covers the tests, not `beforeAll` or
`afterAll`. A real login plus publish in `beforeAll` hit 30 s. Call
`test.setTimeout()` inside each slow hook.

## Keep the window as the scroller: `overflow-x: clip`, never `hidden`, on `html, body`

`styles/globals.css` used to give `html, body` `height: 100vh` and
`overflow-x: hidden`. That made `<body>` the scroll container: `window.scrollY`
stayed 0, `window` scroll listeners never fired, Next.js's scroll reset on
navigation was a no-op (users landed mid-page with the navbar hidden), and Back
lost the list position. `overflow-x: clip` clips the same way without creating
a scroll container, and `min-height` lets `<html>` grow with the page. Because
`<html>` sets an overflow, `body { overflow: hidden }` no longer reaches the
viewport: lock page scroll on `document.documentElement`, as Headless UI does.
If a Headless UI dialog already holds that lock, leave it alone: saving its
`hidden` and writing it back after Headless releases leaves the page
unscrollable until reload. Safari before 16 ignores `clip`, so it gets no
horizontal clipping on `html, body`. Don't add a `hidden` fallback: it breaks
the sticky navbar.
Playwright's `scrollIntoViewIfNeeded()`, `hover()` and `click()` scroll the
nearest scrollable ancestor. While `<main>` had `overflow-hidden` (until #507) they
scrolled `<main>` itself, and a popover clipped for users looked fine in tests.
To test what a user sees, scroll with `page.mouse.wheel()` and move the mouse
by coordinates.

## A direct child of `<main>` needs `w-full min-w-0`

`<main>` (`components/ui/layout/base/index.tsx`) is `flex flex-col items-center`,
so a child with no width of its own grows to the width of its widest content.
`FilterLoadingGate` had none, and once the promoted carousel moved inside it
(#607) its row of 75vw cards stretched it to ~950 px on phones: the carousel
had nothing to scroll and `<main>`'s `overflow-x-clip` cut the listing off on
both sides. Give such wrappers `w-full min-w-0`. Check it by comparing the
wrapper's width with `innerWidth` on a 390 px viewport.

## `aspect-ratio` plus a `min-height` sets a minimum width

A box with `aspect-ratio` turns its `min-height` into a minimum width:
`min-h-[80px]` at 5:1 is 400 px. `min-w-0` doesn't undo it. The sponsor banner
had that, so on every phone it pushed its wrapper past the screen, and
`<main>` (see above) centered it and cut the page on both sides. Cap the
height with `max-h-*` and leave `min-h-*` off boxes that set `aspect-ratio`.
The same cut happens with any wide unbreakable content, like a
`whitespace-nowrap` label in a 2-column grid. `scrollWidth` never shows it,
because `overflow-x: clip` hides it, so `e2e/mobile-overflow.spec.ts` measures
every element in `<main>` at 320 px. CI has no image sponsor (the house ads
are text), so to cover banners run it against production too:
`PLAYWRIGHT_TEST_BASE_URL=https://www.esdeveniments.cat yarn test:e2e --config playwright.remote.config.ts e2e/mobile-overflow.spec.ts`.

## AdSense vignettes put the old scroll position back after a client-side navigation

An AdSense vignette can open when the user clicks an in-app `<a>`. It saves the
scroll position and shows the ad. When the user closes it, it clicks the link
again (Next navigates and scrolls to the top). About a second later it calls
`window.scrollTo` with the old page's position, so the event page opens
mid-page. This happens in every browser, but only when a vignette is shown
(frequency capping makes it look random). Blocking ads makes it go away, so
reproduce it with ads loaded and consent given. The fix is Google's opt-out,
`data-google-vignette="false"`, on every in-app link: the `Link` in
`i18n/routing.ts` and the `Pressable*` primitives add `NO_VIGNETTE_LINK_ATTRS`
(`utils/constants.ts`). AdSense only reads the attribute on the clicked anchor,
not on its parents. `router.push` doesn't trigger vignettes. Vignettes on Back,
on inactivity and on tab revisit can't be turned off per link: use AdSense ›
Auto ads › "Allow additional triggers for vignette ads".

## Image preloads: use `ReactDOM.preload()`, not JSX `<link rel="preload">`

In React 19, a Server Component rendering JSX `<link rel="preload" as="image" imageSrcSet={…}>` without `href` stays in `<body>` (#508), while passing `href` makes RSC emit both a Flight `:HL` hint (without `href`) and the JSX `<link>` (with `href`), producing duplicate `<link rel="preload">` tags on cached and initial shells (`facebook/react#35889`). Use `preload()` from `react-dom` instead: it emits a single deduplicated `<link>` and omits `href` when `imageSrcSet` is set (per WHATWG spec). Call `preload()` directly in the initial shell for static sets (the home hero in `app/[locale]/page.tsx`), and render the `"use client"` leaf `<ImagePreload>` (`components/ui/common/image/ImagePreload.tsx`) inside streamed `<Suspense>` or `"use cache"` boundaries — calling `preload()` from a Server Component inside a streamed boundary only emits Flight `:HL` after Fizz's request context closes, so Fizz drops the HTML `<link>`.

## Next keeps visited pages mounted: never find page content by global id or edit React's DOM

With `cacheComponents`, Next keeps the last visited page mounted but hidden
(`<Activity>`) after a client navigation. So after one navigation from an event
page to another there are two `#event-description-body` elements, and
`document.getElementById` can return the hidden page's. The old translate
button found the body that way and wrote the translation with `innerHTML`.
That changed the wrong page, and since React doesn't rewrite an unchanged
`__html`, a refresh with a new description kept the old translation, and a
late reply landed on the new text (#835 patched it with timers, keys and a
section-scoped lookup, then reverted). Keep what's on screen in React state
and render it: `TranslateDescription` gets the server-rendered body as
`children` and renders the translation (sanitized by the server action)
instead, tied to a hash of the text it came from. No global ids for page
content, no `innerHTML` writes, no `setTimeout` swaps.

## Local builds: leave `SENTRY_AUTH_TOKEN` empty

`next.config.js` uploads source maps and creates a Sentry release whenever
`SENTRY_AUTH_TOKEN` is set, and `.env.local` may set it. Every local
`yarn build` then adds a junk release to the production project. Build with
`SENTRY_AUTH_TOKEN= yarn build`.

## Local Lighthouse: run it on Playwright's Chromium

Lighthouse against Chrome 156 fails with "connection closed". Point
`CHROME_PATH` at the Chromium that Playwright installs (on macOS,
`~/Library/Caches/ms-playwright/chromium-*/chrome-mac-arm64/Google Chrome for
Testing.app/Contents/MacOS/Google Chrome for Testing`).

## Run the bundle gate in the main checkout; refresh its baseline from CI

In a git worktree with a symlinked `node_modules`, the `.nft.json` trace files
list longer paths. Every route's `serverBytes` grows a few KB, and
`compare-bundle-sizes.mjs` reports dozens of false errors. Refresh
`bundle-size-baseline.json` from the `bundle-sizes` artifact of a green develop
CI run (`gh run download <id> -n bundle-sizes`), never from a local build.
The artifact lists `routes` as an array; the baseline keys them by route and
keeps its own `version` and `thresholds`. `compare-bundle-sizes.mjs` reads
`client.totalBytes` directly (falling back to legacy `clientTotalBytes`) and
fails loud if either `client.totalBytes` or any prerendered HTML entry in
`pages` is missing. Key the artifact's
`pages` array by `page` the same way (`{ "/ca": { "jsGzipBytes": … } }`).
Without `pages`, the per-page JS check is skipped, and that check is the one
that sees a shared chunk grow on the home and listing pages: zod 4 added
16 KB gzip there while `client.totalBytes` fell.
`yarn build` itself fails in such a worktree. Turbopack rejects the symlink
("the symlink target leaves the configured filesystem roots"), so build in the
main checkout or run a real `yarn install` in the worktree.

## `vi.resetModules()` keeps `vi.mock` factories

A `mockImplementation` set on a mocked module survives `vi.resetModules()` and
leaks into later tests. Restore the original implementation in a `finally`.

## Shared code must not import `messages/*.json`

The bundler ships an imported JSON file whole. `utils/constants.ts` and five
shared utils imported the locale files for a few labels, so every client
component that reached them loaded a 72 KB gzip chunk holding `ca`, `es` and
`en`. They now read `i18n/locale-labels.generated.json`; run
`yarn i18n:labels` after editing `i18n/locale-lists.json` or the `Utils`
sections it copies. `test/locale-labels.test.ts` fails on drift or a new JSON import.
Outside tests, only `i18n/request.ts` loads the full message files.

## Messages are precompiled: strings only, no `t.raw()`

`next.config.js` turns on next-intl `experimental.messages.precompile`, so the
build compiles every message in `messages/*.json` to ICU code. Nested objects
(namespaces) are fine, but the build fails when a leaf is an array or another
non-string value, or holds an HTML tag with attributes (`<a href=...>`), and
`t.raw()` returns compiled data instead of the string. Put lists (month names,
word lists) in `i18n/locale-lists.json` and read them through
`utils/constants.ts`; read nested strings with `t.has()` plus `t()`. Unit tests
use the raw JSON and do not catch this, so run `yarn build`.

## The backend looks events up by slug only

`GET /api/events/{slug}` returns 404 for an event UUID on the v2 backend. Docs and
agent surfaces (llms.txt, MCP, agent-view, OpenAPI) say slug only.

## "N × locator resolved to visible" after a locator handler is not a stuck overlay

After `addLocatorHandler` runs, Playwright waits for the overlay to hide and logs
each poll: `5 × locator resolved to visible <div … animate-disappear>`. Its next
line, `interception handler has finished, continuing`, is written only once the
overlay is hidden. Five polls at Playwright's backoff is about 270 ms, which is the
Follow-us popup's normal 300 ms close. The 2026-10-21 nightly timeout blamed on the
popup was the date picker: its placeholder swaps itself for the real picker on
pointer enter, so a click lost its target (`element was detached from the DOM`).
Read the lines after the handler before blaming the overlay.

## The publish button ignores clicks for 250 ms after the last step opens

`EventForm` arms Publish 250 ms after the last step renders, so a double tap on
Next cannot publish. A spec that clicks Publish sooner is silently ignored and then
times out waiting for navigation. Wait for `data-publish-armed="true"` on
`event-form`, never a fixed sleep.

## Cloudflare caches `/api/*` only through a Cache Rule, and honors `Vary` only through one

On the Free plan Cloudflare does not cache `/api/*` by default
(`cf-cache-status: DYNAMIC`), whatever `Cache-Control` says. A Cache Rule can
opt a route in, and `/api/image-proxy` is the one that earns it: a miss fetches
the upstream image and usually re-encodes it with Sharp (0.2-0.8 s, measured
2026-10-24). Cloudflare ignores `Vary: Accept` unless a Cache Rule configures
Vary, so the image proxy returns bytes that depend on the URL only: it picks the
output format from the `format` query param, never from the `Accept` header.
That keeps one cached copy per URL with no Vary setup. Do not reintroduce
`Accept` negotiation there without a Vary rule, or Cloudflare would serve one
browser's format to every browser. Deploy URL-only code before you enable the
rule for a host.

## Browser Sentry must be initialised in `instrumentation-client.ts`

Turbopack ignores `sentry.client.config.ts`. Until 2026-10-24 the browser
`Sentry.init()` lived there, so production sent no client errors for months,
with no build error or warning. Keep the init in `instrumentation-client.ts`.
To check a deploy, load a page and look for `window.__SENTRY__`, then throw an
error in the console: a `POST /monitoring?o=…&p=…` request should follow.
The `webpack.treeshake` options in `next.config.js` also do nothing under
Turbopack; `compiler.define` (`__SENTRY_TRACING__`, `__SENTRY_DEBUG__`) is what
strips Sentry's tracing and debug code. Even then, `init()` from
`@sentry/nextjs` adds 148 KB raw to the boot chunk, so the file builds a
`BrowserClient` by hand (48 KB). That client must set what `init()` did for
free: `release` (`process.env._sentryRelease`), `tunnel` (`sentryTunnelFor`)
and `eventFiltersIntegration` (without it `ignoreErrors` and `denyUrls` do
nothing).

## react-day-picker ignores CSS variables set on a parent

The library declares its defaults (`--rdp-accent-color`, `--rdp-day_button-height`,
...) on `.rdp-root` itself, so variables set on a wrapper never reach it. The old
`.rdp-filter-wrapper` asked for 28px days and got 42px, and the publish calendar's
arrows stayed the library's blue. Set the variables on `.rdp-calendar .rdp-root`.
In range mode, a controlled `selected` with `to === from` counts as a full range,
so with `resetOnSelect` the next tap starts over instead of picking the end.
`DateRangeCalendar` keeps `to` undefined while it waits for the second tap.

## `@tailwindcss/forms` ignores `accent-*` on radios and checkboxes

The plugin resets their `appearance`, sets `color: #2563eb` on the input
itself and paints the checked state with `currentColor`. So `accent-primary`
does nothing, and a `text-primary` on the parent label does not reach the
input. It also rings them on every `:focus`, mouse clicks included. The base
layer in `styles/globals.css` now makes every checkbox and radio brand red and
rings them only on `:focus-visible`. Do not add `accent-*`, and never
`focus:ring-0`: that left the filters modal options with no keyboard focus.

## After `router.refresh()`, a client component keeps its state

The server re-renders with new props, but React keeps the same client
instance, so `useState` initializers do not run again. A server action that
writes a cookie (a token refresh in `promotionRequest`) re-renders the page the
same way. The promote page started with no options while `RefreshSession`
renewed the token, and kept no tab or card picked after the refresh. A
changing `key` fixes the state but remounts the component, which resets its
refs and sent `promote_page_view` twice.
`PromoteEventClient` instead compares the `options` prop during render and
re-picks only when the picked option is gone or no longer available.

## A Vitest hook must not return a mock

`beforeEach(() => mock.mockReset())` returns the mock, and Vitest runs a
function returned from `beforeEach` as that test's cleanup. So the mock is
called once more after every test, and a test that makes it return a promise
that never settles times out in the hook. Use a block body:
`beforeEach(() => { mock.mockReset(); })`.

## Performance numbers: three traps

Baselines, Google's limits and the method live in `docs/performance/baselines.md`; scripts are `scripts/perf-lab.mjs` (lab) and `scripts/crux-check.py` (field).

- A local build of `main` is not a valid baseline while `main` uses backend contract v1: against the v2 API its event pages render as 404 and listings are empty, so it looks fast. Compare develop commits locally and use the live site as the production reference.
- Lab runs in E2E mode have no Google consent box, ads or analytics. On real first visits the consent box text is often the LCP (6-7 s on a slow phone), so field LCP is much worse than lab LCP.
- Start local builds with `INTERNAL_SITE_URL=http://localhost:<port>`. Cached readers resolve the app's own `/api` from config, not the request Host, so without it they read another environment.

## Funding Choices: `googlefcInactive` is no signal; test the box under the real host

FC adds the `googlefcInactive` frame for every visitor, also for those who
already chose, so a fallback keyed on it reopens the consent box on every page
(on production until #609). Use the TCF `addEventListener` events instead: the
first event has `gdprApplies`, and a returning visitor's first event is
`tcloaded` with a `tcString`. With FC on our site `getTCData` always fails (it is deprecated in TCF 2.2; use `addEventListener`),
and the `FCCDCF` cookie is set on a first visit too. FC shows no box on
`localhost`: map the production host to the local build with Chromium's
`--host-resolver-rules`, and serve it over HTTPS for returning-visitor tests
(over http FC's consent cookies do not stick). Method in
`docs/performance/baselines.md` (2026-11-02 (2)).

## `"use cache"` needs its own handler here

`cacheMaxMemorySize: 0` (set so the Redis page cache keeps no per-process copy)
also turns Next's built-in `"use cache"` store into a no-op in production.
Until `use-cache-handler.mjs` was registered as `cacheHandlers.default`, no
`"use cache"` function was cached at runtime: every call ran again. Pages that
Next stores whole (the event page) were fast anyway, because the route cache is
a separate layer. To check: log server `fetch` calls (`NODE_OPTIONS=--require`
with a small fetch wrapper) and load a page twice; a cached reader must not
fetch the second time.

## Server readers have one path: the external wrapper

`utils/constants.ts` used to set `isBuildPhase` when `NODE_ENV` was production
and `VERCEL_URL` was not set, which is always the case on Coolify. So the
"internal route + in-memory cache" path never ran in production, and a town
page made 6 to 8 uncached backend calls for places, categories and regions.
The reference-data readers (places, categories, regions, cities) now always
call the `*-external.ts` wrapper through the in-memory cache, and each calls
`connection()` before the cache so a warm cache cannot change what Next
prerenders. The list readers fall back to `[]` on failure (the categories,
regions and cities wrappers return it; `fetchPlacesAggregatedExternal` throws
and `fetchPlaces` catches), so their caches use `storeEmpty: false`. A place
404 (`null`) is a real answer and stays cached.
Town event lists use `"use cache"` instead (`fetchEventsCached`); the
promoted-events cache keeps `[]` on purpose.

## Next's `updateTag` doesn't clear Cloudflare; purge by tag

Publish and edit called `updateTag`, and the event page was fresh, but listings
stayed old for up to 30 min: `updateTag`/`revalidateTag` clear Next's caches
(Redis page cache, `"use cache"` store), not Cloudflare, which caches public
HTML for `s-maxage=1800`. `proxy.ts` (`utils/proxy-page-headers.ts`) now sends a `Cache-Tag` header
(`lib/cdn/cache-tags.ts`) and publish/edit/delete purge the event's tags in
`after()` (`lib/cdn/cloudflare-purge.ts`). Things checked on the way:

- Cloudflare ignores `stale-while-revalidate` when `s-maxage` is set, so an
  expired page is refetched while the visitor waits (`cf-cache-status:
  EXPIRED`), and "invalidate" (mark stale) behaves like a purge for us.
- Tags start with the configured site host (`getCdnHost`), not the request's
  Host header: purges are zone-wide and staging shares the zone, and a proxy
  that rewrites Host must not make the labels and the purge disagree.
- `/api/*` is never edge-cached (DYNAMIC), so a prefix purge of an API URL does
  nothing; only HTML needs purging.
- Free plan: 5 purge requests/min per account, 100 tags each. Batch.
- The purge runs in `after()`: in a server action Next has already written the
  revalidations; in a route handler they start before `after()` callbacks run.
- Pages cached before a tag existed have no tags; the post-deploy purge in
  `deploy-coolify.yml` clears them.

## The deploy's own E2E and smokes can hit the old production

Release #630 (2026-11-04, backend v2) failed its first deploy, which kept
production without events longer than planned. Two gaps, both in
`deploy-coolify.yml`:

- **E2E without `INTERNAL_SITE_URL`.** The deploy's E2E server set
  `NEXT_PUBLIC_SITE_URL=https://www.esdeveniments.cat` but not
  `INTERNAL_SITE_URL`, so cached readers (`preferConfiguredOrigin`) read event
  details from live `www`. `www` still ran the old container, which could not
  read backend v2, so every event resolved to "not found" and the deploy
  stopped before building the image. CI's E2E already set it (see "PR E2E
  builds and runs the app in the runner"); #631 added it to the deploy. Any
  server that runs the app for tests must point `INTERNAL_SITE_URL` at itself.
- **Post-deploy smokes can run before Coolify switches containers.** "Wait for
  Coolify deployment to complete" passed, but the sign-in smoke a few seconds
  later still got the old container (HTTP 401) and failed the job. The
  Cloudflare purge comes after it, so it was skipped and the cached blank home
  page stayed until a manual "Purge Everything". If a smoke fails right after
  a deploy, recheck the live site before redeploying; if the new code is live,
  purge Cloudflare by hand.

When the backend contract changes, production is blank from the backend
switch until the new frontend is live. Run the release PR's E2E before the
switch, and have Cloudflare access ready for a manual purge.

## A page's own `<Suspense>` hides `loading.tsx`: its fallback must be visible

The `[place]` page is sync and returns `<Suspense>` around `PlacePageGate`
straight away (#269, to flush the shell early). That inner boundary catches
everything, so `[place]/loading.tsx` only shows while `params` resolve, and
the root layout's boundary never shows on a client navigation. From April to
November the fallback was only `<h1 className="sr-only">`: while the gate
awaited categories and the place lookup (cold in-memory caches after every
deploy, and on every RSC navigation, which Cloudflare doesn't cache) users saw
a blank `<main>` and the footer. A build from before the November changes
behaved the same with a slow backend, so this was never a regression in
the code: it showed whenever the cache was cold. Next's instant-navigation validation passes
it because a boundary exists; it doesn't check that the fallback shows
anything. Fix (#638): `PlacePageSkeleton` in the fallback, `sr-only` h1 kept
for crawlers, guarded by `test/place-page-loading-fallback.test.tsx`
(`renderToString` with a reader that never resolves).

The home page had the same gap: `HomeContent` waits on `connection()` (in
`generatePagesData`), and its fallback was only an `sr-only` nav and a
`<noscript>`, so the PPR shell and every navigation to `/` showed a blank
`<main>`. Fix: `HomePageSkeleton` next to `HomeStaticFallback`, guarded by
`test/home-page-loading-fallback.test.tsx`. The skeleton reuses `HomeHero`,
so the preloaded hero image paints in the shell instead of after the backend
answers.

The event page's fallback (skeleton + `sr-only` slug h1) was visible but read
`params` (`use(params)` in the page). Event slugs are unknown at build time,
so the fallback couldn't go into the generic prerendered shell
(`ca/e/[eventId].html`): the first flush had a blank `<main>`, and the
skeleton came with the resume, 2–73 ms later in production on a Cloudflare
MISS. Fix: the page returns a static `<Suspense fallback={<EventDetailSkeleton />}>`
around `EventPageGate`, which reads `params` and keeps the inner fallback.
A `loading.tsx` would do the same but also wrap `edita/` and `promote/`.
Guarded by `test/event-page-loading-fallback.test.tsx`.

## A root `<Suspense>` hides the navbar on slow networks

The root layout used to wrap the whole app (navbar, `<main>`, footer) in
`<Suspense fallback={<AppShellSkeleton />}>`. React streams a finished boundary
inline only while the shell is under 12.8 KB (`progressiveChunkSize`); any
boundary over 500 B past that is "outlined": its HTML goes into a hidden
`<div id="S:x">` and a `$RC` script moves it in. `$RC` waits until 300 ms after
the first paint. The chrome is far over 12.8 KB, so it was always outlined.
When the HTML arrived in several network chunks (staging, slow phones), the
first paint showed the skeleton header and a blank `<main>`, and the real
navbar came up to ~390 ms later (measured with 4× CPU, 150 ms RTT, 1.6 Mbps).

Fix: no root boundary. Everything above a page's own boundary must be
prerenderable, so a route that blocked the shell got a `loading.tsx` or an
inline fix; `next build --debug-prerender` names them. Rules that came out of it:

- Generic shells (`[eventId]`, `[place]`) can't read the pathname:
  `usePathname`/`useParams` suspend there. Chrome that needs it reads it in a
  tiny leaf (`ActiveLink` wraps each link in its own `<Suspense>` with a
  non-active fallback; under 500 B, so it stays inline) or only after a click
  (`LanguageMenu`).
- A segment's `loading.tsx` wraps its children, not its own `layout.tsx`: a
  layout that awaits (profile) returns its own `<Suspense>`.
- Pass the locale to `getTranslations({ locale, namespace })` in pages and
  layouts. next-intl caches its config by the locale argument; a call
  without one can resolve it through `headers()` and make the root
  `NextIntlClientProvider` dynamic, which blocks the shell
  (`preferits/passats`).
- Root providers now hydrate before the page's boundaries are revealed. A
  boundary that `$RC` has queued (`<!--$~-->`) still counts as not hydrated,
  and React can't see which components inside it read a context, so any
  context value change (AuthProvider's `/api/auth/me` result, AdProvider's
  consent) made React throw away its server HTML and client-render it. With a
  warm JS cache, `/preferits` showed its empty state twice, every load, until
  `$RV` ran. `startTransition` didn't change it. Fix: the provider's context
  value stays the same object and the changing part lives in a
  `createExternalStore` (`lib/context/external-store.ts`) read with
  `useSyncExternalStore`. Client-rendered boundaries per load with a warm
  cache went from 3–4 (develop) to 0 on `/`, 3 to 2 on `/barcelona` (ad slot
  bailouts), 1 to 0 on `/preferits`. To count them, wrap
  `Node.prototype.removeChild` and count `<!--/$-->` removals whose stack is in
  `/_next/static/` (the inline `$RV` also removes markers).
- The form on `/publica` now paints before React hydrates, so the inputs are
  disabled until then (`<fieldset disabled={!isHydrated}>`); typing into them
  earlier was lost, and the publish E2E specs clicked "Next" too early.

Measured against develop (median of 9, same throttling): the navbar paints
with the first paint on `/`, `/barcelona` and an event (develop: up to 390 ms
later), the home hero `<img>` is in the first flush, `/publica` FCP/LCP went
from 2724 to 536 ms, CLS is unchanged. Guarded by `test/navbar-prerender.test.tsx`.

## React holds streamed content until 300 ms after the first paint

React 19.2's streaming runtime throttles reveals. After the shell it writes
`requestAnimationFrame(function(){$RT=performance.now()})`; when a boundary's
HTML arrives, `$RC` reveals it on the next frame only while `$RT` is not a
number, and otherwise with `setTimeout(…, $RT + 300 - now)`. It's meant to
batch reveals. With no root `<Suspense>`, our shell (navbar plus skeleton)
paints first, so a page whose data was ready 50 ms later showed it 300 ms
later: `/preferits` LCP went from 624 to 916 ms against the old root
boundary, which painted everything in one frame.

Fix: `REVEAL_THROTTLE_OFF_SCRIPT` (`utils/constants.ts`), an inline script at
the top of the root `<head>`, defines `window.$RT` as an accessor that returns
`undefined` while the tab is visible, so `$RC` takes the
`requestAnimationFrame` path; boundaries that arrive in the same frame are
still batched. In a hidden tab it returns React's value: hidden tabs run no
animation frames, so a tab hidden after the shell painted would otherwise
keep its skeleton (and skip hydration) until shown again; React's
`setTimeout` path still runs there. Nothing on the client reads `$RT`
(checked in the react-dom client bundles). If React renames it the script
does nothing, so `test/react-reveal-throttle.test.ts` runs the real `$RC`
from both the stable and experimental server runtimes and checks which path
it takes, visible and hidden. Measured on production builds
(median of 7, 4× CPU, 150 ms RTT, 1.6 Mbps, no Google scripts): LCP 932 → 684
ms on `/preferits`, 992 → 820 on `/catalunya`, 980 → 752 on `/barcelona`,
1000 → 756 on an event, `/` unchanged (its LCP is the hero image); FCP, TBT
and CLS unchanged.

## A render flag must be the same on the server and in the browser

The deploy E2E failed `hydration-errors.spec.ts` (React #418 on `/`,
`/catalunya`, `/barcelona`) for releases #630 and #637, so both shipped with
`skip_e2e`. The job set `E2E_TEST_MODE` and `NEXT_PUBLIC_E2E_TEST_MODE` only
when starting the server, not at build. `isE2ETestMode` read both, so the
server saw `true` at runtime while the browser had `false` inlined, and
`LazySocialFollowPopup` rendered `null` on the server but a lazy popup in the
browser. `NEXT_PUBLIC_*` values are frozen at `next build`, and other
variables never reach the browser
([Next docs](https://nextjs.org/docs/app/guides/environment-variables)).

- Anything that decides what renders uses `isE2ETestBuild`
  (`NEXT_PUBLIC_E2E_TEST_MODE` only). `isE2ETestMode` is for server-only
  behavior (API gate, test fixtures).
- A job that builds for E2E sets the test-mode vars on the build step as well
  as the start step. A `NEXT_PUBLIC_*` variable that is unset at build is not
  inlined: the server bundle still reads it at runtime, while the browser gets
  `undefined`.

## Slug length is not a quality signal

`isMalformedEventSlug` flagged every slug over 120 chars as feed garbage, back
when real slugs were 80-100 chars. Backend v2 slugs end with the date and a
36-char UUID, so 14% of live events (408 of 3,000) quietly got `noindex` and
fell out of the events sitemap; Search Console showed them as "Excluded by
noindex", next to the expired events that are excluded on purpose (#668).
Flag only content that can't be a real title (the feed-leak tokens), and when
"Excluded by noindex" grows, sample its URLs against the backend before
assuming they are all intended.

## The Redis page-cache purge never ran, and `URL` keeps credentials encoded

Two silent failures around Redis, both found by reading the server log and
running against a real Redis rather than a mock:

- `purgeStaleBuildCaches` passed `SCAN` the number `0`; node-redis 6 only
  accepts a string and threw (`"arguments[1]" must be of type "string |
  Buffer"`), so every deploy's keys stayed. Staging sat at 172 MB of 200 MB
  with 499 keys; the fix (#669) left 4. The test's fake client now rejects a
  numeric cursor like the real one.
- `new URL("redis://:p%40ss@host").password` is `"p%40ss"`: the WHATWG URL
  keeps userinfo percent-encoded. node-redis decodes it, our raw health check
  didn't (#670).

To see production Redis without shell access:
`curl -s -H "x-health-secret: $HEALTH_SECRET" https://www.esdeveniments.cat/api/health`
→ `cache.redis` (the route ignores `?secret=`).


## GA's landing `page_view` must wait for the consent update

#591 queued `config` right after the denied Consent Mode default, so gtag.js
sent the landing `page_view` before our `consent update` arrived, even for
visitors who had consented on an earlier visit (`gcs=G100`). GA reports leave
denied hits out, and most visits are a single page: GA4 sessions fell from
~440 to 31-80 a day after the release on 2026-11-04, while Search Console
clicks fell about half. GoogleScripts also pushed a "denied" update for the
CMP's not-yet-known state. Fix (#680, then simplified to Basic Consent Mode in
#875): keep `wait_for_update` in the default, push no update until the CMP has
decided, and load `gtag.js` only after `adsAllowed` is true so `dataLayer`
already carries the granted update when `gtag.js` boots (this also removes
~72 ms of synchronous `gtag.js` work from Funding Choices' consent click
handler). To check, watch `/g/collect` requests: the `page_view` of a consented
visitor must carry `gcs=G111` (single `page_view`, no resend needed).

## Card "Avui"/"Demà" can be up to 30 minutes stale after midnight

`prepareCardContentData` picks "Avui"/"Demà" (and "Fins al …" for running
multi-day events) from the time of render. Listing pages render per request
(`PlacePageShell` awaits `connection()`), but Cloudflare caches their HTML for
`s-maxage=1800`, so just after midnight a card can still say "Demà" for an
event that is now today. Known limit, 30 minutes at most. Don't move these
labels into a `"use cache"` scope without a `cacheLife` short enough for them.

## Tailwind classes that don't exist in 3.3.6 generate no CSS, silently

`text-primary/85` produced nothing (Tailwind 3 only knows the opacity scale:
5, 10, 20, 25, …, 80, 90, 95), so the card title hover colour it was meant to
give never shipped. `min-h-12` produced nothing either: in 3.3.6 `min-h-*`
only has `0/full/screen/min/max/fit` plus our `button` sizes (spacing values
came in 3.4), so a skeleton lost 12px. Nothing warns in the class attribute;
`@apply` of the same class fails the build. Check the compiled CSS for any
class you haven't seen used in the repo:
`npx tailwindcss -i styles/globals.css -o /tmp/out.css && grep -c '\.min-h-12' /tmp/out.css`.

## AdSense rewrites the height of every ancestor of an ad

Once an ad loads, AdSense sets `height: auto !important` on every ancestor of the
`<ins>` up to (not including) `body`, and `min-height: 0px !important` on any of
them with a min-height (`show_ads_impl`: it skips only `html`/`body`, an ancestor
whose computed `min-height` is `100%`, or one with `overflow-y: auto|scroll`; it
stops at a `position: absolute|fixed` or floated ancestor). Inline `!important`
beats every stylesheet, so a `min-h-screen` on `<main>` or a page wrapper is gone
for the rest of the visit. Ours kept the footer below the fold while the next
page loaded; without it the footer showed under the short loading skeleton and
jumped away when the page streamed in (0.24 CLS per client-side navigation, the
footer shifts in GA `web_vitals`, #697). Headless Chrome gets no ad fill, so lab
runs never showed it. Put any size floor on something that is never an ancestor
of an ad: `BaseLayout` uses a zero-width `min-h-screen` strut next to `<main>`.
To test it, reproduce the rewrite by script, or use real ads (method in
`docs/performance/baselines.md`, 2026-11-07).

## Clock reads in metadata and fallbacks block the prerender, and only dev tells you

With `cacheComponents`, reading `new Date()` or `Date.now()` during a prerender,
outside `"use cache"` and before `connection()`, stops the static shell at that
point. Next shows a "Blocking Route: encountered the unstable value `new Date()`"
error, but only in the `next dev` overlay. `next build` never renders event,
listing or sitemap pages for slugs it doesn't know, and CI doesn't check the dev
overlay, so these errors sat unnoticed from #605/#705 (Nov 2025) on:

- the event page's `generateMetadata` (`isLessThanFiveDays` in `getFormattedDate`,
  and `isExpiredEvent` for the 60-day `noindex`). In production, browser requests
  to an ended event got `x-nextjs-postponed: 1`, with title, canonical and robots
  streamed into the `<body>` instead of the `<head>`. Googlebot still got them in
  `<head>`, because Next blocks the response on metadata for known bots;
- `/[place]` listings: `Date.now()` used for timing in `fetchEventsCached`, plus
  `twoWeeksDefault()` in the fallback chain. The fallback runs only for places with
  no events, so the error appears on a cold cache for an empty town, not on
  `/barcelona`;
- `/sitemap/[town]`: the `getAllYears()` year list.

Fixes: read the clock inside a `"use cache"` helper with `cacheLife`
(`buildEventPageMetadata`, `twoWeeksDefaultCached`, `getSitemapYears`), use
`performance.now()` to measure durations, and delete clock reads nobody uses.
Route handlers (`app/api/*`, sitemap XML routes) can read the clock freely.

To check a route, open it in `next dev` and read the overlay's issue count.
Next shows one error per route at a time, so reload after each fix. Also try a
town with no events, a past event and a date or category listing. The dev
"Insights" (instant-navigation hints such as `connection()` or `params` outside
`<Suspense>`) are speed hints, not errors. Before testing, run `yarn prebuild`:
without `public/sw.js`, dev renders `/sw.js` as a locale page and crashes.

## A listed sitemap must answer 200, even when it's empty

`/sitemap.xml` listed `server-google-news-sitemap.xml`, which answered 404 when
there was no article from the last 48 hours. News comes out in bursts (none from
February to November 2026), so it 404'd most days. Search Console logged it as an
error on the index and stopped reading it after December 2025. Google's news
sitemap docs say an empty news sitemap is fine (a harmless "Empty Sitemap"
warning), so it now answers 200 with an empty `<urlset>`. The deploy's "Warm
sitemaps and festivity hubs" step requests every listed sitemap and warns on any
other status.

Don't make up `<lastmod>`. Google uses it only when it's accurate; the news
sitemap set the hub pages to "now" on every request. With no real edit date,
leave it out. Build the news sitemaps from the API's news list, not a fixed list
of cities: a fixed list left Girona, El Masnou and other cities' articles out.

Search Console's API shows warnings per child sitemap:
`GET webmasters/v3/sites/{site}/sitemaps?sitemapIndex=<index URL>`. It gives
counts only; the reasons are in the Search Console UI.

## Every deploy broke the Server Actions of pages already open

A promote checkout on a phone failed with "Alguna cosa ha fallat" and nothing
in the Coolify, backend or Sentry logs (Sentry was also over its error quota).
The tab was opened before a staging deploy. Next salts each Server Action ID
with `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`, and without one every `next build`
generates a new key, so the old page's action ID no longer existed: the server
answered "Failed to find Server Action" (a `console.warn`), the client threw
`UnrecognizedActionError`, and our `catch` showed the generic error. Nothing
reached the backend.

The image now builds with a fixed key per Environment (GitHub secret → Docker
secret mount; the deploy fails when it is missing). Two Turbopack builds with the
same key gave the same IDs, even after editing an action's body and adding an
export to its file; without the key, no ID matched. An ID still changes when an
action is renamed or moved, or the key is rotated, so the promote page reloads
on `unstable_isUnrecognizedActionError` (safe: the action never ran). The key
must be set at build time: Coolify only runs the image, and a runtime value
there doesn't change the IDs. `deploymentId` doesn't help here; it only reloads
on navigations (and see `docs/incidents/2026-11-08-cloudflare-cached-chunk-404.md`).

## Reversible motion uses transitions; reduced motion misses delays and pseudo-elements
A surface that animates both in and out (toast, popup, map dialog) uses CSS
transitions on a `data-closed` state (`usePresenceTransition`, or by hand on
a native `<dialog>`), not an enter keyframe and an exit keyframe: closing
during the entrance made the keyframe version jump back to fully open before
leaving (opacity 0.33 → 1 in a Nov 2026 test). Unmount when the transition
ends (`afterTransitions`), never after a fixed timer: a 150ms timer on a 100ms
exit left an invisible overlay catching taps. Don't reach for Headless UI
`Transition` in a component that loads on every page (the favourites nudge):
it put a 21 KB gzip chunk on home and listings. The global `prefers-reduced-motion`
rule in `styles/globals.css` zeroes durations on `*` only, so put staggered
`animation-delay`s and `::details-content` transitions inside
`prefers-reduced-motion: no-preference`. In jsdom, React listens for
`webkitAnimationEnd` (no `AnimationEvent`), so a test fires that name.

## No card → event page morph with `<ViewTransition>`
React 19.3's `<ViewTransition>` (no Next flag since 16.3) pairs a shared
element only when the destination renders in the navigation's commit, i.e.
when it's fully prefetched. With `partialPrefetching` and no `prefetch={true}`,
the event page suspends into its skeleton first, so a card → hero morph never
plays. The unused `viewTransitionName` and `::view-transition` CSS were removed
(Nov 2026). Revisit only if the event page can render in that commit.

## `tots` is a URL segment, never an API value

The backend treats `category=tots` as a real category and answers it with 0
events and `last: true`. The server pages drop it before calling the backend,
but `useEvents` passed the `category` prop through, so "Carregar més" on every
`/<place>/<date>` listing without a category fetched nothing and hid the button
(likely since backend contract v2 reached production on 2026-11-04).
`buildEventsQuery` (`utils/api-helpers.ts`), which builds every events query,
now drops `tots` from `category` and `byDate`. Analytics callers use
`omitDefaultFilterValue` (`utils/constants.ts`) for the same reason, since
`/[place]/[byDate]` and `parseFiltersFromUrl` keep `"tots"` in `category` when
no category is selected.

## GA4 BigQuery Export drops `items` on custom event names

Passing an ecommerce `items` array on a custom GA4 event name (`card_stop_batch`
in `#827`) reaches `gtag.js`, and the event itself lands in GA4 and BigQuery,
while Google's collector strips the `items` repeated record (`items: []` on
every row in `events_20261117`). Only Google's predefined ecommerce event
names (`view_item_list`, `select_item`, `view_item`, `begin_checkout`,
`purchase`, ...) populate `items` in BigQuery, and standard GA4 properties cut
`event_params` string values at 100 characters (less than three UUIDs). Keep
`view_item_list` for list impressions, and send custom per-card signals as
capped flat events (`card_stop`, `utils/card-impressions.ts`) with scalar
parameters (`event_id`, `event_category_slug`, `event_place_slug`, `position`,
`dwell_ms`).

## A path Proxy skips becomes the `[locale]` segment

`/sitemap_index.xml`, `/sitemap-index.xml`, `/staticfoo` and 16 more single-segment
URLs I tried (Nov 2026) answered 500 instead of 404. Proxy's matcher skipped any
path that started with `sitemap`, `server-`, `static`, `mcp` and so on, nothing
routed them, and Next matched `app/[locale]` with that text as the locale. The
layout answers an unsupported locale with `notFound()`, yet the home page still
ran and threw a TypeError first (`PLACE_RELATION_PREPOSITIONS[locale]` in
`formatPlacePrepositionParts`). Sentry logged `JAVASCRIPT-NEXTJS-4Q` and `4R`, and
a crawler probing `/sitemap_index.xml` got a 5xx.

Fixing only the page leaves a cost. Next caches the 404 of a new `[locale]` value
(`x-nextjs-cache: HIT`, `s-maxage=31536000`), one entry per URL, so a scanner
walking `/sitemap-1.xml`, `/sitemap-2.xml` and so on would fill the page cache.
The matcher's entries are now anchored (`$` or a trailing `/`), and Proxy answers
those paths like any unknown place. `requireLocale` (`lib/i18n/require-locale.ts`)
stays as the net for a path that slips through: the layout and the home page
start with it. `dynamicParams = false` is not
available with `cacheComponents`, and its docs say to call `notFound()` in the
page. `test/proxy-matcher.test.ts` lists the real routes that must skip Proxy and
the look-alikes that must not.

`static/` and `_next/` hold real asset folders. They stay prefixes. An unknown
path under them (`/static/css`, `/static/barcelona/avui`) still reaches a page with
the folder name as the locale. The layout answers 404 and that response is not
cached. A page used to throw the same TypeError on the way, so the preposition
helpers in `utils/string-helpers.ts` now read a value that is not a locale as
Catalan, the default locale, like the rest of the code does.
`/sitemap_index.xml`, the name WordPress and Yoast use, 301s to `/sitemap.xml` in
`next.config.js`.

## A "use cache" function's error reaches its caller without a message

In production, what a `"use cache"` function throws mostly arrives in its
caller as "An error occurred in the Server Components render": no message, no
stack, only a digest. The festa major, festivity and cached events readers
reported the failure from the caller, so on 17 Nov, with the backend answering
503s and timeouts, 32 events landed under one Sentry title
(`JAVASCRIPT-NEXTJS-30`). Of the 7 cached events failures that day, 6 carried
the generic text and 1 carried the real one (`getCachedEventsPage: HTTP 503`).

`reportCachedReadFailure` (`lib/api/report-cached-read.ts`) wraps the body of
the cached function, reports the original error and rethrows it, so nothing is
cached and the caller still falls back. The caller does not report.

## Sentry never received a source map

Server stack traces in Sentry showed minified chunks
(`utils_string-helpers_ts_…js:2:2552`) with "Source code was not found". The
debug IDs of a live client chunk and of two server chunks matched no uploaded
bundle (`GET /api/0/projects/<org>/<project>/artifact-lookup/?debug_id=<id>`
returned `[]`), and the latest release had 0 files. `next.config.js` set
`sourcemaps.assets` to a glob of source files and ignored `.next/**`. The SDK
hands `assets` to the CLI as directories to upload, so the glob was read as a
directory name and nothing was uploaded. Every CI build printed it (`Sentry
source map upload warning: Directory '**/*.{js,jsx,ts,tsx}' does not exist.`),
but the Docker build never sets `CI`, and everything that prints an upload
problem keyed on it: `silent`, and the `errorHandler` (once a handler is set,
the plugin logs nothing itself).

`assets` is now `[".next/server"]` and `ignore` is gone. Only the server has
maps, because `productionBrowserSourceMaps` is off. The SDK's default list also
names `.next/static/chunks`, where the CLI fails on JS without maps right after
it uploaded the server directory, so every build warned and never printed
"Successfully uploaded source maps". `silent` and the `errorHandler` warning
follow `SENTRY_AUTH_TOKEN`, so the deploy build prints the upload and any
failure. Against a local server that speaks the artifact bundle protocol, the
build sends one bundle with 864 JS and map pairs, each with a debug ID. After a
deploy, take a `//# debugId=` from a `.next/server` chunk and check that
`artifact-lookup` returns a bundle, then check that the next server error shows
frames from `lib/` and `utils/`.

Client maps are still off, so add `.next/static/chunks` to `assets` when they
come back. `productionBrowserSourceMaps: false` stops the SDK from enabling
them, and turning it on adds map generation to every build, so it needs its own
measurement.

## Cloudflare Cache Rule #1 must respect origin `Cache-Control`, not ignore it

Until 2026-11-22, Cloudflare Rule #1 (`Cache HTML pages - regular traffic (non-bots)`)
used `Edge TTL: Ignore cache-control header and use this TTL: 1800` and excluded
only `preferits`, `callback`, and `publica`. Live `curl` checks proved four
hidden bugs caused by that one setting:

1. `/e/.../edita` and `/e/.../promote` returned `Cache-Control: private, no-store`,
   yet Cloudflare cached them (`cf-cache-status: HIT`, 30 min).
2. `/sw.js` returned `no-cache, max-age=0, must-revalidate`, yet Cloudflare
   served it as `HIT` for 30 min after deploys.
3. `/_next/static/*` immutable chunks (`max-age=31536000`) were cut down to
   30 min at the edge.
4. Sitemaps were forced-cached 30 min for normal UAs (ignoring `s-maxage=300`
   and `private, no-store`), while `Googlebot` and `bingbot` got `DYNAMIC`
   (zero edge cache) because Rule #1 excluded them and Cloudflare does not
   cache `.xml` by default.

Fix (2026-11-22, Free plan 8/10 rules): Rule #1 now uses `Edge TTL: Use
cache-control header if present, bypass cache if not`, `Browser TTL: Respect
origin TTL`, and case-insensitive (`lower(...)`) exclusions for `preferits`,
`callback`, `publica`, `edita`, `promote`, and `/sw.js`. Rule #2 (`Cache XML
sitemaps (respect origin)`) sits at position #2 — right below Rule #1 and
strictly above all Bypass rules (`RSC`, `AI bots`, `/_next/image`, `Markdown`)
— allowlisting only the 10 real sitemap paths (never broad `ends_with(".xml")`,
which would also match `/api/*.xml`, `/rss.xml`, and fake `.xml` routes), with
`Do not serve stale content while updating` enabled. After changing cache TTL
rules, run Purge Everything once so old forced-TTL entries do not linger.
`deploy-coolify.yml` checks `/edita` (must not `HIT`) and `/sitemap.xml` as
`bingbot` (`HIT`) on every production deploy.

## Server readers must never self-fetch `/api/*` through the public hostname

When `fetchEventBySlug` (`lib/api/events.ts`), `lib/api/news.ts`, and
`lib/api/profiles.ts` read through `getInternalApiUrl('/api/...')`, every
request inside `"use cache"` (which skips `headers()` and fell back to
`NEXT_PUBLIC_SITE_URL`) left the Hetzner container, went out through
Cloudflare, and came back to itself. Cloudflare Bot Fight / WAF periodically
answered those datacenter-IP self-fetches with HTTP 403 (`JAVASCRIPT-NEXTJS-63`
on `getCachedEventBySlug`, Nov 2026), and during `deploy-coolify.yml` E2E runs
without `INTERNAL_SITE_URL` they hit the old production container instead of
the build under test (#630).

All server readers in `lib/api/*.ts` now call their `lib/api/*-external.ts`
wrapper directly (passing `skipConnection: true` inside `"use cache"` and
sharing bounded `globalKey` caches via `createKeyedCache` where needed).
`getInternalApiUrl` and `getVercelProtectionBypassHeaders` were deleted, and
ESLint flags raw `fetch()` in `lib/api/*.ts` so this loopback pattern cannot
return. `app/api/*` routes are strictly for browser code (SWR hooks).

## Never upload binary files via Next.js Server Actions (Cloudflare WAF false positives)

On 2026-11-19, Cloudflare's Free Managed Ruleset rule
`3114709a3c3b4e3685052c7b251e86aa` (`React - Leaking Server Functions - CVE:CVE-2025-55183`)
blocked 59 legitimate `POST /publica` attempts from one organizer with HTTP 403
in 79–227 ms, even though `next@16.4.6` + `react@19.3.1` is patched. Next.js
received Cloudflare's 403 HTML instead of an RSC stream and threw
`"An unexpected response was received from the server."` (`JAVASCRIPT-NEXTJS-54`,
50 `publish_error` `generic` events in GA4, zero origin logs). Binary JPEG
bytes and user text inside a `Next-Action` multipart `FormData` body can
accidentally match emergency RSC/Flight WAF regexes. Mitigated with Cloudflare
Security Custom Rule #4 (`Skip → All managed rules`, ordered below bot/country/
threat rules #1–#3, scoped to `POST` with `Next-Action` on `/publica` or
`/e/<slug>/edita` — excluding `/perfil/edita`). For new upload flows, always use
regular `/api/*` Route Handlers
(like `/api/users/me/avatar` and `/api/publica/poster-autofill`), never
`"use server"` actions carrying `File` uploads. See
[docs/incidents/2026-11-19-cloudflare-waf-server-action-403.md](docs/incidents/2026-11-19-cloudflare-waf-server-action-403.md).

## Never gate prod-only side effects on `env === "prod"` on Coolify

`env` in `utils/misc-helpers.ts` only returns `"staging"` when
`NEXT_PUBLIC_VERCEL_ENV` is `"preview"` or `"development"`. Coolify containers
run with `NODE_ENV=production` and no `NEXT_PUBLIC_VERCEL_ENV`, so `env`
evaluates to `"prod"` on staging and PR previews. Because `esdeveniments-staging`
also had `NEW_EVENT_EMAIL_URL` set, every staging publish fired the production
Pipedream notification email webhook. Use `isProductionDeploymentRequest()`
(`lib/production-request.ts`, which checks both `isProductionSiteUrl(getSiteUrl())`
and `isProductionHost((await headers()).get("host"))`, failing closed outside a
request context) for any production-only server side effect (emails, IndexNow,
etc.).

## Backend `GET /api/events` enforces `size <= 100`

The backend rejects `GET /api/events` requests with `size > 100` (`400
Validation failed - size: must be less than or equal to 100`). Both
`SITEMAP_EVENTS_PER_CHUNK` (`utils/constants.ts`) and `app/rss.xml/route.ts`
must stay at or below `BACKEND_EVENTS_MAX_PAGE_SIZE` (`100`). When raising or
lowering `SITEMAP_EVENTS_PER_CHUNK`, `EVENT_CHUNKS_MAX` in
`lib/seo/sitemap-chunks.ts` derives from `Math.ceil(10_000 / SITEMAP_EVENTS_PER_CHUNK)`
so the 10,000-event sitemap cap stays constant.

## Proxy's `applyPageHeaders` overwrites a route handler's `Cache-Control`

Route handlers under `app/[locale]` go through `proxy.ts`, and `applyPageHeaders` (`utils/proxy-page-headers.ts`) sets `Cache-Control` on every proxied response. The news RSS routes sent their own `503` with `private, no-store`, and it went out as `public, s-maxage=1800`, so Cloudflare would have cached the outage. `ROUTE_OWNED_CACHE_RE` now skips `Cache-Control` and `Cache-Tag` for the two `rss.xml` routes. Unit tests that call a route directly never see this; only a probe against a built server does. A new route handler under `app/[locale]` that sets its own cache header needs the same check.

## A safe-empty reader is wrong for an agent tool

`fetchNews` returns an empty page when the backend fails, so the `/mcp` `listNews` tool told agents there was no news during an outage. Read through `readNewsList` and answer a tool error when it returns `unavailable`, so an empty list only means a successful read with no matches. `listCategories` and `listPlaces` do the same: when their cached `storeEmpty: false` reader comes back empty during an outage, they answer a tool error too.

## A cache key is data

The MCP dated-search cache used the serialized query as its key, so the search text stayed readable in server memory while the privacy policy said searches are not stored. `createKeyedCache` never sweeps expired keys. Key it with an HMAC digest over a per-process random secret.

## `buildOptimizedImageUrl`'s second argument is a cache-busting key

`lib/mcp/events.ts` passed `event.id`, so a replaced poster kept its old URL and the image proxy kept serving the old image from its cache. Pass `event.hash || event.updatedAt`, as `enhanceEventImage` does.

## A route handler's `request.url` keeps the client's query after a Proxy rewrite

`NextResponse.rewrite` in `proxy.ts` changes the path the route handler runs,
but `new URL(request.url).searchParams` in that handler still reads the query
of the URL the client asked for. Setting `searchParams` on the rewrite target
does nothing: `/developers.md` was rewritten to `/content.md?path=/developers`,
the handler saw no `path` and answered 404. The unit test passed because it
only checked the rewrite header.

Pass the value in a request header instead
(`NextResponse.rewrite(url, { request: { headers } })`, like
`x-markdown-negotiation`): `x-markdown-path` in `utils/proxy-agent.ts`. Only a
`curl` of the real URL on `yarn start` shows this, not `next build`, lint or
the type check.

## Removing a static-shell hero image exposes streamed Suspense latency on LCP

When `/` dropped its full-bleed castellers hero photo (`#937`), the static PPR shell no longer contained the largest above-the-fold image. The first `Popular ara` event card inside `<Suspense>` became the LCP element, so Lighthouse CI Mobile LCP regressed from `3,336 ms` (Perf `91`) to `4,545 ms` (Perf `80`) because `getCategorizedEvents(8)` made an uncached backend request on every render (~2 s from the GitHub runner to Hetzner). Wrapping the read in `"use cache"` (`getCategorizedEventsCached` in `lib/api/events.ts`, tagged `events` + `events:categorized`, rejecting empty payloads so outages are never cached, and returning `{}` without retrying once the timeout budget is spent) brought warm TTFB down to ~9 ms and Mobile `/` CI median to Perf `96-100`, LCP `1,209 ms`. Check the actual `lighthouseci-report` LHR artifact (including `lcp-breakdown-insight`), not just whether the regression tripwire passed.

## `text-primary` on `bg-primary/10` fails WCAG AA contrast (4.48:1)

Brand red `text-primary` (`#D6002F`) passes WCAG AA on pure white (`5.2:1`), but on `bg-primary/10` (`#FBE5EA`) its contrast drops to `4.48:1`, just under the `4.50:1` floor for small text. Mobile Lighthouse flagged active bottom-nav labels in `NavbarClient.tsx` (`100 -> 96`). Use `text-primary-dark` (`#A80025`) for text on primary-tinted surfaces. In the same audit, a button displaying `Catalunya` with `aria-label="Canvia la ubicació (Catalunya)"` failed WCAG 2.5.3 (label-in-name) because parentheses broke the accessible-name match; put `{place}` directly in the label without wrapping it in punctuation (`"{place}: canvia ubicació"`).
