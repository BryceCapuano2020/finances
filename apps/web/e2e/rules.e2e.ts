import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

test("a rule made from a transaction shows matches and lands in Rules", async ({ page }) => {
  await openDemo(page, "/transactions");
  await page.getByLabel("Search").fill("Metro Transit");
  await page.locator(".tx-main").first().click();
  await page.locator(".panel").getByLabel("Category").selectOption({ label: "Public transit" });
  const preview = page.getByText(/Matches \d+ transactions/);
  await expect(preview).toBeVisible();
  expect(Number((await preview.innerText()).match(/\d+/)?.[0])).toBeGreaterThan(0);
  await page.getByRole("button", { name: /Always categorize Metro Transit/ }).click();

  await page.getByRole("link", { name: "Rules" }).click();
  await expect(page.getByText("Merchant is Metro Transit")).toBeVisible();
});

test("deleting a rule asks first", async ({ page }) => {
  await openDemo(page, "/rules");
  const rows = page.locator(".card .line");
  const count = await rows.count();
  const messages: string[] = [];
  page.once("dialog", (d) => {
    messages.push(d.message());
    d.dismiss();
  });
  await page.getByRole("button", { name: "Delete" }).first().click();
  expect(messages[0]).toMatch(/Delete the rule/);
  await expect(rows).toHaveCount(count);
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Delete" }).first().click();
  await expect(rows).toHaveCount(count - 1);
});
