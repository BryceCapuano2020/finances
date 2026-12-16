import { expect, type Page, test } from "@playwright/test";
import { goTo, openDemo } from "./helpers.ts";

const card = (page: Page) => page.locator(".rv-card").first();
const match = (page: Page) => card(page).locator("[data-payback-match]");

const reachPayback = async (page: Page) => {
  for (let i = 0; i < 60 && !(await match(page).count()); i++) await page.keyboard.press("j");
  await expect(match(page)).toBeVisible();
};

const figures = async (page: Page) => {
  await goTo(page, "/spending");
  await page.locator('section[aria-label="Spending pace"] .hero-number').waitFor();
  const hero = await page.locator('section[aria-label="Spending pace"] .hero-number').innerText();
  const row = page.locator(".breakdown li").filter({ hasText: "Restaurants" });
  const breakdown = await row.locator(".amount").innerText();
  await goTo(page, "/budget");
  await page.getByRole("button", { name: "Against plan", exact: true }).click();
  const plan = page
    .locator('section.card[aria-label="Flexible"] tbody tr')
    .filter({ hasText: "Restaurants" });
  return { hero, breakdown, plan: await plan.innerText() };
};

test.describe("payback suggestion", () => {
  test("a Venmo payment suggests the charge it covered and P confirms it", async ({ page }) => {
    await openDemo(page, "/review");
    await reachPayback(page);
    await expect(card(page)).toContainText("Dana Brooks");
    await expect(match(page)).toContainText("Harbor Ramen Group");
    await expect(match(page)).toContainText("$80");
    await match(page).hover();
    await expect(page.locator(".rv-effect")).toHaveCount(1);
    await page.keyboard.press("p");
    await expect(page.getByText(/paid back/i).first()).toBeVisible();
    await expect(page.locator(".rv-progress .done")).toHaveCount(1);
  });

  test("Undo takes the link back", async ({ page }) => {
    await openDemo(page, "/review");
    await reachPayback(page);
    await page.keyboard.press("p");
    await expect(page.locator(".rv-progress .done")).toHaveCount(1);
    await page.getByRole("button", { name: "Undo" }).first().click();
    await expect(page.locator(".rv-progress .done")).toHaveCount(0);
    await expect(match(page)).toBeVisible();
  });

  test("Spending, Plan and Breakdown move together", async ({ page }) => {
    await openDemo(page, "/review");
    const before = await figures(page);
    await goTo(page, "/review");
    await reachPayback(page);
    await page.keyboard.press("p");
    await expect(page.locator(".rv-progress .done")).toHaveCount(1);
    const after = await figures(page);
    expect(after.hero).not.toBe(before.hero);
    expect(after.breakdown).not.toBe(before.breakdown);
    expect(after.plan).not.toBe(before.plan);
    expect(after.plan).toContain(after.breakdown);
  });

  test("the suggestion fits at phone width", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await openDemo(page, "/review");
    await reachPayback(page);
    const box = await card(page).boundingBox();
    const chip = await match(page).boundingBox();
    expect((chip?.x ?? 0) + (chip?.width ?? 0)).toBeLessThanOrEqual(
      (box?.x ?? 0) + (box?.width ?? 0),
    );
  });

  test("payments from one person sit together and Next folds them", async ({ page }) => {
    await openDemo(page, "/review");
    await reachPayback(page);
    await page.keyboard.press("k");
    const rows = page.locator(".rv-next .rv-queue-row", { hasText: "Dana Brooks" });
    await expect(rows).toHaveCount(1);
    await expect(rows).toContainText("×2");
    await page.keyboard.press("j");
    await page.keyboard.press("j");
    await expect(card(page)).toContainText("Dana Brooks");
  });
});
