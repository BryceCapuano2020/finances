import { expect, type Locator, type Page, test } from "@playwright/test";
import { openDemo, openNetInDemo } from "./helpers.ts";

const NOV = "p=month:2030-11-01";
const DEC = "p=month:2030-12-01";
const flow = (page: Page, period: string) => openDemo(page, `/spending?view=cashflow&${period}`);
const dollars = (text: string): number => Number(text.replace(/[^0-9.]/g, ""));
const signedBy = (text: string, cents: number | null): number =>
  (cents !== null && cents < 0 ? -1 : 1) * dollars(text);
const chipDollars = async (chip: Locator): Promise<number> => {
  const under = /^Down/.test((await chip.locator(".sr").textContent()) ?? "");
  return (under ? -1 : 1) * dollars(await chip.locator("span[aria-hidden]").innerText());
};
const sumOf = (values: number[]) => values.reduce((a, b) => a + b, 0);
const nearSum = (values: number[], total: number) =>
  expect(Math.abs(sumOf(values) - total)).toBeLessThanOrEqual(values.length / 2);
const press = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();
const tableRows = async (page: Page) =>
  page.locator(".flow-table tbody tr").evaluateAll((rows) =>
    rows.map((row) => ({
      child: row.classList.contains("child"),
      cells: [...row.querySelectorAll("th, td")].map((c) => c.textContent?.trim() ?? ""),
      cents: [...row.querySelectorAll("th, td")].map((c) =>
        c.hasAttribute("data-cents") ? Number(c.getAttribute("data-cents")) : null,
      ),
    })),
  );

test.describe("figures add up", () => {
  test("Budget chips add up to the header within half a dollar a chip (check 8) and Groceries matches the Breakdown", async ({
    page,
  }) => {
    await openDemo(page, `/budget?${NOV}`);
    const flexible = page.locator("section", {
      has: page.getByRole("heading", { name: "Flexible" }),
    });
    const chips = await flexible.locator(".plan-row td:last-child .chip, .plan-row .chip").all();
    const header = page
      .locator('section[aria-label="Budget pace"] .tile', { hasText: "Flexible" })
      .locator(".delta, .chip")
      .first();
    expect(chips.length).toBeGreaterThan(3);
    nearSum(await Promise.all(chips.map(chipDollars)), await chipDollars(header));
    const groceries = await page
      .locator(".plan-row", { hasText: "Groceries" })
      .locator("td.num")
      .first()
      .innerText();
    await openDemo(page, `/spending?${NOV}`);
    const row = page.locator('section.breakdown li[data-category="Groceries"] .amount');
    await expect(row).toHaveText(groceries);
  });

  test("the Overview Breakdown rows add up to its total within half a dollar a row (check 8)", async ({
    page,
  }) => {
    await openDemo(page, `/spending?${NOV}`);
    const rows = await page.locator("section.breakdown > ul > li > .amount").allInnerTexts();
    const total = await page.locator("section.breakdown .total").innerText();
    nearSum(rows.map(dollars), dollars(total));
    await page.getByRole("button", { name: /^Other/ }).click();
    await expect(page.locator("section.breakdown .reveal")).toHaveAttribute("data-open", "true");
    const inside = await page.locator("section.breakdown li li > .amount").allTextContents();
    const other = await page.locator("section.breakdown li:has(.more) > .amount").innerText();
    nearSum(inside.map(dollars), dollars(other));
  });

  for (const [period, projected] of [
    [NOV, false],
    [DEC, true],
  ] as const) {
    test(`Cash flow Change adds up to its group within half a dollar a row, check 8 (${projected ? "projected" : "closed month"})`, async ({
      page,
    }) => {
      await flow(page, period);
      await press(page, "Categories");
      if (projected) await press(page, "Projected");
      await press(page, "Table");
      const rows = await tableRows(page);
      const header = await page.locator(".flow-table thead th").allInnerTexts();
      const change = header.indexOf("Change");
      const net = header.indexOf("Net");
      for (let i = 0; i < rows.length; i += 1) {
        const group = rows[i];
        if (!group || group.child || !rows[i + 1]?.child) continue;
        const kids: typeof rows = [];
        for (let k = i + 1; rows[k]?.child; k += 1) kids.push(rows[k] as (typeof rows)[number]);
        const kidsChange = kids.map((k) =>
          k.cells[change] === "-" ? 0 : signedBy(k.cells[change] ?? "", k.cents[change] ?? null),
        );
        nearSum(
          kids.map((k) => dollars(k.cells[net] ?? "")),
          dollars(group.cells[net] ?? ""),
        );
        nearSum(kidsChange, signedBy(group.cells[change] ?? "", group.cents[change] ?? null));
      }
    });
  }

  test("a projected month compares with the average month", async ({ page }) => {
    await flow(page, DEC);
    await press(page, "Categories");
    await press(page, "Projected");
    await press(page, "Table");
    const rows = await tableRows(page);
    const header = await page.locator(".flow-table thead th").allInnerTexts();
    const row = rows.find((r) => r.cells[0] === "Groceries");
    const groceries = row?.cells ?? [];
    expect(
      dollars(groceries[header.indexOf("Net")] ?? "") -
        dollars(groceries[header.indexOf("Avg month")] ?? ""),
    ).toBe(
      signedBy(
        groceries[header.indexOf("Change")] ?? "",
        row?.cents[header.indexOf("Change")] ?? null,
      ),
    );
  });

  test("a net-in node keeps one sign in the amount and the chip", async ({ page }) => {
    await openNetInDemo(page, `/spending?view=cashflow&${DEC}`);
    await press(page, "Compare to avg month");
    const value = page.locator('.sankey-node[data-id="in:shopping"] .sankey-value');
    await expect(value).toContainText("+$");
    await expect(value.locator(".sankey-chip")).toHaveText(/^\+\$/);
  });
});

test.describe("cash flow labels and view", () => {
  for (const [kind, param] of [
    ["year", "p=year:2030-01-01"],
    ["week", "p=week:2030-12-02"],
    ["day", "p=day:2030-12-03"],
  ] as const) {
    test(`the average is labelled for its own ${kind}`, async ({ page }) => {
      await flow(page, param);
      await press(page, `Compare to avg ${kind}`);
      await press(page, "Table");
      await expect(page.getByRole("columnheader", { name: `Avg ${kind}` })).toBeVisible();
      await expect(page.locator("main")).not.toContainText(/avg month/i);
    });
  }

  test("Table and Compare stay on when the period changes", async ({ page }) => {
    await flow(page, DEC);
    await press(page, "Compare to avg month");
    await press(page, "Table");
    await page.evaluate(() => {
      window.location.hash = "#/spending?view=cashflow&p=month:2030-11-01";
    });
    await expect(page.locator(".flow-table")).toBeVisible();
    await expect(page.getByRole("button", { name: "Compare to avg month" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });
});

test.describe("cash flow chart pointer", () => {
  const lit = (page: Page) =>
    page
      .locator(".sankey-link")
      .evaluateAll(
        (links) => links.filter((l) => l.getAttribute("fill-opacity") === "0.42").length,
      );

  test("a left band lights only its own link", async ({ page }) => {
    await flow(page, DEC);
    await page.locator('.sankey-node[data-id="inc:paycheck"] rect').first().hover();
    const own = await page.locator('.sankey-link[data-source="inc:paycheck"]').count();
    expect(await lit(page)).toBe(own);
  });

  test("the tooltip follows the nearest band and clears only when leaving the chart", async ({
    page,
  }) => {
    await flow(page, DEC);
    const svg = page.locator("svg.sankey");
    await svg.scrollIntoViewIfNeeded();
    const box = (await svg.boundingBox())!;
    const tip = page.getByRole("tooltip");
    await page.mouse.move(box.x + 20, box.y + box.height * 0.3);
    await expect(tip).toBeVisible();
    await page.mouse.move(box.x + box.width * 0.45, box.y + box.height - 8);
    await expect(tip).toBeVisible();
    await page.mouse.move(box.x + box.width / 2, box.y - 60);
    await expect(tip).toBeHidden();
  });

  test("a thin band can be hovered", async ({ page }) => {
    await flow(page, DEC);
    const thin = await page.locator(".sankey-node").evaluateAll((nodes) => {
      const found = nodes
        .map((n) => ({
          id: n.getAttribute("data-id"),
          h: n.querySelector("rect")?.getBoundingClientRect().height ?? 99,
        }))
        .filter((n) => n.h < 3);
      return found[0]?.id ?? null;
    });
    test.skip(thin === null, "no thin band in this data");
    const rect = page.locator(`.sankey-node[data-id="${thin}"] rect`).first();
    await rect.hover({ force: true });
    await expect(page.getByRole("tooltip")).toBeVisible();
  });

  test("clicking a node does not scroll the page far and keeps the panel in view", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await flow(page, DEC);
    await press(page, "Categories");
    const node = page.locator('.sankey-node[data-id="cat:groceries"]');
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const before = await page.evaluate(() => window.scrollY);
    await node.click();
    const panel = page.getByRole("complementary", { name: "Groceries detail" });
    await expect(panel).toBeVisible();
    const after = await page.evaluate(() => window.scrollY);
    expect(after - before).toBeLessThan(300);
    const top = (await panel.boundingBox())!.y;
    expect(top).toBeLessThan(900);
  });
});

test.describe("cash flow on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true });

  test("the chart fits the screen and a tap shows the tooltip", async ({ page }) => {
    await flow(page, DEC);
    const svg = page.locator("svg.sankey");
    await svg.scrollIntoViewIfNeeded();
    const box = (await svg.boundingBox())!;
    expect(box.width).toBeLessThanOrEqual(375);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      375,
    );
    await page.touchscreen.tap(box.x + 20, box.y + box.height * 0.3);
    await expect(page.getByRole("tooltip")).toBeVisible();
  });
});

test.describe("spending chart tooltip", () => {
  const plot = (page: Page) => page.locator('section[aria-label="Spending pace"] .spend-plot');

  test("Difference is Spent less the average from exact cents, within a dollar (check 9), and the tooltip stays inside the plot", async ({
    page,
  }) => {
    await openDemo(page, "/spending");
    await plot(page).scrollIntoViewIfNeeded();
    const box = (await plot(page).boundingBox())!;
    const tip = page.getByTestId("spend-tip");
    let lastLeft = -1;
    for (let step = 1; step < 40; step += 1) {
      await page.mouse.move(box.x + (box.width * step) / 40, box.y + box.height / 2);
      await expect(tip).toBeVisible();
      const text = await tip.innerText();
      const read = (label: string) =>
        text.match(new RegExp(`${label}\\s*([+\\u2212-]?\\$[\\d,]+)`))?.[1];
      const spent = read("Spent");
      const avg = read("Avg to date");
      const difference = read("Difference");
      const marked = tip.locator("[data-cents]").first();
      const differenceCents = (await marked.count())
        ? await marked.getAttribute("data-cents")
        : null;
      const spend = (text: string) => (text.startsWith("+") ? -dollars(text) : dollars(text));
      if (spent && avg && difference)
        expect(
          Math.abs(spend(spent) - spend(avg) - signedBy(difference, Number(differenceCents))),
        ).toBeLessThanOrEqual(1);
      const rect = (await tip.boundingBox())!;
      expect(rect.x).toBeGreaterThanOrEqual(box.x - 1);
      expect(rect.x + rect.width).toBeLessThanOrEqual(box.x + box.width + 1);
      expect(rect.y).toBeGreaterThanOrEqual(box.y - 1);
      expect(rect.x).toBeGreaterThanOrEqual(lastLeft - 1);
      lastLeft = rect.x;
      const rows = await tip
        .locator(".spend-tip-row")
        .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
      for (const h of rows) expect(h).toBeLessThan(24);
    }
  });
});
