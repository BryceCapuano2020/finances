import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";
import { openLive } from "./liveApi.ts";

const banks = (page: Page) => page.locator(".brow.revoked");
const removeIn = (page: Page, index: number) =>
  banks(page).nth(index).getByRole("button", { name: "Remove" });
const goal = (page: Page, name: string) => page.getByRole("region", { name });
const panelDelete = (page: Page, name: string) =>
  page
    .getByRole("complementary", { name: `${name} details` })
    .getByRole("button", { name: "Delete" });
const openPanel = (page: Page, name: string) =>
  goal(page, name).getByRole("button", { name }).click();
const deleteGoal = async (page: Page, name: string) => {
  await openPanel(page, name);
  await panelDelete(page, name).click();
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
      await openDemo(page, "/settings/connections");
      await expect(banks(page)).toHaveCount(2);
      await clickTwiceInPlace(page, removeIn(page, 0), 60);
      await page.getByRole("button", { name: "Undo" }).click();
      await expect(banks(page)).toHaveCount(2);
    });

    test("removing two banks in a row shares one toast and Undo restores both", async ({
      page,
    }) => {
      await openDemo(page, "/settings/connections");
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
      await openDemo(page, "/settings/connections");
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
      await openDemo(page, "/settings/connections");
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
      await removeIn(page, 0).click();
      await removeIn(page, 0).click();
      await page.mouse.move(0, 0);
      await page.clock.fastForward(9000);
      expect(deletes).toHaveLength(0);
      await page.clock.fastForward(2000);
      await expect.poll(() => deletes.length).toBe(2);
      await expect(banks(page)).toHaveCount(0);
    });

    test("two slow clicks on the same Delete spot remove one goal and Undo restores it", async ({
      page,
    }) => {
      await openDemo(page, "/plan/goals");
      await openPanel(page, "Emergency fund");
      await clickTwiceInPlace(page, panelDelete(page, "Emergency fund"), 800);
      await page.evaluate(() => {
        window.location.hash = "#/plan/goals";
      });
      await expect(page.locator(".cards > *")).toHaveCount(3);
      await expect(page.locator(".toast")).toContainText("Deleted Emergency fund");
      await page.getByRole("button", { name: "Undo" }).click();
      await expect(page.locator(".cards > *")).toHaveCount(4);
      await expect(goal(page, "Emergency fund")).toBeVisible();
      await expect(goal(page, "Trip fund")).toBeVisible();
    });

    test("deleting two goals shares one toast and Undo restores both in place", async ({
      page,
    }) => {
      await openDemo(page, "/plan/goals");
      await deleteGoal(page, "Emergency fund");
      await page.waitForTimeout(800);
      await deleteGoal(page, "Trip fund");
      await expect(page.locator(".toast")).toHaveCount(1);
      await expect(page.locator(".toast")).toContainText("2 removed");
      await page.getByRole("button", { name: "Undo" }).click();
      const names = await page
        .locator(".cards > *")
        .evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
      expect(names).toEqual(["Emergency fund", "Trip fund", "Down payment", "New laptop"]);
    });

    test("plain z never undoes and Cmd or Ctrl+Z does", async ({ page }) => {
      await openDemo(page, "/plan/goals");
      await deleteGoal(page, "Trip fund");
      await page.keyboard.press("z");
      await expect(goal(page, "Trip fund")).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
      await page.keyboard.press("Shift+z");
      await expect(goal(page, "Trip fund")).toHaveCount(0);
      await page.keyboard.press("ControlOrMeta+z");
      await expect(goal(page, "Trip fund")).toBeVisible();
    });

    test("typing or pressing Cmd+Z inside an input never undoes", async ({ page }) => {
      await openDemo(page, "/plan/goals");
      await deleteGoal(page, "Trip fund");
      await page.getByRole("button", { name: "Add goal" }).click();
      const name = page.locator(".drawer").getByRole("textbox").first();
      await name.focus();
      await page.keyboard.type("zz");
      await page.keyboard.press("ControlOrMeta+z");
      await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
      await expect(goal(page, "Trip fund")).toHaveCount(0);
    });
  });
}
