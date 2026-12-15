import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { loginViaUI } from "./helpers/login";

/**
 * Estadístiques report (local preview only). The route is a 404 in every
 * deployed build, so these specs skip when it is. Against a local build, export
 * `NEXT_PUBLIC_PROFILE_STATS_PREVIEW=1` for the build, the server and this run,
 * with E2E_STAGING_EMAIL/PASSWORD and the _2 pair set: with the flag exported,
 * a 404 fails instead of skipping, so a broken flag-on build cannot pass by
 * skipping every case. Drop the 404 skip when the report ships.
 */
const BASE = "/perfil/me/estadistiques";
const email = process.env.E2E_STAGING_EMAIL;
const password = process.env.E2E_STAGING_PASSWORD;
const email2 = process.env.E2E_STAGING_EMAIL_2;
const password2 = process.env.E2E_STAGING_PASSWORD_2;

test.use({ trace: "off" });

test.beforeEach(async ({ request }) => {
  const response = await request.get(BASE);
  test.skip(
    response.status() === 404 && process.env.NEXT_PUBLIC_PROFILE_STATS_PREVIEW !== "1",
    "preview flag off: the report is a 404",
  );
  expect(response.status()).toBe(200);
});

const visibleGate = (page: Page) =>
  page.locator('[data-testid="profile-stats-auth-gate"]:visible');

const visibleCount = (page: Page, text: string) =>
  page
    .getByText(text)
    .evaluateAll(
      (nodes) => nodes.filter((node) => node.getClientRects().length > 0).length,
    );

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

const a11yViolations = async (page: Page) => {
  await page.waitForFunction(() => !document.querySelector('template[id^="B:"]'));
  const { violations } = await new AxeBuilder({ page })
    .include("main")
    .withTags(WCAG_TAGS)
    .analyze();
  return violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(" ")}`));
};

const navbarLogin = (page: Page) => page.locator('[data-testid$="-login-link"]');
const navbarAvatar = (page: Page) => page.locator('[data-testid$="-avatar-link"]');

const loginRedirect = async (page: Page) => {
  const href = await page
    .getByTestId("profile-stats-auth-gate")
    .getByRole("link")
    .getAttribute("href");
  return new URL(href!, "http://localhost").searchParams.get("redirect");
};

test("anonymous visitors get the sign-in gate, never the report", async ({ page }) => {
  const response = await page.goto(BASE);
  expect(response?.headers()["cache-control"]).toBe("private, no-store");
  await expect(page.getByTestId("profile-stats-auth-gate")).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
});

test("the sign-in gate sends the visitor back to the same report URL", async ({ page }) => {
  await page.goto(`${BASE}?filtre=propers&pagina=2`);
  expect(await loginRedirect(page)).toBe(`${BASE}?filtre=propers&pagina=2`);

  await page.goto(`${BASE}/some-event-id?filtre=passats`);
  expect(await loginRedirect(page)).toBe(`${BASE}/some-event-id?filtre=passats`);
});

test("the sign-in gate has no accessibility violations", async ({ page }) => {
  await page.goto(BASE);
  await expect(page.getByTestId("profile-stats-auth-gate")).toBeVisible();
  await expect(navbarLogin(page).first()).toBeAttached();
  expect(await a11yViolations(page)).toEqual([]);
});

test.describe("signed in", () => {
  test.skip(!email || !password, "needs E2E_STAGING_EMAIL/PASSWORD");

  test("filter, detail, back link, browser Back and reload keep the filter", async ({ page }) => {
    test.setTimeout(120_000);
    await loginViaUI(page, email!, password!);
    await page.goto(BASE);
    await expect(page.getByRole("region", { name: "Tots els teus actes" })).toBeVisible();

    await page.getByRole("link", { name: /Propers/ }).click();
    await expect(page).toHaveURL(/filtre=propers/);
    await page.reload();
    await expect(page.getByRole("link", { name: /Propers/ })).toHaveAttribute("aria-current", "page");

    await page.getByRole("link", { name: /Cinema a la fresca/ }).click();
    await expect(page).toHaveURL(/estadistiques\/[0-9a-f-]+\?filtre=propers/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Cinema a la fresca");
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Cinema a la fresca");

    await page.getByRole("link", { name: /Torna al resum/ }).click();
    await expect(page).toHaveURL(/estadistiques\?filtre=propers$/);
    await page.getByRole("link", { name: /Cinema a la fresca/ }).click();
    await expect(page).toHaveURL(/estadistiques\/[0-9a-f-]+\?filtre=propers/);
    await page.goBack();
    await expect(page).toHaveURL(/estadistiques\?filtre=propers$/);
    await expect(page.getByRole("link", { name: /Propers/ })).toHaveAttribute("aria-current", "page");
  });

  test("pages keep the filter and the page across detail, back link and reload", async ({ page }) => {
    test.setTimeout(120_000);
    await loginViaUI(page, email!, password!);
    await page.goto(`${BASE}?escenari=many`);
    const pager = page.getByRole("navigation", { name: "Paginació dels actes" });
    await expect(pager.getByText("Pàgina 1 de 3")).toBeVisible();

    await pager.getByRole("link", { name: "Següent" }).click();
    await expect(page).toHaveURL(/pagina=2/);
    await expect(pager.getByText("Pàgina 2 de 3")).toBeVisible();
    await page.reload();
    await expect(pager.getByText("Pàgina 2 de 3")).toBeVisible();

    await page.getByTestId("profile-stats-skeleton").waitFor({ state: "detached" });
    await page.locator('a[href*="/estadistiques/"]').first().click();
    await expect(page).toHaveURL(/estadistiques\/[0-9a-f-]+\?.*pagina=2/);
    await page.getByRole("link", { name: /Torna al resum/ }).click();
    await expect(page).toHaveURL(/pagina=2/);
    await expect(pager.getByText("Pàgina 2 de 3")).toBeVisible();

    await page.getByRole("link", { name: /Passats/ }).click();
    await expect(page).toHaveURL(/filtre=passats/);
    await expect(page).not.toHaveURL(/pagina=/);
  });

  test("the overview links back to the owner's profile", async ({ page }) => {
    await loginViaUI(page, email!, password!);
    await page.goto(BASE);
    await page.getByRole("link", { name: /Torna al perfil/ }).click();
    await expect(page).toHaveURL(/\/perfil\/(?!me\b)[^/]+$/);
  });

  test("non-complete metric statuses render distinctly from complete numbers", async ({ page }) => {
    await loginViaUI(page, email!, password!);
    await page.goto(BASE);
    await expect(page.getByTestId("profile-stats-sidebar")).toBeVisible();

    const completeRow = page.getByRole("link", { name: /Nit de jazz/ });
    const partialRow = page.getByRole("link", { name: /Fira d'artesania de tardor/ });
    const pendingRow = page.getByRole("link", { name: /Concert de Nadal/ });
    const unavailableRow = page.getByRole("link", { name: /Exposició de fotografia local/ });

    const completeColor = await completeRow
      .locator('[data-metric-status="complete"]')
      .first()
      .evaluate((el) => getComputedStyle(el.querySelector(".tabular-nums")!).color);
    const partialLabelColor = await partialRow
      .getByText("Dades parcials")
      .first()
      .evaluate((el) => getComputedStyle(el).color);
    const pendingColor = await pendingRow
      .getByText("Dades pendents")
      .first()
      .evaluate((el) => getComputedStyle(el).color);
    const unavailableColor = await unavailableRow
      .getByText("Sense dades")
      .first()
      .evaluate((el) => getComputedStyle(el).color);

    expect(partialLabelColor).not.toBe(completeColor);
    expect(pendingColor).not.toBe(completeColor);
    expect(unavailableColor).not.toBe(completeColor);
  });

  test("the retry state asks /api/auth/me and stays usable", async ({ page }) => {
    await loginViaUI(page, email!, password!);
    await page.goto(`${BASE}?escenari=error`);
    const retry = page.getByRole("button", { name: "Torna-ho a provar" });
    await expect(retry).toBeVisible();
    const sessionChecks: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("/api/auth/me")) sessionChecks.push(request.url());
    });
    await retry.click();
    await expect.poll(() => sessionChecks.length).toBeGreaterThan(0);
    await expect(retry).toBeEnabled();
    await expect(page.getByTestId("profile-stats-error")).toBeVisible();
  });

  test("an event that is not in the report is not found", async ({ page }) => {
    await loginViaUI(page, email!, password!);
    await page.goto(`${BASE}/00000000-0000-0000-0000-000000000000`);
    await expect(page.getByTestId("not-found-page")).toBeVisible();
  });

  test("Back after the session ended shows the sign-in gate, not the cached report", async ({ page, context }) => {
    test.setTimeout(120_000);
    await loginViaUI(page, email!, password!);
    await page.goto(BASE);
    await page.getByRole("link", { name: /Cinema a la fresca/ }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Cinema a la fresca");

    await context.clearCookies();
    await page.goBack();
    await expect(visibleGate(page)).toHaveCount(1);
    expect(await visibleCount(page, "Tots els teus actes")).toBe(0);
  });

  test("a tab returning to the foreground after another account signed in hides the report", async ({ page, context }) => {
    test.skip(!email2 || !password2, "needs E2E_STAGING_EMAIL_2/PASSWORD_2");
    test.setTimeout(180_000);
    await loginViaUI(page, email!, password!);
    await page.goto(BASE);
    await expect(page.getByRole("region", { name: "Tots els teus actes" })).toBeVisible();

    await context.clearCookies();
    const other = await context.newPage();
    await loginViaUI(other, email2!, password2!);
    await other.close();

    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(visibleGate(page)).toHaveCount(1);
    expect(await visibleCount(page, "Tots els teus actes")).toBe(0);
  });

  test("every return after another account signs in keeps hiding the first account's report", async ({ page, context }) => {
    test.skip(!email2 || !password2, "needs E2E_STAGING_EMAIL_2/PASSWORD_2");
    test.setTimeout(180_000);
    await loginViaUI(page, email!, password!);
    await page.goto(BASE);
    await page.getByRole("link", { name: /Cinema a la fresca/ }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Cinema a la fresca");

    await context.clearCookies();
    const other = await context.newPage();
    await loginViaUI(other, email2!, password2!);
    await other.close();

    await page.goBack();
    await expect(visibleGate(page)).toHaveCount(1);
    await page.goForward();
    await expect(visibleGate(page)).toHaveCount(1);
    expect(await visibleCount(page, "Cinema a la fresca")).toBe(0);
    await page.goBack();
    await expect(visibleGate(page)).toHaveCount(1);
    expect(await visibleCount(page, "Tots els teus actes")).toBe(0);
  });
  test("every state has no accessibility violations", async ({ page }) => {
    test.setTimeout(180_000);
    await loginViaUI(page, email!, password!);
    const report = page.getByRole("region", { name: "Tots els teus actes" });
    const states: [string, () => Promise<void>][] = [
      [BASE, () => expect(report).toBeVisible()],
      [`${BASE}?escenari=many&pagina=2`, () => expect(page.getByText("Pàgina 2 de 3")).toBeVisible()],
      [`${BASE}?escenari=empty`, () => expect(page.getByText("Encara no has publicat cap acte")).toBeVisible()],
      [`${BASE}?escenari=error`, () => expect(page.getByTestId("profile-stats-error")).toBeVisible()],
      [`${BASE}?pagina=9`, () => expect(page.getByText("Aquesta pàgina no té actes")).toBeVisible()],
    ];
    for (const [url, ready] of states) {
      await page.goto(url);
      await ready();
      expect(await a11yViolations(page), url).toEqual([]);
    }

    await page.goto(BASE);
    await page.getByRole("link", { name: /Cinema a la fresca/ }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Cinema a la fresca");
    expect(await a11yViolations(page), "detail").toEqual([]);
  });

  test("a page past the last one is empty and its Previous link returns to the report", async ({ page }) => {
    await loginViaUI(page, email!, password!);
    await page.goto(`${BASE}?pagina=9`);
    await expect(page.getByText("Aquesta pàgina no té actes")).toBeVisible();

    await page.getByRole("link", { name: "Anterior" }).click();
    await expect(page.getByRole("link", { name: /Cinema a la fresca/ })).toBeVisible();
    await expect(page).not.toHaveURL(/pagina=/);
  });

  test("a session check that cannot finish shows Retry, keeps the app signed in and recovers", async ({ page }) => {
    test.setTimeout(120_000);
    await loginViaUI(page, email!, password!);
    await page.goto(BASE);
    await expect(page.getByRole("region", { name: "Tots els teus actes" })).toBeVisible();

    let outage = true;
    await page.route("**/api/auth/me", (route) =>
      outage
        ? route.fulfill({ status: 503, contentType: "application/json", body: "{}" })
        : route.continue(),
    );
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));

    await expect(page.getByTestId("profile-stats-error")).toBeVisible({ timeout: 15_000 });
    expect(await visibleCount(page, "Tots els teus actes")).toBe(0);
    await expect(page.getByTestId("profile-stats-auth-gate")).toHaveCount(0);
    await expect(navbarLogin(page)).toHaveCount(0);
    await expect(navbarAvatar(page).first()).toBeAttached();

    outage = false;
    await page.getByRole("button", { name: "Torna-ho a provar" }).click();
    await expect(page.getByRole("region", { name: "Tots els teus actes" })).toBeVisible();
    await expect(page.getByTestId("profile-stats-error")).toHaveCount(0);
  });
});
