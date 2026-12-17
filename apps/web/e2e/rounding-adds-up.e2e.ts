import { expect, type Route, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { openDemo } from "./helpers.ts";
import { openLive } from "./liveApi.ts";

const dollars = (text: string | null | undefined): number =>
  Number((text?.match(/\$([\d,]+)/)?.[1] ?? "NaN").replace(/,/g, ""));

test.use({ viewport: { width: 1280, height: 900 } });

test("Year view month rows add up to the Flexible spent total", async ({ page }) => {
  await openDemo(page, "/spending?p=year:2030-01-01");
  const total = dollars(await page.locator(".hero-number").first().innerText());
  const rows = await page.evaluate(() =>
    Array.from(document.querySelectorAll("main button, main a"))
      .map((e) => e.getAttribute("aria-label") || "")
      .filter((s) => / 2030 \$/.test(s)),
  );
  expect(rows).toHaveLength(12);
  expect(rows.reduce((sum, r) => sum + dollars(r), 0)).toBe(total);
});

test("split lines add up to the total with Show cents off", async ({ page }) => {
  const snapshot = demoSnapshot();
  snapshot.preferences = { ...snapshot.preferences, showCents: false } as never;
  snapshot.transactions = snapshot.transactions.map((t) =>
    t.id === "t-dinner" ? { ...t, amountCents: -2067 } : t,
  );
  const json = (r: Route) => r.fulfill({ json: snapshot });
  await openLive(page, "/spending/transactions", {
    "GET /api/snapshot": json,
    "GET /api/transactions": (r) => r.fulfill({ json: snapshot.transactions }),
  });
  await page.locator('[data-tx-id="t-dinner"] .tx-main').click();
  const drawer = page.locator(".drawer");
  await drawer.waitFor();
  await drawer.locator(".split-open").click();
  await drawer.getByRole("button", { name: "Save split" }).click();
  const total = dollars(await drawer.locator(".panel-amount").innerText());
  const lines = await drawer.locator("[data-split-lines] .row-between .num").allInnerTexts();
  expect(lines.reduce((sum, l) => sum + dollars(l), 0)).toBe(total);
});
