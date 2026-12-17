import {
  type ActivitySort,
  activityOrder,
  apportionShown,
  type CashFlowModeView,
  cashFlowViews,
  categoryActivity,
  DEMO_TODAY,
  demoSnapshot,
  formatDollars,
  formatNet,
  formatSigned,
  type Snapshot,
} from "@finances/core";
import { expect, type Page, test } from "@playwright/test";
import { netInDemoSnapshot } from "../src/fixtures.ts";

test.use({ timezoneId: "UTC" });

const FROM = "2030-12-01";
const TO = "2030-12-31";
const BASE_HEIGHT = 420;
const MIN_BAR = 3;

const DEMOS = [
  { name: "demo", snapshot: demoSnapshot() as Snapshot },
  { name: "demo=net-in", snapshot: netInDemoSnapshot() as unknown as Snapshot },
];

const open = async (page: Page, demo: string) => {
  await page.goto(`/?${demo}#/plan/cash-flow?p=month:${FROM}`);
  await page.locator(".sankey-node").first().waitFor();
};

const views = (snapshot: Snapshot) => cashFlowViews(snapshot, FROM, TO, DEMO_TODAY);

const nodeRect = (page: Page, id: string) =>
  page.locator(`.sankey-node[data-id="${id}"] rect`).first();

const heightOf = async (page: Page, selector: string) =>
  Number(await page.locator(selector).first().getAttribute("height"));

const checkChart = async (page: Page, mode: CashFlowModeView) => {
  const ids = await page
    .locator(".sankey-node")
    .evaluateAll((els) => els.map((el) => el.getAttribute("data-id") ?? ""));
  expect(ids.length).toBeGreaterThan(3);
  for (const id of ids) {
    const core = mode.chart.nodes.find((n) => n.id === id);
    if (!core) throw new Error(`no core node ${id}`);
    const h = await heightOf(page, `.sankey-node[data-id="${id}"] rect`);
    expect(h, id).toBeCloseTo(Math.max(MIN_BAR, core.share * BASE_HEIGHT), 6);
    const hatch = page.locator(`.sankey-node[data-id="${id}"] [data-projected]`);
    if (core.projectedFill > 0) {
      expect(Number(await hatch.getAttribute("height")), id).toBeCloseTo(h * core.projectedFill, 6);
    } else {
      await expect(hatch, id).toHaveCount(0);
    }
    await nodeRect(page, id).hover({ force: true });
    const tip = page.locator(".sankey-tip");
    const share = core.sharePercent === null ? "-" : `${core.sharePercent}%`;
    await expect(tip, id).toContainText(new RegExp(`Share of income\\s*${share}`));
  }
  await page.mouse.move(1, 1);
};

for (const { name, snapshot } of DEMOS) {
  for (const width of [1440, 390]) {
    test.describe(`Cash flow figures in ?${name} at ${width}`, () => {
      test.use({ viewport: { width, height: 900 } });

      test("hovered nodes show the core share, heights and projected outline", async ({ page }) => {
        await open(page, name);
        const { soFar, projected } = views(snapshot);
        await checkChart(page, soFar);
        await page.getByRole("button", { name: "Categories", exact: true }).click();
        await checkChart(page, soFar);
        await page.getByRole("button", { name: "Projected", exact: true }).click();
        await checkChart(page, projected);
      });

      test("the panel shows the core Saved figure and sorts by core activityOrder", async ({
        page,
      }) => {
        await open(page, name);
        const { soFar } = views(snapshot);
        await expect(page.locator(".hero-lead .hero-number")).toHaveText(
          formatSigned(soFar.headline.savedCents),
        );
        await page.getByRole("button", { name: "Categories", exact: true }).click();
        const busiest = soFar.chart.nodes
          .filter((n) => n.categoryId && (n.kind === "category" || n.kind === "netIn"))
          .map((n) => ({
            node: n,
            rows: categoryActivity(snapshot, n.categoryId ?? "", FROM, TO),
          }))
          .sort((a, b) => b.rows.length - a.rows.length)[0];
        if (!busiest) throw new Error("no category node");
        expect(busiest.rows.length).toBeGreaterThan(2);
        await page.locator(`.sankey-node[data-id="${busiest.node.id}"]`).click();
        const panel = page.locator(".flow-panel");
        await expect(panel.locator(".flow-trio .value").first()).toHaveText(
          formatNet(busiest.node.panelCents),
        );
        for (const sort of ["biggest", "smallest"] as ActivitySort[]) {
          const label = sort === "biggest" ? "Biggest" : "Smallest";
          await panel.getByRole("button", { name: label, exact: true }).click();
          const shown = await panel.locator(".flow-tx").first().locator("li .num").allInnerTexts();
          const dollars = apportionShown(busiest.rows.map((t) => t.amountCents));
          const byId = new Map(busiest.rows.map((t, i) => [t.id, dollars[i] ?? 0]));
          const expected = activityOrder(busiest.rows, sort).map((t) =>
            formatDollars(Math.abs(byId.get(t.id) ?? 0)),
          );
          expect(shown.map((s) => s.replace("+", ""))).toEqual(expected);
        }
      });
    });
  }
}

test("a node whose usual by today equals its average shows the average once", async ({ page }) => {
  await open(page, "demo");
  const housing = views(demoSnapshot()).soFar.nodes.find((n) => n.id === "group:Housing");
  expect(housing?.usualCents).toBeNull();
  expect(housing?.hasUsual).toBe(true);
  await nodeRect(page, "group:Housing").hover({ force: true });
  const tip = page.locator(".sankey-tip");
  await expect(tip).toContainText(
    new RegExp(`Avg month\\s*\\${formatDollars(housing?.avgCents ?? 0)}`),
  );
  await expect(tip).not.toContainText("Avg by today");
  await page.mouse.move(1, 1);
  await page.getByRole("button", { name: "Table", exact: true }).click();
  const row = page.locator("tr", { hasText: "Housing" }).first();
  await expect(row.locator("td").nth(2)).toHaveText("-");
});
