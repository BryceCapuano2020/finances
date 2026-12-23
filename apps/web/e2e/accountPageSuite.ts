import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

export const panel = (page: Page) => page.locator(".obj-panel");

export const openFromWealth = async (page: Page, id: string) => {
  await openDemo(page, "/wealth");
  await page.locator(`a[data-account-id="${id}"]`).click();
  await expect(panel(page)).toBeVisible();
};

const noSideScroll = async (page: Page) => {
  const wide = await page.evaluate(() =>
    [document.documentElement, ...document.querySelectorAll(".drawer")].filter(
      (el) => el.scrollWidth > el.clientWidth,
    ),
  );
  expect(wide).toHaveLength(0);
};

const headerButtonsLineUp = async (page: Page) => {
  const off = await page.locator(".obj-head").evaluate((head) => {
    const middle = (el: Element) => {
      const box = el.getBoundingClientRect();
      return box.top + box.height / 2;
    };
    const name = middle(head.querySelector("h1, h2") ?? head);
    return [...head.querySelectorAll("button, a.btn")]
      .filter((el) => Math.abs(middle(el) - name) > 2)
      .map((el) => el.getAttribute("aria-label"));
  });
  expect(off).toEqual([]);
};

const OBJECT_PAGES = [
  "/wealth/account/checking",
  "/spending/category/groceries",
  "/spending/merchant/Corner%20Market",
];

export const defineAccountLayoutTests = (engine: string) => {
  test(`${engine}: header buttons line up with the name on a phone`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const path of OBJECT_PAGES) {
      await openDemo(page, path);
      await expect(page.locator(".obj-page .obj-head h1")).toBeVisible();
      await headerButtonsLineUp(page);
    }
    await openFromWealth(page, "checking");
    await headerButtonsLineUp(page);
  });
  for (const width of [375, 390, 1440]) {
    test(`${engine}: the account panel and page fit ${width} wide`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      for (const id of ["checking", "brokerage"]) {
        await openFromWealth(page, id);
        await expect(panel(page).locator(".obj-figure .value")).toBeVisible();
        await noSideScroll(page);
        if (width < 640) {
          const sheet = await page.locator(".drawer").boundingBox();
          expect(Math.round(sheet?.width ?? 0)).toBe(width);
        }
        await openDemo(page, `/wealth/account/${id}`);
        await expect(page.locator(".obj-page .obj-figure .value")).toBeVisible();
        await noSideScroll(page);
      }
    });
  }
};
