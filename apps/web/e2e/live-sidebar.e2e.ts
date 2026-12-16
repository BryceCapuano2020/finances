import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const ROOMS = [
  { label: "Spending", hash: "#/spending" },
  { label: "Budget", hash: "#/budget" },
  { label: "Wealth", hash: "#/wealth" },
  { label: "Review", hash: "#/review" },
];

const hash = (page: Page) => page.evaluate(() => window.location.hash);

test.describe("live sidebar", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  for (const room of ROOMS) {
    test(`${room.label} is a plain row and navigates`, async ({ page }) => {
      await openDemo(page, "/settings/categories");
      const link = page.getByRole("navigation", { name: "Main" }).getByRole("link", {
        name: new RegExp(`^${room.label}`),
      });
      await expect(link.locator(".room-figure, .figure-visual, .room-month")).toHaveCount(0);
      expect((await link.innerText()).replace(room.label, "").trim()).toBe("");
      await link.click();
      expect(await hash(page)).toBe(room.hash);
      await expect(link).toHaveAttribute("aria-current", /^(page|true)$/);
    });
  }

  test("Review shows a dot while items wait and no number", async ({ page }) => {
    await openDemo(page, "/spending");
    const link = page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: /^Review/ });
    await expect(link.locator(".room-dot")).toBeVisible();
    await expect(link).not.toHaveText(/\d/);
  });

  test("Review has no dot at zero with no bank waiting", async ({ page }) => {
    await openDemo(page, "/review");
    const banks = page.getByRole("region", { name: "Banks" });
    await banks.getByRole("button", { name: "Review" }).click();
    await page.getByRole("button", { name: "Discard" }).click();
    await page.getByRole("link", { name: "Back to Review" }).click();
    await banks.getByRole("button", { name: "Finish linking" }).click();
    await page.getByRole("button", { name: "Finish linking" }).click();
    await page.getByRole("link", { name: "Back to Review" }).click();
    await expect(banks).toHaveCount(0);
    const n = Number((await page.locator(".rv-count strong").innerText()).trim());
    for (let i = n; i > 0; i--) {
      await page.keyboard.press("x");
      await page.waitForTimeout(450);
    }
    await expect(page.getByRole("navigation", { name: "Main" }).locator(".room-dot")).toHaveCount(
      0,
    );
    await expect(page.getByRole("navigation", { name: "Tabs" }).locator(".room-dot")).toHaveCount(
      0,
    );
  });

  test("search stays on top and Settings with the sync dot at the bottom", async ({ page }) => {
    await openDemo(page, "/spending");
    const nav = page.getByRole("navigation", { name: "Main" });
    const search = await nav.getByRole("button", { name: /Search/ }).boundingBox();
    const settings = await nav.getByRole("link", { name: /^Settings/ }).boundingBox();
    const spending = await nav.getByRole("link", { name: /^Spending/ }).boundingBox();
    expect(search?.y).toBeLessThan(spending?.y ?? 0);
    expect(settings?.y).toBeGreaterThan(spending?.y ?? 0);
  });
});

test.describe("live tabs", () => {
  test.use({ viewport: { width: 375, height: 800 } });

  for (const room of ROOMS) {
    test(`${room.label} tab has no figure and navigates`, async ({ page }) => {
      await openDemo(page, "/settings/categories");
      const link = page.getByRole("navigation", { name: "Tabs" }).getByRole("link", {
        name: new RegExp(`^${room.label}`),
      });
      await expect(link.locator(".tab-figure")).toHaveCount(0);
      const box = await link.boundingBox();
      expect(box?.height).toBeGreaterThanOrEqual(44);
      expect(box?.width).toBeGreaterThanOrEqual(44);
      await link.click();
      expect(await hash(page)).toBe(room.hash);
    });
  }

  test("Review tab shows a dot while items wait", async ({ page }) => {
    await openDemo(page, "/spending");
    const link = page.getByRole("navigation", { name: "Tabs" }).getByRole("link", {
      name: /^Review/,
    });
    await expect(link.locator(".room-dot")).toBeVisible();
    await expect(link).not.toHaveText(/\d/);
  });
});
