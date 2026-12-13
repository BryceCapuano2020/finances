import { expect, test } from "@playwright/test";
import { openDemo, settledText } from "./helpers.ts";

test.beforeEach(async ({ page }) => openDemo(page, "/plan"));

const flex = (page: import("@playwright/test").Page) =>
  page.locator('section.card[aria-label="Flex"]');

test("the three tiles read Flex left, Bills left and Days left", async ({ page }) => {
  const tiles = page.locator('section[aria-label="Budget pace"] .tile .label');
  await expect(tiles).toHaveText(["Flex left", "Bills left", "Days left"]);
  await expect(page.locator('section[aria-label="Savings"]')).toHaveCount(0);
});

test("there is no Cap button and no Versus usual column", async ({ page }) => {
  await expect(page.getByRole("button", { name: /^Cap / })).toHaveCount(0);
  await expect(page.getByRole("columnheader", { name: "Versus usual" })).toHaveCount(0);
});

test("an over-budget bar is red and no bar is black", async ({ page }) => {
  const colors = await page.evaluate(() => {
    const probe = document.createElement("i");
    probe.style.color = "var(--neg)";
    document.body.append(probe);
    const neg = getComputedStyle(probe).color;
    const text = (() => {
      probe.style.color = "var(--text)";
      return getComputedStyle(probe).color;
    })();
    probe.remove();
    const fills = [...document.querySelectorAll(".budget-grid tr")]
      .filter((row) => row.querySelector(".fill"))
      .map((row) => ({
        over: row.querySelector("td.left.neg") !== null,
        color: getComputedStyle(row.querySelector(".fill") as Element).backgroundColor,
      }));
    return { neg, text, fills };
  });
  const over = colors.fills.filter((f) => f.over);
  expect(over.length).toBeGreaterThan(0);
  for (const f of over) expect(f.color).toBe(colors.neg);
  for (const f of colors.fills) expect(f.color).not.toBe(colors.text);
});

test("a paid fixed bill is not amber", async ({ page }) => {
  const rent = page.locator('section[aria-label="Fixed"] tbody tr').filter({ hasText: "Rent" });
  const accent = await page.evaluate(() => {
    const probe = document.createElement("i");
    probe.style.color = "var(--accent)";
    document.body.append(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  });
  await expect(rent.locator(".fill")).toHaveCSS("background-color", accent);
});

test("turning a category off removes it, updates totals and can be undone", async ({ page }) => {
  const total = flex(page).locator(".card-head .aside");
  const before = await settledText(total);
  const flexTile = page
    .locator('section[aria-label="Budget pace"] .tile')
    .filter({ hasText: "Flex left" })
    .locator(".value");
  const tileBefore = await settledText(flexTile);
  await expect(flex(page).locator("tbody tr").filter({ hasText: "Restaurants" })).toHaveCount(1);
  await page.getByRole("button", { name: "Edit" }).click();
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

test("Show unused reveals categories at $0 planned and $0 spent", async ({ page }) => {
  const pets = flex(page).locator("tbody tr").filter({ hasText: "Pets" });
  await expect(pets).toHaveCount(0);
  await page.getByRole("switch", { name: "Show unused" }).setChecked(true, { force: true });
  await expect(pets).toHaveCount(1);
  await expect(pets.locator(".cell-input")).toHaveValue("$0");
  await expect(pets.locator("td.spent")).toHaveText("$0");
  await page.getByRole("switch", { name: "Show unused" }).setChecked(false, { force: true });
  await expect(pets).toHaveCount(0);
});

test("switches stay hidden until Edit and the Rollover column is gone", async ({ page }) => {
  await expect(page.getByRole("switch", { name: /^Include / })).toHaveCount(0);
  await expect(page.getByRole("columnheader", { name: "Rollover" })).toHaveCount(0);
  await page.getByRole("button", { name: "Edit" }).click();
  await expect(page.getByRole("switch", { name: "Include Restaurants" })).toHaveCount(1);
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("switch", { name: /^Include / })).toHaveCount(0);
});

test("Bills left equals what is left across the Fixed rows", async ({ page }) => {
  const left = await page.locator('section[aria-label="Fixed"] td.left').allInnerTexts();
  const total = left.reduce((sum, t) => sum + Math.max(0, Number(t.replace(/[^0-9.-]/g, ""))), 0);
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
