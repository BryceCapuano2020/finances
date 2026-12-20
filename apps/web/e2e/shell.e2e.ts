import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";
import { scrollListToEnd } from "./scrollListToEnd.ts";

const hash = (page: Page) => page.evaluate(() => window.location.hash);

test.describe("sidebar and page head", () => {
  test("the sidebar lists four rooms with icons and Settings", async ({ page }) => {
    await openDemo(page, "/spending");
    const nav = page.getByRole("navigation", { name: "Main" });
    for (const name of ["Spending", "Review", "Budget", "Wealth", "Settings"]) {
      await expect(nav.getByRole("link", { name: new RegExp(`^${name}`) })).toBeVisible();
    }
    await expect(
      nav.getByRole("link", { name: /Dashboard|Accounts|Insights|Recurring/ }),
    ).toHaveCount(0);
    expect(await nav.locator("svg").count()).toBeGreaterThanOrEqual(6);
    await expect(nav.getByText("Demo")).toBeVisible();
  });

  test("the sync dot in the sidebar links to Connections", async ({ page }) => {
    await openDemo(page, "/spending");
    const pill = page.getByRole("navigation", { name: "Main" }).getByRole("link", {
      name: /Last sync/,
    });
    await expect(pill).toHaveText(/\d+[mhd]|now/);
    await pill.click();
    expect(await hash(page)).toBe("#/settings/connections");
    await expect(page.locator(".demo-banner")).toHaveCount(0);
  });
});

test.describe("navigation behavior", () => {
  test("sets the title, moves focus to the heading and resets scroll", async ({ page }) => {
    await openDemo(page, "/spending");
    await page.evaluate(() => window.scrollTo(0, 600));
    await page.getByRole("link", { name: /^Budget/ }).click();
    await expect(page).toHaveTitle("Budget | Ingot");
    await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).toBe("H1");
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });

  test("restores scroll on Back", async ({ page }) => {
    await openDemo(page, "/spending");
    await page.evaluate(() => window.scrollTo(0, 500));
    await page.getByRole("link", { name: /^Budget/ }).click();
    await page.goBack();
    await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBeGreaterThan(300);
  });

  test("has a skip link", async ({ page }) => {
    await openDemo(page, "/spending");
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Skip to content" })).toBeFocused();
  });
});

test.describe("url state", () => {
  test("filters and the open transaction live in the hash", async ({ page }) => {
    await openDemo(page, "/spending/transactions");
    await page.getByRole("searchbox", { name: "Search" }).fill("Metro");
    await expect.poll(() => hash(page)).toContain("q=Metro");
    await page.locator(".tx-main").first().click();
    await expect.poll(() => hash(page)).toContain("tx=");
    await page.reload();
    await expect(page.getByRole("searchbox", { name: "Search" })).toHaveValue("Metro");
    await expect(page.locator(".drawer")).toBeVisible();
    await page.goBack();
    await expect(page.locator(".drawer")).toHaveCount(0);
  });

  test("a drawer reopened inside its exit window leaves one drawer", async ({ page }) => {
    await openDemo(page, "/spending/transactions");
    await page.locator(".tx-main").first().click();
    await expect(page.locator(".drawer")).toBeVisible();
    const drawers = await page.evaluate(async () => {
      document.documentElement.style.setProperty("--dur-fast", "400ms");
      const frame = () => new Promise((done) => requestAnimationFrame(done));
      const drawer = document.querySelector<HTMLElement>(".drawer");
      drawer?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      await frame();
      await frame();
      const leaving = document.querySelectorAll(".drawer.leaving").length;
      document.querySelector<HTMLElement>(".tx-main")?.click();
      await frame();
      await frame();
      return { leaving, total: document.querySelectorAll(".drawer").length };
    });
    expect(drawers).toEqual({ leaving: 1, total: 1 });
  });

  test("the review filter is a link", async ({ page }) => {
    await page.goto("/?demo#/spending/transactions?review=1");
    await expect(page.getByRole("button", { name: "To review" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await scrollListToEnd(page);
    await expect(page.locator(".tx-block:not(.unreviewed)")).toHaveCount(0);
  });

  test("the budget month is in the hash and Back steps through months", async ({ page }) => {
    await openDemo(page, "/budget");
    await page.getByRole("button", { name: "Previous period" }).click();
    expect(await hash(page)).toBe("#/budget?p=month:2030-11-01");
    await page.getByRole("button", { name: "Previous period" }).click();
    await page.goBack();
    await expect(page.getByRole("heading", { name: "November 2030" })).toBeVisible();
    await page.goto("/?demo#/budget?p=month:2030-10-01");
    await expect(page.getByRole("heading", { name: "October 2030" })).toBeVisible();
  });
});

test.describe("command palette and shortcuts", () => {
  test("Ctrl K searches pages, merchants and actions", async ({ page }) => {
    await openDemo(page, "/spending");
    const dialog = page.getByRole("dialog", { name: "Search" });
    const input = page.getByLabel("Search pages, merchants and actions");
    await page.keyboard.press("Control+k");
    await expect(dialog).toBeVisible();
    await input.fill("budg");
    await input.press("Enter");
    await expect.poll(() => hash(page)).toBe("#/budget");
    await expect(async () => {
      await page.keyboard.press("Control+k");
      await expect(dialog).toBeVisible({ timeout: 1000 });
    }).toPass();
    await input.fill("corner");
    await expect(dialog).toContainText("Merchant");
    await input.press("ArrowDown");
    await input.press("Enter");
    await expect.poll(() => hash(page)).toContain("#/spending/transactions");
    await expect(page.locator(".drawer")).toBeVisible();
    await page.keyboard.press("Control+k");
    await expect(dialog).toBeVisible();
    await input.press("Escape");
    await expect(dialog).toHaveCount(0);
  });

  test("closing and reopening fast never leaves two palettes", async ({ page }) => {
    await openDemo(page, "/spending");
    const inputs = page.getByLabel("Search pages, merchants and actions");
    await page.keyboard.press("Control+k");
    await expect(inputs).toHaveCount(1);
    const during = await page.evaluate(async () => {
      document.documentElement.style.setProperty("--dur-fast", "400ms");
      const frame = () => new Promise((done) => requestAnimationFrame(done));
      const press = (key: string, ctrlKey = false) =>
        document.activeElement?.dispatchEvent(
          new KeyboardEvent("keydown", { key, ctrlKey, bubbles: true }),
        );
      press("Escape");
      await frame();
      await frame();
      press("k", true);
      await frame();
      await frame();
      return document.querySelectorAll('input[aria-label="Search pages, merchants and actions"]')
        .length;
    });
    expect(during).toBe(1);
    await expect(inputs).toHaveCount(1);
  });

  test("g chords, slash and question mark", async ({ page }) => {
    await openDemo(page, "/spending");
    await page.getByRole("heading", { level: 1 }).click();
    await page.keyboard.press("g");
    await page.keyboard.press("t");
    expect(await hash(page)).toBe("#/spending/transactions");
    await page.getByRole("heading", { level: 1 }).click();
    await page.keyboard.press("/");
    await expect(page.getByRole("searchbox", { name: "Search" })).toBeFocused();
    await page.getByRole("heading", { level: 1 }).click();
    await page.keyboard.press("?");
    await expect(page.getByRole("dialog", { name: "Keyboard shortcuts" })).toBeVisible();
  });
});

test.describe("budget fixed bills", () => {
  test("the Bills group marks paid bills with a check and labels unpaid ones Unpaid", async ({
    page,
  }) => {
    await openDemo(page, "/budget");
    const bills = page.locator('section[aria-label="Bills"]');
    await expect(bills).toContainText("Rent");
    const rows = bills.locator("tbody tr");
    const paid = rows.filter({ has: page.locator(".bill-paid") });
    const unpaid = rows.filter({ hasNot: page.locator(".bill-paid") });
    expect(await paid.count()).toBeGreaterThan(0);
    expect(await unpaid.count()).toBeGreaterThan(0);
    await expect(paid.first().locator(".bill-paid svg")).toBeVisible();
    await expect(paid.first().locator(".bill-paid .sr")).toHaveText("Paid");
    await expect(unpaid.first().locator("svg.lucide-check")).toHaveCount(0);
    await expect(unpaid.first().locator(".bill-unpaid")).toHaveText("Unpaid");
  });
});

test.describe("phone shell", () => {
  test.use({ viewport: { width: 390, height: 800 } });
  test("a tab bar of four rooms replaces the sidebar", async ({ page }) => {
    await openDemo(page, "/spending");
    await expect(page.locator(".nav")).toBeHidden();
    const bar = page.getByRole("navigation", { name: "Tabs" });
    await expect(bar.getByRole("link")).toHaveCount(4);
    await expect(bar.getByRole("button")).toHaveCount(0);
  });
});

test("connections offers one action per product", async ({ page }) => {
  await openDemo(page, "/settings/connections");
  await expect(page.getByRole("button", { name: "Add bank" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Add investments" })).toBeVisible();
});

test("palette results are clickable above the scrim", async ({ page }) => {
  await openDemo(page, "/spending");
  await page.keyboard.press("Control+k");
  await page.getByLabel("Search pages, merchants and actions").fill("budg");
  await page.getByRole("dialog", { name: "Search" }).getByRole("option").first().click();
  await expect.poll(() => hash(page)).toBe("#/budget");
  await expect(page.getByRole("dialog", { name: "Search" })).toHaveCount(0);
});
