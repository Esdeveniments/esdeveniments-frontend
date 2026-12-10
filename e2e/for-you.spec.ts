import { test, expect, type Page } from "@playwright/test";

// Needs a build with NEXT_PUBLIC_FOR_YOU_PREVIEW=1 (the local preview).
// The candidate pool is pinned here so both histories have unseen matches
// whatever the backend returns; the source page and its related row are real.

const ACTION = "for-you-action";
const ROW = "for-you-row";
const TRIAL_CATEGORIES = ["musica", "familia-i-infants", "fires-i-mercats"];
const ORIGIN = { latitude: 41.93, longitude: 2.254 };
const day = (offset: number) =>
  new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

type PoolEvent = { id: string; slug: string };

/**
 * A real event of the site, restyled as a candidate. It keeps its id and slug,
 * so opening the card lands on a real event page.
 */
function candidate(
  real: PoolEvent,
  tag: string,
  categories: string[],
  town: string,
) {
  return {
    id: real.id,
    slug: real.slug,
    title: `For you ${tag}`,
    imageUrl: null,
    startDate: day(2),
    startTime: null,
    endDate: null,
    endTime: null,
    location: "Sala",
    isPromoted: false,
    hash: real.id,
    city:
      town === "source-town"
        ? { slug: town, name: "Source town", ...ORIGIN }
        : { slug: town, name: "Nearby town", latitude: 41.98, longitude: 2.254 },
    region: { slug: "osona", name: "Osona" },
    categories: categories.map((slug) => ({ slug, name: slug })),
  };
}

/** Pins four music and two family events in the source's town, and one family event 5.6 km away. */
async function pinCandidates(page: Page, town: string, pool: PoolEvent[]) {
  const requests: string[] = [];
  const [m1, m2, m3, m4, f1, f2, near] = pool;
  await page.route("**/api/events/for-you/candidates*", async (route) => {
    const url = new URL(route.request().url());
    const scope = url.searchParams.get("scope") === "nearby" ? "nearby" : "town";
    requests.push(scope);
    const events =
      scope === "nearby"
        ? [candidate(near, "near-family", ["familia-i-infants"], "nearby-town")]
        : [
            candidate(m1, "town-music-1", ["musica"], town),
            candidate(m2, "town-music-2", ["musica"], town),
            candidate(m3, "town-music-3", ["musica"], town),
            candidate(m4, "town-music-4", ["musica"], town),
            candidate(f1, "town-family-1", ["familia-i-infants"], town),
            candidate(f2, "town-family-2", ["familia-i-infants"], town),
          ];
    await route.fulfill({
      json: {
        place: town,
        scope,
        from: day(0),
        to: day(20),
        origin: ORIGIN,
        events,
      },
    });
  });
  return requests;
}

type ListedEvent = {
  id?: string;
  slug?: string;
  isPromoted?: boolean;
  city?: { slug?: string };
  region?: { slug?: string };
  categories?: Array<{ slug?: string }>;
};

async function listPage(page: Page, index: number): Promise<ListedEvent[]> {
  const response = await page.request.get(`/api/events?size=50&page=${index}`);
  const data = (await response.json()) as { content?: ListedEvent[] };
  return data.content ?? [];
}

/**
 * An event page with a town, a related row, and no trial category in its first
 * four cards, plus seven real events to stand in as candidates. The stand-ins
 * come from other regions, so none is the source, in the related row or
 * promoted on this page. They keep their id and slug, so a pick opens a real
 * event page.
 */
async function findSourcePage(
  page: Page,
): Promise<{ slug: string; town: string; pool: PoolEvent[] } | undefined> {
  const first = await listPage(page, 0);
  for (const event of first) {
    const primary = event.categories?.[0]?.slug;
    const town = event.city?.slug;
    if (!event.slug || !town || !primary || TRIAL_CATEGORIES.includes(primary)) {
      continue;
    }
    await page.goto(`/e/${event.slug}`, { waitUntil: "domcontentloaded" });
    const action = onScreen(page, ACTION);
    if ((await action.count()) === 0) continue;
    const links = page.locator(
      '[data-analytics-context="related_events"] a[data-analytics-event-name="related_event_click"]',
    );
    const row = await links.evaluateAll((nodes) =>
      nodes
        .slice(0, 4)
        .map((link) => link.getAttribute("data-analytics-event-category-slug")),
    );
    if (row.length === 0 || row.some((slug) => TRIAL_CATEGORIES.includes(slug ?? ""))) {
      continue;
    }
    const rowIds = await links.evaluateAll((nodes) =>
      nodes.map((link) => link.getAttribute("data-analytics-event-id") ?? ""),
    );
    const usable = (events: ListedEvent[]) =>
      events
        .filter(
          (listed) =>
            listed.id &&
            listed.slug &&
            !listed.isPromoted &&
            listed.id !== event.id &&
            !rowIds.includes(listed.id) &&
            listed.region?.slug &&
            listed.region.slug !== event.region?.slug,
        )
        .map((listed) => ({ id: listed.id as string, slug: listed.slug as string }));
    const pool = usable(first);
    for (let index = 1; pool.length < 7 && index < 4; index += 1) {
      pool.push(
        ...usable(await listPage(page, index)).filter(
          (listed) => !pool.some((known) => known.id === listed.id),
        ),
      );
    }
    if (pool.length < 7) continue;
    return { slug: event.slug, town, pool: pool.slice(0, 7) };
  }
  return undefined;
}

// Next keeps a visited page hidden in the DOM for a while, so every check
// looks only at what is on screen.
const onScreen = (page: Page, testId: string) =>
  page.locator(`[data-testid="${testId}"]:visible`);

// The personalized row keeps the standard row's length: the picks first, then
// the standard cards that are not among them.
const firstTitles = async (page: Page, count: number) =>
  (await onScreen(page, ROW).locator("h3").allTextContents()).slice(0, count);

const forYouKeys = (page: Page) =>
  page.evaluate(() =>
    Object.keys(localStorage).filter((key) => key.startsWith("for-you:")),
  );

async function seedHistory(page: Page, entries: Array<{ id: string; category: string }>) {
  await page.evaluate((history) => {
    localStorage.setItem("for-you:opt-in", "e2e-token-1234");
    localStorage.setItem(
      "for-you:history:v1:e2e-token-1234",
      JSON.stringify(
        history.map((entry) => ({ ...entry, town: "source-town", savedAt: Date.now() })),
      ),
    );
  }, entries);
}

async function openRow(page: Page, slug: string) {
  await page.goto(`/e/${slug}`, { waitUntil: "domcontentloaded" });
  await onScreen(page, ACTION).scrollIntoViewIfNeeded();
}

test.describe("Per a tu", () => {
  // The service worker answers /api/* from its own cache, which would bypass
  // the pinned, slow and failing candidate responses below.
  test.use({ serviceWorkers: "block" });

  test.skip(
    process.env.NEXT_PUBLIC_FOR_YOU_PREVIEW !== "1",
    "needs a build with NEXT_PUBLIC_FOR_YOU_PREVIEW=1",
  );

  test("a fresh browser keeps the standard row and writes nothing", async ({ page }) => {
    const source = await findSourcePage(page);
    if (!source) test.skip(true, "no source page with a clean related row");
    const requests = await pinCandidates(page, source!.town, source!.pool);

    await openRow(page, source!.slug);
    await expect(onScreen(page, ACTION)).toBeEnabled();
    await expect(onScreen(page, ACTION)).toHaveText(/Activa Per a tu/);
    await page.waitForTimeout(500);

    expect(requests).toEqual([]);
    expect(await forYouKeys(page)).toEqual([]);
    await expect(page.getByRole("heading", { name: /Esdeveniments relacionats/ })).toBeVisible();
    await expect(onScreen(page, ROW)).toHaveCount(0);
  });

  test("opt-in swaps the row, and each history gets its own picks", async ({ page }) => {
    const source = await findSourcePage(page);
    if (!source) test.skip(true, "no source page with a clean related row");
    const requests = await pinCandidates(page, source!.town, source!.pool);
    const slug = source!.slug;

    await openRow(page, slug);
    await onScreen(page, ACTION).click();
    await expect(onScreen(page, ACTION)).toHaveText(/Desactiva i esborra/);

    // The event on screen is the only history so far: not enough to rank.
    await expect(onScreen(page, ROW)).toHaveCount(0);
    expect((await forYouKeys(page)).sort()).toEqual([
      expect.stringContaining("for-you:history:v1:"),
      "for-you:opt-in",
    ]);

    await page.evaluate(() => localStorage.clear());
    await seedHistory(page, [{ id: "saved-music", category: "musica" }]);
    await openRow(page, slug);
    await expect(onScreen(page, ROW)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Per a tu" })).toBeVisible();
    await expect(page.getByText("Basat en esdeveniments que has desat: Concerts")).toBeVisible();
    // Equal scores break by event id, and these stand-ins keep their real ids.
    const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : 1);
    const titled = (from: number, count: number, tag: string) =>
      source!.pool
        .slice(from, from + count)
        .map((real, index) => ({ id: real.id, title: `For you ${tag}-${index + 1}` }))
        .sort(byId)
        .map((entry) => entry.title);
    await expect.poll(() => firstTitles(page, 4)).toEqual(titled(0, 4, "town-music"));
    // Four local matches: no nearby request.
    expect(requests.filter((scope) => scope === "nearby")).toEqual([]);

    await page.evaluate(() => localStorage.clear());
    await seedHistory(page, [{ id: "saved-family", category: "familia-i-infants" }]);
    await openRow(page, slug!);
    const familyTitles = titled(4, 2, "town-family");
    await expect
      .poll(() => firstTitles(page, 3))
      .toEqual([familyTitles[0], familyTitles[1], "For you near-family"]);
    expect(requests.filter((scope) => scope === "nearby")).toEqual(["nearby"]);
  });

  test("opening a pick records the view, and the row clears in both tabs", async ({ context }) => {
    const page = await context.newPage();
    const source = await findSourcePage(page);
    if (!source) test.skip(true, "no source page with a clean related row");
    await pinCandidates(page, source!.town, source!.pool);
    const slug = source!.slug;
    await seedHistory(page, [{ id: "saved-music", category: "musica" }]);
    await openRow(page, slug);
    await expect(onScreen(page, ROW)).toBeVisible();

    const first = onScreen(page, ROW).locator("h3 a").first();
    const href = await first.getAttribute("href");
    const id = await first.getAttribute("data-analytics-event-id");
    const [title] = await firstTitles(page, 1);
    await first.click();
    await expect(page).toHaveURL(new RegExp(`${href}$`));
    await expect
      .poll(() =>
        page.evaluate(() =>
          JSON.parse(
            localStorage.getItem("for-you:history:v1:e2e-token-1234") ?? "[]",
          ).map((entry: { id: string }) => entry.id),
        ),
      )
      .toContain(id);

    await page.goBack();
    await expect(onScreen(page, ROW)).toBeVisible();
    await expect.poll(() => firstTitles(page, 4)).not.toContain(title);

    const other = await context.newPage();
    await openRow(other, slug!);
    await expect(onScreen(other, ACTION)).toHaveText(/Desactiva i esborra/);

    await onScreen(page, ACTION).click();
    await expect(onScreen(page, ACTION)).toHaveText(/Activa Per a tu/);
    await expect(onScreen(other, ACTION)).toHaveText(/Activa Per a tu/);
    await expect(onScreen(page, ROW)).toHaveCount(0);
    expect(await forYouKeys(page)).toEqual([]);
  });

  test("a view in another tab leaves the row on screen alone", async ({ context, page }) => {
    const source = await findSourcePage(page);
    if (!source) test.skip(true, "no source page with a clean related row");
    await pinCandidates(page, source!.town, source!.pool);
    const slug = source!.slug;
    await seedHistory(page, [{ id: "saved-music", category: "musica" }]);
    await openRow(page, slug);
    await expect(onScreen(page, ROW)).toBeVisible();
    const titles = await firstTitles(page, 4);
    const first = onScreen(page, ROW).locator("h3 a").first();
    const href = await first.getAttribute("href");
    const id = await first.getAttribute("data-analytics-event-id");

    const other = await context.newPage();
    await other.goto(href!, { waitUntil: "domcontentloaded" });
    await expect
      .poll(() =>
        page.evaluate(() =>
          JSON.parse(
            localStorage.getItem("for-you:history:v1:e2e-token-1234") ?? "[]",
          ).map((entry: { id: string }) => entry.id),
        ),
      )
      .toContain(id);
    await page.waitForTimeout(500);
    expect(await firstTitles(page, 4)).toEqual(titles);

    await openRow(page, slug!);
    await expect(onScreen(page, ROW)).toBeVisible();
    await expect.poll(() => firstTitles(page, 4)).not.toContain(titles[0]);
  });

  test("a row in focus clears when another tab turns the feature off", async ({ context, page }) => {
    const source = await findSourcePage(page);
    if (!source) test.skip(true, "no source page with a clean related row");
    await pinCandidates(page, source!.town, source!.pool);
    const slug = source!.slug;
    // A saved-only history: no view to tell the held proposal that the
    // opt-in is gone.
    await seedHistory(page, [{ id: "saved-music", category: "musica" }]);
    await openRow(page, slug);
    await expect(onScreen(page, ROW)).toBeVisible();
    await onScreen(page, ROW).locator("h3 a").first().focus();

    const other = await context.newPage();
    await openRow(other, slug!);
    await onScreen(other, ACTION).click();

    await expect(onScreen(page, ACTION)).toHaveText(/Activa Per a tu/);
    await expect(onScreen(page, ROW)).toHaveCount(0);
    expect(await forYouKeys(page)).toEqual([]);
  });

  test("a slow, failed or invalid request leaves the standard row in place", async ({ page }) => {
    const source = await findSourcePage(page);
    if (!source) test.skip(true, "no source page with a clean related row");
    const slug = source!.slug;
    await seedHistory(page, [{ id: "saved-music", category: "musica" }]);

    await page.route("**/api/events/for-you/candidates*", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      await route.abort();
    });
    await openRow(page, slug);
    await expect(onScreen(page, ACTION)).toHaveText(/Desactiva i esborra/);
    await page.waitForTimeout(2000);
    await expect(onScreen(page, ROW)).toHaveCount(0);
    await expect(
      page.locator('[data-analytics-context="related_events"] a[data-analytics-event-name="related_event_click"]').first(),
    ).toBeVisible();

    await page.unrouteAll({ behavior: "ignoreErrors" });
    await page.route("**/api/events/for-you/candidates*", (route) =>
      route.fulfill({ status: 500, body: "boom" }),
    );
    await openRow(page, slug!);
    await page.waitForTimeout(1000);
    await expect(onScreen(page, ROW)).toHaveCount(0);

    await page.unrouteAll({ behavior: "ignoreErrors" });
    await page.route("**/api/events/for-you/candidates*", (route) =>
      route.fulfill({ json: {} }),
    );
    await openRow(page, slug!);
    await page.waitForTimeout(1000);
    await expect(onScreen(page, ROW)).toHaveCount(0);
    await expect(
      page.locator('[data-analytics-context="related_events"] a[data-analytics-event-name="related_event_click"]').first(),
    ).toBeVisible();
  });
});
