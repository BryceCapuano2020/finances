import { billsView, DEMO_TODAY, demoSnapshot } from "@finances/core";
import { expect, type Page, test } from "@playwright/test";
import { flexibleCents, flexibleRowSums, goTo, openDemo } from "./helpers.ts";

const NOV = "/budget?p=month:2026-11-01";
const group = (page: Page, name: string) => page.locator(`section.card[aria-label="${name}"]`);
const row = (page: Page, name: string, category: string) =>
  group(page, name).locator("tbody tr").filter({ hasText: category });
const tile = (page: Page, label: string) =>
  page
    .locator('section[aria-label="Budget pace"] .tile')
    .filter({ has: page.locator(".label", { hasText: new RegExp(`^${label}$`) }) });
const tileValue = (page: Page, label: string) => tile(page, label).locator(".value").innerText();
const view = (page: Page, name: "Against plan" | "Against avg month") =>
  page.getByRole("button", { name, exact: true }).click();
const cents = (text: string) => Math.round(Number(text.replace(/[^0-9.-]/g, "")) * 100);
const setPlan = async (page: Page, name: string, category: string, dollars: string) => {
  await row(page, name, category)
    .getByRole("button", { name: new RegExp(`plan for ${category}`) })
    .click();
  await page.keyboard.type(dollars);
  await page.keyboard.press("Enter");
};
const turnOff = async (page: Page, category: string) => {
  await page.getByRole("button", { name: "Choose categories", exact: true }).click();
  await page
    .locator("label.switch")
    .filter({ has: page.getByRole("switch", { name: `Include ${category}` }) })
    .click();
  await page.getByRole("button", { name: "Done", exact: true }).click();
};

test("a $0 on a bill is refused and keeps it in Bills", async ({ page }) => {
  await openDemo(page, "/budget");
  await view(page, "Against plan");
  await setPlan(page, "Bills", "Streaming", "0");
  await expect(row(page, "Bills", "Streaming")).toHaveCount(1);
  await expect(row(page, "Flexible", "Streaming")).toHaveCount(0);
  await expect(row(page, "Unplanned", "Streaming")).toHaveCount(0);
  await view(page, "Against avg month");
  expect((await flexibleRowSums(page)).spent).toBe(
    flexibleCents(await tileValue(page, "Flexible")),
  );
});

test("a $0 on a bill keeps the row and its amount, and Bills left counts quarterly Insurance in its month (owner decision 2026-12-21)", async ({
  page,
}) => {
  await openDemo(page, "/budget");
  await setPlan(page, "Bills", "Streaming", "0");
  const bill = row(page, "Bills", "Streaming");
  await expect(bill).toHaveCount(1);
  await expect(page.getByRole("alert")).toHaveText("Invalid");
  await page.keyboard.press("Escape");
  await expect(bill.getByRole("button", { name: "Edit plan for Streaming" })).toHaveText("$16");
  expect(cents(await tileValue(page, "Bills remaining"))).toBe(
    billsView(demoSnapshot(), "2026-12", DEMO_TODAY).leftCents,
  );
});

test("Overview flexible spent counts only included categories", async ({ page }) => {
  await openDemo(page, "/budget");
  await turnOff(page, "Groceries");
  const plan = await tileValue(page, "Flexible");
  await goTo(page, "/spending");
  const lead = page.locator(".hero-lead");
  await expect(lead.locator(".label")).toHaveText("Flexible spending");
  await expect(lead.locator(".hero-number")).toHaveText(plan);
});

test("the flexible tile and its chip leave out turned off categories on Plan and Overview", async ({
  page,
}) => {
  await openDemo(page, "/budget");
  const chip = () =>
    tile(page, "Flexible").locator(".compare-chip > span[aria-hidden]").innerText();
  const before = await tileValue(page, "Flexible");
  await turnOff(page, "Groceries");
  const after = await tileValue(page, "Flexible");
  expect(after).not.toBe(before);
  const planChip = await chip();
  await goTo(page, "/spending");
  await expect(page.locator(".hero-number")).toHaveText(after);
  // The gap shows in the Against view now that the strip has no chip.
  await page.getByRole("button", { name: "Customize" }).click();
  await page.getByRole("radio", { name: "Difference only", exact: true }).check();
  await expect(page.locator(".hero-number")).toHaveText(new RegExp(`^[-+\u2212]?\\${planChip}$`));
});

test("a closed month compares the full month and its chip equals its card", async ({ page }) => {
  await openDemo(page, NOV);
  const flexible = tile(page, "Flexible");
  await expect(flexible).not.toContainText("by today");
  const chip = cents(await flexible.locator(".compare-chip > span[aria-hidden]").innerText());
  const { spent, avg } = await flexibleRowSums(page);
  expect(chip).toBe(Math.abs(spent - avg));
});

test("a closed month shows its Bills card read only", async ({ page }) => {
  await openDemo(page, NOV);
  await expect(group(page, "Bills")).toHaveCount(1);
  await expect(row(page, "Bills", "Rent")).toHaveCount(1);
  await expect(group(page, "Bills").getByRole("button", { name: /plan for/ })).toHaveCount(0);
});

test("a paid bill shows the date of its charge", async ({ page }) => {
  await openDemo(page, "/budget");
  await expect(row(page, "Bills", "Gym").locator("td").nth(1)).toHaveText("Dec 3");
});
