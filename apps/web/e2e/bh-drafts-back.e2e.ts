import { expect, test } from "@playwright/test";
import { openLive } from "./liveApi.ts";

const TX = "t-sam";

test("#455 a note typed in the panel is saved when Back closes it", async ({ page }) => {
  const bodies: string[] = [];
  await openLive(page, "/spending/transactions", {
    [`PATCH /api/transactions/${TX}`]: (r) => {
      bodies.push(r.request().postData() ?? "");
      return r.fulfill({ contentType: "application/json", body: "{}" });
    },
  });
  await page.locator(".tx-main").first().waitFor();
  await page.evaluate((id) => {
    location.hash = `#/spending/transactions?tx=${id}`;
  }, TX);
  await page.locator(".drawer").waitFor();
  await page.getByLabel("Notes").fill("unsaved note");
  await page.goBack();
  await expect(page.locator(".drawer")).toHaveCount(0);
  await expect.poll(() => bodies.join("\n")).toContain("unsaved note");
});

test("#455 Close saves the note once", async ({ page }) => {
  const bodies: string[] = [];
  await openLive(page, `/spending/transactions?tx=${TX}`, {
    [`PATCH /api/transactions/${TX}`]: (r) => {
      bodies.push(r.request().postData() ?? "");
      return r.fulfill({ contentType: "application/json", body: "{}" });
    },
  });
  await page.locator(".drawer").waitFor();
  await page.getByLabel("Notes").fill("one note");
  await page.getByRole("button", { name: "Close details" }).click();
  await expect(page.locator(".drawer")).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(bodies.filter((b) => b.includes("one note"))).toHaveLength(1);
});
