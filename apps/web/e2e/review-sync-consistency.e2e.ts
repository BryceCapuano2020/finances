import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const firstNumber = (text: string | null) => Number(text?.match(/\d+/)?.[0]);

test("banner, sidebar and Transactions show the same review count", async ({ page }) => {
  await openDemo(page, "/spending");
  const banner = firstNumber(
    await page
      .locator(".banner-labels")
      .getByText(/to review/)
      .textContent(),
  );
  const sidebar = firstNumber(
    await page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: /^Review/ })
      .innerText(),
  );
  await openDemo(page, "/spending/transactions");
  const transactions = firstNumber(
    await page
      .getByText(/\d+ need review/)
      .first()
      .innerText(),
  );
  expect(banner).toBeGreaterThan(0);
  expect(sidebar).toBe(banner);
  expect(transactions).toBe(banner);
});

test("connections lists the Monarch source and the sync pill reads its time", async ({ page }) => {
  await openDemo(page, "/settings/connections");
  await expect(page.getByText("No accounts connected")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Monarch" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Last sync/ })).not.toHaveText("never");
});
