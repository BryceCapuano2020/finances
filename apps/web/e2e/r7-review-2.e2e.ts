import { expect, type Page, test } from "@playwright/test";
import { goTo, openDemo, openNetInDemo } from "./helpers.ts";

const card = (page: Page) => page.locator(".rv-card").first();
const title = (page: Page) => card(page).locator("h2");
const count = async (page: Page) =>
  Number((await page.locator(".rv-count strong").innerText()).trim());

const reach = async (page: Page, name: string) => {
  for (let i = 0; i < 40 && !(await title(page).innerText()).includes(name); i++)
    await page.keyboard.press("j");
  await expect(title(page)).toContainText(name);
};

for (const width of [1280, 1440, 1920]) {
  test(`card title, date and account stay on one line at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openDemo(page, "/review");
    await reach(page, "Pine Street Hardware");
    const lines = await page.evaluate(() => {
      const c = document.querySelector(".rv-card");
      const h = c?.querySelector("h2")?.getBoundingClientRect();
      const m = c?.querySelector(".rv-who .muted")?.getBoundingClientRect();
      return { h: h?.height ?? 0, m: m?.height ?? 0, card: c?.getBoundingClientRect().height ?? 0 };
    });
    expect(lines.h).toBeLessThan(30);
    expect(lines.m).toBeLessThan(22);
    expect(lines.card).toBeLessThanOrEqual(208);
  });
}

test("a double click on Confirm confirms one card", async ({ page }) => {
  await openDemo(page, "/review");
  const before = await count(page);
  await card(page)
    .getByRole("button", { name: /Confirm/ })
    .dblclick();
  await expect(page.locator(".toast")).toHaveCount(1);
  await expect(page.locator(".rv-progress .done")).toHaveCount(1);
  expect(await count(page)).toBe(before - 1);
});

test("a refund card says Confirm and its toast names the effect", async ({ page }) => {
  await openNetInDemo(page, "/review");
  await reach(page, "Trailhead Outfitters Return");
  await expect(card(page).locator(".chip", { hasText: "Refund" })).toBeVisible();
  await expect(card(page).getByRole("button", { name: /Subtract/ })).toHaveCount(0);
  await card(page)
    .getByRole("button", { name: /Confirm/ })
    .click();
  await expect(page.locator(".toast")).toContainText("Confirmed Trailhead Outfitters Return");
  await expect(page.locator(".toast").getByRole("button", { name: "Undo" })).toBeVisible();
});

test("a charge with a linked credit shows the paid-back figure", async ({ page }) => {
  await openDemo(page, "/review");
  await reach(page, "Gear Depot");
  await expect(card(page).locator(".chip", { hasText: "Paid back $45" })).toBeVisible();
});

test("insight rows have no underline on hover and share the Next hover fill", async ({ page }) => {
  await openDemo(page, "/review");
  const row = page.locator(".rv-insight").first();
  await row.hover();
  await expect.poll(() => row.evaluate((el) => el.getAnimations().length)).toBe(0);
  const style = await row.evaluate((el) => {
    const s = getComputedStyle(el);
    return { line: s.textDecorationLine, bg: s.backgroundColor };
  });
  expect(style.line).toBe("none");
  const next = page.locator(".rv-queue-row").first();
  await next.hover();
  await expect(next).toHaveCSS("background-color", style.bg);
});

test("the review count reads N to review in the header and Transactions", async ({ page }) => {
  await openDemo(page, "/review");
  const n = await count(page);
  await expect(page.locator(".rv-count")).toHaveText(`${n} to review`);
  await goTo(page, "/spending/transactions");
  await expect(page.getByText(`${n} to review`).first()).toBeVisible();
});

test("the count hides at zero", async ({ page }) => {
  await openDemo(page, "/review");
  for (let i = await count(page); i > 0; i--) {
    await page.keyboard.press("x");
    await page.waitForTimeout(450);
  }
  await expect(page.locator(".rv-count")).toHaveCount(0);
  await goTo(page, "/spending/transactions");
  await expect(page.getByText(/to review|need review/)).toHaveCount(0);
});

test("typing shop in the picker puts Shopping above Coffee shops", async ({ page }) => {
  await openDemo(page, "/review");
  await reach(page, "Pine Street Hardware");
  await page.keyboard.press("o");
  await page.getByRole("textbox", { name: "Category" }).fill("shop");
  await expect(page.locator(".picker-list button").first()).toContainText("Shopping");
  await page.keyboard.press("Enter");
  await expect(page.locator(".toast")).toContainText("Shopping");
});

test("money in suggests income categories first", async ({ page }) => {
  await openDemo(page, "/review");
  await reach(page, "Jo Alvarez");
  await expect(card(page).locator(".rv-pick").first()).toContainText("Paychecks");
});

test("an item that returns to the queue after coming back to Review is reachable again", async ({
  page,
}) => {
  await openDemo(page, "/review");
  const name = await title(page).innerText();
  const before = await count(page);
  await page.keyboard.press("e");
  await goTo(page, "/spending/transactions");
  await page
    .getByRole("button", { name: new RegExp(`Reviewed, mark ${name} unreviewed`) })
    .first()
    .click();
  await goTo(page, "/review");
  await expect(page.locator(".rv-count strong")).toHaveText(String(before));
  await expect(page.locator(".rv-progress span")).toHaveCount(before);
  for (let i = 0; i < before; i++) {
    if ((await title(page).innerText()).includes(name)) break;
    await page.keyboard.press("ArrowLeft");
  }
  await expect(title(page)).toContainText(name);
});
