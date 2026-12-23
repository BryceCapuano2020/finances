import {
  addMonths,
  DEMO_TODAY,
  demoSnapshot,
  monthOf,
  type Snapshot,
  windowed,
} from "@finances/core";
import { expect, type Page, test } from "@playwright/test";
import { openLive } from "./liveApi.ts";

test.use({ timezoneId: "UTC" });

const full = demoSnapshot();
const loaded = windowed(full, `${addMonths(monthOf(DEMO_TODAY), -4)}-01`);
const past = addMonths(monthOf(DEMO_TODAY), -2);

const trendLine = async (page: Page, snapshot: Snapshot) => {
  await openLive(page, `/budget?p=month:${past}-01`, {
    "GET /api/snapshot": (r) => r.fulfill({ json: snapshot }),
  });
  await page.locator("a.plan-link").first().hover();
  const line = page.locator(".trend-tip svg path").first();
  await expect(line).toBeVisible();
  return line.getAttribute("d");
};

test("the hover trend of a past month draws the months before the loaded rows", async ({
  browser,
}) => {
  const lines: (string | null)[] = [];
  for (const snapshot of [full, loaded]) {
    const page = await browser.newPage();
    lines.push(await trendLine(page, snapshot));
    await page.close();
  }
  expect(lines[1]).toBe(lines[0]);
});
