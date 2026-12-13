import { expect, type Page, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openDemo, pick } from "./helpers.ts";
import { openLive, respond, serve } from "./liveApi.ts";

test.use({ viewport: { width: 1440, height: 900 } });

const nav = (page: Page) => page.getByRole("navigation", { name: "Main" });
const reviewFigure = (page: Page) =>
  nav(page)
    .getByRole("link", { name: /^Review/ })
    .locator(".room-figure");
const hash = (page: Page) => page.evaluate(() => window.location.hash);
const palette = (page: Page) => page.getByRole("dialog", { name: "Search" });
const sheet = (page: Page) => page.getByRole("dialog", { name: "Keyboard shortcuts" });

test.describe("layers", () => {
  test("the shortcut sheet takes focus, blocks page keys and closes on Escape", async ({
    page,
  }) => {
    await openDemo(page, "/review");
    const before = await reviewFigure(page).textContent();
    await page.keyboard.press("?");
    await expect(sheet(page)).toBeVisible();
    await expect(sheet(page)).toBeFocused();
    await page.keyboard.press("x");
    await page.keyboard.press("e");
    await page.keyboard.press("g");
    await page.keyboard.press("o");
    expect(await hash(page)).toBe("#/review");
    expect(await reviewFigure(page).textContent()).toBe(before);
    await page.keyboard.press("Tab");
    await expect(sheet(page)).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(sheet(page)).toHaveCount(0);
  });

  test("the sheet closes on navigation and lists keys that exist", async ({ page }) => {
    await openDemo(page, "/review");
    await page.keyboard.press("?");
    const text = await sheet(page).textContent();
    expect(text ?? "").toContain("⌘K");
    expect(text ?? "").not.toContain("Ctrl");
    expect(text ?? "").toContain("Save rule");
    expect(text ?? "").toContain("Exclude");
    await page.evaluate(() => {
      window.location.hash = "#/plan";
    });
    await expect(sheet(page)).toHaveCount(0);
    await openDemo(page, "/spending/transactions");
    await page.keyboard.press("?");
    expect((await sheet(page).textContent()) ?? "").toContain("Mark reviewed");
  });

  test("Cmd+K over the sheet replaces it with one palette", async ({ page }) => {
    await openDemo(page, "/spending");
    await page.keyboard.press("?");
    await page.keyboard.press("Control+k");
    await expect(sheet(page)).toHaveCount(0);
    await expect(palette(page)).toHaveCount(1);
    await expect(page.getByRole("textbox", { name: /Search pages/ })).toBeFocused();
    await page.keyboard.press("Control+k");
    await expect(palette(page)).toHaveCount(1);
  });

  test("Escape closes the palette only, keeps the drawer, and returns focus", async ({ page }) => {
    await openDemo(page, "/spending/transactions?tx=t-venmo");
    await expect(page).toHaveURL(/tx=t-venmo/);
    const search = nav(page).getByRole("button", { name: /^Search/ });
    await search.click();
    await expect(palette(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(palette(page)).toHaveCount(0);
    await expect(page).toHaveURL(/tx=t-venmo/);
    await expect(search).toBeFocused();
  });

  test("Tab stays inside the palette and Escape works from any focus", async ({ page }) => {
    await openDemo(page, "/spending");
    await page.keyboard.press("Control+k");
    for (let i = 0; i < 6; i++) await page.keyboard.press("Tab");
    expect(await page.evaluate(() => !!document.activeElement?.closest("[role=dialog]"))).toBe(
      true,
    );
    await page.keyboard.press("Escape");
    await expect(palette(page)).toHaveCount(0);
  });

  test("the palette closes on Back", async ({ page }) => {
    await openDemo(page, "/spending");
    await page.evaluate(() => {
      window.location.hash = "#/plan";
    });
    await page.keyboard.press("Control+k");
    await page.goBack();
    await expect(palette(page)).toHaveCount(0);
  });

  test("the active palette row scrolls into view and hover leaves one highlight", async ({
    page,
  }) => {
    await openDemo(page, "/spending");
    await page.keyboard.press("Control+k");
    for (let i = 0; i < 8; i++) await page.keyboard.press("ArrowDown");
    const inView = await page.evaluate(() => {
      const list = document.querySelector(".palette-list") as HTMLElement;
      const row = list.querySelector("[aria-current=true]") as HTMLElement;
      const a = list.getBoundingClientRect();
      const b = row.getBoundingClientRect();
      return b.top >= a.top - 1 && b.bottom <= a.bottom + 1;
    });
    expect(inView).toBe(true);
    await page.locator(".palette-list .menu-option").nth(1).hover();
    await expect(page.locator(".palette-list [aria-current=true]")).toHaveCount(1);
    await expect(page.locator(".palette-list .menu-option").nth(1)).toHaveAttribute(
      "aria-current",
      "true",
    );
  });

  test("g chords do not trigger page keys", async ({ page }) => {
    await openDemo(page, "/spending/transactions");
    const unreviewed = page.getByText(/\d+ need review/);
    const before = await unreviewed.textContent();
    await page.keyboard.press("j");
    await page.keyboard.press("g");
    await page.keyboard.press("r");
    await expect(page).toHaveURL(/#\/settings\/rules/);
    await page.goBack();
    await expect(unreviewed).toHaveText(before);
  });

  test("g c opens the cash flow view and keeps the period", async ({ page }) => {
    await openDemo(page, "/plan?p=month:2030-10-01");
    await page.keyboard.press("g");
    await page.keyboard.press("c");
    await expect.poll(() => hash(page)).toBe("#/spending?view=cashflow&p=month:2030-10-01");
    await page.keyboard.press("g");
    await page.keyboard.press("i");
    await expect.poll(() => hash(page)).toBe("#/review?p=month:2030-10-01");
  });
});

test.describe("search", () => {
  const search = async (page: Page, text: string) => {
    await page.keyboard.press("Control+k");
    await page.getByRole("textbox", { name: /Search pages/ }).fill(text);
  };

  test("finds pages without spaces, net worth, categories and accounts", async ({ page }) => {
    await openDemo(page, "/spending");
    await search(page, "cashflow");
    await expect(palette(page).getByRole("button", { name: /Spending Cash flow/ })).toBeVisible();
    await page.getByRole("textbox", { name: /Search pages/ }).fill("net worth");
    await expect(palette(page).getByRole("button", { name: /^Wealth/ })).toBeVisible();
    await page.getByRole("textbox", { name: /Search pages/ }).fill("groceries");
    await expect(palette(page).getByRole("button", { name: /Groceries\s*Category/ })).toBeVisible();
  });

  test("names the person for a Venmo row, with a readable date and amount", async ({ page }) => {
    await openDemo(page, "/spending");
    await search(page, "riley");
    const row = palette(page).locator(".menu-option").filter({ hasText: /\$\d/ });
    await expect(row.first()).toContainText("Riley Chen");
    await expect(row.first()).toContainText(/\w{3}, \w{3} \d+ [-+]?\$\d/);
    await expect(palette(page)).not.toContainText("2030-");
  });

  test("offers no budget or review actions that go elsewhere", async ({ page }) => {
    await openDemo(page, "/spending");
    await search(page, "review");
    await expect(palette(page).getByRole("button", { name: /Review transactions/ })).toHaveCount(0);
    await page.getByRole("textbox", { name: /Search pages/ }).fill("suggest");
    await expect(palette(page).getByRole("button", { name: /Suggest a budget/ })).toHaveCount(0);
  });

  test("opens while the data loads", async ({ page }) => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await openLive(page, "/plan/goals", {
      "GET /api/snapshot": async (r) => {
        await gate;
        await serve(r);
      },
    });
    await nav(page)
      .getByRole("button", { name: /^Search/ })
      .click();
    await expect(palette(page)).toBeVisible();
    release();
  });
});

test.describe("routes and titles", () => {
  test("Plan cash flow is gone and its route lands on the Spending view with the period", async ({
    page,
  }) => {
    await openDemo(page, "/plan?p=month:2030-10-01");
    await expect(nav(page).getByRole("link", { name: "Cash flow" })).toHaveCount(0);
    await page.goto("/?demo#/plan/cash-flow?p=month:2030-10-01");
    await expect.poll(() => hash(page)).toBe("#/spending?view=cashflow&p=month:2030-10-01");
    await page.goto("/?demo#/cash-flow");
    await expect.poll(() => hash(page)).toBe("#/spending?view=cashflow");
  });

  test("unknown routes redirect and each page names itself in the title", async ({ page }) => {
    await page.goto("/?demo#/nope");
    await expect.poll(() => hash(page)).toBe("#/spending");
    await expect(page).toHaveTitle("Overview | Spending | Finances");
    await page.goto("/?demo#/settings");
    await page.reload();
    await expect.poll(() => hash(page)).toBe("#/settings/categories");
    await expect(page).toHaveTitle("Categories | Settings | Finances");
    await openDemo(page, "/plan");
    await expect(page).toHaveTitle("Budget | Plan | Finances");
  });

  test("sidebar page links keep the period", async ({ page }) => {
    await openDemo(page, "/spending?p=month:2030-10-01");
    await nav(page).getByRole("link", { name: "Overview" }).click();
    await expect.poll(() => hash(page)).toBe("#/spending?p=month:2030-10-01");
    await nav(page).getByRole("link", { name: "Transactions" }).click();
    await expect.poll(() => hash(page)).toContain("p=month:2030-10-01");
  });

  test("skip to content lands on main so the controls above the heading are reachable", async ({
    page,
  }) => {
    await openDemo(page, "/plan");
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    expect(await page.evaluate(() => document.activeElement?.tagName)).toBe("MAIN");
  });

  test("scroll comes back on Back even when the page is taller than the one left", async ({
    page,
  }) => {
    await openDemo(page, "/spending/transactions");
    await page.evaluate(() => window.scrollTo(0, 1200));
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => done(null))));
    const y = await page.evaluate(() => Math.round(window.scrollY));
    await page.evaluate(() => {
      window.location.hash = "#/settings/categories";
    });
    await page.goBack();
    await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBe(y);
  });
});

test.describe("sidebar", () => {
  test("Settings always opens Categories and badges say what they count", async ({ page }) => {
    await openDemo(page, "/spending");
    const settings = nav(page).getByRole("link", { name: /^Settings/ });
    await expect(settings).toHaveAttribute("href", "#/settings/categories");
    await expect(settings.locator(".badge")).toHaveCount(0);
    await settings.click();
    const rules = nav(page).getByRole("link", { name: /^Rules/ });
    await expect(rules.locator(".badge")).toHaveAttribute("title", /\d+ flagged/);
    await expect(
      nav(page)
        .getByRole("link", { name: /^Connections/ })
        .locator(".badge"),
    ).toHaveAttribute("title", "2 need attention");
  });

  test("the active Settings row is as wide as the other rooms", async ({ page }) => {
    await openDemo(page, "/settings/categories");
    const widths = await page.evaluate(() =>
      [...document.querySelectorAll(".nav .room-link")].map((el) =>
        Math.round(el.getBoundingClientRect().width),
      ),
    );
    expect(new Set(widths).size).toBe(1);
  });

  test("the Review progress is full at zero and never full while items wait", async ({ page }) => {
    await openDemo(page, "/spending");
    const filled = await nav(page)
      .getByRole("link", { name: /^Review/ })
      .locator(".segments i.on")
      .count();
    expect(filled).toBeLessThan(7);
  });

  test("room links do not move once the data arrives", async ({ page }) => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await openLive(page, "/plan/goals", {
      "GET /api/snapshot": async (r) => {
        await gate;
        await serve(r);
      },
    });
    const top = () =>
      nav(page)
        .getByRole("link", { name: /^Review/ })
        .evaluate((el) => Math.round(el.getBoundingClientRect().top));
    const before = await top();
    release();
    await expect(page.locator("main h1")).toBeVisible();
    await expect(nav(page).locator(".room-figure").first()).not.toBeEmpty();
    expect(await top()).toBe(before);
  });
});

test.describe("states and copy", () => {
  test("offline shows one word and does not push the page", async ({ page, context }) => {
    await openDemo(page, "/spending");
    await context.setOffline(true);
    const strip = page.getByRole("status").filter({ hasText: "Offline" });
    await expect(strip).toBeVisible();
    await expect(strip).toHaveCSS("position", "fixed");
  });

  test("a load failure says Can't load and keeps the sidebar", async ({ page }) => {
    await openLive(page, "/spending", { "GET /api/snapshot": respond(500, { error: "boom" }) });
    await expect(page.getByRole("heading", { name: "Can't load" })).toBeVisible();
    await expect(nav(page)).toBeVisible();
  });
});

test.describe("a broken screen", () => {
  test("keeps the sidebar, offers Retry and recovers on another page", async ({ page }) => {
    await openLive(page, "/plan/goals", {
      "GET /api/snapshot": (r) =>
        r.fulfill({
          contentType: "application/json",
          body: JSON.stringify({ ...demoSnapshot(), goals: null }),
        }),
    });
    await expect(page.getByRole("heading", { name: "Something broke" })).toBeVisible();
    await expect(nav(page)).toBeVisible();
    await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();
    await page.getByText("Details").click();
    await expect(page.getByText(/null|undefined|Cannot/)).toBeVisible();
    await nav(page).getByRole("link", { name: "Budget" }).click();
    await expect(page.getByRole("heading", { name: "Something broke" })).toHaveCount(0);
  });
});

test.describe("toasts", () => {
  test("a toast keeps Undo at the right edge and stays across navigation", async ({ page }) => {
    await openDemo(page, "/spending/transactions");
    await page.getByLabel("Search").fill("Metro");
    await page.locator(".tx-main").first().click();
    await pick(page.locator(".drawer"), "Category", "Public transit");
    await page.getByRole("button", { name: /Always categorize Metro Transit/ }).click();
    const toast = page.locator(".toast");
    await expect(toast).toHaveCount(1);
    const gap = await toast.evaluate((el) => {
      const action = el.querySelector(".toast-action")?.getBoundingClientRect();
      return action ? Math.round(el.getBoundingClientRect().right - action.right) : -1;
    });
    expect(gap).toBeGreaterThanOrEqual(0);
    expect(gap).toBeLessThanOrEqual(20);
    await page.evaluate(() => {
      window.location.hash = "#/plan";
    });
    await expect(toast).toHaveCount(1);
  });
});
