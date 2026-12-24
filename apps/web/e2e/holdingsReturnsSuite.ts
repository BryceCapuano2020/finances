import { expect, type Locator, type Page, test } from "@playwright/test";
import { openFromWealth, panel } from "./accountPageSuite.ts";
import { openDemo } from "./helpers.ts";

const main = (page: Page) => page.locator(".route-slot:not(.route-ghost)");
const performance = (page: Page) => page.locator('section[aria-label="Investment performance"]');
const returns = (page: Page) => main(page).locator('section[aria-label="Returns"]');

const cents = async (of: Locator) =>
  (await of.evaluateAll((els) => els.map((el) => Number(el.getAttribute("data-cents"))))).reduce(
    (sum, c) => sum + c,
    0,
  );

const expectFits = async (page: Page, rows: Locator) => {
  const wide = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(wide).toBeLessThanOrEqual(0);
  const clipped = await rows.evaluateAll(
    (els) => els.filter((el) => el.scrollWidth > el.clientWidth + 1).length,
  );
  expect(clipped).toBe(0);
};

export const defineHoldingsReturnsTests = () => {
  test("the panel lists holdings and leaves returns to the page", async ({ page }) => {
    await openFromWealth(page, "ira");
    const section = panel(page).locator('section[aria-label="Holdings"]');
    await expect(section.locator("[data-row=cash-other]")).toContainText("Cash and other");
    await expect(section.locator("li").last()).toHaveAttribute("data-row", "cash-other");
    await expect(section.locator("[data-holding]").first()).toContainText("shares");
    await expect(section.locator("[data-gain]").first()).toBeVisible();
    await expect(panel(page).locator('section[aria-label="Returns"]')).toHaveCount(0);
  });

  test("the account page splits value change into two parts that add up", async ({ page }) => {
    await openDemo(page, "/wealth/account/brokerage");
    const section = returns(page);
    for (const range of ["1Y", "3Y", "ALL"]) {
      await section.getByRole("button", { name: range }).click();
      await expect(section.getByRole("button", { name: range })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      await expect
        .poll(async () => {
          const of = (name: string) => cents(section.locator(`[data-figure=${name}]`));
          return (
            (await of("value-change")) -
            (await of("market-change")) -
            (await of("net-contributions"))
          );
        })
        .toBe(0);
    }
  });

  test("Wealth account rows add up to the tiles above them", async ({ page }) => {
    await openDemo(page, "/wealth");
    const section = performance(page);
    await section.scrollIntoViewIfNeeded();
    const tile = section.locator("div[data-figure=market-change]");
    const rows = section.locator("[data-return-row]");
    await expect(rows).toHaveCount(2);
    await expect(tile).toBeVisible();
    for (const range of ["1Y", "3Y", "ALL"]) {
      if (range !== "1Y") await section.getByRole("button", { name: range }).click();
      await expect
        .poll(
          async () =>
            (await cents(rows.locator("[data-figure=market-change]"))) - (await cents(tile)),
        )
        .toBe(0);
    }
    await rows.first().getByRole("link").click();
    await expect(panel(page)).toBeVisible();
  });

  for (const width of [1440, 390])
    test(`holdings, returns and by account fit at ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await openDemo(page, "/wealth/account/ira");
      await expect(returns(page)).toBeVisible();
      await expectFits(page, main(page).locator("[data-holding], [data-row], [data-figure]"));
      await openDemo(page, "/wealth");
      await performance(page).scrollIntoViewIfNeeded();
      await expect(performance(page).locator("[data-return-row]")).toHaveCount(2);
      await expectFits(page, performance(page).locator("[data-return-row], [data-figure]"));
    });
};
