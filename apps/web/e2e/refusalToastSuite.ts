import { expect, type Page, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openLive, respond } from "./liveApi.ts";

const palette = async (page: Page, text: string) => {
  await page.keyboard.press("Control+k");
  const input = page.getByLabel("Search pages, merchants and actions");
  await input.fill(text);
  await expect(page.locator(".palette-list .menu-option").first()).toBeVisible();
  await input.press("Enter");
};

const open = async (page: Page) => {
  const hidden: boolean[] = [];
  await openLive(page, "/settings/categories", {
    "GET /api/snapshot": (r) => r.fulfill({ json: demoSnapshot() }),
    "POST /api/categories/restaurants/merge": respond(500, { error: "Merge refused" }),
    "PATCH /api/preferences": respond(500, { error: "Choice refused" }),
    "PATCH /api/categories/travel": async (r) => {
      hidden.push(r.request().postDataJSON().disabled);
      await r.fulfill({ json: {} });
    },
  });
  await page.locator("main h1").waitFor();
  return hidden;
};

const refuseThenHide = async (page: Page) => {
  const hidden = await open(page);
  await palette(page, "merge restaurants into groceries");
  await page.clock.runFor(10_500);
  const toast = page.locator(".toast");
  await expect(toast).toHaveText("Merge refused");
  const answered = page.waitForResponse((r) => r.url().endsWith("/api/categories/travel"));
  await palette(page, "hide travel");
  await answered;
  return { hidden, toast };
};

const retryThenMove = async (page: Page) => {
  const sent = { apply: 0, order: 0 };
  await openLive(page, "/settings/rules", {
    "POST /api/rules/apply": async (r) => {
      sent.apply += 1;
      await r.fulfill({ status: 500, json: {} });
    },
    "PUT /api/rules/order": async (r) => {
      sent.order += 1;
      await r.fulfill({ json: {} });
    },
  });
  await page.locator("[data-rule]").first().click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  const toast = page.locator(".toast");
  await expect(toast).toContainText("Past transactions not updated");
  const moved = page.waitForResponse((r) => r.url().endsWith("/api/rules/order"));
  await page.locator(".rule-handle").first().press("ArrowDown");
  await moved;
  return { sent, toast };
};

export const refusalToastSuite = () => {
  test("the undo shortcut never presses a refusal's Retry", async ({ page }) => {
    const { sent, toast } = await retryThenMove(page);
    await page.locator("main h1").click();
    await page.keyboard.press("Control+z");
    await page.clock.runFor(1_000);
    await expect(toast).toContainText("Past transactions not updated");
    expect(sent).toEqual({ apply: 1, order: 1 });
  });

  for (const how of ["a double click", "Enter twice"]) {
    test(`Retry by ${how} does not press the next toast's Undo`, async ({ page }) => {
      if (how === "a double click") await page.setViewportSize({ width: 390, height: 844 });
      const { sent, toast } = await retryThenMove(page);
      const retry = toast.getByRole("button", { name: "Retry" });
      if (how === "a double click") await retry.dblclick();
      else {
        await retry.focus();
        await page.keyboard.press("Enter");
        await page.keyboard.press("Enter");
      }
      await expect.poll(() => sent.apply).toBe(2);
      await page.clock.runFor(1_000);
      expect(sent.order).toBe(1);
    });
  }

  test("a success waits for a refusal and then keeps its Undo", async ({ page }) => {
    const { hidden, toast } = await refuseThenHide(page);
    await page.clock.runFor(5_000);
    await expect(toast).toHaveText("Merge refused");
    await page.clock.runFor(5_500);
    await expect(toast).toContainText("Travel hidden");
    await page.clock.runFor(8_000);
    await expect(toast).toContainText("Travel hidden");
    await toast.getByRole("button", { name: "Undo" }).press("Enter");
    await expect.poll(() => hidden).toEqual([true, false]);
  });

  test("the undo shortcut waits for the Undo toast to show", async ({ page }) => {
    const { hidden, toast } = await refuseThenHide(page);
    await page.keyboard.press("Control+z");
    await page.clock.runFor(10_500);
    await expect(toast).toContainText("Travel hidden");
    expect(hidden).toEqual([true]);
    await page.keyboard.press("Control+z");
    await expect.poll(() => hidden).toEqual([true, false]);
  });

  test("the undo shortcut works the moment the Undo toast shows", async ({ page }) => {
    const { hidden } = await refuseThenHide(page);
    // Presses in the same task turn that puts the toast on screen, sooner than a test runner can.
    await page.evaluate(() => {
      const watch = new MutationObserver(() => {
        if (!document.querySelector(".toast")?.textContent?.includes("Travel hidden")) return;
        watch.disconnect();
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true }));
      });
      watch.observe(document.body, { subtree: true, childList: true, characterData: true });
    });
    await page.clock.runFor(10_500);
    await expect.poll(() => hidden).toEqual([true, false]);
  });
};
