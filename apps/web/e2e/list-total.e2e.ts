import { expect, type Page, type Route, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openDemo } from "./helpers.ts";
import { openLive } from "./liveApi.ts";

const figure = (page: Page) => page.locator(".list-total");
const cents = (text: string) => Number(text.replace(/[^\d]/g, ""));

const splitRow = () => {
  const template = demoSnapshot().transactions[0];
  if (!template) throw new Error("fixture changed");
  return {
    ...template,
    id: "split",
    merchant: "Big Store",
    rawDescription: "BIG STORE 12",
    amountCents: -9000,
    pending: false,
    date: "2026-12-05",
    categoryId: "shopping",
    splits: [
      { categoryId: "groceries", amountCents: -6000 },
      { categoryId: "shopping", amountCents: -3000 },
    ],
  };
};

test("a searched list adds up to its day headings", async ({ page }) => {
  await openDemo(page, "/spending/transactions?q=market&from=2026-12-01&to=2026-12-31");
  await expect(figure(page).locator(".label")).toHaveText("Spent");
  const days = await page.locator(".day-head .num").allTextContents();
  const sum = days.reduce((total, text) => total + cents(text), 0);
  expect(cents((await figure(page).locator(".value").textContent()) ?? "")).toBe(sum);
});

test("a list nothing narrows has no total", async ({ page }) => {
  await openDemo(page, "/spending/transactions");
  await expect(page.locator(".tx-block").first()).toBeVisible();
  await expect(figure(page)).toHaveCount(0);
});

test("money in says received with a plus", async ({ page }) => {
  await openDemo(page, "/spending/transactions?dir=in");
  await expect(figure(page).locator(".label")).toHaveText("Received");
  await expect(figure(page).locator(".value")).toHaveText(/^\+\$/);
});

for (const width of [1440, 768, 390])
  test(`a category filter shows only the part of a split at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const asked: string[] = [];
    await openLive(page, "/spending/transactions?cat=groceries", {
      "GET /api/snapshot": (r: Route) =>
        r.fulfill({ json: { ...demoSnapshot(), transactions: [splitRow()] } }),
      "GET /api/transactions": (r: Route) => r.fulfill({ json: [splitRow()] }),
      "GET /api/transactions/total": (r: Route) => {
        asked.push(new URL(r.request().url()).search);
        return r.fulfill({ json: { label: "spent", cents: 6000 } });
      },
    });
    const row = page.locator(".tx-block");
    await expect(row).toContainText("Groceries");
    await expect(row).toContainText("$60");
    await expect(row).not.toContainText("$90");
    await expect(page.locator(".day-head .num")).toHaveText("$60");
    await expect(figure(page).locator(".value")).toHaveText("$60");
    expect(asked.at(-1)).toContain("categoryId=groceries");
    const gap = await figure(page).evaluate(
      (el) =>
        el.getBoundingClientRect().top -
        (el.previousElementSibling?.getBoundingClientRect().bottom ?? 0),
    );
    expect(gap).toBeLessThanOrEqual(24);
    const below = await figure(page).evaluate((el) => {
      const head = document.querySelector(".day-head") as HTMLElement;
      const text =
        head.getBoundingClientRect().top + Number.parseFloat(getComputedStyle(head).paddingTop);
      return text - el.getBoundingClientRect().bottom;
    });
    expect(Math.round(below)).toBe(width > 900 ? 16 : 24);
  });

test("undo after recategorizing a split drawn as its part keeps the row's own category", async ({
  page,
}) => {
  const sent: { categoryId?: string }[] = [];
  await openLive(page, "/spending/transactions?cat=groceries", {
    "GET /api/snapshot": (r: Route) =>
      r.fulfill({ json: { ...demoSnapshot(), transactions: [splitRow()] } }),
    "GET /api/transactions": (r: Route) => r.fulfill({ json: [splitRow()] }),
    "PATCH /api/transactions/split": (r: Route) => {
      sent.push(r.request().postDataJSON());
      return r.fulfill({ json: {} });
    },
  });
  await expect(page.locator(".tx-block")).toHaveCount(1);
  await page.keyboard.press("j");
  await page.keyboard.press("c");
  await page.locator(".tx-picker").getByRole("button", { name: "Travel" }).click();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => sent.length).toBe(2);
  expect(sent[1]?.categoryId).toBe("shopping");
});

test("a row waiting to be deleted leaves the total at once", async ({ page }) => {
  const asked: string[][] = [];
  await openLive(page, "/spending/transactions?cat=groceries", {
    "GET /api/snapshot": (r: Route) =>
      r.fulfill({ json: { ...demoSnapshot(), transactions: [splitRow()] } }),
    "GET /api/transactions": (r: Route) => r.fulfill({ json: [splitRow()] }),
    "GET /api/transactions/total": (r: Route) => {
      asked.push(new URL(r.request().url()).searchParams.getAll("without"));
      return r.fulfill({ json: null });
    },
  });
  await page.locator(".tx-block .tx-main").click();
  await page.locator(".drawer").getByRole("button", { name: "Delete" }).click();
  await expect.poll(() => asked.at(-1)).toEqual(["split"]);
});
