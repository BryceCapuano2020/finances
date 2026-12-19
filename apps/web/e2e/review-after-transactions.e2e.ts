import { expect, type Page, test } from "@playwright/test";
import { goTo } from "./helpers.ts";
import { openLive } from "./liveApi.ts";

test.use({ timezoneId: "UTC" });

const title = (page: Page) => page.locator(".rv-card").first().locator("h2");

// In the demo queue the first two cards are refunds. Reviewing a refund in Transactions does not
// finish its Review card, so the test works on plain charges after them.
const MARKED = "Bluebird Coffee";
const NEXT = "City Power & Gas";

test("Review skips a row marked reviewed in Transactions a moment ago", async ({ page }) => {
  await openLive(page, "/review");
  await expect(title(page)).toHaveText("Riley Chen");
  // Click the card in the Next list. A key press can land before the key handler is attached.
  await page
    .getByRole("region", { name: "Next" })
    .getByRole("button", { name: new RegExp(MARKED) })
    .click();
  await expect(title(page)).toHaveText(MARKED);

  await goTo(page, "/spending/transactions");
  await page.getByRole("button", { name: "To review" }).click();
  const saved = page.waitForResponse(
    (r) => r.request().method() === "PATCH" && r.url().includes("/api/transactions/"),
  );
  await page
    .getByRole("region", { name: "-12-09" })
    .getByRole("button", { name: `Mark ${MARKED} reviewed` })
    .click();
  await saved;
  await goTo(page, "/review");
  await expect(title(page)).toHaveText(NEXT);
});
