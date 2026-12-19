import { expect, type Page, test } from "@playwright/test";
import { openDemo, pick } from "./helpers.ts";

const palette = (page: Page) => page.getByRole("dialog", { name: "Search" });
const search = async (page: Page, text: string) => {
  await page.keyboard.press("Control+k");
  await palette(page).getByRole("combobox").fill(text);
};
const rule = (page: Page, id: string) => page.locator(`[data-rule='${id}']`);
const editor = (page: Page) => page.getByRole("complementary", { name: "Edit rule" });
const mainRules = (page: Page) =>
  page
    .locator(".rules-main [data-rule]")
    .evaluateAll((els) => els.map((e) => e.id || e.getAttribute("data-rule")));
const ruleOrder = (page: Page) =>
  page.locator("[data-rule]").evaluateAll((els) => els.map((e) => e.getAttribute("data-rule")));

test.describe("shell bugs at 1440", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("the sidebar has no dead gap between rows", async ({ page }) => {
    await openDemo(page, "/spending");
    const nav = page.getByRole("navigation", { name: "Main" });
    const first = await nav.getByRole("link", { name: /^Budget/ }).boundingBox();
    const second = await nav.getByRole("link", { name: /^Wealth/ }).boundingBox();
    const gap = ((first?.y ?? 0) + (first?.height ?? 0) + (second?.y ?? 0)) / 2;
    const x = (first?.x ?? 0) + 40;
    await page.mouse.move(x, gap - 1.5);
    await page.mouse.move(x, gap + 0.5);
    const inside = await page.evaluate(
      ([px, py]) => Boolean(document.elementFromPoint(px ?? 0, py ?? 0)?.closest(".nav a")),
      [x, gap],
    );
    expect(inside).toBe(true);
  });

  test("search finds settings controls and lands on them with focus", async ({ page }) => {
    await openDemo(page, "/spending");
    await search(page, "hide pets");
    await page.keyboard.press("Enter");
    await expect(page.getByText("Pets hidden")).toBeVisible();
    await expect(page.locator(".drawer")).toHaveCount(0);

    await search(page, "merge pets");
    await page.keyboard.press("Enter");
    await expect(
      page.locator(".drawer").getByRole("button", { name: /^Merge into/ }),
    ).toBeFocused();

    await search(page, "reconnect");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Reconnect" }).first()).toBeFocused();

    await search(page, "customize");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: /Customize/ })).toBeFocused();
    await expect(page).not.toHaveURL(/focus=/);
  });

  test("search leaves no stale rows beside No results and account rows go to the account", async ({
    page,
  }) => {
    await openDemo(page, "/spending");
    await search(page, "card");
    const accountRows = palette(page).locator(".menu-option", { hasText: "Account" });
    expect(await accountRows.count()).toBeGreaterThan(0);
    await palette(page).getByRole("combobox").fill("cardzz");
    await expect(palette(page).getByText("No results")).toBeVisible();
    await expect(palette(page).locator(".menu-option")).toHaveCount(0);
    await palette(page).getByRole("combobox").fill("card");
    await accountRows.first().click();
    await expect(page).toHaveURL(/#\/spending\/transactions\?.*acct=/);
  });

  test("Back keeps unsaved category edits", async ({ page }) => {
    await openDemo(page, "/settings/categories");
    await page.getByRole("button", { name: "Pets", exact: true }).click();
    await page.getByLabel("Name").fill("Pets and vets");
    await expect(page).toHaveURL(/category=/);
    await page.goBack();
    await expect(page.locator(".drawer")).toHaveCount(0);
    await page.goForward();
    await expect(page.getByLabel("Name")).toHaveValue("Pets and vets");
  });

  test("a rule dropped on the lower half of the last row goes last, and on the next row moves one down", async ({
    page,
  }) => {
    await openDemo(page, "/settings/rules");
    const main = (await mainRules(page)) as string[];
    const [a, b] = main;
    const last = main[main.length - 1] ?? "";
    const bBox = await rule(page, b ?? "").boundingBox();
    await rule(page, a ?? "")
      .locator(".rule-handle")
      .dragTo(rule(page, b ?? ""), {
        targetPosition: { x: 200, y: (bBox?.height ?? 40) - 4 },
        force: true,
      });
    const afterNext = (await ruleOrder(page)) as string[];
    expect(afterNext.indexOf(a ?? "")).toBeGreaterThan(afterNext.indexOf(b ?? "") - 1);
    const box = await rule(page, last).boundingBox();
    await rule(page, b ?? "")
      .locator(".rule-handle")
      .dragTo(rule(page, last), {
        targetPosition: { x: 200, y: (box?.height ?? 40) - 4 },
        force: true,
      });
    const order = (await ruleOrder(page)) as string[];
    const mainOrder = order.filter((id) => main.includes(id ?? ""));
    expect(mainOrder[mainOrder.length - 1]).toBe(b);
  });

  test("the drop line follows the pointer above or below the row", async ({ page }) => {
    await openDemo(page, "/settings/rules");
    const [a, b] = (await mainRules(page)) as string[];
    const handle = rule(page, a ?? "").locator(".rule-handle");
    const from = await handle.boundingBox();
    const target = await rule(page, b ?? "").boundingBox();
    await page.mouse.move((from?.x ?? 0) + 4, (from?.y ?? 0) + 4);
    await page.mouse.down();
    await page.mouse.move((target?.x ?? 0) + 200, (target?.y ?? 0) + 6, { steps: 8 });
    await expect(rule(page, b ?? "")).toHaveClass(/drop-before/);
    await page.mouse.move((target?.x ?? 0) + 200, (target?.y ?? 0) + (target?.height ?? 40) - 6, {
      steps: 4,
    });
    await expect(rule(page, b ?? "")).toHaveClass(/drop-after/);
    await page.mouse.up();
  });

  test("switching rules keeps the clicked row under the cursor", async ({ page }) => {
    await openDemo(page, "/settings/rules");
    const [a, , c] = (await mainRules(page)) as string[];
    const top = () => rule(page, c ?? "").evaluate((el) => el.getBoundingClientRect().top);
    await rule(page, a ?? "")
      .locator(".rule-when")
      .click();
    await expect(editor(page)).toBeVisible();
    // Centre the row so the new editor's focused field is already on screen. At the bottom edge
    // WebKit scrolls the page a moment later to reveal that field, which is not a layout shift.
    await rule(page, c ?? "").evaluate((el) => el.scrollIntoView({ block: "center" }));
    const before = await top();
    await rule(page, c ?? "")
      .locator(".rule-when")
      .click();
    await expect(rule(page, c ?? "")).toHaveClass(/selected/);
    await expect(editor(page)).toBeVisible();
    await expect(page.locator(".rules-editor")).toHaveCount(1);
    await expect.poll(async () => Math.abs((await top()) - before)).toBeLessThan(2);
  });

  test("Back after closing the editor does not reopen an earlier one", async ({ page }) => {
    await openDemo(page, "/settings/categories");
    await page.goto("/?demo#/settings/rules");
    await page.locator("main h1").waitFor();
    const [a, b] = (await mainRules(page)) as string[];
    await rule(page, a ?? "")
      .locator(".rule-when")
      .click();
    await rule(page, b ?? "")
      .locator(".rule-when")
      .click();
    await page.keyboard.press("Escape");
    await expect(editor(page)).toHaveCount(0);
    await page.goBack();
    await expect(editor(page)).toHaveCount(0);
    await expect(page).not.toHaveURL(/rule=/);
  });

  test("after adding Amount out the amount takes focus and typed digits stay", async ({ page }) => {
    await openDemo(page, "/settings/rules");
    const [a] = (await mainRules(page)) as string[];
    await rule(page, a ?? "")
      .locator(".rule-when")
      .click();
    await pick(editor(page), "Add condition", "Amount out");
    await expect(editor(page).getByLabel("Value")).toBeFocused();
    await page.keyboard.type("42");
    await expect(editor(page).getByLabel("Value")).toHaveValue("$42");
  });

  test("Enter in the rule editor saves", async ({ page }) => {
    await openDemo(page, "/settings/rules");
    const [a] = (await mainRules(page)) as string[];
    await rule(page, a ?? "")
      .locator(".rule-when")
      .click();
    await editor(page).getByLabel("Merchant", { exact: true }).fill("Harbor Gym");
    await page.keyboard.press("Enter");
    await expect(editor(page)).toHaveCount(0);
    await expect(rule(page, a ?? "")).toContainText("Harbor Gym");
  });

  test("opening the category drawer does not shift the table", async ({ page }) => {
    await openDemo(page, "/settings/categories");
    const table = page.locator("section.card table, section.card .t").first();
    const before = await table.boundingBox();
    await page.getByRole("button", { name: "Pets", exact: true }).click();
    await expect(page.locator(".drawer")).toBeVisible();
    await page.waitForTimeout(400);
    const after = await table.boundingBox();
    expect(after?.x).toBe(before?.x);
    expect(after?.width).toBe(before?.width);
    expect(after?.y).toBe(before?.y);
  });
});

test.describe("shell bugs on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("the rule editor Merchant input fits its text", async ({ page }) => {
    await openDemo(page, "/settings/rules");
    const [a] = (await mainRules(page)) as string[];
    await rule(page, a ?? "")
      .locator(".rule-when")
      .click();
    const box = await editor(page).getByLabel("Merchant", { exact: true }).boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(180);
  });

  test("category rows label Fixed or Flex and stay one line tall", async ({ page }) => {
    await openDemo(page, "/settings/categories");
    const rows = page.locator("section.card tbody tr");
    const heights = await rows.evaluateAll((els) =>
      els.map((e) => Math.round(e.getBoundingClientRect().height)),
    );
    expect(new Set(heights.slice(0, 6)).size).toBeLessThanOrEqual(2);
    await expect(rows.first()).toContainText(/Fixed|Flex|Non-monthly/);
  });
});
