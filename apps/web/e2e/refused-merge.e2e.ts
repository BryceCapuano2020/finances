import { expect, type Page, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openDemo, pick } from "./helpers.ts";
import { openLive } from "./liveApi.ts";

const palette = async (page: Page, text: string) => {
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

const withSplit = () => {
  const snapshot = demoSnapshot();
  const row = snapshot.transactions.find(
    (t) => t.categoryId === "restaurants" && t.date.startsWith("2026-12") && !t.splits,
  );
  if (!row) throw new Error("demo has no restaurant charge this month");
  const half = Math.trunc(row.amountCents / 2);
  row.splits = [
    { categoryId: "restaurants", amountCents: half },
    { categoryId: "shopping", amountCents: row.amountCents - half },
  ];
  return snapshot;
};

const ruleIds = (page: Page) =>
  page.locator("[data-rule]").evaluateAll((rows) => rows.map((r) => r.getAttribute("data-rule")));

const tables = async (page: Page) => {
  await expect(page.locator("main section.card tbody tr").first()).toBeVisible();
  await page.clock.runFor(2_000).catch(() => {});
  return page.locator("main section.card tbody").allInnerTexts();
};

const live = async (page: Page, route: string, posts: Record<string, () => Promise<number>>) => {
  let reads = 0;
  await openLive(page, route, {
    "GET /api/snapshot": (r) => {
      reads += 1;
      return r.fulfill(reads === 1 ? { json: withSplit() } : { status: 500, json: {} });
    },
    ...Object.fromEntries(
      Object.entries(posts).map(([from, answer]) => [
        `POST /api/categories/${from}/merge`,
        async (r: Parameters<NonNullable<Parameters<typeof openLive>[2]>[string]>[0]) =>
          r.fulfill({ status: await answer(), json: { error: "Merge refused" } }),
      ]),
    ),
  });
};

test("an undone merge leaves the Budget tables as they were", async ({ page }) => {
  await live(page, "/budget", {});
  const before = await tables(page);
  await palette(page, "merge restaurants into groceries");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => tables(page)).toEqual(before);
});

test("an undone merge is gone even after a read landed under it", async ({ page }) => {
  let reads = 0;
  await openLive(page, "/budget", {
    "GET /api/snapshot": (r) => {
      reads += 1;
      return r.fulfill(reads < 3 ? { json: withSplit() } : { status: 500, json: {} });
    },
    "PATCH /api/preferences": (r) => r.fulfill({ status: 500, json: {} }),
  });
  const before = await tables(page);
  const nav = page.getByRole("navigation", { name: "Main" });
  await nav.getByRole("link", { name: "Spending" }).click();
  await palette(page, "merge restaurants into groceries");
  await page.getByRole("button", { name: "Customize" }).click();
  await page.getByRole("radio", { name: "Difference only" }).click();
  await expect.poll(() => reads).toBe(2);
  await nav.getByRole("link", { name: "Budget" }).click();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => tables(page)).toEqual(before);
});

test("a merge made after a reread keeps the plan typed before it", async ({ page }) => {
  let reads = 0;
  await openLive(page, "/budget", {
    "GET /api/snapshot": (r) => {
      reads += 1;
      return r.fulfill(reads < 3 ? { json: withSplit() } : { status: 500, json: {} });
    },
    "PUT /api/budget/2026-12/shopping": (r) => r.fulfill({ status: 500, json: {} }),
    "PUT /api/budget/2026-12/groceries": (r) => r.fulfill({ json: {} }),
  });
  const againstPlan = () => page.getByRole("button", { name: "Against plan", exact: true }).click();
  const plan = async (name: string, amount: string) => {
    await againstPlan();
    await page.getByRole("button", { name: `Edit plan for ${name}` }).click();
    await page.keyboard.type(amount);
    await page.keyboard.press("Enter");
  };
  await plan("Shopping", "1111");
  await expect.poll(() => reads).toBe(2);
  await plan("Groceries", "7777");
  await palette(page, "merge restaurants into groceries");
  await againstPlan();
  const groceries = page.getByRole("button", { name: "Edit plan for Groceries" });
  await expect(groceries).not.toHaveText("$7,777");
  const merged = await groceries.innerText();
  await plan("Shopping", "2222");
  await expect.poll(() => reads).toBe(3);
  await againstPlan();
  await expect(groceries).toHaveText(merged);
});

test("an undone merge leaves the demo's Budget tables as they were", async ({ page }) => {
  await openDemo(page, "/budget");
  const before = await page.locator("main section.card tbody").allInnerTexts();
  await palette(page, "merge restaurants into groceries");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => page.locator("main section.card tbody").allInnerTexts()).toEqual(before);
});

test("a refused merge keeps a plan typed for its target meanwhile", async ({ page }) => {
  const answer = gate();
  await live(page, "/budget", { restaurants: () => answer.passed.then(() => 500) });
  await palette(page, "merge restaurants into groceries");
  await page.getByRole("button", { name: "Against plan", exact: true }).click();
  const groceries = page.getByRole("button", { name: "Edit plan for Groceries" });
  await groceries.click();
  await page.keyboard.type("7777");
  await page.keyboard.press("Enter");
  await expect(groceries).toHaveText("$7,777");
  answer.open();
  await expect(page.getByRole("button", { name: "Edit plan for Restaurants" })).toBeVisible();
  await expect(groceries).toHaveText("$7,777");
});

test("a refused first merge of a chain puts its rows back", async ({ page }) => {
  const answer = gate();
  await live(page, "/settings/categories", {
    restaurants: () => answer.passed.then(() => 500),
    groceries: async () => 200,
  });
  const count = (id: string) => page.locator(`tr:has([data-category="${id}"]) .count`);
  const own = Number(await count("restaurants").innerText());
  const target = Number(await count("groceries").innerText());
  const last = Number(await count("shopping").innerText());
  await palette(page, "merge restaurants into groceries");
  await palette(page, "merge groceries into shopping");
  answer.open();
  await expect(count("restaurants")).toHaveText(String(own));
  await expect(count("shopping")).toHaveText(String(last + target));
});

test("a new rule stays when only its order is refused", async ({ page }) => {
  let reads = 0;
  await openLive(page, "/settings/rules", {
    "GET /api/snapshot": (r) => {
      reads += 1;
      return r.fulfill(reads === 1 ? { json: demoSnapshot() } : { status: 500, json: {} });
    },
    "POST /api/rules": (r) =>
      r.fulfill({ json: { id: "fresh-rule", ...r.request().postDataJSON() } }),
    "PUT /api/rules/order": (r) => r.fulfill({ status: 500, json: { error: "Order refused" } }),
  });
  await page.getByRole("button", { name: "New rule" }).click();
  const editor = page.getByRole("complementary", { name: "New rule" });
  await editor.getByLabel("Merchant", { exact: true }).fill("corner");
  await pick(editor, "Add action", "Category");
  await pick(editor, "Category", "Groceries");
  await editor.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Order refused").first()).toBeVisible();
  await expect.poll(async () => (await ruleIds(page)).at(-1)).toBe("fresh-rule");
});

test("a restored rule stands where the server put it when its order is refused", async ({
  page,
}) => {
  let reads = 0;
  await openLive(page, "/settings/rules", {
    "GET /api/snapshot": (r) => {
      reads += 1;
      return r.fulfill(reads === 1 ? { json: demoSnapshot() } : { status: 500, json: {} });
    },
    "DELETE /api/rules/rule1": (r) => r.fulfill({ json: {} }),
    "POST /api/rules": (r) =>
      r.fulfill({ json: { id: "restored-rule", ...r.request().postDataJSON() } }),
    "PUT /api/rules/order": (r) => r.fulfill({ status: 500, json: { error: "Order refused" } }),
  });
  await page.locator('[data-rule="rule1"] .rule-open').click();
  await page.getByRole("button", { name: "Delete rule" }).click();
  await page.locator(".toast").getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText("Order refused").first()).toBeVisible();
  await expect.poll(() => ruleIds(page)).toContain("restored-rule");
  expect((await ruleIds(page))[0]).not.toBe("restored-rule");
});
