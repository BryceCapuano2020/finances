import { expect, test } from "@playwright/test";

test("the Saved bar is solid only for money that has landed", async ({ page }) => {
  await page.goto("/?demo#/plan/cash-flow");
  const node = page.locator('.sankey-node[data-id="saved"]');
  await expect(node).toBeVisible();
  const height = async (selector: string) =>
    (await page.locator(selector).boundingBox())?.height ?? 0;
  const whole = await height('.sankey-node[data-id="saved"] rect >> nth=0');
  const due = await height('.sankey-node[data-id="saved"] rect[data-projected]');
  const housing = await height('.sankey-node[data-id="group:Housing"] rect >> nth=0');
  // $427 has landed against $2,142 of Housing. The rest of the bar waits on two paychecks.
  expect(due).toBeGreaterThan(0);
  expect(whole - due).toBeLessThan(housing);
});

test("the Saved bar is solid only for landed money in WebKit", async ({ playwright, baseURL }) => {
  const browser = await playwright.webkit.launch();
  const page = await browser.newPage({
    baseURL: baseURL as string,
    viewport: { width: 390, height: 844 },
  });
  await page.goto("/?demo#/plan/cash-flow");
  await expect(page.locator('.sankey-node[data-id="saved"] rect[data-projected]')).toBeVisible();
  await browser.close();
});
