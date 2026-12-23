import { expect, type Page, type Route, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openDemo, pick } from "./helpers.ts";
import { openLive } from "./liveApi.ts";

test.use({ timezoneId: "UTC" });

const manual = {
  "GET /api/snapshot": (r: Route) =>
    r.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        ...demoSnapshot(),
        accounts: demoSnapshot().accounts.map((a) =>
          a.id === "card1" ? { ...a, source: "manual" } : a,
        ),
      }),
    }),
};

// Opened by its link, not a click: the row starts below the fold in a day box WebKit skips
// drawing, so scrolling to it and clicking depends on when that box and the fonts are laid out.
const gym = demoSnapshot().transactions.find(
  (t) => t.accountId === "card1" && t.merchant === "Ironworks Gym",
);

const openAmount = async (page: Page, sent: unknown[]) => {
  page.on("request", (r) => {
    if (r.method() !== "GET" && r.url().includes("/api/")) sent.push(r.postDataJSON());
  });
  await openLive(page, `/spending/transactions?tx=${gym?.id}`, manual);
  return page.locator(".drawer").getByLabel("Amount");
};

for (const text of ["1,5", "$1,000.005", "abc"]) {
  test(`panel amount ${text} is flagged and not saved`, async ({ page }) => {
    const sent: unknown[] = [];
    const amount = await openAmount(page, sent);
    await amount.fill(text);
    await amount.press("Tab");
    await expect(amount).toHaveAttribute("aria-invalid", "true");
    await expect(page.locator(".drawer").getByRole("alert")).toHaveText("Invalid");
    expect(sent).toEqual([]);
    await amount.fill("12");
    await expect(amount).toHaveAttribute("aria-invalid", "false");
  });
}

test("panel amount above the cap is refused", async ({ page }) => {
  const sent: unknown[] = [];
  const amount = await openAmount(page, sent);
  await amount.fill("99999999999");
  await amount.press("Tab");
  await expect(amount).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator(".drawer").getByRole("alert")).toHaveText("Too large");
  expect(sent).toEqual([]);
});

test("rule amount keeps every digit and says Too large", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  await page.getByRole("button", { name: "New rule" }).click();
  const editor = page.getByRole("complementary", { name: "New rule" });
  await pick(editor, "Add condition", "Amount out");
  await page.keyboard.type("1000000000");
  await expect(editor.getByLabel("Value")).toHaveValue("$1,000,000,000");
  await expect(editor).toContainText("Too large");
});

test("an unreadable Min amount is flagged and clears when fixed", async ({ page }) => {
  await openDemo(page, "/spending/transactions");
  await page.getByRole("button", { name: "More filters" }).click();
  const min = page.getByLabel("Min amount");
  await min.fill("$1,000.005");
  await expect(min).toHaveAttribute("aria-invalid", "true");
  await min.fill("$1,000");
  await expect(min).toHaveAttribute("aria-invalid", "false");
  await min.fill("1,5");
  await expect(min).toHaveAttribute("aria-invalid", "true");
});
