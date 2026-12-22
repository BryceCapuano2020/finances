import { netWorthView, wealthTimeline } from "@finances/core";
import { expect, type Page, test } from "@playwright/test";
import { DEMO_TODAY, demoNetWorth, demoSnapshot } from "../src/fixtures.ts";
import { openDemo } from "./helpers.ts";
import { openLive } from "./liveApi.ts";

const RANGES = ["1M", "3M", "6M", "YTD", "1Y", "ALL"] as const;
const dollars = (text: string | null) => Number((text ?? "").replace(/[^0-9]/g, ""));
const card = (page: Page) => page.locator("section.networth");
const json = (body: unknown) => ({ contentType: "application/json", body: JSON.stringify(body) });

const pickRange = async (page: Page, range: string) => {
  await card(page)
    .getByRole("group", { name: "Range" })
    .getByRole("button", { name: range })
    .click();
  await expect(card(page).locator(".hchart svg")).toHaveAttribute("data-from", /.+/);
};

const readTable = async (page: Page) => {
  await card(page).getByRole("button", { name: "Table" }).click();
  const rows = await card(page).locator("tbody tr").all();
  const out = [];
  for (const row of rows) {
    const cells = await row.locator("td").allInnerTexts();
    out.push({ date: await row.getAttribute("data-date"), cells: cells.map(dollars) });
  }
  await card(page).getByRole("button", { name: "Table" }).click();
  return out;
};

test.describe("wealth timeline at 1440", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("draws cash, investments, debt and a net worth line with a legend and end labels", async ({
    page,
  }) => {
    await openDemo(page, "/wealth");
    const c = card(page);
    await expect(c.locator('[data-band="cash"] path')).toHaveCount(2);
    await expect(c.locator('[data-band="investments"] path')).toHaveCount(2);
    await expect(c.locator('[data-band="debt"] path')).toHaveCount(2);
    await expect(c.locator('[data-band="other"]')).toHaveCount(0);
    await expect(c.locator(".wealth-net")).toHaveCount(1);
    await expect(c.locator(".wealth-legend li")).toHaveText([
      "Cash",
      "Investments",
      "Debt",
      "Net worth",
    ]);
    await expect(c.locator(".value")).toHaveText("$167,785");
    const ends = c.locator(".hchart-end");
    await expect(ends).toHaveCount(4);
    const text = (await ends.allTextContents()).join("|");
    expect(text).toContain("Cash$56,800");
    expect(text).toContain("Investments$119,600");
    expect(text).toContain("Debt$8,615");
    expect(text).toContain("Net worth$167,785");
    const legendNames = (await c.locator(".wealth-legend li").allInnerTexts()).sort();
    const endNames = (await c.locator(".hchart-end-name").allTextContents()).sort();
    expect(legendNames).toEqual(endNames);
  });

  test("the zero line sits between the cash band and the debt band", async ({ page }) => {
    await openDemo(page, "/wealth");
    const c = card(page);
    const zero = await c.locator(".hchart-zero").getAttribute("y1");
    const cash = await c.locator('[data-band="cash"]').boundingBox();
    const debt = await c.locator('[data-band="debt"]').boundingBox();
    const line = await c.locator(".hchart-zero").boundingBox();
    expect(zero).not.toBeNull();
    expect((cash?.y ?? 0) + (cash?.height ?? 0)).toBeGreaterThanOrEqual((line?.y ?? 0) - 4);
    expect(debt?.y ?? 0).toBeGreaterThanOrEqual((line?.y ?? 0) - 4);
  });

  for (const range of RANGES) {
    test(`${range} bands sum to net worth on every day and the chip matches core`, async ({
      page,
    }) => {
      await openDemo(page, "/wealth");
      await pickRange(page, range);
      const rows = await readTable(page);
      expect(rows.length).toBeGreaterThan(0);
      for (const { cells } of rows) {
        const [cash = 0, investments = 0, debt = 0, net = 0] = cells;
        expect(Math.abs(cash + investments - debt - net)).toBeLessThanOrEqual(2);
      }
      const view = netWorthView(demoNetWorth(true), demoSnapshot().accounts, DEMO_TODAY, range);
      const chip = card(page).locator(".chip [aria-hidden]");
      const expected = Math.round(Math.abs(view.changeCents) / 100);
      expect(dollars(await chip.first().textContent())).toBe(expected);
      const timeline = wealthTimeline(
        demoNetWorth(true),
        demoSnapshot().accounts,
        DEMO_TODAY,
        range,
      );
      await expect(card(page).locator(".hchart svg")).toHaveAttribute(
        "data-from",
        timeline.days[0]?.date ?? "",
      );
      await expect(card(page).locator(".hchart svg")).toHaveAttribute("data-to", DEMO_TODAY);
    });
  }

  test("1Y chip reads the L4 figure", async ({ page }) => {
    await openDemo(page, "/wealth");
    await expect(card(page).locator(".chip").first()).toContainText("↑$37,310");
  });

  test("hover shows the table row for that day and clears on leave", async ({ page }) => {
    await openDemo(page, "/wealth");
    await pickRange(page, "1M");
    const rows = await readTable(page);
    const svg = card(page).locator("svg[role=slider]");
    const box = await svg.boundingBox();
    const left = Number(await card(page).locator(".hchart svg").getAttribute("data-margin-left"));
    const plotW = Number(await card(page).locator(".hchart svg").getAttribute("data-plot-w"));
    for (const share of [0.02, 0.5, 0.98]) {
      await page.mouse.move((box?.x ?? 0) + left + plotW * share, (box?.y ?? 0) + 60);
      const tip = card(page).locator(".hchart-tip");
      await expect(tip).toBeVisible();
      const date = await tip.getAttribute("data-date");
      const row = rows.find((r) => r.date === date);
      expect(row).toBeDefined();
      const shown = (await tip.locator("strong").allInnerTexts()).map(dollars);
      const [net, cash, investments, debt] = shown;
      expect([cash, investments, debt, net]).toEqual(row?.cells);
      await expect(card(page).locator(".hchart-cross")).toHaveCount(1);
    }
    await page.mouse.move(5, 5);
    await expect(card(page).locator(".hchart-tip")).toHaveCount(0);
    await expect(card(page).locator(".hchart-cross")).toHaveCount(0);
  });

  test("keyboard moves the readout a day, to the ends, and clears it", async ({ page }) => {
    await openDemo(page, "/wealth");
    const slider = card(page).locator("svg[role=slider]");
    await slider.focus();
    const tip = card(page).locator(".hchart-tip");
    await page.keyboard.press("End");
    const lastDate = await tip.getAttribute("data-date");
    expect(lastDate).toBe(DEMO_TODAY);
    await page.keyboard.press("ArrowLeft");
    expect(await tip.getAttribute("data-date")).toBe("2026-12-09");
    await page.keyboard.press("ArrowRight");
    expect(await tip.getAttribute("data-date")).toBe(DEMO_TODAY);
    await page.keyboard.press("Home");
    expect(await tip.getAttribute("data-date")).toBe("2025-12-10");
    const text = (await slider.getAttribute("aria-valuetext")) ?? "";
    for (const name of ["Net worth", "Cash", "Investments", "Debt"]) expect(text).toContain(name);
    await page.keyboard.press("Escape");
    await expect(tip).toHaveCount(0);
  });

  test("y axis labels come from core and include $0 with a minus only below it", async ({
    page,
  }) => {
    await openDemo(page, "/wealth");
    const timeline = wealthTimeline(demoNetWorth(true), demoSnapshot().accounts, DEMO_TODAY, "1Y");
    const svg = card(page).locator(".hchart svg");
    const plotH = Number(await svg.getAttribute("data-plot-h"));
    const labels = svg.locator("text.hchart-text[x='-12']");
    const shown = await labels.evaluateAll((els) =>
      els.map((el) => ({ text: el.textContent ?? "", y: Number(el.getAttribute("y")) })),
    );
    expect(shown.length).toBe(timeline.axis.ticks.length);
    for (const tick of timeline.axis.ticks) {
      const at = plotH - tick.position * plotH;
      const match = shown.find((s) => Math.abs(s.y - at) < 0.5);
      expect(match?.text).toBe(tick.label);
    }
    expect(shown.some((s) => s.text === "$0")).toBe(true);
    const below = timeline.axis.ticks.filter((t) => t.cents < 0).map((t) => t.label);
    expect(shown.filter((s) => s.text.startsWith("-")).length).toBe(below.length);
  });

  test("end labels do not overlap or clip", async ({ page }) => {
    await openDemo(page, "/wealth");
    await expectEndLabelsClear(page);
  });

  test("the Table toggle swaps the chart for a captioned table", async ({ page }) => {
    await openDemo(page, "/wealth");
    const toggle = card(page).getByRole("button", { name: "Table" });
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await expect(card(page).locator(".hchart")).toHaveCount(0);
    await expect(card(page).locator("caption")).toHaveClass("sr");
    await expect(card(page).locator("caption")).toHaveText(
      "Net worth by cash, investments and debt over 1Y",
    );
    await expect(card(page).locator('thead th[scope="col"]')).toHaveText([
      "Date",
      "Cash",
      "Investments",
      "Debt",
      "Net worth",
    ]);
    const rows = await card(page).locator("tbody tr").all();
    expect(rows.length).toBe(13);
    expect(await rows[0]?.getAttribute("data-date")).toBe(DEMO_TODAY);
    await card(page)
      .getByRole("group", { name: "Range" })
      .getByRole("button", { name: "1M" })
      .click();
    await expect(card(page).locator("tbody tr")).toHaveCount(31);
    await toggle.click();
    await expect(card(page).locator(".hchart")).toHaveCount(1);
    await page.reload();
    await expect(card(page).getByRole("button", { name: "Table" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  test("the chart has a name and the legend swatches are hidden from the tree", async ({
    page,
  }) => {
    await openDemo(page, "/wealth");
    await expect(
      card(page).getByRole("slider", { name: "Net worth by cash, investments and debt over 1Y" }),
    ).toBeVisible();
    const swatches = card(page).locator(".wealth-legend .swatch");
    expect(await swatches.count()).toBe(4);
    for (const s of await swatches.all()) await expect(s).toHaveAttribute("aria-hidden", "true");
  });

  test("backfill off moves the bands and the headline together", async ({ page }) => {
    await openDemo(page, "/wealth");
    const before = await card(page).locator(".value").innerText();
    await card(page).getByRole("switch").setChecked(false, { force: true });
    const rows = await readTable(page);
    for (const { cells } of rows) {
      const [cash = 0, investments = 0, debt = 0, net = 0] = cells;
      expect(Math.abs(cash + investments - debt - net)).toBeLessThanOrEqual(2);
    }
    await expect(card(page).locator(".value")).toHaveText(before);
  });
});

for (const width of [390, 375]) {
  test.describe(`wealth timeline at ${width}`, () => {
    test.use({ viewport: { width, height: 800 }, hasTouch: true });

    test("fits the screen with a short legend, a 200 px plot and clear labels", async ({
      page,
    }) => {
      await openDemo(page, "/wealth");
      const svg = card(page).locator(".hchart svg");
      expect(await svg.getAttribute("data-plot-h")).toBe("200");
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
      const legend = await card(page).locator(".wealth-legend").boundingBox();
      expect(legend?.height ?? 0).toBeLessThanOrEqual(2 * 24);
      const chips = await card(page)
        .getByRole("group", { name: "Range" })
        .locator("button")
        .evaluateAll(
          (els) => new Set(els.map((e) => Math.round(e.getBoundingClientRect().top))).size,
        );
      expect(chips).toBe(1);
      for (const range of RANGES) {
        await pickRange(page, range);
        await expectEndLabelsClear(page);
      }
    });

    test("the table fits without clipping or page scroll", async ({ page }) => {
      await openDemo(page, "/wealth");
      await card(page).getByRole("button", { name: "Table" }).click();
      for (const range of ["1M", "ALL"]) {
        await card(page)
          .getByRole("group", { name: "Range" })
          .getByRole("button", { name: range, exact: true })
          .click();
        const clipped = await card(page)
          .locator("th, td")
          .evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth).length);
        expect(clipped).toBe(0);
        const wrap = await card(page)
          .locator(".wealth-table-wrap")
          .evaluate((e) => ({
            scroll: e.scrollWidth,
            client: e.clientWidth,
          }));
        expect(wrap.scroll).toBeLessThanOrEqual(wrap.client);
        const page_ = await page.evaluate(() => ({
          scroll: document.documentElement.scrollWidth,
          width: window.innerWidth,
        }));
        expect(page_.scroll).toBe(page_.width);
      }
    });

    test("a tap pins the tip and a tap outside clears it", async ({ page }) => {
      await openDemo(page, "/wealth");
      const svg = card(page).locator(".hchart svg");
      const box = await svg.boundingBox();
      await page.touchscreen.tap((box?.x ?? 0) + (box?.width ?? 0) / 2, (box?.y ?? 0) + 60);
      await expect(card(page).locator(".hchart-tip")).toBeVisible();
      await page.touchscreen.tap(width / 2, 4);
      await expect(card(page).locator(".hchart-tip")).toHaveCount(0);
    });
  });
}

const expectEndLabelsClear = async (page: Page) => {
  const svg = card(page).locator(".hchart svg");
  const frame = await svg.boundingBox();
  const boxes = await card(page)
    .locator(".hchart-end")
    .evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
      }),
    );
  const ordered = boxes.toSorted((a, b) => a.top - b.top);
  ordered.forEach((b, i) => {
    const next = ordered[i + 1];
    if (next) expect(b.bottom).toBeLessThanOrEqual(next.top + 0.5);
    expect(b.right).toBeLessThanOrEqual((frame?.x ?? 0) + (frame?.width ?? 0) + 0.5);
    expect(b.top).toBeGreaterThanOrEqual((frame?.y ?? 0) - 0.5);
    expect(b.bottom).toBeLessThanOrEqual((frame?.y ?? 0) + (frame?.height ?? 0) + 0.5);
  });
};

test.describe("wealth timeline shapes", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  const account = (id: string, type: string, balance: number) => ({
    ...demoSnapshot().accounts[0],
    id,
    name: id,
    type,
    balanceCents: balance,
    closedOn: undefined,
  });
  const point = (date: string, cash: number, investments: number, debt: number, other = 0) => ({
    date,
    cashCents: cash,
    investmentsCents: investments,
    otherCents: other,
    assetsCents: cash + investments + other,
    liabilitiesCents: debt,
  });
  const days = ["2026-11-10", "2026-11-25", "2026-12-10"];

  test("draws an Other band and legend entry when an other account exists", async ({ page }) => {
    const accounts = [
      account("c", "cash", 1_000_000),
      account("i", "investment", 2_000_000),
      account("h", "other", 40_000_000),
      account("d", "credit", -500_000),
    ];
    await openLive(page, "/wealth", {
      "GET /api/snapshot": (r) => r.fulfill(json({ ...demoSnapshot(), accounts })),
      "GET /api/net-worth": (r) =>
        r.fulfill(
          json([
            point(days[0] ?? "", 1_000_000, 2_000_000, -500_000),
            point(days[1] ?? "", 1_000_000, 2_000_000, -500_000, 40_000_000),
            point(days[2] ?? "", 1_000_000, 2_000_000, -500_000, 40_000_000),
          ]),
        ),
    });
    const c = card(page);
    await expect(c.locator('[data-band="other"]')).toHaveCount(1);
    await expect(c.locator(".wealth-legend li")).toHaveText([
      "Cash",
      "Investments",
      "Other",
      "Debt",
      "Net worth",
    ]);
    await expect(c.locator(".hchart-end").filter({ hasText: "Other" })).toContainText("$400,000");
    await c.getByRole("button", { name: "Table" }).click();
    await expect(c.locator('thead th[scope="col"]')).toHaveText([
      "Date",
      "Cash",
      "Investments",
      "Other",
      "Debt",
      "Net worth",
    ]);
  });

  test("draws no Debt band and keeps the axis at zero when nothing is owed", async ({ page }) => {
    const accounts = [account("c", "cash", 1_000_000), account("i", "investment", 2_000_000)];
    await openLive(page, "/wealth", {
      "GET /api/snapshot": (r) => r.fulfill(json({ ...demoSnapshot(), accounts })),
      "GET /api/net-worth": (r) =>
        r.fulfill(
          json([
            point(days[0] ?? "", 900_000, 2_000_000, 0),
            point(days[2] ?? "", 1_000_000, 2_000_000, 0),
          ]),
        ),
    });
    const c = card(page);
    await expect(c.locator('[data-band="debt"]')).toHaveCount(0);
    await expect(c.locator(".wealth-legend li")).toHaveText(["Cash", "Investments", "Net worth"]);
    const labels = await c
      .locator("svg text.hchart-text[x='-12']")
      .evaluateAll((els) => els.map((e) => e.textContent));
    expect(labels.at(-1)).toBe("$0");
  });

  test("draws points and a $0 change for a single day", async ({ page }) => {
    const accounts = [account("c", "cash", 1_000_000), account("d", "credit", -500_000)];
    await openLive(page, "/wealth", {
      "GET /api/snapshot": (r) => r.fulfill(json({ ...demoSnapshot(), accounts })),
      "GET /api/net-worth": (r) => r.fulfill(json([point(DEMO_TODAY, 1_000_000, 0, -500_000)])),
    });
    const c = card(page);
    await expect(c.locator(".chip").first()).toContainText("↑$0");
    await expect(c.locator('[data-band="cash"] path')).toHaveCount(0);
    await expect(c.locator('[data-band="cash"] circle')).toHaveCount(1);
  });
});
