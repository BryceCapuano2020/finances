import { expect, type Page, type Route, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { goTo, openDemo, pick } from "./helpers.ts";
import { openLive, respond } from "./liveApi.ts";

test.use({ viewport: { width: 1440, height: 900 } });

const newRule = async (page: Page, merchant: string, category: string) => {
  await page.getByRole("button", { name: "New rule" }).click();
  const editor = page.getByRole("complementary", { name: "New rule" });
  await editor.getByLabel("Merchant", { exact: true }).fill(merchant);
  await pick(editor, "Add action", "Category");
  await pick(editor, "Category", category);
  await editor.getByRole("button", { name: "Save" }).click();
};

const line = (page: Page, text: string) => page.locator(".tx-block").filter({ hasText: text });

test("saving an unrelated rule keeps a category set by hand", async ({ page }) => {
  await openDemo(page, "/spending/transactions");
  const bluebird = line(page, "Bluebird Coffee").first();
  const id = await bluebird.getAttribute("data-tx-id");
  await bluebird.locator(".tx-main").click();
  await pick(page.locator(".drawer"), "Category", "Restaurants");
  await expect(page.locator(`[data-tx-id="${id}"]`)).toContainText("Restaurants");
  await page.keyboard.press("Escape");
  await goTo(page, "/settings/rules");
  await newRule(page, "Nowhere Shop", "Shopping");
  await expect(page.locator(".toast")).toContainText("Rule saved");
  await expect(page.locator(".toast")).not.toContainText("updated");
  await goTo(page, "/spending/transactions");
  await expect(page.locator(`[data-tx-id="${id}"]`)).toContainText("Restaurants");
});

test("a saved rule changes only its own rows", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  await newRule(page, "Pine Street Hardware", "Shopping");
  await expect(page.getByText("Rule saved, 1 updated")).toBeVisible();
  await goTo(page, "/spending/transactions");
  await expect(line(page, "Sam Rivera").first()).not.toContainText("Restaurants");
});

test("live mode sends the saved rule id and restores only what changed", async ({ page }) => {
  const snapshot = demoSnapshot();
  const calls: { label: string; body: string }[] = [];
  const record = (label: string, body: unknown) => async (r: Route) => {
    calls.push({ label, body: r.request().postData() ?? "" });
    await respond(200, body)(r);
  };
  const pine = snapshot.transactions.find((t) => t.merchant === "Pine Street Hardware");
  await openLive(page, "/settings/rules", {
    "GET /api/snapshot": respond(200, snapshot),
    "PUT /api/rules/order": record("order", []),
    "POST /api/rules": record("create", {
      id: "made",
      criteria: { merchant: { op: "eq", value: "Pine Street Hardware" } },
      actions: { setCategoryId: "shopping" },
    }),
    "POST /api/rules/apply": record("apply", {
      before: [{ id: pine?.id, categoryId: null, merchant: "Pine Street Hardware" }],
      after: [{ id: pine?.id, categoryId: "shopping", merchant: "Pine Street Hardware" }],
    }),
    "POST /api/rules/restore": record("restore", { ok: true }),
    "DELETE /api/rules/made": record("delete", {}),
  });
  await newRule(page, "Pine Street Hardware", "Shopping");
  await expect(page.getByText("Rule saved, 1 updated")).toBeVisible();
  expect(JSON.parse(calls.find((c) => c.label === "apply")?.body ?? "{}").ruleId).toBe("made");
  await page.locator(".toast").getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => calls.some((c) => c.label === "restore")).toBe(true);
  const restored = JSON.parse(calls.find((c) => c.label === "restore")?.body ?? "{}");
  expect(restored.rows.map((r: { id: string }) => r.id)).toEqual([pine?.id]);
});

test("a pending charge its posted row replaced is not counted as updated", async ({ page }) => {
  const snapshot = demoSnapshot();
  const pine = snapshot.transactions.find((t) => t.merchant === "Pine Street Hardware");
  if (!pine) throw new Error("no demo row");
  const waiting = { ...pine, id: "waiting", pending: true };
  snapshot.transactions.push(waiting);
  const made = {
    id: "made",
    criteria: { merchant: { op: "eq", value: pine.merchant } },
    actions: { setCategoryId: "shopping" },
  };
  const state = (id: string, categoryId: string | null) => ({
    id,
    categoryId,
    merchant: pine.merchant,
  });
  await openLive(page, "/settings/rules", {
    "GET /api/snapshot": respond(200, snapshot),
    "PUT /api/rules/order": respond(200, []),
    "POST /api/rules": respond(200, made),
    "POST /api/rules/apply": respond(200, {
      before: [state(pine.id, null), state(waiting.id, null)],
      after: [state(pine.id, "shopping"), state(waiting.id, "shopping")],
    }),
  });
  await newRule(page, pine.merchant, "Shopping");
  await expect(page.getByText("Rule saved, 1 updated")).toBeVisible();
});

test("the editor closes before applying a saved rule to old transactions finishes", async ({
  page,
}) => {
  let release = () => {};
  const applyHeld = new Promise<void>((done) => {
    release = done;
  });
  await openLive(page, "/settings/rules", {
    "POST /api/rules/apply": async (r) => {
      await applyHeld;
      await respond(200, { before: [], after: [] })(r);
    },
  });
  await page.locator("[data-rule]").first().click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: "Save", exact: true })).toHaveCount(0);
  await expect(page.locator(".toast")).toHaveCount(0);
  release();
  await expect(page.locator(".toast")).toContainText("Rule saved");
});

const saveFirstRule = async (page: Page) => {
  await page.locator("[data-rule]").first().click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
};

test("a failed apply says the rule is saved and Retry applies it", async ({ page }) => {
  let calls = 0;
  await openLive(page, "/settings/rules", {
    "POST /api/rules/apply": async (r) => {
      calls += 1;
      if (calls === 1) await respond(500, { error: "boom" })(r);
      else await respond(200, { before: [], after: [] })(r);
    },
  });
  await saveFirstRule(page);
  const toast = page.locator(".toast");
  await expect(toast).toContainText("Rule saved. Past transactions not updated");
  await expect(toast).not.toContainText("/api/rules/apply");
  await expect(page.getByText("POST /api/rules/apply")).toHaveCount(0);
  await toast.getByRole("button", { name: "Retry" }).click();
  await expect(toast).toContainText("Rule saved");
  await expect(toast).not.toContainText("not updated");
  await expect(toast.getByRole("button", { name: "Undo" })).toBeVisible();
  expect(calls).toBe(2);
});

test("a failed apply still shows its toast after leaving Rules", async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((done) => {
    release = done;
  });
  await openLive(page, "/settings/rules", {
    "POST /api/rules/apply": async (r) => {
      await held;
      await respond(500, {})(r);
    },
  });
  await saveFirstRule(page);
  await expect(page.getByRole("button", { name: "Save", exact: true })).toHaveCount(0);
  await goTo(page, "/budget");
  await expect(page.locator("main h1")).not.toHaveText("Rules");
  release();
  await expect(page.locator(".toast")).toContainText("Rule saved. Past transactions not updated");
  await expect(page.locator(".toast").getByRole("button", { name: "Retry" })).toBeVisible();
});
