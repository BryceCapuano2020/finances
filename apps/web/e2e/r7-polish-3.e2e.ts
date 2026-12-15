import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const editor = (page: Page) => page.locator(".drawer");
const card = (page: Page, name: string) => page.getByRole("region", { name });

test.describe("goals third pass", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("the panel Saved matches the card for a goal at target", async ({ page }) => {
    await openDemo(page, "/plan/goals");
    await expect(card(page, "New laptop").locator(".value")).toHaveText("$3,000");
    await card(page, "New laptop").getByRole("button", { name: "New laptop" }).click();
    await expect(page.locator(".obj-figure .value")).toHaveText("$3,000");
  });

  test("the panel account list uses the row names", async ({ page }) => {
    await openDemo(page, "/plan/goals");
    await card(page, "Trip fund").getByRole("button", { name: "Trip fund" }).click();
    const row = page.locator("[data-prop='Accounts']");
    await row.getByRole("button", { name: "Edit accounts" }).click();
    await expect(row.getByRole("checkbox", { name: "Checking 1001" })).toBeVisible();
    await expect(row.getByRole("checkbox", { name: /Example Bank/ })).toHaveCount(0);
  });

  test("Escape on an in-place edit cancels it without a toast and keeps the panel open", async ({
    page,
  }) => {
    await openDemo(page, "/plan/goals");
    await card(page, "Trip fund").getByRole("button", { name: "Trip fund" }).click();
    const name = page.locator(".obj-head [data-prop='Name']");
    await name.getByRole("button", { name: "Edit name" }).click();
    await name.getByRole("textbox", { name: "name" }).fill("Trip fund 2");
    await page.keyboard.press("Escape");
    await expect(name.getByRole("textbox")).toHaveCount(0);
    await expect(name).toContainText("Trip fund");
    await expect(name).not.toContainText("Trip fund 2");
    await expect(page.getByRole("complementary", { name: "Trip fund details" })).toBeVisible();
    await expect(page.locator(".toast")).toHaveCount(0);
  });

  test("Escape on an unchanged goal closes the panel with no toast", async ({ page }) => {
    await openDemo(page, "/plan/goals");
    await card(page, "Trip fund").getByRole("button", { name: "Trip fund" }).click();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("complementary", { name: "Trip fund details" })).toHaveCount(0);
    await expect(page.locator(".toast")).toHaveCount(0);
  });
});

test.describe("categories third pass", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("group suggestions are alphabetical", async ({ page }) => {
    await openDemo(page, "/settings/categories");
    await page.getByRole("button", { name: /^Add category/ }).click();
    await editor(page).getByRole("combobox", { name: "Group" }).focus();
    const names = await page.getByLabel("Suggested groups").getByRole("option").allInnerTexts();
    expect(names.length).toBeGreaterThan(2);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
  });

  test("a category with no merge target hides the Merge section", async ({ page }) => {
    await openDemo(page, "/settings/categories");
    await page
      .getByRole("button", { name: /Paychecks/ })
      .first()
      .click();
    await expect(editor(page).getByLabel("Name")).toHaveValue("Paychecks");
    await expect(editor(page).getByText("Merge into")).toHaveCount(0);
    await expect(editor(page).getByRole("button", { name: "Merge", exact: true })).toHaveCount(0);
  });
});

const sizes = [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
  { width: 375, height: 812 },
];

for (const size of sizes) {
  test.describe(`wealth third pass at ${size.width}`, () => {
    test.use({ viewport: size });

    test("end labels stay inside the chart box", async ({ page }) => {
      await openDemo(page, "/wealth");
      for (const chart of ["Net worth", "Investment performance"]) {
        const box = page.locator(`[aria-label="${chart}"] .hchart`);
        await box.scrollIntoViewIfNeeded();
        const outer = await box.boundingBox();
        const texts = box.locator(".hchart-end text");
        const n = await texts.count();
        expect(n).toBeGreaterThan(0);
        for (let i = 0; i < n; i++) {
          const b = await texts.nth(i).boundingBox();
          expect(b?.x).toBeGreaterThanOrEqual(outer?.x ?? 0);
          expect((b?.x ?? 0) + (b?.width ?? 0)).toBeLessThanOrEqual(
            (outer?.x ?? 0) + (outer?.width ?? 0) + 0.5,
          );
        }
      }
    });
  });
}

test.describe("benchmark starts at the portfolio", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  const ends = async (page: Page) => {
    const tags = page.locator('[aria-label="Investment performance"] .hchart-end-value');
    return tags.allTextContents();
  };

  test("SPY matches Portfolio at the start of every range and ends differently", async ({
    page,
  }) => {
    const starts = () =>
      page.evaluate(() => {
        const section = document.querySelector('[aria-label="Investment performance"]');
        const paths = section?.querySelectorAll("path.hchart-reference, path.hchart-line");
        return [...(paths ?? [])].map((p) => (p.getAttribute("d") ?? "").split(/[ML]/)[1] ?? "");
      });
    const sameStart = async () => {
      const [spy, portfolio] = await starts();
      return Boolean(spy) && spy === portfolio;
    };
    await page.goto("/?demo#/wealth");
    await page.locator("main h1").waitFor();
    await page.getByRole("button", { name: "1Y", exact: true }).first().click();
    await expect.poll(sameStart).toBe(true);
    const oneYear = await ends(page);
    await page.getByRole("button", { name: "3Y", exact: true }).first().click();
    await expect.poll(() => ends(page)).not.toEqual(oneYear);
    await expect.poll(sameStart).toBe(true);
  });
});
