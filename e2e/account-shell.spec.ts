import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { loginViaUI } from "./helpers/login";

const email = process.env.E2E_STAGING_EMAIL;
const password = process.env.E2E_STAGING_PASSWORD;
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

test.use({ trace: "off" });

const a11yViolations = async (page: Page) => {
  await page.waitForFunction(() => !document.querySelector('template[id^="B:"]'));
  const { violations } = await new AxeBuilder({ page })
    .include("main")
    .withTags(WCAG_TAGS)
    .analyze();
  return violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(" ")}`));
};

const visibleSidebar = (page: Page) =>
  page.locator('[data-testid="account-sidebar"]:visible');

test("/perfil/me redirects to /perfil/me/actes and shows private sign-in gate to guests", async ({
  page,
}) => {
  const response = await page.goto("/perfil/me", { waitUntil: "domcontentloaded" });
  expect(page.url()).toMatch(/\/perfil\/me\/actes$/);
  expect(response?.headers()["cache-control"]).toBe("private, no-store");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await expect(page.getByTestId("my-events-auth-gate")).toBeVisible();
  await expect(visibleSidebar(page)).toHaveCount(0);
  expect(await a11yViolations(page)).toEqual([]);
});

test("guest /preferits keeps the plain layout without the account sidebar", async ({
  page,
}) => {
  await page.goto("/preferits", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(visibleSidebar(page)).toHaveCount(0);
  await expect(page.locator('[data-account-workspace="true"]:visible')).toHaveCount(0);
});

test.describe("signed-in Wallapop account workspace", () => {
  test.skip(!email || !password, "needs E2E_STAGING_EMAIL/PASSWORD");

  test("navbar avatar opens /perfil/me/actes and sidebar persists across private pages only", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1280, height: 900 });
    await loginViaUI(page, email!, password!);

    const avatar = page.getByTestId("desktop-avatar-link");
    await expect(avatar).toHaveAttribute("href", /\/perfil\/me\/actes$/);
    await avatar.click();
    await page.waitForURL(/\/perfil\/me\/actes$/);

    await expect(visibleSidebar(page)).toHaveCount(1);
    await expect(visibleSidebar(page).locator('a[href$="/perfil/me/actes"]')).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(await a11yViolations(page)).toEqual([]);

    await visibleSidebar(page).locator('a[href$="/preferits"]').click();
    await page.waitForURL(/\/preferits$/);
    await expect(visibleSidebar(page)).toHaveCount(1);
    await expect(visibleSidebar(page).locator('a[href$="/preferits"]')).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(await a11yViolations(page)).toEqual([]);

    await visibleSidebar(page).locator('a[href$="/perfil/edita"]').click();
    await page.waitForURL(/\/perfil\/edita$/);
    await expect(visibleSidebar(page)).toHaveCount(1);
    await expect(visibleSidebar(page).locator('a[href$="/perfil/edita"]')).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(await a11yViolations(page)).toEqual([]);

    const publicLink = page.locator('[data-testid="edit-profile-view-link"]:visible');
    if ((await publicLink.count()) > 0) {
      await publicLink.click();
      await page.waitForURL(/\/perfil\/(?!me|edita)[^/]+$/);
      await expect(page.locator('[data-testid="profile-header"]:visible')).toBeVisible();
      await expect(visibleSidebar(page)).toHaveCount(0);
    }
  });

  test("mobile shows the horizontal account strip with zero horizontal overflow", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await loginViaUI(page, email!, password!);

    await page.goto("/perfil/me/actes", { waitUntil: "domcontentloaded" });
    const mobileNav = page.getByTestId("account-mobile-nav");
    await expect(mobileNav).toBeVisible();
    await expect(mobileNav.getByRole("link", { name: "Actes" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);
    expect(await a11yViolations(page)).toEqual([]);
  });
});
