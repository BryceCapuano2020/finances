import { expect, type Page, type Request, type Route, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openLive } from "./liveApi.ts";

test.use({ timezoneId: "UTC" });

const writes = (page: Page) => {
  const sent: { method: string; path: string; body: unknown }[] = [];
  page.on("request", (r: Request) => {
    if (r.method() === "GET" || !r.url().includes("/api/")) return;
    sent.push({ method: r.method(), path: new URL(r.url()).pathname, body: r.postDataJSON() });
  });
  return sent;
};

const openRow = async (page: Page, text?: string) => {
  await openLive(page, "/spending/transactions");
  const rows = page.locator(".tx-block");
  const row = text ? rows.filter({ hasText: text }).first() : rows.first();
  await row.locator("[data-tx-open]").click();
  await page.locator(".drawer").waitFor();
  return page.locator(".drawer");
};

test("renaming a merchant offers every row from it as one change", async ({ page }) => {
  const sent = writes(page);
  const drawer = await openRow(page, "Ironworks Gym");
  const merchant = drawer.getByLabel("Merchant");
  await expect(merchant).toHaveValue("Ironworks Gym");
  await merchant.fill("Ironworks");
  await merchant.press("Enter");
  await expect.poll(() => sent.at(-1)?.body).toEqual({ merchant: "Ironworks" });
  await drawer.locator("[data-rename-all]").click();
  await expect
    .poll(() => sent.find((s) => s.method === "PATCH" && s.path === "/api/transactions")?.body)
    .toMatchObject({ set: { merchant: "Ironworks" } });
  await expect(page.locator(".tx-block", { hasText: "Ironworks Gym" })).toHaveCount(0);
});

test("a renamed row keeps its rule and its recurring stream", async ({ page }) => {
  const drawer = await openRow(page, "Ironworks Gym");
  await expect(drawer.locator("[data-rule-source]")).toBeVisible();
  const merchant = drawer.getByLabel("Merchant");
  await merchant.fill("Ironworks");
  await merchant.press("Enter");
  await expect(drawer.locator("h2")).toContainText("Ironworks");
  await expect(drawer.getByRole("button", { name: "Recurring" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(drawer.locator("[data-rule-source]")).toBeVisible();
});

test("a row the server reads as renamed still shows its rule and stream", async ({ page }) => {
  const renamed = demoSnapshot();
  renamed.transactions = renamed.transactions.map((t) =>
    t.merchant === "Ironworks Gym"
      ? { ...t, merchant: "Ironworks", sourceMerchant: t.merchant }
      : t,
  );
  const body = (r: Route, value: unknown) =>
    r.fulfill({ contentType: "application/json", body: JSON.stringify(value) });
  await openLive(page, "/spending/transactions", {
    "GET /api/snapshot": (r) => body(r, renamed),
    "GET /api/transactions": (r) => body(r, renamed.transactions),
  });
  await expect(page.locator(".tx-block", { hasText: "Ironworks Gym" })).toHaveCount(0);
  await page
    .locator(".tx-block", { hasText: "Ironworks" })
    .first()
    .locator("[data-tx-open]")
    .click();
  const drawer = page.locator(".drawer");
  await expect(drawer.getByRole("button", { name: "Recurring" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(drawer.locator("[data-rule-source]")).toBeVisible();
});

test("date, goal and hide from reports save from the panel", async ({ page }) => {
  const sent = writes(page);
  const drawer = await openRow(page);
  const shown = drawer.getByRole("button", { name: /^Date/ });
  await expect(shown).toHaveText(/\w{3}, \w{3} \d{1,2}, \d{4}/);
  await shown.click();
  const date = drawer.getByLabel("Date");
  await date.fill("2030-11-02");
  await date.press("Enter");
  await expect.poll(() => sent.at(-1)?.body).toEqual({ date: "2030-11-02" });
  await expect(drawer.getByRole("button", { name: /^Date/ })).toHaveText("Sat, Nov 2, 2030");
  const hide = drawer.getByRole("button", { name: "Hide from reports" });
  await hide.click();
  await expect(hide).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => sent.at(-1)?.body).toEqual({ countAsSpending: false });
  await drawer.getByRole("button", { name: /Goal/ }).click();
  await page.locator(".menu-option", { hasText: "Trip fund" }).click();
  await expect.poll(() => sent.at(-1)?.body).toEqual({ goalId: "g2" });
});

test("recurring turns off a detected stream", async ({ page }) => {
  const sent = writes(page);
  const drawer = await openRow(page, "Ironworks Gym");
  const recurring = drawer.getByRole("button", { name: "Recurring" });
  await expect(recurring).toHaveAttribute("aria-pressed", "true");
  await recurring.click();
  await expect(recurring).toHaveAttribute("aria-pressed", "false");
  await expect
    .poll(() => sent.at(-1))
    .toEqual({
      method: "PUT",
      path: "/api/recurring/decisions/r-gym",
      body: { decision: "rejected" },
    });
});
