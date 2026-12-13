import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const ROOMS: { label: string; hash: string; figure: RegExp; visual: string }[] = [
  {
    label: "Spending",
    hash: "#/spending",
    figure: /^\$[\d,]+$/,
    visual: ".figure-visual.heat svg",
  },
  { label: "Review", hash: "#/review", figure: /^\d+$/, visual: ".figure-visual.segments" },
  { label: "Wealth", hash: "#/wealth", figure: /^-?\$[\d,]+$/, visual: ".figure-visual.line svg" },
];

const hash = (page: Page) => page.evaluate(() => window.location.hash);

test.describe("live sidebar", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  for (const room of ROOMS) {
    test(`${room.label} shows its figure and visual and navigates`, async ({ page }) => {
      await openDemo(page, "/settings/categories");
      const link = page.getByRole("navigation", { name: "Main" }).getByRole("link", {
        name: new RegExp(`^${room.label}`),
      });
      await expect(link.locator(".room-label")).toHaveText(new RegExp(`^${room.label}`));
      await expect(link.locator(".room-figure")).toHaveText(room.figure);
      await expect(
        link
          .locator(`.figure-visual ${room.visual}`)
          .or(link.locator(`.figure-visual${room.visual}`)),
      ).toBeVisible();
      await link.click();
      expect(await hash(page)).toBe(room.hash);
      await expect(link).toHaveAttribute("aria-current", /^(page|true)$/);
    });
  }

  test("Plan shows no money figure", async ({ page }) => {
    await openDemo(page, "/spending");
    const link = page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: /^Plan/ });
    await expect(link).toHaveText("Plan");
    await expect(link.locator(".room-figure")).toHaveCount(0);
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
    test(`${room.label} tab shows its figure and navigates`, async ({ page }) => {
      await openDemo(page, "/settings/categories");
      const link = page.getByRole("navigation", { name: "Tabs" }).getByRole("link", {
        name: new RegExp(`^${room.label}`),
      });
      await expect(link.locator(".tab-figure")).toHaveText(/^-?\$[\d,.]+k?$|^\d+$/);
      const box = await link.boundingBox();
      expect(box?.height).toBeGreaterThanOrEqual(44);
      expect(box?.width).toBeGreaterThanOrEqual(44);
      await link.click();
      expect(await hash(page)).toBe(room.hash);
    });
  }
});
