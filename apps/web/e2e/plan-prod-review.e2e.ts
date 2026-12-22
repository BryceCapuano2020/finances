import { expect, type Page, test } from "@playwright/test";
import { openDemo, openUnplanned } from "./helpers.ts";

const group = (page: Page, name: string) => page.locator(`section.card[aria-label="${name}"]`);

test.beforeEach(async ({ page }) => openDemo(page, "/budget"));

test("a bill paid by its due date shows no Late, and a bill not yet due shows Unpaid", async ({
  page,
}) => {
  const statuses = group(page, "Bills").locator("tbody tr td:nth-child(5)");
  await expect(statuses.locator(".bill-paid").first()).toBeVisible();
  await expect(
    group(page, "Bills").locator("tbody tr").filter({ hasText: "Internet" }).locator(".bill-paid"),
  ).toHaveCount(1);
  await expect(statuses.locator(".bill-late")).toHaveCount(0);
  await expect(group(page, "Bills")).not.toContainText(/\$[\d,]+ left/);
  const upcoming = statuses.locator(".bill-unpaid");
  expect(await upcoming.count()).toBeGreaterThan(0);
  await expect(upcoming.first()).toHaveText("Unpaid");
  const header = await group(page, "Bills").locator(".card-head .aside").innerText();
  const amounts = [...header.matchAll(/\$([\d,]+)/g)].map((m) =>
    Number((m[1] ?? "0").replaceAll(",", "")),
  );
  expect(amounts).toHaveLength(2);
  const [paid = 0, total = 0] = amounts;
  expect(paid).toBeLessThanOrEqual(total);
});

test("Non-monthly compares nothing against a zero average", async ({ page }) => {
  const yearly = group(page, "Non-monthly");
  await expect(yearly.locator(".card-head .aside")).not.toContainText("avg");
  await expect(yearly.locator(".bar-tick")).toHaveCount(0);
  await expect(yearly.locator(".compare-chip")).toHaveCount(0);
  await expect(yearly.locator("tbody .bar")).toHaveCount(0);
});

test("Non-monthly rows with no spend, plan or average sit under unused", async ({ page }) => {
  await openUnplanned(page, "/budget?p=month:2027-01-01");
  const yearly = group(page, "Non-monthly");
  for (const row of await yearly.locator("tbody tr").all()) {
    const text = await row.innerText();
    expect(text).toMatch(/\$[1-9]/);
  }
});
