import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const hash = (page: Page) => page.evaluate(() => window.location.hash);

test.describe("sidebar and page head", () => {
  test("groups the pages, shows icons and neutral badges", async ({ page }) => {
    await openDemo(page, "/");
    const nav = page.getByRole("navigation", { name: "Main" });
    for (const group of ["Overview", "Setup"]) await expect(nav).toContainText(group);
    for (const name of [
      "Dashboard",
      "Accounts",
      "Transactions",
      "Cash flow",
      "Budget",
      "Goals",
      "Categories",
      "Rules",
      "Connections",
    ]) {
      await expect(nav.getByRole("link", { name: new RegExp(`^${name}`) })).toBeVisible();
    }
    await expect(nav.getByRole("link", { name: /Insights|Recurring/ })).toHaveCount(0);
    expect(await nav.locator("svg").count()).toBeGreaterThanOrEqual(9);
    await expect(nav.locator(".badge")).toHaveCount(2);
    await expect(nav.getByText("Demo")).toBeVisible();
  });

  test("the sync pill links to Connections and the demo marker takes no room in the page", async ({
    page,
  }) => {
    await openDemo(page, "/");
    const pill = page.getByRole("link", { name: /Last sync/ });
    await expect(pill).toHaveText(/\d+[mhd]|now/);
    await pill.click();
    expect(await hash(page)).toBe("#/connections");
    await expect(page.locator(".demo-banner")).toHaveCount(0);
  });

  test("retired pages redirect", async ({ page }) => {
    await page.goto("/?demo#/insights");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("December");
    expect(await hash(page)).toBe("#/");
    await page.goto("/?demo#/recurring");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Budget");
    expect(await hash(page)).toBe("#/budget");
  });
});

test.describe("navigation behavior", () => {
  test("sets the title, moves focus to the heading and resets scroll", async ({ page }) => {
    await openDemo(page, "/");
    await page.evaluate(() => window.scrollTo(0, 600));
    await page.getByRole("link", { name: /^Budget/ }).click();
    await expect(page).toHaveTitle("Budget | Finances");
    await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).toBe("H1");
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });

  test("restores scroll on Back", async ({ page }) => {
    await openDemo(page, "/");
    await page.evaluate(() => window.scrollTo(0, 500));
    await page.getByRole("link", { name: /^Budget/ }).click();
    await page.goBack();
    await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBeGreaterThan(300);
  });

  test("has a skip link", async ({ page }) => {
    await openDemo(page, "/");
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Skip to content" })).toBeFocused();
  });
});

test.describe("url state", () => {
  test("filters and the open transaction live in the hash", async ({ page }) => {
    await openDemo(page, "/transactions");
    await page.getByLabel("Search").fill("Metro");
    await expect.poll(() => hash(page)).toContain("q=Metro");
    await page.locator(".tx-main").first().click();
    await expect.poll(() => hash(page)).toContain("tx=");
    await page.reload();
    await expect(page.getByLabel("Search")).toHaveValue("Metro");
    await expect(page.locator(".drawer")).toBeVisible();
    await page.goBack();
    await expect(page.locator(".drawer")).toHaveCount(0);
  });

  test("the review filter is a link", async ({ page }) => {
    await page.goto("/?demo#/transactions?review=1");
    await expect(page.getByRole("button", { name: "Needs review" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.locator(".tx-block:not(.unreviewed)")).toHaveCount(0);
  });

  test("the budget month is in the hash and Back steps through months", async ({ page }) => {
    await openDemo(page, "/budget");
    await page.getByRole("button", { name: "Previous month" }).click();
    expect(await hash(page)).toBe("#/budget?m=2030-11");
    await page.getByRole("button", { name: "Previous month" }).click();
    await page.goBack();
    await expect(page.getByRole("heading", { name: "Budget Nov 2030" })).toBeVisible();
    await page.goto("/?demo#/budget?m=2030-10");
    await expect(page.getByRole("heading", { name: "Budget Oct 2030" })).toBeVisible();
  });
});

test.describe("command palette and shortcuts", () => {
  test("Ctrl K searches pages, merchants and actions", async ({ page }) => {
    await openDemo(page, "/");
    const dialog = page.getByRole("dialog", { name: "Search" });
    const input = page.getByLabel("Search pages, merchants and actions");
    await page.keyboard.press("Control+k");
    await expect(dialog).toBeVisible();
    await input.fill("budg");
    await input.press("Enter");
    await expect.poll(() => hash(page)).toBe("#/budget");
    await page.keyboard.press("Control+k");
    await expect(dialog).toBeVisible();
    await input.fill("corner");
    await expect(dialog).toContainText("Merchant");
    await input.press("ArrowDown");
    await input.press("Enter");
    await expect.poll(() => hash(page)).toContain("#/transactions");
    await expect(page.locator(".drawer")).toBeVisible();
    await page.keyboard.press("Control+k");
    await expect(dialog).toBeVisible();
    await input.press("Escape");
    await expect(dialog).toHaveCount(0);
  });

  test("g chords, slash and question mark", async ({ page }) => {
    await openDemo(page, "/");
    await page.getByRole("heading", { level: 1 }).click();
    await page.keyboard.press("g");
    await page.keyboard.press("t");
    expect(await hash(page)).toBe("#/transactions");
    await page.getByRole("heading", { level: 1 }).click();
    await page.keyboard.press("/");
    await expect(page.getByLabel("Search")).toBeFocused();
    await page.getByRole("heading", { level: 1 }).click();
    await page.keyboard.press("?");
    await expect(page.getByRole("dialog", { name: "Keyboard shortcuts" })).toBeVisible();
  });
});

test.describe("needs banner and budget fixed bills", () => {
  test("one column at 1440 and a banner that opens, links and closes", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openDemo(page, "/");
    const hero = page.locator('section[aria-label="Spending pace"]');
    const heroBox = (await hero.boundingBox()) ?? { x: 0, width: 0 };
    const recentBox = (await page.locator('section[aria-label="Transactions"]').boundingBox()) ?? {
      x: 1,
      width: 1,
    };
    expect(Math.abs(heroBox.x - recentBox.x)).toBeLessThan(2);
    await expect(page.locator("aside")).toHaveCount(0);
    const bar = page.getByRole("button", { name: /to review/ });
    await expect(bar).toContainText("1 reconnect");
    await expect(bar).toHaveAttribute("aria-expanded", "false");
    await bar.click();
    const panel = page.getByRole("region", { name: "Needs you" });
    await expect(panel).toContainText("Reconnect Example Card Co");
    const insights = panel.locator("li.insight-row");
    const count = await insights.count();
    expect(count).toBeGreaterThan(0);
    await insights
      .first()
      .getByRole("button", { name: /^Dismiss/ })
      .click();
    await expect(insights).toHaveCount(count - 1);
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await expect(bar).toBeFocused();
    await bar.click();
    await page.locator("h1").click();
    await expect(panel).toHaveCount(0);
    await bar.click();
    await panel.getByRole("link", { name: /To review/ }).click();
    await expect(page).toHaveURL(/#\/transactions\?review=1/);
  });

  test("the banner is keyboard reachable", async ({ page }) => {
    await openDemo(page, "/");
    const bar = page.getByRole("button", { name: /to review/ });
    await bar.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("region", { name: "Needs you" })).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(
      page.getByRole("region", { name: "Needs you" }).getByRole("link").first(),
    ).toBeFocused();
  });

  test("the Fixed section lists detected bills as paid or due", async ({ page }) => {
    await openDemo(page, "/budget");
    const bills = page.locator('section[aria-label="Fixed bills"]');
    await expect(bills).toContainText("Ironworks Gym");
    await expect(bills).toContainText("Paid");
    await expect(bills).toContainText("Due");
  });
});

test.describe("phone shell", () => {
  test.use({ viewport: { width: 390, height: 800 } });
  test("a tab bar replaces the sidebar and More opens the rest", async ({ page }) => {
    await openDemo(page, "/");
    await expect(page.locator(".nav")).toBeHidden();
    const bar = page.getByRole("navigation", { name: "Tabs" });
    await expect(bar.getByRole("link")).toHaveCount(4);
    await bar.getByRole("button", { name: "More" }).click();
    for (const name of ["Cash flow", "Goals", "Categories", "Rules", "Connections"]) {
      await expect(page.getByRole("link", { name })).toBeVisible();
    }
  });
});

test("connections offers one action per product", async ({ page }) => {
  await openDemo(page, "/connections");
  await expect(page.getByRole("button", { name: "Bank or card" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Investments" })).toBeVisible();
});

test.describe("dashboard layout", () => {
  test("the banner and hero come before the transactions on a phone", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await openDemo(page, "/");
    const top = async (sel: string) =>
      ((await page.locator(sel).first().boundingBox()) ?? { y: 0 }).y;
    const budget = await top('section[aria-label="Spending pace"]');
    const rail = await top(".banner");
    const recent = await top('section[aria-label="Transactions"]');
    expect(rail).toBeGreaterThanOrEqual(budget);
    expect(rail).toBeLessThan(recent);
  });

  test("recent transactions are avatar rows with no header and at most 5", async ({ page }) => {
    await openDemo(page, "/");
    const rows = page.locator('section[aria-label="Transactions"] li');
    expect(await rows.count()).toBeLessThanOrEqual(5);
    await expect(page.locator('section[aria-label="Transactions"] thead')).toHaveCount(0);
    await expect(rows.first()).toContainText(/, /);
  });

  test("the four investment tiles sit in one row on desktop and two by two on a phone", async ({
    page,
  }) => {
    const tops = () =>
      page
        .locator('section[aria-label="Investment performance"] .tile')
        .evaluateAll((els) =>
          els.map((e) => Math.round(e.getBoundingClientRect().top + window.scrollY)),
        );
    await openDemo(page, "/");
    expect(new Set(await tops()).size).toBe(1);
    await page.setViewportSize({ width: 375, height: 800 });
    expect(new Set(await tops()).size).toBe(2);
  });
});

test.describe("dashboard hero", () => {
  test("shows the figures, the chart end label and the where it went bar", async ({ page }) => {
    await openDemo(page, "/");
    const hero = page.locator('section[aria-label="Spending pace"]');
    await expect(hero.getByRole("heading", { level: 1 })).toHaveText("December");
    for (const label of ["Spent", "Flex left", "Days left", "Projected", "Breakdown"]) {
      await expect(hero).toContainText(label);
    }
    await expect(hero).toContainText(/Usual by Dec \d+/);
    await expect(hero.locator(".chip")).toContainText("vs usual");
    await expect(hero.locator(".hchart-note").first()).toContainText("Usual $");
    await expect(hero.locator(".hchart-end")).toHaveCount(1);
    await expect(hero.locator(".hchart-shade")).toHaveCount(1);
    expect(await hero.locator(".mix-seg").count()).toBeGreaterThan(1);
    expect(await hero.locator(".mix-rows svg").count()).toBeGreaterThan(1);
  });

  test("steps months with the chevrons", async ({ page }) => {
    await openDemo(page, "/");
    const hero = page.locator('section[aria-label="Spending pace"]');
    await page.getByRole("button", { name: "Previous month" }).click();
    await expect(hero.getByRole("heading", { level: 1 })).toHaveText("November");
    await expect(hero).toContainText("Days left");
    await page.getByRole("button", { name: "Next month" }).click();
    await expect(hero.getByRole("heading", { level: 1 })).toHaveText("December");
  });

  test("hides the usual figures when there is no history", async ({ page }) => {
    await page.goto("/?demo#/?m=2020-01");
    const hero = page.locator('section[aria-label="Spending pace"]');
    await expect(hero.getByRole("heading", { level: 1 })).toHaveText("January");
    await expect(hero).not.toContainText("Projected");
    await expect(hero).not.toContainText(/\$[\d,]+ vs usual/);
    await expect(hero).not.toContainText("Usual by");
    await expect(hero).toContainText("Flex left");
  });

  test("stacks figures, chart and bar on a phone without overflow", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await openDemo(page, "/");
    const top = async (sel: string) =>
      ((await page.locator(sel).first().boundingBox()) ?? { y: 0 }).y;
    expect(await top(".hero-figures")).toBeLessThan(await top(".hero-chart"));
    expect(await top(".hero-chart")).toBeLessThan(await top(".hero-mix"));
    const over = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(over).toBe(false);
  });

  test("no rendered text contains an emoji", async ({ page }) => {
    for (const route of ["/", "/transactions", "/budget", "/categories", "/goals"]) {
      await openDemo(page, route);
      const text = await page.locator("body").innerText();
      expect(text.match(/\p{Extended_Pictographic}/u)).toBeNull();
    }
  });
});

test.describe("dashboard hero numbers and space", () => {
  test("every breakdown row matches its Budget spent and never shows a zero plan", async ({
    page,
  }) => {
    await openDemo(page, "/");
    const rows = await page.locator(".mix-rows li").evaluateAll((els) =>
      els.map((e) => ({
        name: e.getAttribute("data-category") ?? "",
        text: (e.querySelector(".num")?.textContent ?? "").replace(/\s+/g, " "),
        bar: e.querySelectorAll(".bar").length,
      })),
    );
    expect(rows.length).toBeGreaterThan(3);
    for (const r of rows) {
      expect(r.text).not.toContain("/ $0");
      expect(r.text).not.toContain("-");
      if (!r.text.includes("/")) expect(r.bar).toBe(0);
    }
    await page.goto("/?demo#/budget");
    await page.locator("main h1").waitFor();
    for (const r of rows) {
      const spent = await page
        .locator("tbody tr", { has: page.getByRole("rowheader", { name: r.name, exact: true }) })
        .locator("td.spent")
        .first()
        .innerText();
      expect(spent.replace(/\s+/g, "")).toBe(r.text.split("/")[0]?.replace(/\s+/g, ""));
    }
  });

  test("the chart is at least 220px tall and about 60% of the hero", async ({ page }) => {
    await openDemo(page, "/");
    const chart = (await page.locator(".hero-chart svg").boundingBox()) ?? { width: 0, height: 0 };
    const figures = (await page.locator(".hero-figures").boundingBox()) ?? { width: 0, height: 0 };
    expect(chart.height).toBeGreaterThanOrEqual(220);
    expect(chart.width).toBeGreaterThan(figures.width * 1.3);
  });

  test("nothing but the page margin sits below the last section", async ({ page }) => {
    await openDemo(page, "/");
    await page.waitForTimeout(300);
    const gap = await page.evaluate(() => {
      const main = document.querySelector("main")?.getBoundingClientRect();
      const kids = [...document.querySelectorAll("main .dash > *")];
      const bottom = Math.max(...kids.map((k) => k.getBoundingClientRect().bottom));
      return (main?.bottom ?? 0) - bottom;
    });
    expect(gap).toBeLessThanOrEqual(80);
  });
});

test.describe("dashboard polish", () => {
  test("dropdown rows do not repeat their count", async ({ page }) => {
    await openDemo(page, "/");
    await page.getByRole("button", { name: /to review/ }).click();
    const rows = page.getByRole("region", { name: "Needs you" }).locator("li > a");
    expect(await rows.count()).toBeGreaterThan(1);
    for (const text of await rows.allInnerTexts()) {
      const [count, ...rest] = text.split(/\s+/);
      expect(rest.join(" ").startsWith(`${count} `), text).toBe(false);
    }
    await expect(rows.first()).toContainText("To review");
  });

  for (const width of [1440, 375]) {
    test(`net worth is one section at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await openDemo(page, "/");
      const section = page.locator('section[aria-label="Net worth"]');
      await expect(section).toHaveCount(1);
      await expect(section.locator(".label", { hasText: "Net worth" })).toHaveCount(1);
      await expect(section.locator("h2")).toHaveCount(0);
      await expect(section.locator(".chip")).toContainText("1Y");
      await expect(page.locator("main")).not.toContainText(/Net worth[\s\S]*Net worth/);
    });
  }

  test("a failed logo falls back to initials or the category icon", async ({ page }) => {
    await openDemo(page, "/");
    const row = page.locator('section[aria-label="Transactions"] li', { hasText: "Corner Market" });
    await expect(row.locator("img.logo")).toHaveCount(1);
    await row.locator("img.logo").dispatchEvent("error");
    await expect(row.locator("img.logo")).toHaveCount(0);
    await expect(row.locator(".logo-initials svg")).toHaveCount(1);
  });

  test("the Rules nav shows the chore count", async ({ page }) => {
    await openDemo(page, "/");
    await expect(page.locator(".nav a", { hasText: "Rules" }).locator(".badge")).toHaveText(
      /^\d+$/,
    );
  });

  test("the banner is amber for a reconnect and accent soft otherwise", async ({ page }) => {
    await openDemo(page, "/");
    const bar = page.locator(".banner-bar");
    const color = () => bar.evaluate((e) => getComputedStyle(e).backgroundColor);
    expect(await color()).toBe("rgb(251, 239, 217)");
    await page.getByRole("link", { name: "Connections" }).click();
    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "Remove" }).nth(1).click();
    await page.getByRole("link", { name: "Dashboard" }).click();
    await expect(page.locator(".banner-bar")).not.toContainText("reconnect");
    expect(await color()).toBe("rgb(239, 234, 252)");
  });
});
