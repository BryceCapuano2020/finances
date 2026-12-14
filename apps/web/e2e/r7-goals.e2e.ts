import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const card = (page: Page, name: string) => page.getByRole("region", { name });
const edit = (page: Page, name: string) => card(page, name).getByRole("button", { name: "Edit" });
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

    test("double-clicking Delete removes one goal", async ({ page }) => {
      await card(page, "Emergency fund").getByRole("button", { name: "Delete" }).dblclick();
      await expect(card(page, "Emergency fund")).toHaveCount(0);
      await page.mouse.move(0, 0);
      expect(await names(page)).toHaveLength(3);
    });

    test("undo returns a deleted goal to its place", async ({ page }) => {
      await card(page, "Trip fund").getByRole("button", { name: "Delete" }).click();
      await page.getByRole("button", { name: "Undo" }).click();
      await expect(card(page, "Trip fund")).toBeVisible();
      expect(await names(page)).toEqual([
        "Emergency fund",
        "Trip fund",
        "Down payment",
        "New laptop",
      ]);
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

    test("a trailing dot is accepted and a linked account ignores the manual value", async ({
      page,
    }) => {
      await edit(page, "Down payment").click();
      const form = page.locator(".drawer");
      await form.getByLabel("Saved so far").fill("");
      await form.getByLabel("Saved so far").pressSequentially("12.");
      await form.getByRole("checkbox", { name: "Checking 1001" }).check();
      await form.getByRole("button", { name: "Save" }).click();
      const trip = card(page, "Down payment");
      await expect(trip.getByRole("button", { name: "Edit" })).toBeVisible();
      await expect(trip).toContainText("$14,800");
    });

    test("an account backs one goal", async ({ page }) => {
      await edit(page, "Emergency fund").click();
      await page.locator(".drawer").getByRole("checkbox", { name: "Checking 1001" }).check();
      await page.locator(".drawer").getByRole("button", { name: "Save" }).click();
      await edit(page, "Trip fund").click();
      const box = page.locator(".drawer").getByRole("checkbox", { name: "Checking 1001" });
      await expect(box).toBeDisabled();
      await expect(page.locator(".drawer")).toContainText("Emergency fund");
    });

    test("a goal past its target shows the target as saved", async ({ page }) => {
      const laptop = card(page, "New laptop");
      await expect(laptop).toContainText("$3,000");
      await expect(laptop).not.toContainText("$42,000");
    });

    test("opening an editor leaves neighbours at their own height", async ({ page }) => {
      const before = await card(page, "Down payment").boundingBox();
      await edit(page, "Trip fund").click();
      const after = await card(page, "Down payment").boundingBox();
      expect(after?.height ?? 0).toBeLessThanOrEqual((before?.height ?? 0) + 1);
      const buttons = await card(page, "Down payment")
        .getByRole("button", { name: "Delete" })
        .boundingBox();
      expect((buttons?.y ?? 0) - (after?.y ?? 0)).toBeLessThan(400);
    });

    test("another Edit and Add goal are off while a form is open", async ({ page }) => {
      await edit(page, "Trip fund").click();
      await expect(edit(page, "Down payment")).toBeDisabled();
      await expect(page.getByRole("button", { name: "Add goal" })).toBeDisabled();
    });

    test("Escape closes the editor and returns focus to Edit", async ({ page }) => {
      await edit(page, "Trip fund").click();
      await expect(page.locator(".drawer").getByLabel("Name")).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(page.locator(".drawer")).toHaveCount(0);
      await expect(edit(page, "Trip fund")).toBeFocused();
    });

    test("Add goal puts focus in Name, in view, and Cancel returns focus", async ({ page }) => {
      const form = await addDraft(page);
      await expect(form.getByLabel("Name")).toBeFocused();
      await expect(form.getByLabel("Name")).toBeInViewport();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("button", { name: "Add goal" })).toBeFocused();
    });

    test("Save returns focus to the card Edit button", async ({ page }) => {
      await edit(page, "Trip fund").click();
      await page.locator(".drawer").getByRole("button", { name: "Save" }).click();
      await expect(edit(page, "Trip fund")).toBeFocused();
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

    test("Late is not red and Edit lines up with the card text", async ({ page }) => {
      await edit(page, "Trip fund").click();
      await page.locator(".drawer").getByLabel("Target date").selectOption("2031-01");
      await page.locator(".drawer").getByRole("button", { name: "Save" }).click();
      const trip = card(page, "Trip fund");
      const chip = trip.getByText("Late");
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
      const heading = await trip.locator("h2").boundingBox();
      const label = await trip.getByRole("button", { name: "Edit" }).evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return range.getBoundingClientRect().x;
      });
      expect(Math.abs(label - (heading?.x ?? 0))).toBeLessThan(14);
    });
  });
}
