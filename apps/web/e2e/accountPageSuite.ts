import { expect, type Locator, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

export const panel = (page: Page) => page.locator(".obj-panel");

export const current = (page: Page) => page.locator(".route-slot:not(.route-ghost)");

export const openFromWealth = async (page: Page, id: string) => {
  await openDemo(page, "/wealth");
  await page.locator(`a[data-account-id="${id}"]`).click();
  await expect(panel(page)).toBeVisible();
};

export const renameTo = async (page: Page, from: string, to: string) => {
  await panel(page).getByRole("heading", { level: 2 }).first().hover();
  await panel(page).getByRole("button", { name: "Edit name" }).click();
  await panel(page)
    .getByRole("textbox", { name: `Name for ${from}` })
    .fill(to);
  await page.keyboard.press("Enter");
};

const drawerAccount = (page: Page) =>
  page.locator("[data-open-account]").evaluate((link) => {
    const value = link.closest("dd") as HTMLElement;
    const text = document.createRange();
    text.selectNodeContents(link);
    const lines = [...text.getClientRects()].filter((r) => r.width > 0);
    let top = Math.min(...lines.map((r) => r.top));
    let bottom = Math.max(...lines.map((r) => r.bottom));
    let cut = false;
    for (const el of [link, ...link.querySelectorAll("*"), value]) {
      if (getComputedStyle(el).overflow !== "hidden") continue;
      const box = el.getBoundingClientRect();
      top = Math.max(top, box.top);
      bottom = Math.min(bottom, box.bottom);
      cut ||= el.scrollHeight > el.clientHeight + 1;
    }
    const label = value.previousElementSibling?.getBoundingClientRect();
    const below = value.closest("dl")?.nextElementSibling?.getBoundingClientRect();
    const middle = (top + bottom) / 2;
    const left = Math.min(...lines.map((r) => r.left));
    return {
      lines: Math.round((bottom - top) / 16),
      cut,
      underLabel: top >= (label?.bottom ?? Number.POSITIVE_INFINITY) - 1,
      aboveNext: bottom <= (below?.top ?? 0) + 0.5,
      tap: [middle - 21.5, middle, middle + 21.5].every((y) =>
        link.contains(document.elementFromPoint(left + 10, y)),
      ),
    };
  });

const DRAWER_NAMES = [
  { name: "Checking 1001", lines: 1, cut: false },
  { name: "Premier Rewards Card", lines: 2, cut: false },
  { name: "PremierRewardsCardForEverydayTravelAndDiningOut", lines: 2, cut: true },
];

const defineDrawerNameTests = (engine: string) => {
  for (const [width, height] of [
    [390, 844],
    [375, 667],
  ] as const) {
    for (const { name, lines, cut } of DRAWER_NAMES) {
      test(`${engine}: the drawer account name "${name}" fits at ${width}`, async ({ page }) => {
        await openFromWealth(page, "checking");
        if (name !== "Checking 1001") await renameTo(page, "Checking 1001", name);
        await expect(panel(page).getByRole("heading", { level: 2 }).first()).toHaveText(name);
        await page.setViewportSize({ width, height });
        await page.evaluate(() => {
          window.location.hash = "/spending/transactions?acct=checking";
        });
        await page.locator("main .tx-main").first().click();
        await expect
          .poll(() => drawerAccount(page))
          .toEqual({ lines, cut, underLabel: true, aboveNext: true, tap: true });
      });
    }
  }
};

const noSideScroll = async (page: Page) => {
  const wide = await page.evaluate(() =>
    [document.documentElement, ...document.querySelectorAll(".drawer")].filter(
      (el) => el.scrollWidth > el.clientWidth,
    ),
  );
  expect(wide).toHaveLength(0);
};

const headerButtonsLineUp = async (scope: Locator) => {
  const off = await scope.locator(".obj-head").evaluate((head) => {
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
  ["/wealth/account/checking", "Checking 1001"],
  ["/spending/category/groceries", "Groceries"],
  ["/spending/merchant/Corner%20Market", "Corner Market"],
] as const;

export const defineAccountLayoutTests = (engine: string) => {
  defineDrawerNameTests(engine);
  test(`${engine}: header buttons line up with the name on a phone`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const [path, name] of OBJECT_PAGES) {
      await openDemo(page, path);
      await expect(current(page).locator(".obj-page .obj-head h1")).toHaveText(name);
      await headerButtonsLineUp(current(page));
    }
    await openFromWealth(page, "checking");
    await headerButtonsLineUp(panel(page));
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
        await expect(current(page).locator(".obj-page .obj-figure .value")).toBeVisible();
        await noSideScroll(page);
      }
    });
  }
};
