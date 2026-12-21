import { expect, type Page, test } from "@playwright/test";
import { openDemo, pick } from "./helpers.ts";

const route = "/spending/transactions";
const drawer = (page: Page) => page.locator(".drawer");

test.describe("transactions feel", () => {
  test("switching rows keeps the same drawer element", async ({ page }) => {
    await openDemo(page, route);
    await page.locator(".tx-main").nth(2).click();
    await expect(drawer(page)).toBeVisible();
    await drawer(page).evaluate((el) => el.setAttribute("data-marker", "kept"));
    await page.locator(".tx-main").nth(4).click();
    await expect(page.locator(".tx-block.sel")).toHaveAttribute(
      "data-tx-id",
      (await page
        .locator(".tx-main")
        .nth(4)
        .locator("xpath=..")
        .locator("xpath=..")
        .getAttribute("data-tx-id")) ?? "",
    );
    await expect(drawer(page)).toHaveAttribute("data-marker", "kept");
  });

  test("a row switch resets the notes and the tag text", async ({ page }) => {
    await openDemo(page, route);
    await page.locator(".tx-main").nth(2).click();
    await drawer(page).getByLabel("Add tag").fill("draft");
    await page.locator(".tx-main").nth(4).click();
    await expect(drawer(page).getByLabel("Add tag")).toHaveValue("");
  });

  test("the drawer grows to hold the rule offer", async ({ page }) => {
    await openDemo(page, route);
    await page.locator('[data-tx-id="t-dinner"] .tx-main').click();
    await pick(drawer(page), "Category", "Groceries");
    const offer = drawer(page).getByRole("button", { name: /^Always categorize/ });
    await expect(offer).toBeVisible();
    await expect
      .poll(async () =>
        drawer(page).evaluate((el) => {
          const inside = (target: Element | null) => {
            const box = target?.getBoundingClientRect();
            const card = el.getBoundingClientRect();
            return !!box && box.bottom <= card.bottom + 1 && box.top >= card.top;
          };
          return inside(el.querySelector(".rule-offer")) && inside(el.querySelector(".check-btn"));
        }),
      )
      .toBe(true);
  });

  test("the category menu is not clipped by the drawer", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 700 });
    await openDemo(page, route);
    await page.locator(".tx-main").nth(6).click();
    await drawer(page)
      .getByRole("button", { name: /^Category/ })
      .click();
    const menu = page.locator(".menu-popover");
    await expect(menu).toBeVisible();
    // The drawer slides in with a transform, which makes a fixed menu inside it sit relative to the
    // drawer until the slide ends. Measure once both animations are done, in one page call, so no
    // round trip falls between the checks.
    const placed = await page.evaluate(async () => {
      const card = document.querySelector(".drawer");
      const pop = document.querySelector(".menu-popover");
      if (!card || !pop) return null;
      const running = [...card.getAnimations(), ...pop.getAnimations()];
      await Promise.allSettled(running.map((a) => a.finished));
      // The menu is placed again on the animationend event, which can follow the promise. A frame
      // later it has run.
      await new Promise((done) => requestAnimationFrame(() => done(null)));
      const at = pop.getBoundingClientRect();
      const hit = document.elementFromPoint(at.x + at.width / 2, at.y + at.height / 2);
      return {
        top: at.y,
        bottom: at.y + at.height,
        covered: hit === null || !pop.contains(hit),
      };
    });
    expect(placed).not.toBeNull();
    expect(placed?.top).toBeGreaterThanOrEqual(0);
    expect(placed?.bottom).toBeLessThanOrEqual(700);
    expect(placed?.covered).toBe(false);
  });

  test("closing with the close button clears the row highlight", async ({ page }) => {
    await openDemo(page, route);
    await page.locator(".tx-main").nth(2).click();
    await expect(page.locator(".tx-block.sel")).toHaveCount(1);
    await drawer(page).getByRole("button", { name: "Close details" }).click();
    await expect(drawer(page)).toHaveCount(0);
    await expect(page.locator(".tx-block.sel")).toHaveCount(0);
  });

  test("the drawer Reviewed button shows Undo and stays on the row in To review", async ({
    page,
  }) => {
    await openDemo(page, `${route}?review=1`);
    const first = page.locator(".tx-block").nth(0);
    const firstId = await first.getAttribute("data-tx-id");
    await first.locator(".tx-main").click();
    const button = drawer(page).getByRole("button", { name: "Reviewed" });
    await expect(button).toHaveClass(/check-btn/);
    await button.click();
    await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
    await expect(page.locator(`[data-tx-id="${firstId}"]`)).toHaveCount(1);
    await expect(page.locator(".tx-block.sel")).toHaveAttribute("data-tx-id", firstId ?? "");
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Escape");
    await expect(page.locator(`[data-tx-id="${firstId}"]`)).toHaveCount(0);
  });

  test("a row leaving To review passes focus to the next check button", async ({ page }) => {
    await openDemo(page, `${route}?review=1`);
    const secondId = await page.locator(".tx-block").nth(1).getAttribute("data-tx-id");
    await page.locator(".tx-block").nth(0).locator(".check-btn").click();
    await expect
      .poll(() =>
        page.evaluate(
          () => document.activeElement?.closest("[data-tx-id]")?.getAttribute("data-tx-id") ?? null,
        ),
      )
      .toBe(secondId);
    await expect(page.locator(":focus")).toHaveClass(/check-btn/);
  });

  test("a row leaving To review collapses instead of vanishing", async ({ page }) => {
    await openDemo(page, `${route}?review=1`);
    const rows = page.locator(".tx-block");
    const before = await rows.count();
    await page.evaluate(() => {
      const w = window as unknown as { sawLeaving: boolean };
      w.sawLeaving = false;
      new MutationObserver(() => {
        if (document.querySelector(".tx-block.leaving")) w.sawLeaving = true;
      }).observe(document.body, { subtree: true, attributes: true, childList: true });
    });
    await rows.nth(0).locator(".check-btn").click();
    await expect(rows).toHaveCount(before - 1);
    expect(
      await page.evaluate(() => (window as unknown as { sawLeaving: boolean }).sawLeaving),
    ).toBe(true);
  });

  test("More filters opens with a height animation", async ({ page }) => {
    await openDemo(page, route);
    await page.getByRole("button", { name: "More filters" }).click();
    const reveal = page.locator('.filters-block > .reveal[data-open="true"]');
    await expect(reveal).toHaveCount(1);
    const transition = await reveal.evaluate((el) => {
      const style = getComputedStyle(el);
      const properties = style.transitionProperty.split(", ");
      const durations = style.transitionDuration.split(", ");
      const at = properties.indexOf("grid-template-rows");
      return { at, seconds: Number.parseFloat(durations[at] ?? "0") };
    });
    expect(transition.at).toBeGreaterThanOrEqual(0);
    expect(transition.seconds).toBeGreaterThan(0);
    await expect
      .poll(() => reveal.evaluate((el) => el.getBoundingClientRect().height))
      .toBeGreaterThan(20);
    await expect(page.getByLabel("Min amount")).toBeVisible();
  });

  test("a pressed saved filter turns off when clicked again", async ({ page }) => {
    await openDemo(page, route);
    const chip = page.getByRole("button", { name: "Big charges", exact: true });
    await chip.click();
    await expect(chip).toHaveAttribute("aria-pressed", "true");
    await chip.click();
    await expect(chip).toHaveAttribute("aria-pressed", "false");
  });
});

test.describe("merchant trend tip", () => {
  test("hover opens a 12-month trend below the row after a short delay", async ({ page }) => {
    await openDemo(page, route);
    const row = page.locator(".tx-block", { hasText: "Corner Market" }).first();
    await row.locator(".merchant-stack").hover();
    const tip = page.getByRole("tooltip");
    await expect(tip).toBeVisible();
    await expect(tip.getByText("Avg month")).toBeVisible();
    await expect(tip.locator("svg")).toBeVisible();
    const rowBox = await row.boundingBox();
    const tipBox = await tip.boundingBox();
    expect((tipBox?.y ?? 0) >= (rowBox?.y ?? 0) + (rowBox?.height ?? 0)).toBe(true);
    await expect(row.locator(".num.r")).toBeVisible();
    await page.mouse.move(5, 5);
    await expect(tip).toHaveCount(0);
  });

  test("keyboard focus opens it and moving to another row moves the single tip", async ({
    page,
  }) => {
    await openDemo(page, route);
    await page.locator(".tx-main", { hasText: "Corner Market" }).first().focus();
    await expect(page.getByRole("tooltip")).toHaveCount(1);
    const first = await page.getByRole("tooltip").boundingBox();
    await page.locator(".tx-main", { hasText: "Harbor Ramen" }).first().focus();
    await expect(page.getByRole("tooltip")).toHaveCount(1);
    await expect
      .poll(async () => (await page.getByRole("tooltip").boundingBox())?.y)
      .not.toBe(first?.y);
  });

  test("no tip on a phone", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await openDemo(page, route);
    await page.locator(".tx-main").first().focus();
    await page.locator(".merchant-stack").first().hover();
    await expect(page.getByRole("tooltip")).toHaveCount(0);
  });

  test("clicking the name still opens the row", async ({ page }) => {
    await openDemo(page, route);
    await page.locator(".merchant-stack").first().click();
    await expect(drawer(page)).toBeVisible();
  });

  test("the first rows open a drawer whose title is fully in view", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openDemo(page, route);
    await page.locator(".tx-main").nth(2).click();
    await expect(drawer(page)).toBeVisible();
    await expect(drawer(page)).toHaveAttribute("data-placed", "");
    await page.waitForTimeout(600);
    const card = await drawer(page).boundingBox();
    const title = await drawer(page).locator("h2").boundingBox();
    expect(card?.y ?? 0).toBeGreaterThanOrEqual(16);
    expect((title?.y ?? 0) - (card?.y ?? 0)).toBeGreaterThanOrEqual(20);
    expect(await drawer(page).evaluate((el) => el.scrollTop)).toBe(0);
  });

  test("a long merchant name gets the free space on a phone", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await openDemo(page, route);
    const name = page
      .locator(".tx-block", { hasText: "Harbor Ramen Group" })
      .locator(".merchant-name");
    const clipped = await name.evaluate((el) => el.scrollWidth > el.clientWidth);
    expect(clipped).toBe(false);
  });
});

test.describe("rule offer on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("the Always categorize button appears after picking a category, ten times", async ({
    page,
  }) => {
    await openDemo(page, route);
    for (let i = 0; i < 10; i++) {
      await page.locator('[data-tx-id="t-dinner"] .tx-main').click();
      const name = i % 2 === 0 ? "Shopping" : "Groceries";
      await pick(drawer(page), "Category", name);
      await expect(drawer(page).getByRole("button", { name: /^Always categorize/ })).toHaveText(
        new RegExp(` as ${name}$`),
      );
      await drawer(page).getByRole("button", { name: "Close" }).first().click();
      await expect(drawer(page)).toHaveCount(0);
    }
  });
});
