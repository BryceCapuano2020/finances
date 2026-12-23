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
