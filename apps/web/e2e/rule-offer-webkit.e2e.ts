import { expect, type Page, test, webkit } from "@playwright/test";
import { openDemo, pick } from "./helpers.ts";

// The config has only a chromium project, so this test opens its own WebKit page.
const drawer = (page: Page) => page.locator(".drawer");

test("the Always categorize button appears for a searched Metro row on a phone in WebKit, ten times", async ({
  baseURL,
}) => {
  const browser = await webkit.launch();
  try {
    const context = await browser.newContext({
      baseURL: baseURL ?? undefined,
      viewport: { width: 390, height: 844 },
    });
    const page = await context.newPage();
    await openDemo(page, "/spending/transactions");
    for (let i = 0; i < 10; i++) {
      await page.getByRole("searchbox", { name: "Search" }).fill("Metro");
      await page.locator(".tx-main").first().click();
      const name = i % 2 === 0 ? "Shopping" : "Public transit";
      await pick(drawer(page), "Category", name);
      await expect(
        drawer(page).getByRole("button", { name: /^Always categorize Metro Transit/ }),
      ).toHaveText(new RegExp(` as ${name}$`));
      await drawer(page).getByRole("button", { name: "Close" }).first().click();
      await expect(drawer(page)).toHaveCount(0);
    }
  } finally {
    await browser.close();
  }
});
