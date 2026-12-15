import { expect, type Page, test } from "@playwright/test";
import { goTo, openDemo } from "./helpers.ts";

const main = (page: Page) => page.getByRole("navigation", { name: "Main" });

const goalsCard = (page: Page) => page.getByRole("region", { name: "Emergency fund" });

test.describe("data after in-app navigation", () => {
  test("goals show pace and history after navigating from Spending", async ({ page }) => {
    await openDemo(page, "/spending");
    await main(page).getByRole("link", { name: /^Plan/ }).click();
    await main(page).getByRole("link", { name: "Goals" }).click();
    await expect(page.locator("main h1")).toHaveText("Goals");
    await expect(goalsCard(page).locator(".fill")).toHaveClass(/warn/);
    await goalsCard(page).getByRole("button", { name: "Emergency fund" }).click();
    const panel = page.getByRole("complementary", { name: "Emergency fund details" });
    await expect(panel.getByText("No changes yet")).toHaveCount(0);
    await expect(panel.locator(".act-batch, .history-row, li").first()).toBeVisible();
  });

  test("activity lists batches after navigating from another settings page", async ({ page }) => {
    await openDemo(page, "/settings/categories");
    await page.getByRole("link", { name: "Activity", exact: true }).click();
    await expect(page.locator("main h1")).toHaveText("Activity");
    await expect(page.locator(".act-batch")).toHaveCount(9);
    await expect(page.getByRole("heading", { name: "Can't load" })).toHaveCount(0);
  });

  test("goals recover when a lazy chunk went stale after a new build", async ({ page }) => {
    await openDemo(page, "/spending");
    let reloaded = false;
    page.on("load", () => {
      reloaded = true;
    });
    await page.route(/fixture/, (route) =>
      reloaded ? route.continue() : route.fulfill({ status: 404 }),
    );
    await main(page).getByRole("link", { name: /^Plan/ }).click();
    await main(page).getByRole("link", { name: "Goals" }).click();
    await expect(page.locator("main h1")).toHaveText("Goals");
    await expect(goalsCard(page).locator(".fill")).toHaveClass(/warn/);
  });

  for (const route of ["/wealth", "/settings/connections", "/settings/agents"]) {
    test(`${route} matches a cold load after in-app navigation`, async ({ page, browser }) => {
      const cold = await (await browser.newContext()).newPage();
      await openDemo(cold, route);
      const settled = async (p: Page) => {
        await expect(p.locator("main .skeleton, main [aria-busy=true]")).toHaveCount(0);
        return (await p.locator("main").innerText()).replace(/\s+/g, " ");
      };
      const expected = await settled(cold);
      await openDemo(page, "/spending");
      await goTo(page, route);
      await expect.poll(() => settled(page)).toBe(expected);
    });
  }
});
