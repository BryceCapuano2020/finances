import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const firstNumber = (text: string | null) => Number(text?.match(/\d+/)?.[0]);

test("sidebar and Transactions show the same review count", async ({ page }) => {
  await openDemo(page, "/spending");
  const sidebar = firstNumber(
    await page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: /^Review/ })
      .innerText(),
  );
  await openDemo(page, "/spending/transactions");
  const transactions = firstNumber(
    await page
      .getByText(/\d+ to review/)
      .first()
      .innerText(),
  );
  expect(sidebar).toBeGreaterThan(0);
  expect(transactions).toBe(sidebar);
});

test("connections lists the Monarch source and the sync pill reads its time", async ({ page }) => {
  await openDemo(page, "/settings/connections");
  await expect(page.getByText("No accounts connected")).toHaveCount(0);
  await expect(page.getByText("Monarch", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: /Last sync/ })).not.toHaveText("never");
});
