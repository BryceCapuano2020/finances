import { expect, type Page, test } from "@playwright/test";
import { openDemo, previewSettled } from "./helpers.ts";

test.use({ viewport: { width: 1440, height: 900 }, timezoneId: "UTC" });

const active = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement;
    return el === document.body ? "body" : (el?.className ?? "");
  });

test.describe("spending year view", () => {
  test("drops the calendar and day list and shows the year total once", async ({ page }) => {
    await openDemo(page, "/spending");
    await page.getByRole("button", { name: "Year", exact: true }).click();
    await expect(page.locator(".dash-bar h1")).toHaveText("2026");
    await expect(page.locator(".calendar")).toHaveCount(0);
    await expect(page.locator(".day-list")).toHaveCount(0);
    const total = (await page.locator(".hero-number").innerText()).trim();
    const main = (await page.locator("main").innerText()).split(total).length - 1;
    expect(main).toBe(1);
  });

  test("Previous month never shows the old day's list", async ({ page }) => {
    await openDemo(page, "/spending");
    await page.evaluate(() => {
      const w = window as unknown as { seen: string[] };
      w.seen = [];
      new MutationObserver(() => {
        const text = document.querySelector(".dash-bar h1")?.textContent ?? "";
        const list = document.querySelector(".day-list h2")?.textContent ?? "";
        w.seen.push(`${text}|${list}`);
      }).observe(document.body, { childList: true, subtree: true, characterData: true });
    });
    await page.getByRole("button", { name: "Previous period" }).click();
    await expect(page.locator(".dash-bar h1")).toHaveText("November 2026");
    const seen = await page.evaluate(() => (window as unknown as { seen: string[] }).seen);
    for (const entry of seen) {
      const [heading, list] = entry.split("|");
      if (heading === "November 2026" && list && list !== "Recent") expect(list).toMatch(/Nov/);
    }
  });
});

test.describe("review", () => {
  test("Confirm shows no preview when the value does not change", async ({ page }) => {
    await openDemo(page, "/review");
    for (let i = 0; i < 40; i++) {
      await page.mouse.move(0, 0);
      await page
        .locator(".rv-card")
        .first()
        .getByRole("button", { name: /Confirm/ })
        .hover();
      const label = await page
        .locator(".rv-effect")
        .getAttribute("aria-label", { timeout: 300 })
        .catch(() => null);
      if (label) {
        const [from, to] = label.replace("Spent from ", "").split(" to ");
        expect(from).not.toBe(to);
      }
      await page.keyboard.press("j");
    }
  });

  test("the hint clears when the next card renders under the pointer", async ({ page }) => {
    await openDemo(page, "/review");
    const card = page.locator(".rv-card:not(.leaving)");
    const name = card.getByRole("heading");
    // Named cards: excluding Bluebird Coffee changes Spent, excluding the card after it does not.
    await expect(name).toHaveText("Riley Chen");
    await page.keyboard.press("j");
    await expect(name).toHaveText("Casey Lin");
    await page.keyboard.press("j");
    await expect(name).toHaveText("Bluebird Coffee");
    await card.getByRole("button", { name: /Exclude/ }).hover();
    await expect(page.locator(".rv-effect")).toHaveCount(1);
    await page.mouse.down();
    await page.mouse.up();
    await expect(name).toHaveText("City Power & Gas");
    await previewSettled(page);
    await expect(page.locator(".rv-effect")).toHaveCount(0);
  });

  test("focus moves to the card when Previous disables at the first card", async ({ page }) => {
    await openDemo(page, "/review");
    await page.keyboard.press("j");
    const prev = page.getByRole("button", { name: /Previous/ });
    await prev.focus();
    await page.keyboard.press("Enter");
    await expect(prev).toBeDisabled();
    expect(await active(page)).toContain("rv-card");
  });

  test("dismissing an insight keeps focus inside the page", async ({ page }) => {
    await openDemo(page, "/review");
    const dismiss = page.locator(".rv-dismiss").first();
    await dismiss.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator(".toast")).toBeVisible();
    expect(await active(page)).not.toBe("body");
  });

  test("Undo from the footer leaves focus on a live control", async ({ page }) => {
    await openDemo(page, "/review");
    await page.keyboard.press("x");
    const undo = page.locator(".rv-foot").getByRole("button", { name: /Undo/ });
    await expect(undo).toBeEnabled();
    await undo.focus();
    await page.keyboard.press("Enter");
    await expect(undo).toBeDisabled();
    expect(await active(page)).not.toBe("body");
  });
});

test.describe("categories", () => {
  test("Save offers Undo that restores the saved values", async ({ page }) => {
    await openDemo(page, "/settings/categories");
    const row = page.locator("tr", {
      has: page.getByRole("rowheader", { name: "Groceries", exact: true }),
    });
    await row.getByRole("button", { name: "Groceries", exact: true }).click();
    await page.getByLabel("Name").fill("Supermarket");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.locator(".toast")).toContainText("Supermarket");
    await page.locator(".toast").getByRole("button", { name: "Undo" }).click();
    await expect(page.getByRole("rowheader", { name: "Groceries", exact: true })).toBeVisible();
    await expect(page.getByRole("rowheader", { name: "Supermarket", exact: true })).toHaveCount(0);
  });
});

test.describe("wealth", () => {
  test("Updated figures line up whether or not the row is stale", async ({ page }) => {
    await openDemo(page, "/wealth");
    const lefts = await page.locator(".age-figure").evaluateAll((els) =>
      els.map((el) => {
        const text = [...el.childNodes].find((n) => n.nodeType === Node.TEXT_NODE);
        if (!text) return -1;
        const range = document.createRange();
        range.selectNodeContents(text);
        return Math.round(
          range.getBoundingClientRect().left - el.closest("td")!.getBoundingClientRect().left,
        );
      }),
    );
    expect(lefts.length).toBeGreaterThan(2);
    expect(new Set(lefts).size).toBe(1);
  });
});

test.describe("activity", () => {
  test("Undo keeps focus on the row instead of dropping to the page", async ({ page }) => {
    await openDemo(page, "/settings/activity");
    const row = page.locator(".act-batch", { hasText: "Cafe Verde" });
    await row.getByRole("button", { name: /^Undo/ }).click();
    await expect(row).toContainText("Undone");
    expect(await active(page)).not.toBe("body");
  });
});
