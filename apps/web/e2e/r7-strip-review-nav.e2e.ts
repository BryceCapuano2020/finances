import { expect, type Page, test } from "@playwright/test";
import { goTo, openDemo } from "./helpers.ts";

const link = (page: Page, name: RegExp) =>
  page.getByRole("navigation", { name: "Main" }).getByRole("link", { name });

const look = async (page: Page, name: RegExp) => {
  await page.mouse.move(700, 5);
  await page.waitForTimeout(400);
  return link(page, name).evaluate((el) => {
    const figure = el.querySelector(".room-figure");
    return {
      background: getComputedStyle(el).backgroundColor,
      figureColor: figure ? getComputedStyle(figure).color : "",
      figureWeight: figure ? Number(getComputedStyle(figure).fontWeight) : 0,
      iconBackground: getComputedStyle(el.querySelector(".room-icon") as Element).backgroundColor,
    };
  });
};

test("the Review room stands out in the accent while items wait", async ({ page }) => {
  await openDemo(page, "/spending");
  const review = link(page, /^Review/);
  await expect(review).toHaveAccessibleName(/^Review\s*\d+/);
  const plain = await look(page, /^Wealth/);
  const alert = await look(page, /^Review/);
  expect(alert.background).toBe("rgb(239, 234, 252)");
  expect(plain.background).not.toBe(alert.background);
  expect(alert.figureColor).toBe("rgb(74, 35, 184)");
  expect(alert.figureWeight).toBeGreaterThan(plain.figureWeight);
  expect(alert.iconBackground).not.toBe(plain.iconBackground);
});

test("the Review room looks like the other rooms at zero", async ({ page }) => {
  await openDemo(page, "/review");
  const n = Number((await page.locator(".rv-count strong").innerText()).trim());
  for (let i = n; i > 0; i--) {
    await page.keyboard.press("x");
    await page.waitForTimeout(450);
  }
  await goTo(page, "/spending");
  const plain = await look(page, /^Wealth/);
  const quiet = await look(page, /^Review/);
  expect(quiet.background).toBe(plain.background);
  expect(quiet.figureColor).toBe(plain.figureColor);
  expect(quiet.figureWeight).toBe(plain.figureWeight);
  expect(quiet.iconBackground).toBe(plain.iconBackground);
});
