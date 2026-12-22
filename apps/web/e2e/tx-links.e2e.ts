import { expect, type Page, test } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";
import { rowTitle } from "../src/lib/merchant.ts";
import { openDemo, ROUTES } from "./helpers.ts";

const snapshot = demoSnapshot();
const institutions = new Map(snapshot.accounts.map((a) => [a.id, a.institution]));
const NAMES = [
  ...new Set(
    snapshot.transactions.map((t) => rowTitle(t, institutions.get(t.accountId) ?? "").title),
  ),
];

const BILL_NAMES = "[data-open-bill], [data-bill-name]";

const RULE_CRITERIA: Record<string, string> = { "/settings/rules": ".rule-when" };

const REVEAL: Record<string, (page: Page) => Promise<void>> = {
  "/settings/rules": async (page) => {
    await page.locator(".rule-row").first().click();
    await page.locator(".rule-preview-row").first().waitFor();
  },
  "/plan/cash-flow": async (page) => {
    await page.getByRole("button", { name: "Categories" }).click();
    await page.locator('.sankey-node[data-id="cat:groceries"]').click();
    await page.locator(".flow-tx li").first().waitFor();
  },
};

const reveal = (page: Page, route: string) => REVEAL[route]?.(page);

const strays = (page: Page, skip: string): Promise<string[]> =>
  page.evaluate(
    ({ names, skip, bills }) => {
      const found: string[] = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const parent = node.parentElement;
        const text = node.textContent ?? "";
        if (!parent || parent.closest(`script, style, [data-tx-editor]${skip ? `, ${skip}` : ""}`))
          continue;
        for (const name of names) {
          if (text.includes(name) && !parent.closest(`[data-tx-open], ${bills}`))
            found.push(`${name} in <${parent.tagName.toLowerCase()} class="${parent.className}">`);
        }
      }
      return found;
    },
    { names: NAMES, skip, bills: BILL_NAMES },
  );

for (const route of ROUTES) {
  test(`${route} shows every transaction name inside a link to its editor`, async ({ page }) => {
    await openDemo(page, route);
    await page.waitForLoadState("networkidle");
    await reveal(page, route);
    expect(await strays(page, RULE_CRITERIA[route] ?? "")).toEqual([]);
  });

  test(`${route} opens the editor from a transaction name`, async ({ page }) => {
    await openDemo(page, route);
    await page.waitForLoadState("networkidle");
    await reveal(page, route);
    const opener = page.locator("[data-tx-open]").first();
    test.skip((await opener.count()) === 0, "no transactions on this route");
    const text = await opener.innerText();
    const name = NAMES.filter((n) => text.includes(n)).sort((a, b) => b.length - a.length)[0];
    expect(name).toBeDefined();
    await opener.click();
    await expect(page.locator("[data-tx-editor]").first()).toContainText(name ?? "");
  });
}
