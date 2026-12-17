import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";
import { openLive, respond } from "./liveApi.ts";

const route = "/spending/transactions";

test.describe("transactions list dates and errors", () => {
  test("a failed load does not read as an empty list", async ({ page }) => {
    await openLive(page, route, { "GET /api/transactions": respond(500) });
    await expect(page.getByRole("alert")).toBeVisible();
    await expect(page.getByText("No results")).toHaveCount(0);
  });

  test("an inverted range is flagged and sends no request", async ({ page }) => {
    const urls: string[] = [];
    page.on("request", (r) => {
      if (r.url().includes("/api/transactions")) urls.push(r.url());
    });
    await openLive(page, route);
    await page.getByRole("button", { name: "More filters" }).click();
    const from = page.getByRole("textbox", { name: "From" });
    await from.fill("2030-12-01");
    await from.press("Enter");
    await page.waitForTimeout(300);
    const before = urls.length;
    const to = page.getByRole("textbox", { name: "To" });
    await to.fill("2030-01-01");
    await to.press("Enter");
    await page.waitForTimeout(500);
    await expect(to).toHaveAttribute("aria-invalid", "true");
    expect(urls.length).toBe(before);
    await expect(page.getByRole("alert")).toHaveCount(0);
  });

  test("an invalid date in the URL is not shown in the input", async ({ page }) => {
    await openDemo(page, `${route}?from=garbage&to=2030-02-31`);
    await page.getByRole("button", { name: "More filters" }).click();
    await expect(page.getByLabel("From", { exact: true })).toHaveValue("");
    await expect(page.getByLabel("To", { exact: true })).toHaveValue("");
  });
});
