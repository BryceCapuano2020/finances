import { expect, test } from "@playwright/test";
import { openDemo, settledText } from "./helpers.ts";

const vertices = (d: string): number[][] =>
  [...d.matchAll(/[ML]([\d.-]+) ([\d.-]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);

test("fixed bills show no drift against a prorated usual", async ({ page }) => {
  await openDemo(page, "/budget");
  for (const name of ["Rent", "Gas & electric", "Gym", "Internet", "Streaming"]) {
    const row = page.locator("tbody tr").filter({ hasText: name }).first();
    await expect(row.locator("td.drift")).toHaveText("");
  }
});

test("labels with hyphens are not set in tabular figures", async ({ page }) => {
  await openDemo(page, "/budget");
  const features = await page
    .locator('section[aria-label="Non-monthly"] h2')
    .evaluate((el) => getComputedStyle(el).fontFeatureSettings);
  expect(features).not.toContain("tnum");
  await expect(page.locator('section[aria-label="Non-monthly"] h2')).toHaveText("Non-monthly");
});

test("sinking funds show a readable due date aligned with the row", async ({ page }) => {
  await openDemo(page, "/budget");
  const due = page.getByLabel("Due date for Insurance");
  await expect(due).toHaveValue(/^[A-Z][a-z]{2} \d{1,2}, \d{4}$/);
  const row = page.locator('section[aria-label="Sinking funds"] tbody tr').first();
  const center = async (sel: string) => {
    const box = (await row.locator(sel).first().boundingBox()) ?? { y: 0, height: 0 };
    return box.y + box.height / 2;
  };
  const target = await center("td.target");
  const saved = await center("td.saved");
  const setAside = await center("td.setaside");
  await expect
    .poll(async () => Math.abs((await center("td.target")) - (await center("td.setaside"))))
    .toBeLessThanOrEqual(2);
  expect(Math.abs(target - saved)).toBeLessThanOrEqual(4);
});

test.describe("investments chart", () => {
  test("ends on the portfolio total without a spike and has room under the heading", async ({
    page,
  }) => {
    await openDemo(page, "/accounts");
    const s = page.locator('section[aria-label="Investment performance"]');
    await s.scrollIntoViewIfNeeded();
    const d = (await s.locator(".hchart-line").getAttribute("d")) ?? "";
    const v = vertices(d);
    const last = v.at(-1) ?? [0, 0];
    const prev = v.at(-2) ?? [0, 0];
    expect(Math.abs(last[1] - prev[1])).toBeLessThan(10);
    const tile = await settledText(
      s.locator(".tile").filter({ hasText: "Portfolio value" }).locator(".value"),
    );
    const box = (await s.locator("svg").boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
    await page.mouse.move(box.x + box.width - 8, box.y + 80);
    await expect(s.locator(".hchart-tip strong")).toHaveText(tile);
    const heading = (await s.locator("h2").boundingBox()) ?? { y: 0, height: 0 };
    const firstTile = (await s.locator(".tile").first().boundingBox()) ?? { y: 0 };
    expect(firstTile.y - (heading.y + heading.height)).toBeGreaterThanOrEqual(12);
  });
});

test("both pace lines start at $0 on the baseline", async ({ page }) => {
  await openDemo(page, "/");
  const s = page.locator('section[aria-label="Spending pace"]');
  const line = vertices((await s.locator(".hchart-line").getAttribute("d")) ?? "");
  const ref = vertices((await s.locator(".hchart-reference").getAttribute("d")) ?? "");
  const bottom = Math.max(...ref.map((p) => p[1] ?? 0), ...line.map((p) => p[1] ?? 0));
  expect(line[0]?.[1]).toBe(bottom);
  expect(ref[0]?.[1]).toBe(bottom);
  await expect(s.locator("svg text").filter({ hasText: "$0" })).toHaveCount(1);
});

test("the pace chart axis runs from $0 to a round top that covers the usual line", async ({
  page,
}) => {
  await openDemo(page, "/");
  const s = page.locator('section[aria-label="Spending pace"]');
  const labels = await s
    .locator("svg text.hchart-text")
    .evaluateAll((els) =>
      els.filter((e) => !e.getAttribute("data-date")).map((e) => e.textContent ?? ""),
    );
  expect(labels.length).toBeGreaterThanOrEqual(3);
  expect(labels.length).toBeLessThanOrEqual(5);
  expect(labels).toContain("$0");
  const top = (await s.locator(".hchart-reference").getAttribute("d")) ?? "";
  const ys = [...top.matchAll(/[ML]([\d.-]+) ([\d.-]+)/g)].map((m) => Number(m[2]));
  expect(Math.min(...ys)).toBeGreaterThanOrEqual(0);
  const firstGridY = Number(await s.locator(".hchart-grid").first().getAttribute("y1"));
  expect(firstGridY).toBeLessThanOrEqual(Math.min(...ys) + 1);
});
