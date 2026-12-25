import { expect, test } from "@playwright/test";
import { investmentAccounts, openWaiting } from "./investments-waiting.ts";

const line = ".investments-waiting";

for (const width of [390, 1440]) {
  test(`one account without a balance is named under the returns at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const [first] = investmentAccounts();
    if (!first) throw new Error("no investment account");
    await openWaiting(page, [first.id]);
    await expect(page.locator(line)).toContainText(/^To [A-Z][a-z]{2} \d+/);
    await expect(page.locator(line)).toContainText("Waiting for the bank");
    await expect(page.locator(".investments-end")).toHaveCount(0);
    const link = page.locator(line).getByRole("link");
    await expect(link).toContainText(first.name);
    await link.click();
    await expect(page).toHaveURL(new RegExp(first.id));
  });
}

test("two accounts without a balance name the first and count the other", async ({ page }) => {
  const [first, second] = investmentAccounts();
  if (!first || !second) throw new Error("needs two investment accounts");
  await openWaiting(page, [second.id, first.id]);
  await expect(page.locator(line).getByRole("link")).toContainText(first.name);
  await expect(page.locator(line)).toContainText("and 1 more");
});

test("with every balance read there is no line", async ({ page }) => {
  await openWaiting(page, []);
  await expect(page.locator(".investments:not(.held)")).toBeVisible();
  await expect(page.locator(line)).toHaveCount(0);
});

test("when it hides every return, the line stands in their place without a date", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const accounts = investmentAccounts();
  await openWaiting(
    page,
    accounts.map((a) => a.id),
    10,
  );
  await expect(page.locator(".investments:not(.held)")).toBeVisible();
  await expect(page.getByText("Net contributions")).toHaveCount(0);
  await expect(page.locator(line)).toContainText(accounts[0]?.name ?? "");
  await expect(page.locator(line)).toContainText("Waiting for the bank");
  await expect(page.locator(line)).not.toContainText(/To /);
});
