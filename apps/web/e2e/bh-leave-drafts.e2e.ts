import { expect, test } from "@playwright/test";
import { openLive } from "./liveApi.ts";

const TX = "t-cafe-pending";

test("notes typed in the panel are saved when Back closes it", async ({ page }) => {
  const bodies: string[] = [];
  await openLive(page, "/spending/transactions", {
    [`PATCH /api/transactions/${TX}`]: (r) => {
      bodies.push(r.request().postData() ?? "");
      return r.fulfill({ contentType: "application/json", body: "{}" });
    },
  });
  await page.locator(".tx-main").first().waitFor();
  await page.evaluate((id) => {
    location.hash = `#/spending/transactions?tx=${id}`;
  }, TX);
  await page.locator(".drawer").waitFor();
  await page.getByLabel("Notes").fill("unsaved note");
  await page.goBack();
  await expect(page.locator(".drawer")).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(bodies.join("\n")).toContain("unsaved note");
  expect(bodies).toHaveLength(1);
});

test("closing with Escape sends one PATCH for a typed note", async ({ page }) => {
  const bodies: string[] = [];
  await openLive(page, "/spending/transactions", {
    [`PATCH /api/transactions/${TX}`]: (r) => {
      bodies.push(r.request().postData() ?? "");
      return r.fulfill({ contentType: "application/json", body: "{}" });
    },
  });
  await page.locator(".tx-main").first().waitFor();
  await page.evaluate((id) => {
    location.hash = `#/spending/transactions?tx=${id}`;
  }, TX);
  await page.locator(".drawer").waitFor();
  await page.getByLabel("Notes").fill("escape note");
  await page.keyboard.press("Escape");
  await expect(page.locator(".drawer")).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(bodies).toHaveLength(1);
});

test("an unsaved category edit shows Discarded changes with Undo after leaving", async ({
  page,
}) => {
  await openLive(page, "/settings/categories");
  await page.locator("main h1").first().waitFor();
  await page.locator("[data-category]").filter({ hasText: "Coffee shops" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Coffee typed");
  await page.evaluate(() => {
    location.hash = "#/settings/rules";
  });
  await page.locator("main h1").first().waitFor();
  const toast = page.locator(".toast-region");
  await expect(toast).toContainText("Discarded changes to Coffee shops");
  await toast.getByRole("button", { name: "Undo" }).click();
  await expect(page).toHaveURL(/#\/settings\/categories\?category=/);
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Coffee typed");
});
