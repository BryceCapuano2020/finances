import { expect, type Page, test } from "@playwright/test";
import { openTransactionRows } from "./helpers.ts";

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
