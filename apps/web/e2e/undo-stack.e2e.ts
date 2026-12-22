import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";
import { openLive } from "./liveApi.ts";

const banks = (page: Page) => page.locator(".brow.revoked");
const removeIn = (page: Page, index: number) =>
  banks(page).nth(index).getByRole("button", { name: "Remove" });
const rule = (page: Page, id: string) => page.locator(`[data-rule='${id}']`);
const ruleIds = (page: Page) =>
  page.locator("[data-rule]").evaluateAll((els) => els.map((e) => e.getAttribute("data-rule")));
const editorDelete = (page: Page) =>
  page
    .getByRole("complementary", { name: "Edit rule" })
    .getByRole("button", { name: "Delete rule" });
const openRule = (page: Page, id: string) => rule(page, id).locator(".rule-when").click();
const deleteRule = async (page: Page, id: string) => {
  await openRule(page, id);
  await editorDelete(page).click();
};

// The Duplicates section loads after the heading and pushes the banks down when it lands, so wait
// for it before measuring or aiming at a bank row.
const openBanks = async (page: Page) => {
  await openDemo(page, "/settings/connections");
  await expect(page.getByRole("region", { name: "Duplicates" })).toBeVisible();
};

const clickTwiceInPlace = async (page: Page, target: ReturnType<Page["locator"]>, gap: number) => {
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  if (!box) throw new Error("no box");
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.click(x, y);
  await page.waitForTimeout(gap);
  await page.mouse.click(x, y);
};

for (const size of [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
  { width: 375, height: 812 },
]) {
  test.describe(`undo stack at ${size.width}`, () => {
    test.use({ viewport: size });

    test("two quick clicks on the same Remove spot delete one bank and Undo restores it", async ({
      page,
    }) => {
      await openBanks(page);
      await expect(banks(page)).toHaveCount(2);
      await clickTwiceInPlace(page, removeIn(page, 0), 60);
      await expect(banks(page)).toHaveCount(1);
      await page.getByRole("button", { name: "Undo" }).click();
      await expect(banks(page)).toHaveCount(2);
    });

    test("removing two banks in a row shares one toast and Undo restores both", async ({
      page,
    }) => {
      await openBanks(page);
      await removeIn(page, 0).click();
      await removeIn(page, 0).click();
      await expect(page.locator(".toast")).toHaveCount(1);
      await expect(page.locator(".toast")).toContainText("2 removed");
      await page.mouse.move(0, 0);
      await expect(banks(page)).toHaveCount(0);
      await page.getByRole("button", { name: "Undo" }).click();
      await expect(banks(page)).toHaveCount(2);
    });

    test("a removed bank keeps its space while the pointer stays on the list", async ({ page }) => {
      await openBanks(page);
      const top = (row: ReturnType<typeof banks>) =>
        row.evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
      const before = await top(banks(page).nth(1));
      await removeIn(page, 0).click();
      await expect(banks(page)).toHaveCount(1);
      expect(Math.abs((await top(banks(page).first())) - before)).toBeLessThan(2);
      await page.mouse.move(0, 0);
      await expect.poll(async () => (await top(banks(page).first())) < before - 20).toBe(true);
    });

    test("focus stays on a Remove button after a removal", async ({ page }) => {
      await openBanks(page);
      await removeIn(page, 0).focus();
      await page.keyboard.press("Enter");
      await expect(page.locator("main").locator(":focus")).toHaveAccessibleName("Remove");
    });

    test("nothing is deleted on the server until the toast expires", async ({ page }) => {
      const deletes: string[] = [];
      await openLive(page, "/settings/connections");
      await page.route("**/api/plaid/items/*", async (r) => {
        if (r.request().method() === "DELETE") deletes.push(r.request().url());
        await r.fulfill({ status: 200, contentType: "application/json", body: "{}" });
      });
      await expect(banks(page)).toHaveCount(2);
      // Stop the fake clock, so only fastForward spends the toast's time however slow the clicks are.
      await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 60_000);
      await removeIn(page, 0).click();
      await removeIn(page, 0).click();
      await page.mouse.move(0, 0);
      await page.clock.fastForward(9000);
      expect(deletes).toHaveLength(0);
      await page.clock.fastForward(2000);
      await expect.poll(() => deletes.length).toBe(2);
      await expect(banks(page)).toHaveCount(0);
    });

    test("two slow clicks on the same Delete spot remove one rule and Undo restores it", async ({
      page,
    }) => {
      await openDemo(page, "/settings/rules");
      const before = await ruleIds(page);
      await openRule(page, "rule2");
      await clickTwiceInPlace(page, editorDelete(page), 800);
      await expect.poll(() => ruleIds(page)).toEqual(before.filter((id) => id !== "rule2"));
      await expect(page.locator(".toast")).toContainText("Rule deleted");
      await page.getByRole("button", { name: "Undo" }).click();
      await expect.poll(() => ruleIds(page)).toEqual(before);
    });

    test("deleting two rules in a row keeps one toast and Undo restores the last in place", async ({
      page,
    }) => {
      await openDemo(page, "/settings/rules");
      const before = await ruleIds(page);
      await deleteRule(page, "rule2");
      await page.waitForTimeout(800);
      await deleteRule(page, "rule3");
      await expect(page.locator(".toast")).toHaveCount(1);
      await page.getByRole("button", { name: "Undo" }).click();
      await expect.poll(() => ruleIds(page)).toEqual(before.filter((id) => id !== "rule2"));
    });

    test("plain z never undoes and Cmd or Ctrl+Z does", async ({ page }) => {
      await openDemo(page, "/settings/rules");
      await deleteRule(page, "rule2");
      await page.keyboard.press("z");
      await expect(rule(page, "rule2")).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
      await page.keyboard.press("Shift+z");
      await expect(rule(page, "rule2")).toHaveCount(0);
      await page.keyboard.press("ControlOrMeta+z");
      await expect(rule(page, "rule2")).toBeVisible();
    });

    test("typing or pressing Cmd+Z inside an input never undoes", async ({ page }) => {
      await openDemo(page, "/settings/rules");
      await deleteRule(page, "rule2");
      await page.getByRole("button", { name: "New rule" }).click();
      const field = page.getByRole("complementary").getByRole("textbox").first();
      await field.focus();
      await page.keyboard.type("zz");
      await page.keyboard.press("ControlOrMeta+z");
      await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
      await expect(rule(page, "rule2")).toHaveCount(0);
    });
  });
}
