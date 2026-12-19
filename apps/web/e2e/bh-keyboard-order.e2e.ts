import { test as base, chromium, expect, type Page, webkit } from "@playwright/test";
import { openDemo } from "./helpers.ts";

// The config has only a chromium project, so each test opens its own page in the browser it names.
const BROWSERS = { chromium, webkit };
const test = (name: string, run: (page: Page) => Promise<void>, kind: keyof typeof BROWSERS) =>
  base(`${kind}: ${name}`, async ({ baseURL }) => {
    const browser = await BROWSERS[kind].launch();
    try {
      const page = await (await browser.newContext({ baseURL: baseURL ?? undefined })).newPage();
      await page.setViewportSize({ width: 1280, height: 800 });
      await run(page);
    } finally {
      await browser.close();
    }
  });

for (const kind of ["chromium", "webkit"] as const) {
  const t = (name: string, run: (page: Page) => Promise<void>) => test(name, run, kind);

  t("#511 Tab walks the Customize options and Escape closes", async (page) => {
    await openDemo(page, "/spending");
    await page.locator(".customize-button").focus();
    await page.keyboard.press("Enter");
    const pop = page.locator(".customize-popover");
    await expect(pop).toBeVisible();
    const names = new Set<string>();
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press("Tab");
      await expect(pop).toBeVisible();
      names.add(await page.evaluate(() => (document.activeElement as HTMLInputElement).name));
    }
    expect([...names].sort()).toEqual(["chart", "compare"]);
    await page.keyboard.press("Escape");
    await expect(pop).toBeHidden();
    await expect(page.locator(".customize-button")).toBeFocused();
  });

  t("#514 focus after Undo on an activity row is visible", async (page) => {
    await openDemo(page, "/settings/activity");
    const undo = page.getByRole("button", { name: "Undo Cafe Verde" });
    await undo.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator(".act-batch:focus")).toHaveCount(1);
    const style = await page.evaluate(() => {
      const cs = getComputedStyle(document.activeElement as HTMLElement);
      return { outline: cs.outlineStyle, width: cs.outlineWidth };
    });
    expect(style.outline).not.toBe("none");
    expect(style.width).not.toBe("0px");
  });

  t("#516 Tab from an expanded group reaches its first child", async (page) => {
    await openDemo(page, "/spending?view=cashflow");
    await page.getByRole("button", { name: "Groups" }).click();
    const food = page.locator('g.sankey-node[data-id="group:Food"]');
    await food.focus();
    await page.keyboard.press("Enter");
    await expect(food).toHaveAttribute("aria-expanded", "true");
    await food.focus();
    await page.keyboard.press("Tab");
    const next = await page.evaluate(() => document.activeElement?.getAttribute("data-id"));
    expect(next).toBe("cat:restaurants");
  });

  t("#517 keyboard tab bar navigation moves focus to the new h1", async (page) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openDemo(page, "/spending");
    const tab = page.locator("nav[aria-label='Tabs'] a").nth(2);
    // Press Enter only once the tab link really holds focus, so a late focus move on a loaded
    // page cannot swallow the key.
    await expect(async () => {
      await tab.focus();
      await expect(tab).toBeFocused();
    }).toPass();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#\/wealth/);
    // Name the new screen's heading. While the screen loads, the old heading is still in the page
    // but hidden, so a bare "main h1" can point at the wrong one.
    await expect(page.getByRole("heading", { level: 1, name: "Wealth" })).toBeFocused();
  });
}
