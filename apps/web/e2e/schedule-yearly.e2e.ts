import { expect, test } from "@playwright/test";
import { openWorld, world } from "./yearlyWorld.ts";

test.use({ reducedMotion: "reduce" });

const row = (id: string) => `[data-entry="${id}"] [data-yearly]`;

test("each running subscription shows its year, and they add up", async ({ page }) => {
  await openWorld(page, "/budget/schedule");
  await expect(page.locator(row("s-club"))).toHaveText("Per year $168");
  await expect(page.locator(row("s-domain"))).toHaveCount(0);
  await expect(page.locator(row("s-cloud"))).toHaveText("Per year $36");
  await expect(page.locator('[data-entry="s-old"]')).toContainText("Ended");
  await expect(page.locator(row("s-old"))).toHaveCount(0);
  await expect(page.locator('[data-entry="r-gym"] [data-yearly]')).toHaveCount(0);
  const shown = await page.locator(".sched-item [data-yearly] .num").allInnerTexts();
  const sum = shown.reduce((total, text) => total + Number(text.replace(/[$,]/g, "")), 0);
  await expect(page.locator("[data-yearly-total]")).toHaveText(`Per year $${sum + 22}`);
});

test("the bill page shows the same number as the row", async ({ page }) => {
  await openWorld(page, "/budget/bills/r-streaming");
  const onPage = await page.locator(".obj-prop [data-yearly]").innerText();
  await page.goto("/#/budget/schedule");
  await expect(page.locator(`${row("r-streaming")} .num`)).toHaveText(onPage);
});

test("a bill with two subscriptions names each with its year", async ({ page }) => {
  await openWorld(page, "/budget/bills/r-streaming", world(true, false, true));
  await expect(page.locator(".obj-prop", { hasText: "Cloudshelf" })).toContainText("$36");
  await expect(
    page.locator(".obj-prop", { hasText: "StreamBox" }).locator("[data-yearly]"),
  ).toHaveCount(1);
});

test("a weak suggestion shows its year and counts in the heading", async ({ page }) => {
  const base = world(true);
  const weak = base.schedule.find((e) => e.id === "s-cloud") as (typeof base.schedule)[number];
  await openWorld(page, "/budget/schedule", {
    ...base,
    schedule: [
      ...base.schedule,
      {
        ...weak,
        id: "s-weak",
        name: "Lantern Radio",
        payees: ["Lantern Radio"],
        amountCents: -500,
        state: "suggested",
        strength: "weak",
      },
    ],
  });
  await expect(page.locator(row("s-weak"))).toHaveText("Per year $60");
  const shown = await page.locator(".sched-item [data-yearly] .num").allInnerTexts();
  const sum = shown.reduce((total, text) => total + Number(text.replace(/[$,]/g, "")), 0);
  await expect(page.locator("[data-yearly-total]")).toHaveText(`Per year $${sum + 22}`);
});
