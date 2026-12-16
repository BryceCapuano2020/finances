import { expect, test } from "@playwright/test";
import { openDemo, openNetInDemo } from "./helpers.ts";

test.describe("calendar shows every transaction", () => {
  test("a transfer day has one grouped marker and a collapsed Transfers group", async ({
    page,
  }) => {
    await openDemo(page, "/spending");
    const day = page.locator('.cal-day[data-date="2030-12-07"]');
    await expect(day.locator(".cal-other")).toHaveCount(1);
    const before = await day.locator(".cal-amt").allTextContents();
    await day.click();
    const group = page.getByRole("button", { name: /Transfers/ });
    await expect(group).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator(".day-list")).not.toContainText("Transfer to Savings");
    await group.click();
    await expect(group).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator(".day-list")).toContainText("Transfer to Savings");
    await expect(page.locator(".day-list")).toContainText("Transfer from Checking");
    expect(await day.locator(".cal-amt").allTextContents()).toEqual(before);
  });

  test("transfers in the day list are grey, with a plus in and no minus out", async ({ page }) => {
    await openDemo(page, "/spending");
    await page.locator('.cal-day[data-date="2030-12-07"]').click();
    await page.getByRole("button", { name: /Transfers/ }).click();
    const out = page
      .locator(".day-list li .tx-link")
      .filter({ hasText: "Transfer to Savings" })
      .locator(".num");
    const inn = page
      .locator(".day-list li .tx-link")
      .filter({ hasText: "Transfer from Checking" })
      .locator(".num");
    await expect(out).toHaveText("$1,000");
    await expect(out).toHaveClass(/muted/);
    await expect(inn).toHaveText("+$1,000");
    await expect(inn).toHaveClass(/muted/);
  });

  test("the day total ignores transfers", async ({ page }) => {
    await openDemo(page, "/spending");
    await page.locator('.cal-day[data-date="2030-12-07"]').click();
    const total = await page.locator(".day-list .total").textContent();
    expect(total).not.toContain("1,000");
  });

  test("the day header is within half a dollar a row of the rows above Not spending (check 8)", async ({
    page,
  }) => {
    await openDemo(page, "/spending");
    await page.locator('.cal-day[data-date="2030-12-07"]').click();
    const cents = (text: string | null) =>
      Math.round(Number((text ?? "").replace(/[^0-9.]/g, "")) * 100) *
      ((text ?? "").startsWith("+") ? -1 : 1);
    const header = await page.locator(".day-list .total").textContent();
    const amounts = await page.locator(".day-list > ul:first-of-type li .num").allTextContents();
    const rowsTotal = amounts.map(cents).reduce((a, b) => a + b, 0) / 100;
    expect(Math.abs(rowsTotal - cents(header) / 100)).toBeLessThanOrEqual(amounts.length / 2);
    await expect(page.locator(".day-list h3.label")).toHaveText("Not spending");
  });

  test("a day with nothing shows the date and No transactions", async ({ page }) => {
    await openDemo(page, "/spending");
    const empty = page
      .locator(".cal-day:not(.out)")
      .filter({ hasNot: page.locator(".cal-amt, .cal-other, .cal-bill") })
      .first();
    await empty.click();
    await expect(empty).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".day-list")).toHaveCount(1);
    await expect(page.locator(".day-list h2")).not.toHaveText("");
    await expect(page.locator(".day-list")).toContainText("No transactions");
    await expect(page.locator(".day-list li")).toHaveCount(0);
    await expect(page.locator(".day-list h3.label")).toHaveCount(0);
  });
});

test.describe("breakdown Other", () => {
  test("lists categories by amount with Other last, on one bar scale", async ({ page }) => {
    await openDemo(page, "/spending");
    const rows = await page.locator(".breakdown > ul > li").evaluateAll((items) =>
      items.map((li) => {
        const fill = li.querySelector(":scope > .bar-track .bar-fill");
        const track = li.querySelector(":scope > .bar-track");
        const amount = li.querySelector(":scope > .amount")?.textContent ?? "";
        return {
          name: li.getAttribute("data-category"),
          amount: Number(amount.replace(/[^0-9.]/g, "")),
          fill:
            fill && track
              ? fill.getBoundingClientRect().width / track.getBoundingClientRect().width
              : 0,
        };
      }),
    );
    expect(rows.at(-1)?.name).toBe("Other");
    const named = rows.slice(0, -1).map((r) => r.amount);
    expect(named).toEqual([...named].sort((a, b) => b - a));
    const peak = Math.max(...rows.map((r) => r.amount));
    for (const r of rows) expect(r.fill).toBeCloseTo(r.amount / peak, 1);
  });

  test("clicking Other opens the categories inside it", async ({ page }) => {
    await openDemo(page, "/spending");
    const other = page.getByRole("button", { name: /Other/ });
    await expect(other).toHaveAttribute("aria-expanded", "false");
    await other.click();
    await expect(other).toHaveAttribute("aria-expanded", "true");
    expect(await page.locator(".breakdown .inside li").count()).toBeGreaterThan(0);
    await expect(page.locator(".breakdown .inside li .bar-fill").first()).toBeVisible();
    const iconX = (sel: string) =>
      page
        .locator(sel)
        .first()
        .evaluate((el) => el.getBoundingClientRect().left);
    const labelX = await other.evaluate((el) => el.getBoundingClientRect().left);
    expect(Math.abs((await iconX(".breakdown .inside .mix-icon")) - labelX)).toBeLessThan(2);
    await other.click();
    await expect(page.locator(".breakdown .inside")).toHaveCount(0);
  });
});

test("the view toggle has exactly Spending and Cash flow", async ({ page }) => {
  await openDemo(page, "/spending");
  const buttons = page.locator(".view-switch button");
  await expect(buttons).toHaveText(["Spending", "Cash flow"]);
});

test.describe("spending list fixes", () => {
  test("a pending charge with a posted copy shows once", async ({ page }) => {
    await openDemo(page, "/spending");
    await page.locator('.cal-day[data-date="2030-12-02"]').click();
    await expect(page.locator(".day-list li", { hasText: "Lantern Cafe" })).toHaveCount(1);
    await expect(page.locator(".day-list li", { hasText: /Lantern Cafe.*Pending/ })).toHaveCount(0);
  });

  test("the day list uses the cleaned person name for a Venmo row", async ({ page }) => {
    await openDemo(page, "/spending");
    await page.locator('.cal-day[data-date="2030-12-03"]').click();
    await expect(page.locator(".day-list")).toContainText("Riley Chen");
    await expect(page.locator(".day-list")).not.toContainText("VENMO");
  });

  test("the Transfers group shows its total", async ({ page }) => {
    await openDemo(page, "/spending");
    await page.locator('.cal-day[data-date="2030-12-07"]').click();
    const group = page.getByRole("button", { name: /Transfers/ });
    await expect(group.locator(".num")).toHaveText(["2", "$0"]);
  });

  test("a refunded category inside Other has no bar and shows a credit", async ({ page }) => {
    await openNetInDemo(page, "/spending");
    await page.getByRole("button", { name: /Other/ }).click();
    const rows = page.locator(".breakdown .inside li");
    const last = rows.last();
    await expect(last).toHaveAttribute("data-category", "Shopping");
    await expect(last.locator(".bar-fill")).toHaveCount(0);
    await expect(last.locator(".amount")).toHaveClass(/pos/);
    await expect(last.locator(".amount")).toHaveText(/^\+/);
  });
});
