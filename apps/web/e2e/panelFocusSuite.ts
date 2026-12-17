import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const notBody = (page: Page) => page.evaluate(() => document.activeElement?.tagName !== "BODY");

export const definePanelFocusTests = () => {
  test("#470 double click on Close details calls back once", async ({ page }) => {
    await openDemo(page, "/spending");
    await page.evaluate(() => {
      location.hash = "#/spending/transactions";
    });
    await page.getByRole("heading", { name: "Transactions" }).waitFor();
    await page.locator("[data-tx-id]").first().locator(".tx-main").click();
    const close = page.getByRole("button", { name: "Close details" });
    await close.waitFor();
    await close.dblclick();
    await page.waitForTimeout(500);
    expect(page.url()).toContain("#/spending/transactions");
    await expect(page.getByRole("heading", { name: "Transactions" })).toBeVisible();
  });

  test("#470 two quick Escapes stay on the list", async ({ page }) => {
    await openDemo(page, "/spending");
    await page.evaluate(() => {
      location.hash = "#/spending/transactions";
    });
    await page.getByRole("heading", { name: "Transactions" }).waitFor();
    await page.locator("[data-tx-id]").first().locator(".tx-main").click();
    await page.locator(".drawer").waitFor();
    await page.evaluate(() => {
      for (let i = 0; i < 2; i++)
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    await page.waitForTimeout(500);
    expect(page.url()).toContain("#/spending/transactions");
  });

  test("#504 ? opens the shortcut sheet from a control in the panel", async ({ page }) => {
    await openDemo(page, "/spending/transactions?tx=t-sam");
    const btn = page.locator("aside.drawer button", { hasText: "Hide from reports" });
    await btn.focus();
    await page.keyboard.press("?");
    await expect(page.locator('[role="dialog"][aria-label="Keyboard shortcuts"]')).toBeVisible();
  });

  test("#506 scrim click returns focus to the opening row", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openDemo(page, "/spending/transactions");
    await page.locator(".tx-main").nth(2).focus();
    await page.keyboard.press("Enter");
    await page.locator(".drawer").waitFor();
    await page.waitForTimeout(400);
    await page.mouse.click(200, 40);
    await expect(page.locator(".drawer")).toHaveCount(0);
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => document.activeElement?.hasAttribute("data-tx-open"))).toBe(
      true,
    );
  });

  test("#507 deep-linked panel closes with focus on the heading", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/?demo#/spending/transactions?tx=t-market-lee");
    await page.locator("main h1").waitFor();
    await expect(page.locator(".drawer")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(page.locator(".drawer")).toHaveCount(0);
    await page.waitForTimeout(500);
    expect(await notBody(page)).toBe(true);
  });

  test("#510 Escape in the category picker returns focus to the row", async ({ page }) => {
    await openDemo(page, "/spending/transactions");
    await page.waitForTimeout(300);
    await page.keyboard.press("j");
    await page.keyboard.press("c");
    await expect(page.locator("input.picker-input")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.locator("input.picker-input")).toHaveCount(0);
    expect(await page.evaluate(() => !!document.activeElement?.closest("[data-tx-id]"))).toBe(true);
  });

  test("#513 keyboard Undo on a toast keeps focus in the page", async ({ page }) => {
    await openDemo(page, "/budget");
    await page
      .getByRole("button", { name: /^Remove fund/ })
      .first()
      .focus();
    await page.keyboard.press("Enter");
    const action = page.locator(".toast-action");
    await action.waitFor();
    await action.focus();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(400);
    expect(await notBody(page)).toBe(true);
  });
};
