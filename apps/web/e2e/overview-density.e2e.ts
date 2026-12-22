import {
  DEMO_TODAY,
  demoSnapshot,
  formatDollars,
  heroFigures,
  overviewStrip,
  periodOf,
  projectedFlexibleCents,
  recentTransactions,
} from "@finances/core";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

const month = periodOf("month", DEMO_TODAY);
const snapshot = demoSnapshot();
const hero = heroFigures(snapshot, "2030-12", DEMO_TODAY);

const box = async (locator: Locator) => {
  const b = await locator.first().boundingBox();
  if (!b) throw new Error("not on screen");
  return b;
};
const bottom = async (locator: Locator) => {
  const b = await box(locator);
  return b.y + b.height;
};
const noSideScroll = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    await page.evaluate(() => window.innerWidth),
  );

test.describe("top bar", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  for (const route of ["/spending", "/spending?view=cashflow"]) {
    test(`one h1 in the top bar on ${route}`, async ({ page }) => {
      await openDemo(page, route);
      await expect(page.locator("main h1")).toHaveCount(1);
      await expect(page.locator(".dash-bar h1")).toHaveText("December 2030");
      const h1 = await box(page.locator(".dash-bar h1"));
      const card = await box(page.locator(".dash"));
      expect(Math.abs(h1.x + h1.width / 2 - (card.x + card.width / 2))).toBeLessThanOrEqual(2);
    });
  }

  test("the arrows never move between months and the kind group stays right", async ({ page }) => {
    await openDemo(page, "/spending?p=month:2030-05-01");
    const at = async () => ({
      prev: (await box(page.getByRole("button", { name: "Previous period" }))).x,
      next: (await box(page.getByRole("button", { name: "Next period" }))).x,
    });
    const may = await at();
    await page.getByRole("button", { name: "Next period" }).click();
    await page.getByRole("button", { name: "Next period" }).click();
    await page.getByRole("button", { name: "Next period" }).click();
    await page.getByRole("button", { name: "Next period" }).click();
    await expect(page.locator(".dash-bar h1")).toHaveText("September 2030");
    expect(await at()).toEqual(may);
    const group = await box(page.getByRole("group", { name: "Period" }));
    const bar = await box(page.locator(".dash-bar"));
    expect(group.x + group.width).toBeGreaterThan(bar.x + bar.width - 8);
  });

  test("the title slot fits September 2026", async ({ page }) => {
    await openDemo(page, "/spending");
    const slot = await page.locator(".dash-bar h1").evaluate((h) => {
      const probe = document.createElement("span");
      probe.style.cssText = "position:absolute;visibility:hidden;white-space:nowrap";
      probe.style.font = getComputedStyle(h).font;
      probe.textContent = "September 2026";
      document.body.append(probe);
      const need = probe.getBoundingClientRect().width;
      probe.remove();
      return { need, have: h.getBoundingClientRect().width };
    });
    expect(slot.have).toBeGreaterThanOrEqual(slot.need);
  });
});

test.describe("Overview at 1440x900", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("fits the first screen and the strip is slim", async ({ page }) => {
    await openDemo(page, "/spending");
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    for (const part of [".dash-bar", ".hero-stats", ".spend-chart"])
      expect(await bottom(page.locator(part))).toBeLessThanOrEqual(900);
    const rows = page.locator(".cal-grid .cal-day");
    const third = await bottom(rows.nth(20));
    expect(third).toBeLessThanOrEqual(900);
    // Two blocks of label, figure and a small line: the strip stays under 80px.
    expect((await box(page.locator(".hero-stats"))).height).toBeLessThanOrEqual(80);
    expect((await box(page.locator(".hero-lead"))).height).toBeLessThanOrEqual(80);
    const lead = await box(page.locator(".hero-lead"));
    const strip = await box(page.locator(".hero-stats"));
    expect(Math.abs(lead.y - strip.y)).toBeLessThanOrEqual(4);
  });

  test("type sizes and calendar cells", async ({ page }) => {
    await openDemo(page, "/spending");
    const size = (l: Locator) => l.evaluate((e) => getComputedStyle(e).fontSize);
    expect(await size(page.locator(".hero-number"))).toBe("17px");
    expect(await page.locator(".hero-number").evaluate((e) => getComputedStyle(e).fontWeight)).toBe(
      "600",
    );
    for (const v of await page.locator(".hero-stats .hero-fig .value").all())
      expect(await size(v)).toBe("17px");
    const a = await box(page.locator('.cal-day[data-date="2030-12-02"]'));
    const b = await box(page.locator('.cal-day[data-date="2030-12-09"]'));
    const c = await box(page.locator('.cal-day[data-date="2030-12-03"]'));
    expect(Math.abs(a.height - 44)).toBeLessThanOrEqual(0.5);
    expect(b.y - (a.y + a.height)).toBeCloseTo(4, 0);
    expect(c.x - (a.x + a.width)).toBeCloseTo(4, 0);
  });

  test("the strip equals core", async ({ page }) => {
    await openDemo(page, "/spending");
    const strip = overviewStrip(snapshot, month, DEMO_TODAY, {});
    await expect(page.locator(".hero-of")).toHaveText(strip.flexible?.ofLabel ?? "");
    await expect(page.locator(".strip-flex .strip-sub span")).toHaveText([
      strip.flexible?.leftLabel ?? "",
      strip.flexible?.daysLabel ?? "",
    ]);
    await expect(page.locator(".strip-bills .value")).toHaveText(
      formatDollars(strip.bills?.leftCents ?? 0),
    );
    await expect(page.locator(".strip-bills .strip-sub")).toHaveText(strip.bills?.nextLabel ?? "");
    expect(strip.flexible?.daysLabel).toBe(`${hero.daysLeft} days to go`);
  });

  test("the chart has y ticks, a Plan line and the end labels", async ({ page }) => {
    await openDemo(page, "/spending");
    const ticks = await page.locator(".spend-ytick").allInnerTexts();
    expect(ticks.length).toBeGreaterThanOrEqual(3);
    for (const t of ticks) expect(t).toMatch(/^\$[\d,]+K?$/);
    expect(ticks[0]).toBe("$0");
    const cents = (t: string) => Number(t.replace(/[$,]/g, "")) * 100;
    const top = Math.max(...ticks.map(cents));
    const ends = await page.locator(".spend-end").allInnerTexts();
    expect(ends.join("|")).toContain("Projected");
    expect(ends.join("|")).toContain("Avg month");
    const plan = await page.locator(".spend-end.plan").innerText();
    expect(plan).toBe(`Plan ${formatDollars(hero.flexPlanCents)}`);
    expect(top).toBeGreaterThanOrEqual(hero.flexPlanCents);
    expect(top).toBeGreaterThanOrEqual(
      projectedFlexibleCents(snapshot, "2030-12", DEMO_TODAY, "usual") ?? 0,
    );
    await expect(page.locator(".spend-plan-line")).toHaveCount(1);
  });

  test("Breakdown and Recent sit side by side", async ({ page }) => {
    await openDemo(page, "/spending");
    const b = await box(page.locator(".breakdown"));
    const r = await box(page.locator(".day-list"));
    expect(r.x).toBeGreaterThan(b.x + b.width - 1);
    expect(Math.abs(r.y - b.y)).toBeLessThanOrEqual(4);
    const yearTop = await box(page.locator('section[aria-label="Year"]'));
    expect(yearTop.y).toBeGreaterThan(Math.max(b.y + b.height, r.y + r.height) - 1);
  });
});

test.describe("below 1100px", () => {
  test("Breakdown and Recent stack", async ({ page }) => {
    await page.setViewportSize({ width: 1099, height: 900 });
    await openDemo(page, "/spending");
    const b = await box(page.locator(".breakdown"));
    const r = await box(page.locator(".day-list"));
    expect(r.y).toBeGreaterThan(b.y + b.height - 1);
    await page.setViewportSize({ width: 1100, height: 900 });
    const side = await box(page.locator(".day-list"));
    expect(Math.abs(side.y - (await box(page.locator(".breakdown"))).y)).toBeLessThanOrEqual(4);
  });
});

test.describe("Recent", () => {
  test("lists the latest 8 grouped by day, then a day click swaps it and Recent returns", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openDemo(page, "/spending");
    const expected = recentTransactions(snapshot, month);
    const panel = page.locator(".day-list");
    await expect(panel.getByRole("heading", { level: 2 })).toHaveText("Recent");
    await expect(panel.locator("[data-tx-open]")).toHaveCount(Math.min(8, expected.length));
    await expect(panel.locator("h3.day-head").first()).toHaveText("Today");
    await expect(panel.getByRole("link", { name: "All transactions" })).toHaveAttribute(
      "href",
      /#\/spending\/transactions\?.*from=2030-12-01.*to=2030-12-31/,
    );
    await expect(page.locator('.cal-day[aria-pressed="true"]')).toHaveCount(0);
    await page.locator('.cal-day[data-date="2030-12-03"]').click();
    await expect(panel.getByRole("heading", { level: 2 })).toHaveText("Tue, Dec 3");
    await expect(page.locator('.cal-day[data-date="2030-12-03"]')).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await panel.getByRole("button", { name: "Recent" }).click();
    await expect(panel.getByRole("heading", { level: 2 })).toHaveText("Recent");
    await page.locator('.cal-day[data-date="2030-12-03"]').click();
    await page.locator('.cal-day[data-date="2030-12-03"]').click();
    await expect(panel.getByRole("heading", { level: 2 })).toHaveText("Recent");
  });

  test("the selected ring wins over the today ring", async ({ page }) => {
    await openDemo(page, "/spending");
    const today = page.locator(`.cal-day[data-date="${DEMO_TODAY}"]`);
    await today.click();
    const style = (prop: "boxShadow" | "outlineStyle") =>
      today.evaluate((e, key) => getComputedStyle(e)[key], prop);
    await expect.poll(() => style("outlineStyle")).toBe("solid");
    await expect.poll(() => style("boxShadow")).toBe("none");
  });
});

test.describe("Cash flow", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("Saved leads the strip and the chart fits the first screen", async ({ page }) => {
    await openDemo(page, "/spending?view=cashflow");
    const size = (l: Locator) => l.evaluate((e) => getComputedStyle(e).fontSize);
    await expect(page.locator(".hero-lead .label")).toHaveText("Saved");
    expect(await size(page.locator(".hero-number"))).toBe("17px");
    await expect(page.locator(".hero-stats .hero-fig .label")).toHaveText([
      "Income",
      "Spent",
      "Saving rate",
    ]);
    await expect(page.getByRole("heading", { name: "Income to categories" })).toBeVisible();
    await expect(page.locator(".dash section.card")).toHaveCount(0);
    expect(await bottom(page.locator(".flow-chart svg"))).toBeLessThanOrEqual(900);
    expect((await box(page.locator(".hero-stats"))).height).toBeLessThanOrEqual(56);
  });

  test("Money in stays while net-in rows join the paycheck, and links run through it", async ({
    page,
  }) => {
    await openDemo(page, "/spending?view=cashflow");
    await expect(page.locator(".flow-chart svg")).toBeVisible();
    await expect(page.locator('.sankey-node[data-kind="hub"]')).toHaveCount(1);
    await expect(page.locator('.sankey-link[data-target="group:Housing"]')).toHaveAttribute(
      "data-source",
      "hub",
    );
    await page.locator('.sankey-link[data-target="group:Housing"]').hover({ force: true });
    await expect(page.getByRole("tooltip")).toContainText("Money in to Housing");
  });

  test("Saved comes after the last group", async ({ page }) => {
    await openDemo(page, "/spending?view=cashflow");
    const names = await page
      .locator(".flow-chart svg [data-flow-id]")
      .evaluateAll((els) => els.map((e) => e.getAttribute("data-flow-id")));
    const groups = names.filter((n) => n?.startsWith("group:"));
    expect(names.indexOf("saved")).toBeGreaterThan(names.indexOf(groups.at(-1) ?? ""));
  });
});

for (const width of [390, 375]) {
  test.describe(`phone ${width}`, () => {
    test.use({ viewport: { width, height: 800 } });

    for (const route of [
      "/spending",
      "/spending?p=week:2030-12-09",
      "/spending?p=day:2030-12-09",
      "/spending?p=year:2030-01-01",
      "/spending?view=cashflow",
    ]) {
      test(`no sideways scroll on ${route}`, async ({ page }) => {
        await openDemo(page, route);
        await noSideScroll(page);
      });
    }

    test("cells stay tappable and the blocks stack with Customize beside the first", async ({
      page,
    }) => {
      await openDemo(page, "/spending");
      expect((await box(page.locator(".cal-day").first())).height).toBeGreaterThanOrEqual(40);
      const lead = await box(page.locator(".ov-strip .hero-lead"));
      const bills = await box(page.locator(".ov-strip .strip-bills"));
      const button = await box(page.locator(".ov-strip .customize"));
      expect(bills.y).toBeGreaterThan(lead.y + lead.height - 1);
      expect(Math.abs(button.y - lead.y)).toBeLessThanOrEqual(8);
      expect(button.x + button.width).toBeLessThanOrEqual(width);
    });
  });
}

test.describe("strip rules", () => {
  test("Week and Year holding today keep only the spent figure and Customize", async ({ page }) => {
    for (const p of ["week:2030-12-09", "year:2030-01-01"]) {
      await openDemo(page, `/spending?p=${p}`);
      await expect(page.locator(".hero-stats .hero-fig")).toHaveCount(0);
      await expect(page.locator(".hero-lead .hero-number")).toBeVisible();
    }
  });

  test("a past day has no bills, and stepping back a month drops them too", async ({ page }) => {
    await openDemo(page, "/spending?p=day:2030-12-09");
    await expect(page.locator(".strip-bills")).toHaveCount(0);
    await openDemo(page, "/spending");
    await expect(page.locator(".strip-bills")).toHaveCount(1);
    await page.getByRole("button", { name: "Previous period" }).click();
    await expect(page.locator(".strip-bills")).toHaveCount(0);
  });

  test("an upcoming month shows the bills but no days to go, a past month shows neither", async ({
    page,
  }) => {
    await openDemo(page, "/spending?p=month:2031-01-01");
    await expect(page.locator(".ov-strip")).not.toContainText("days to go");
    await expect(page.locator(".strip-bills")).toHaveCount(1);
    await openDemo(page, "/spending?p=month:2030-09-01");
    await expect(page.locator(".strip-bills")).toHaveCount(0);
    await expect(page.locator(".ov-strip")).not.toContainText("days to go");
  });

  test("Customize lives in the strip on Overview only", async ({ page }) => {
    await openDemo(page, "/spending");
    await expect(
      page.locator(".hero-stats").getByRole("button", { name: "Customize" }),
    ).toBeVisible();
    await openDemo(page, "/spending?view=cashflow");
    await expect(page.getByRole("button", { name: "Customize" })).toHaveCount(0);
  });

  test("Review is reached from the sidebar badge, not the strip", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openDemo(page, "/spending");
    await expect(page.locator(".ov-strip").getByRole("link")).toHaveCount(0);
    await page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: /^Review/ })
      .click();
    await expect(page).toHaveURL(/#\/review/);
  });
});

for (const width of [390, 375]) {
  test(`a day with two bills shows two icons inside its cell at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await openDemo(page, "/spending");
    const day = page.locator(".cal-day:not(.out)", { has: page.locator(".cal-bill") }).first();
    await day.evaluate((el) => {
      const first = el.querySelector(".cal-bill");
      first?.after(first.cloneNode(true));
      el.querySelector(".cal-other")?.remove();
    });
    const cell = await box(day);
    const icons = day.locator(".cal-bill");
    expect(await icons.count()).toBe(2);
    for (const i of [0, 1]) {
      await expect(icons.nth(i)).toBeVisible();
      const b = await box(icons.nth(i));
      expect(b.width).toBeGreaterThan(0);
      expect(b.x).toBeGreaterThanOrEqual(cell.x);
      expect(b.x + b.width).toBeLessThanOrEqual(cell.x + cell.width);
    }
  });
}
