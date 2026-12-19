import { expect, type Page, test } from "@playwright/test";

test.use({ browserName: "webkit" });

const range = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

// Picking a range writes it to the address by replace, so history does not grow. The test waits
// on the address and the pressed button, never on time, then reloads and expects the pick back.
{
  const screen = "wealth";
  test(`${screen}: picking a range writes it to the URL by replace and a reload restores it`, async ({
    page,
  }) => {
    await page.goto(`/?demo#/${screen}`);
    await page.locator("main h1").waitFor();
    const before = await page.evaluate(() => history.length);
    await range(page, "6M").click();
    await expect(range(page, "6M")).toHaveAttribute("aria-pressed", "true");
    await expect(page).toHaveURL(/range=6M/);
    expect(await page.evaluate(() => history.length), "replace adds no history entry").toBe(before);
    await page.reload();
    await expect(range(page, "6M")).toHaveAttribute("aria-pressed", "true");
    await expect(page).toHaveURL(/range=6M/);
  });
}
