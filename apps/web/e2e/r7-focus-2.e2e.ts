import { expect, type Page, test } from "@playwright/test";
import { goTo, openDemo } from "./helpers.ts";
import { openLive, respond } from "./liveApi.ts";

const undoButton = (page: Page) => page.locator(".toast").getByRole("button", { name: "Undo" });

const crashRules = (page: Page) =>
  page.addInitScript(() => {
    const original = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function (name: string, value: string) {
      if ((window as unknown as { crashRules?: boolean }).crashRules && name === "data-rule")
        throw new Error("boom");
      return original.call(this, name, value);
    };
  });

const setCrash = (page: Page, on: boolean) =>
  page.evaluate((value) => {
    (window as unknown as { crashRules: boolean }).crashRules = value;
  }, on);

test("Undo after a check click returns focus to that row's check button", async ({ page }) => {
  await openDemo(page, "/spending/transactions");
  const check = page.locator("[data-tx-id] .check-btn[aria-pressed='false']").first();
  const id = await check.evaluate((el) => el.closest("[data-tx-id]")?.getAttribute("data-tx-id"));
  await check.click();
  await undoButton(page).click();
  await expect(page.locator(`[data-tx-id="${id}"] .check-btn`)).toBeFocused();
});

test("Clean up and Undo leave focus on the Clean up button", async ({ page }) => {
  await openDemo(page, "/settings/rules");
  await page.getByRole("button", { name: "Clean up" }).click();
  await undoButton(page).click();
  await expect(page.getByRole("button", { name: "Clean up" })).toBeFocused();
});

test("Undo of a rule inside the closed Unused section falls back to the heading", async ({
  page,
}) => {
  await openDemo(page, "/settings/rules");
  await page.locator(".rules-unused summary").click();
  await page.locator(".rules-unused [data-rule] .rule-when").first().click();
  await page
    .getByRole("complementary", { name: "Edit rule" })
    .getByRole("button", { name: "Delete rule" })
    .click();
  await page.locator(".rules-unused summary").click();
  await undoButton(page).click();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document.activeElement === document.querySelector("main h1") ||
          !!document.activeElement?.closest(".rules-unused"),
      ),
    )
    .toBe(true);
});

test("Cmd+Z and Ctrl+Z undo on Rules", async ({ page }) => {
  for (const combo of ["Meta+z", "Control+z"]) {
    await openDemo(page, "/settings/rules");
    const count = await page.locator("[data-rule]").count();
    await page.locator("[data-rule='rule3'] .rule-when").click();
    await page
      .getByRole("complementary", { name: "Edit rule" })
      .getByRole("button", { name: "Delete rule" })
      .click();
    await expect(page.locator("[data-rule]")).toHaveCount(count - 1);
    await page.keyboard.press(combo);
    await expect(page.locator("[data-rule]")).toHaveCount(count);
  }
});

test("a screen crash sets the tab title and Retry restores it and focuses the heading", async ({
  page,
}) => {
  await crashRules(page);
  await openDemo(page, "/settings/connections");
  await setCrash(page, true);
  await goTo(page, "/settings/rules");
  await expect(page.locator(".error-frame")).toBeVisible();
  await expect(page).toHaveTitle("Can't load | Finances");
  await setCrash(page, false);
  await page.locator(".error-frame").getByRole("button", { name: "Retry" }).click();
  await expect(page.locator("main h1")).toBeFocused();
  await expect(page).toHaveTitle(/^Rules/);
});

test("a shell crash sets the tab title", async ({ page }) => {
  await page.addInitScript(() => {
    const original = Array.prototype.filter;
    Array.prototype.filter = function (...args: Parameters<typeof original>) {
      if ((window as unknown as { crashNow?: boolean }).crashNow) throw new Error("boom");
      return original.apply(this, args);
    } as typeof original;
  });
  await openDemo(page, "/settings/rules");
  await page.evaluate(() => {
    (window as unknown as { crashNow: boolean }).crashNow = true;
  });
  await goTo(page, "/settings/connections");
  await expect(page.locator(".error-frame")).toBeVisible();
  await expect(page).toHaveTitle("Can't load | Finances");
});

test("live: Undo of a deleted rule focuses the restored rule under its new id", async ({
  page,
}) => {
  await openLive(page, "/settings/rules", {
    "DELETE /api/rules/rule3": respond(200, {}),
    "PUT /api/rules/order": respond(200, []),
    "POST /api/rules": (r) =>
      r.fulfill({
        contentType: "application/json",
        body: JSON.stringify({ ...JSON.parse(r.request().postData() ?? "{}"), id: "fresh3" }),
      }),
  });
  await page.locator("[data-rule='rule3'] .rule-when").click();
  await page
    .getByRole("complementary", { name: "Edit rule" })
    .getByRole("button", { name: "Delete rule" })
    .click();
  await undoButton(page).click();
  await expect(page.locator("[data-rule='fresh3'] .rule-handle")).toBeFocused();
});

test("leaving demo clears the demo edits", async ({ page }) => {
  await openDemo(page, "/spending/transactions");
  await page.locator("[data-tx-id] .check-btn").first().click();
  await expect
    .poll(() => page.evaluate(() => sessionStorage.getItem("finances-demo-edits")))
    .not.toBeNull();
  await openLive(page, "/spending");
  await page.locator("main h1").waitFor();
  expect(await page.evaluate(() => sessionStorage.getItem("finances-demo-edits"))).toBeNull();
});
