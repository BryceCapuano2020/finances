import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";
import { addTags, definePhoneTests, HARBOR_TAGS, insideLayer, openSheet } from "./phoneSuite.ts";

definePhoneTests("chromium");

test.describe("desktop is unharmed", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("inputs stay 14 px and review keeps key hints", async ({ page }) => {
    await openDemo(page, "/spending/transactions");
    const size = await page
      .locator(".field input")
      .first()
      .evaluate((el) => getComputedStyle(el).fontSize);
    expect(size).toBe("14px");
    await openDemo(page, "/review");
    await expect(page.getByRole("button", { name: "Previous", exact: true })).toContainText(
      "Previous",
    );
    const bg = await page
      .locator(".rv-inline button.rv-action")
      .first()
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(bg).toBe("rgba(0, 0, 0, 0)");
  });

  test("rows stay on one line with the pending tag after the name", async ({ page }) => {
    await openDemo(page, "/spending/transactions");
    const row = page.locator('[data-tx-id="t-transit-refund"]');
    const name = (await row.locator(".merchant-name").boundingBox()) as {
      y: number;
      height: number;
    };
    const tag = (await row.locator(".tag", { hasText: "Pending" }).boundingBox()) as { y: number };
    expect(Math.abs(tag.y - name.y)).toBeLessThan(name.height);
  });

  test("the side panel does not trap Tab", async ({ page }) => {
    await openSheet(page);
    await expect(page.locator(".drawer-scrim")).toBeHidden();
    let left = false;
    for (let i = 0; i < 40 && !left; i++) {
      await page.keyboard.press("Tab");
      left = !(await insideLayer(page, ".drawer"));
    }
    expect(left).toBe(true);
  });
});

test.describe("1024 wide", () => {
  test.use({ viewport: { width: 1024, height: 800 } });

  test("three tags leave the name at least 120 px", async ({ page }) => {
    await openDemo(page, "/spending/transactions");
    await page
      .locator(".tx-block", { hasText: "Harbor Ramen Group" })
      .first()
      .locator("[data-tx-open]")
      .click();
    await addTags(page, HARBOR_TAGS);
    await page.locator(".drawer").getByRole("button", { name: "Close details" }).click();
    const name = page
      .locator(".tx-block", { hasText: "Harbor Ramen Group" })
      .first()
      .locator(".merchant-name");
    const dims = await name.evaluate((el) => ({ client: el.clientWidth, scroll: el.scrollWidth }));
    expect(dims.client).toBe(dims.scroll);
    expect(dims.client).toBeGreaterThanOrEqual(120);
  });
});
