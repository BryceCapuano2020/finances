import { expect, test } from "@playwright/test";
import { openLive, respond } from "./liveApi.ts";

const PICKS = "Choose 300 or fewer accounts, categories, tags or merchants in one filter";

test("a filter with too many picks says so in place of the list", async ({ page }) => {
  await openLive(page, "/spending/transactions?merchant=Kiosk", {
    "GET /api/transactions": respond(400, { error: PICKS }),
  });
  await expect(page.getByRole("alert")).toContainText(PICKS);
  await expect(page.getByText("No results")).toHaveCount(0);
});

test("a filter too long for an address says so in plain words", async ({ page }) => {
  await openLive(page, "/spending/transactions?merchant=Kiosk", {
    "GET /api/transactions": (r) =>
      r.fulfill({ status: 414, contentType: "text/html", body: "<h1>414</h1>" }),
  });
  await expect(page.getByRole("alert")).toContainText("Too many picks to load. Remove some.");
  await expect(page.getByText("No results")).toHaveCount(0);
});
