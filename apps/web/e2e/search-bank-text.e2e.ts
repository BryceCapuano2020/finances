import { expect, type Page, type Route, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openLive } from "./liveApi.ts";

const rows = () => {
  const template = demoSnapshot().transactions[0];
  if (!template) throw new Error("fixture changed");
  const row = (id: string, merchant: string, rawDescription: string, day: number) => ({
    ...template,
    id,
    merchant,
    rawDescription,
    notes: "",
    date: `2026-12-0${day}`,
  });
  return [
    row("zelle", "Zelle", "Zelle payment to Riley Example Conf# 00AB", 2),
    row("cafe", "Riley Cafe", "RILEY CAFE 12", 3),
    row("shop", "Corner Market", "CORNER MARKET 12", 4),
  ];
};

const open = (page: Page) =>
  openLive(page, "/spending/transactions", {
    "GET /api/snapshot": (r: Route) =>
      r.fulfill({ json: { ...demoSnapshot(), transactions: rows() } }),
    "GET /api/transactions": (r: Route) => r.fulfill({ json: rows() }),
  });

for (const width of [1440, 768, 390])
  test(`search finds a person in the bank's text and shows why at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await open(page);
    const search = page.getByRole("searchbox", { name: "Search" });
    await search.fill("riley example");
    await expect(page.locator(".tx-block")).toHaveCount(1);
    const why = page.locator(".tx-block .bank-hit");
    await expect(why.locator("mark")).toHaveText("Riley Example");
    await expect(why).toBeInViewport();
    const box = await why.boundingBox();
    const mark = await why.locator("mark").boundingBox();
    expect((mark?.x ?? 0) + (mark?.width ?? 0)).toBeLessThanOrEqual(
      (box?.x ?? 0) + (box?.width ?? 0) + 1,
    );
    await search.fill("riley cafe");
    await expect(page.locator(".tx-block")).toHaveCount(1);
    await expect(why).toHaveCount(0);
  });

test("the search palette lists a name hit before a bank text hit", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Search" }).first().click();
  await page.getByRole("combobox").fill("riley");
  const found = page.getByRole("option").filter({ hasText: "Dec" });
  await expect(found.first()).toContainText("Riley Cafe");
  await expect(found.nth(1).locator(".bank-hit mark")).toHaveText("Riley");
});
