import { expect, type Page, test } from "@playwright/test";
import { goTo, openTransactionRows } from "./helpers.ts";

test.use({ reducedMotion: "reduce" });

const form = (page: Page) => page.getByRole("dialog", { name: "Add transaction" });

for (const [name, viewport] of [
  ["phone", { width: 390, height: 844 }],
  ["desktop", { width: 1440, height: 900 }],
] as const)
  test(`a cash charge is added by hand on a ${name}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await openTransactionRows(page);
    const shot = (step: string) =>
      process.env.SHOTS
        ? page.screenshot({ path: `${process.env.SHOTS}/${name}-${step}.png` })
        : null;
    await shot("1-list");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(form(page)).toBeVisible();
    await shot("2-empty");
    await form(page).getByRole("button", { name: "Add", exact: true }).click();
    await expect(form(page)).toContainText("Enter an amount");
    await form(page).getByLabel("Amount").fill("4.50");
    await form(page).getByLabel("Merchant").fill("Corner Stall");
    await form(page).getByLabel("Cash left").fill("20");
    await shot("3-filled");
    await form(page).getByRole("button", { name: "Add", exact: true }).click();
    await expect(form(page)).toBeHidden();
    await expect(page.locator(".tx-block", { hasText: "Corner Stall" }).first()).toBeVisible();
    await shot("4-added");
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.locator(".tx-block", { hasText: "Corner Stall" })).toHaveCount(0);
  });

test("Add stays reachable above a phone keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 450 });
  await openTransactionRows(page);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  const save = form(page).getByRole("button", { name: "Add", exact: true });
  await expect(save).toBeInViewport({ ratio: 1 });
  await form(page).getByLabel("Amount").fill("4.50");
  await form(page).getByLabel("Merchant").fill("Corner Stall");
  await expect(save).toBeInViewport({ ratio: 1 });
  if (process.env.SHOTS)
    await page.screenshot({ path: `${process.env.SHOTS}/phone-450-filled.png` });
  await save.click();
  await expect(form(page)).toBeHidden();
});

test("the phone keeps Add beside the search box, also with a long review count", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openTransactionRows(page);
  const count = page.getByText(/^\d+ to review$/).first();
  await count.evaluate((node) => {
    node.textContent = "188 to review";
  });
  const box = async (name: string) => {
    const found = page.getByRole(name === "Add" ? "button" : "searchbox", {
      name,
      exact: true,
    });
    const at = await found.boundingBox();
    if (!at) throw new Error(`no box for ${name}`);
    return at;
  };
  const add = await box("Add");
  const search = await box("Search");
  const title = await page.locator("main h1").boundingBox();
  const counted = await count.boundingBox();
  expect(Math.min(add.width, add.height)).toBeGreaterThanOrEqual(44);
  expect(add.x).toBeGreaterThanOrEqual(search.x + search.width);
  expect(Math.abs(add.y + add.height / 2 - (search.y + search.height / 2))).toBeLessThan(4);
  expect(Math.abs((counted?.y ?? 0) - (title?.y ?? 99))).toBeLessThan(24);
  await page.getByRole("searchbox", { name: "Search", exact: true }).fill("co");
  await expect(page.locator(".list-total")).toBeVisible();
  const beside = await box("Add");
  const searched = await box("Search");
  expect(beside.x).toBeGreaterThanOrEqual(searched.x + searched.width);
});

for (const [name, viewport] of [
  ["phone", { width: 390, height: 844 }],
  ["desktop", { width: 1440, height: 900 }],
] as const)
  test(`the balance of a cash account is set by hand on a ${name}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await openTransactionRows(page);
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await form(page).getByLabel("Amount").fill("4.50");
    await form(page).getByLabel("Merchant").fill("Corner Stall");
    await form(page).getByRole("button", { name: "Add", exact: true }).click();
    await page.locator(".tx-block", { hasText: "Corner Stall" }).first().waitFor();
    await goTo(page, "/wealth");
    await page.getByText("Cash", { exact: true }).last().click();
    const shot = (step: string) =>
      process.env.SHOTS
        ? page.screenshot({ path: `${process.env.SHOTS}/${name}-${step}.png` })
        : null;
    await page.getByRole("button", { name: "Set balance" }).click();
    await page.getByLabel("Balance now").fill("32");
    await shot("5-set-balance");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.locator(".tx-block", { hasText: "Balance correction" })).toBeVisible();
    await shot("6-corrected");
  });
