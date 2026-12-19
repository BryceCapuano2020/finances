import { expect, test } from "@playwright/test";
import { openDemo } from "./helpers.ts";

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

test("every category node opens its panel in turn on a phone, repeatedly", async ({ page }) => {
  await openDemo(page, "/plan/cash-flow");
  const projected = page.getByRole("button", { name: "Projected" });
  if (await projected.count()) await projected.click();
  const groups = page.locator(".sankey-node[data-kind='group']");
  await expect(groups.first()).toBeVisible();
  const groupIds = await groups.evaluateAll((els) => els.map((el) => el.getAttribute("data-id")));
  for (const id of groupIds) {
    const group = page.locator(`.sankey-node[data-id="${id}"]`);
    if ((await group.getAttribute("aria-expanded")) === "false") await group.click();
  }
  const cats = page.locator(".sankey-node[data-kind='category']");
  const ids = await cats.evaluateAll((els) => els.map((el) => el.getAttribute("data-id") ?? ""));
  expect(ids.length).toBeGreaterThan(3);
  for (let round = 0; round < 2; round++) {
    for (const id of ids) {
      const target = page.locator(`.sankey-node[data-id="${id}"]`);
      await target.click({ timeout: 5000 });
      await expect(target).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator(".flow-panel")).toBeVisible();
    }
  }
});
