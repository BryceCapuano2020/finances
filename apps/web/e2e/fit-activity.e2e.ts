import { expect, test } from "@playwright/test";
import { demoChanges } from "../src/fixtureChanges.ts";
import { openDemo } from "./helpers.ts";
import { openLive } from "./liveApi.ts";

const LONG = "Venmo dinner split with the whole extended family and friends";

for (const width of [700, 768, 1024]) {
  test(`activity rows keep names and pills clear of the amount at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openDemo(page, "/settings/activity");
    await page.locator("li.act-batch").first().waitFor();
    const problems = await page.evaluate(() => {
      const out: string[] = [];
      document.querySelectorAll("li.act-batch, li.act-run").forEach((li) => {
        const total = li.querySelector(".act-total");
        if (!total?.textContent) return;
        const t = total.getBoundingClientRect();
        li.querySelectorAll(".act-what .act-pill, .act-what .act-obj").forEach((p) => {
          const r = p.getBoundingClientRect();
          if (
            r.width &&
            r.right > t.left + 2 &&
            r.left < t.right - 2 &&
            r.top < t.bottom &&
            r.bottom > t.top
          )
            out.push(`"${p.textContent}" overlaps amount "${total.textContent}"`);
        });
        const obj = li.querySelector<HTMLElement>(".act-obj");
        if (obj && obj.clientWidth < 40)
          out.push(`object "${obj.textContent}" squeezed to ${obj.clientWidth}px`);
      });
      if (document.documentElement.scrollWidth > document.documentElement.clientWidth)
        out.push("page scrolls sideways");
      return out;
    });
    expect(problems).toEqual([]);
  });
}

for (const width of [320, 360]) {
  test(`sync run bank names stay on one line at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 760 });
    await openDemo(page, "/settings/activity");
    const names = page.locator("li.act-run .act-name");
    await names.first().waitFor();
    const bad = await names.evaluateAll((els) =>
      els
        .map((el) => {
          const lh = parseFloat(getComputedStyle(el).lineHeight) || 20;
          const h = el.getBoundingClientRect().height;
          return h > lh * 1.5 ? `${el.textContent} wraps (${Math.round(h)}px)` : "";
        })
        .filter(Boolean),
    );
    expect(bad).toEqual([]);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      ),
    ).toBe(true);
  });
}

for (const width of [375, 390]) {
  test(`long actor name stays clear of Undo on a ${width}px phone`, async ({ page }) => {
    await page.setViewportSize({ width, height: 760 });
    const batches = demoChanges().map((b) =>
      b.actor.kind === "rule" ? { ...b, actor: { ...b.actor, name: LONG } } : b,
    );
    await openLive(page, "/settings/activity", {
      "GET /api/changes": (r) => r.fulfill({ json: { batches, next: null } }),
    });
    const li = page.locator("li.act-batch").filter({ hasText: "Venmo" }).first();
    await li.waitFor();
    const { nameRight, undoLeft } = await li.evaluate((el) => ({
      nameRight: el.querySelector(".act-name")?.getBoundingClientRect().right ?? 0,
      undoLeft: el.querySelector(".act-action button")?.getBoundingClientRect().left ?? 0,
    }));
    expect(nameRight, "actor name overlaps the Undo button").toBeLessThanOrEqual(undoLeft);
  });
}
