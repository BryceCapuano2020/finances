import { expect, type Page, type Route, test } from "@playwright/test";
import { demoInvestments, demoSnapshot } from "../src/fixtures.ts";
import { openLive } from "./liveApi.ts";

const SIZES = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
];
const LUMP = "monarch:old";
const PATH = encodeURIComponent(LUMP);

const snapshotWith = (part: boolean, rest: number) => {
  const base = demoSnapshot();
  return {
    ...base,
    accounts: base.accounts.map((a) => {
      if (a.id === "brokerage")
        return {
          ...a,
          id: LUMP,
          source: "monarch" as const,
          name: "Old investments",
          balanceCents: rest,
        };
      if (a.id === "ira" && part)
        return { ...a, partOf: LUMP, partCents: 5_820_000, partOn: "2030-11-01" };
      return a;
    }),
  };
};

const open = async (page: Page, part = true, rest = 2_000_000) => {
  const sent: string[] = [];
  const spy = (body: unknown) => (r: Route) => {
    sent.push(`${r.request().method()} ${r.request().postData() ?? ""}`.trim());
    return r.fulfill({ json: body });
  };
  await openLive(page, `/wealth/account/${PATH}`, {
    "GET /api/snapshot": (r) => r.fulfill({ json: snapshotWith(part, rest) }),
    [`PATCH /api/accounts/${PATH}`]: spy({ changeId: "c1" }),
    "POST /api/changes/c1/undo": spy({}),
    "GET /api/investments/performance": (r) =>
      r.fulfill({ json: demoInvestments("2026-09-01", "2026-12-10") }),
  });
  await expect(page.getByRole("heading", { name: /^Old investments/ })).toBeVisible();
  return sent;
};

const closeButton = (page: Page) => page.getByRole("button", { name: /^Close account/ });

for (const size of SIZES)
  test(`closes a partly replaced imported account with Undo at ${size.width}`, async ({
    page,
  }, info) => {
    await page.setViewportSize(size);
    const sent = await open(page);
    await expect(closeButton(page)).toBeInViewport({ ratio: 1 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    const shot = (name: string) =>
      page.screenshot({
        path: info.outputPath(`${name}-${size.width}.png`),
        scale: "css",
        animations: "disabled",
      });
    await expect(page.getByRole("main").getByText("$20,000")).toBeVisible();
    await shot("close-1-page");

    await closeButton(page).focus();
    await page.keyboard.press("Enter");
    const worth = page.getByRole("region", { name: "Net worth" });
    await expect(worth.locator(".caution")).toHaveText("-$20,000");
    expect(sent).toEqual([]);
    await expect(page.getByRole("button", { name: /^Confirm close/ })).toHaveAccessibleName(
      "Confirm close -$20,000",
    );
    await shot("close-2-confirm");
    await page.getByRole("button", { name: "Confirm close" }).click();
    await expect(page.getByText(/^Old investments.* closed$/)).toBeVisible();
    await expect(page.getByText("Closed", { exact: true })).toBeVisible();
    await expect(closeButton(page)).toHaveCount(0);
    await shot("close-3-closed");
    await page.getByRole("button", { name: "Undo" }).click();
    await expect.poll(() => sent).toEqual(['PATCH {"closed":true}', "POST {}"]);
    await expect(page.getByRole("main").getByText("Old investments").first()).toBeVisible();
  });

test("closes from the panel on Wealth and leaves the person there", async ({ page }) => {
  const sent = await open(page);
  await page.goto("/#/wealth");
  await page.locator(`a[data-account-id="${LUMP}"]`).click();
  await page
    .locator(".obj-panel")
    .getByRole("button", { name: /^Close account/ })
    .click();
  await page.getByRole("button", { name: "Confirm close" }).click();
  await expect(page.locator(".obj-panel")).toHaveCount(0);
  await expect(page).toHaveURL(/#\/wealth$/);
  await expect.poll(() => sent).toEqual(['PATCH {"closed":true}']);
});

test("offers no close while nothing has replaced part of the account", async ({ page }) => {
  await open(page, false);
  await expect(closeButton(page)).toHaveCount(0);
});

test("closes nothing until confirmed", async ({ page }) => {
  const sent = await open(page);
  await closeButton(page).click();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(closeButton(page)).toBeVisible();
  expect(sent).toEqual([]);
});

test("names no amount when the rest rounds to nothing", async ({ page }) => {
  await open(page, true, 49);
  await closeButton(page).click();
  await expect(page.getByRole("button", { name: /^Confirm close/ })).toHaveAccessibleName(
    "Confirm close",
  );
  await expect(page.getByRole("region", { name: "Net worth" })).not.toContainText("Change");
});
