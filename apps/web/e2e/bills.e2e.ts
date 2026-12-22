import { billView, DEMO_TODAY, demoSnapshot, formatDollars, monthOf } from "@finances/core";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { goTo, openDemo } from "./helpers.ts";

test.use({ reducedMotion: "reduce" });

const bills = (page: Page) => page.getByRole("region", { name: "Bills" });
const rent = billView(demoSnapshot(), monthOf(DEMO_TODAY), DEMO_TODAY, "rent");

test("a Bills row opens the bill with merchant, due date, status and payments", async ({
  page,
}) => {
  await openDemo(page, "/budget");
  await bills(page).locator('[data-open-bill="rent"]').click();
  const panel = page.getByRole("complementary", { name: "Rent bill" });
  await expect(panel).toBeVisible();
  await expect(panel.locator(".obj-figure .value")).toHaveText(
    formatDollars(rent?.shownCents ?? 0),
  );
  await expect(panel.locator(".obj-prop", { hasText: "Merchant" })).toContainText(
    rent?.payee ?? "",
  );
  await expect(panel.locator(`[data-bill-status="${rent?.status}"]`)).toBeVisible();
  await expect(panel.locator("[data-bill-payment]")).toHaveCount(rent?.payments.length ?? 0);
  await panel.locator("[data-bill-payment]").first().click();
  await expect(page).toHaveURL(/#\/spending\/transactions\?tx=/);
});

test("the bill sets its plan inline", async ({ page }) => {
  await openDemo(page, "/budget");
  await bills(page).locator('[data-open-bill="rent"]').click();
  const panel = page.getByRole("complementary", { name: "Rent bill" });
  await panel.getByRole("button", { name: /^(Edit|Set) plan for Rent/ }).click();
  const input = panel.getByRole("textbox", { name: /^Plan for Rent/ });
  await input.fill("2100");
  await input.press("Enter");
  await expect(panel.getByRole("button", { name: /^Edit plan for Rent/ })).toHaveText("$2,100");
});

test("the bill opens as a page and links to its category", async ({ page }) => {
  await openDemo(page, "/budget");
  await bills(page).locator('[data-open-bill="rent"]').click();
  await page.getByRole("link", { name: "Open as page" }).click();
  await expect(page).toHaveURL(/#\/budget\/bills\/rent/);
  await expect(page.locator(".obj-page h1")).toHaveText("Rent");
  const head = await page.locator(".obj-page .obj-head").boundingBox();
  const props = await page.locator(".obj-page .obj-props").boundingBox();
  expect(Math.abs((props?.x ?? 0) - (head?.x ?? 0))).toBeLessThan(2);
  expect(Math.abs((props?.width ?? 0) - (head?.width ?? 0))).toBeLessThan(2);
  await page.locator(".obj-page [data-open-category]").click();
  await expect(page).toHaveURL(/#\/spending\/category\/rent/);
  await expect(page.locator(".obj-page h1")).toHaveCount(1);
  await expect(page.locator(".obj-page [data-category-transactions]")).toBeVisible();
});

test("a calendar Due row opens its bill", async ({ page }) => {
  await openDemo(page, "/spending");
  await page.locator(".cal-day.future:has(.cal-bill)").first().click();
  await page.locator(".day-list [data-open-bill]").first().click();
  await expect(page.locator(".obj-panel [data-bill-status]")).toBeVisible();
});

test("Not a bill drops the bill from the Bills card, and Undo brings it back", async ({ page }) => {
  await openDemo(page, "/budget");
  const row = bills(page).locator('[data-open-bill="streaming"]');
  await row.click();
  await page.locator("[data-not-bill]").click();
  await expect(page.locator(".obj-panel")).toHaveCount(0);
  await expect(row).toHaveCount(0);
  await page.locator(".toast-action").click();
  await expect(row).toHaveCount(1);
});

test("Add bill makes a charge's merchant recurring at once", async ({ page }) => {
  await openDemo(page, "/spending/transactions");
  await goTo(page, "/spending/transactions?q=Metro%20Transit");
  await page
    .locator("[data-tx-id]", { hasText: "Metro Transit" })
    .first()
    .locator(".tx-main")
    .click();
  const add = page.locator("[data-add-bill]");
  await expect(add).toBeVisible();
  await add.click();
  await expect(page.locator(".toast")).toContainText("Bill added");
  await expect(add).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Recurring" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("a charge in a Flexible category added as a bill shows on the Bills card", async ({
  page,
}) => {
  await openDemo(page, "/spending/transactions");
  await goTo(page, "/spending/transactions?q=Metro%20Transit");
  await page
    .locator("[data-tx-id]", { hasText: "Metro Transit" })
    .first()
    .locator(".tx-main")
    .click();
  await page.locator("[data-add-bill]").click();
  await expect(page.locator(".toast")).toContainText("Bill added");
  await goTo(page, "/budget");
  const row = bills(page).locator("[data-marked-bill]", { hasText: "Metro Transit" });
  await expect(row).toHaveCount(1);
  const right = (cell: Locator) =>
    cell.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return range.getBoundingClientRect().right;
    });
  const planned = bills(page).locator(".plan-value:not([data-length])").first();
  expect(await right(row.locator(".plan-static"))).toBeCloseTo(await right(planned), 0);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(async () => (await right(row.locator(".plan-static"))) - (await right(planned)))
    .toBeCloseTo(0, 0);
  await page.setViewportSize({ width: 1280, height: 800 });
  await row.locator("[data-open-bill]").click();
  await expect(page.locator(".obj-panel [data-not-bill]")).toBeVisible();
  await page.locator(".obj-panel [data-not-bill]").click();
  await expect(row).toHaveCount(0);
});

test("every bill on the Bills card offers Not a bill", async ({ page }) => {
  await openDemo(page, "/budget");
  const links = bills(page).locator("[data-open-bill]");
  const count = await links.count();
  expect(count).toBeGreaterThan(0);
  for (let i = 0; i < count; i++) {
    await links.nth(i).click();
    await expect(page.locator(".obj-panel [data-not-bill]")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator(".obj-panel")).toHaveCount(0);
  }
});

test.describe("phone tap targets at 390", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  // Buttons draw a 44px hit area with a pseudo element, so measure what a tap reaches.
  const tall = async (target: Locator) => {
    await target.scrollIntoViewIfNeeded();
    const reach = await target.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      const lands = (dy: number) => {
        const hit = document.elementFromPoint(x, y + dy);
        return !!hit && el.contains(hit);
      };
      let up = 0;
      while (up < 60 && lands(-(up + 1))) up += 1;
      let down = 0;
      while (down < 60 && lands(down + 1)) down += 1;
      return up + down + 1;
    });
    expect(reach).toBeGreaterThanOrEqual(44);
  };

  test("Not a bill is at least 44px tall", async ({ page }) => {
    await openDemo(page, "/budget");
    await bills(page).locator('[data-open-bill="streaming"]').click();
    await tall(page.locator(".obj-panel [data-not-bill]"));
  });

  test("Add bill is at least 44px tall", async ({ page }) => {
    await openDemo(page, "/spending/transactions");
    await goTo(page, "/spending/transactions?q=Metro%20Transit");
    await page
      .locator("[data-tx-id]", { hasText: "Metro Transit" })
      .first()
      .locator(".tx-main")
      .click();
    await tall(page.locator("[data-add-bill]"));
  });

  test("a hand-marked bill row opens at least 44px tall", async ({ page }) => {
    await openDemo(page, "/spending/transactions");
    await goTo(page, "/spending/transactions?q=Metro%20Transit");
    await page
      .locator("[data-tx-id]", { hasText: "Metro Transit" })
      .first()
      .locator(".tx-main")
      .click();
    await page.locator("[data-add-bill]").click();
    await expect(page.locator(".toast")).toContainText("Bill added");
    await goTo(page, "/budget");
    await tall(bills(page).getByRole("link", { name: "Metro Transit" }));
  });
});

test("a bill with a cleared plan stays on Bills", async ({ page }) => {
  await openDemo(page, "/budget");
  const planned = bills(page).locator('[data-open-bill="rent"]');
  await expect(planned).toBeVisible();
  await planned.click();
  const panel = page.getByRole("complementary", { name: "Rent bill" });
  await panel.getByRole("button", { name: /^(Edit|Set) plan for Rent/ }).click();
  const input = panel.getByRole("textbox", { name: /^Plan for Rent/ });
  await input.fill("0");
  await input.press("Enter");
  await page.keyboard.press("Escape");
  const row = bills(page).locator("tr", { has: page.locator('[data-open-bill="rent"]') });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("Rent");
});

test("editing a bill amount saves it, and Undo restores it", async ({ page }) => {
  await openDemo(page, "/budget");
  const amount = bills(page)
    .locator("tr", { has: page.locator('[data-open-bill="streaming"]') })
    .getByRole("button", { name: "Edit plan for Streaming" });
  await amount.click();
  await page.getByLabel("Plan for Streaming").fill("20");
  await page.keyboard.press("Enter");
  await expect(amount).toHaveText("$20");
  await page.locator(".toast-action").click();
  await expect(amount).toHaveText("$16");
});

test("clearing a bill's plan can be undone", async ({ page }) => {
  await openDemo(page, "/budget");
  const row = bills(page).locator("tr", { has: page.locator('[data-open-bill="gym"]') });
  await row.getByRole("button", { name: "Edit plan for Gym" }).click();
  await page.getByLabel("Plan for Gym").fill("0");
  await page.keyboard.press("Enter");
  await expect(row.getByRole("button", { name: "Set plan for Gym" })).toBeVisible();
  await page.locator(".toast-action").click();
  await expect(row.getByRole("button", { name: "Edit plan for Gym" })).toBeVisible();
});
