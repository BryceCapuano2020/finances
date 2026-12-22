import { expect, type Page, test } from "@playwright/test";
import { flexibleRowSums, goTo, openDemo } from "./helpers.ts";

const JAN = "/budget?p=month:2027-01-01";
const group = (page: Page, name: string) => page.locator(`section.card[aria-label="${name}"]`);
const row = (page: Page, name: string, category: string) =>
  group(page, name).locator("tbody tr").filter({ hasText: category });
const view = (page: Page, name: "Against plan" | "Against avg month") =>
  page.getByRole("button", { name, exact: true }).click();
const flexibleTile = (page: Page) =>
  page
    .locator('section[aria-label="Budget pace"] .tile')
    .filter({ has: page.locator(".label", { hasText: /^Flexible$/ }) });
const money = (text: string) => text.replace(/[^0-9]/g, "");
const rowSwitch = (page: Page, category: string) =>
  page.getByRole("switch", { name: `Include ${category}` });
const flip = (page: Page, category: string) =>
  page
    .locator("label.switch")
    .filter({ has: rowSwitch(page, category) })
    .click();

test("Overview and Plan show the same chip and the Plan rows add up to it within half a dollar a row (check 8)", async ({
  page,
}) => {
  await openDemo(page, "/spending");
  const hero = page.locator('section[aria-label="Spending pace"]');
  const overviewAverage = (await hero.innerText()).match(/Avg month\s*\$([\d,]+)/)?.[1] ?? "";
  // The gap shows in the Against view now that the strip has no chip.
  await hero.getByRole("button", { name: "Customize" }).click();
  await page.getByRole("radio", { name: "Difference only", exact: true }).check();
  const overviewChip = money(
    (await hero.locator(".hero-number").innerText()).replace(/^[-+\u2212]/, ""),
  );
  await goTo(page, "/budget");
  const chip = flexibleTile(page).locator(".compare-chip > span[aria-hidden]");
  await expect(chip).toBeVisible();
  const planChip = money(await chip.innerText());
  const sums = await flexibleRowSums(page);
  const planDrift = Math.abs(Math.round((sums.spent - sums.avg) / 100));
  const rows = await page.locator('section.card[aria-label="Flexible"] tbody tr').count();
  expect(overviewAverage).not.toBe("");
  expect(Math.abs(planDrift - Number(planChip.replace(/,/g, "")))).toBeLessThanOrEqual(rows);
  expect(planChip).toBe(overviewChip);
});

test("Overview Against and the Plan chip name the figure they compare against", async ({
  page,
}) => {
  await openDemo(page, "/spending");
  await page.getByRole("button", { name: "Customize" }).click();
  await page.getByRole("radio", { name: "Difference only", exact: true }).check();
  await expect(page.locator(".hero-lead .label")).toContainText("Against avg month");
  await goTo(page, "/budget");
  await expect(page.locator('section[aria-label="Budget pace"] .compare-chip .sr')).toContainText(
    "versus avg month by today",
  );
});

test("a $0 Rent plan keeps the Rent payment in Bills paid", async ({ page }) => {
  await openDemo(page, "/budget");
  await view(page, "Against plan");
  const aside = group(page, "Bills").locator(".card-head .aside");
  const before = await aside.innerText();
  await row(page, "Bills", "Rent")
    .getByRole("button", { name: /plan for Rent/ })
    .click();
  await page.keyboard.type("0");
  await page.keyboard.press("Enter");
  await expect(
    row(page, "Bills", "Rent").getByRole("button", { name: /plan for Rent/ }),
  ).toHaveText("Set");
  expect(await aside.innerText()).toBe(before);
});

test("Turn off keeps a row in place, shown off, until Done", async ({ page }) => {
  await openDemo(page, "/budget");
  await page.getByRole("button", { name: "Choose categories", exact: true }).click();
  const names = async () => group(page, "Flexible").locator("tbody tr th").allInnerTexts();
  const before = await names();
  await flip(page, "Groceries");
  await expect(rowSwitch(page, "Groceries")).not.toBeChecked();
  expect(await names()).toEqual(before);
  await flip(page, "Groceries");
  await expect(rowSwitch(page, "Groceries")).toBeChecked();
  await flip(page, "Groceries");
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await expect(row(page, "Flexible", "Groceries")).toHaveCount(0);
  await expect(page.locator("section.card", { hasText: "Turned off" })).toContainText("Groceries");
});

test("Save budget returns focus to the first plan cell", async ({ page }) => {
  await openDemo(page, JAN);
  await view(page, "Against plan");
  await page.getByRole("button", { name: "Suggest a budget" }).click();
  await page.getByRole("button", { name: "Save budget" }).click();
  await expect(page.getByText("Suggested budget")).toHaveCount(0);
  await expect(
    group(page, "Flexible")
      .getByRole("button", { name: /plan for/ })
      .first(),
  ).toBeFocused();
});

test("Save budget returns focus to a plan cell in the average view too", async ({ page }) => {
  await openDemo(page, JAN);
  await page.getByRole("button", { name: "Suggest a budget" }).click();
  await page.getByRole("button", { name: "Save budget" }).click();
  await expect(page.getByText("Suggested budget")).toHaveCount(0);
  await expect(page.locator(":focus")).toHaveAttribute("aria-label", /plan for/);
});

test("Suggest a budget hides once any plan exists", async ({ page }) => {
  await openDemo(page, JAN);
  await view(page, "Against plan");
  await expect(page.getByRole("button", { name: "Suggest a budget" })).toBeVisible();
  await row(page, "Unplanned", "Restaurants")
    .getByRole("button", { name: /plan for Restaurants/ })
    .click();
  await page.keyboard.type("300");
  await page.keyboard.press("Enter");
  await expect(
    row(page, "Flexible", "Restaurants").getByRole("button", { name: /plan for Restaurants/ }),
  ).toHaveText("$300");
  await expect(page.getByRole("button", { name: "Suggest a budget" })).toHaveCount(0);
});

test("the Gym charge date matches its stream", async ({ page }) => {
  await openDemo(page, "/budget");
  await expect(row(page, "Bills", "Gym").locator("td").nth(1)).toHaveText("Dec 3");
});

for (const [width, height] of [
  [1440, 900],
  [1024, 768],
  [375, 812],
]) {
  test(`Wealth chart labels stay inside the svg at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width: width ?? 1440, height: height ?? 900 });
    await openDemo(page, "/wealth");
    const svg = page.locator('[aria-label="Net worth"] .hchart svg').first();
    await expect(svg.locator("text").first()).toBeVisible();
    for (const range of ["1M", "3M", "6M", "YTD", "1Y", "ALL"]) {
      await page
        .locator('[aria-label="Net worth"]')
        .getByRole("button", { name: range, exact: true })
        .click();
      const outside = await svg.evaluate((el) => {
        const frame = el.getBoundingClientRect();
        return [...el.querySelectorAll("text")]
          .map((t) => ({ text: t.textContent, box: t.getBoundingClientRect() }))
          .filter(
            ({ box }) =>
              box.width > 0 &&
              (box.left < frame.left - 0.5 ||
                box.right > frame.right + 0.5 ||
                box.top < frame.top - 0.5 ||
                box.bottom > frame.bottom + 0.5),
          )
          .map(({ text }) => text);
      });
      expect(outside, range).toEqual([]);
    }
  });
}
