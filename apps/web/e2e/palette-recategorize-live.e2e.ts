import { expect, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openLive, respond } from "./liveApi.ts";

const MERCHANT = "Corner Market";

const withSplit = (splitAll: boolean) => {
  const snap = demoSnapshot();
  const rows = snap.transactions.filter((t) => t.merchant === MERCHANT);
  const split = splitAll ? rows : rows.slice(0, 1);
  const splitIds = new Set(split.map((t) => t.id));
  return {
    snap: {
      ...snap,
      transactions: snap.transactions.map((t) =>
        splitIds.has(t.id)
          ? {
              ...t,
              splits: [
                { categoryId: t.categoryId ?? null, amountCents: Math.trunc(t.amountCents / 2) },
                { categoryId: null, amountCents: t.amountCents - Math.trunc(t.amountCents / 2) },
              ],
            }
          : t,
      ),
    },
  };
};

const run = async (page: import("@playwright/test").Page) => {
  await page.locator("main h1").waitFor();
  await page.keyboard.press("Control+k");
  const input = page.getByLabel("Search pages, merchants and actions");
  await input.fill(`recategorize ${MERCHANT.toLowerCase()} to restaurants`);
  await input.press("Enter");
};

test.describe("recategorize from the palette, live", () => {
  test("shows the server's refusal and no success toast when every row is split", async ({
    page,
  }) => {
    const { snap } = withSplit(true);
    await openLive(page, "/spending/transactions", {
      "GET /api/snapshot": (r) => r.fulfill({ json: snap }),
      "PATCH /api/transactions": respond(400, {
        error: "Skipped 2 split transactions (Corner Market): set the category on its lines",
        skipped: [],
      }),
    });
    await run(page);
    await expect(page.getByText("set the category on its lines")).toBeVisible();
    await expect(page.getByText(`Moved ${MERCHANT} to Restaurants`)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Undo" })).toHaveCount(0);
  });

  test("says how many moved and how many split rows were skipped", async ({ page }) => {
    const { snap } = withSplit(false);
    await openLive(page, "/spending/transactions", {
      "GET /api/snapshot": (r) => r.fulfill({ json: snap }),
      "PATCH /api/transactions": respond(200, {
        changeId: "c-1",
        skipped: [{ id: "x", merchant: MERCHANT }],
      }),
    });
    await run(page);
    await expect(page.getByText(/Moved \d+, skipped 1 split transaction/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
  });

  test("moves everything when no row is split", async ({ page }) => {
    await openLive(page, "/spending/transactions", {
      "PATCH /api/transactions": respond(200, { changeId: "c-2", skipped: [] }),
    });
    await run(page);
    await expect(page.getByText(`Moved ${MERCHANT} to Restaurants`)).toBeVisible();
  });
});
