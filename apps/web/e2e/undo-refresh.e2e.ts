import type { ChangeBatch } from "@finances/core";
import { expect, type Page, test } from "@playwright/test";
import { demoChanges } from "../src/fixtureChanges.ts";
import { demoSnapshot } from "../src/fixtures.ts";
import { openLive } from "./liveApi.ts";

test.use({ timezoneId: "UTC" });

const RESTORED_MERCHANT = "Restored Cafe";
const RESTORED_PLAN = 912_300;

const undoBatch = (id: string, undoes: string): ChangeBatch => ({
  id,
  at: "2026-12-10T08:00:00Z",
  actor: { kind: "user" },
  undoes,
  rows: [],
});

const openWithUndo = async (page: Page, undoCall: string, session = false) => {
  let undone = false;
  const snapshot = () => {
    const base = demoSnapshot();
    if (!undone) return base;
    return {
      ...base,
      transactions: base.transactions.map((t, i) =>
        i === 0 ? { ...t, merchant: RESTORED_MERCHANT } : t,
      ),
      budget: base.budget.map((l) =>
        l.categoryId === "restaurants" ? { ...l, plannedCents: RESTORED_PLAN } : l,
      ),
    };
  };
  const created = undoBatch("u1", "c1");
  await openLive(page, "/settings/activity", {
    "GET /api/snapshot": (r) => r.fulfill({ json: snapshot() }),
    "GET /api/transactions": (r) => r.fulfill({ json: snapshot().transactions }),
    "GET /api/changes": (r) => r.fulfill({ json: { batches: demoChanges(), next: null } }),
    [undoCall]: (r) => {
      undone = true;
      return r.fulfill({ json: session ? { batches: [created], skipped: [] } : created });
    },
  });
};

const goTo = async (page: Page, path: string) => {
  await page.evaluate((p) => {
    window.location.hash = p;
  }, path);
};

const expectRestoredPlan = async (page: Page) => {
  await goTo(page, "/budget");
  await page.getByRole("button", { name: "Against plan", exact: true }).click();
  await expect(page.getByRole("button", { name: "Edit plan for Restaurants" })).toHaveText(
    "$9,123",
  );
};

test("Undo in Activity shows the restored values on Budget and Transactions without a reload", async ({
  page,
}) => {
  await openWithUndo(page, "POST /api/changes/c1/undo");
  await page
    .locator(".act-batch", { hasText: "Cafe Verde" })
    .getByRole("button", { name: /^Undo/ })
    .click();
  await expect(page.locator(".toast")).toContainText("Undid");
  await goTo(page, "/spending/transactions");
  await expect(page.getByText(RESTORED_MERCHANT).first()).toBeVisible();
  await expectRestoredPlan(page);
});

test("Undoing a session refreshes live data too", async ({ page }) => {
  await openWithUndo(page, "POST /api/changes/sessions/s1/undo", true);
  await page.locator(".act-batch", { hasText: "Streaming" }).first().waitFor();
  await page
    .getByRole("button", { name: /^Undo session/ })
    .first()
    .click();
  await expect(page.locator(".toast")).toContainText("Undid session");
  await goTo(page, "/spending/transactions");
  await expect(page.getByText(RESTORED_MERCHANT).first()).toBeVisible();
  await expectRestoredPlan(page);
});
