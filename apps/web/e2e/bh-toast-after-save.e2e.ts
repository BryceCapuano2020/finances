import { expect, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openLive, respond } from "./liveApi.ts";

test.use({ timezoneId: "UTC" });

const TX = "t-cafe-pending";

test("a failed plan save shows the error and no Plan saved toast", async ({ page }) => {
  await openLive(page, "/budget");
  await page.locator("main h1").first().waitFor();
  await page.route(/\/api\/(budget|schedule)\//, (r) =>
    r.request().method() !== "GET"
      ? r.fulfill({ status: 500, contentType: "application/json", body: '{"error":"boom"}' })
      : r.fallback(),
  );
  const cell = page.getByRole("button", { name: "Edit plan for Streaming" });
  await cell.click();
  const input = page.getByRole("textbox", { name: /^Plan for/ });
  await input.fill("1234");
  await input.press("Enter");
  await expect(page.getByRole("alert")).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page.getByText("Plan saved")).toHaveCount(0);
});

test("a failed Reviewed save shows no success toast", async ({ page }) => {
  await openLive(page, "/spending/category/groceries");
  await page.route("**/api/transactions/*", (r) =>
    r.request().method() === "PATCH"
      ? r.fulfill({ status: 500, contentType: "application/json", body: '{"error":"boom"}' })
      : r.fallback(),
  );
  await page.locator("[data-category-transactions] [data-tx-id] .tx-main").first().click();
  const drawer = page.locator(".drawer");
  await drawer.waitFor();
  await drawer.getByRole("button", { name: "Reviewed" }).click();
  await expect(drawer).toContainText("Could not save. Try again.");
  await page.waitForTimeout(500);
  await expect(page.getByText("Marked reviewed")).toHaveCount(0);
});

test("a failed tag save shows an error and no page error", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const tag = demoSnapshot().tags[0];
  await openLive(page, `/spending/transactions?tx=${TX}`, {
    [`PUT /api/transactions/${TX}/tags`]: respond(500, { error: "boom" }),
  });
  const drawer = page.locator(".drawer");
  await drawer.waitFor();
  await page.getByLabel("Add tag").fill(tag?.name ?? "");
  await page.keyboard.press("Enter");
  await expect(drawer).toContainText("Could not save");
  await page.waitForTimeout(300);
  expect(errors).toEqual([]);
  await expect(page.getByText(/^Tagged/)).toHaveCount(0);
});

test("a failed rule delete shows no Rule deleted toast and Undo cannot duplicate", async ({
  page,
}) => {
  const posts: string[] = [];
  await openLive(page, "/settings/rules", {
    "DELETE /api/rules/rule1": respond(500, { error: "server error" }),
    "POST /api/rules": async (r) => {
      posts.push(r.request().url());
      await r.fulfill({ status: 201, contentType: "application/json", body: "{}" });
    },
  });
  await page.locator("main h1").first().waitFor();
  await page.locator("[data-rule]").first().locator(".rule-open").first().click();
  await page.getByRole("button", { name: "Delete rule" }).click();
  await page.waitForTimeout(800);
  await expect(page.getByText("Rule deleted")).toHaveCount(0);
  expect(posts).toEqual([]);
});

test("a rejected split save reverts the panel to the single-category view", async ({ page }) => {
  await openLive(page, `/spending/transactions?tx=${TX}`, {
    [`PUT /api/transactions/${TX}/split`]: respond(500, { error: "boom" }),
  });
  const drawer = page.locator(".drawer");
  await drawer.waitFor();
  await drawer.getByRole("button", { name: "Split" }).click();
  await page.getByLabel("Line 1 amount").fill("0.50");
  await page.getByRole("button", { name: "Save split" }).click();
  await expect(drawer).toContainText("Could not save. Try again.");
  await expect(drawer.getByRole("button", { name: "Remove split" })).toHaveCount(0);
  await expect(drawer.getByRole("button", { name: "Edit split" })).toHaveCount(0);
});
