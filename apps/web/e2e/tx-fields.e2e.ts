import { expect, type Page, type Request, test } from "@playwright/test";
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

test("date, goal and hide from reports save from the panel", async ({ page }) => {
  const sent = writes(page);
  const drawer = await openRow(page);
  const date = drawer.getByLabel("Date");
  await date.fill("2030-11-02");
  await date.press("Enter");
  await expect.poll(() => sent.at(-1)?.body).toEqual({ date: "2030-11-02" });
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
