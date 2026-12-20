import { expect, type Page, test } from "@playwright/test";
import { goTo, openDemo } from "./helpers.ts";

const main = (page: Page) => page.getByRole("navigation", { name: "Main" });

test.describe("data after in-app navigation", () => {
  test("Budget shows its rows and sinking funds after navigating from Spending", async ({
    page,
  }) => {
    await openDemo(page, "/spending");
    await main(page)
      .getByRole("link", { name: /^Budget/ })
      .click();
    await expect(page.locator("main h1")).toHaveText("December 2030");
    await expect(page.locator(".plan-row").first()).toBeVisible();
    await expect(page.getByRole("region", { name: "Sinking funds" })).toBeVisible();
  });

  test("activity lists batches after navigating from another settings page", async ({ page }) => {
    await openDemo(page, "/settings/categories");
    await page.getByRole("link", { name: "Activity", exact: true }).click();
    await expect(page.locator("main h1")).toHaveText("Activity");
    await expect(page.locator(".act-batch")).toHaveCount(8);
    await expect(page.getByRole("heading", { name: "Can't load" })).toHaveCount(0);
  });

  test("Budget recovers when a lazy chunk went stale after a new build", async ({ page }) => {
    await openDemo(page, "/spending");
    let reloaded = false;
    page.on("load", () => {
      reloaded = true;
    });
    await page.route(/fixture/, (route) =>
      reloaded ? route.continue() : route.fulfill({ status: 404 }),
    );
    await main(page)
      .getByRole("link", { name: /^Budget/ })
      .click();
    await expect(page.locator("main h1")).toHaveText("December 2030");
    await expect(page.locator(".plan-row").first()).toBeVisible();
  });

  for (const route of ["/wealth", "/settings/connections", "/settings/agents"]) {
    test(`${route} matches a cold load after in-app navigation`, async ({ page, browser }) => {
      const coldContext = await browser.newContext();
      const cold = await coldContext.newPage();
      await openDemo(cold, route);
      // Agents holds its list space with .list-hold while it loads, so wait on that too.
      const settled = async (p: Page) => {
        await expect(
          p.locator("main .skeleton, main [aria-busy=true], main .list-hold"),
        ).toHaveCount(0);
        return (await p.locator("main").innerText()).replace(/\s+/g, " ");
      };
      const expected = await settled(cold);
      await coldContext.close();
      await openDemo(page, "/spending");
      await goTo(page, route);
      await expect.poll(() => settled(page)).toBe(expected);
    });
  }
});
