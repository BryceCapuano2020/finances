import { expect, test } from "@playwright/test";
import { openDemo, settledText } from "./helpers.ts";

test.beforeEach(async ({ page }) => openDemo(page, "/plan"));

const flex = (page: import("@playwright/test").Page) =>
  page.locator('section.card[aria-label="Flexible"]');

test("the three tiles read Flexible, Bills left and Days left", async ({ page }) => {
  const tiles = page.locator('section[aria-label="Budget pace"] .tile .label');
  await expect(tiles).toHaveText(["Flexible", "Bills left", "Days left"]);
  await expect(page.locator('section[aria-label="Savings"]')).toHaveCount(0);
});

test("there is no Cap button and no Versus usual column", async ({ page }) => {
  await expect(page.getByRole("button", { name: /^Cap / })).toHaveCount(0);
  await expect(page.getByRole("columnheader", { name: "Versus usual" })).toHaveCount(0);
});

test("an over-plan bar is red and no bar is black", async ({ page }) => {
  await page.getByRole("button", { name: "Against plan", exact: true }).click();
  const colors = await page.evaluate(() => {
    const probe = document.createElement("i");
    document.body.append(probe);
    const color = (name: string) => {
      probe.style.color = `var(${name})`;
      return getComputedStyle(probe).color;
    };
    const neg = color("--neg");
    const text = color("--text");
    probe.remove();
    const fills = [...document.querySelectorAll(".plan-row")]
      .filter((row) => row.querySelector(".fill"))
      .map((row) => ({
        over: row.querySelector(".chip.neg") !== null,
        color: getComputedStyle(row.querySelector(".fill") as Element).backgroundColor,
      }));
    return { neg, text, fills };
  });
  const over = colors.fills.filter((f) => f.over);
  expect(over.length).toBeGreaterThan(0);
  for (const f of over) expect(f.color).toBe(colors.neg);
  for (const f of colors.fills) expect(f.color).not.toBe(colors.text);
});

test("turning a category off removes it, updates totals and can be undone", async ({ page }) => {
  await page.getByRole("button", { name: "Against plan", exact: true }).click();
  const total = flex(page).locator(".card-head .aside");
  const before = await settledText(total);
  const flexTile = page
    .locator('section[aria-label="Budget pace"] .tile')
    .filter({ hasText: "Flexible left" })
    .locator(".value");
  const tileBefore = await settledText(flexTile);
  await expect(flex(page).locator("tbody tr").filter({ hasText: "Restaurants" })).toHaveCount(1);
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page
    .getByRole("switch", { name: "Include Restaurants" })
    .setChecked(false, { force: true });
  await expect(flex(page).locator("tbody tr").filter({ hasText: "Restaurants" })).toHaveCount(0);
  await expect(total).not.toHaveText(before);
  await expect(flexTile).not.toHaveText(tileBefore);
  const off = page.locator('section[aria-label="Turned off"]');
  await expect(off).toContainText("Restaurants");
  await off.getByRole("switch", { name: "Include Restaurants" }).click({ force: true });
  await expect(flex(page).locator("tbody tr").filter({ hasText: "Restaurants" })).toHaveCount(1);
  await expect(total).toHaveText(before);
  await expect(flexTile).toHaveText(tileBefore);
});

test("Show unused reveals categories with no plan and $0 spent", async ({ page }) => {
  const pets = flex(page).locator("tbody tr").filter({ hasText: "Pets" });
  await expect(pets).toHaveCount(0);
  await page.getByRole("switch", { name: "Show unused" }).setChecked(true, { force: true });
  await expect(pets).toHaveCount(1);
  await page.getByRole("button", { name: "Against plan", exact: true }).click();
  await expect(pets.locator("td").nth(1)).toHaveText("$0");
  await expect(pets.locator("td").nth(2)).toHaveText("Set");
  await expect(pets.locator("td").nth(3)).toHaveText("Avg $0");
  await page.getByRole("switch", { name: "Show unused" }).setChecked(false, { force: true });
  await expect(pets).toHaveCount(0);
});

test("switches stay hidden until Edit and the Rollover column is gone", async ({ page }) => {
  await expect(page.getByRole("switch", { name: /^Include / })).toHaveCount(0);
  await expect(page.getByRole("columnheader", { name: "Rollover" })).toHaveCount(0);
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(page.getByRole("switch", { name: "Include Restaurants" })).toHaveCount(1);
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("switch", { name: /^Include / })).toHaveCount(0);
});

test("Bills left equals what is still due across the bills", async ({ page }) => {
  const rows = page.locator('section[aria-label="Bills"] tbody tr');
  const n = await rows.count();
  let total = 0;
  for (let i = 0; i < n; i++) {
    const row = rows.nth(i);
    if (await row.locator(".chip.pos").count()) continue;
    total += Number((await row.locator("td").nth(2).innerText()).replace(/[^0-9.-]/g, ""));
  }
  const tile = page
    .locator('section[aria-label="Budget pace"] .tile')
    .filter({ hasText: "Bills left" })
    .locator(".value");
  await expect(tile).toHaveText(
    new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 0,
    }).format(total),
  );
});
