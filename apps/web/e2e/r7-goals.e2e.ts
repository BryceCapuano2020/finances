import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const card = (page: Page, name: string) => page.getByRole("region", { name });
const open = (page: Page, name: string) => card(page, name).getByRole("button", { name });
const panelOf = (page: Page, name: string) =>
  page.getByRole("complementary", { name: `${name} details` });
const removeFromPanel = async (page: Page, name: string) => {
  await open(page, name).click();
  await panelOf(page, name).getByRole("button", { name: "Delete" }).click();
};
const names = (page: Page) =>
  page.locator(".cards > *").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));

const addDraft = async (page: Page) => {
  await page.getByRole("button", { name: "Add goal" }).click();
  return page.locator(".drawer");
};

for (const size of [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
  { width: 375, height: 812 },
]) {
  test.describe(`r7 goals at ${size.width}`, () => {
    test.use({ viewport: size });

    test.beforeEach(async ({ page }) => {
      await openDemo(page, "/plan/goals");
    });

    test("deleting from the panel removes one goal", async ({ page }) => {
      await removeFromPanel(page, "Emergency fund");
      await expect(card(page, "Emergency fund")).toHaveCount(0);
      await page.mouse.move(0, 0);
      expect(await names(page)).toHaveLength(3);
    });

    test("undo returns a deleted goal", async ({ page }) => {
      await removeFromPanel(page, "Trip fund");
      await page.getByRole("button", { name: "Undo" }).click();
      await expect(card(page, "Trip fund")).toBeVisible();
      expect(await names(page)).toHaveLength(4);
    });

    test("the caret stays where the user typed", async ({ page }) => {
      const form = await addDraft(page);
      const target = form.getByLabel("Target", { exact: true });
      await target.fill("");
      await target.pressSequentially("1500");
      await expect(target).toHaveValue("$1,500");
      await target.evaluate((el: HTMLInputElement) => el.setSelectionRange(4, 4));
      await page.keyboard.type("7");
      await expect(target).toHaveValue("$15,700");
      expect(await target.evaluate((el: HTMLInputElement) => el.selectionStart)).toBe(5);
      await target.evaluate((el: HTMLInputElement) => el.setSelectionRange(4, 4));
      await page.keyboard.press("Backspace");
      await expect(target).toHaveValue("$15,700");
      expect(await target.evaluate((el: HTMLInputElement) => el.selectionStart)).toBe(3);
      await page.keyboard.press("Delete");
      await expect(target).toHaveValue("$15,700");
      expect(await target.evaluate((el: HTMLInputElement) => el.selectionStart)).toBe(4);
    });

    test("a zero target shows an error and does not save", async ({ page }) => {
      const form = await addDraft(page);
      await form.getByLabel("Name").fill("Bike");
      await form.getByLabel("Target", { exact: true }).fill("0");
      await form.getByRole("button", { name: "Save" }).click();
      await expect(form.getByText("Above $0")).toBeVisible();
      await expect(form.locator("input[aria-invalid]")).toHaveCount(1);
      await expect(card(page, "Bike")).toHaveCount(0);
    });

    test("an empty form names each missing field", async ({ page }) => {
      const form = await addDraft(page);
      await expect(form.getByRole("button", { name: "Save" })).toBeEnabled();
      await form.getByRole("button", { name: "Save" }).click();
      await expect(form.getByText("Required")).toBeVisible();
      await expect(form.getByText("Above $0")).toBeVisible();
    });

    test("amounts stop at nine digits and never project past 100 years", async ({ page }) => {
      const form = await addDraft(page);
      await form.getByLabel("Name").fill("Big");
      await form.getByLabel("Target", { exact: true }).pressSequentially("99999999999999999999");
      await expect(form.getByLabel("Target", { exact: true })).toHaveValue("$999,999,999");
      await form.getByLabel("Monthly").pressSequentially("0.01");
      await form.getByRole("button", { name: "Save" }).click();
      await expect(form.getByText("Too large")).toBeVisible();
      await form.getByLabel("Target", { exact: true }).fill("");
      await form.getByLabel("Target", { exact: true }).pressSequentially("10000000");
      await form.getByRole("button", { name: "Save" }).click();
      const saved = card(page, "Big");
      await expect(saved).toContainText("$10,000,000");
      await expect(saved).toContainText("$0.01 a month");
      await expect(saved.getByText("Projected")).toHaveCount(0);
    });

    test("linking an account sets saved from its balance", async ({ page }) => {
      await open(page, "Down payment").click();
      const row = page.locator("[data-prop='Accounts']");
      await row.getByRole("button", { name: "Edit accounts" }).click();
      await row.getByRole("checkbox", { name: "Checking 1001" }).check();
      await row.getByRole("button", { name: "Save accounts" }).click();
      await page.keyboard.press("Escape");
      await expect(card(page, "Down payment")).toContainText("$14,800");
    });

    test("an account backs one goal", async ({ page }) => {
      await open(page, "Emergency fund").click();
      const first = page.locator("[data-prop='Accounts']");
      await first.getByRole("button", { name: "Edit accounts" }).click();
      await first.getByRole("checkbox", { name: "Checking 1001" }).check();
      await first.getByRole("button", { name: "Save accounts" }).click();
      await page.keyboard.press("Escape");
      await open(page, "Trip fund").click();
      const row = page.locator("[data-prop='Accounts']");
      await row.getByRole("button", { name: "Edit accounts" }).click();
      await expect(row.getByRole("checkbox", { name: "Checking 1001" })).toBeDisabled();
      await expect(row).toContainText("Emergency fund");
    });

    test("a goal past its target shows the target as saved", async ({ page }) => {
      const laptop = card(page, "New laptop");
      await expect(laptop).toContainText("$3,000");
      await expect(laptop).not.toContainText("$42,000");
    });

    test("opening a goal panel leaves neighbours at their own height", async ({ page }) => {
      const before = await card(page, "Down payment").boundingBox();
      await open(page, "Trip fund").click();
      const after = await card(page, "Down payment").boundingBox();
      expect(after?.height ?? 0).toBeLessThanOrEqual((before?.height ?? 0) + 1);
    });

    test("Escape closes the panel and returns focus to the goal name", async ({ page }) => {
      await open(page, "Trip fund").click();
      await expect(panelOf(page, "Trip fund")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(panelOf(page, "Trip fund")).toHaveCount(0);
      await expect(open(page, "Trip fund")).toBeFocused();
    });

    test("Add goal puts focus in Name, in view, and Cancel returns focus", async ({ page }) => {
      const form = await addDraft(page);
      await expect(form.getByLabel("Name")).toBeFocused();
      await expect(form.getByLabel("Name")).toBeInViewport();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("button", { name: "Add goal" })).toBeFocused();
    });

    test("target date is one control with a No date choice", async ({ page }) => {
      const form = await addDraft(page);
      const date = form.getByLabel("Target date");
      expect(await date.evaluate((el) => el.tagName)).toBe("SELECT");
      await expect(date).toHaveValue("");
      await expect(date.locator("option").first()).toHaveText("No date");
    });

    test("a long unbroken name stays inside its card", async ({ page }) => {
      const form = await addDraft(page);
      await form.getByLabel("Name").fill("W".repeat(80));
      await form.getByLabel("Target", { exact: true }).fill("500");
      await form.getByRole("button", { name: "Save" }).click();
      const long = card(page, "W".repeat(80));
      const h2 = await long.locator("h2").boundingBox();
      const box = await long.boundingBox();
      expect((h2?.x ?? 0) + (h2?.width ?? 0)).toBeLessThanOrEqual(
        (box?.x ?? 0) + (box?.width ?? 0),
      );
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        size.width,
      );
    });

    test("Late is not red", async ({ page }) => {
      await open(page, "Trip fund").click();
      const row = page.locator("[data-prop='Target month']");
      await row.getByRole("button", { name: "Edit target month" }).click();
      await row.getByLabel("target month", { exact: true }).selectOption("2031-01");
      await row.getByRole("button", { name: "Save target month" }).click();
      await page.keyboard.press("Escape");
      const chip = card(page, "Trip fund").getByText("Late");
      await expect(chip).toBeVisible();
      const neg = await page.evaluate(() =>
        getComputedStyle(document.documentElement).getPropertyValue("--neg").trim(),
      );
      const color = await chip.evaluate((el) => getComputedStyle(el).color);
      expect(neg).not.toBe("");
      const probe = await page.evaluate((c) => {
        const el = document.createElement("i");
        el.style.color = c;
        document.body.append(el);
        const out = getComputedStyle(el).color;
        el.remove();
        return out;
      }, neg);
      expect(color).not.toBe(probe);
    });
  });
}
