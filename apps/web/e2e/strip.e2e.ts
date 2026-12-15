import { expect, type Page, test } from "@playwright/test";
import { goTo, openDemo } from "./helpers.ts";

const strip = (page: Page) => page.locator('section[aria-label="Year strip"]');
const heading = (page: Page) => page.locator("main h1").first();
const controls = (page: Page) => page.locator(".period-controls");
const novBar = (page: Page) => page.locator('section[aria-label="Year"] .year-bar').nth(10);
const goNov = async (page: Page) => {
  if ((page.viewportSize()?.width ?? 0) > 640) return novBar(page).click();
  await controls(page).getByRole("button", { name: "Month", exact: true }).click();
  await controls(page).getByRole("button", { name: "Previous period" }).click();
};

for (const width of [1440, 375]) {
  test.describe(`year strip at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    test("Plan has month controls and no year strip", async ({ page }) => {
      await openDemo(page, "/plan");
      await expect(strip(page)).toHaveCount(0);
      await expect(page.getByText("Year total")).toHaveCount(0);
      await expect(controls(page).getByRole("button", { name: "Previous period" })).toBeVisible();
      await expect(controls(page).getByRole("button", { name: "Next period" })).toBeVisible();
      await expect(controls(page).getByRole("button", { name: "Month", exact: true })).toHaveCount(
        0,
      );
      await expect(heading(page)).toHaveText("December 2030");
      for (const route of [
        "/spending",
        "/spending/transactions",
        "/plan/goals",
        "/wealth",
        "/review",
      ]) {
        await openDemo(page, route);
        await expect(strip(page)).toHaveCount(0);
      }
    });

    test("the period controls sit on the period title line", async ({ page }) => {
      await openDemo(page, "/plan");
      const line = await heading(page).boundingBox();
      const top = await controls(page).boundingBox();
      expect(top?.y ?? Infinity).toBeLessThanOrEqual(line?.y ?? 0);
    });

    test("the controls and a year bar set the period", async ({ page }) => {
      await openDemo(page, "/spending");
      await controls(page).getByRole("button", { name: "Day", exact: true }).click();
      await expect(page).toHaveURL(/p=day:2030-12-10/);
      await expect(heading(page)).toHaveText("Tue, Dec 10, 2030");
      await controls(page).getByRole("button", { name: "Week", exact: true }).click();
      await expect(heading(page)).toHaveText("Dec 9 to Dec 15, 2030");
      await goNov(page);
      await expect(page).toHaveURL(/p=month:2030-11-01/);
      await expect(heading(page)).toHaveText("November 2030");
      await page.goBack();
      await expect(heading(page)).toHaveText(
        width > 640 ? "Dec 9 to Dec 15, 2030" : "December 2030",
      );
    });

    test("the period follows you to another room", async ({ page }) => {
      await openDemo(page, "/spending");
      await goNov(page);
      const nav = page.getByRole("navigation", { name: width > 640 ? "Main" : "Tabs" });
      await nav.getByRole("link", { name: /^Plan/ }).click();
      await expect(page).toHaveURL(/#\/plan\?p=month:2030-11-01/);
      await nav.getByRole("link", { name: /^Spending/ }).click();
      await expect(heading(page)).toHaveText("November 2030");
    });

    test("the control changes the kind and keeps today in view", async ({ page }) => {
      await openDemo(page, "/spending");
      await controls(page).getByRole("button", { name: "Day", exact: true }).click();
      await expect(heading(page)).toHaveText("Tue, Dec 10, 2030");
      await controls(page).getByRole("button", { name: "Week", exact: true }).click();
      await expect(heading(page)).toHaveText("Dec 9 to Dec 15, 2030");
      await controls(page).getByRole("button", { name: "Year", exact: true }).click();
      await expect(page).toHaveURL(/p=year:2030-01-01/);
      await expect(heading(page)).toHaveText("2030");
      await controls(page).getByRole("button", { name: "Previous period" }).click();
      await expect(heading(page)).toHaveText("2029");
      await expect(page.locator('section[aria-label="Year"] h2')).toHaveText("2029");
    });

    test("the hero counts the selected period", async ({ page }) => {
      await openDemo(page, "/spending");
      const month = await page.locator(".hero-number").innerText();
      await controls(page).getByRole("button", { name: "Year", exact: true }).click();
      await expect(page.locator(".hero-number")).not.toHaveText(month);
      await expect(page.locator(".hero-stats")).not.toContainText("Flex left");
    });

    test("the controls pick the budget month in Plan", async ({ page }) => {
      await openDemo(page, "/plan");
      await controls(page).getByRole("button", { name: "Previous period" }).click();
      await expect(page.getByRole("heading", { name: "November 2030" })).toBeVisible();
      await controls(page).getByRole("button", { name: "Next period" }).click();
      await expect(page.getByRole("heading", { name: "December 2030" })).toBeVisible();
    });
  });
}

test.describe("bad params never blank the app", () => {
  const BAD = ["m=2030-13", "p=month:2030-13-01", "p=garbage", "p=day:9999-99-99&cmp=zzz&view=zzz"];
  for (const route of ["/spending", "/plan"]) {
    for (const query of BAD) {
      test(`${route}?${query}`, async ({ page }) => {
        await page.goto(`/?demo#${route}?${query}`);
        await expect(heading(page)).toBeVisible();
        await expect(page.locator(".error-frame")).toHaveCount(0);
        await expect(
          route === "/plan" ? controls(page) : page.locator(".year-section"),
        ).toBeVisible();
      });
    }
  }
});

test.describe("error boundary", () => {
  test("shows a small frame with Retry only in demo and recovers when the hash changes", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const original = Date.prototype.toLocaleString;
      Date.prototype.toLocaleString = function (...args) {
        if (window.location.hash.includes("crash")) throw new Error("boom");
        return original.apply(this, args);
      };
    });
    await page.goto("/?demo#/spending?x=crash");
    const frame = page.locator(".error-frame");
    await expect(frame).toBeVisible();
    await expect(frame.getByRole("button", { name: "Retry" })).toBeVisible();
    await expect(frame.getByRole("link", { name: "Reload" })).toHaveCount(0);
    await goTo(page, "/spending");
    await expect(frame).toHaveCount(0);
    await expect(heading(page)).toHaveText("December 2030");
  });
});
