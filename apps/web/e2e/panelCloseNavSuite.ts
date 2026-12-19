import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

export const definePanelCloseNavTests = () => {
  test("#667 leaving right after closing the panel is not undone", async ({ page }) => {
    await openDemo(page, "/spending/transactions");
    await page.locator(".tx-main").nth(2).click();
    await expect(page.locator(".drawer")).toBeVisible();
    await page.evaluate(() => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      setTimeout(() => {
        window.location.hash = "#/spending";
      }, 0);
    });
    await expect(page.locator("main h1")).not.toHaveText("Transactions");
    // A late history.back() would pop the new entry. Wait for the history to go quiet.
    await page.evaluate(
      () =>
        new Promise<void>((done) => {
          let timer = 0;
          const quiet = () => {
            window.clearTimeout(timer);
            timer = window.setTimeout(done, 300);
          };
          window.addEventListener("popstate", quiet);
          window.addEventListener("hashchange", quiet);
          quiet();
        }),
    );
    expect(new URL(page.url()).hash).toBe("#/spending");
    await expect(page.locator("main h1")).not.toHaveText("Transactions");
  });
};
