import { expect, type Page, test } from "@playwright/test";

const open = async (page: Page, path: string) => {
  await page.goto(`/?demo=tour#${path}`);
  await expect(page.locator(".sync-pill").first()).toBeAttached();
};

const nothingWrong = async (page: Page) => {
  const pill = page.locator(".sync-pill").first();
  await expect(pill).not.toHaveClass(/stale/);
  await expect(pill).not.toHaveAttribute("aria-label", /reconnect|stale/);
  await page.goto("/?demo=tour#/wealth");
  await expect(page.getByRole("heading", { name: "Wealth" })).toBeVisible();
  await expect(page.getByText(/accounts? stale/)).toHaveCount(0);
  await page.goto("/?demo=tour#/settings/activity");
  await expect(page.locator("[data-run]").first()).toBeVisible();
  await expect(page.locator("[data-paused]")).toHaveCount(0);
  await page.goto("/?demo=tour#/settings/connections");
  await expect(page.getByText("Example Card Co").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /Reconnect|Resume|Fix/ })).toHaveCount(0);
  await expect(page.getByText("Cedar Credit Union")).toHaveCount(0);
};

export const defineDemoTourTests = () => {
  test("every bank is synced, no account is stale and nothing is paused", async ({ page }) => {
    await open(page, "/spending");
    await nothingWrong(page);
    await page.reload();
    await nothingWrong(page);
  });

  test("an edit and its place survive a reload, as under ?demo", async ({ page }) => {
    await open(page, "/settings/activity");
    const run = page.locator('[data-run="run-a3"]');
    await run.getByRole("button", { name: /^Undo sync/ }).click();
    await run.getByRole("button", { name: "Confirm undo" }).click();
    await expect(page.locator("[data-paused='item1']")).toBeVisible();
    await page.reload();
    await expect(page.locator("[data-paused='item1']")).toBeVisible();
    await expect(page).toHaveURL(/demo=tour/);
  });

  test("edits under ?demo and ?demo=tour stay apart in one tab", async ({ page }) => {
    await page.goto("/?demo#/settings/activity");
    const undo = async () => {
      const run = page.locator('[data-run="run-a3"]');
      await run.getByRole("button", { name: /^Undo sync/ }).click();
      await run.getByRole("button", { name: "Confirm undo" }).click();
      await expect(page.locator("[data-paused='item1']")).toBeVisible();
    };
    await undo();
    await open(page, "/settings/activity");
    await nothingWrong(page);
    await page.goto("/?demo=tour#/settings/activity");
    await undo();
    await page.goto("/?demo#/settings/activity");
    await expect(page.locator(".sync-pill").first()).toHaveClass(/stale/);
    await expect(page.locator("[data-paused='item8']")).toBeVisible();
  });
};
