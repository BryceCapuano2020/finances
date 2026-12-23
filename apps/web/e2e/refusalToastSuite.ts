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

export const refusalToastSuite = () => {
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

  test("the undo shortcut reaches a success that is waiting", async ({ page }) => {
    const { hidden, toast } = await refuseThenHide(page);
    await page.keyboard.press("Control+z");
    await expect.poll(() => hidden).toEqual([true, false]);
    await expect(toast).toHaveText("Merge refused");
  });
};
