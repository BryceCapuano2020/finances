import { expect, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openDemo } from "./helpers.ts";
import { openLive, respond } from "./liveApi.ts";

export const lateBills = () => {
  test.use({ timezoneId: "UTC" });

  for (const width of [390, 1440]) {
    test(`a charge for last month's bill has a row of its own this month at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.clock.setFixedTime("2026-12-10T12:00:00Z");
      const demo = demoSnapshot();
      const transactions = demo.transactions.map((t) =>
        t.merchant === "StreamBox" && t.date === "2026-11-22" ? { ...t, date: "2026-12-09" } : t,
      );
      await openLive(page, "/budget", {
        "GET /api/snapshot": respond(200, { ...demo, transactions }),
      });
      const rows = page
        .locator('section.card[aria-label="Bills"] tbody tr')
        .filter({ hasText: "Streaming" });
      await expect(rows).toHaveCount(2);
      await expect(rows.first()).toContainText("Nov 22");
      await expect(rows.first().locator(".bill-paid")).toBeVisible();
      await expect(rows.first().getByRole("button")).toHaveCount(0);
      await expect(rows.last()).toContainText("Dec 22");
      await rows.first().getByRole("link", { name: "Streaming" }).click();
      await expect(page.locator(".obj-panel")).toContainText("Nov 22");
    });
  }

  test("a missed bill of a past month reads Unpaid on its row and in its panel", async ({
    page,
  }) => {
    await page.clock.setFixedTime("2026-12-10T12:00:00Z");
    const demo = demoSnapshot();
    const transactions = demo.transactions.filter(
      (t) => !(t.merchant === "StreamBox" && t.date === "2026-10-22"),
    );
    const schedule = demo.schedule?.map((e) =>
      e.name === "StreamBox" ? { ...e, anchor: "2026-07-22" } : e,
    );
    await openLive(page, "/budget?p=month:2026-10-01", {
      "GET /api/snapshot": respond(200, { ...demo, schedule, transactions }),
    });
    const row = page
      .locator('section.card[aria-label="Bills"] tbody tr')
      .filter({ hasText: "Streaming" });
    await expect(row.locator(".bill-unpaid")).toHaveText("Unpaid");
    await expect(row.locator('[data-label="Amount"]').getByRole("button")).toHaveCount(0);
    await row.getByRole("link", { name: "Streaming" }).click();
    await expect(page.locator(".obj-panel [data-bill-status]")).toHaveText("Unpaid");
  });

  for (const width of [375, 390, 768])
    test(`every name on the Bills card starts at the same place at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await openDemo(page, "/budget");
      const names = page.locator('section.card[aria-label="Bills"] tbody th a');
      await expect(names.first()).toBeVisible();
      const starts = await names.evaluateAll((links) =>
        links.map((link) => {
          const text = document.createRange();
          text.selectNodeContents(link);
          return Math.round(text.getBoundingClientRect().left);
        }),
      );
      expect(starts.length).toBeGreaterThan(3);
      expect(new Set(starts).size).toBe(1);
    });
};
