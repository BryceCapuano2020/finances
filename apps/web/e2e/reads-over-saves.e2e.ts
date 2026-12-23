import { expect, type Page, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openLive, respond } from "./liveApi.ts";

const runPalette = async (page: Page, text: string) => {
  await page.locator("main h1").waitFor();
  await page.keyboard.press("Control+k");
  const input = page.getByLabel("Search pages, merchants and actions");
  await input.fill(text);
  await expect(page.locator(".palette-list .menu-option").first()).toBeVisible();
  await input.press("Enter");
};

const gate = () => {
  let open = () => {};
  const passed = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open, passed };
};

const toggle = (page: Page) =>
  page.getByRole("switch", { name: /Include accounts before they connected/ });

test("a refresh does not take a save in flight off the screen", async ({ page }) => {
  let reads = 0;
  const read = gate();
  const save = gate();
  await openLive(page, "/wealth", {
    "GET /api/snapshot": async (r) => {
      reads += 1;
      if (reads === 2) await read.passed;
      await r.fulfill({ json: demoSnapshot() });
    },
    "PATCH /api/preferences": async (r) => {
      await save.passed;
      await r.fulfill({ json: { preferences: [] } });
    },
    "POST /api/categories/restaurants/merge": respond(500, { error: "Merge failed" }),
  });
  await runPalette(page, "merge restaurants into groceries");
  await page.clock.runFor(12_000);
  await expect.poll(() => reads).toBe(2);
  await toggle(page).setChecked(false, { force: true });
  const answered = page.waitForResponse((r) => r.url().includes("/api/snapshot"));
  read.open();
  await answered;
  await expect(toggle(page)).not.toBeChecked();
  save.open();
  await expect.poll(() => reads).toBe(3);
});

test("a merge that fails goes back even when the read after it fails", async ({ page }) => {
  let reads = 0;
  await openLive(page, "/settings/categories", {
    "GET /api/snapshot": (r) => {
      reads += 1;
      return r.fulfill(reads === 1 ? { json: demoSnapshot() } : { status: 500, json: {} });
    },
    "POST /api/categories/restaurants/merge": respond(500, { error: "Merge failed" }),
  });
  await runPalette(page, "merge restaurants into groceries");
  await expect(page.locator("main").getByText("Restaurants")).toHaveCount(0);
  await page.clock.runFor(12_000);
  await expect(page.locator("main").getByText("Restaurants")).not.toHaveCount(0);
});

test("the list shows the merged category while the merge is unsent", async ({ page }) => {
  const row = demoSnapshot().transactions.find(
    (t) => t.categoryId === "restaurants" && t.merchant !== "Venmo" && !t.splits,
  );
  if (!row) throw new Error("demo has no restaurant charge");
  await openLive(page, "/spending/transactions");
  const line = page.locator(`.tx-block[data-tx-id="${row.id}"]`);
  await expect(line).toContainText("Restaurants");
  await runPalette(page, "merge restaurants into groceries");
  await expect(line).toContainText("Groceries");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(line).toContainText("Restaurants");
});

test("a refresh leaves the read after a failed save to finish", async ({ page }) => {
  let reads = 0;
  const save = gate();
  await openLive(page, "/wealth", {
    "GET /api/snapshot": async (r) => {
      reads += 1;
      await r.fulfill(reads < 3 ? { json: demoSnapshot() } : { status: 500, json: {} });
    },
    "PATCH /api/preferences": async (r) => {
      await save.passed;
      await r.fulfill({ status: 500, json: {} });
    },
    "POST /api/categories/restaurants/merge": respond(500, { error: "Merge failed" }),
  });
  await runPalette(page, "merge restaurants into groceries");
  await toggle(page).setChecked(false, { force: true });
  const merged = page.waitForResponse((r) => r.url().endsWith("/api/categories/restaurants/merge"));
  await page.clock.runFor(12_000);
  await merged;
  save.open();
  await expect.poll(() => reads).toBe(3);
  await expect(toggle(page)).toBeChecked();
});

const redate = async (page: Page, date: string) => {
  const drawer = page.locator(".drawer:not(.leaving)");
  await drawer.getByRole("button", { name: /^Date / }).click();
  await drawer.locator('input[type="date"]').fill(date);
  await drawer.locator('input[type="date"]').press("Enter");
};

for (const older of [false, true]) {
  test(`a refused date change says so${older ? " with older history" : ""}`, async ({ page }) => {
    const base = demoSnapshot();
    const row = base.transactions.find((t) => t.id === "t-sam");
    if (!row) throw new Error("demo has no payment from Sam");
    const snapshot = older
      ? { ...base, older: { before: "2020-01-01", firstDate: "2019-01-01", totals: [] } }
      : base;
    await openLive(page, `/spending/transactions?tx=${row.id}`, {
      "GET /api/snapshot": (r) => r.fulfill({ json: snapshot }),
      "GET /api/transactions": (r) => r.fulfill({ json: snapshot.transactions }),
      [`PATCH /api/transactions/${row.id}`]: respond(500, { error: "No" }),
    });
    await redate(page, "2025-06-10");
    await expect(page.getByText("Could not save", { exact: false })).toBeVisible();
  });
}

test("a date change refused after the panel closed still says so", async ({ page }) => {
  const save = gate();
  await openLive(page, "/spending/transactions?tx=t-sam", {
    "PATCH /api/transactions/t-sam": async (r) => {
      await save.passed;
      await r.fulfill({ status: 500, json: {} });
    },
  });
  await redate(page, "2025-06-10");
  await page.getByRole("button", { name: "Close details" }).click();
  await expect(page.locator(".drawer")).toHaveCount(0);
  save.open();
  await expect(page.getByText("Could not save", { exact: false })).toBeVisible();
});

test("a refused date change does not wait for the read after it", async ({ page }) => {
  let reads = 0;
  await openLive(page, "/spending/transactions?tx=t-sam", {
    "GET /api/snapshot": async (r) => {
      reads += 1;
      if (reads === 1) await r.fulfill({ json: demoSnapshot() });
    },
    "PATCH /api/transactions/t-sam": respond(500, { error: "No" }),
  });
  await redate(page, "2025-06-10");
  await expect(page.getByText("Could not save", { exact: false })).toBeVisible({ timeout: 3_000 });
});
