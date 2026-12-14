import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

test("the sidebar dot and Transactions agree that items wait", async ({ page }) => {
  await openDemo(page, "/spending");
  await expect(
    page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: /^Review/ })
      .locator(".room-dot"),
  ).toBeVisible();
  await openDemo(page, "/spending/transactions");
  const text = await page
    .getByText(/\d+ to review/)
    .first()
    .innerText();
  expect(Number(text.match(/\d+/)?.[0])).toBeGreaterThan(0);
});

test("connections lists the Monarch source and the sync pill reads its time", async ({ page }) => {
  await openDemo(page, "/settings/connections");
  await expect(page.getByText("No accounts connected")).toHaveCount(0);
  await expect(page.getByText("Monarch", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: /Last sync/ })).not.toHaveText("never");
});
