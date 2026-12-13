import { expect, type Page, test } from "@playwright/test";
import { goTo, openDemo } from "./helpers.ts";

const JAN = "/plan?p=month:2031-01-01";
const NOV = "/plan?p=month:2030-11-01";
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
  await page.getByRole("button", { name: "Turn off", exact: true }).click();
  await page
    .locator("label.switch")
    .filter({ has: page.getByRole("switch", { name: `Include ${category}` }) })
    .click();
  await page.getByRole("button", { name: "Done", exact: true }).click();
};

test("a $0 plan on a bill keeps it in Bills", async ({ page }) => {
  await openDemo(page, "/plan");
  await view(page, "Against plan");
  await setPlan(page, "Bills", "Rent", "0");
  await expect(row(page, "Bills", "Rent")).toHaveCount(1);
  await expect(row(page, "Flexible", "Rent")).toHaveCount(0);
  const aside = await group(page, "Flexible").locator(".card-head .aside").innerText();
  expect(cents(aside.split(" of ")[0] ?? "")).toBe(cents(await tileValue(page, "Flexible")));
});

test("a $0 plan on Gym keeps the row and the focus", async ({ page }) => {
  await openDemo(page, "/plan");
  await setPlan(page, "Bills", "Gym", "0");
  const gym = row(page, "Bills", "Gym");
  await expect(gym).toHaveCount(1);
  await expect(gym.getByRole("button", { name: "Set plan for Gym" })).toBeFocused();
  expect(cents(await tileValue(page, "Bills left"))).toBe(8400);
});

test("Overview flexible spent counts only included categories", async ({ page }) => {
  await openDemo(page, "/plan");
  await turnOff(page, "Groceries");
  const plan = await tileValue(page, "Flexible");
  await goTo(page, "/spending");
  const lead = page.locator(".hero-lead");
  await expect(lead.locator(".label")).toHaveText("Flexible spent");
  await expect(lead.locator(".hero-number")).toHaveText(plan);
});

test("projected flexible leaves out turned off categories on Plan and Overview", async ({
  page,
}) => {
  await openDemo(page, "/plan");
  const projected = async () =>
    cents(
      ((await tile(page, "Days left").innerText()).match(/Projected flexible \$([\d,]+)/) ??
        [])[1] ?? "0",
    );
  const before = await projected();
  await turnOff(page, "Groceries");
  const after = await projected();
  expect(after).toBeLessThan(before);
  await goTo(page, "/spending");
  await expect(page.getByText(`Projected flexible`).first()).toBeVisible();
  const side = await page.locator(".hero-body").innerText();
  expect(cents((side.match(/Projected flexible\s+\$([\d,]+)/) ?? [])[1] ?? "0")).toBe(after);
});

test("a closed month compares the full month and its chip equals its card", async ({ page }) => {
  await openDemo(page, NOV);
  const flexible = tile(page, "Flexible");
  await expect(flexible).not.toContainText("by today");
  const chip = cents(await flexible.locator(".chip").innerText());
  const aside = await group(page, "Flexible").locator(".card-head .aside").innerText();
  const [spent, avg] = aside.split(" of avg ").map(cents);
  expect(chip).toBe((spent ?? 0) - (avg ?? 0));
});

test("a closed month shows its Bills card read only", async ({ page }) => {
  await openDemo(page, NOV);
  await expect(group(page, "Bills")).toHaveCount(1);
  await expect(row(page, "Bills", "Rent")).toHaveCount(1);
  await expect(group(page, "Bills").getByRole("button", { name: /plan for/ })).toHaveCount(0);
});

test("Suggest keeps typed plans and fills only the empty rows", async ({ page }) => {
  await openDemo(page, JAN);
  await view(page, "Against plan");
  await setPlan(page, "Flexible", "Restaurants", "300");
  await page.getByRole("button", { name: "Suggest a budget" }).click();
  await expect(page.getByLabel("Restaurants suggestion")).toHaveCount(0);
  await expect(page.getByLabel("Groceries suggestion")).toHaveCount(1);
  await page.getByRole("button", { name: "Save budget" }).click();
  await expect(
    row(page, "Flexible", "Restaurants").getByRole("button", { name: "Edit plan for Restaurants" }),
  ).toHaveText("$300");
  await expect(
    row(page, "Flexible", "Groceries").getByRole("button", { name: "Edit plan for Groceries" }),
  ).toBeVisible();
});

test("a bill with no stream or paid charge shows no due date", async ({ page }) => {
  await openDemo(page, "/plan");
  await expect(row(page, "Bills", "Gym").locator("td").nth(1)).toHaveText("");
});

test("Overview Bills paid total equals the Plan Bills card", async ({ page }) => {
  await openDemo(page, "/plan");
  const aside = (await group(page, "Bills").locator(".card-head .aside").innerText()).replace(
    /\s+paid$/,
    "",
  );
  await goTo(page, "/spending");
  const side = (await page.locator(".hero-body").innerText()).replace(/\s+/g, " ");
  expect(side).toContain(`Bills paid ${aside}`);
});
