import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const title = (page: import("@playwright/test").Page) => page.locator(".rv-card h2").first();

test("left and right move between items, up and down still work, the legend shows both", async ({
  page,
}) => {
  await openDemo(page, "/review");
  const first = await title(page).innerText();
  await page.keyboard.press("ArrowRight");
  await expect(title(page)).not.toHaveText(first);
  await page.keyboard.press("ArrowLeft");
  await expect(title(page)).toHaveText(first);
  await page.keyboard.press("ArrowDown");
  await expect(title(page)).not.toHaveText(first);
  await page.keyboard.press("ArrowUp");
  await expect(title(page)).toHaveText(first);
  await expect(page.locator(".rv-foot")).toContainText("←");
  await expect(page.locator(".rv-foot")).toContainText("→");
  await page.keyboard.press("?");
  await expect(page.getByRole("dialog", { name: "Keyboard shortcuts" })).toContainText(
    "Left and right",
  );
});

test("the search bar leads Review and Review has no payback action", async ({ page }) => {
  await openDemo(page, "/review");
  await expect(page.locator(".rv > *").first()).toHaveClass(/rv-search/);
  await expect(page.getByRole("button", { name: /Payback/ })).toHaveCount(0);
  await expect(page.locator(".rv-next")).not.toContainText("Payback");
  await page.keyboard.press("p");
  await expect(page.getByRole("dialog", { name: "Link payback" })).toHaveCount(0);
});

test("Confirm and Exclude sit inline on the right of the main row", async ({ page }) => {
  await openDemo(page, "/review");
  const main = page.locator(".rv-card .rv-main").first();
  const confirm = main.getByRole("button", { name: /Confirm/ });
  await expect(confirm).toBeVisible();
  const amount = await main.locator(".rv-amount").boundingBox();
  const box = await confirm.boundingBox();
  const row = await main.boundingBox();
  expect(box && amount && row).toBeTruthy();
  expect(box!.x).toBeGreaterThan(amount!.x);
  expect(box!.y).toBeGreaterThanOrEqual(row!.y);
  expect(box!.y + box!.height).toBeLessThanOrEqual(row!.y + row!.height + 1);
});

test("a Venmo row shows the person with Venmo underneath", async ({ page }) => {
  await openDemo(page, "/spending/transactions");
  const row = page.locator('[data-tx-id="t-venmo"]');
  await expect(row.locator(".merchant-name")).toHaveText("Riley Chen");
  await expect(row.locator(".venmo-via")).toHaveText("Venmo");
  const name = await row.locator(".merchant-name").boundingBox();
  const via = await row.locator(".venmo-via").boundingBox();
  expect(via!.y).toBeGreaterThan(name!.y);
});

test("payback is a field on a credit that links and clears a charge", async ({ page }) => {
  await openDemo(page, "/spending/transactions");
  const charge = page.locator('[data-tx-id="t-gift"]');
  await expect(charge).not.toContainText("Paid back");
  await page.locator('[data-tx-id="t-jo"] .tx-main').click();
  const panel = page.locator(".drawer");
  await panel.getByRole("button", { name: /^Payback/ }).click();
  await page.locator(".menu-popover").getByText("Group Gift").click();
  await expect(charge).toContainText("Paid back $20");
  await panel.getByRole("button", { name: /^Payback/ }).click();
  await page.locator(".menu-popover").getByText("None", { exact: true }).click();
  await expect(charge).not.toContainText("Paid back");
});

test("a charge has no payback field", async ({ page }) => {
  await openDemo(page, "/spending/transactions");
  await page.locator('[data-tx-id="t-gift"] .tx-main').click();
  await expect(page.locator(".drawer").getByRole("button", { name: /^Payback/ })).toHaveCount(0);
});
