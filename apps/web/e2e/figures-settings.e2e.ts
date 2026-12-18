import { rowCapUse } from "@finances/core";
import { expect, type Page, test } from "@playwright/test";
import { demoConnections } from "../src/fixtureConnections.ts";
import type { AgentConnection } from "../src/lib/connections.ts";
import { openDemo } from "./helpers.ts";
import { openLive } from "./liveApi.ts";

test.use({ timezoneId: "UTC" });

const SIZES = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
];

const bars = (page: Page) =>
  page.locator(".ag-bar").evaluateAll((els) =>
    els.map((el) => ({
      hot: el.classList.contains("hot"),
      width: (el.querySelector("i") as HTMLElement).style.width,
    })),
  );

const writers = (connections: AgentConnection[]) =>
  connections.filter((c) => c.scopes.includes("ledger:write"));

const expected = (connections: AgentConnection[]) =>
  writers(connections).map((c) => {
    const use = rowCapUse(c.rows_today, c.daily_row_cap);
    return { hot: use.hot, width: `${use.percent}%` };
  });

const withUse = (uses: [rows: number, cap: number][]): AgentConnection[] => {
  const [base] = demoConnections();
  if (!base) throw new Error("no demo connection");
  return uses.map(([rows_today, daily_row_cap], i) => ({
    ...base,
    id: `conn${i + 1}`,
    client_name: `Agent ${i + 1}`,
    daily_row_cap,
    rows_today,
  }));
};

test.describe("agents usage bar", () => {
  for (const size of SIZES) {
    test(`demo bar width and tone equal core rowCapUse at ${size.width}`, async ({ page }) => {
      await page.setViewportSize(size);
      await openDemo(page, "/settings/agents");
      await expect(page.locator(".ag-bar")).toHaveCount(1);
      expect(await bars(page)).toEqual(expected(demoConnections()));
      expect(await bars(page)).toEqual([{ hot: false, width: "25%" }]);
    });
  }

  test("hot shows only where core says hot, including a 0 cap and rows above the cap", async ({
    page,
  }) => {
    const cases = withUse([
      [1240, 5000],
      [4474, 5000],
      [4500, 5000],
      [6000, 5000],
      [0, 0],
    ]);
    await openLive(page, "/settings/agents", {
      "GET /api/connections": (r) => r.fulfill({ json: cases }),
    });
    await expect(page.locator(".ag-bar")).toHaveCount(cases.length);
    expect(await bars(page)).toEqual(expected(cases));
    expect((await bars(page)).map((b) => b.hot)).toEqual([false, false, true, true, true]);
  });

  test("a typed cap moves the bar to the core value", async ({ page }) => {
    await openLive(page, "/settings/agents", {
      "GET /api/connections": (r) => r.fulfill({ json: demoConnections() }),
      "PATCH /api/connections/conn1": (r) =>
        r.fulfill({ json: { id: "conn1", daily_row_cap: 1300 } }),
    });
    await page.locator(".ag-bar").hover();
    const cap = page.getByLabel("Daily cap for Claude");
    await cap.fill("1,300");
    await cap.press("Enter");
    await expect(page.locator(".toast")).toContainText("Cap saved");
    const use = rowCapUse(1240, 1300);
    await expect(page.locator(".ag-bar i")).toHaveAttribute("style", `width: ${use.percent}%;`);
    expect(use).toEqual({ percent: 95, hot: true });
    await expect(page.locator(".ag-bar")).toHaveClass(/\bhot\b/);
  });
});

const BEFORE = [
  "\tDec 9\t\nLantern Cafe\n$21\t\nLANTERN CAFE #0412\n$18",
  "\tDec 3\t\nHarbor Gas\n$46\t\nHarbor Gas\n$46",
  "Dec 9\tTransfer to savings\t$200",
  "Nov 30\tCash deposit\t+$80",
  "Dec 9\tBike Works\t$37",
  "Dec 8\tCorner Deli\t$11",
  "Dec 30, 2025\tGift Shop\t$25",
];

test.describe("plaid link review rows", () => {
  for (const size of SIZES) {
    test(`every row amount reads as before at ${size.width}`, async ({ page }) => {
      await page.setViewportSize(size);
      await openDemo(page, "/settings/connections/review?item=item5");
      await page.locator(".px-acct", { hasText: "Harbor Cash Card" }).getByText("Rows").click();
      await expect(page.locator(".px-sect tbody tr")).toHaveCount(BEFORE.length);
      expect(await page.locator(".px-sect tbody tr").allInnerTexts()).toEqual(BEFORE);
    });
  }
});
