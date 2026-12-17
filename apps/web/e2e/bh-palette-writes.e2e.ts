import { expect, type Page, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openLive, respond } from "./liveApi.ts";

const runPalette = async (page: Page, text: string, first: string) => {
  await page.keyboard.press("Control+k");
  const input = page.getByLabel("Search pages, merchants and actions");
  await input.fill(text);
  await expect(page.locator(".palette-list .menu-option").first()).toContainText(first);
  await input.press("Enter");
};

test.describe("palette writes that fail", () => {
  test("hiding a category that fails to save shows the error, not 'hidden'", async ({ page }) => {
    await openLive(page, "/settings/categories", {
      "PATCH /api/categories/groceries": respond(500, { error: "Could not save" }),
    });
    await page.locator("main h1").waitFor();
    await runPalette(page, "hide groceries", "Hide Groceries");
    await expect(page.getByText("Could not save")).toBeVisible();
    await expect(page.getByText("Groceries hidden")).toHaveCount(0);
  });

  test("hiding an account that fails to save shows the error, not 'hidden'", async ({ page }) => {
    await openLive(page, "/spending/transactions");
    await page.route("**/api/accounts/*", (r) =>
      r.request().method() === "PATCH"
        ? r.fulfill({ status: 500, json: { error: "Could not save" } })
        : r.fallback(),
    );
    await page.locator("main h1").waitFor();
    const name = "Example Bank 1001";
    await runPalette(page, `hide account ${name}`, "Hide account");
    await expect(page.getByText("Could not save")).toBeVisible();
    await expect(page.getByText(`${name} hidden`)).toHaveCount(0);
  });

  test("a merge that fails to save reports the error", async ({ page }) => {
    await openLive(page, "/settings/categories", {
      "POST /api/categories/restaurants/merge": respond(500, { error: "Merge failed" }),
    });
    await page.locator("main h1").waitFor();
    await runPalette(page, "merge restaurants into groceries", "Merge");
    await page.clock.runFor(12_000);
    await expect(page.getByText("Merge failed")).toBeVisible();
  });
});

test("recategorizing 700 transactions moves all of them and undoes every chunk", async ({
  page,
}) => {
  const base = demoSnapshot();
  const [first] = base.transactions;
  const many = Array.from({ length: 700 }, (_, i) => ({
    ...first!,
    id: `zeta${i}`,
    merchant: "Zeta Mart",
    rawDescription: "ZETA MART",
  }));
  const snapshot = { ...base, transactions: [...base.transactions, ...many] };
  const patches: number[] = [];
  const undone: string[] = [];
  await openLive(page, "/spending/transactions", {
    "GET /api/snapshot": (r) => r.fulfill({ json: snapshot }),
    "PATCH /api/transactions": (r) => {
      const { ids } = r.request().postDataJSON() as { ids: string[] };
      patches.push(ids.length);
      return r.fulfill({ json: { changeId: `c${patches.length}`, skipped: [] } });
    },
  });
  await page.route("**/api/changes/*/undo", (r) => {
    undone.push(r.request().url().split("/").at(-2) ?? "");
    return r.fulfill({ json: {} });
  });
  await page.locator("main h1").waitFor();
  await page.keyboard.press("Control+k");
  const input = page.getByLabel("Search pages, merchants and actions");
  await input.fill("move zeta mart to groceries");
  const row = page.locator(".palette-list .menu-option").first();
  await expect(row).toContainText("700 transactions");
  await input.press("Enter");
  await expect(page.getByText("Moved Zeta Mart to Groceries")).toBeVisible();
  expect(patches).toEqual([500, 200]);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => undone.sort()).toEqual(["c1", "c2"]);
});
