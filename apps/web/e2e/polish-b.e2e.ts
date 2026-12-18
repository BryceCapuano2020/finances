import { expect, type Page, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

test.use({ viewport: { width: 1440, height: 900 } });

const drawer = (page: Page) => page.locator(".drawer");
const netWorth = (page: Page) => page.getByRole("region", { name: "Net worth" });
const toast = (page: Page) => page.locator(".toast");

const openRow = async (page: Page, id: string) => {
  await openDemo(page, "/spending/transactions");
  await page.locator(`[data-tx-id="${id}"] .tx-main`).click();
  await expect(drawer(page)).toBeVisible();
};

test.describe("tag suggestions", () => {
  test("typing lists matching tags and a Create option, Enter adds the highlight", async ({
    page,
  }) => {
    await openRow(page, "t-sam");
    const input = drawer(page).getByLabel("Add tag");
    await input.fill("tr");
    const options = drawer(page).getByRole("option");
    await expect(options).toHaveText(["#trip", "Create #tr"]);
    await expect(drawer(page).getByRole("option", { name: "#trip", exact: true })).toBeVisible();
    await expect(
      drawer(page).getByRole("option", { name: "Create #tr", exact: true }),
    ).toBeVisible();
    await expect(options.first()).toHaveAttribute("aria-selected", "true");
    await input.press("ArrowDown");
    await expect(options.nth(1)).toHaveAttribute("aria-selected", "true");
    await input.press("ArrowUp");
    await input.press("Enter");
    await expect(drawer(page).locator(".tag-item")).toHaveText(/#trip/);
    await expect(toast(page)).toContainText("Tagged #trip");
  });

  test("Escape closes only the suggestion list", async ({ page }) => {
    await openRow(page, "t-sam");
    const input = drawer(page).getByLabel("Add tag");
    await input.fill("tr");
    await input.press("Escape");
    await expect(drawer(page).getByRole("option")).toHaveCount(0);
    await expect(drawer(page)).toBeVisible();
    await input.press("Escape");
    await expect(drawer(page)).toHaveCount(0);
  });

  test("a near miss picks the existing tag and creates none", async ({ page }) => {
    await openRow(page, "t-sam");
    const input = drawer(page).getByLabel("Add tag");
    await input.fill("tirp");
    await expect(drawer(page).getByRole("option").first()).toHaveText("#trip");
    await input.press("Enter");
    await expect(drawer(page).locator(".tag-item")).toHaveText(/#trip/);
    await expect(drawer(page).locator(".tag-item")).toHaveCount(1);
  });

  test("another case of an existing tag offers no Create", async ({ page }) => {
    await openRow(page, "t-sam");
    await drawer(page).getByLabel("Add tag").fill("TRIP");
    await expect(drawer(page).getByRole("option")).toHaveText(["#trip"]);
  });

  test("a new name is the only option, normalized, and Enter creates it", async ({ page }) => {
    await openRow(page, "t-sam");
    const input = drawer(page).getByLabel("Add tag");
    await input.fill(" #hash");
    await expect(drawer(page).getByRole("option")).toHaveText(["Create #hash"]);
    await input.press("Enter");
    await expect(drawer(page).locator(".tag-item")).toHaveText(/^#hash/);
    await expect(toast(page)).toContainText("Tagged #hash");
  });

  test("adding and removing show a toast whose Undo restores the tags", async ({ page }) => {
    await openRow(page, "t-sam");
    const input = drawer(page).getByLabel("Add tag");
    await input.fill("trip");
    await input.press("Enter");
    await toast(page).getByRole("button", { name: "Undo" }).click();
    await expect(drawer(page).locator(".tag-item")).toHaveCount(0);
    await input.fill("trip");
    await input.press("Enter");
    await drawer(page).getByRole("button", { name: "Remove tag trip" }).click();
    await expect(toast(page)).toContainText("Removed #trip");
    await toast(page).getByRole("button", { name: "Undo" }).click();
    await expect(drawer(page).locator(".tag-item")).toHaveText(/#trip/);
  });

  test("a tag already on the row is not suggested", async ({ page }) => {
    await openRow(page, "t-sam");
    const input = drawer(page).getByLabel("Add tag");
    await input.fill("trip");
    await input.press("Enter");
    await input.fill("tri");
    await expect(drawer(page).getByRole("option")).toHaveText(["Create #tri"]);
  });
});

test.describe("Marked unreviewed", () => {
  test("the list check shows the toast and Undo marks it reviewed", async ({ page }) => {
    await openRow(page, "t-dinner");
    const check = page.locator('[data-tx-id="t-dinner"] .check-btn');
    await check.click();
    await expect(toast(page)).toContainText("Marked reviewed");
    await check.click();
    await expect(toast(page)).toContainText("Marked unreviewed");
    await toast(page).getByRole("button", { name: "Undo" }).click();
    await expect(drawer(page).getByRole("button", { name: "Reviewed" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  test("the drawer toggle shows the toast too", async ({ page }) => {
    await openRow(page, "t-dinner");
    const box = drawer(page).getByRole("button", { name: "Reviewed" });
    await box.click();
    await box.click();
    await expect(toast(page)).toContainText("Marked unreviewed");
    await expect(box).toHaveAttribute("aria-pressed", "false");
  });
});

test.describe("saved filter delete", () => {
  test("the control deletes the chip and Undo saves it again", async ({ page }) => {
    await openDemo(page, "/spending/transactions");
    const chip = page.getByRole("button", { name: "Big charges", exact: true });
    await chip.hover();
    await page.getByRole("button", { name: "Delete filter Big charges" }).click();
    await expect(chip).toHaveCount(0);
    await expect(toast(page)).toContainText("Deleted Big charges");
    await toast(page).getByRole("button", { name: "Undo" }).click();
    await chip.click();
    await expect(chip).toHaveAttribute("aria-pressed", "true");
  });

  test("Undo puts the filter back where it was", async ({ page }) => {
    await openDemo(page, "/spending/transactions");
    const save = page.getByRole("button", { name: "Save filter", exact: true });
    for (const name of ["Alpha", "Beta"]) {
      await page.getByRole("searchbox", { name: "Search" }).fill(name.toLowerCase());
      await save.click();
      await page.getByRole("textbox", { name: "Filter name" }).fill(name);
      await page.keyboard.press("Enter");
      await page.getByRole("searchbox", { name: "Search" }).fill("");
    }
    const names = () =>
      page
        .locator(".chip-group > button.chip")
        .evaluateAll((els) => els.map((e) => e.textContent?.trim()));
    await expect.poll(names).toEqual(["Big charges", "Alpha", "Beta"]);
    await page.getByRole("button", { name: "Big charges", exact: true }).hover();
    await page.getByRole("button", { name: "Delete filter Big charges" }).click();
    await toast(page).getByRole("button", { name: "Undo" }).click();
    await expect.poll(names).toEqual(["Big charges", "Alpha", "Beta"]);
  });

  test("deleting a pressed filter keeps the query applied", async ({ page }) => {
    await openDemo(page, "/spending/transactions");
    await page.getByRole("button", { name: "Big charges", exact: true }).click();
    const url = page.url();
    await page.getByRole("button", { name: "Delete filter Big charges" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Big charges", exact: true })).toHaveCount(0);
    expect(page.url()).toBe(url);
  });

  test("on a touch screen the control is visible", async ({ browser }) => {
    const context = await browser.newContext({
      hasTouch: true,
      viewport: { width: 390, height: 844 },
    });
    const page = await context.newPage();
    await openDemo(page, "/spending/transactions");
    const del = page.getByRole("button", { name: "Delete filter Big charges" });
    await expect(del).toBeVisible();
    await expect(del).toHaveCSS("opacity", "1");
    await context.close();
  });

  for (const width of [390, 375]) {
    test(`at ${width} with 7 wrapped filters every point hits its own chip`, async ({
      browser,
    }) => {
      const context = await browser.newContext({
        hasTouch: true,
        viewport: { width, height: 844 },
      });
      const page = await context.newPage();
      await openDemo(page, "/spending/transactions");
      for (let i = 1; i <= 6; i += 1) {
        await page.getByRole("searchbox", { name: "Search" }).fill(`Metro ${i}`);
        await page.getByRole("button", { name: "Save filter" }).click();
        await page.getByLabel("Filter name").fill(`Saved filter number ${i}`);
        await page.getByRole("button", { name: "Save", exact: true }).click();
      }
      await page.getByRole("button", { name: "Clear" }).click();
      const groups = page.locator(".chip-group");
      await expect(groups).toHaveCount(7);
      const bad = await page.evaluate(() => {
        const failures: string[] = [];
        const groupEls = [...document.querySelectorAll<HTMLElement>(".chip-group")];
        groupEls.forEach((group, index) => {
          const chip = group.querySelector<HTMLElement>(".chip");
          const del = group.querySelector<HTMLElement>(".chip-delete");
          if (!chip || !del) return;
          const c = chip.getBoundingClientRect();
          const d = del.getBoundingClientRect();
          const hitOf = (x: number, y: number) => document.elementFromPoint(x, y);
          for (let x = c.left + 1; x < d.left - 1; x += 3)
            for (let y = c.top + 1; y < c.bottom - 1; y += 2)
              if (hitOf(x, y) !== chip) failures.push(`label ${index} at ${x},${y}`);
          const reach = 4;
          const center = d.top + d.height / 2;
          for (let x = d.left + 1; x < d.right - 1; x += 3)
            for (let y = center - 14 + 1; y < center + 14 - 1; y += 2) {
              const hit = hitOf(x, y);
              if (
                hit &&
                hit.closest(".chip-group") !== group &&
                y > c.top - reach &&
                y < c.bottom + reach
              )
                failures.push(`x ${index} at ${x},${y}`);
              if (
                y >= c.top &&
                y <= c.bottom &&
                hit?.closest(".chip-delete") !== del &&
                x >= d.left &&
                x <= d.right - 1 &&
                y > c.top + 1 &&
                y < c.bottom - 1
              )
                failures.push(`xown ${index} at ${x},${y}`);
            }
        });
        return failures;
      });
      expect(bad).toEqual([]);
      const rows = await groups.evaluateAll(
        (els) => new Set(els.map((e) => Math.round(e.getBoundingClientRect().top))).size,
      );
      expect(rows).toBeGreaterThanOrEqual(2);
      await context.close();
    });
  }

  test("on a touch screen the label toggles, the x deletes, and they do not overlap", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      hasTouch: true,
      viewport: { width: 390, height: 844 },
    });
    const page = await context.newPage();
    await openDemo(page, "/spending/transactions");
    const chip = page.getByRole("button", { name: "Big charges", exact: true });
    const del = page.getByRole("button", { name: "Delete filter Big charges" });
    const a = (await chip.boundingBox())!;
    const hit = async (el: typeof chip) =>
      el.evaluate((node) => {
        const r = node.getBoundingClientRect();
        const after = getComputedStyle(node, "::after");
        const w = Number.parseFloat(after.width) || r.width;
        const h = Number.parseFloat(after.height) || r.height;
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        return { left: cx - w / 2, right: cx + w / 2, top: cy - h / 2, bottom: cy + h / 2 };
      });
    const x = await del.boundingBox();
    expect(x!.y + x!.height).toBeLessThanOrEqual(a.y + a.height + 1);
    expect(x!.x).toBeGreaterThanOrEqual(a.x + a.width / 2);
    await chip.tap({ position: { x: 10, y: a.height / 2 } });
    await expect(chip).toHaveAttribute("aria-pressed", "true");
    await expect(del).toBeVisible();
    const target = page.locator(".chip-group .chip");
    const label = { x: a.x + 12, y: a.y + a.height / 2 };
    const topmost = await page.evaluate(
      ([px, py]) => document.elementFromPoint(px as number, py as number)?.className,
      [label.x, label.y],
    );
    expect(topmost).not.toContain("chip-delete");
    await expect(target).toHaveCount(1);
    void hit;
    await del.tap();
    await expect(chip).toHaveCount(0);
    await context.close();
  });
});

test.describe("state in the URL", () => {
  test("an empty calendar day stays with No transactions, and the day survives reload", async ({
    page,
  }) => {
    await openDemo(page, "/spending");
    await page.locator('.cal-day[data-date="2026-12-11"]').click();
    await expect(page.locator(".day-list")).toHaveCount(1);
    await expect(page.locator(".day-list")).toContainText("No transactions");
    await expect(page.locator(".day-list .total")).toHaveCount(0);
    await page.locator('.cal-day[data-date="2026-12-04"]').click();
    await expect(page).toHaveURL(/day=2026-12-04/);
    await page.reload();
    await expect(page.locator('.cal-day[data-date="2026-12-04"]')).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  test("a day outside the displayed month is dropped", async ({ page }) => {
    await page.goto("/?demo#/spending?day=2026-11-04");
    await page.locator("main h1").waitFor();
    await expect(page).not.toHaveURL(/day=/);
  });

  test("the Wealth range lives in the URL", async ({ page }) => {
    await page.goto("/?demo#/wealth?range=3M");
    await page.locator("main h1").waitFor();
    await expect(netWorth(page).getByRole("button", { name: "3M", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await netWorth(page).getByRole("button", { name: "1Y", exact: true }).click();
    await expect(page).not.toHaveURL(/range=/);
    await netWorth(page).getByRole("button", { name: "6M", exact: true }).click();
    await expect(page).toHaveURL(/range=6M/);
  });

  test("an unknown range falls back to 1Y", async ({ page }) => {
    await page.goto("/?demo#/wealth?range=abc");
    await page.locator("main h1").waitFor();
    await expect(netWorth(page).getByRole("button", { name: "1Y", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });
});

test.describe("year strip figures", () => {
  for (const size of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    test(`stay at 17px and 600 at ${size.width}`, async ({ page }) => {
      await page.setViewportSize(size);
      await openDemo(page, "/spending");
      const values = page.locator(".year-figs .value");
      await expect(values.first()).toBeVisible();
      const styles = await values.evaluateAll((els) =>
        els.map((el) => {
          const s = getComputedStyle(el);
          return { size: Number.parseFloat(s.fontSize), weight: Number(s.fontWeight) };
        }),
      );
      expect(styles.length).toBeGreaterThan(0);
      for (const s of styles) {
        expect(s.size).toBeLessThanOrEqual(17);
        expect(s.weight).toBeLessThanOrEqual(600);
      }
    });
  }
});
