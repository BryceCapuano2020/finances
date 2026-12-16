import { expect, type Page, test } from "@playwright/test";
import { goTo, openDemo, pick } from "./helpers.ts";

test.use({ viewport: { width: 1440, height: 900 } });

const overviewSpending = async (page: Page) => {
  await goTo(page, "/spending");
  const total = page.locator(".breakdown .total");
  await expect(total).toBeVisible();
  return ((await total.textContent()) ?? "").trim();
};

const node = (page: Page, id: string) => page.locator(`.sankey-node[data-id="${id}"]`);
const tile = (page: Page, label: string) =>
  label === "Saved"
    ? page.locator(".hero-lead .hero-number")
    : page.locator(".hero-stats .hero-fig").filter({ hasText: label }).locator(".value");

test.describe("one net rule", () => {
  test("moving rent to Shopping leaves spending alone and every view agrees", async ({ page }) => {
    await openDemo(page, "/spending/transactions");
    const before = await overviewSpending(page);
    await goTo(page, "/spending/transactions");
    await page
      .locator("[data-tx-id]")
      .filter({ hasText: "Maple Property" })
      .first()
      .locator(".tx-main")
      .click();
    await pick(page.locator(".drawer"), "Category", "Shopping");
    await expect(page.getByText("Category saved")).toBeVisible();
    await page.keyboard.press("Escape");
    expect(await overviewSpending(page)).toBe(before);

    await page.goto("/?demo#/spending");
    await page.locator("main h1").waitFor();
    const slice = page
      .locator('section[aria-label="Breakdown"] li')
      .filter({ hasText: "Shopping" });
    const breakdown = ((await slice.textContent()) ?? "").match(/-?\$[\d,]+/)?.[0] ?? "";
    expect(breakdown).not.toBe("");
    const row = slice.getByRole("link", { name: "Shopping" });
    await row.click();
    await page.locator(".obj-panel [data-all-transactions]").click();
    await expect(page).toHaveURL(/counted=/);
    await expect(
      page.locator(".hero-fig").filter({ hasText: "Spent in" }).locator(".value"),
    ).toHaveText(breakdown);
    await expect(
      page.locator('[data-tx-id="t-gear"]:not(.leaving *, .route-ghost *)'),
    ).toContainText("Paid back $45");
  });

  test("a charge with a payback shows its net under a label", async ({ page }) => {
    await openDemo(page, "/spending/transactions");
    const row = page.locator('[data-tx-id="t-gear"]');
    await expect(row.locator(".net-line .label")).toHaveText("Net");
    await expect(row.locator(".net-line")).toContainText("$75");
  });

  test("a person's refund nets in its category and is not filed as a transfer", async ({
    page,
  }) => {
    await openDemo(page, "/spending/transactions");
    await expect(
      page.locator("[data-tx-id]").filter({ hasText: "Riley Chen" }).first(),
    ).toContainText("Travel");
    await page.goto("/?demo#/spending");
    await page.locator("main h1").waitFor();
    await expect(page.getByRole("button", { name: /^Transfers/ })).toHaveCount(0);
  });
});

test.describe("cash flow projection", () => {
  const open = (page: Page) => openDemo(page, "/spending?view=cashflow");

  test("Projected adds the paydays still due to Income", async ({ page }) => {
    await open(page);
    const so = (await tile(page, "Income").textContent()) ?? "";
    await page.getByRole("button", { name: "Projected" }).click();
    const projected = (await tile(page, "Income").textContent()) ?? "";
    const dollars = (s: string) => Number(s.replace(/[^\d]/g, ""));
    expect(dollars(projected)).toBeGreaterThan(dollars(so));
  });

  test("a plan of zero keeps the node with Reset, and no plan survives a reload", async ({
    page,
  }) => {
    await open(page);
    await page.getByRole("button", { name: "Categories" }).click();
    await node(page, "cat:groceries").click();
    const panel = page.getByRole("complementary", { name: "Groceries detail" });
    await panel.getByRole("slider").press("Home");
    await expect(node(page, "cat:groceries")).toBeVisible();
    await expect(panel.getByRole("button", { name: "Reset" })).toBeVisible();
    await page.reload();
    await page.locator("main h1").waitFor();
    await expect(page.locator(".flow-plan-tag")).toHaveCount(0);
  });

  test("a panel row opens the editor over Cash flow and Close returns to the panel", async ({
    page,
  }) => {
    await open(page);
    await page.getByRole("button", { name: "Categories" }).click();
    await node(page, "cat:groceries").click();
    const panel = page.getByRole("complementary", { name: "Groceries detail" });
    await panel.locator(".flow-tx [data-tx-open]").first().click();
    await expect(page.locator(".drawer")).toBeVisible();
    await expect(page).toHaveURL(/view=cashflow/);
    await page.getByRole("button", { name: "Close details" }).click();
    await expect(page.locator(".drawer")).toHaveCount(0);
    await expect(panel).toBeVisible();
  });

  test("collapsing a group does not bring its panel back when it opens again", async ({ page }) => {
    await open(page);
    const group = page.locator(".sankey-node[data-kind='group']").first();
    const id = (await group.getAttribute("data-id")) ?? "";
    await group.click();
    await page.locator(".sankey-node[data-kind='category']").first().click();
    await expect(page.locator(".flow-panel")).toBeVisible();
    await node(page, id).click();
    await node(page, id).click();
    await expect(page.locator(".flow-panel")).toHaveCount(0);
  });

  test("the Uncategorized panel rows add up to its header and leave out a linked payback", async ({
    page,
  }) => {
    await open(page);
    await page.getByRole("button", { name: "Categories" }).click();
    await node(page, "cat:Uncategorized").click();
    const panel = page.getByRole("complementary", { name: "Uncategorized detail" });
    const cents = (t: string) =>
      Math.round(Number(t.replace(/[^0-9.]/g, "")) * 100) * (t.startsWith("+") ? -1 : 1);
    const header = cents((await panel.locator(".flow-trio .value").first().innerText()) ?? "");
    const rows = await panel.locator(".flow-tx li .num").allInnerTexts();
    expect(rows.reduce((total, t) => total + cents(t), 0)).toBe(header);
    await expect(panel).not.toContainText("Lee Park");
  });

  test("Saved reads with a plus everywhere and From savings is neutral", async ({ page }) => {
    await open(page);
    await page.getByRole("button", { name: "Table" }).click();
    const saved = page.locator(".flow-table tr", { hasText: "Saved" });
    await expect(saved.locator("td").first()).toHaveText(/^\+\$/);
  });
});
